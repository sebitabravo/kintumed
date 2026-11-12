-- KIN-018 (#24) · CU-22 · CP-09 · N117-03: sincronización idempotente por lotes de hasta 50 eventos.
BEGIN;

CREATE OR REPLACE FUNCTION public.hito_atencion_registrar()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_atencion public.atencion_traslado;
  v_tipo public.tipo_hito;
  v_solicitud public.solicitud_traslado;
  v_ultimo integer;
  v_nuevo_estado text;
  v_esperado text;
  v_datos jsonb;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT t.* INTO v_tipo FROM public.tipo_hito AS t WHERE t.id = NEW.tipo_hito_id;
  IF v_tipo.codigo = 'despacho' AND public.rol_actual() = 'operadora' THEN
    RETURN NEW;
  END IF;

  IF public.rol_actual() IS DISTINCT FROM 'tripulacion'
     OR NOT public.usuario_asignado_a_atencion(NEW.atencion_id) THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'rol_no_autorizado';
  END IF;

  SELECT a.* INTO v_atencion
  FROM public.atencion_traslado AS a
  WHERE a.id = NEW.atencion_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'atencion_no_encontrada';
  END IF;
  IF v_atencion.estado = 'cerrada' THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'estado_invalido';
  END IF;

  IF v_tipo.id IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = '23503', MESSAGE = 'tipo_hito_no_encontrado';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.hito_atencion AS h
    WHERE h.atencion_id = NEW.atencion_id AND h.tipo_hito_id = NEW.tipo_hito_id
  ) THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'hito_duplicado';
  END IF;
  -- El par atención/tipo tiene prioridad; otro tipo con el mismo UUID conserva el conflicto de PK.
  IF EXISTS (SELECT 1 FROM public.hito_atencion AS h WHERE h.id = NEW.id) THEN
    RAISE EXCEPTION USING ERRCODE = '23505', MESSAGE = 'hito_duplicado';
  END IF;

  SELECT s.* INTO v_solicitud
  FROM public.solicitud_traslado AS s
  WHERE s.id = v_atencion.solicitud_id;

  IF v_solicitud.estado = 'suspendida' THEN
    IF v_atencion.estado NOT IN ('despachada', 'en_curso') THEN
      RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'estado_invalido';
    END IF;
    IF v_tipo.codigo NOT IN ('regreso', 'en_base', 'disponible') THEN
      RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'estado_invalido';
    END IF;

    IF (v_tipo.codigo = 'regreso' AND EXISTS (
          SELECT 1 FROM public.hito_atencion AS h
          JOIN public.tipo_hito AS t ON t.id = h.tipo_hito_id
          WHERE h.atencion_id = NEW.atencion_id
            AND t.codigo IN ('regreso', 'en_base', 'disponible')
        ))
       OR (v_tipo.codigo = 'en_base' AND NOT EXISTS (
          SELECT 1 FROM public.hito_atencion AS h
          JOIN public.tipo_hito AS t ON t.id = h.tipo_hito_id
          WHERE h.atencion_id = NEW.atencion_id AND t.codigo = 'regreso'
        ))
       OR (v_tipo.codigo = 'disponible' AND (
          NOT EXISTS (
            SELECT 1 FROM public.hito_atencion AS h
            JOIN public.tipo_hito AS t ON t.id = h.tipo_hito_id
            WHERE h.atencion_id = NEW.atencion_id AND t.codigo = 'regreso'
          ) OR NOT EXISTS (
            SELECT 1 FROM public.hito_atencion AS h
            JOIN public.tipo_hito AS t ON t.id = h.tipo_hito_id
            WHERE h.atencion_id = NEW.atencion_id AND t.codigo = 'en_base'
          )
        )) THEN
      RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'hito_fuera_de_orden';
    END IF;

    SELECT coalesce(max(t.orden), 6) INTO v_ultimo
    FROM public.hito_atencion AS h JOIN public.tipo_hito AS t ON t.id = h.tipo_hito_id
    WHERE h.atencion_id = NEW.atencion_id
      AND t.codigo IN ('regreso', 'en_base', 'disponible');
    IF v_tipo.orden <> v_ultimo + 1 THEN
      RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'hito_fuera_de_orden';
    END IF;
  ELSE
    SELECT coalesce(max(t.orden), 0) INTO v_ultimo
    FROM public.hito_atencion AS h JOIN public.tipo_hito AS t ON t.id = h.tipo_hito_id
    WHERE h.atencion_id = NEW.atencion_id;
    IF v_tipo.orden <> v_ultimo + 1 THEN
      RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'hito_fuera_de_orden';
    END IF;
  END IF;

  v_nuevo_estado := CASE
    WHEN v_tipo.codigo = 'salida' AND v_atencion.estado = 'despachada' THEN 'en_curso'
    WHEN v_tipo.codigo = 'entrega' AND v_atencion.estado = 'en_curso' THEN 'entregada'
    ELSE v_atencion.estado
  END;

  IF coalesce(current_setting('kin.sync_activo', true), '') = '1' THEN
    NEW.evento_id := coalesce(
      nullif(current_setting('kin.sync_evento_id', true), '')::uuid,
      NEW.evento_id,
      NEW.id
    );
    v_datos := coalesce(
      nullif(current_setting('kin.sync_datos', true), '')::jsonb,
      jsonb_build_object('tipo_hito', v_tipo.codigo)
    );
  ELSE
    NEW.evento_id := gen_random_uuid();
    v_datos := jsonb_build_object('tipo_hito', v_tipo.codigo);
  END IF;

  INSERT INTO public.evento (
    id, agregado, agregado_id, tipo, estado_anterior, estado_nuevo,
    datos, actor_id, origen, ocurrido_en, recibido_en
  ) VALUES (
    NEW.evento_id, 'atencion', NEW.atencion_id, 'hito_' || v_tipo.codigo,
    v_atencion.estado, v_nuevo_estado, v_datos,
    auth.uid(), 'pwa', NEW.ocurrido_en, now()
  );

  IF v_nuevo_estado <> v_atencion.estado THEN
    SELECT s.* INTO v_solicitud
    FROM public.solicitud_traslado AS s
    WHERE s.id = v_atencion.solicitud_id
    FOR UPDATE;

    v_esperado := CASE WHEN v_tipo.codigo = 'salida' THEN 'despachada' ELSE 'en_curso' END;
    IF NOT FOUND OR v_solicitud.estado IS DISTINCT FROM v_esperado THEN
      RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'estado_invalido';
    END IF;

    UPDATE public.solicitud_traslado SET estado = v_nuevo_estado WHERE id = v_solicitud.id;
    UPDATE public.atencion_traslado SET estado = v_nuevo_estado WHERE id = NEW.atencion_id;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.hito_atencion_registrar() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.registrar_checklist_evento()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_atencion_id uuid;
  v_item_id smallint;
  v_estado text;
  v_tipo text;
  v_vigente boolean;
  v_evento_id uuid;
  v_evento_en timestamptz;
  v_recibido_en timestamptz;
  v_datos jsonb;
