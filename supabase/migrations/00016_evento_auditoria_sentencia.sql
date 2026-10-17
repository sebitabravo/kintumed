-- KIN-005 · D-20: cada intento de UPDATE o DELETE sobre evento queda auditado por sentencia.
-- El recurso es genérico porque un trigger de sentencia no recibe las filas afectadas.

BEGIN;

CREATE OR REPLACE FUNCTION public.rechazar_mutacion_evento()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN NULL;
END
$$;

REVOKE ALL ON FUNCTION public.rechazar_mutacion_evento() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.auditar_intento_evento()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  INSERT INTO public.auditoria_acceso (usuario_id, accion, recurso, resultado, ocurrido_en)
  VALUES (auth.uid(), 'evento_' || lower(TG_OP), 'evento', 'rechazo', now());
  RETURN NULL;
END
$$;

REVOKE ALL ON FUNCTION public.auditar_intento_evento() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER evento_auditar_update
  BEFORE UPDATE ON public.evento
  FOR EACH STATEMENT EXECUTE FUNCTION public.auditar_intento_evento();

CREATE TRIGGER evento_auditar_delete
  BEFORE DELETE ON public.evento
  FOR EACH STATEMENT EXECUTE FUNCTION public.auditar_intento_evento();

COMMIT;
