-- Prueba adversarial DB-05 (docs/seguridad.md, D-121). La operadora conserva UPDATE (estado) en
-- solicitud_traslado y la máquina (validar_transicion_solicitud) acepta despachada -> en_curso y
-- en_curso -> entregada, así que un PATCH directo marcaba el traslado en curso o entregado sin hito de salida
-- ni entrega. Esos avances los escriben solo los triggers SECURITY DEFINER del hito y de la entrega, que corren
-- como dueño de la tabla; mismo criterio que el cierre (00048, D-106).
BEGIN;

CREATE FUNCTION public.exigir_avance_por_tripulacion()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  IF current_user NOT IN ('postgres', 'supabase_admin', 'service_role')
     AND ((OLD.estado = 'despachada' AND NEW.estado = 'en_curso')
          OR (OLD.estado = 'en_curso' AND NEW.estado = 'entregada')) THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'avance_solo_por_tripulacion';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.exigir_avance_por_tripulacion() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER solicitud_exigir_avance_por_tripulacion
  BEFORE UPDATE OF estado ON public.solicitud_traslado
  FOR EACH ROW EXECUTE FUNCTION public.exigir_avance_por_tripulacion();

COMMIT;
