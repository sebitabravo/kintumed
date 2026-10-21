-- KIN-028 · P2.1 (revisión Codex): dos altas concurrentes del mismo catálogo leían el mismo max(id); la segunda
-- chocaba con la clave primaria y el error salía como elemento_duplicado aunque los datos fuesen válidos.
-- Lock de transacción por catálogo: la segunda alta espera el COMMIT de la primera y calcula su id después.
-- Reemplaza la función de 00032 (que queda aplicada, no se edita).

BEGIN;

CREATE OR REPLACE FUNCTION public.admin_agregar_elemento_catalogo(
  p_actor uuid,
  p_tabla text,
  p_datos jsonb
)
RETURNS smallint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_id smallint;
BEGIN
  PERFORM public.admin_verificar_actor(p_actor);
  PERFORM set_config('kin.actor_id', p_actor::text, TRUE);

  IF p_tabla = 'movil' AND NOT EXISTS (
    SELECT 1 FROM public.base AS b WHERE b.id = (p_datos ->> 'base_id')::smallint AND b.vigente
    FOR SHARE
  ) THEN
    RAISE EXCEPTION 'referencia_invalida' USING ERRCODE = 'P0001';
  END IF;

  IF p_tabla NOT IN ('base', 'clave_traslado', 'recinto', 'movil', 'requerimiento') THEN
    RAISE EXCEPTION 'catalogo_no_admitido' USING ERRCODE = 'P0001';
  END IF;

  IF p_tabla = 'clave_traslado' THEN
    v_id := (p_datos ->> 'id')::smallint;
  ELSE
    -- El lock va antes de leer max(id): así la lectura ve las altas ya confirmadas del mismo catálogo.
    PERFORM pg_advisory_xact_lock(hashtext('kintumed.catalogo.' || p_tabla));
    EXECUTE format('SELECT (COALESCE(max(id), 0) + 1)::smallint FROM public.%I', p_tabla) INTO v_id;
  END IF;

  CASE p_tabla
    WHEN 'base' THEN
      INSERT INTO public.base (id, codigo, nombre, vigente)
      VALUES (v_id, p_datos ->> 'codigo', p_datos ->> 'nombre', TRUE);
    WHEN 'clave_traslado' THEN
      INSERT INTO public.clave_traslado (id, descripcion, tipo, requiere_cama, vigente)
      VALUES (v_id, p_datos ->> 'descripcion', p_datos ->> 'tipo', (p_datos ->> 'requiere_cama')::boolean, TRUE);
    WHEN 'recinto' THEN
      INSERT INTO public.recinto (id, codigo, nombre, tipo, comuna, vigente)
      VALUES (v_id, p_datos ->> 'codigo', p_datos ->> 'nombre', p_datos ->> 'tipo',
              NULLIF(p_datos ->> 'comuna', ''), TRUE);
    WHEN 'movil' THEN
      INSERT INTO public.movil (id, numero, tipo_movil_id, base_id, estado, vigente)
      VALUES (v_id, p_datos ->> 'numero', (p_datos ->> 'tipo_movil_id')::smallint,
              (p_datos ->> 'base_id')::smallint, p_datos ->> 'estado', TRUE);
    WHEN 'requerimiento' THEN
      INSERT INTO public.requerimiento (id, codigo, nombre, categoria, vigente)
      VALUES (v_id, p_datos ->> 'codigo', p_datos ->> 'nombre', p_datos ->> 'categoria', TRUE);
  END CASE;

  RETURN v_id;
END
$$;

COMMIT;
