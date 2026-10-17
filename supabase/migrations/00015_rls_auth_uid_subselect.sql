BEGIN;

ALTER POLICY solicitud_requerimiento_insert ON public.solicitud_requerimiento
  WITH CHECK (
    (SELECT public.rol_actual()) = 'operadora'
    AND EXISTS (
      SELECT 1
      FROM public.solicitud_traslado AS s
      WHERE s.id = solicitud_requerimiento.solicitud_id
        AND s.operadora_id = (SELECT auth.uid())
    )
  );

ALTER POLICY tripulante_atencion_insert ON public.tripulante_atencion
  WITH CHECK (
    (SELECT public.rol_actual()) = 'operadora'
    AND EXISTS (
      SELECT 1
      FROM public.atencion_traslado AS a
      WHERE a.id = tripulante_atencion.atencion_id
        AND a.despachador_id = (SELECT auth.uid())
    )
  );

COMMIT;
