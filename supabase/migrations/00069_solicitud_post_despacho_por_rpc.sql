-- Prueba adversarial DB-06 (docs/seguridad.md, D-121). La operadora puede escribir programada_para y
-- clave_final_id por PATCH directo para programar (CU-06). Pasada la programación, cambiarlos reescribía la
-- fecha del traslado o la clave final que usan los KPI sin dejar evento. Desde ahí solo las RPC
-- SECURITY DEFINER (reprogramar, suspender, cierre por sync) los cambian, y esas registran su evento.
BEGIN;

CREATE FUNCTION public.exigir_rpc_tras_programacion()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  IF current_user NOT IN ('postgres', 'supabase_admin', 'service_role')
     AND OLD.estado NOT IN ('registrada', 'en_gestion_cama', 'programada')
     AND (NEW.programada_para IS DISTINCT FROM OLD.programada_para
          OR NEW.clave_final_id IS DISTINCT FROM OLD.clave_final_id) THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'solicitud_solo_por_rpc';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.exigir_rpc_tras_programacion() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER solicitud_exigir_rpc_tras_programacion
  BEFORE UPDATE OF programada_para, clave_final_id ON public.solicitud_traslado
  FOR EACH ROW EXECUTE FUNCTION public.exigir_rpc_tras_programacion();

COMMIT;
