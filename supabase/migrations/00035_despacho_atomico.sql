-- KIN-014 (#20) · CU-07 · RF-06, RF-09, RF-30, RF-39 · CP-04 · D-67 a D-70
-- Despacho atómico: la función escribe atención, tripulación, hito y eventos en una sola transacción.
-- Cualquier error revierte todo (CU-07 6a). numero_fat (identidad) y la columna viven en drizzle/0013.

-- D-67: `programada` → `despachada` solo lo escribe `despachar_solicitud`, que fija el GUC transaccional.
-- El nombre hace que este trigger dispare antes que `solicitud_validar_transicion_estado`, por orden alfabético.
CREATE FUNCTION public.exigir_despacho_por_rpc()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF OLD.estado = 'programada' AND NEW.estado = 'despachada'
     AND coalesce(current_setting('kin.despacho', true), '') IS DISTINCT FROM 'on' THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'despacho_requiere_rpc';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.exigir_despacho_por_rpc() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER solicitud_exigir_despacho_rpc
BEFORE UPDATE OF estado ON public.solicitud_traslado
FOR EACH ROW EXECUTE FUNCTION public.exigir_despacho_por_rpc();

-- D-69: orden provisional de tipos (RF-30 lo deja al catálogo del dueño). NULL si el código no es conocido.
CREATE FUNCTION public.nivel_tipo_movil(p_codigo text)
RETURNS smallint
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT (CASE p_codigo WHEN 'ATS' THEN 1 WHEN 'BAS' THEN 2 WHEN 'AVA' THEN 3 END)::smallint;
$$;

REVOKE ALL ON FUNCTION public.nivel_tipo_movil(text) FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.despachar_solicitud(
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

  INSERT INTO public.evento (id, agregado, agregado_id, tipo, actor_id, origen, ocurrido_en, recibido_en)
  VALUES (gen_random_uuid(), 'atencion', v_atencion.id, 'hito_despacho', auth.uid(), 'web', now(), now())
  RETURNING id INTO v_evento_id;

  INSERT INTO public.hito_atencion (atencion_id, tipo_hito_id, ocurrido_en, registrado_por, evento_id)
  VALUES (v_atencion.id, v_hito_id, now(), auth.uid(), v_evento_id);

  RETURN v_atencion;
END;
$$;

REVOKE ALL ON FUNCTION public.despachar_solicitud(uuid, smallint, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.despachar_solicitud(uuid, smallint, jsonb) TO authenticated;

-- D-67: la RPC es la única vía de escritura del despacho. Se retiran los INSERT directos que D-32 y D-54
-- concedían a la operadora sobre la atención y su tripulación.
DROP POLICY IF EXISTS atencion_traslado_insert ON public.atencion_traslado;
REVOKE INSERT ON public.atencion_traslado FROM authenticated;

DROP POLICY IF EXISTS tripulante_atencion_insert ON public.tripulante_atencion;
REVOKE INSERT ON public.tripulante_atencion FROM authenticated;
