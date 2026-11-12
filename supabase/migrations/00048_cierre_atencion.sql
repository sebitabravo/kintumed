-- KIN-025 (#31) · CU-21 · CU-23 · RF-38 · Fig. 9, 10 y 17 · D-106: cierre de la atención.
-- Reemplaza hito_atencion_registrar (00043), listar_moviles_compatibles (00036), despachar_solicitud (00038)
-- y sincronizar_eventos (00046). Agrega atencion_faltantes_cierre, atencion_ocupa_movil y guardas de cierre.
BEGIN;

-- Espejo SQL de `faltantesCierre` (src/lib/fat/cierre.ts): los 9 hitos del Informe 2 (Fig. 9), la entrega y un control
-- de signos (D-106). La lista es fija: el cierre no depende de filas extra del catálogo tipo_hito.
CREATE OR REPLACE FUNCTION public.atencion_faltantes_cierre(p_atencion_id uuid)
RETURNS text[]
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT coalesce(array_agg(faltante.codigo ORDER BY faltante.orden), '{}'::text[])
  FROM (
    SELECT ('hito_' || hito.codigo)::text AS codigo, hito.orden::integer AS orden
    FROM unnest(ARRAY[
      'despacho', 'salida', 'recepcion', 'transporte', 'llegada', 'entrega', 'regreso', 'en_base', 'disponible'
    ]) WITH ORDINALITY AS hito(codigo, orden)
    WHERE NOT EXISTS (
      SELECT 1
      FROM public.hito_atencion AS h
      JOIN public.tipo_hito AS t ON t.id = h.tipo_hito_id
      WHERE h.atencion_id = p_atencion_id AND t.codigo = hito.codigo
    )
    UNION ALL
    SELECT 'entrega'::text, 1000
    WHERE NOT EXISTS (SELECT 1 FROM public.entrega_paciente AS e WHERE e.atencion_id = p_atencion_id)
    UNION ALL
    SELECT 'control_signos'::text, 1001
    WHERE NOT EXISTS (SELECT 1 FROM public.control_signos AS c WHERE c.atencion_id = p_atencion_id)
  ) AS faltante;
$$;

REVOKE ALL ON FUNCTION public.atencion_faltantes_cierre(uuid) FROM PUBLIC, anon, authenticated;

-- D-68 relajado: una atención bloquea su móvil mientras no esté cerrada y no tenga el hito `disponible`.
CREATE OR REPLACE FUNCTION public.atencion_ocupa_movil(p_atencion_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT a.estado <> 'cerrada'
    AND NOT EXISTS (
      SELECT 1
      FROM public.hito_atencion AS h
      JOIN public.tipo_hito AS t ON t.id = h.tipo_hito_id
      WHERE h.atencion_id = a.id AND t.codigo = 'disponible'
    )
  FROM public.atencion_traslado AS a
  WHERE a.id = p_atencion_id;
$$;

REVOKE ALL ON FUNCTION public.atencion_ocupa_movil(uuid) FROM PUBLIC, anon, authenticated;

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

  IF v_tipo.codigo = 'disponible' THEN
    -- Fig. 9: Kintumed libera el móvil antes de validar el cierre. Un móvil fuera de `despachado` no se toca.
    -- Si otra atención sigue ocupando el móvil (la semilla lo permite, D-68), no se libera.
    UPDATE public.movil SET estado = 'disponible'
    WHERE id = v_atencion.movil_id AND estado = 'despachado'
      AND NOT EXISTS (
        SELECT 1
        FROM public.atencion_traslado AS otra
        WHERE otra.movil_id = v_atencion.movil_id
          AND otra.id <> NEW.atencion_id
          AND public.atencion_ocupa_movil(otra.id)
      );

    IF FOUND THEN
      INSERT INTO public.evento (
        id, agregado, agregado_id, tipo, datos, actor_id, origen, ocurrido_en, recibido_en
      ) VALUES (
        gen_random_uuid(), 'atencion', NEW.atencion_id, 'liberar_movil',
        jsonb_build_object('movil_id', v_atencion.movil_id),
        auth.uid(), 'pwa', NEW.ocurrido_en, now()
      );
    END IF;

    -- D-93: la rama suspendida converge en el cierre de la atención; la solicitud sigue suspendida (D-23).
    IF v_solicitud.estado = 'suspendida' THEN
      UPDATE public.atencion_traslado
      SET estado = 'cerrada', cerrada_en = NEW.ocurrido_en
      WHERE id = NEW.atencion_id;

      INSERT INTO public.evento (
        id, agregado, agregado_id, tipo, estado_anterior, estado_nuevo,
        datos, actor_id, origen, ocurrido_en, recibido_en
      ) VALUES (
        gen_random_uuid(), 'atencion', NEW.atencion_id, 'cerrar_atencion',
        v_atencion.estado, 'cerrada', jsonb_build_object('ruta', 'suspension'),
        auth.uid(), 'pwa', NEW.ocurrido_en, now()
      );
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.hito_atencion_registrar() FROM PUBLIC, anon, authenticated;

-- Fig. 9: el móvil queda libre al registrar `disponible`, antes del cierre de la atención (D-68 relajado).
CREATE OR REPLACE FUNCTION public.listar_moviles_compatibles(p_solicitud_id uuid)
RETURNS TABLE (
  movil_id smallint,
  numero text,
  tipo_codigo text,
  base_codigo text,
  base_nombre text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_solicitud public.solicitud_traslado;
  v_tipo_requerido public.tipo_movil;
  v_nivel_requerido smallint;
BEGIN
  IF auth.uid() IS NULL OR public.rol_actual() IS DISTINCT FROM 'operadora' THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'rol_no_autorizado';
  END IF;

  SELECT solicitud.* INTO v_solicitud
  FROM public.solicitud_traslado AS solicitud
  WHERE solicitud.id = p_solicitud_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'solicitud_no_encontrada';
  END IF;

  IF v_solicitud.estado IS DISTINCT FROM 'programada' THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'estado_invalido';
  END IF;

  SELECT tipo.* INTO v_tipo_requerido
  FROM public.tipo_movil AS tipo
  WHERE tipo.id = v_solicitud.tipo_movil_req_id;

  v_nivel_requerido := public.nivel_tipo_movil(v_tipo_requerido.codigo);
  IF v_nivel_requerido IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'tipo_movil_desconocido';
  END IF;

  RETURN QUERY
  SELECT movil.id, movil.numero, tipo.codigo, base.codigo, base.nombre
  FROM public.movil AS movil
  JOIN public.tipo_movil AS tipo ON tipo.id = movil.tipo_movil_id
  JOIN public.base AS base ON base.id = movil.base_id
  WHERE movil.estado = 'disponible'
    AND movil.vigente
    AND base.vigente
    AND NOT EXISTS (
      SELECT 1
      FROM public.atencion_traslado AS atencion
      WHERE atencion.movil_id = movil.id
        AND public.atencion_ocupa_movil(atencion.id)
    )
    AND public.nivel_tipo_movil(tipo.codigo) >= v_nivel_requerido
  ORDER BY movil.numero;
END;
$$;

REVOKE ALL ON FUNCTION public.listar_moviles_compatibles(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.listar_moviles_compatibles(uuid) TO authenticated;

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

  -- Orden de bloqueos del despacho: solicitud y luego móvil. Dos despachos cruzados no pueden esperarse en círculo.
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
      AND public.atencion_ocupa_movil(atencion.id)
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

    ELSIF v_tipo = 'entrega' THEN
      IF NOT public.entrega_datos_validos(v_datos) THEN
        RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'dato_invalido';
      END IF;
      -- Normaliza antes de comparar duplicados y de guardar el evento: el mismo UUID con la misma carga responde duplicado.
      v_datos := jsonb_build_object(
        'recintoId', (v_datos->>'recintoId')::integer,
        'receptorNombre', btrim(v_datos->>'receptorNombre'),
        'receptorCargo', btrim(v_datos->>'receptorCargo'),
        'conforme', (v_datos->>'conforme')::boolean
      );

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
        NULL,
        (v_datos->>'impideContinuar')::boolean
      );
    ELSIF v_tipo = 'entrega' THEN
      INSERT INTO public.entrega_paciente (
        id, atencion_id, recinto_id, receptor_nombre, receptor_cargo, entregado_en, conforme
      ) VALUES (
        v_id, v_agregado_id,
        (v_datos->>'recintoId')::smallint,
        v_datos->>'receptorNombre',
        v_datos->>'receptorCargo',
        v_ocurrido_en,
        (v_datos->>'conforme')::boolean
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

-- CU-23: la tripulación asignada consulta qué falta para cerrar. No tiene SELECT sobre control_signos ni
-- entrega_paciente (RLS), así que la base responde solo con códigos, nunca con filas.
CREATE OR REPLACE FUNCTION public.atencion_resumen_cierre(p_atencion_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_estado text;
BEGIN
  IF auth.uid() IS NULL OR public.rol_actual() IS DISTINCT FROM 'tripulacion' THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'rol_no_autorizado';
  END IF;

  SELECT a.estado INTO v_estado
  FROM public.atencion_traslado AS a
  WHERE a.id = p_atencion_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'atencion_no_encontrada';
  END IF;
  IF NOT public.usuario_asignado_a_atencion(p_atencion_id) THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'rol_no_autorizado';
  END IF;

  RETURN jsonb_build_object(
    'estado', v_estado,
    'faltantes', to_jsonb(public.atencion_faltantes_cierre(p_atencion_id))
  );
END;
$$;

REVOKE ALL ON FUNCTION public.atencion_resumen_cierre(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.atencion_resumen_cierre(uuid) TO authenticated;

-- D-106: `cerrada` y `cerrada_en` solo los escribe el sync o el hito `disponible` de la ruta suspendida. Las funciones
-- SECURITY DEFINER corren como su dueño y pasan; un UPDATE directo de un rol cliente no. Lista de roles de
-- confianza (no de roles cliente): un rol nuevo queda bloqueado por defecto. Una atención cerrada no se reabre.
CREATE OR REPLACE FUNCTION public.exigir_cierre_atencion_por_sync()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  IF current_user NOT IN ('postgres', 'supabase_admin', 'service_role')
     AND ((NEW.estado = 'cerrada' AND OLD.estado IS DISTINCT FROM 'cerrada')
          OR (OLD.estado = 'cerrada' AND NEW.estado IS DISTINCT FROM 'cerrada')
          OR NEW.cerrada_en IS DISTINCT FROM OLD.cerrada_en) THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'cierre_solo_por_sync';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.exigir_cierre_atencion_por_sync() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER atencion_exigir_cierre_por_sync
  BEFORE UPDATE OF estado, cerrada_en ON public.atencion_traslado
  FOR EACH ROW EXECUTE FUNCTION public.exigir_cierre_atencion_por_sync();

CREATE OR REPLACE FUNCTION public.exigir_cierre_solicitud_por_sync()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  IF current_user NOT IN ('postgres', 'supabase_admin', 'service_role')
     AND OLD.estado = 'entregada' AND NEW.estado = 'cerrada' THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'cierre_solo_por_sync';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.exigir_cierre_solicitud_por_sync() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER solicitud_exigir_cierre_por_sync
  BEFORE UPDATE OF estado ON public.solicitud_traslado
  FOR EACH ROW EXECUTE FUNCTION public.exigir_cierre_solicitud_por_sync();

-- Una atención cerrada no admite registros nuevos de la tripulación. El sync ya lo rechaza; esto cubre el INSERT directo.
CREATE OR REPLACE FUNCTION public.exigir_atencion_abierta_hija()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  IF current_user NOT IN ('postgres', 'supabase_admin', 'service_role')
     AND EXISTS (
       SELECT 1
       FROM public.atencion_traslado AS a
       WHERE a.id = NEW.atencion_id AND a.estado = 'cerrada'
     ) THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'estado_invalido';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.exigir_atencion_abierta_hija() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER control_signos_exigir_atencion_abierta
  BEFORE INSERT ON public.control_signos
  FOR EACH ROW EXECUTE FUNCTION public.exigir_atencion_abierta_hija();

CREATE TRIGGER incidente_exigir_atencion_abierta
  BEFORE INSERT ON public.incidente
  FOR EACH ROW EXECUTE FUNCTION public.exigir_atencion_abierta_hija();

COMMIT;
