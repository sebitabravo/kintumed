-- Auditoría de deuda con los Informes (13-nov-2026). Cambia solo validadores y la rama de sync de tres eventos:
--  * CU-20 3a: si el receptor no firma conformidad, la entrega lleva observación obligatoria (filtro PII completo).
--  * RF-37 / Tabla 56: el incidente lleva descripción con validación anti-RUT y anti-nombre (reemplaza D-104 P-4).
--  * Control de signos: rangos de plausibilidad para presión, FR, HGT y temperatura (mismos que los CHECK de la tabla).
--  * La entrega directa del cliente exige la atención entregada, como el sync (D-105).
BEGIN;

CREATE OR REPLACE FUNCTION public.control_signos_datos_validos(p_datos jsonb)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT jsonb_typeof(p_datos) = 'object'
    AND NOT EXISTS (
      SELECT 1
      FROM jsonb_each(p_datos) AS c(clave, valor)
      WHERE jsonb_typeof(c.valor) IS DISTINCT FROM 'number'
         OR c.clave NOT IN ('fc', 'sat', 'glasgow', 'paSistolica', 'paDiastolica', 'fr', 'hgt', 'temperatura')
         OR (c.clave IN ('fc', 'sat', 'glasgow', 'paSistolica', 'paDiastolica', 'fr', 'hgt')
             AND (c.valor #>> '{}')::numeric <> trunc((c.valor #>> '{}')::numeric))
         OR (c.clave = 'glasgow' AND (c.valor #>> '{}')::numeric NOT BETWEEN 3 AND 15)
         OR (c.clave = 'sat' AND (c.valor #>> '{}')::numeric NOT BETWEEN 50 AND 100)
         OR (c.clave = 'fc' AND (c.valor #>> '{}')::numeric NOT BETWEEN 20 AND 250)
         OR (c.clave = 'paSistolica' AND (c.valor #>> '{}')::numeric NOT BETWEEN 30 AND 270)
         OR (c.clave = 'paDiastolica' AND (c.valor #>> '{}')::numeric NOT BETWEEN 10 AND 245)
         OR (c.clave = 'fr' AND (c.valor #>> '{}')::numeric NOT BETWEEN 0 AND 150)
         OR (c.clave = 'hgt' AND (c.valor #>> '{}')::numeric NOT BETWEEN 20 AND 600)
         OR (c.clave = 'temperatura' AND (c.valor #>> '{}')::numeric NOT BETWEEN 25.0 AND 45.0)
    )
    -- La diastólica no supera a la sistólica (mismo CHECK que la tabla).
    AND NOT (
      p_datos ? 'paSistolica' AND p_datos ? 'paDiastolica'
      AND (p_datos ->> 'paDiastolica')::numeric > (p_datos ->> 'paSistolica')::numeric
    );
$$;

REVOKE ALL ON FUNCTION public.control_signos_datos_validos(jsonb) FROM PUBLIC, anon, authenticated;

-- CASE evita que el cast numérico se evalúe sobre impideContinuar (booleano) o la descripción (texto).
CREATE OR REPLACE FUNCTION public.incidente_datos_validos(p_datos jsonb)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT coalesce(
    jsonb_typeof(p_datos) = 'object'
    AND p_datos ? 'tipoIncidenteId'
    AND p_datos ? 'impideContinuar'
    AND p_datos ? 'descripcion'
    AND NOT EXISTS (
      SELECT 1
      FROM jsonb_each(p_datos) AS c(clave, valor)
      WHERE c.clave NOT IN ('tipoIncidenteId', 'impideContinuar', 'descripcion')
         OR CASE c.clave
              WHEN 'tipoIncidenteId' THEN
                jsonb_typeof(c.valor) IS DISTINCT FROM 'number'
                OR (c.valor #>> '{}')::numeric <> trunc((c.valor #>> '{}')::numeric)
                OR (c.valor #>> '{}')::numeric NOT BETWEEN 1 AND 32767
              WHEN 'descripcion' THEN
                jsonb_typeof(c.valor) IS DISTINCT FROM 'string'
                OR char_length(btrim(c.valor #>> '{}')) NOT BETWEEN 1 AND 200
                OR public.detectar_pii_motivo(btrim(c.valor #>> '{}'), true)
              ELSE jsonb_typeof(c.valor) IS DISTINCT FROM 'boolean'
            END
    ),
    false
  );
$$;

REVOKE ALL ON FUNCTION public.incidente_datos_validos(jsonb) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.entrega_datos_validos(p_datos jsonb)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT coalesce(
    jsonb_typeof(p_datos) = 'object'
    AND p_datos ? 'recintoId'
    AND p_datos ? 'receptorNombre'
    AND p_datos ? 'receptorCargo'
    AND p_datos ? 'conforme'
    AND NOT EXISTS (
      SELECT 1
      FROM jsonb_object_keys(p_datos) AS clave
      WHERE clave NOT IN ('recintoId', 'receptorNombre', 'receptorCargo', 'conforme', 'observacion')
    )
    -- CASE: Postgres no garantiza el orden de los AND; un texto en vez de número devolvería 22P02 y no false.
    AND CASE WHEN jsonb_typeof(p_datos -> 'recintoId') = 'number'
         THEN (p_datos ->> 'recintoId')::numeric = trunc((p_datos ->> 'recintoId')::numeric)
              AND (p_datos ->> 'recintoId')::numeric BETWEEN 1 AND 32767
         ELSE false END
    AND jsonb_typeof(p_datos -> 'conforme') = 'boolean'
    AND jsonb_typeof(p_datos -> 'receptorNombre') = 'string'
    AND char_length(btrim(p_datos ->> 'receptorNombre')) BETWEEN 1 AND 80
    AND jsonb_typeof(p_datos -> 'receptorCargo') = 'string'
    AND char_length(btrim(p_datos ->> 'receptorCargo')) BETWEEN 1 AND 60
    AND NOT public.detectar_pii_motivo(btrim(p_datos ->> 'receptorNombre'), false)
    AND NOT public.detectar_pii_motivo(btrim(p_datos ->> 'receptorCargo'), true)
    -- CU-20 3a: «no conforme» exige observación; con conformidad la observación es opcional.
    AND (
      NOT (p_datos ? 'observacion')
      OR (
        jsonb_typeof(p_datos -> 'observacion') = 'string'
        AND char_length(btrim(p_datos ->> 'observacion')) BETWEEN 1 AND 200
        AND NOT public.detectar_pii_motivo(btrim(p_datos ->> 'observacion'), true)
      )
    )
    AND CASE WHEN jsonb_typeof(p_datos -> 'conforme') = 'boolean'
         THEN (p_datos ->> 'conforme')::boolean OR p_datos ? 'observacion'
         ELSE false END,
    false
  );
$$;

REVOKE ALL ON FUNCTION public.entrega_datos_validos(jsonb) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.entrega_paciente_validar()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_vigente boolean;
  v_estado text;
BEGIN
  IF auth.uid() IS NULL
     OR public.rol_actual() IS DISTINCT FROM 'tripulacion'
     OR NOT public.usuario_asignado_a_atencion(NEW.atencion_id) THEN
    RETURN NEW;
  END IF;

  IF NOT public.entrega_datos_validos(jsonb_strip_nulls(jsonb_build_object(
    'recintoId', NEW.recinto_id,
    'receptorNombre', NEW.receptor_nombre,
    'receptorCargo', NEW.receptor_cargo,
    'conforme', NEW.conforme,
    'observacion', NEW.observacion
  ))) THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'dato_invalido';
  END IF;

  SELECT r.vigente INTO v_vigente
  FROM public.recinto AS r
  WHERE r.id = NEW.recinto_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'recinto_no_encontrado';
  END IF;
  IF v_vigente IS DISTINCT FROM TRUE THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'catalogo_inactivo';
  END IF;

  -- La entrega sigue al hito 'entrega' (en_curso → entregada), por sync o por escritura directa.
  SELECT a.estado INTO v_estado
  FROM public.atencion_traslado AS a
  WHERE a.id = NEW.atencion_id;
  IF v_estado IS DISTINCT FROM 'entregada' THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'estado_invalido';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.entrega_paciente AS e
    WHERE e.atencion_id = NEW.atencion_id
  ) THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'entrega_duplicada';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.entrega_paciente_validar() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.sincronizar_eventos(p_eventos jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_item jsonb;
  v_id uuid;
  v_usuario_id uuid;
  v_agregado text;
  v_agregado_id uuid;
  v_tipo text;
  v_ocurrido_en timestamptz;
  v_datos jsonb;
  v_existente public.evento;
  v_hito_existente record;
  v_atencion public.atencion_traslado;
  v_codigo_hito text;
  v_tipo_hito_id smallint;
  v_checklist_tipo text;
  v_item_raw jsonb;
  v_item_texto text;
  v_item_int integer;
  v_item_id smallint;
  v_faltantes text[];
  v_solicitud public.solicitud_traslado;
  v_resultados jsonb := '[]'::jsonb;
BEGIN
  IF auth.uid() IS NULL OR public.rol_actual() IS DISTINCT FROM 'tripulacion' THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'rol_no_autorizado';
  END IF;

  IF p_eventos IS NULL OR jsonb_typeof(p_eventos) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'lote_invalido';
  END IF;

  IF jsonb_array_length(p_eventos) < 1 OR jsonb_array_length(p_eventos) > 50 THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'lote_invalido';
  END IF;

  FOR v_item IN SELECT value FROM jsonb_array_elements(p_eventos) LOOP
    IF jsonb_typeof(v_item) IS DISTINCT FROM 'object' THEN
      RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'dato_invalido';
    END IF;

    IF (v_item->>'id') IS NULL
       OR (v_item->>'usuarioId') IS NULL
       OR (v_item->>'agregado') IS NULL
       OR (v_item->>'agregadoId') IS NULL
       OR (v_item->>'tipo') IS NULL
       OR (v_item->>'ocurridoEn') IS NULL
       OR jsonb_typeof(v_item->'datos') IS DISTINCT FROM 'object' THEN
      RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'dato_invalido';
    END IF;

    v_id := (v_item->>'id')::uuid;
    v_usuario_id := (v_item->>'usuarioId')::uuid;
    v_agregado := v_item->>'agregado';
    v_agregado_id := (v_item->>'agregadoId')::uuid;
    v_tipo := v_item->>'tipo';
    v_ocurrido_en := (v_item->>'ocurridoEn')::timestamptz;
    v_datos := v_item->'datos';

    IF v_usuario_id IS DISTINCT FROM auth.uid() THEN
      RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'usuario_no_coincide';
    END IF;

    IF v_agregado IS DISTINCT FROM 'atencion' THEN
      RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'dato_invalido';
    END IF;

    IF left(v_tipo, 5) = 'hito_' THEN
      v_codigo_hito := substring(v_tipo from 6);
      IF v_codigo_hito !~ '^[a-z_]{1,15}$' THEN
        RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'dato_invalido';
      END IF;
      IF EXISTS (
        SELECT 1
        FROM jsonb_object_keys(v_datos) AS clave
        WHERE clave NOT IN ('tipoHito', 'tipo_hito')
      ) THEN
        RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'dato_invalido';
      END IF;
      IF (v_datos ? 'tipoHito' AND (v_datos->>'tipoHito') IS DISTINCT FROM v_codigo_hito)
         OR (v_datos ? 'tipo_hito' AND (v_datos->>'tipo_hito') IS DISTINCT FROM v_codigo_hito) THEN
        RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'dato_invalido';
      END IF;

      SELECT t.id INTO v_tipo_hito_id
      FROM public.tipo_hito AS t
      WHERE t.codigo = v_codigo_hito;

      IF NOT FOUND THEN
        RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'tipo_hito_no_encontrado';
      END IF;

      v_datos := jsonb_build_object('tipo_hito', v_codigo_hito);

    ELSIF v_tipo IN ('checklist_marcado', 'checklist_desmarcado') THEN
      IF EXISTS (
        SELECT 1
        FROM jsonb_object_keys(v_datos) AS clave
        WHERE clave NOT IN ('tipo', 'itemId', 'item_id')
      ) THEN
        RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'dato_invalido';
      END IF;
      v_checklist_tipo := v_datos->>'tipo';
      IF v_datos ? 'itemId' AND v_datos ? 'item_id'
         AND (v_datos->'itemId') IS DISTINCT FROM (v_datos->'item_id') THEN
        RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'dato_invalido';
      END IF;
      v_item_raw := coalesce(v_datos->'itemId', v_datos->'item_id');

      IF (v_checklist_tipo IS DISTINCT FROM 'preparacion' AND v_checklist_tipo IS DISTINCT FROM 'documento')
         OR v_item_raw IS NULL
         OR jsonb_typeof(v_item_raw) IS DISTINCT FROM 'number' THEN
        RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'dato_invalido';
      END IF;

      v_item_texto := v_item_raw #>> '{}';
      IF v_item_texto !~ '^[0-9]{1,5}$' THEN
        RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'dato_invalido';
      END IF;

      v_item_int := v_item_texto::integer;
      IF v_item_int < 1 OR v_item_int > 32767 THEN
        RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'dato_invalido';
      END IF;
      v_item_id := v_item_int::smallint;

      IF v_checklist_tipo = 'preparacion' THEN
        IF NOT EXISTS (SELECT 1 FROM public.preparacion_tipo WHERE id = v_item_id) THEN
          RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'item_no_encontrado';
        END IF;
      ELSE
        IF NOT EXISTS (SELECT 1 FROM public.documento_tipo WHERE id = v_item_id) THEN
          RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'item_no_encontrado';
        END IF;
      END IF;

      v_datos := jsonb_build_object('tipo', v_checklist_tipo, 'item_id', v_item_id);

    ELSIF v_tipo = 'control_signos' THEN
      IF NOT public.control_signos_datos_validos(v_datos) THEN
        RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'dato_invalido';
      END IF;

    ELSIF v_tipo = 'incidente' THEN
      IF NOT public.incidente_datos_validos(v_datos) THEN
        RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'dato_invalido';
      END IF;
      IF NOT EXISTS (
        SELECT 1
        FROM public.tipo_incidente AS t
        WHERE t.id = (v_datos->>'tipoIncidenteId')::smallint
      ) THEN
        RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'tipo_incidente_no_encontrado';
      END IF;
      -- RF-37: la descripción se normaliza antes de comparar duplicados, igual que la entrega.
      v_datos := jsonb_build_object(
        'tipoIncidenteId', (v_datos->>'tipoIncidenteId')::integer,
        'impideContinuar', (v_datos->>'impideContinuar')::boolean,
        'descripcion', btrim(v_datos->>'descripcion')
      );

    ELSIF v_tipo = 'entrega' THEN
      IF NOT public.entrega_datos_validos(v_datos) THEN
        RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'dato_invalido';
      END IF;
      -- Normaliza antes de comparar duplicados y de guardar el evento: el mismo UUID con la misma carga responde duplicado.
      v_datos := jsonb_strip_nulls(jsonb_build_object(
        'recintoId', (v_datos->>'recintoId')::integer,
        'receptorNombre', btrim(v_datos->>'receptorNombre'),
        'receptorCargo', btrim(v_datos->>'receptorCargo'),
        'conforme', (v_datos->>'conforme')::boolean,
        'observacion', nullif(btrim(v_datos->>'observacion'), '')
      ));

    ELSIF v_tipo = 'cerrar_atencion' THEN
      -- El cierre no lleva datos: la completitud la calcula la base, no el dispositivo.
      IF v_datos <> '{}'::jsonb THEN
        RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'dato_invalido';
      END IF;

    ELSE
      RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'dato_invalido';
    END IF;

    SELECT a.* INTO v_atencion
    FROM public.atencion_traslado AS a
    WHERE a.id = v_agregado_id
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'atencion_no_encontrada';
    END IF;

    IF NOT public.usuario_asignado_a_atencion(v_agregado_id) THEN
      RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'rol_no_autorizado';
    END IF;

    SELECT e.* INTO v_existente
    FROM public.evento AS e
    WHERE e.id = v_id;

    IF FOUND THEN
      IF v_existente.actor_id = auth.uid()
         AND v_existente.agregado = v_agregado
         AND v_existente.agregado_id = v_agregado_id
         AND v_existente.tipo = v_tipo
         AND v_existente.ocurrido_en = v_ocurrido_en
         AND coalesce(v_existente.datos, '{}'::jsonb) = v_datos THEN
        v_resultados := v_resultados || jsonb_build_array(
          jsonb_build_object('id', v_id, 'estado', 'duplicado')
        );
        CONTINUE;
      END IF;

      v_resultados := v_resultados || jsonb_build_array(
        jsonb_build_object('id', v_id, 'estado', 'en_revision')
      );
      CONTINUE;
    END IF;

    SELECT
      h.atencion_id,
      h.ocurrido_en,
      h.registrado_por,
      t.codigo AS tipo_codigo,
      coalesce(e.datos, jsonb_build_object('tipo_hito', t.codigo)) AS evento_datos
    INTO v_hito_existente
    FROM public.hito_atencion AS h
    JOIN public.tipo_hito AS t ON t.id = h.tipo_hito_id
    LEFT JOIN public.evento AS e ON e.id = h.evento_id
    WHERE h.id = v_id;

    IF FOUND THEN
      IF v_hito_existente.registrado_por = auth.uid()
         AND v_agregado = 'atencion'
         AND v_hito_existente.atencion_id = v_agregado_id
         AND v_tipo = ('hito_' || v_hito_existente.tipo_codigo)
         AND v_hito_existente.ocurrido_en = v_ocurrido_en
         AND v_hito_existente.evento_datos = v_datos THEN
        v_resultados := v_resultados || jsonb_build_array(
          jsonb_build_object('id', v_id, 'estado', 'duplicado')
        );
        CONTINUE;
      END IF;

      v_resultados := v_resultados || jsonb_build_array(
        jsonb_build_object('id', v_id, 'estado', 'en_revision')
      );
      CONTINUE;
    END IF;

    IF v_atencion.estado = 'cerrada' THEN
      RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'estado_invalido';
    END IF;

    -- CU-18 y CU-19 solo mientras el móvil va en ruta (D-104, P-1). La entrega se valida en el trigger de entrega_paciente.
    -- CU-23 (D-106): el control de signos que falta puede completarse con la atención entregada, hasta el cierre.
    IF (v_tipo = 'incidente' AND v_atencion.estado NOT IN ('despachada', 'en_curso'))
       OR (v_tipo = 'control_signos' AND v_atencion.estado NOT IN ('despachada', 'en_curso', 'entregada')) THEN
      RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'estado_invalido';
    END IF;

    IF v_tipo = 'cerrar_atencion' THEN
      -- Orden fijo de bloqueos: atención (ya tomado) y luego solicitud.
      SELECT s.* INTO v_solicitud
      FROM public.solicitud_traslado AS s
      WHERE s.id = v_atencion.solicitud_id
      FOR UPDATE;

      -- Fig. 9: el cierre exige la atención entregada y `disponible` ya registrado (CU-21, precondición).
      IF v_atencion.estado IS DISTINCT FROM 'entregada'
         OR v_solicitud.estado IS DISTINCT FROM 'entregada'
         OR NOT EXISTS (
           SELECT 1
           FROM public.hito_atencion AS h
           JOIN public.tipo_hito AS t ON t.id = h.tipo_hito_id
           WHERE h.atencion_id = v_agregado_id AND t.codigo = 'disponible'
         ) THEN
        RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'estado_invalido';
      END IF;

      -- CU-23: la lista de lo que falta viaja en DETAIL; la excepción deshace todo el efecto del evento.
      v_faltantes := public.atencion_faltantes_cierre(v_agregado_id);
      IF cardinality(v_faltantes) > 0 THEN
        RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'cierre_incompleto',
          DETAIL = array_to_string(v_faltantes, ',');
      END IF;
    END IF;

    PERFORM set_config('kin.sync_activo', '1', true);
    PERFORM set_config('kin.sync_evento_id', v_id::text, true);
    PERFORM set_config('kin.sync_ocurrido_en', v_ocurrido_en::text, true);
    PERFORM set_config('kin.sync_datos', v_datos::text, true);

    IF left(v_tipo, 5) = 'hito_' THEN
      INSERT INTO public.hito_atencion (
        id, atencion_id, tipo_hito_id, ocurrido_en, registrado_por, evento_id
      ) VALUES (
        v_id, v_agregado_id, v_tipo_hito_id, v_ocurrido_en, auth.uid(), v_id
      );
    ELSIF v_tipo = 'control_signos' THEN
      INSERT INTO public.control_signos (
        id, atencion_id, medido_en, fc, sat, pa_sistolica, pa_diastolica,
        fr, temperatura, hgt, glasgow, registrado_por
      ) VALUES (
        v_id, v_agregado_id, v_ocurrido_en,
        (v_datos->>'fc')::smallint,
        (v_datos->>'sat')::smallint,
        (v_datos->>'paSistolica')::smallint,
        (v_datos->>'paDiastolica')::smallint,
        (v_datos->>'fr')::smallint,
        (v_datos->>'temperatura')::numeric(3, 1),
        (v_datos->>'hgt')::smallint,
        (v_datos->>'glasgow')::smallint,
        auth.uid()
      );
    ELSIF v_tipo = 'incidente' THEN
      INSERT INTO public.incidente (
        id, atencion_id, tipo_incidente_id, ocurrido_en, descripcion, impide_continuar
      ) VALUES (
        v_id, v_agregado_id,
        (v_datos->>'tipoIncidenteId')::smallint,
        v_ocurrido_en,
        v_datos->>'descripcion',
        (v_datos->>'impideContinuar')::boolean
      );
    ELSIF v_tipo = 'entrega' THEN
      INSERT INTO public.entrega_paciente (
        id, atencion_id, recinto_id, receptor_nombre, receptor_cargo, entregado_en, conforme, observacion
      ) VALUES (
        v_id, v_agregado_id,
        (v_datos->>'recintoId')::smallint,
        v_datos->>'receptorNombre',
        v_datos->>'receptorCargo',
        v_ocurrido_en,
        (v_datos->>'conforme')::boolean,
        v_datos->>'observacion'
      );
    ELSIF v_tipo = 'cerrar_atencion' THEN
      UPDATE public.atencion_traslado
      SET estado = 'cerrada', cerrada_en = v_ocurrido_en
      WHERE id = v_agregado_id;

      -- D-106: en un traslado completado la clave final es la misma clave de la solicitud.
      UPDATE public.solicitud_traslado
      SET estado = 'cerrada', clave_final_id = v_solicitud.clave_id
      WHERE id = v_solicitud.id;

      INSERT INTO public.evento (
        id, agregado, agregado_id, tipo, estado_anterior, estado_nuevo,
        datos, actor_id, origen, ocurrido_en, recibido_en
      ) VALUES (
        v_id, 'atencion', v_agregado_id, 'cerrar_atencion', 'entregada', 'cerrada',
        v_datos, auth.uid(), 'pwa', v_ocurrido_en, now()
      );
    ELSE
      IF v_tipo = 'checklist_marcado' THEN
        IF v_checklist_tipo = 'preparacion' THEN
          INSERT INTO public.preparacion_atencion (atencion_id, preparacion_tipo_id)
          VALUES (v_agregado_id, v_item_id);
        ELSE
          INSERT INTO public.documento_atencion (atencion_id, documento_tipo_id)
          VALUES (v_agregado_id, v_item_id);
        END IF;
      ELSE
        IF v_checklist_tipo = 'preparacion' THEN
          DELETE FROM public.preparacion_atencion
          WHERE atencion_id = v_agregado_id AND preparacion_tipo_id = v_item_id;
        ELSE
          DELETE FROM public.documento_atencion
          WHERE atencion_id = v_agregado_id AND documento_tipo_id = v_item_id;
        END IF;

        IF NOT FOUND THEN
          RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'checklist_sin_cambio';
        END IF;
      END IF;
    END IF;

    PERFORM set_config('kin.sync_activo', '', true);
    PERFORM set_config('kin.sync_evento_id', '', true);
    PERFORM set_config('kin.sync_ocurrido_en', '', true);
    PERFORM set_config('kin.sync_datos', '', true);

    v_resultados := v_resultados || jsonb_build_array(
      jsonb_build_object('id', v_id, 'estado', 'aceptado')
    );
  END LOOP;

  RETURN jsonb_build_object('resultados', v_resultados);
END;
$$;

REVOKE ALL ON FUNCTION public.sincronizar_eventos(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sincronizar_eventos(jsonb) TO authenticated;

COMMIT;
