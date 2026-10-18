-- KIN-009 (CU-05, RF-23/27/28/41, CP-03): gestión de cama y clave 4.
--
-- La clave 4 pasa a `programada` solo con una cama aceptada para el destino final. Tres piezas:
--  1. `registrar_intento_cama` (SECURITY DEFINER): intento + destino + estado en una transacción (patrón D-44).
--  2. `solicitud_exigir_cama_confirmada`: guarda en BD para cualquier ruta, incluido el UPDATE directo del gestor
--     que la RLS de 00012/00014 todavía permite.
--  3. `intento_cama_registrar_evento`: cada intento queda como evento inmutable, también en INSERT directo (D-32).
--
-- Errores: 42501 rol_no_autorizado; P0002 solicitud_no_encontrada; P0001 con MESSAGE de dato o estado
-- (la API los traduce a 403, 404 y 409/422). Decisión D-47 de `docs/decisiones.md`.
BEGIN;

CREATE FUNCTION public.exigir_cama_confirmada()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF OLD.estado IS DISTINCT FROM 'en_gestion_cama' OR NEW.estado IS DISTINCT FROM 'programada' THEN
    RETURN NEW;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.intento_cama AS intento
    WHERE intento.solicitud_id = NEW.id
      AND intento.resultado = 'aceptada'
      AND intento.recinto_id = NEW.destino_final_id
  ) THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'cama_no_confirmada';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.exigir_cama_confirmada() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER solicitud_exigir_cama_confirmada
  BEFORE UPDATE OF estado ON public.solicitud_traslado
  FOR EACH ROW
  EXECUTE FUNCTION public.exigir_cama_confirmada();

CREATE FUNCTION public.registrar_evento_intento_cama()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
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
    NEW.solicitud_id,
    'intento_cama',
    NULL,
    NULL,
    jsonb_build_object(
      'intento_id', NEW.id,
      'recinto_id', NEW.recinto_id,
      'resultado', NEW.resultado,
      'receptor_cargo', NEW.receptor_cargo
    ),
    NEW.gestor_id,
    'web',
    NEW.consultado_en,
    now()
  );

  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.registrar_evento_intento_cama() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER intento_cama_registrar_evento
  AFTER INSERT ON public.intento_cama
  FOR EACH ROW
  EXECUTE FUNCTION public.registrar_evento_intento_cama();

CREATE FUNCTION public.registrar_intento_cama(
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
  VALUES (p_solicitud_id, p_recinto_id, now(), v_receptor, p_resultado, auth.uid())
  RETURNING id INTO v_intento_id;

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

REVOKE ALL ON FUNCTION public.registrar_intento_cama(uuid, smallint, text, text, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.registrar_intento_cama(uuid, smallint, text, text, text)
  TO authenticated;

COMMIT;
