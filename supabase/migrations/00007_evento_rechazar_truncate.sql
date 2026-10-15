-- KIN-005 · Issue #11 · TRUNCATE también borra filas de evento; el Informe 2 prohíbe borrarlas.
-- TRUNCATE no tiene filas que dejar en 0, así que el rechazo es un error (42501).
-- No queda auditoría: un RAISE revierte la sentencia y con ella cualquier fila de auditoría.

BEGIN;

CREATE OR REPLACE FUNCTION public.rechazar_truncate_evento()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'evento es append-only: TRUNCATE rechazado' USING ERRCODE = '42501';
END
$$;

REVOKE ALL ON FUNCTION public.rechazar_truncate_evento() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER evento_rechazar_truncate
  BEFORE TRUNCATE ON public.evento
  FOR EACH STATEMENT EXECUTE FUNCTION public.rechazar_truncate_evento();

COMMIT;
