-- KIN-028 · Issue #34 · CU-14: catálogos administrables sin borrado físico.
-- Informe 2, CU-14: agregar o desactivar claves, recintos, móviles, bases y requerimientos;
-- «elemento en uso: solo desactivar, no borrar»; «catálogo versionado y auditado».
-- Desactivar = `vigente = false` (Tabla 63, clave_traslado). Las columnas `vigente` de recinto, movil y
-- requerimiento vienen de la migración Drizzle 0012 (DDL en schema.ts).

BEGIN;

-- 1. Auditoría con actor. El trigger leía solo auth.uid(), que es NULL cuando escribe service_role.
--    Las funciones admin_* fijan `kin.actor_id` dentro de su transacción; sin ese valor se usa la sesión JWT.
CREATE OR REPLACE FUNCTION public.auditar_cambio_catalogo()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  fila jsonb;
BEGIN
  fila := CASE WHEN TG_OP = 'DELETE' THEN to_jsonb(OLD) ELSE to_jsonb(NEW) END;
  INSERT INTO public.auditoria_acceso (usuario_id, accion, recurso, resultado, ocurrido_en)
  VALUES (
    COALESCE(auth.uid(), NULLIF(current_setting('kin.actor_id', TRUE), '')::uuid),
    'catalogo_' || lower(TG_OP),
    TG_TABLE_NAME || ':' || (fila ->> 'id'),
    'exito',
    now()
  );
  RETURN NULL;
END
$$;

-- 2. Sin DELETE en catálogos ni en usuario: la baja es lógica (vigente / activo).
REVOKE DELETE ON public.rol, public.tipo_movil, public.tipo_hito, public.clave_traslado, public.base,
  public.recinto, public.via_ingreso, public.motivo_suspension, public.motivo_rechazo, public.requerimiento,
  public.documento_tipo, public.tipo_incidente, public.servicio, public.movil, public.usuario
FROM authenticated, anon;

DROP POLICY IF EXISTS rol_delete ON public.rol;
DROP POLICY IF EXISTS tipo_movil_delete ON public.tipo_movil;
DROP POLICY IF EXISTS tipo_hito_delete ON public.tipo_hito;
DROP POLICY IF EXISTS clave_traslado_delete ON public.clave_traslado;
DROP POLICY IF EXISTS base_delete ON public.base;
DROP POLICY IF EXISTS recinto_delete ON public.recinto;
DROP POLICY IF EXISTS via_ingreso_delete ON public.via_ingreso;
DROP POLICY IF EXISTS motivo_suspension_delete ON public.motivo_suspension;
DROP POLICY IF EXISTS requerimiento_delete ON public.requerimiento;
DROP POLICY IF EXISTS documento_tipo_delete ON public.documento_tipo;
DROP POLICY IF EXISTS tipo_incidente_delete ON public.tipo_incidente;
DROP POLICY IF EXISTS servicio_delete ON public.servicio;
DROP POLICY IF EXISTS movil_delete ON public.movil;
DROP POLICY IF EXISTS usuario_delete ON public.usuario;

-- 3. Desactivar o reactivar un elemento. Lista blanca fija: el nombre de tabla nunca viene sin validar.
CREATE OR REPLACE FUNCTION public.admin_cambiar_vigencia_catalogo(
  p_actor uuid,
  p_tabla text,
  p_id smallint,
  p_vigente boolean
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_filas integer;
BEGIN
  PERFORM public.admin_verificar_actor(p_actor);
  PERFORM set_config('kin.actor_id', p_actor::text, TRUE);

  IF p_tabla NOT IN ('base', 'clave_traslado', 'recinto', 'movil', 'requerimiento') THEN
    RAISE EXCEPTION 'catalogo_no_admitido' USING ERRCODE = 'P0001';
  END IF;

  EXECUTE format('UPDATE public.%I SET vigente = $1 WHERE id = $2', p_tabla)
    USING p_vigente, p_id;
  GET DIAGNOSTICS v_filas = ROW_COUNT;
  IF v_filas = 0 THEN
    RAISE EXCEPTION 'elemento_no_encontrado' USING ERRCODE = 'P0002';
  END IF;
END
$$;

-- 4. Agregar un elemento. `clave_traslado` usa el número que asigna la unidad (no se inventa, KIN-042);
--    el resto toma el siguiente id libre.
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

REVOKE ALL ON FUNCTION public.admin_cambiar_vigencia_catalogo(uuid, text, smallint, boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_agregar_elemento_catalogo(uuid, text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_cambiar_vigencia_catalogo(uuid, text, smallint, boolean) TO service_role;
GRANT EXECUTE ON FUNCTION public.admin_agregar_elemento_catalogo(uuid, text, jsonb) TO service_role;

-- 5. Un elemento desactivado no entra en registros nuevos, en ningún camino de escritura (no solo en la UI).
--    Los históricos no cambian: el trigger solo revisa INSERT o UPDATE de la columna FK.
CREATE OR REPLACE FUNCTION public.exigir_catalogo_vigente()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_id text;
  v_vigente boolean;
BEGIN
  -- TG_ARGV[0]: tabla del catálogo. TG_ARGV[1]: columna FK de la tabla que dispara.
  v_id := to_jsonb(NEW) ->> TG_ARGV[1];
  IF v_id IS NULL THEN
    RETURN NEW;
  END IF;
  EXECUTE format('SELECT c.vigente FROM public.%I AS c WHERE c.id = $1::smallint FOR SHARE', TG_ARGV[0])
    INTO v_vigente USING v_id;
  -- Fila inexistente: no es un uso inactivo; la FK la rechaza con 23503.
  IF v_vigente IS NULL THEN
    RETURN NEW;
  END IF;
  IF v_vigente IS DISTINCT FROM TRUE THEN
    RAISE EXCEPTION 'catalogo_inactivo' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END
$$;

REVOKE ALL ON FUNCTION public.exigir_catalogo_vigente() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER solicitud_requerimiento_vigente BEFORE INSERT OR UPDATE OF requerimiento_id ON public.solicitud_requerimiento
  FOR EACH ROW EXECUTE FUNCTION public.exigir_catalogo_vigente('requerimiento', 'requerimiento_id');
CREATE TRIGGER intento_cama_recinto_vigente BEFORE INSERT OR UPDATE OF recinto_id ON public.intento_cama
  FOR EACH ROW EXECUTE FUNCTION public.exigir_catalogo_vigente('recinto', 'recinto_id');
CREATE TRIGGER solicitud_destino_solicitado_vigente BEFORE INSERT OR UPDATE OF destino_solicitado_id ON public.solicitud_traslado
  FOR EACH ROW EXECUTE FUNCTION public.exigir_catalogo_vigente('recinto', 'destino_solicitado_id');
CREATE TRIGGER solicitud_destino_final_vigente BEFORE INSERT OR UPDATE OF destino_final_id ON public.solicitud_traslado
  FOR EACH ROW EXECUTE FUNCTION public.exigir_catalogo_vigente('recinto', 'destino_final_id');
CREATE TRIGGER atencion_movil_vigente BEFORE INSERT OR UPDATE OF movil_id ON public.atencion_traslado
  FOR EACH ROW EXECUTE FUNCTION public.exigir_catalogo_vigente('movil', 'movil_id');
CREATE TRIGGER entrega_recinto_vigente BEFORE INSERT OR UPDATE OF recinto_id ON public.entrega_paciente
  FOR EACH ROW EXECUTE FUNCTION public.exigir_catalogo_vigente('recinto', 'recinto_id');


COMMIT;
