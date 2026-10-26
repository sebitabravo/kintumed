BEGIN;

CREATE OR REPLACE FUNCTION public.validar_transicion_solicitud()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  accion text;
  v_motivo_rechazo_id text;
  v_observacion text;
  v_servicio_notificado boolean;
  v_evento_en timestamptz;
BEGIN
  -- Una fecha no finita no es una programación válida ni siquiera cuando el estado no cambia.
  IF NEW.programada_para IS NOT NULL AND NOT isfinite(NEW.programada_para) THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'programada_para_invalida';
  END IF;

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

  -- Guardas contextuales de la máquina (`src/lib/estados.ts`), también para el UPDATE directo que
  -- `00012` concede a la operadora: derivar a cama exige clave que la requiera y programar exige fecha.
  IF accion = 'evaluar'
     AND NOT EXISTS (
       SELECT 1
       FROM public.clave_traslado AS clave
       WHERE clave.id = NEW.clave_id
         AND clave.requiere_cama IS TRUE
     ) THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'clave_no_evaluable';
  END IF;

  IF accion = 'programar' AND NEW.programada_para IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'programada_para_requerido';
  END IF;

  IF accion = 'rechazar' THEN
    -- El motivo llega en el GUC solo desde `evaluar_solicitud`. Sin él, el UPDATE directo que `00012`
    -- concede a la operadora rechazaría sin motivo, y CU-04 lo bloquea.
    v_motivo_rechazo_id := NULLIF(btrim(current_setting('kin.motivo_rechazo_id', true)), '');
    IF v_motivo_rechazo_id IS NULL THEN
      RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'motivo_requerido';
    END IF;
    v_observacion := NULLIF(btrim(current_setting('kin.observacion_rechazo', true)), '');
    v_servicio_notificado := current_setting('kin.servicio_notificado', true) = 'true';
  END IF;

  v_evento_en := clock_timestamp();
  INSERT INTO public.evento (
    id,
    agregado,
    agregado_id,
    tipo,
    estado_anterior,
    estado_nuevo,
    datos,
    actor_id,
    origen,
    ocurrido_en,
    recibido_en
  ) VALUES (
    gen_random_uuid(),
    'solicitud_traslado',
    NEW.id,
    accion,
    OLD.estado,
    NEW.estado,
    CASE
      WHEN accion = 'rechazar' THEN jsonb_strip_nulls(jsonb_build_object(
        'motivo_rechazo_id', v_motivo_rechazo_id::smallint,
        'observacion', v_observacion,
        'servicio_notificado', v_servicio_notificado
      ))
      WHEN accion = 'evaluar' THEN jsonb_build_object('clave', NEW.clave_id)
      WHEN accion = 'programar' THEN jsonb_build_object(
        'clave', NEW.clave_id,
        'programada_para', NEW.programada_para
      )
      WHEN accion = 'suspender' THEN jsonb_strip_nulls(jsonb_build_object(
        'motivo_suspension_id', NEW.motivo_suspension_id,
        'motivo', (
          SELECT motivo.nombre
          FROM public.motivo_suspension AS motivo
          WHERE motivo.id = NEW.motivo_suspension_id
        ),
        'observacion', NULLIF(btrim(current_setting('kin.observacion_suspension', true)), '')
      ))
      ELSE NULL
    END,
    auth.uid(),
    'web',
    v_evento_en,
    v_evento_en
  );

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.validar_transicion_solicitud() FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.suspender_solicitud(
  p_solicitud_id uuid,
  p_motivo_id smallint,
  p_observacion text
)
RETURNS TABLE (estado text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_solicitud public.solicitud_traslado%ROWTYPE;
  v_observacion text := NULLIF(btrim(p_observacion), '');
BEGIN
  IF auth.uid() IS NULL OR public.rol_actual() IS DISTINCT FROM 'operadora' THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'rol_no_autorizado';
  END IF;

  SELECT solicitud.* INTO v_solicitud
  FROM public.solicitud_traslado AS solicitud
  WHERE solicitud.id = p_solicitud_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'solicitud_no_encontrada';
  END IF;
  IF v_solicitud.estado NOT IN ('en_gestion_cama', 'programada', 'despachada', 'en_curso') THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'estado_invalido';
  END IF;
  IF p_motivo_id IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'motivo_requerido';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.motivo_suspension AS motivo WHERE motivo.id = p_motivo_id) THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'motivo_invalido';
  END IF;
  IF length(v_observacion) > 300 THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'observacion_invalida';
  END IF;
  IF public.detectar_pii_motivo(v_observacion) THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'observacion_con_pii';
  END IF;

  PERFORM set_config('kin.observacion_suspension', COALESCE(v_observacion, ''), true);
  UPDATE public.solicitud_traslado AS solicitud
  SET estado = 'suspendida', motivo_suspension_id = p_motivo_id
  WHERE solicitud.id = p_solicitud_id;

  RETURN QUERY SELECT solicitud.estado FROM public.solicitud_traslado AS solicitud WHERE solicitud.id = p_solicitud_id;
