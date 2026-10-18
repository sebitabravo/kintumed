-- KIN-009 (D-48, SP 1.3): el gestor suspende por «cupo» desde en_gestion_cama cuando no hay cama.
--  1. validar_campos_solicitud_por_rol: el gestor fija motivo_suspension_id solo al suspender con «cupo».
--  2. exigir_cama_confirmada: suspender por «cupo» exige al menos un intento de cama.
--  3. validar_transicion_solicitud: el evento de suspensión guarda motivo_suspension_id y motivo (SP 3.1).
--  4. suspender_solicitud_por_cupo: RPC que llama el endpoint; valida rol, estado, clave e intentos.
-- Migración hacia adelante: 00012, 00019 y 00023 ya están aplicadas y no se editan.
BEGIN;

CREATE OR REPLACE FUNCTION public.validar_campos_solicitud_por_rol()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  rol text := public.rol_actual();
BEGIN
  IF rol = 'gestor_cama' THEN
    IF OLD.estado <> 'en_gestion_cama'
       OR NEW.programada_para IS DISTINCT FROM OLD.programada_para
       OR NEW.clave_final_id IS DISTINCT FROM OLD.clave_final_id THEN
      RAISE EXCEPTION 'actualización fuera de las columnas permitidas para gestor_cama'
        USING ERRCODE = '42501';
    END IF;

    -- Solo la suspensión por «cupo» (SP 1.3, D-48) puede fijar motivo_suspension_id.
    IF NEW.motivo_suspension_id IS DISTINCT FROM OLD.motivo_suspension_id
       AND NOT (
         NEW.estado = 'suspendida'
         AND EXISTS (
           SELECT 1
           FROM public.motivo_suspension AS motivo
           WHERE motivo.id = NEW.motivo_suspension_id
             AND motivo.nombre = 'cupo'
         )
       ) THEN
      RAISE EXCEPTION 'actualización fuera de las columnas permitidas para gestor_cama'
        USING ERRCODE = '42501';
    END IF;

    IF NEW.estado IS DISTINCT FROM OLD.estado
       AND NEW.estado NOT IN ('programada', 'suspendida') THEN
      RAISE EXCEPTION 'transición no permitida para gestor_cama'
        USING ERRCODE = '42501';
    END IF;
  ELSIF rol = 'operadora' THEN
    IF NEW.destino_final_id IS DISTINCT FROM OLD.destino_final_id
       OR NEW.servicio_sala_cama_destino IS DISTINCT FROM OLD.servicio_sala_cama_destino THEN
      RAISE EXCEPTION 'actualización fuera de las columnas permitidas para operadora'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.exigir_cama_confirmada()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF OLD.estado = 'en_gestion_cama' AND NEW.estado = 'programada' THEN
    IF NOT EXISTS (
      SELECT 1
      FROM public.intento_cama AS intento
      WHERE intento.solicitud_id = NEW.id
        AND intento.resultado = 'aceptada'
        AND intento.recinto_id = NEW.destino_final_id
    ) THEN
      RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'cama_no_confirmada';
    END IF;
  ELSIF OLD.estado = 'en_gestion_cama' AND NEW.estado = 'suspendida' AND EXISTS (
    SELECT 1
    FROM public.motivo_suspension AS motivo
    WHERE motivo.id = NEW.motivo_suspension_id
      AND motivo.nombre = 'cupo'
  ) THEN
    IF NOT EXISTS (
      SELECT 1
      FROM public.intento_cama AS intento
      WHERE intento.solicitud_id = NEW.id
    ) THEN
      RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'sin_intentos';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.validar_transicion_solicitud()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  accion text;
BEGIN
  IF OLD.estado = NEW.estado THEN
    RETURN NEW;
  END IF;

  accion := CASE
    WHEN OLD.estado = 'registrada' AND NEW.estado = 'en_gestion_cama' THEN 'evaluar'
    WHEN OLD.estado = 'registrada' AND NEW.estado = 'programada' THEN 'programar'
    WHEN OLD.estado = 'registrada' AND NEW.estado = 'rechazada' THEN 'rechazar'
    WHEN OLD.estado = 'en_gestion_cama' AND NEW.estado = 'programada' THEN 'cama_confirmada'
    WHEN OLD.estado = 'en_gestion_cama' AND NEW.estado = 'suspendida' THEN 'suspender'
    WHEN OLD.estado = 'programada' AND NEW.estado = 'despachada' THEN 'asignar_movil'
    WHEN OLD.estado = 'programada' AND NEW.estado = 'suspendida' THEN 'suspender'
    WHEN OLD.estado = 'despachada' AND NEW.estado = 'en_curso' THEN 'hito_salida'
    WHEN OLD.estado = 'despachada' AND NEW.estado = 'suspendida' THEN 'suspender'
    WHEN OLD.estado = 'en_curso' AND NEW.estado = 'entregada' THEN 'registrar_entrega'
    WHEN OLD.estado = 'en_curso' AND NEW.estado = 'suspendida' THEN 'suspender'
    WHEN OLD.estado = 'entregada' AND NEW.estado = 'cerrada' THEN 'cerrar'
    ELSE NULL
  END;

  IF accion IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'transicion_invalida';
  END IF;

  IF OLD.estado = 'registrada'
     AND NEW.estado = 'programada'
     AND NOT EXISTS (
       SELECT 1
       FROM public.clave_traslado AS clave
       WHERE clave.id = NEW.clave_id
         AND clave.requiere_cama IS FALSE
     ) THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'transicion_invalida';
  END IF;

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
    NEW.id,
    accion,
    OLD.estado,
    NEW.estado,
    CASE
      WHEN accion = 'suspender' THEN jsonb_build_object(
        'motivo_suspension_id', NEW.motivo_suspension_id,
        'motivo', (
          SELECT motivo.nombre
          FROM public.motivo_suspension AS motivo
          WHERE motivo.id = NEW.motivo_suspension_id
        )
      )
      ELSE NULL
    END,
    auth.uid(),
    'web',
    now(),
    now()
  );

  RETURN NEW;
END;
$$;

CREATE FUNCTION public.suspender_solicitud_por_cupo(p_solicitud_id uuid)
RETURNS TABLE (estado text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_solicitud public.solicitud_traslado;
  v_requiere_cama boolean;
  v_motivo_id smallint;
BEGIN
  -- Doble autorización: el endpoint ya exige el rol, la función no confía en el cliente.
  IF auth.uid() IS NULL OR public.rol_actual() IS DISTINCT FROM 'gestor_cama' THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'rol_no_autorizado';
  END IF;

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

  SELECT motivo.id INTO v_motivo_id
  FROM public.motivo_suspension AS motivo
  WHERE motivo.nombre = 'cupo';

  IF v_motivo_id IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'motivo_cupo_no_existe';
  END IF;

  UPDATE public.solicitud_traslado AS solicitud
  SET estado = 'suspendida',
      motivo_suspension_id = v_motivo_id
  WHERE solicitud.id = p_solicitud_id;

  RETURN QUERY
  SELECT solicitud.estado
  FROM public.solicitud_traslado AS solicitud
  WHERE solicitud.id = p_solicitud_id;
END;
$$;

REVOKE ALL ON FUNCTION public.suspender_solicitud_por_cupo(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.suspender_solicitud_por_cupo(uuid) TO authenticated;

COMMIT;
