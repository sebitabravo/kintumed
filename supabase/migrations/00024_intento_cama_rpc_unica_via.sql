-- KIN-009 (D-47): `registrar_intento_cama` es la única vía de escritura de intento_cama.
--  - Se revoca el INSERT directo de authenticated y su política, igual que #99 para solicitud_traslado (00022).
--  - El evento `intento_cama` lo escribe la función en la misma transacción, como registrar_solicitud (D-44).
--  - Se quita el trigger de 00023: con dos escritores el mismo intento generaba dos eventos al sembrar la historia.
-- Migración hacia adelante: 00023 ya está aplicada, no se edita.
BEGIN;

DROP POLICY IF EXISTS "intento_cama_insert" ON public."intento_cama";
REVOKE INSERT ON public."intento_cama" FROM authenticated;

DROP TRIGGER IF EXISTS intento_cama_registrar_evento ON public."intento_cama";
DROP FUNCTION IF EXISTS public.registrar_evento_intento_cama();

CREATE OR REPLACE FUNCTION public.registrar_intento_cama(
  p_solicitud_id uuid,
  p_recinto_id smallint,
  p_resultado text,
  p_receptor_cargo text,
  p_servicio_sala_cama text
)
RETURNS TABLE (intento_id uuid, estado text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_solicitud public.solicitud_traslado;
  v_requiere_cama boolean;
  v_intento_id uuid;
  v_ahora timestamptz := now();
  v_receptor text := NULLIF(btrim(p_receptor_cargo), '');
  v_servicio text := NULLIF(btrim(p_servicio_sala_cama), '');
BEGIN
  -- Doble autorización: el endpoint ya exige el rol, la función no confía en el cliente.
  IF auth.uid() IS NULL OR public.rol_actual() IS DISTINCT FROM 'gestor_cama' THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'rol_no_autorizado';
  END IF;

  -- Bloquea la solicitud: dos gestores no pueden registrar a la vez sobre la misma cama.
  SELECT solicitud.* INTO v_solicitud
  FROM public.solicitud_traslado AS solicitud
  WHERE solicitud.id = p_solicitud_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'solicitud_no_encontrada';
  END IF;

  IF v_solicitud.estado IS DISTINCT FROM 'en_gestion_cama' THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'estado_invalido';
  END IF;

  SELECT clave.requiere_cama INTO v_requiere_cama
  FROM public.clave_traslado AS clave
  WHERE clave.id = v_solicitud.clave_id;

  IF v_requiere_cama IS DISTINCT FROM TRUE THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'clave_no_requiere_cama';
  END IF;

  IF p_resultado IS NULL OR p_resultado NOT IN ('aceptada', 'rechazada', 'sin_respuesta') THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'resultado_invalido';
  END IF;

  IF p_resultado = 'sin_respuesta' AND v_receptor IS NOT NULL THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'receptor_no_aplica';
  END IF;

  IF p_resultado <> 'sin_respuesta' AND v_receptor IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'receptor_requerido';
  END IF;

  IF p_resultado = 'aceptada' AND v_servicio IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'servicio_requerido';
  END IF;

  IF p_resultado <> 'aceptada' AND v_servicio IS NOT NULL THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'servicio_no_aplica';
  END IF;

  INSERT INTO public.intento_cama (solicitud_id, recinto_id, consultado_en, receptor_cargo, resultado, gestor_id)
  VALUES (p_solicitud_id, p_recinto_id, v_ahora, v_receptor, p_resultado, auth.uid())
  RETURNING id INTO v_intento_id;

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
    p_solicitud_id,
    'intento_cama',
    NULL,
    NULL,
    jsonb_build_object(
      'intento_id', v_intento_id,
      'recinto_id', p_recinto_id,
      'resultado', p_resultado,
      'receptor_cargo', v_receptor
    ),
    auth.uid(),
    'web',
    v_ahora,
    v_ahora
  );

  IF p_resultado = 'aceptada' THEN
    UPDATE public.solicitud_traslado AS solicitud
    SET destino_final_id = p_recinto_id,
        servicio_sala_cama_destino = v_servicio,
        estado = 'programada'
    WHERE solicitud.id = p_solicitud_id;
  END IF;

  RETURN QUERY
  SELECT v_intento_id, solicitud.estado
  FROM public.solicitud_traslado AS solicitud
  WHERE solicitud.id = p_solicitud_id;
END;
$$;

COMMIT;
