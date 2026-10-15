BEGIN;

REVOKE UPDATE ON public.atencion_traslado FROM authenticated;
GRANT UPDATE (id, numero_fat, movil_id, despachador_id, estado, observaciones_traslado, cerrada_en)
  ON public.atencion_traslado TO authenticated;

COMMIT;
