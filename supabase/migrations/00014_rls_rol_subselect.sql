BEGIN;

ALTER POLICY paciente_insert ON public.paciente
  WITH CHECK (
    (SELECT public.rol_actual()) = 'operadora'
    AND es_sintetico IS TRUE
  );

ALTER POLICY solicitud_requerimiento_insert ON public.solicitud_requerimiento
  WITH CHECK (
    (SELECT public.rol_actual()) = 'operadora'
    AND EXISTS (
      SELECT 1
      FROM public.solicitud_traslado AS s
      WHERE s.id = solicitud_requerimiento.solicitud_id
        AND s.operadora_id = auth.uid()
    )
  );

ALTER POLICY tripulante_atencion_insert ON public.tripulante_atencion
  WITH CHECK (
    (SELECT public.rol_actual()) = 'operadora'
    AND EXISTS (
      SELECT 1
      FROM public.atencion_traslado AS a
      WHERE a.id = tripulante_atencion.atencion_id
        AND a.despachador_id = auth.uid()
    )
  );

ALTER POLICY solicitud_traslado_update ON public.solicitud_traslado
  USING (
    (SELECT public.rol_actual()) = 'operadora'
    OR (
      (SELECT public.rol_actual()) = 'gestor_cama'
      AND estado = 'en_gestion_cama'
    )
  )
  WITH CHECK (
    (SELECT public.rol_actual()) = 'operadora'
    OR (
      (SELECT public.rol_actual()) = 'gestor_cama'
      AND estado IN ('en_gestion_cama', 'programada', 'suspendida')
    )
  );

COMMIT;
