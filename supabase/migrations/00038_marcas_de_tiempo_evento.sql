-- KIN-012: now() devuelve la hora de inicio de la transacción. Las acciones que escriben más de un
-- evento usan clock_timestamp() para conservar el orden real de la cronología.
BEGIN;

CREATE OR REPLACE FUNCTION public.registrar_intento_cama(
  p_solicitud_id uuid,
  p_recinto_id smallint,
  p_resultado text,
  p_receptor_cargo text,
  p_servicio_sala_cama text
)
RETURNS TABLE (intento_id uuid, estado text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_solicitud public.solicitud_traslado;
  v_requiere_cama boolean;
  v_intento_id uuid;
  v_ahora timestamptz := clock_timestamp();
  v_receptor text := NULLIF(btrim(p_receptor_cargo), '');
  v_servicio text := NULLIF(btrim(p_servicio_sala_cama), '');
BEGIN
  -- Doble autorización: el endpoint ya exige el rol, la función no confía en el cliente.
  IF auth.uid() IS NULL OR public.rol_actual() IS DISTINCT FROM 'gestor_cama' THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'rol_no_autorizado';
  END IF;

  -- Bloquea la solicitud: dos gestores no pueden registrar a la vez sobre la misma cama.
  SELECT solicitud.* INTO v_solicitud
  FROM public.solicitud_traslado AS solicitud
  WHERE solicitud.id = p_solicitud_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'solicitud_no_encontrada';
  END IF;

  IF v_solicitud.estado IS DISTINCT FROM 'en_gestion_cama' THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'estado_invalido';
  END IF;

  SELECT clave.requiere_cama INTO v_requiere_cama
  FROM public.clave_traslado AS clave
  WHERE clave.id = v_solicitud.clave_id;

  IF v_requiere_cama IS DISTINCT FROM TRUE THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'clave_no_requiere_cama';
  END IF;

  IF p_resultado IS NULL OR p_resultado NOT IN ('aceptada', 'rechazada', 'sin_respuesta') THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'resultado_invalido';
  END IF;

  IF p_resultado = 'sin_respuesta' AND v_receptor IS NOT NULL THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'receptor_no_aplica';
  END IF;

  IF p_resultado <> 'sin_respuesta' AND v_receptor IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'receptor_requerido';
  END IF;

  IF p_resultado = 'aceptada' AND v_servicio IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'servicio_requerido';
  END IF;

  IF p_resultado <> 'aceptada' AND v_servicio IS NOT NULL THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'servicio_no_aplica';
  END IF;

  INSERT INTO public.intento_cama (solicitud_id, recinto_id, consultado_en, receptor_cargo, resultado, gestor_id)
  VALUES (p_solicitud_id, p_recinto_id, v_ahora, v_receptor, p_resultado, auth.uid())
  RETURNING id INTO v_intento_id;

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
    p_solicitud_id,
    'intento_cama',
    NULL,
    NULL,
    jsonb_build_object(
      'intento_id', v_intento_id,
      'recinto_id', p_recinto_id,
      'resultado', p_resultado,
      'receptor_cargo', v_receptor
    ),
    auth.uid(),
    'web',
    v_ahora,
    v_ahora
  );

  IF p_resultado = 'aceptada' THEN
    UPDATE public.solicitud_traslado AS solicitud
    SET destino_final_id = p_recinto_id,
        servicio_sala_cama_destino = v_servicio,
        estado = 'programada'
    WHERE solicitud.id = p_solicitud_id;
  END IF;

  RETURN QUERY
  SELECT v_intento_id, solicitud.estado
  FROM public.solicitud_traslado AS solicitud
  WHERE solicitud.id = p_solicitud_id;
END;
$$;

