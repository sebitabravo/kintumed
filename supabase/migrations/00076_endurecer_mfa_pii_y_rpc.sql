-- Endurecimiento posauditoría de defensa:
-- 1. SA-003: rol_actual() exige aal2 cuando la cuenta tiene un factor MFA verificado en auth.mfa_factors;
--    usuario_asignado_a_atencion delega en rol_actual(); se retira usuario_insert para que todas las altas
--    pasen por las RPC auditadas (00031), igual que 00003 (DELETE) y 00070 (UPDATE).
-- 2. SA-004: trigger anti-PII sobre public.paciente.prevision en INSERT y UPDATE directo (SP 1.1).
-- 3. SA-006: consolidación de public.registrar_solicitud en una sola sobrecarga canónica de 15 parámetros
--    con valores por defecto para los 5 opcionales, retirando copias históricas duplicadas (00053..00074).
-- 4. SA-010: search_path = '' en las funciones SECURITY DEFINER heredadas de 00001 y 00004.

BEGIN;

-- 1. Funciones auxiliares de RLS y sincronización de rol con search_path = '' y exigencia de aal2 para MFA.
CREATE OR REPLACE FUNCTION public.rol_actual()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT r.codigo
  FROM public.usuario AS u
  JOIN public.rol AS r ON r.id = u.rol_id
  WHERE u.id = auth.uid()
    AND u.activo IS TRUE
    AND (
      NOT EXISTS (
        SELECT 1
        FROM auth.mfa_factors AS mf
        WHERE mf.user_id = u.id
          AND mf.status = 'verified'
      )
      OR COALESCE(auth.jwt() ->> 'aal', '') = 'aal2'
    )
$$;