BEGIN
  IF auth.uid() IS NULL THEN
    IF TG_OP = 'DELETE' THEN
      RETURN OLD;
    END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'DELETE' THEN
    v_atencion_id := OLD.atencion_id;
  ELSE
    v_atencion_id := NEW.atencion_id;
  END IF;

  IF public.rol_actual() IS DISTINCT FROM 'tripulacion'
     OR NOT public.usuario_asignado_a_atencion(v_atencion_id) THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'rol_no_autorizado';
  END IF;

  SELECT a.estado INTO v_estado
  FROM public.atencion_traslado AS a
  WHERE a.id = v_atencion_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'atencion_no_encontrada';
  END IF;
  IF v_estado = 'cerrada' THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'estado_invalido';
  END IF;

  IF TG_TABLE_NAME = 'preparacion_atencion' THEN
    v_tipo := 'preparacion';
    IF TG_OP = 'DELETE' THEN
      v_item_id := OLD.preparacion_tipo_id;
    ELSE
      v_item_id := NEW.preparacion_tipo_id;
      SELECT t.vigente INTO v_vigente FROM public.preparacion_tipo AS t WHERE t.id = v_item_id;
      IF NOT FOUND THEN
        RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'item_no_encontrado';
      END IF;
      IF NOT v_vigente THEN
        RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'item_no_vigente';
      END IF;
      IF EXISTS (
        SELECT 1 FROM public.preparacion_atencion AS p
        WHERE p.atencion_id = v_atencion_id AND p.preparacion_tipo_id = v_item_id
      ) THEN
        RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'checklist_sin_cambio';
      END IF;
    END IF;
  ELSE
    v_tipo := 'documento';
    IF TG_OP = 'DELETE' THEN
      v_item_id := OLD.documento_tipo_id;
    ELSE
      v_item_id := NEW.documento_tipo_id;
      IF EXISTS (
        SELECT 1 FROM public.documento_atencion AS d
        WHERE d.atencion_id = v_atencion_id AND d.documento_tipo_id = v_item_id
      ) THEN
        RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'checklist_sin_cambio';
      END IF;
    END IF;
  END IF;

  IF coalesce(current_setting('kin.sync_activo', true), '') = '1' THEN
    v_evento_id := coalesce(
      nullif(current_setting('kin.sync_evento_id', true), '')::uuid,
      gen_random_uuid()
    );
    v_evento_en := coalesce(
      nullif(current_setting('kin.sync_ocurrido_en', true), '')::timestamptz,
      clock_timestamp()
    );
    v_recibido_en := clock_timestamp();
    v_datos := coalesce(
      nullif(current_setting('kin.sync_datos', true), '')::jsonb,
      jsonb_build_object('tipo', v_tipo, 'item_id', v_item_id)
    );
  ELSE
    v_evento_id := gen_random_uuid();
    v_evento_en := clock_timestamp();
    v_recibido_en := v_evento_en;
    v_datos := jsonb_build_object('tipo', v_tipo, 'item_id', v_item_id);
  END IF;

  INSERT INTO public.evento (id, agregado, agregado_id, tipo, datos, actor_id, origen, ocurrido_en, recibido_en)
  VALUES (
    v_evento_id, 'atencion', v_atencion_id,
    CASE WHEN TG_OP = 'DELETE' THEN 'checklist_desmarcado' ELSE 'checklist_marcado' END,
    v_datos, auth.uid(), 'pwa', v_evento_en, v_recibido_en
  );

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.registrar_checklist_evento() FROM PUBLIC, anon, authenticated;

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
