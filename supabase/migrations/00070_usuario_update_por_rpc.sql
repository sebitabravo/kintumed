-- Prueba adversarial DB-07 (docs/seguridad.md, D-121). Con usuario_update (00001) el admin podía
-- desactivarse o degradar al último admin con PATCH directo, saltándose las guardas y la auditoría de
-- admin_aplicar_cambio_usuario (00031). La consola ya usa solo esas RPC con service_role.
BEGIN;

DROP POLICY usuario_update ON public.usuario;

COMMIT;