CREATE OR REPLACE FUNCTION public.usuario_asignado_a_atencion(p_atencion_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT public.rol_actual() = 'tripulacion'
    AND EXISTS (
      SELECT 1
      FROM public.tripulante_atencion AS ta
      WHERE ta.atencion_id = p_atencion_id
        AND ta.usuario_id = auth.uid()
    )
$$;

CREATE OR REPLACE FUNCTION public.usuario_asignado_a_solicitud(p_solicitud_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.atencion_traslado AS a
    WHERE a.solicitud_id = p_solicitud_id
      AND public.usuario_asignado_a_atencion(a.id)
  )
$$;

CREATE OR REPLACE FUNCTION public.puede_leer_solicitud(p_solicitud_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT public.rol_actual() IN ('operadora', 'gestor_cama', 'jefatura', 'admin', 'auditor')
      OR (public.rol_actual() = 'tripulacion'
          AND public.usuario_asignado_a_solicitud(p_solicitud_id))
$$;

CREATE OR REPLACE FUNCTION public.puede_leer_paciente(p_paciente_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.solicitud_traslado AS s
    WHERE s.paciente_id = p_paciente_id
      AND public.puede_leer_solicitud(s.id)
  )
$$;

CREATE OR REPLACE FUNCTION public.sincronizar_rol_jwt()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  UPDATE auth.users AS au
  SET raw_app_meta_data = CASE
    WHEN NEW.activo THEN
      (coalesce(au.raw_app_meta_data, '{}'::jsonb) - 'user_role')
        || jsonb_build_object('role', (SELECT r.codigo FROM public.rol AS r WHERE r.id = NEW.rol_id))
    ELSE coalesce(au.raw_app_meta_data, '{}'::jsonb) - 'role' - 'user_role'
  END
  WHERE au.id = NEW.id;
  RETURN NEW;
END
$$;

REVOKE ALL ON FUNCTION public.sincronizar_rol_jwt() FROM PUBLIC, anon, authenticated;

-- Todas las altas y cambios en public.usuario van por las RPC auditadas de 00031 con service_role.
DROP POLICY IF EXISTS usuario_insert ON public.usuario;

-- 2. Trigger anti-PII en public.paciente.prevision (protege también INSERT directo de SP 1.1).
CREATE OR REPLACE FUNCTION public.paciente_bloquear_pii_prevision()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.prevision IS NOT NULL AND public.detectar_pii_motivo(NEW.prevision, TRUE) THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'texto_con_pii';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.paciente_bloquear_pii_prevision() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS paciente_bloquear_pii_prevision ON public.paciente;
CREATE TRIGGER paciente_bloquear_pii_prevision
  BEFORE INSERT OR UPDATE OF prevision ON public.paciente
  FOR EACH ROW
  EXECUTE FUNCTION public.paciente_bloquear_pii_prevision();

-- 3. Consolidación de public.registrar_solicitud en una única sobrecarga canónica.
DROP FUNCTION IF EXISTS public.registrar_solicitud(
  smallint, smallint, smallint, smallint, smallint, text, text, text, smallint[]
);
DROP FUNCTION IF EXISTS public.registrar_solicitud(
  smallint, smallint, smallint, smallint, smallint, text, text, text, smallint[], uuid
);
DROP FUNCTION IF EXISTS public.registrar_solicitud(
  smallint, smallint, smallint, smallint, smallint, text, text, text, smallint[], uuid, text, smallint
);
DROP FUNCTION IF EXISTS public.registrar_solicitud(
  smallint, smallint, smallint, smallint, smallint, text, text, text, smallint[], uuid, text, smallint, smallint, text
);

CREATE OR REPLACE FUNCTION public.registrar_solicitud(
  p_clave_id smallint,
  p_via_ingreso_id smallint,
  p_servicio_origen_id smallint,
  p_destino_solicitado_id smallint,
  p_tipo_movil_req_id smallint,
  p_paciente_codigo text,
  p_sala_cama_origen text,
  p_observaciones text,
  p_requerimientos smallint[],
  p_operacion_id uuid,
  p_solicitante_cargo text DEFAULT NULL,
  p_dias_espera smallint DEFAULT NULL,
  p_edad smallint DEFAULT NULL,
  p_prevision text DEFAULT NULL,
  p_registro_diferido boolean DEFAULT FALSE
)
RETURNS TABLE (id uuid, folio integer)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_paciente_id uuid;
  v_solicitud public.solicitud_traslado;
  v_requerimientos smallint[] := coalesce(p_requerimientos, '{}');
  v_cargo text := nullif(btrim(p_solicitante_cargo), '');
  v_edad smallint := p_edad;
  v_prevision text := nullif(btrim(p_prevision), '');
  v_edad_existente smallint;
  v_prevision_existente text;
  v_contenido jsonb;
  v_huella text;
  v_evento public.evento;
BEGIN
  -- Doble autorización: el endpoint ya lo exige, la función no confía en el cliente.
  IF v_actor IS NULL OR public.rol_actual() IS DISTINCT FROM 'operadora' THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'rol_no_autorizado';
  END IF;

  IF p_operacion_id IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'clave_operacion_invalida';
  END IF;

  IF p_dias_espera < 0 THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'dias_espera_invalidos';
  END IF;

  IF v_edad < 0 THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'edad_invalida';
  END IF;

  IF char_length(v_prevision) > 20 THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'prevision_invalida';
  END IF;

  IF public.detectar_pii_motivo(v_prevision, TRUE) THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'texto_con_pii';
  END IF;

  IF p_registro_diferido IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'registro_diferido_invalido';
  END IF;

  v_contenido := jsonb_build_array(
    p_clave_id, p_via_ingreso_id, p_servicio_origen_id, p_destino_solicitado_id,
    p_tipo_movil_req_id, p_paciente_codigo, p_sala_cama_origen, p_observaciones,
    ARRAY(SELECT r FROM unnest(v_requerimientos) AS r ORDER BY r)
  );
  -- La huella de 00062 permite recuperar folios de altas anteriores sin campos logísticos.
  IF v_cargo IS NOT NULL OR p_dias_espera IS NOT NULL THEN
    v_contenido := v_contenido || jsonb_build_array(v_cargo, p_dias_espera);
  END IF;
  IF v_edad IS NOT NULL OR v_prevision IS NOT NULL THEN
    v_contenido := v_contenido || jsonb_build_array(v_edad, v_prevision);
  END IF;
  -- Mantiene las huellas anteriores sin cambios: solo la marca verdadera amplía el contrato.
  IF p_registro_diferido THEN
    v_contenido := v_contenido || jsonb_build_array(TRUE);
  END IF;
  v_huella := encode(sha256(convert_to(v_contenido::text, 'UTF8')), 'hex');

  -- El bloqueo se libera con la transacción y serializa los reintentos del mismo UUID.
  PERFORM pg_advisory_xact_lock(hashtextextended(p_operacion_id::text, 709271));
  SELECT e.* INTO v_evento FROM public.evento AS e WHERE e.id = p_operacion_id;
  IF FOUND THEN
    IF v_evento.agregado IS DISTINCT FROM 'solicitud_traslado'
      OR v_evento.tipo IS DISTINCT FROM 'registrar'
      OR v_evento.actor_id IS DISTINCT FROM v_actor
      OR (v_evento.datos->>'huella_alta') IS DISTINCT FROM v_huella
    THEN
      RAISE EXCEPTION USING ERRCODE = '23505', MESSAGE = 'operacion_en_conflicto';
    END IF;
    RETURN QUERY
    SELECT s.id, s.folio FROM public.solicitud_traslado AS s WHERE s.id = v_evento.agregado_id;
    RETURN;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.clave_traslado AS clave
    WHERE clave.id = p_clave_id
      AND clave.vigente IS TRUE
  ) THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'clave_no_vigente';
  END IF;

  -- SP 1.1: requerimientos y condiciones del paciente. Sin repetidos, vigentes y del catálogo.
  IF cardinality(v_requerimientos) > 0 AND (
    (SELECT count(DISTINCT r) FROM unnest(v_requerimientos) AS r) <> cardinality(v_requerimientos)
    OR (SELECT count(*) FROM public.requerimiento AS req
        WHERE req.id = ANY (v_requerimientos) AND req.vigente) <> cardinality(v_requerimientos)
  ) THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'requerimiento_invalido';
  END IF;

  IF p_paciente_codigo IS NULL OR p_paciente_codigo !~ '^PAC-[0-9]+$' THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'paciente_invalido';
  END IF;

  SELECT paciente.id INTO v_paciente_id
  FROM public.paciente AS paciente
  WHERE paciente.codigo_sintetico = p_paciente_codigo;

  IF v_paciente_id IS NULL THEN
    -- La fila conserva solo el código sintético y los dos datos opcionales del paciente sintético.
    INSERT INTO public.paciente AS nuevo (codigo_sintetico, es_sintetico, edad, prevision)
    VALUES (p_paciente_codigo, TRUE, v_edad, v_prevision)
    ON CONFLICT (codigo_sintetico) DO NOTHING
    RETURNING nuevo.id INTO v_paciente_id;

    IF v_paciente_id IS NULL THEN
      SELECT paciente.id INTO v_paciente_id
      FROM public.paciente AS paciente
      WHERE paciente.codigo_sintetico = p_paciente_codigo;
    END IF;
  END IF;

  SELECT paciente.edad, paciente.prevision
  INTO v_edad_existente, v_prevision_existente
  FROM public.paciente AS paciente
  WHERE paciente.id = v_paciente_id
  FOR UPDATE;

  IF v_edad IS NOT NULL AND v_edad_existente IS NOT NULL
    AND v_edad IS DISTINCT FROM v_edad_existente
  THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'edad_paciente_en_conflicto';
  END IF;
  IF v_prevision IS NOT NULL AND v_prevision_existente IS NOT NULL
    AND v_prevision IS DISTINCT FROM v_prevision_existente
  THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'prevision_paciente_en_conflicto';
  END IF;

  UPDATE public.paciente AS paciente
  SET edad = coalesce(paciente.edad, v_edad),
      prevision = coalesce(paciente.prevision, v_prevision)
  WHERE paciente.id = v_paciente_id;

  INSERT INTO public.solicitud_traslado (
    recibida_en,
    via_ingreso_id,
    operadora_id,
    clave_id,
    servicio_origen_id,
    sala_cama_origen,
    paciente_id,
    destino_solicitado_id,
    tipo_movil_req_id,
    estado,
    observaciones,
    solicitante_cargo,
    dias_espera,
    registro_diferido,
    creada_en
  ) VALUES (
    now(),
    p_via_ingreso_id,
    v_actor,
    p_clave_id,
    p_servicio_origen_id,
    p_sala_cama_origen,
    v_paciente_id,
    p_destino_solicitado_id,
    p_tipo_movil_req_id,
    'registrada',
    p_observaciones,
    v_cargo,
    p_dias_espera,
    p_registro_diferido,
    now()
  )
  RETURNING * INTO v_solicitud;

  INSERT INTO public.solicitud_requerimiento (solicitud_id, requerimiento_id)
  SELECT v_solicitud.id, r FROM unnest(v_requerimientos) AS r;

  INSERT INTO public.evento (
    id,
    agregado,
    agregado_id,
    tipo,
    estado_anterior,
    estado_nuevo,
    actor_id,
    datos,
    origen,
    ocurrido_en,
    recibido_en
  ) VALUES (
    p_operacion_id,
    'solicitud_traslado',
    v_solicitud.id,
    'registrar',
    NULL,
    'registrada',
    v_actor,
    CASE WHEN p_registro_diferido
      THEN jsonb_build_object('huella_alta', v_huella, 'registro_diferido', TRUE)
      ELSE jsonb_build_object('huella_alta', v_huella)
    END,
    'web',
    now(),
    now()
  );

  RETURN QUERY SELECT v_solicitud.id, v_solicitud.folio;
END;
$$;

REVOKE ALL ON FUNCTION public.registrar_solicitud(
  smallint, smallint, smallint, smallint, smallint, text, text, text,
  smallint[], uuid, text, smallint, smallint, text, boolean
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.registrar_solicitud(
  smallint, smallint, smallint, smallint, smallint, text, text, text,
  smallint[], uuid, text, smallint, smallint, text, boolean
) TO authenticated;

COMMIT;
