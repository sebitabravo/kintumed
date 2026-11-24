-- KIN-030 · D-118: el corte mensual es de solo lectura para jefatura y administrador.
BEGIN;

ALTER TABLE public.cierre_periodo ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cierre_periodo FORCE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.cierre_periodo FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.cierre_periodo TO authenticated;
-- El cron usa BYPASSRLS con service_role y solo inserta cortes nuevos (ON CONFLICT DO NOTHING).
GRANT SELECT, INSERT ON TABLE public.cierre_periodo TO service_role;

CREATE POLICY cierre_periodo_select ON public.cierre_periodo FOR SELECT TO authenticated
  USING ((SELECT public.rol_actual()) IN ('jefatura', 'admin'));

COMMIT;