REVOKE ALL ON FUNCTION public.registrar_intento_cama(uuid, smallint, text, text, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.registrar_intento_cama(uuid, smallint, text, text, text)
  TO authenticated;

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
      WHEN accion = 'suspender' THEN jsonb_build_object(
        'motivo_suspension_id', NEW.motivo_suspension_id,
        'motivo', (
          SELECT motivo.nombre
          FROM public.motivo_suspension AS motivo
          WHERE motivo.id = NEW.motivo_suspension_id
        )
      )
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

CREATE OR REPLACE FUNCTION public.despachar_solicitud(
  p_solicitud_id uuid,
  p_movil_id smallint,
  p_tripulacion jsonb
)
RETURNS public.atencion_traslado
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_solicitud public.solicitud_traslado;
  v_movil public.movil;
  v_tipo_movil public.tipo_movil;
  v_tipo_requerido public.tipo_movil;
  v_atencion public.atencion_traslado;
  v_evento_id uuid;
  v_hito_id smallint;
  v_dotacion integer;
  v_miembros integer;
  v_validos integer;
  v_distintos integer;
  v_tango integer;
  v_charly integer;
  v_evento_en timestamptz;
BEGIN
  -- Doble autorización: el endpoint exige `operadora`; la función tampoco confía en el cliente (D-55).
  IF auth.uid() IS NULL OR public.rol_actual() IS DISTINCT FROM 'operadora' THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'rol_no_autorizado';
  END IF;

  -- Orden fijo de bloqueos: solicitud y luego móvil. Dos despachos cruzados no pueden esperarse en círculo.
  SELECT solicitud.* INTO v_solicitud
  FROM public.solicitud_traslado AS solicitud
  WHERE solicitud.id = p_solicitud_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'solicitud_no_encontrada';
  END IF;

  IF v_solicitud.estado IS DISTINCT FROM 'programada' THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'estado_invalido';
  END IF;

  SELECT movil.* INTO v_movil
  FROM public.movil AS movil
  WHERE movil.id = p_movil_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'movil_no_encontrado';
  END IF;

  IF NOT v_movil.vigente THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'movil_no_vigente';
  END IF;

  -- D-31: una base no confirmada no recibe asignaciones.
  IF NOT EXISTS (
    SELECT 1
    FROM public.base AS base
    WHERE base.id = v_movil.base_id AND base.vigente
  ) THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'base_no_vigente';
  END IF;

  SELECT tipo.* INTO v_tipo_movil
  FROM public.tipo_movil AS tipo
  WHERE tipo.id = v_movil.tipo_movil_id;

  SELECT tipo.* INTO v_tipo_requerido
  FROM public.tipo_movil AS tipo
  WHERE tipo.id = v_solicitud.tipo_movil_req_id;

  IF public.nivel_tipo_movil(v_tipo_movil.codigo) IS NULL
     OR public.nivel_tipo_movil(v_tipo_requerido.codigo) IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'tipo_movil_desconocido';
  END IF;

  IF public.nivel_tipo_movil(v_tipo_movil.codigo) < public.nivel_tipo_movil(v_tipo_requerido.codigo) THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'tipo_movil_insuficiente';
  END IF;

  IF v_tipo_movil.dotacion_minima IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'dotacion_no_configurada';
  END IF;
  v_dotacion := v_tipo_movil.dotacion_minima::integer;

  -- Dos chequeos separados: OR no garantiza el orden de evaluación y jsonb_array_length falla con un objeto.
  IF jsonb_typeof(p_tripulacion) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'tripulacion_requerida';
  END IF;

  IF jsonb_array_length(p_tripulacion) = 0 THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'tripulacion_requerida';
  END IF;

  -- Cada miembro debe ser un usuario activo con rol tripulación y una función del catálogo.
  SELECT count(*) INTO v_miembros
  FROM jsonb_to_recordset(p_tripulacion) AS m(usuario_id uuid, funcion text);

  SELECT count(*) INTO v_validos
  FROM jsonb_to_recordset(p_tripulacion) AS m(usuario_id uuid, funcion text)
  JOIN public.usuario AS usuario ON usuario.id = m.usuario_id
  JOIN public.rol AS rol ON rol.id = usuario.rol_id
  WHERE usuario.activo
    AND rol.codigo = 'tripulacion'
    AND m.funcion IN ('tango', 'charly', 'otro');

  IF v_validos <> v_miembros THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'tripulante_invalido';
  END IF;

  SELECT count(DISTINCT m.usuario_id),
         count(*) FILTER (WHERE m.funcion = 'tango'),
         count(*) FILTER (WHERE m.funcion = 'charly')
  INTO v_distintos, v_tango, v_charly
  FROM jsonb_to_recordset(p_tripulacion) AS m(usuario_id uuid, funcion text);

  IF v_distintos <> v_miembros THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'tripulante_duplicado';
  END IF;

  -- D-69: dotación mínima del catálogo y, al menos, un tango (TENS) y un charly (conductor).
  IF v_miembros < v_dotacion OR v_tango = 0 OR v_charly = 0 THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'dotacion_insuficiente';
  END IF;

  -- D-68: el móvil pasa a `despachado` solo si sigue disponible. Un despacho concurrente espera el bloqueo de
  -- fila; al liberarse, la condición ya es falsa, no afecta filas y la función falla sin escribir.
  UPDATE public.movil AS movil
  SET estado = 'despachado'
  WHERE movil.id = p_movil_id
    AND movil.estado = 'disponible'
    AND movil.vigente;

  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'movil_no_disponible';
  END IF;

  -- D-68: con el bloqueo del móvil tomado, ninguna atención abierta puede apuntar a ese móvil. La semilla deja
  -- atenciones abiertas en móviles reutilizados, así que un índice único parcial no puede garantizarlo.
  IF EXISTS (
    SELECT 1
    FROM public.atencion_traslado AS atencion
    WHERE atencion.movil_id = p_movil_id
      AND atencion.estado <> 'cerrada'
  ) THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'movil_no_disponible';
  END IF;

  SELECT tipo.id INTO v_hito_id
  FROM public.tipo_hito AS tipo
  WHERE tipo.codigo = 'despacho';

  IF v_hito_id IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'hito_despacho_no_configurado';
  END IF;

  PERFORM set_config('kin.despacho', 'on', true);

  UPDATE public.solicitud_traslado AS solicitud
  SET estado = 'despachada'
  WHERE solicitud.id = p_solicitud_id;

  INSERT INTO public.atencion_traslado (solicitud_id, movil_id, despachador_id, estado)
  VALUES (p_solicitud_id, p_movil_id, auth.uid(), 'despachada')
  RETURNING * INTO v_atencion;

  INSERT INTO public.tripulante_atencion (atencion_id, usuario_id, funcion)
  SELECT v_atencion.id, m.usuario_id, m.funcion
  FROM jsonb_to_recordset(p_tripulacion) AS m(usuario_id uuid, funcion text);

  v_evento_en := clock_timestamp();
  INSERT INTO public.evento (id, agregado, agregado_id, tipo, actor_id, origen, ocurrido_en, recibido_en)
  VALUES (gen_random_uuid(), 'atencion', v_atencion.id, 'hito_despacho', auth.uid(), 'web', v_evento_en, v_evento_en)
  RETURNING id INTO v_evento_id;

  INSERT INTO public.hito_atencion (atencion_id, tipo_hito_id, ocurrido_en, registrado_por, evento_id)
  VALUES (v_atencion.id, v_hito_id, v_evento_en, auth.uid(), v_evento_id);

  RETURN v_atencion;
END;
$$;

REVOKE ALL ON FUNCTION public.despachar_solicitud(uuid, smallint, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.despachar_solicitud(uuid, smallint, jsonb) TO authenticated;

COMMIT;
