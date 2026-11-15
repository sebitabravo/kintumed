-- CU-02 paso 3 / SP 1.1 (Informe 2): el alta registra los requerimientos y condiciones del paciente. Reemplaza la
-- firma de 00021 con un noveno parámetro opcional; las llamadas de ocho argumentos siguen funcionando.
BEGIN;

DROP FUNCTION public.registrar_solicitud(smallint, smallint, smallint, smallint, smallint, text, text, text);

CREATE FUNCTION public.registrar_solicitud(
  p_clave_id smallint,
  p_via_ingreso_id smallint,
  p_servicio_origen_id smallint,
  p_destino_solicitado_id smallint,
  p_tipo_movil_req_id smallint,
  p_paciente_codigo text,
  p_sala_cama_origen text,
  p_observaciones text,
  p_requerimientos smallint[] DEFAULT '{}'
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
BEGIN
  -- Doble autorización: el endpoint ya lo exige, la función no confía en el cliente.
  IF v_actor IS NULL OR public.rol_actual() IS DISTINCT FROM 'operadora' THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'rol_no_autorizado';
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
    -- DO NOTHING + relectura: si dos altas simultáneas crean el mismo código, la segunda reusa la fila.
    -- El alias `nuevo` desambigua `id` del parámetro OUT homónimo de RETURNS TABLE.
    INSERT INTO public.paciente AS nuevo (codigo_sintetico, es_sintetico)
    VALUES (p_paciente_codigo, TRUE)
    ON CONFLICT (codigo_sintetico) DO NOTHING
    RETURNING nuevo.id INTO v_paciente_id;

    IF v_paciente_id IS NULL THEN
      SELECT paciente.id INTO v_paciente_id
      FROM public.paciente AS paciente
      WHERE paciente.codigo_sintetico = p_paciente_codigo;
    END IF;
  END IF;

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
    origen,
    ocurrido_en,
    recibido_en
  ) VALUES (
    gen_random_uuid(),
    'solicitud_traslado',
    v_solicitud.id,
    'registrar',
    NULL,
    'registrada',
    v_actor,
    'web',
    now(),
    now()
  );

  RETURN QUERY SELECT v_solicitud.id, v_solicitud.folio;
END;
$$;

REVOKE ALL ON FUNCTION public.registrar_solicitud(smallint, smallint, smallint, smallint, smallint, text, text, text, smallint[])
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.registrar_solicitud(smallint, smallint, smallint, smallint, smallint, text, text, text, smallint[])
  TO authenticated;

COMMIT;
