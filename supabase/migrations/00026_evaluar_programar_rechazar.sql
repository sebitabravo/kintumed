-- KIN-010 (CU-03, CU-04, CU-06; D-55): la operadora evalúa la solicitud registrada y la resuelve por
-- una sola vía. Dos piezas:
--  1. validar_transicion_solicitud: el evento de rechazo guarda el motivo cuando la transición viene
--     de la RPC, y el de evaluación y programación guarda la clave y la fecha.
--  2. evaluar_solicitud: RPC que llama `POST /api/solicitudes/evaluacion`; revalida rol, estado, clave,
--     fecha y motivo, y hace un solo UPDATE (el evento lo sigue escribiendo el trigger: un escritor).
--
-- El motivo del rechazo es un catálogo propio, `motivo_rechazo` (D-55: valores oficiales de la unidad). No
-- es columna de `solicitud_traslado`: la RPC deja el id en el GUC `kin.motivo_rechazo_id` y la observación
-- en `kin.observacion_rechazo`, y el trigger los lee con `current_setting`.
--
-- Errores: 42501 rol_no_autorizado; P0002 solicitud_no_encontrada; P0001 con MESSAGE de dato o estado
-- (`accion_invalida`, `estado_invalido`, `clave_no_evaluable`, `clave_no_programable`,
-- `programada_para_requerido`, `programada_para_invalida`, `motivo_requerido`,
-- `motivo_rechazo_invalido`, `motivo_no_aplica_a_clave`, `observacion_requerida`, `servicio_no_notificado`,
-- `observacion_larga`, `observacion_con_pii`, `transicion_invalida`).
--
-- Las guardas de `evaluar` (clave que requiere cama), `programar` (fecha) y `rechazar` (motivo) están en
-- el trigger y no solo en la función: el UPDATE directo que `00012` concede a la operadora pasa por el
-- trigger, no por la RPC, y la máquina de `src/lib/estados.ts` no distingue rutas. El motivo llega por el
-- GUC, así que un rechazo sin RPC no tiene motivo y se bloquea (CU-04, D-55). El PII de la observación se revisa
-- en la RPC con `detectar_pii_motivo` (D-55): el trigger no ve el texto libre sin el GUC.
-- El trigger de transición solo escucha `estado`; un segundo trigger sobre `programada_para` rechaza
-- una fecha no finita aunque el UPDATE no cambie de estado.
-- Migración hacia adelante: 00012, 00019, 00023 y 00025 ya están aplicadas y no se editan.
BEGIN;

-- Catálogo oficial de motivos de rechazo de la unidad (D-55; cancelación de traslado). La tabla sale de
-- `src/db/schema.ts`; estas filas son datos, no DDL. Esta migración es su única fuente: el seed demo no las repite.
ALTER TABLE public.motivo_rechazo ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.motivo_rechazo FORCE ROW LEVEL SECURITY;

CREATE POLICY motivo_rechazo_select ON public.motivo_rechazo FOR SELECT TO authenticated
  USING ((SELECT public.rol_actual()) IN ('operadora', 'gestor_cama', 'tripulacion', 'jefatura', 'admin', 'auditor'));
GRANT SELECT ON public.motivo_rechazo TO authenticated;

INSERT INTO public.motivo_rechazo (id, nombre, exige_clave_con_cama, exige_observacion) VALUES
  (1, 'Falta de cama', TRUE, FALSE),
  (2, 'Falta de móvil', FALSE, FALSE),
  (3, 'Rechazo de traslado', FALSE, TRUE),
  (4, 'Por indicaciones del médico', FALSE, TRUE)
ON CONFLICT (id) DO UPDATE SET
  nombre = EXCLUDED.nombre,
  exige_clave_con_cama = EXCLUDED.exige_clave_con_cama,
  exige_observacion = EXCLUDED.exige_observacion;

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

-- Floor de PII del motivo (B3, D-55). Replica las dos reglas con patrón de `src/lib/solicitud/pii.ts`:
-- RUN, y marcador de persona seguido de una palabra con inicial mayúscula. PostgreSQL no admite `(?i:)`
-- con alcance: el marcador se busca sin distinguir mayúsculas y la inicial mayúscula se valida después.
-- Las palabras de la allow list (estado clínico y logística) no cuentan como nombre, igual que en pii.ts.
-- Las reglas de nombre sin marcador siguen en la aplicación.
CREATE FUNCTION public.detectar_pii_motivo(p_texto text)
RETURNS boolean
LANGUAGE plpgsql
IMMUTABLE
SET search_path = ''
AS $$
DECLARE
  v_coincidencia text[];
