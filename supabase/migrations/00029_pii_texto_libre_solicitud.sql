-- D-42 · D-55 · B3: el texto libre de `solicitud_traslado` no se guarda con RUN o nombre marcado aunque la
-- escritura no pase por la aplicación. `registrar_solicitud` (00021) escribe `observaciones` sin filtro SQL.
-- El floor reutiliza `detectar_pii_motivo` (00026), el mismo que usa la RPC de evaluación.
-- Forward-only: no edita 00021.
BEGIN;

CREATE FUNCTION public.rechazar_pii_texto_solicitud()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF public.detectar_pii_motivo(NEW.observaciones)
    OR public.detectar_pii_motivo(NEW.sala_cama_origen)
    OR public.detectar_pii_motivo(NEW.servicio_sala_cama_destino)
  THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'texto_con_pii';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.rechazar_pii_texto_solicitud() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER solicitud_rechazar_pii_texto
BEFORE INSERT OR UPDATE OF observaciones, sala_cama_origen, servicio_sala_cama_destino
ON public.solicitud_traslado
FOR EACH ROW EXECUTE FUNCTION public.rechazar_pii_texto_solicitud();

COMMIT;
