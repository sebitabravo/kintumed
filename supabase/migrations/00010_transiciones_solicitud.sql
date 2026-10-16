-- La aplicación conserva las guardas contextuales que la BD no puede representar
-- (por ejemplo, el motivo textual de rechazo). Esta función protege las
-- transiciones de estado y añade el evento atómicamente con el UPDATE.
BEGIN;

CREATE OR REPLACE FUNCTION public.validar_transicion_solicitud()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  accion text;
BEGIN
  IF OLD.estado = NEW.estado THEN
    RETURN NEW;
  END IF;

  accion := CASE
    WHEN OLD.estado = 'registrada' AND NEW.estado = 'en_gestion_cama' THEN 'evaluar'
    WHEN OLD.estado = 'registrada' AND NEW.estado = 'programada' THEN 'programar'
    WHEN OLD.estado = 'registrada' AND NEW.estado = 'rechazada' THEN 'rechazar'
    WHEN OLD.estado = 'en_gestion_cama' AND NEW.estado = 'programada' THEN 'cama_confirmada'
    WHEN OLD.estado = 'en_gestion_cama' AND NEW.estado = 'suspendida' THEN 'suspender'
    WHEN OLD.estado = 'programada' AND NEW.estado = 'despachada' THEN 'asignar_movil'
    WHEN OLD.estado = 'programada' AND NEW.estado = 'suspendida' THEN 'suspender'
    WHEN OLD.estado = 'despachada' AND NEW.estado = 'en_curso' THEN 'hito_salida'
    WHEN OLD.estado = 'despachada' AND NEW.estado = 'suspendida' THEN 'suspender'
    WHEN OLD.estado = 'en_curso' AND NEW.estado = 'entregada' THEN 'registrar_entrega'
    WHEN OLD.estado = 'en_curso' AND NEW.estado = 'suspendida' THEN 'suspender'
    WHEN OLD.estado = 'entregada' AND NEW.estado = 'cerrada' THEN 'cerrar'
    WHEN OLD.estado = 'suspendida' AND NEW.estado = 'registrada' THEN 'reprogramar'
    ELSE NULL
  END;

  IF accion IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'transicion_invalida';
  END IF;

  IF OLD.estado = 'registrada'
     AND NEW.estado = 'programada'
     AND NOT EXISTS (
       SELECT 1
       FROM public.clave_traslado AS clave
       WHERE clave.id = NEW.clave_id
         AND clave.requiere_cama IS FALSE
     ) THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'transicion_invalida';
  END IF;

  INSERT INTO public.evento (
    id,
    agregado,
    agregado_id,
    tipo,
    estado_anterior,
    estado_nuevo,
    actor_id,
    origen,
    ocurrido_en,
    recibido_en
  ) VALUES (
    gen_random_uuid(),
    'solicitud',
    NEW.id,
    accion,
    OLD.estado,
    NEW.estado,
    auth.uid(),
    'web',
    now(),
    now()
  );

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.validar_transicion_solicitud() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER solicitud_validar_transicion_estado
BEFORE UPDATE OF estado ON public.solicitud_traslado
FOR EACH ROW
EXECUTE FUNCTION public.validar_transicion_solicitud();

COMMIT;
