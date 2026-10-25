-- KIN-014 (#20) · D-69: el orden de capacidad de tipo_movil vive en el catálogo (AGENTS: catálogos en BD, no
-- fijos en código). La columna `nivel` la crea drizzle/0014. Aquí se rellenan las filas ATS, BAS y AVA que ya
-- existan y `nivel_tipo_movil` pasa a leer la columna en lugar de un CASE fijo.
UPDATE public.tipo_movil
SET nivel = CASE codigo WHEN 'ATS' THEN 1 WHEN 'BAS' THEN 2 WHEN 'AVA' THEN 3 END
WHERE nivel IS NULL AND codigo IN ('ATS', 'BAS', 'AVA');

-- Un código sin fila o sin nivel devuelve NULL: las RPC de despacho lo rechazan como tipo_movil_desconocido.
CREATE OR REPLACE FUNCTION public.nivel_tipo_movil(p_codigo text)
RETURNS smallint
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
  SELECT tipo.nivel FROM public.tipo_movil AS tipo WHERE tipo.codigo = p_codigo;
$$;

REVOKE ALL ON FUNCTION public.nivel_tipo_movil(text) FROM PUBLIC, anon, authenticated;
