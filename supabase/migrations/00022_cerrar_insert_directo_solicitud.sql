BEGIN;

DROP POLICY IF EXISTS "solicitud_traslado_insert" ON public."solicitud_traslado";
REVOKE INSERT ON public."solicitud_traslado" FROM authenticated;

COMMIT;
