-- Auditoría de deuda · Supabase advisors.
-- Envuelve funciones de sesión según supabase-postgres-best-practices, regla security-rls-performance.
-- Cada rol activo conserva el acceso al trigger append-only; sin rol activo, no puede intentarlo.

BEGIN;

ALTER POLICY "atencion_traslado_insert" ON public."atencion_traslado"
  WITH CHECK ((((SELECT public.rol_actual()) = 'operadora'::text) AND (despachador_id = (SELECT auth.uid()))));

ALTER POLICY "atencion_traslado_select" ON public."atencion_traslado"
  USING ((((SELECT public.rol_actual()) = ANY (ARRAY['operadora'::text, 'gestor_cama'::text, 'jefatura'::text,
    'admin'::text, 'auditor'::text])) OR (((SELECT public.rol_actual()) = 'tripulacion'::text) AND
    usuario_asignado_a_atencion(id))));

ALTER POLICY "atencion_traslado_update" ON public."atencion_traslado"
  USING ((((SELECT public.rol_actual()) = 'tripulacion'::text) AND usuario_asignado_a_atencion(id)))
  WITH CHECK ((((SELECT public.rol_actual()) = 'tripulacion'::text) AND usuario_asignado_a_atencion(id)));

ALTER POLICY "auditoria_acceso_select" ON public."auditoria_acceso"
  USING (((SELECT public.rol_actual()) = ANY (ARRAY['jefatura'::text, 'admin'::text, 'auditor'::text])));

ALTER POLICY "base_delete" ON public."base"
  USING (((SELECT public.rol_actual()) = 'admin'::text));

ALTER POLICY "base_insert" ON public."base"
  WITH CHECK (((SELECT public.rol_actual()) = 'admin'::text));

ALTER POLICY "base_select" ON public."base"
  USING (((SELECT public.rol_actual()) = ANY (ARRAY['operadora'::text, 'gestor_cama'::text,
    'tripulacion'::text, 'jefatura'::text, 'admin'::text, 'auditor'::text])));

ALTER POLICY "base_update" ON public."base"
  USING (((SELECT public.rol_actual()) = 'admin'::text))
  WITH CHECK (((SELECT public.rol_actual()) = 'admin'::text));

ALTER POLICY "clave_traslado_delete" ON public."clave_traslado"
  USING (((SELECT public.rol_actual()) = 'admin'::text));

ALTER POLICY "clave_traslado_insert" ON public."clave_traslado"
  WITH CHECK (((SELECT public.rol_actual()) = 'admin'::text));

ALTER POLICY "clave_traslado_select" ON public."clave_traslado"
  USING (((SELECT public.rol_actual()) = ANY (ARRAY['operadora'::text, 'gestor_cama'::text,
    'tripulacion'::text, 'jefatura'::text, 'admin'::text, 'auditor'::text])));

ALTER POLICY "clave_traslado_update" ON public."clave_traslado"
  USING (((SELECT public.rol_actual()) = 'admin'::text))
  WITH CHECK (((SELECT public.rol_actual()) = 'admin'::text));

ALTER POLICY "control_signos_insert" ON public."control_signos"
  WITH CHECK ((((SELECT public.rol_actual()) = 'tripulacion'::text) AND (registrado_por = (SELECT auth.uid()))
    AND usuario_asignado_a_atencion(atencion_id)));

ALTER POLICY "control_signos_select" ON public."control_signos"
  USING (((SELECT public.rol_actual()) = ANY (ARRAY['operadora'::text, 'jefatura'::text, 'admin'::text,
    'auditor'::text])));

ALTER POLICY "dispositivo_select" ON public."dispositivo"
  USING (((((SELECT public.rol_actual()) = ANY (ARRAY['operadora'::text, 'gestor_cama'::text,
    'tripulacion'::text])) AND (usuario_id = (SELECT auth.uid()))) OR ((SELECT public.rol_actual()) = ANY
    (ARRAY['jefatura'::text, 'admin'::text, 'auditor'::text]))));

ALTER POLICY "documento_atencion_select" ON public."documento_atencion"
  USING ((((SELECT public.rol_actual()) = ANY (ARRAY['operadora'::text, 'gestor_cama'::text, 'jefatura'::text,
    'admin'::text, 'auditor'::text])) OR (((SELECT public.rol_actual()) = 'tripulacion'::text) AND
    usuario_asignado_a_atencion(atencion_id))));

ALTER POLICY "documento_tipo_delete" ON public."documento_tipo"
  USING (((SELECT public.rol_actual()) = 'admin'::text));

ALTER POLICY "documento_tipo_insert" ON public."documento_tipo"
  WITH CHECK (((SELECT public.rol_actual()) = 'admin'::text));

