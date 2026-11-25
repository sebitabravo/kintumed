BEGIN;

REVOKE ALL ON FUNCTION public.registrar_exportacion_estadistica(date, date, text, integer, text)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.registrar_exportacion_estadistica(
  p_actor_id uuid, p_desde date, p_hasta date, p_formato text, p_filas integer, p_hash_sha256 text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_id uuid;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.usuario AS u
    JOIN public.rol AS r ON r.id = u.rol_id
    WHERE u.id = p_actor_id AND u.activo IS TRUE AND r.codigo = 'jefatura'
  ) THEN
    RAISE EXCEPTION 'rol_no_autorizado' USING ERRCODE = '42501';
  END IF;

  IF p_desde IS NULL OR p_hasta IS NULL OR p_desde > p_hasta THEN
    RAISE EXCEPTION 'rango_invalido' USING ERRCODE = 'P0001';
  END IF;
  IF p_formato IS NULL OR p_formato NOT IN ('csv', 'xlsx') THEN
    RAISE EXCEPTION 'formato_invalido' USING ERRCODE = 'P0001';
  END IF;
  IF p_filas IS NULL OR p_filas < 0 OR p_hash_sha256 IS NULL OR p_hash_sha256 !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'datos_invalidos' USING ERRCODE = 'P0001';
  END IF;

  INSERT INTO public.exportacion_estadistica (desde, hasta, formato, filas, hash_sha256, generado_por, generado_en)
  VALUES (p_desde, p_hasta, p_formato, p_filas, p_hash_sha256, p_actor_id, now())
  RETURNING id INTO v_id;
  RETURN v_id;
END
$$;

REVOKE ALL ON FUNCTION public.registrar_exportacion_estadistica(uuid, date, date, text, integer, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.registrar_exportacion_estadistica(uuid, date, date, text, integer, text)
  TO service_role;

COMMIT;