END;
$$;

REVOKE ALL ON FUNCTION public.suspender_solicitud(uuid, smallint, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.suspender_solicitud(uuid, smallint, text) TO authenticated;

CREATE FUNCTION public.reprogramar_solicitud(p_origen_id uuid, p_observacion text)
RETURNS TABLE (id uuid)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_origen public.solicitud_traslado%ROWTYPE;
  v_id uuid;
  v_evento_en timestamptz;
BEGIN
  IF auth.uid() IS NULL OR public.rol_actual() IS DISTINCT FROM 'operadora' THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'rol_no_autorizado';
  END IF;

  SELECT solicitud.* INTO v_origen
  FROM public.solicitud_traslado AS solicitud
  WHERE solicitud.id = p_origen_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'solicitud_no_encontrada';
  END IF;
  IF v_origen.estado IS DISTINCT FROM 'suspendida' THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'estado_invalido';
  END IF;
  IF EXISTS (SELECT 1 FROM public.solicitud_traslado AS hija WHERE hija.solicitud_origen_id = p_origen_id) THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'origen_ya_reprogramado';
  END IF;

  INSERT INTO public.solicitud_traslado AS hija (
    recibida_en, via_ingreso_id, operadora_id, clave_id, servicio_origen_id, sala_cama_origen,
    solicitante_cargo, solicitante_telefono, paciente_id, destino_solicitado_id, destino_final_id,
    servicio_sala_cama_destino, dias_espera, programada_para, tipo_movil_req_id, estado,
    clave_final_id, motivo_suspension_id, solicitud_origen_id, observaciones, creada_en
  ) VALUES (
    now(), v_origen.via_ingreso_id, auth.uid(), v_origen.clave_id, v_origen.servicio_origen_id,
    v_origen.sala_cama_origen, v_origen.solicitante_cargo, v_origen.solicitante_telefono,
    v_origen.paciente_id, v_origen.destino_solicitado_id, NULL, NULL, 0, NULL, v_origen.tipo_movil_req_id,
    'registrada', NULL, NULL, v_origen.id, NULLIF(btrim(p_observacion), ''), now()
  ) RETURNING hija.id INTO v_id;

  INSERT INTO public.solicitud_requerimiento (solicitud_id, requerimiento_id, detalle)
  SELECT v_id, requerimiento.requerimiento_id, requerimiento.detalle
  FROM public.solicitud_requerimiento AS requerimiento
  WHERE requerimiento.solicitud_id = v_origen.id;

  v_evento_en := clock_timestamp();
  INSERT INTO public.evento (
    id, agregado, agregado_id, tipo, estado_anterior, estado_nuevo, datos, actor_id, origen, ocurrido_en, recibido_en
  ) VALUES (
    gen_random_uuid(), 'solicitud_traslado', v_id, 'reprogramar', NULL, 'registrada',
    jsonb_build_object('solicitudOrigenId', v_origen.id), auth.uid(), 'web', v_evento_en, v_evento_en
  );

  RETURN QUERY SELECT v_id;
END;
$$;

REVOKE ALL ON FUNCTION public.reprogramar_solicitud(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reprogramar_solicitud(uuid, text) TO authenticated;

COMMIT;
