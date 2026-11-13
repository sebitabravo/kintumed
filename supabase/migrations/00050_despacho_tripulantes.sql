-- CU-07 paso 3 (Informe 2): la operadora elige Tango, Charly y otros funcionarios. `usuario` solo se ve a sí misma por
-- RLS, así que la lista de tripulantes asignables sale de esta RPC de solo lectura (nombre y cargo, nunca correo).
BEGIN;

CREATE OR REPLACE FUNCTION public.listar_tripulantes_despacho()
RETURNS TABLE (usuario_id uuid, nombre text, cargo text)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF auth.uid() IS NULL OR public.rol_actual() IS DISTINCT FROM 'operadora' THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'rol_no_autorizado';
  END IF;

  RETURN QUERY
  SELECT u.id, u.nombre_visible, u.cargo
  FROM public.usuario AS u
  JOIN public.rol AS r ON r.id = u.rol_id
  WHERE u.activo AND r.codigo = 'tripulacion'
  ORDER BY u.nombre_visible, u.id;
END;
$$;

REVOKE ALL ON FUNCTION public.listar_tripulantes_despacho() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.listar_tripulantes_despacho() TO authenticated;

COMMIT;
