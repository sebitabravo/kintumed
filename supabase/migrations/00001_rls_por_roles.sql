-- KIN-004 · Issue #10 · Matriz rol-acción del Informe 2, Tabla 20.
-- Fuente normativa: Informe 2 (Sebastián Bravo, IEI N8-C2), Tabla 20.
-- El rol `auditor` no tiene columna en la Tabla 20; hereda la columna Jefatura
-- por decisión de Sebastián Bravo del 14-oct-2026 (D-15 en docs/decisiones.md).
-- Ruta: docs/decisiones.md D-04. Esquema primero (drizzle/), este archivo después.
--
-- Las seis tablas sin fila propia en la Tabla 20 (paciente, dispositivo,
-- solicitud_requerimiento, tripulante_atencion, documento_atencion y
-- exportacion_estadistica) reciben solo lectura derivada: paciente y
-- solicitud_requerimiento siguen la visibilidad de solicitud_traslado;
-- dispositivo sigue usuario; tripulante_atencion y documento_atencion siguen
-- atencion_traslado; exportacion_estadistica queda para jefatura, admin y
-- auditor, que pueden leer las tablas operativas de origen.

BEGIN;

INSERT INTO public.rol (id, codigo, nombre, descripcion) VALUES
  (1, 'operadora', 'Operadora', 'Recibe, registra, programa, despacha y suspende solicitudes.'),
  (2, 'gestor_cama', 'Gestor de cama', 'Consulta disponibilidad de cama en la red.'),
  (3, 'tripulacion', 'Tripulación', 'Registra la atención en ruta.'),
  (4, 'jefatura', 'Jefatura', 'Supervisa indicadores, auditoría y estadísticas.'),
  (5, 'admin', 'Administrador', 'Gestiona usuarios, roles y catálogos.'),
  (6, 'auditor', 'Auditor', 'Solo lectura; hereda Jefatura según D-15.')
ON CONFLICT (codigo) DO NOTHING;

CREATE OR REPLACE FUNCTION public.rol_actual()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT r.codigo
  FROM public.usuario AS u
  JOIN public.rol AS r ON r.id = u.rol_id
  WHERE u.id = auth.uid()
    AND u.activo IS TRUE
$$;

-- La consulta protegida queda acotada a la pertenencia del usuario actual.
-- SECURITY DEFINER evita que RLS sobre las tablas de asignación recursione.
CREATE OR REPLACE FUNCTION public.usuario_asignado_a_atencion(p_atencion_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.tripulante_atencion AS ta
    JOIN public.usuario AS u ON u.id = ta.usuario_id
    JOIN public.rol AS r ON r.id = u.rol_id
    WHERE ta.atencion_id = p_atencion_id
      AND ta.usuario_id = auth.uid()
      AND u.activo IS TRUE
      AND r.codigo = 'tripulacion'
  )
$$;

CREATE OR REPLACE FUNCTION public.usuario_asignado_a_solicitud(p_solicitud_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.atencion_traslado AS a
    WHERE a.solicitud_id = p_solicitud_id
      AND public.usuario_asignado_a_atencion(a.id)
  )
$$;

