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

  NEW.evento_id := gen_random_uuid();
  INSERT INTO public.evento (
    id, agregado, agregado_id, tipo, estado_anterior, estado_nuevo,
    datos, actor_id, origen, ocurrido_en, recibido_en
  ) VALUES (
    NEW.evento_id, 'atencion', NEW.atencion_id, 'hito_' || v_tipo.codigo,
    v_atencion.estado, v_nuevo_estado, jsonb_build_object('tipo_hito', v_tipo.codigo),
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

COMMIT;
