-- KIN-005 · Issue #11 · Supabase concede TRUNCATE, REFERENCES y TRIGGER a anon y authenticated en cada tabla.
-- TRUNCATE no pasa por RLS ni dispara políticas: con el privilegio, una sesión authenticated podía vaciar
-- auditoria_acceso o cualquier tabla operativa. Los REVOKE de 00001 no quitaban TRUNCATE, REFERENCES ni
-- TRIGGER a authenticated. Anon sí quedó sin privilegios en tablas existentes, pero las tablas nuevas los heredan.
-- ALTER DEFAULT PRIVILEGES evita el mismo hueco en tablas que se creen después.

BEGIN;

REVOKE TRUNCATE, REFERENCES, TRIGGER ON ALL TABLES IN SCHEMA public FROM anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE TRUNCATE, REFERENCES, TRIGGER ON TABLES FROM anon, authenticated;

COMMIT;
