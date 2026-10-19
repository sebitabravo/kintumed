-- KIN-010 (CU-03, CU-04, CU-06; D-49): la operadora evalúa la solicitud registrada y la resuelve por
-- una sola vía. Dos piezas:
--  1. validar_transicion_solicitud: el evento de rechazo guarda el motivo cuando la transición viene
--     de la RPC, y el de evaluación y programación guarda la clave y la fecha.
--  2. evaluar_solicitud: RPC que llama `POST /api/solicitudes/evaluacion`; revalida rol, estado, clave,
--     fecha y motivo, y hace un solo UPDATE (el evento lo sigue escribiendo el trigger: un escritor).
--
-- El motivo del rechazo no es una columna: el Informe 2 solo define catálogo de motivos para la
-- suspensión (RF-42) y la semilla ya lo registra como texto en `evento.datos` (D-25, D-49). Para que
-- el trigger lo reciba sin cambiar el modelo, la RPC lo deja en el GUC de transacción
-- `kin.motivo_rechazo` y el trigger lo lee con `current_setting`.
--
-- Errores: 42501 rol_no_autorizado; P0002 solicitud_no_encontrada; P0001 con MESSAGE de dato o estado
-- (`accion_invalida`, `estado_invalido`, `clave_no_evaluable`, `clave_no_programable`,
-- `programada_para_requerido`, `programada_para_invalida`, `motivo_requerido`, `motivo_largo`,
-- `transicion_invalida`).
--
-- Las guardas de `evaluar` (clave que requiere cama) y de `programar` (fecha) están en el trigger y no
-- solo en la función: el UPDATE directo que `00012` concede a la operadora pasa por el trigger, no por
-- la RPC, y la máquina de `src/lib/estados.ts` no distingue rutas. La del motivo no puede estar en el
-- trigger porque no hay columna que lo lleve (D-49, pendiente abierto con el owner).
-- El trigger de transición solo escucha `estado`; un segundo trigger sobre `programada_para` rechaza
-- una fecha no finita aunque el UPDATE no cambie de estado.
-- Migración hacia adelante: 00012, 00019, 00023 y 00025 ya están aplicadas y no se editan.
BEGIN;

CREATE OR REPLACE FUNCTION public.validar_transicion_solicitud()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  accion text;
  v_motivo_rechazo text;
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
    -- El motivo solo existe si la transición viene de `evaluar_solicitud`, que lo deja en el GUC.
    -- El UPDATE directo que `00012` sigue concediendo a la operadora se conserva (D-32) y su evento
    -- queda sin `datos`; cerrar ese camino exige la columna `motivo_rechazo` (D-49, TODO abierto).
    v_motivo_rechazo := NULLIF(btrim(current_setting('kin.motivo_rechazo', true)), '');
  END IF;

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
      WHEN accion = 'rechazar' AND v_motivo_rechazo IS NOT NULL THEN jsonb_build_object('motivo', v_motivo_rechazo)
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
    now(),
    now()
  );

  RETURN NEW;
END;
$$;

CREATE FUNCTION public.validar_fecha_programada()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF NEW.programada_para IS NOT NULL AND NOT isfinite(NEW.programada_para) THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'programada_para_invalida';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.validar_fecha_programada() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER solicitud_validar_fecha_programada
BEFORE UPDATE OF programada_para ON public.solicitud_traslado
FOR EACH ROW EXECUTE FUNCTION public.validar_fecha_programada();

CREATE FUNCTION public.evaluar_solicitud(
  p_solicitud_id uuid,
  p_accion text,
  p_programada_para timestamptz,
  p_motivo text
)
RETURNS TABLE (estado text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_solicitud public.solicitud_traslado;
  v_requiere_cama boolean;
  v_motivo text;
BEGIN
  -- Doble autorización: el endpoint ya exige el rol, la función no confía en el cliente.
  IF auth.uid() IS NULL OR public.rol_actual() IS DISTINCT FROM 'operadora' THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'rol_no_autorizado';
  END IF;

  IF p_accion IS NULL OR p_accion NOT IN ('evaluar', 'programar', 'rechazar') THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'accion_invalida';
  END IF;

  -- Bloquea la solicitud: dos operadoras no pueden resolver la misma a la vez.
  SELECT solicitud.* INTO v_solicitud
  FROM public.solicitud_traslado AS solicitud
  WHERE solicitud.id = p_solicitud_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'solicitud_no_encontrada';
  END IF;

  IF v_solicitud.estado IS DISTINCT FROM 'registrada' THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'estado_invalido';
  END IF;

  IF p_accion = 'evaluar' THEN
    -- CLAVE_EVALUACION_CAMA de `src/lib/estados.ts`: solo la clave 4 es de gestión de cama (figura 17).
    IF v_solicitud.clave_id IS DISTINCT FROM 4 THEN
      RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'clave_no_evaluable';
    END IF;

    UPDATE public.solicitud_traslado AS solicitud
    SET estado = 'en_gestion_cama'
    WHERE solicitud.id = p_solicitud_id;
  ELSIF p_accion = 'programar' THEN
    SELECT clave.requiere_cama INTO v_requiere_cama
    FROM public.clave_traslado AS clave
    WHERE clave.id = v_solicitud.clave_id;

    IF v_requiere_cama IS DISTINCT FROM FALSE THEN
      RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'clave_no_programable';
    END IF;

    IF p_programada_para IS NULL THEN
      RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'programada_para_requerido';
    END IF;

    IF NOT isfinite(p_programada_para) THEN
      RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'programada_para_invalida';
    END IF;

    UPDATE public.solicitud_traslado AS solicitud
    SET estado = 'programada',
        programada_para = p_programada_para
    WHERE solicitud.id = p_solicitud_id;
  ELSE
    v_motivo := NULLIF(btrim(p_motivo), '');
    IF v_motivo IS NULL THEN
      RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'motivo_requerido';
    END IF;

    -- La RPC está concedida a `authenticated` y es llamable sin pasar por el endpoint, así que el
    -- largo del texto libre también se valida aquí (D-17, igual que los CHECK de columna).
    IF char_length(v_motivo) > 200 THEN
      RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'motivo_largo';
    END IF;

    PERFORM set_config('kin.motivo_rechazo', v_motivo, true);

    UPDATE public.solicitud_traslado AS solicitud
    SET estado = 'rechazada'
    WHERE solicitud.id = p_solicitud_id;
  END IF;

  RETURN QUERY
  SELECT solicitud.estado
  FROM public.solicitud_traslado AS solicitud
  WHERE solicitud.id = p_solicitud_id;
END;
$$;

REVOKE ALL ON FUNCTION public.evaluar_solicitud(uuid, text, timestamptz, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.evaluar_solicitud(uuid, text, timestamptz, text) TO authenticated;

COMMIT;