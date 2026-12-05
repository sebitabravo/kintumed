-- Prueba adversarial DB-03 (docs/seguridad.md). La tripulación conserva UPDATE (observaciones_traslado) por
-- PATCH directo a PostgREST (00003), pero sin guardas: editaba atenciones ya cerradas y el texto libre no pasaba
-- por el filtro de PII que sí aplican la solicitud (00030) y el incidente (00049).
BEGIN;

CREATE FUNCTION public.atencion_observaciones_validar()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  -- Sin JWT (semilla, service_role) no hay cliente que acotar; la regla es para lo que llega por PostgREST.
  IF auth.uid() IS NULL THEN
    RETURN NEW;
  END IF;

  IF OLD.estado = 'cerrada' THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'estado_invalido';
  END IF;
  IF NEW.observaciones_traslado IS NOT NULL AND public.detectar_pii_motivo(NEW.observaciones_traslado) THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'posible_pii';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.atencion_observaciones_validar() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER atencion_observaciones_validar
  BEFORE UPDATE OF observaciones_traslado ON public.atencion_traslado
  FOR EACH ROW
  WHEN (NEW.observaciones_traslado IS DISTINCT FROM OLD.observaciones_traslado)
  EXECUTE FUNCTION public.atencion_observaciones_validar();

COMMIT;
