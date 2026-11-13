-- Anexo A del Informe 2: `dispositivo` («UUID generado al instalar la PWA») y `evento.dispositivo_id`. La PWA envía el
-- UUID de su instalación en cada evento del sync; la base registra el dispositivo y lo anota en los eventos que se
-- generan durante ese sync (hito, control, incidente, entrega, liberación del móvil y cierre).
BEGIN;

CREATE OR REPLACE FUNCTION public.evento_anotar_dispositivo()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  IF NEW.dispositivo_id IS NULL AND coalesce(current_setting('kin.sync_activo', true), '') = '1' THEN
    NEW.dispositivo_id := nullif(current_setting('kin.sync_dispositivo', true), '')::uuid;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.evento_anotar_dispositivo() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER evento_anotar_dispositivo
  BEFORE INSERT ON public.evento
  FOR EACH ROW EXECUTE FUNCTION public.evento_anotar_dispositivo();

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
  v_dispositivo uuid;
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
    v_dispositivo := nullif(v_item->>'dispositivoId', '')::uuid;

    IF v_usuario_id IS DISTINCT FROM auth.uid() THEN
      RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'usuario_no_coincide';
    END IF;

    -- Anexo A, tabla `dispositivo`: UUID generado al instalar la PWA. Un dispositivo pertenece a un solo usuario.
    IF v_dispositivo IS NOT NULL THEN
      INSERT INTO public.dispositivo AS d (id, usuario_id, ultimo_sync_en)
      VALUES (v_dispositivo, auth.uid(), now())
      ON CONFLICT (id) DO UPDATE SET ultimo_sync_en = now() WHERE d.usuario_id = auth.uid();
      IF NOT FOUND THEN
        RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'dispositivo_ajeno';
      END IF;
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
    PERFORM set_config('kin.sync_dispositivo', coalesce(v_dispositivo::text, ''), true);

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
    PERFORM set_config('kin.sync_dispositivo', '', true);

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
