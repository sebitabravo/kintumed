-- D-50 y KIN-012: cada rol activo conserva lectura de sus eventos; auditoría puede reconstruir
-- eventos de otros actores solo si pertenecen a una solicitud o atención visible por sus políticas.
BEGIN;

DROP POLICY IF EXISTS evento_select ON public.evento;

CREATE POLICY evento_select ON public.evento
  FOR SELECT TO authenticated
  USING (
    (
      (SELECT public.rol_actual()) IS NOT NULL
      AND actor_id = (SELECT auth.uid())
    )
    OR (
      (SELECT public.rol_actual()) IN ('jefatura', 'admin', 'auditor')
      AND (
        (
          agregado IN ('solicitud_traslado', 'solicitud')
          AND EXISTS (
            SELECT 1
            FROM public.solicitud_traslado AS s
            WHERE s.id = evento.agregado_id
          )
        )
        OR (
          agregado = 'atencion'
          AND EXISTS (
            SELECT 1
            FROM public.atencion_traslado AS a
            WHERE a.id = evento.agregado_id
          )
        )
      )
    )
  );

COMMIT;
