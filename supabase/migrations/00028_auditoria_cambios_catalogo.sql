-- KIN-008 · EC-04 · D-51: cada cambio en un catálogo queda en auditoria_acceso («cambios de catálogo», Tabla 62).
-- La carga inicial es la semilla versionada (00018 y scripts/seed), por eso el alta inicial no pasa por aquí.

BEGIN;

CREATE OR REPLACE FUNCTION public.auditar_cambio_catalogo()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  fila jsonb;
BEGIN
  fila := CASE WHEN TG_OP = 'DELETE' THEN to_jsonb(OLD) ELSE to_jsonb(NEW) END;
  INSERT INTO public.auditoria_acceso (usuario_id, accion, recurso, resultado, ocurrido_en)
  VALUES (auth.uid(), 'catalogo_' || lower(TG_OP), TG_TABLE_NAME || ':' || (fila ->> 'id'), 'exito', now());
  RETURN NULL;
END
$$;

REVOKE ALL ON FUNCTION public.auditar_cambio_catalogo() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER rol_auditar_catalogo AFTER INSERT OR UPDATE OR DELETE ON public.rol
  FOR EACH ROW EXECUTE FUNCTION public.auditar_cambio_catalogo();
CREATE TRIGGER tipo_movil_auditar_catalogo AFTER INSERT OR UPDATE OR DELETE ON public.tipo_movil
  FOR EACH ROW EXECUTE FUNCTION public.auditar_cambio_catalogo();
CREATE TRIGGER tipo_hito_auditar_catalogo AFTER INSERT OR UPDATE OR DELETE ON public.tipo_hito
  FOR EACH ROW EXECUTE FUNCTION public.auditar_cambio_catalogo();
CREATE TRIGGER clave_traslado_auditar_catalogo AFTER INSERT OR UPDATE OR DELETE ON public.clave_traslado
  FOR EACH ROW EXECUTE FUNCTION public.auditar_cambio_catalogo();
CREATE TRIGGER base_auditar_catalogo AFTER INSERT OR UPDATE OR DELETE ON public.base
  FOR EACH ROW EXECUTE FUNCTION public.auditar_cambio_catalogo();
CREATE TRIGGER recinto_auditar_catalogo AFTER INSERT OR UPDATE OR DELETE ON public.recinto
  FOR EACH ROW EXECUTE FUNCTION public.auditar_cambio_catalogo();
CREATE TRIGGER via_ingreso_auditar_catalogo AFTER INSERT OR UPDATE OR DELETE ON public.via_ingreso
  FOR EACH ROW EXECUTE FUNCTION public.auditar_cambio_catalogo();
CREATE TRIGGER motivo_suspension_auditar_catalogo AFTER INSERT OR UPDATE OR DELETE ON public.motivo_suspension
  FOR EACH ROW EXECUTE FUNCTION public.auditar_cambio_catalogo();
CREATE TRIGGER requerimiento_auditar_catalogo AFTER INSERT OR UPDATE OR DELETE ON public.requerimiento
  FOR EACH ROW EXECUTE FUNCTION public.auditar_cambio_catalogo();
CREATE TRIGGER documento_tipo_auditar_catalogo AFTER INSERT OR UPDATE OR DELETE ON public.documento_tipo
  FOR EACH ROW EXECUTE FUNCTION public.auditar_cambio_catalogo();
CREATE TRIGGER tipo_incidente_auditar_catalogo AFTER INSERT OR UPDATE OR DELETE ON public.tipo_incidente
  FOR EACH ROW EXECUTE FUNCTION public.auditar_cambio_catalogo();
CREATE TRIGGER servicio_auditar_catalogo AFTER INSERT OR UPDATE OR DELETE ON public.servicio
  FOR EACH ROW EXECUTE FUNCTION public.auditar_cambio_catalogo();
CREATE TRIGGER movil_auditar_catalogo AFTER INSERT OR UPDATE OR DELETE ON public.movil
  FOR EACH ROW EXECUTE FUNCTION public.auditar_cambio_catalogo();
CREATE TRIGGER motivo_rechazo_auditar_catalogo AFTER INSERT OR UPDATE OR DELETE ON public.motivo_rechazo
  FOR EACH ROW EXECUTE FUNCTION public.auditar_cambio_catalogo();

COMMIT;
