-- C2: grants and row conditions follow CU-02, CU-05, CU-06, CU-09 and SP 1.1, 1.3, 2.1.
BEGIN;

REVOKE UPDATE ON public.solicitud_traslado FROM authenticated;
GRANT UPDATE (
  estado,
  programada_para,
  motivo_suspension_id,
  clave_final_id,
  destino_final_id,
  servicio_sala_cama_destino
) ON public.solicitud_traslado TO authenticated;

ALTER POLICY solicitud_traslado_update ON public.solicitud_traslado
  USING (
    public.rol_actual() = 'operadora'
    OR (public.rol_actual() = 'gestor_cama' AND estado = 'en_gestion_cama')
  )
  WITH CHECK (
    public.rol_actual() = 'operadora'
    OR (
      public.rol_actual() = 'gestor_cama'
      AND estado IN ('en_gestion_cama', 'programada', 'suspendida')
    )
  );

CREATE POLICY solicitud_requerimiento_insert ON public.solicitud_requerimiento
  FOR INSERT TO authenticated
  WITH CHECK (
    public.rol_actual() = 'operadora'
    AND EXISTS (
      SELECT 1
      FROM public.solicitud_traslado AS s
      WHERE s.id = solicitud_requerimiento.solicitud_id
        AND s.operadora_id = auth.uid()
    )
  );

CREATE POLICY tripulante_atencion_insert ON public.tripulante_atencion
  FOR INSERT TO authenticated
  WITH CHECK (
    public.rol_actual() = 'operadora'
    AND EXISTS (
      SELECT 1
      FROM public.atencion_traslado AS a
      WHERE a.id = tripulante_atencion.atencion_id
        AND a.despachador_id = auth.uid()
    )
  );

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
       OR NEW.motivo_suspension_id IS DISTINCT FROM OLD.motivo_suspension_id
       OR NEW.clave_final_id IS DISTINCT FROM OLD.clave_final_id THEN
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

REVOKE ALL ON FUNCTION public.validar_campos_solicitud_por_rol() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER solicitud_validar_campos_por_rol
  BEFORE UPDATE ON public.solicitud_traslado
  FOR EACH ROW
  EXECUTE FUNCTION public.validar_campos_solicitud_por_rol();

COMMIT;
