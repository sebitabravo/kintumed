BEGIN;

CREATE OR REPLACE FUNCTION public.rechazar_pii_texto_solicitud()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF public.detectar_pii_motivo(NEW.observaciones, TRUE)
    OR public.detectar_pii_motivo(NEW.sala_cama_origen, FALSE)
    OR public.detectar_pii_motivo(NEW.servicio_sala_cama_destino, FALSE)
    OR public.detectar_pii_motivo(NEW.solicitante_cargo, TRUE)
  THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'texto_con_pii';
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE TRIGGER solicitud_rechazar_pii_texto
BEFORE INSERT OR UPDATE OF observaciones, sala_cama_origen, servicio_sala_cama_destino, solicitante_cargo
ON public.solicitud_traslado
FOR EACH ROW EXECUTE FUNCTION public.rechazar_pii_texto_solicitud();

CREATE FUNCTION public.registrar_solicitud(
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
  p_solicitante_cargo text,
  p_dias_espera smallint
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

  v_contenido := jsonb_build_array(
    p_clave_id, p_via_ingreso_id, p_servicio_origen_id, p_destino_solicitado_id,
    p_tipo_movil_req_id, p_paciente_codigo, p_sala_cama_origen, p_observaciones,
    ARRAY(SELECT r FROM unnest(v_requerimientos) AS r ORDER BY r)
  );
  -- La huella de 00062 permite recuperar folios de altas anteriores sin campos logísticos.
  IF v_cargo IS NOT NULL OR p_dias_espera IS NOT NULL THEN
    v_contenido := v_contenido || jsonb_build_array(v_cargo, p_dias_espera);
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
    solicitante_cargo,
    dias_espera,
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
    jsonb_build_object('huella_alta', v_huella),
    'web',
    now(),
    now()
  );

  RETURN QUERY SELECT v_solicitud.id, v_solicitud.folio;
END;
$$;

REVOKE ALL ON FUNCTION public.registrar_solicitud(
  smallint, smallint, smallint, smallint, smallint, text, text, text, smallint[], uuid, text, smallint
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.registrar_solicitud(
  smallint, smallint, smallint, smallint, smallint, text, text, text, smallint[], uuid, text, smallint
) TO authenticated;

-- Mantiene la interfaz de los clientes anteriores durante el despliegue.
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
  p_operacion_id uuid
)
RETURNS TABLE (id uuid, folio integer)
LANGUAGE sql
SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT alta.id, alta.folio
  FROM public.registrar_solicitud(
    p_clave_id, p_via_ingreso_id, p_servicio_origen_id, p_destino_solicitado_id,
    p_tipo_movil_req_id, p_paciente_codigo, p_sala_cama_origen, p_observaciones,
    p_requerimientos, p_operacion_id, NULL::text, NULL::smallint
  ) AS alta;
$$;

COMMIT;
