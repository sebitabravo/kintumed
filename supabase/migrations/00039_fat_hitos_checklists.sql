-- KIN-015 · D-73 y D-80: la tripulación asignada lee los hitos y marca los checklists de su FAT.
BEGIN;

ALTER POLICY hito_atencion_select ON public.hito_atencion
  USING (
    (SELECT public.rol_actual()) IN ('operadora', 'jefatura', 'admin', 'auditor')
    OR ((SELECT public.rol_actual()) = 'tripulacion' AND public.usuario_asignado_a_atencion(atencion_id))
  );

ALTER TABLE public.preparacion_tipo ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.preparacion_atencion ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.preparacion_tipo, public.preparacion_atencion FROM anon, authenticated;
GRANT SELECT ON public.preparacion_tipo TO authenticated;
GRANT SELECT, INSERT, DELETE ON public.preparacion_atencion TO authenticated;
REVOKE UPDATE ON public.documento_atencion FROM authenticated;

CREATE POLICY preparacion_tipo_select ON public.preparacion_tipo FOR SELECT TO authenticated
  USING ((SELECT public.rol_actual()) IN ('operadora', 'gestor_cama', 'tripulacion', 'jefatura', 'admin', 'auditor'));

CREATE POLICY preparacion_atencion_select ON public.preparacion_atencion FOR SELECT TO authenticated
  USING (
    (SELECT public.rol_actual()) IN ('operadora', 'gestor_cama', 'jefatura', 'admin', 'auditor')
    OR ((SELECT public.rol_actual()) = 'tripulacion' AND public.usuario_asignado_a_atencion(atencion_id))
  );
CREATE POLICY preparacion_atencion_insert ON public.preparacion_atencion FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.rol_actual()) = 'tripulacion' AND public.usuario_asignado_a_atencion(atencion_id));
CREATE POLICY preparacion_atencion_delete ON public.preparacion_atencion FOR DELETE TO authenticated
  USING ((SELECT public.rol_actual()) = 'tripulacion' AND public.usuario_asignado_a_atencion(atencion_id));
CREATE POLICY documento_atencion_insert ON public.documento_atencion FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.rol_actual()) = 'tripulacion' AND public.usuario_asignado_a_atencion(atencion_id));
CREATE POLICY documento_atencion_delete ON public.documento_atencion FOR DELETE TO authenticated
  USING ((SELECT public.rol_actual()) = 'tripulacion' AND public.usuario_asignado_a_atencion(atencion_id));

INSERT INTO public.preparacion_tipo (id, codigo, nombre, vigente) VALUES
  (1, 'LIMPIO', 'Paciente limpio', true),
  (2, 'VESTIDO', 'Vestido', true),
  (3, 'PANALES', 'Pañales', true),
  (4, 'UTILES_ASEO', 'Útiles de aseo', true),
  (5, 'PROTESIS_DENTAL', 'Prótesis dental', true),
  (6, 'ANTEOJOS', 'Anteojos', true),
  (7, 'DOCUMENTOS', 'Documentos', true),
  (8, 'DINERO', 'Dinero', true),
  (9, 'CELULAR', 'Celular', true),
  (10, 'CORREAS_ARNES', 'Uso de correas/arnés', true),
  (11, 'CINTURON', 'Uso cinturón de seguridad', true)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.documento_tipo (id, nombre) VALUES
  (1, 'Interconsulta'),
  (2, 'Carta de respaldo'),
  (3, 'Compra de servicios'),
  (4, 'Epicrisis'),
  (5, 'Ficha clínica'),
  (6, 'DAU'),
  (7, 'Carnet de alta'),
  (8, 'Carnet control embarazo'),
  (9, 'Consentimiento informado'),
  (10, 'RX'),
  (11, 'Receta'),
  (12, 'TAC'),
  (13, 'RNM'),
  (14, 'Exámenes'),
  (15, 'Hora a control'),
  (16, 'Ingreso a CONAC')
ON CONFLICT (id) DO NOTHING;

COMMIT;
