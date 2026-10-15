-- KIN-003 · Issue #9 · El rol se carga del JWT (`app_metadata.role`), pero su fuente es `usuario`.
-- Informe 2, Tabla 76 (CU-01): solo una cuenta activa inicia sesión. Tabla 59: `activo` controla el acceso.
-- Sin esta sincronización el middleware y RLS (`rol_actual()`) podían discrepar: una cuenta desactivada
-- conservaba su rol en el JWT y entraba a la aplicación.

BEGIN;

CREATE OR REPLACE FUNCTION public.sincronizar_rol_jwt()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE auth.users AS au
  SET raw_app_meta_data = CASE
    WHEN NEW.activo THEN
      (coalesce(au.raw_app_meta_data, '{}'::jsonb) - 'user_role')
        || jsonb_build_object('role', (SELECT r.codigo FROM public.rol AS r WHERE r.id = NEW.rol_id))
    ELSE coalesce(au.raw_app_meta_data, '{}'::jsonb) - 'role' - 'user_role'
  END
  WHERE au.id = NEW.id;
  RETURN NEW;
END
$$;

REVOKE ALL ON FUNCTION public.sincronizar_rol_jwt() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER usuario_sincronizar_rol_jwt
  AFTER INSERT OR UPDATE OF rol_id, activo ON public.usuario
  FOR EACH ROW EXECUTE FUNCTION public.sincronizar_rol_jwt();

-- Cuentas existentes: se alinean una vez con su fila de `usuario`.
UPDATE auth.users AS au
SET raw_app_meta_data = CASE
  WHEN u.activo THEN (coalesce(au.raw_app_meta_data, '{}'::jsonb) - 'user_role') || jsonb_build_object('role', r.codigo)
  ELSE coalesce(au.raw_app_meta_data, '{}'::jsonb) - 'role' - 'user_role'
END
FROM public.usuario AS u
JOIN public.rol AS r ON r.id = u.rol_id
WHERE au.id = u.id;

COMMIT;