ALTER POLICY "documento_tipo_select" ON public."documento_tipo"
  USING (((SELECT public.rol_actual()) = ANY (ARRAY['operadora'::text, 'gestor_cama'::text,
    'tripulacion'::text, 'jefatura'::text, 'admin'::text, 'auditor'::text])));

ALTER POLICY "documento_tipo_update" ON public."documento_tipo"
  USING (((SELECT public.rol_actual()) = 'admin'::text))
  WITH CHECK (((SELECT public.rol_actual()) = 'admin'::text));

ALTER POLICY "entrega_paciente_insert" ON public."entrega_paciente"
  WITH CHECK ((((SELECT public.rol_actual()) = 'tripulacion'::text) AND
    usuario_asignado_a_atencion(atencion_id)));

ALTER POLICY "entrega_paciente_select" ON public."entrega_paciente"
  USING (((SELECT public.rol_actual()) = ANY (ARRAY['operadora'::text, 'jefatura'::text, 'admin'::text,
    'auditor'::text])));

ALTER POLICY "evento_delete_auditado" ON public."evento"
  USING ((SELECT public.rol_actual()) IS NOT NULL);

ALTER POLICY "evento_insert" ON public."evento"
  WITH CHECK ((((SELECT public.rol_actual()) = ANY (ARRAY['operadora'::text, 'gestor_cama'::text,
    'tripulacion'::text])) AND (actor_id = (SELECT auth.uid()))));

ALTER POLICY "evento_select" ON public."evento"
  USING ((((SELECT public.rol_actual()) = ANY (ARRAY['operadora'::text, 'gestor_cama'::text, 'jefatura'::text,
    'admin'::text, 'auditor'::text])) OR (((SELECT public.rol_actual()) = 'tripulacion'::text) AND (actor_id =
    (SELECT auth.uid())))));

ALTER POLICY "evento_update_auditado" ON public."evento"
  USING ((SELECT public.rol_actual()) IS NOT NULL)
  WITH CHECK ((SELECT public.rol_actual()) IS NOT NULL);

ALTER POLICY "exportacion_estadistica_select" ON public."exportacion_estadistica"
  USING (((SELECT public.rol_actual()) = ANY (ARRAY['jefatura'::text, 'admin'::text, 'auditor'::text])));

ALTER POLICY "hito_atencion_insert" ON public."hito_atencion"
  WITH CHECK ((((SELECT public.rol_actual()) = 'tripulacion'::text) AND (registrado_por = (SELECT auth.uid()))
    AND usuario_asignado_a_atencion(atencion_id)));

ALTER POLICY "hito_atencion_select" ON public."hito_atencion"
  USING (((SELECT public.rol_actual()) = ANY (ARRAY['operadora'::text, 'jefatura'::text, 'admin'::text,
    'auditor'::text])));

ALTER POLICY "incidente_insert" ON public."incidente"
  WITH CHECK ((((SELECT public.rol_actual()) = 'tripulacion'::text) AND
    usuario_asignado_a_atencion(atencion_id)));

ALTER POLICY "incidente_select" ON public."incidente"
  USING (((SELECT public.rol_actual()) = ANY (ARRAY['operadora'::text, 'jefatura'::text, 'admin'::text,
    'auditor'::text])));

ALTER POLICY "intento_cama_insert" ON public."intento_cama"
  WITH CHECK ((((SELECT public.rol_actual()) = 'gestor_cama'::text) AND (gestor_id = (SELECT auth.uid()))));

ALTER POLICY "intento_cama_select" ON public."intento_cama"
  USING (((SELECT public.rol_actual()) = ANY (ARRAY['operadora'::text, 'gestor_cama'::text, 'jefatura'::text,
    'admin'::text, 'auditor'::text])));

ALTER POLICY "motivo_suspension_delete" ON public."motivo_suspension"
  USING (((SELECT public.rol_actual()) = 'admin'::text));

ALTER POLICY "motivo_suspension_insert" ON public."motivo_suspension"
  WITH CHECK (((SELECT public.rol_actual()) = 'admin'::text));

ALTER POLICY "motivo_suspension_select" ON public."motivo_suspension"
  USING (((SELECT public.rol_actual()) = ANY (ARRAY['operadora'::text, 'gestor_cama'::text,
    'tripulacion'::text, 'jefatura'::text, 'admin'::text, 'auditor'::text])));

ALTER POLICY "motivo_suspension_update" ON public."motivo_suspension"
  USING (((SELECT public.rol_actual()) = 'admin'::text))
  WITH CHECK (((SELECT public.rol_actual()) = 'admin'::text));

ALTER POLICY "movil_delete" ON public."movil"
  USING (((SELECT public.rol_actual()) = 'admin'::text));

