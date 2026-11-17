-- KIN-027 · #33 · CU-12: registro append-only de exportaciones y RPC solo para jefatura.
BEGIN;

REVOKE INSERT, UPDATE, DELETE ON public.exportacion_estadistica FROM authenticated;

CREATE OR REPLACE FUNCTION public.rechazar_mutacion_exportacion_estadistica()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.auditoria_acceso (usuario_id, accion, recurso, resultado, ocurrido_en)
  VALUES (
    auth.uid(),
    'exportacion_' || lower(TG_OP),
    'exportacion_estadistica:' || OLD.id::text,
    'rechazo',
    now()
  );
  RETURN NULL;
END
$$;

REVOKE ALL ON FUNCTION public.rechazar_mutacion_exportacion_estadistica() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS exportacion_estadistica_rechazar_update ON public.exportacion_estadistica;
DROP TRIGGER IF EXISTS exportacion_estadistica_rechazar_delete ON public.exportacion_estadistica;

CREATE TRIGGER exportacion_estadistica_rechazar_update
  BEFORE UPDATE ON public.exportacion_estadistica
  FOR EACH ROW EXECUTE FUNCTION public.rechazar_mutacion_exportacion_estadistica();

CREATE TRIGGER exportacion_estadistica_rechazar_delete
  BEFORE DELETE ON public.exportacion_estadistica
  FOR EACH ROW EXECUTE FUNCTION public.rechazar_mutacion_exportacion_estadistica();

CREATE OR REPLACE FUNCTION public.registrar_exportacion_estadistica(
  p_desde date,
  p_hasta date,
  p_formato text,
  p_filas integer,
  p_hash_sha256 text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_id uuid;
BEGIN
  IF public.rol_actual() <> 'jefatura' THEN
    RAISE EXCEPTION 'rol_no_autorizado' USING ERRCODE = '42501';
  END IF;

  IF p_desde IS NULL OR p_hasta IS NULL OR p_desde > p_hasta THEN
    RAISE EXCEPTION 'rango_invalido' USING ERRCODE = 'P0001';
  END IF;

  IF p_formato NOT IN ('csv', 'xlsx') OR char_length(p_formato) > 4 THEN
    RAISE EXCEPTION 'formato_invalido' USING ERRCODE = 'P0001';
  END IF;

  IF p_filas < 0 OR p_hash_sha256 IS NULL OR btrim(p_hash_sha256) = '' THEN
    RAISE EXCEPTION 'datos_invalidos' USING ERRCODE = 'P0001';
  END IF;

  INSERT INTO public.exportacion_estadistica (
    id,
    desde,
    hasta,
    formato,
    filas,
    hash_sha256,
    generado_por,
    generado_en
  )
  VALUES (
    gen_random_uuid(),
    p_desde,
    p_hasta,
    p_formato,
    p_filas,
    p_hash_sha256,
    auth.uid(),
    now()
  )
  RETURNING id INTO v_id;

  RETURN v_id;
END
$$;

REVOKE ALL ON FUNCTION public.registrar_exportacion_estadistica(date, date, text, integer, text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.registrar_exportacion_estadistica(date, date, text, integer, text)
  TO authenticated;

COMMIT;