CREATE OR REPLACE FUNCTION public.puede_leer_solicitud(p_solicitud_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.rol_actual() IN ('operadora', 'gestor_cama', 'jefatura', 'admin', 'auditor')
      OR (public.rol_actual() = 'tripulacion'
          AND public.usuario_asignado_a_solicitud(p_solicitud_id))
$$;

CREATE OR REPLACE FUNCTION public.puede_leer_paciente(p_paciente_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.solicitud_traslado AS s
    WHERE s.paciente_id = p_paciente_id
      AND public.puede_leer_solicitud(s.id)
  )
$$;

DO $$
DECLARE
  table_name text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY[
    'rol', 'tipo_movil', 'tipo_hito', 'clave_traslado', 'base', 'recinto',
    'via_ingreso', 'motivo_suspension', 'requerimiento', 'documento_tipo',
    'tipo_incidente', 'servicio', 'movil', 'paciente', 'usuario', 'dispositivo',
    'solicitud_traslado', 'solicitud_requerimiento', 'intento_cama',
    'atencion_traslado', 'tripulante_atencion', 'documento_atencion', 'evento',
    'hito_atencion', 'control_signos', 'incidente', 'entrega_paciente',
    'auditoria_acceso', 'exportacion_estadistica'
  ] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', table_name);
    EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY', table_name);
  END LOOP;
END $$;

-- authenticated es el único rol PostgreSQL compartido por las cuentas de app.
-- Sus privilegios permiten llegar a RLS; la matriz concreta vive en políticas.
REVOKE ALL ON SCHEMA public FROM anon;
GRANT USAGE ON SCHEMA public TO authenticated;
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;

-- solicitud_traslado solo admite UPDATE de estado, incluso antes de evaluar RLS.
REVOKE UPDATE ON public.solicitud_traslado FROM authenticated;
GRANT UPDATE (estado) ON public.solicitud_traslado TO authenticated;

-- evento es append-only por política; auditoria_acceso no admite escritura cliente.
REVOKE UPDATE, DELETE ON public.evento FROM authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.auditoria_acceso FROM authenticated;

REVOKE ALL ON FUNCTION public.rol_actual() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.usuario_asignado_a_atencion(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.usuario_asignado_a_solicitud(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.puede_leer_solicitud(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.puede_leer_paciente(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rol_actual() TO authenticated;
GRANT EXECUTE ON FUNCTION public.usuario_asignado_a_atencion(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.usuario_asignado_a_solicitud(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.puede_leer_solicitud(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.puede_leer_paciente(uuid) TO authenticated;

-- Catálogos: todos leen; únicamente admin modifica.
CREATE POLICY rol_select ON public.rol FOR SELECT TO authenticated
  USING (public.rol_actual() IN ('operadora', 'gestor_cama', 'tripulacion', 'jefatura', 'admin', 'auditor'));
CREATE POLICY rol_insert ON public.rol FOR INSERT TO authenticated
  WITH CHECK (public.rol_actual() = 'admin');
CREATE POLICY rol_update ON public.rol FOR UPDATE TO authenticated
  USING (public.rol_actual() = 'admin') WITH CHECK (public.rol_actual() = 'admin');
CREATE POLICY rol_delete ON public.rol FOR DELETE TO authenticated
  USING (public.rol_actual() = 'admin');

CREATE POLICY tipo_movil_select ON public.tipo_movil FOR SELECT TO authenticated
  USING (public.rol_actual() IN ('operadora', 'gestor_cama', 'tripulacion', 'jefatura', 'admin', 'auditor'));
CREATE POLICY tipo_movil_insert ON public.tipo_movil FOR INSERT TO authenticated
  WITH CHECK (public.rol_actual() = 'admin');
CREATE POLICY tipo_movil_update ON public.tipo_movil FOR UPDATE TO authenticated
  USING (public.rol_actual() = 'admin') WITH CHECK (public.rol_actual() = 'admin');
CREATE POLICY tipo_movil_delete ON public.tipo_movil FOR DELETE TO authenticated
  USING (public.rol_actual() = 'admin');

CREATE POLICY tipo_hito_select ON public.tipo_hito FOR SELECT TO authenticated
  USING (public.rol_actual() IN ('operadora', 'gestor_cama', 'tripulacion', 'jefatura', 'admin', 'auditor'));
CREATE POLICY tipo_hito_insert ON public.tipo_hito FOR INSERT TO authenticated
  WITH CHECK (public.rol_actual() = 'admin');
CREATE POLICY tipo_hito_update ON public.tipo_hito FOR UPDATE TO authenticated
  USING (public.rol_actual() = 'admin') WITH CHECK (public.rol_actual() = 'admin');
CREATE POLICY tipo_hito_delete ON public.tipo_hito FOR DELETE TO authenticated
  USING (public.rol_actual() = 'admin');

CREATE POLICY clave_traslado_select ON public.clave_traslado FOR SELECT TO authenticated
  USING (public.rol_actual() IN ('operadora', 'gestor_cama', 'tripulacion', 'jefatura', 'admin', 'auditor'));
CREATE POLICY clave_traslado_insert ON public.clave_traslado FOR INSERT TO authenticated
  WITH CHECK (public.rol_actual() = 'admin');
CREATE POLICY clave_traslado_update ON public.clave_traslado FOR UPDATE TO authenticated
  USING (public.rol_actual() = 'admin') WITH CHECK (public.rol_actual() = 'admin');
CREATE POLICY clave_traslado_delete ON public.clave_traslado FOR DELETE TO authenticated
  USING (public.rol_actual() = 'admin');

CREATE POLICY base_select ON public.base FOR SELECT TO authenticated
  USING (public.rol_actual() IN ('operadora', 'gestor_cama', 'tripulacion', 'jefatura', 'admin', 'auditor'));
CREATE POLICY base_insert ON public.base FOR INSERT TO authenticated
  WITH CHECK (public.rol_actual() = 'admin');
CREATE POLICY base_update ON public.base FOR UPDATE TO authenticated
  USING (public.rol_actual() = 'admin') WITH CHECK (public.rol_actual() = 'admin');
CREATE POLICY base_delete ON public.base FOR DELETE TO authenticated
  USING (public.rol_actual() = 'admin');

CREATE POLICY recinto_select ON public.recinto FOR SELECT TO authenticated
  USING (public.rol_actual() IN ('operadora', 'gestor_cama', 'tripulacion', 'jefatura', 'admin', 'auditor'));
CREATE POLICY recinto_insert ON public.recinto FOR INSERT TO authenticated
  WITH CHECK (public.rol_actual() = 'admin');
CREATE POLICY recinto_update ON public.recinto FOR UPDATE TO authenticated
  USING (public.rol_actual() = 'admin') WITH CHECK (public.rol_actual() = 'admin');
CREATE POLICY recinto_delete ON public.recinto FOR DELETE TO authenticated
  USING (public.rol_actual() = 'admin');

CREATE POLICY via_ingreso_select ON public.via_ingreso FOR SELECT TO authenticated
  USING (public.rol_actual() IN ('operadora', 'gestor_cama', 'tripulacion', 'jefatura', 'admin', 'auditor'));
CREATE POLICY via_ingreso_insert ON public.via_ingreso FOR INSERT TO authenticated
  WITH CHECK (public.rol_actual() = 'admin');
CREATE POLICY via_ingreso_update ON public.via_ingreso FOR UPDATE TO authenticated
  USING (public.rol_actual() = 'admin') WITH CHECK (public.rol_actual() = 'admin');
CREATE POLICY via_ingreso_delete ON public.via_ingreso FOR DELETE TO authenticated
  USING (public.rol_actual() = 'admin');

CREATE POLICY motivo_suspension_select ON public.motivo_suspension FOR SELECT TO authenticated
  USING (public.rol_actual() IN ('operadora', 'gestor_cama', 'tripulacion', 'jefatura', 'admin', 'auditor'));
CREATE POLICY motivo_suspension_insert ON public.motivo_suspension FOR INSERT TO authenticated
  WITH CHECK (public.rol_actual() = 'admin');
CREATE POLICY motivo_suspension_update ON public.motivo_suspension FOR UPDATE TO authenticated
  USING (public.rol_actual() = 'admin') WITH CHECK (public.rol_actual() = 'admin');
CREATE POLICY motivo_suspension_delete ON public.motivo_suspension FOR DELETE TO authenticated
  USING (public.rol_actual() = 'admin');

CREATE POLICY requerimiento_select ON public.requerimiento FOR SELECT TO authenticated
  USING (public.rol_actual() IN ('operadora', 'gestor_cama', 'tripulacion', 'jefatura', 'admin', 'auditor'));
CREATE POLICY requerimiento_insert ON public.requerimiento FOR INSERT TO authenticated
  WITH CHECK (public.rol_actual() = 'admin');
CREATE POLICY requerimiento_update ON public.requerimiento FOR UPDATE TO authenticated
  USING (public.rol_actual() = 'admin') WITH CHECK (public.rol_actual() = 'admin');
CREATE POLICY requerimiento_delete ON public.requerimiento FOR DELETE TO authenticated
  USING (public.rol_actual() = 'admin');

CREATE POLICY documento_tipo_select ON public.documento_tipo FOR SELECT TO authenticated
  USING (public.rol_actual() IN ('operadora', 'gestor_cama', 'tripulacion', 'jefatura', 'admin', 'auditor'));
CREATE POLICY documento_tipo_insert ON public.documento_tipo FOR INSERT TO authenticated
  WITH CHECK (public.rol_actual() = 'admin');
CREATE POLICY documento_tipo_update ON public.documento_tipo FOR UPDATE TO authenticated
  USING (public.rol_actual() = 'admin') WITH CHECK (public.rol_actual() = 'admin');
CREATE POLICY documento_tipo_delete ON public.documento_tipo FOR DELETE TO authenticated
  USING (public.rol_actual() = 'admin');

CREATE POLICY tipo_incidente_select ON public.tipo_incidente FOR SELECT TO authenticated
  USING (public.rol_actual() IN ('operadora', 'gestor_cama', 'tripulacion', 'jefatura', 'admin', 'auditor'));
CREATE POLICY tipo_incidente_insert ON public.tipo_incidente FOR INSERT TO authenticated
  WITH CHECK (public.rol_actual() = 'admin');
CREATE POLICY tipo_incidente_update ON public.tipo_incidente FOR UPDATE TO authenticated
  USING (public.rol_actual() = 'admin') WITH CHECK (public.rol_actual() = 'admin');
CREATE POLICY tipo_incidente_delete ON public.tipo_incidente FOR DELETE TO authenticated
  USING (public.rol_actual() = 'admin');

CREATE POLICY servicio_select ON public.servicio FOR SELECT TO authenticated
  USING (public.rol_actual() IN ('operadora', 'gestor_cama', 'tripulacion', 'jefatura', 'admin', 'auditor'));
CREATE POLICY servicio_insert ON public.servicio FOR INSERT TO authenticated
  WITH CHECK (public.rol_actual() = 'admin');
CREATE POLICY servicio_update ON public.servicio FOR UPDATE TO authenticated
  USING (public.rol_actual() = 'admin') WITH CHECK (public.rol_actual() = 'admin');
CREATE POLICY servicio_delete ON public.servicio FOR DELETE TO authenticated
  USING (public.rol_actual() = 'admin');

CREATE POLICY movil_select ON public.movil FOR SELECT TO authenticated
  USING (public.rol_actual() IN ('operadora', 'gestor_cama', 'tripulacion', 'jefatura', 'admin', 'auditor'));
CREATE POLICY movil_insert ON public.movil FOR INSERT TO authenticated
  WITH CHECK (public.rol_actual() = 'admin');
CREATE POLICY movil_update ON public.movil FOR UPDATE TO authenticated
  USING (public.rol_actual() = 'admin') WITH CHECK (public.rol_actual() = 'admin');
CREATE POLICY movil_delete ON public.movil FOR DELETE TO authenticated
  USING (public.rol_actual() = 'admin');

-- Usuario: perfiles operativos ven el propio; jefatura, admin y auditor ven todos.
CREATE POLICY usuario_select ON public.usuario FOR SELECT TO authenticated
  USING (
    (public.rol_actual() IN ('operadora', 'gestor_cama', 'tripulacion') AND id = auth.uid())
    OR public.rol_actual() IN ('jefatura', 'admin', 'auditor')
  );
CREATE POLICY usuario_insert ON public.usuario FOR INSERT TO authenticated
  WITH CHECK (public.rol_actual() = 'admin');
CREATE POLICY usuario_update ON public.usuario FOR UPDATE TO authenticated
  USING (public.rol_actual() = 'admin') WITH CHECK (public.rol_actual() = 'admin');
CREATE POLICY usuario_delete ON public.usuario FOR DELETE TO authenticated
  USING (public.rol_actual() = 'admin');

-- Tablas derivadas: su lectura no supera la de la entidad madre.
CREATE POLICY paciente_select ON public.paciente FOR SELECT TO authenticated
  USING (public.puede_leer_paciente(id));
CREATE POLICY dispositivo_select ON public.dispositivo FOR SELECT TO authenticated
  USING (
    (public.rol_actual() IN ('operadora', 'gestor_cama', 'tripulacion') AND usuario_id = auth.uid())
    OR public.rol_actual() IN ('jefatura', 'admin', 'auditor')
  );
CREATE POLICY solicitud_requerimiento_select ON public.solicitud_requerimiento FOR SELECT TO authenticated
  USING (public.puede_leer_solicitud(solicitud_id));

CREATE POLICY solicitud_traslado_select ON public.solicitud_traslado FOR SELECT TO authenticated
  USING (
    public.rol_actual() IN ('operadora', 'gestor_cama', 'jefatura', 'admin', 'auditor')
    OR (
      public.rol_actual() = 'tripulacion'
      AND public.usuario_asignado_a_solicitud(id)
    )
  );
CREATE POLICY solicitud_traslado_insert ON public.solicitud_traslado FOR INSERT TO authenticated
  WITH CHECK (public.rol_actual() = 'operadora' AND operadora_id = auth.uid());
CREATE POLICY solicitud_traslado_update ON public.solicitud_traslado FOR UPDATE TO authenticated
  USING (public.rol_actual() = 'operadora')
  WITH CHECK (public.rol_actual() = 'operadora');

CREATE POLICY intento_cama_select ON public.intento_cama FOR SELECT TO authenticated
  USING (public.rol_actual() IN ('operadora', 'gestor_cama', 'jefatura', 'admin', 'auditor'));
CREATE POLICY intento_cama_insert ON public.intento_cama FOR INSERT TO authenticated
  WITH CHECK (public.rol_actual() = 'gestor_cama' AND gestor_id = auth.uid());

CREATE POLICY atencion_traslado_select ON public.atencion_traslado FOR SELECT TO authenticated
  USING (
    public.rol_actual() IN ('operadora', 'gestor_cama', 'jefatura', 'admin', 'auditor')
    OR (public.rol_actual() = 'tripulacion' AND public.usuario_asignado_a_atencion(id))
  );
CREATE POLICY atencion_traslado_insert ON public.atencion_traslado FOR INSERT TO authenticated
  WITH CHECK (public.rol_actual() = 'operadora' AND despachador_id = auth.uid());
CREATE POLICY atencion_traslado_update ON public.atencion_traslado FOR UPDATE TO authenticated
  USING (public.rol_actual() = 'tripulacion' AND public.usuario_asignado_a_atencion(id))
  WITH CHECK (public.rol_actual() = 'tripulacion' AND public.usuario_asignado_a_atencion(id));

CREATE POLICY tripulante_atencion_select ON public.tripulante_atencion FOR SELECT TO authenticated
  USING (
    public.rol_actual() IN ('operadora', 'gestor_cama', 'jefatura', 'admin', 'auditor')
    OR (public.rol_actual() = 'tripulacion' AND usuario_id = auth.uid())
  );
CREATE POLICY documento_atencion_select ON public.documento_atencion FOR SELECT TO authenticated
  USING (
    public.rol_actual() IN ('operadora', 'gestor_cama', 'jefatura', 'admin', 'auditor')
    OR (public.rol_actual() = 'tripulacion' AND public.usuario_asignado_a_atencion(atencion_id))
  );

CREATE POLICY evento_select ON public.evento FOR SELECT TO authenticated
  USING (
    public.rol_actual() IN ('operadora', 'gestor_cama', 'jefatura', 'admin', 'auditor')
    OR (public.rol_actual() = 'tripulacion' AND actor_id = auth.uid())
  );
CREATE POLICY evento_insert ON public.evento FOR INSERT TO authenticated
  WITH CHECK (
    public.rol_actual() IN ('operadora', 'gestor_cama', 'tripulacion')
    AND actor_id = auth.uid()
  );

CREATE POLICY hito_atencion_select ON public.hito_atencion FOR SELECT TO authenticated
  USING (public.rol_actual() IN ('operadora', 'jefatura', 'admin', 'auditor'));
CREATE POLICY hito_atencion_insert ON public.hito_atencion FOR INSERT TO authenticated
  WITH CHECK (
    public.rol_actual() = 'tripulacion'
    AND registrado_por = auth.uid()
    AND public.usuario_asignado_a_atencion(atencion_id)
  );

CREATE POLICY control_signos_select ON public.control_signos FOR SELECT TO authenticated
  USING (public.rol_actual() IN ('operadora', 'jefatura', 'admin', 'auditor'));
CREATE POLICY control_signos_insert ON public.control_signos FOR INSERT TO authenticated
  WITH CHECK (
    public.rol_actual() = 'tripulacion'
    AND registrado_por = auth.uid()
    AND public.usuario_asignado_a_atencion(atencion_id)
  );

CREATE POLICY incidente_select ON public.incidente FOR SELECT TO authenticated
  USING (public.rol_actual() IN ('operadora', 'jefatura', 'admin', 'auditor'));
CREATE POLICY incidente_insert ON public.incidente FOR INSERT TO authenticated
  WITH CHECK (
    public.rol_actual() = 'tripulacion'
    AND public.usuario_asignado_a_atencion(atencion_id)
  );

CREATE POLICY entrega_paciente_select ON public.entrega_paciente FOR SELECT TO authenticated
  USING (public.rol_actual() IN ('operadora', 'jefatura', 'admin', 'auditor'));
CREATE POLICY entrega_paciente_insert ON public.entrega_paciente FOR INSERT TO authenticated
  WITH CHECK (
    public.rol_actual() = 'tripulacion'
    AND public.usuario_asignado_a_atencion(atencion_id)
  );

CREATE POLICY auditoria_acceso_select ON public.auditoria_acceso FOR SELECT TO authenticated
  USING (public.rol_actual() IN ('jefatura', 'admin', 'auditor'));
CREATE POLICY exportacion_estadistica_select ON public.exportacion_estadistica FOR SELECT TO authenticated
  USING (public.rol_actual() IN ('jefatura', 'admin', 'auditor'));

COMMIT;