ALTER POLICY "movil_insert" ON public."movil"
  WITH CHECK (((SELECT public.rol_actual()) = 'admin'::text));

ALTER POLICY "movil_select" ON public."movil"
  USING (((SELECT public.rol_actual()) = ANY (ARRAY['operadora'::text, 'gestor_cama'::text,
    'tripulacion'::text, 'jefatura'::text, 'admin'::text, 'auditor'::text])));

ALTER POLICY "movil_update" ON public."movil"
  USING (((SELECT public.rol_actual()) = 'admin'::text))
  WITH CHECK (((SELECT public.rol_actual()) = 'admin'::text));

ALTER POLICY "recinto_delete" ON public."recinto"
  USING (((SELECT public.rol_actual()) = 'admin'::text));

ALTER POLICY "recinto_insert" ON public."recinto"
  WITH CHECK (((SELECT public.rol_actual()) = 'admin'::text));

ALTER POLICY "recinto_select" ON public."recinto"
  USING (((SELECT public.rol_actual()) = ANY (ARRAY['operadora'::text, 'gestor_cama'::text,
    'tripulacion'::text, 'jefatura'::text, 'admin'::text, 'auditor'::text])));

ALTER POLICY "recinto_update" ON public."recinto"
  USING (((SELECT public.rol_actual()) = 'admin'::text))
  WITH CHECK (((SELECT public.rol_actual()) = 'admin'::text));

ALTER POLICY "requerimiento_delete" ON public."requerimiento"
  USING (((SELECT public.rol_actual()) = 'admin'::text));

ALTER POLICY "requerimiento_insert" ON public."requerimiento"
  WITH CHECK (((SELECT public.rol_actual()) = 'admin'::text));

ALTER POLICY "requerimiento_select" ON public."requerimiento"
  USING (((SELECT public.rol_actual()) = ANY (ARRAY['operadora'::text, 'gestor_cama'::text,
    'tripulacion'::text, 'jefatura'::text, 'admin'::text, 'auditor'::text])));

ALTER POLICY "requerimiento_update" ON public."requerimiento"
  USING (((SELECT public.rol_actual()) = 'admin'::text))
  WITH CHECK (((SELECT public.rol_actual()) = 'admin'::text));

ALTER POLICY "rol_delete" ON public."rol"
  USING (((SELECT public.rol_actual()) = 'admin'::text));

ALTER POLICY "rol_insert" ON public."rol"
  WITH CHECK (((SELECT public.rol_actual()) = 'admin'::text));

ALTER POLICY "rol_select" ON public."rol"
  USING (((((SELECT public.rol_actual()) = ANY (ARRAY['operadora'::text, 'gestor_cama'::text,
    'tripulacion'::text])) AND (codigo = (SELECT public.rol_actual()))) OR ((SELECT public.rol_actual()) = ANY
    (ARRAY['jefatura'::text, 'admin'::text, 'auditor'::text]))));

ALTER POLICY "rol_update" ON public."rol"
  USING (((SELECT public.rol_actual()) = 'admin'::text))
  WITH CHECK (((SELECT public.rol_actual()) = 'admin'::text));

ALTER POLICY "servicio_delete" ON public."servicio"
  USING (((SELECT public.rol_actual()) = 'admin'::text));

ALTER POLICY "servicio_insert" ON public."servicio"
  WITH CHECK (((SELECT public.rol_actual()) = 'admin'::text));

ALTER POLICY "servicio_select" ON public."servicio"
  USING (((SELECT public.rol_actual()) = ANY (ARRAY['operadora'::text, 'gestor_cama'::text,
    'tripulacion'::text, 'jefatura'::text, 'admin'::text, 'auditor'::text])));

ALTER POLICY "servicio_update" ON public."servicio"
  USING (((SELECT public.rol_actual()) = 'admin'::text))
  WITH CHECK (((SELECT public.rol_actual()) = 'admin'::text));

ALTER POLICY "solicitud_traslado_insert" ON public."solicitud_traslado"
  WITH CHECK ((((SELECT public.rol_actual()) = 'operadora'::text) AND (operadora_id = (SELECT auth.uid()))));

ALTER POLICY "solicitud_traslado_select" ON public."solicitud_traslado"
  USING ((((SELECT public.rol_actual()) = ANY (ARRAY['operadora'::text, 'gestor_cama'::text, 'jefatura'::text,
    'admin'::text, 'auditor'::text])) OR (((SELECT public.rol_actual()) = 'tripulacion'::text) AND
    usuario_asignado_a_solicitud(id))));

ALTER POLICY "solicitud_traslado_update" ON public."solicitud_traslado"
  USING (((SELECT public.rol_actual()) = 'operadora'::text))
  WITH CHECK (((SELECT public.rol_actual()) = 'operadora'::text));

