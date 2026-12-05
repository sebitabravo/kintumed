-- Prueba adversarial DB-04 (docs/seguridad.md, D-121). La Tabla 20 niega a gestor_cama hito_atencion,
-- control_signos, incidente y entrega_paciente, pero evento_select (00009) le dejaba leer los mismos datos
-- copiados en evento.datos (signos vitales, nombre y cargo del receptor) con GET /rest/v1/evento.
-- Su consola solo usa los eventos de la solicitud (bandeja en Realtime, historial y detalle).
BEGIN;

ALTER POLICY "evento_select" ON public."evento"
  USING (
    (SELECT public.rol_actual()) = ANY (ARRAY['operadora'::text, 'jefatura'::text, 'admin'::text, 'auditor'::text])
    OR ((SELECT public.rol_actual()) = 'gestor_cama'::text
        AND agregado = ANY (ARRAY['solicitud_traslado'::text, 'solicitud'::text]))
    OR ((SELECT public.rol_actual()) = 'tripulacion'::text AND actor_id = (SELECT auth.uid()))
  );

COMMIT;
