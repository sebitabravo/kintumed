-- KIN-028 · Issue #34 · CU-13: administración de cuentas en una sola transacción.
-- Cada función revalida que el actor sea admin activo en `usuario`, aplica el cambio y escribe la
-- auditoría en la misma transacción: si la auditoría falla, el cambio no queda aplicado.
-- Bloqueos: el actor se bloquea con FOR SHARE (una desactivación concurrente espera al COMMIT);
-- los cambios de privilegio bloquean todos los admins activos en orden de id (sin interbloqueos).
-- Solo service_role las ejecuta. auth.admin.signOut recibe el JWT, no el uid: la revocación borra auth.sessions.

BEGIN;

CREATE OR REPLACE FUNCTION public.admin_verificar_actor(p_actor uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  PERFORM 1
  FROM public.usuario AS u
  JOIN public.rol AS r ON r.id = u.rol_id
  WHERE u.id = p_actor AND u.activo AND r.codigo = 'admin'
  FOR SHARE OF u;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'rol_no_autorizado' USING ERRCODE = '42501';
  END IF;
END
$$;

CREATE OR REPLACE FUNCTION public.admin_registrar_usuario(
  p_actor uuid,
  p_id uuid,
  p_rol_codigo text,
  p_nombre_visible text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_rol_id smallint;
BEGIN
  PERFORM public.admin_verificar_actor(p_actor);

  SELECT r.id INTO v_rol_id FROM public.rol AS r WHERE r.codigo = p_rol_codigo;
  IF v_rol_id IS NULL THEN
    RAISE EXCEPTION 'rol_invalido' USING ERRCODE = 'P0001';
  END IF;

  INSERT INTO public.usuario (id, rol_id, nombre_visible, activo, creado_en)
  VALUES (p_id, v_rol_id, p_nombre_visible, TRUE, now());

  INSERT INTO public.auditoria_acceso (usuario_id, accion, recurso, resultado, ocurrido_en)
  VALUES (p_actor, 'usuario_crear', 'usuario:' || p_id::text, 'ok', now());
END
$$;

CREATE OR REPLACE FUNCTION public.admin_aplicar_cambio_usuario(
  p_actor uuid,
  p_objetivo uuid,
  p_rol_codigo text,
  p_activo boolean
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_objetivo_rol text;
  v_objetivo_activo boolean;
  v_rol_id smallint;
  v_admins integer;
  v_actor_es_admin boolean;
BEGIN
  PERFORM 1
  FROM public.usuario AS u
  JOIN public.rol AS r ON r.id = u.rol_id
  WHERE r.codigo = 'admin' AND u.activo
  ORDER BY u.id
  FOR UPDATE OF u;

  SELECT EXISTS (
    SELECT 1
    FROM public.usuario AS u
    JOIN public.rol AS r ON r.id = u.rol_id
    WHERE u.id = p_actor AND u.activo AND r.codigo = 'admin'
  ) INTO v_actor_es_admin;
  IF NOT v_actor_es_admin THEN
    RAISE EXCEPTION 'rol_no_autorizado' USING ERRCODE = '42501';
  END IF;

  SELECT r.codigo, u.activo INTO v_objetivo_rol, v_objetivo_activo
  FROM public.usuario AS u
  JOIN public.rol AS r ON r.id = u.rol_id
  WHERE u.id = p_objetivo
  FOR UPDATE OF u;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'usuario_no_encontrado' USING ERRCODE = 'P0002';
  END IF;

  IF p_objetivo = p_actor AND p_activo = FALSE THEN
    RAISE EXCEPTION 'autodesactivacion' USING ERRCODE = 'P0001';
  END IF;

  IF p_rol_codigo IS NOT NULL THEN
    SELECT r.id INTO v_rol_id FROM public.rol AS r WHERE r.codigo = p_rol_codigo;
    IF v_rol_id IS NULL THEN
      RAISE EXCEPTION 'rol_invalido' USING ERRCODE = 'P0001';
    END IF;
  END IF;

  IF v_objetivo_activo AND v_objetivo_rol = 'admin'
     AND ((p_rol_codigo IS NOT NULL AND p_rol_codigo <> 'admin') OR p_activo = FALSE) THEN
    SELECT count(*) INTO v_admins
    FROM public.usuario AS u
    JOIN public.rol AS r ON r.id = u.rol_id
    WHERE r.codigo = 'admin' AND u.activo;
    IF v_admins <= 1 THEN
      RAISE EXCEPTION 'ultimo_admin_activo' USING ERRCODE = 'P0001';
    END IF;
  END IF;

  IF p_rol_codigo IS NOT NULL THEN
    UPDATE public.usuario SET rol_id = v_rol_id WHERE id = p_objetivo;
    INSERT INTO public.auditoria_acceso (usuario_id, accion, recurso, resultado, ocurrido_en)
    VALUES (p_actor, 'usuario_rol', 'usuario:' || p_objetivo::text, 'ok', now());
  END IF;

  IF p_activo IS NOT NULL THEN
    UPDATE public.usuario SET activo = p_activo WHERE id = p_objetivo;
    INSERT INTO public.auditoria_acceso (usuario_id, accion, recurso, resultado, ocurrido_en)
    VALUES (p_actor, 'usuario_activo', 'usuario:' || p_objetivo::text, 'ok', now());
    -- Baja (Informe 2, CU-13): desactivar corta las sesiones en la misma transacción.
    IF p_activo = FALSE THEN
      DELETE FROM auth.sessions WHERE user_id = p_objetivo;
    END IF;
  END IF;
END
$$;

CREATE OR REPLACE FUNCTION public.admin_revocar_sesiones(p_actor uuid, p_objetivo uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_eliminadas integer;
BEGIN
  PERFORM public.admin_verificar_actor(p_actor);

  IF NOT EXISTS (SELECT 1 FROM public.usuario AS u WHERE u.id = p_objetivo) THEN
    RAISE EXCEPTION 'usuario_no_encontrado' USING ERRCODE = 'P0002';
  END IF;

  DELETE FROM auth.sessions WHERE user_id = p_objetivo;
  GET DIAGNOSTICS v_eliminadas = ROW_COUNT;

  INSERT INTO public.auditoria_acceso (usuario_id, accion, recurso, resultado, ocurrido_en)
  VALUES (p_actor, 'sesiones_revocar', 'usuario:' || p_objetivo::text, 'ok', now());

  RETURN v_eliminadas;
END
$$;

CREATE OR REPLACE FUNCTION public.admin_registrar_rechazo(p_actor uuid, p_accion text, p_recurso text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  PERFORM public.admin_verificar_actor(p_actor);

  INSERT INTO public.auditoria_acceso (usuario_id, accion, recurso, resultado, ocurrido_en)
  VALUES (p_actor, p_accion, p_recurso, 'rechazado', now());
END
$$;

REVOKE ALL ON FUNCTION public.admin_verificar_actor(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_registrar_usuario(uuid, uuid, text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_aplicar_cambio_usuario(uuid, uuid, text, boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_revocar_sesiones(uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_registrar_rechazo(uuid, text, text) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.admin_registrar_usuario(uuid, uuid, text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.admin_aplicar_cambio_usuario(uuid, uuid, text, boolean) TO service_role;
GRANT EXECUTE ON FUNCTION public.admin_revocar_sesiones(uuid, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.admin_registrar_rechazo(uuid, text, text) TO service_role;

COMMIT;