ALTER POLICY "tipo_hito_delete" ON public."tipo_hito"
  USING (((SELECT public.rol_actual()) = 'admin'::text));

ALTER POLICY "tipo_hito_insert" ON public."tipo_hito"
  WITH CHECK (((SELECT public.rol_actual()) = 'admin'::text));

ALTER POLICY "tipo_hito_select" ON public."tipo_hito"
  USING (((SELECT public.rol_actual()) = ANY (ARRAY['operadora'::text, 'gestor_cama'::text,
    'tripulacion'::text, 'jefatura'::text, 'admin'::text, 'auditor'::text])));

ALTER POLICY "tipo_hito_update" ON public."tipo_hito"
  USING (((SELECT public.rol_actual()) = 'admin'::text))
  WITH CHECK (((SELECT public.rol_actual()) = 'admin'::text));

ALTER POLICY "tipo_incidente_delete" ON public."tipo_incidente"
  USING (((SELECT public.rol_actual()) = 'admin'::text));

ALTER POLICY "tipo_incidente_insert" ON public."tipo_incidente"
  WITH CHECK (((SELECT public.rol_actual()) = 'admin'::text));

ALTER POLICY "tipo_incidente_select" ON public."tipo_incidente"
  USING (((SELECT public.rol_actual()) = ANY (ARRAY['operadora'::text, 'gestor_cama'::text,
    'tripulacion'::text, 'jefatura'::text, 'admin'::text, 'auditor'::text])));

ALTER POLICY "tipo_incidente_update" ON public."tipo_incidente"
  USING (((SELECT public.rol_actual()) = 'admin'::text))
  WITH CHECK (((SELECT public.rol_actual()) = 'admin'::text));

ALTER POLICY "tipo_movil_delete" ON public."tipo_movil"
  USING (((SELECT public.rol_actual()) = 'admin'::text));

ALTER POLICY "tipo_movil_insert" ON public."tipo_movil"
  WITH CHECK (((SELECT public.rol_actual()) = 'admin'::text));

ALTER POLICY "tipo_movil_select" ON public."tipo_movil"
  USING (((SELECT public.rol_actual()) = ANY (ARRAY['operadora'::text, 'gestor_cama'::text,
    'tripulacion'::text, 'jefatura'::text, 'admin'::text, 'auditor'::text])));

ALTER POLICY "tipo_movil_update" ON public."tipo_movil"
  USING (((SELECT public.rol_actual()) = 'admin'::text))
  WITH CHECK (((SELECT public.rol_actual()) = 'admin'::text));

ALTER POLICY "tripulante_atencion_select" ON public."tripulante_atencion"
  USING ((((SELECT public.rol_actual()) = ANY (ARRAY['operadora'::text, 'gestor_cama'::text, 'jefatura'::text,
    'admin'::text, 'auditor'::text])) OR (((SELECT public.rol_actual()) = 'tripulacion'::text) AND (usuario_id
    = (SELECT auth.uid())))));

ALTER POLICY "usuario_insert" ON public."usuario"
  WITH CHECK (((SELECT public.rol_actual()) = 'admin'::text));

ALTER POLICY "usuario_select" ON public."usuario"
  USING (((((SELECT public.rol_actual()) = ANY (ARRAY['operadora'::text, 'gestor_cama'::text,
    'tripulacion'::text])) AND (id = (SELECT auth.uid()))) OR ((SELECT public.rol_actual()) = ANY
    (ARRAY['jefatura'::text, 'admin'::text, 'auditor'::text]))));

ALTER POLICY "usuario_update" ON public."usuario"
  USING (((SELECT public.rol_actual()) = 'admin'::text))
  WITH CHECK (((SELECT public.rol_actual()) = 'admin'::text));

ALTER POLICY "via_ingreso_delete" ON public."via_ingreso"
  USING (((SELECT public.rol_actual()) = 'admin'::text));

ALTER POLICY "via_ingreso_insert" ON public."via_ingreso"
  WITH CHECK (((SELECT public.rol_actual()) = 'admin'::text));

ALTER POLICY "via_ingreso_select" ON public."via_ingreso"
  USING (((SELECT public.rol_actual()) = ANY (ARRAY['operadora'::text, 'gestor_cama'::text,
    'tripulacion'::text, 'jefatura'::text, 'admin'::text, 'auditor'::text])));

ALTER POLICY "via_ingreso_update" ON public."via_ingreso"
  USING (((SELECT public.rol_actual()) = 'admin'::text))
  WITH CHECK (((SELECT public.rol_actual()) = 'admin'::text));

ALTER FUNCTION public.rechazar_truncate_evento() SET search_path = '';

COMMIT;