BEGIN
  IF p_texto ~ '\m[0-9]{1,2}\.[0-9]{3}\.[0-9]{3}-[0-9kK]\M|\m[0-9]{7,8}-[0-9kK]\M' THEN
    RETURN true;
  END IF;

  FOR v_coincidencia IN
    SELECT regexp_matches(
      p_texto,
      '\m(?:nombre|paciente|se[ñn]or(?:a)?|srta?\.?|sra?\.?|don|do[ñn]a|madre|padre|hij[oa])(?:\s|:)+([A-Za-zÁÉÍÓÚÑáéíóúñ]{3,})',
      'gi'
    )
  LOOP
    IF v_coincidencia[1] ~ '^[A-ZÁÉÍÓÚÑ][a-záéíóúñ]{2,}$'
      AND lower(v_coincidencia[1]) NOT IN (
        'estable', 'inestable', 'grave', 'critico', 'crítico', 'critica', 'crítica',
        'reservado', 'reservada', 'urgente', 'traslado', 'trasladado', 'trasladada'
      )
    THEN
      RETURN true;
    END IF;
  END LOOP;

  RETURN false;
END;
$$;

REVOKE ALL ON FUNCTION public.detectar_pii_motivo(text) FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.evaluar_solicitud(
  p_solicitud_id uuid,
  p_accion text,
  p_programada_para timestamptz,
  p_motivo_rechazo_id integer,
  p_observacion text,
  p_servicio_notificado boolean
)
RETURNS TABLE (estado text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_solicitud public.solicitud_traslado;
  v_requiere_cama boolean;
  v_motivo public.motivo_rechazo;
  v_observacion text;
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
    -- Solo las claves que requieren cama se evalúan: el flag del catálogo, no el id 4 (D-52, D-55).
    SELECT clave.requiere_cama INTO v_requiere_cama
    FROM public.clave_traslado AS clave
    WHERE clave.id = v_solicitud.clave_id;

    IF v_requiere_cama IS DISTINCT FROM TRUE THEN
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
    IF p_motivo_rechazo_id IS NULL THEN
      RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'motivo_requerido';
    END IF;

    -- La RPC está concedida a `authenticated` y es llamable sin pasar por el endpoint, así que el
    -- catálogo, el largo y el PII de la observación también se validan aquí (D-17, D-55).
    SELECT motivo.* INTO v_motivo
    FROM public.motivo_rechazo AS motivo
    WHERE motivo.id = p_motivo_rechazo_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'motivo_rechazo_invalido';
    END IF;

    -- Motivo de cama: solo aplica a claves que requieren cama (regla del catálogo, D-55).
    IF v_motivo.exige_clave_con_cama THEN
      SELECT clave.requiere_cama INTO v_requiere_cama
      FROM public.clave_traslado AS clave
      WHERE clave.id = v_solicitud.clave_id;

      IF v_requiere_cama IS DISTINCT FROM TRUE THEN
        RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'motivo_no_aplica_a_clave';
      END IF;
    END IF;

    -- CU-04 y P1: el servicio solicitante se notifica al rechazar; la confirmación queda en el evento.
    IF NOT coalesce(p_servicio_notificado, FALSE) THEN
      RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'servicio_no_notificado';
    END IF;

    v_observacion := NULLIF(btrim(p_observacion), '');
    IF v_motivo.exige_observacion AND v_observacion IS NULL THEN
      RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'observacion_requerida';
    END IF;

    IF v_observacion IS NOT NULL THEN
      IF char_length(v_observacion) > 200 THEN
        RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'observacion_larga';
      END IF;

      IF public.detectar_pii_motivo(v_observacion) THEN
        RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'observacion_con_pii';
      END IF;
    END IF;

    PERFORM set_config('kin.motivo_rechazo_id', p_motivo_rechazo_id::text, true);
    PERFORM set_config('kin.observacion_rechazo', coalesce(v_observacion, ''), true);
    PERFORM set_config('kin.servicio_notificado', 'true', true);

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

REVOKE ALL ON FUNCTION public.evaluar_solicitud(uuid, text, timestamptz, integer, text, boolean)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.evaluar_solicitud(uuid, text, timestamptz, integer, text, boolean) TO authenticated;

COMMIT;