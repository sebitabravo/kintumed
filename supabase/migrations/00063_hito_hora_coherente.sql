BEGIN;

CREATE FUNCTION public.hito_validar_hora_cronologica()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF public.rol_actual() IS DISTINCT FROM 'tripulacion'
     OR NOT public.usuario_asignado_a_atencion(NEW.atencion_id) THEN
    RETURN NEW;
  END IF;

  -- Serializa esta verificación con otras escrituras de la misma atención.
  PERFORM 1 FROM public.atencion_traslado WHERE id = NEW.atencion_id FOR UPDATE;
  IF EXISTS (
    SELECT 1 FROM public.hito_atencion AS h
    JOIN public.tipo_hito AS tipo ON tipo.id = h.tipo_hito_id
    WHERE h.atencion_id = NEW.atencion_id AND h.ocurrido_en > NEW.ocurrido_en
      AND tipo.codigo <> 'despacho'
  ) THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'hito_hora_incoherente';
  END IF;
  RETURN NEW;
END
$$;

REVOKE ALL ON FUNCTION public.hito_validar_hora_cronologica() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER hito_atencion_00_validar_hora
  BEFORE INSERT ON public.hito_atencion
  FOR EACH ROW EXECUTE FUNCTION public.hito_validar_hora_cronologica();

COMMIT;
