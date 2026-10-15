-- KIN-005 · Issue #11 · CP-11: el UPDATE o DELETE de un administrador llega al trigger, que lo rechaza
-- y lo audita. Los REVOKE de 00001 lo cortaban antes con 42501 y sin auditoría.
-- Las políticas solo permiten que la fila llegue al trigger de 00005: ese trigger es la única barrera.
-- Si se elimina o desactiva, authenticated podría modificar evento. Por eso la prueba de integración
-- verifica que el trigger siga habilitado.

BEGIN;

GRANT UPDATE, DELETE ON public.evento TO authenticated;

CREATE POLICY evento_update_auditado ON public.evento
  FOR UPDATE TO authenticated
  USING (true);

CREATE POLICY evento_delete_auditado ON public.evento
  FOR DELETE TO authenticated
  USING (true);

COMMIT;
