-- Auditoría de deuda (KIN-025, 13-nov-2026). Cierra cuatro huecos de escritura directa del cliente:
--  1. La tripulación ya no escribe `atencion_traslado.estado` ni `cerrada_en`: el estado lo mueven los hitos y el
--     sync, con evento (D-32, D-50, D-83).
--  2. Control de signos e incidente directos respetan la misma ventana de estados que el sync (D-104 P-1, D-106).
--     `entrega_paciente` queda fuera a propósito: su gate de estado vive solo en el sync (D-105, 00047).
--  3. `incidente.descripcion` pasa el filtro PII también fuera del sync (Tabla 56 del Informe 2).
--  4. `registrar_intento_cama` revisa el cargo del receptor, que queda en un evento inmutable.
--  5. RLS forzado también en `bloqueo_login`, `preparacion_tipo` y `preparacion_atencion`, como el resto de las tablas.
BEGIN;

ALTER TABLE public.bloqueo_login FORCE ROW LEVEL SECURITY;
ALTER TABLE public.preparacion_tipo FORCE ROW LEVEL SECURITY;
ALTER TABLE public.preparacion_atencion FORCE ROW LEVEL SECURITY;

REVOKE UPDATE (estado, cerrada_en) ON public.atencion_traslado FROM authenticated;

CREATE OR REPLACE FUNCTION public.exigir_atencion_abierta_hija()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_estado text;
BEGIN
  IF current_user IN ('postgres', 'supabase_admin', 'service_role') THEN
    RETURN NEW;
  END IF;

  SELECT a.estado INTO v_estado
  FROM public.atencion_traslado AS a
  WHERE a.id = NEW.atencion_id;

  IF v_estado = 'cerrada'
     OR (TG_TABLE_NAME = 'incidente' AND v_estado NOT IN ('despachada', 'en_curso'))
     OR (TG_TABLE_NAME = 'control_signos' AND v_estado NOT IN ('despachada', 'en_curso', 'entregada')) THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'estado_invalido';
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.incidente_descripcion_sin_pii()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.descripcion IS NOT NULL AND public.detectar_pii_motivo(NEW.descripcion) THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'posible_pii';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.incidente_descripcion_sin_pii() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER incidente_descripcion_sin_pii
  BEFORE INSERT OR UPDATE OF descripcion ON public.incidente
  FOR EACH ROW EXECUTE FUNCTION public.incidente_descripcion_sin_pii();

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
  v_ahora timestamptz := clock_timestamp();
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

  -- El cargo queda para siempre en el evento append-only: se revisa también aquí, no solo en el endpoint (D-42, D-57).
  IF v_receptor IS NOT NULL AND public.detectar_pii_motivo(v_receptor) THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'posible_pii';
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

REVOKE ALL ON FUNCTION public.registrar_intento_cama(uuid, smallint, text, text, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.registrar_intento_cama(uuid, smallint, text, text, text)
  TO authenticated;

COMMIT;
