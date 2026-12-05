-- CU-19 flujo alterno (Informe 2, Anexo B): un incidente que impide continuar pide la suspensión (CU-09).
-- El trigger solo deja un evento en el traslado: la solicitud no cambia de estado y la operadora decide con
-- suspender_solicitud (motivo obligatorio, RF-42). La bandeja lee ese evento; no hay columna nueva.
BEGIN;

CREATE OR REPLACE FUNCTION public.incidente_solicitar_suspension()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_solicitud_id uuid;
BEGIN
  -- Sin sesión (semilla o servicio) no hay actor que registrar. Mismo criterio que incidente_registrar_evento.
  IF auth.uid() IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT a.solicitud_id INTO v_solicitud_id
  FROM public.atencion_traslado AS a
  WHERE a.id = NEW.atencion_id;

  -- Id determinista: el mismo incidente produce un solo evento aunque el trigger se repita.
  INSERT INTO public.evento (
    id, agregado, agregado_id, tipo, datos, actor_id, origen, ocurrido_en, recibido_en
  ) VALUES (
    md5('suspension_solicitada:' || NEW.id::text)::uuid,
    'solicitud_traslado',
    v_solicitud_id,
    'suspension_solicitada',
    jsonb_build_object('incidenteId', NEW.id, 'tipoIncidenteId', NEW.tipo_incidente_id),
    auth.uid(),
    'pwa',
    NEW.ocurrido_en,
    clock_timestamp()
  )
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.incidente_solicitar_suspension() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER incidente_solicitar_suspension
  AFTER INSERT ON public.incidente
  FOR EACH ROW
  WHEN (NEW.impide_continuar)
  EXECUTE FUNCTION public.incidente_solicitar_suspension();

-- Restrictiva: se suma (AND) a la política permisiva de 00067, que no cambia. Este evento lleva el tipo de
-- incidente, así que gestor_cama no lo lee (Tabla 20).
CREATE POLICY evento_suspension_oculta_gestor ON public.evento
  AS RESTRICTIVE FOR SELECT TO authenticated
  USING (NOT (tipo = 'suspension_solicitada' AND (SELECT public.rol_actual()) = 'gestor_cama'));

COMMIT;
