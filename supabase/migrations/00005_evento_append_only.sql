-- KIN-005 · Issue #11 · evento es append-only: UPDATE y DELETE se rechazan y quedan auditados.
-- Informe 2, CP-11: el intento sobre evento queda rechazado por trigger y auditado.
-- El rechazo devuelve NULL en vez de RAISE: un RAISE revertiría la fila de auditoría de la misma
-- sentencia. Como la denegación de RLS, la sentencia afecta 0 filas. Desde 00006, authenticated
-- también llega aquí; antes, los REVOKE de 00001 lo cortaban con 42501.

BEGIN;

CREATE OR REPLACE FUNCTION public.rechazar_mutacion_evento()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.auditoria_acceso (usuario_id, accion, recurso, resultado, ocurrido_en)
  VALUES (auth.uid(), 'evento_' || lower(TG_OP), 'evento:' || OLD.id::text, 'rechazo', now());
  RETURN NULL;
END
$$;

REVOKE ALL ON FUNCTION public.rechazar_mutacion_evento() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER evento_rechazar_update
  BEFORE UPDATE ON public.evento
  FOR EACH ROW EXECUTE FUNCTION public.rechazar_mutacion_evento();

CREATE TRIGGER evento_rechazar_delete
  BEFORE DELETE ON public.evento
  FOR EACH ROW EXECUTE FUNCTION public.rechazar_mutacion_evento();

COMMIT;
