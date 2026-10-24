-- KIN-014 (#20) · CU-07 paso 2 · solo lectura. Muestra lo que `despachar_solicitud` aceptaría: disponibilidad
-- (movil.estado y sin atención abierta, D-68), vigencia de móvil y de base (D-31) y compatibilidad de tipo (D-69).
CREATE FUNCTION public.listar_moviles_compatibles(p_solicitud_id uuid)
RETURNS TABLE (
  movil_id smallint,
  numero text,
  tipo_codigo text,
  base_codigo text,
  base_nombre text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_solicitud public.solicitud_traslado;
  v_tipo_requerido public.tipo_movil;
  v_nivel_requerido smallint;
BEGIN
  IF auth.uid() IS NULL OR public.rol_actual() IS DISTINCT FROM 'operadora' THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'rol_no_autorizado';
  END IF;

  SELECT solicitud.* INTO v_solicitud
  FROM public.solicitud_traslado AS solicitud
  WHERE solicitud.id = p_solicitud_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'solicitud_no_encontrada';
  END IF;

  IF v_solicitud.estado IS DISTINCT FROM 'programada' THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'estado_invalido';
  END IF;

  SELECT tipo.* INTO v_tipo_requerido
  FROM public.tipo_movil AS tipo
  WHERE tipo.id = v_solicitud.tipo_movil_req_id;

  v_nivel_requerido := public.nivel_tipo_movil(v_tipo_requerido.codigo);
  IF v_nivel_requerido IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'tipo_movil_desconocido';
  END IF;

  RETURN QUERY
  SELECT movil.id, movil.numero, tipo.codigo, base.codigo, base.nombre
  FROM public.movil AS movil
  JOIN public.tipo_movil AS tipo ON tipo.id = movil.tipo_movil_id
  JOIN public.base AS base ON base.id = movil.base_id
  WHERE movil.estado = 'disponible'
    AND movil.vigente
    AND base.vigente
    AND NOT EXISTS (
      SELECT 1
      FROM public.atencion_traslado AS atencion
      WHERE atencion.movil_id = movil.id
        AND atencion.estado <> 'cerrada'
    )
    AND public.nivel_tipo_movil(tipo.codigo) >= v_nivel_requerido
  ORDER BY movil.numero;
END;
$$;

REVOKE ALL ON FUNCTION public.listar_moviles_compatibles(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.listar_moviles_compatibles(uuid) TO authenticated;
