ALTER TABLE "atencion_traslado" DROP CONSTRAINT "atencion_traslado_solicitud_id_solicitud_traslado_id_fk";
--> statement-breakpoint
ALTER TABLE "atencion_traslado" DROP CONSTRAINT "atencion_traslado_movil_id_movil_id_fk";
--> statement-breakpoint
ALTER TABLE "atencion_traslado" DROP CONSTRAINT "atencion_traslado_despachador_id_usuario_id_fk";
--> statement-breakpoint
ALTER TABLE "auditoria_acceso" DROP CONSTRAINT "auditoria_acceso_usuario_id_usuario_id_fk";
--> statement-breakpoint
ALTER TABLE "control_signos" DROP CONSTRAINT "control_signos_atencion_id_atencion_traslado_id_fk";
--> statement-breakpoint
ALTER TABLE "control_signos" DROP CONSTRAINT "control_signos_registrado_por_usuario_id_fk";
--> statement-breakpoint
ALTER TABLE "dispositivo" DROP CONSTRAINT "dispositivo_usuario_id_usuario_id_fk";
--> statement-breakpoint
ALTER TABLE "documento_atencion" DROP CONSTRAINT "documento_atencion_atencion_id_atencion_traslado_id_fk";
--> statement-breakpoint
ALTER TABLE "documento_atencion" DROP CONSTRAINT "documento_atencion_documento_tipo_id_documento_tipo_id_fk";
--> statement-breakpoint
ALTER TABLE "entrega_paciente" DROP CONSTRAINT "entrega_paciente_atencion_id_atencion_traslado_id_fk";
--> statement-breakpoint
ALTER TABLE "entrega_paciente" DROP CONSTRAINT "entrega_paciente_recinto_id_recinto_id_fk";
--> statement-breakpoint
ALTER TABLE "evento" DROP CONSTRAINT "evento_actor_id_usuario_id_fk";
--> statement-breakpoint
ALTER TABLE "evento" DROP CONSTRAINT "evento_dispositivo_id_dispositivo_id_fk";
--> statement-breakpoint
ALTER TABLE "exportacion_estadistica" DROP CONSTRAINT "exportacion_estadistica_generado_por_usuario_id_fk";
--> statement-breakpoint
ALTER TABLE "hito_atencion" DROP CONSTRAINT "hito_atencion_atencion_id_atencion_traslado_id_fk";
--> statement-breakpoint
ALTER TABLE "hito_atencion" DROP CONSTRAINT "hito_atencion_tipo_hito_id_tipo_hito_id_fk";
--> statement-breakpoint
ALTER TABLE "hito_atencion" DROP CONSTRAINT "hito_atencion_registrado_por_usuario_id_fk";
--> statement-breakpoint
ALTER TABLE "hito_atencion" DROP CONSTRAINT "hito_atencion_evento_id_evento_id_fk";
--> statement-breakpoint
ALTER TABLE "incidente" DROP CONSTRAINT "incidente_atencion_id_atencion_traslado_id_fk";
--> statement-breakpoint
ALTER TABLE "incidente" DROP CONSTRAINT "incidente_tipo_incidente_id_tipo_incidente_id_fk";
--> statement-breakpoint
ALTER TABLE "intento_cama" DROP CONSTRAINT "intento_cama_solicitud_id_solicitud_traslado_id_fk";
--> statement-breakpoint
ALTER TABLE "intento_cama" DROP CONSTRAINT "intento_cama_recinto_id_recinto_id_fk";
--> statement-breakpoint
ALTER TABLE "intento_cama" DROP CONSTRAINT "intento_cama_gestor_id_usuario_id_fk";
--> statement-breakpoint
ALTER TABLE "movil" DROP CONSTRAINT "movil_tipo_movil_id_tipo_movil_id_fk";
--> statement-breakpoint
ALTER TABLE "movil" DROP CONSTRAINT "movil_base_id_base_id_fk";
--> statement-breakpoint
ALTER TABLE "preparacion_atencion" DROP CONSTRAINT "preparacion_atencion_atencion_id_atencion_traslado_id_fk";
--> statement-breakpoint
ALTER TABLE "preparacion_atencion" DROP CONSTRAINT "preparacion_atencion_preparacion_tipo_id_preparacion_tipo_id_fk";
--> statement-breakpoint
ALTER TABLE "servicio" DROP CONSTRAINT "servicio_recinto_id_recinto_id_fk";
--> statement-breakpoint
ALTER TABLE "solicitud_requerimiento" DROP CONSTRAINT "solicitud_requerimiento_solicitud_id_solicitud_traslado_id_fk";
--> statement-breakpoint
ALTER TABLE "solicitud_requerimiento" DROP CONSTRAINT "solicitud_requerimiento_requerimiento_id_requerimiento_id_fk";
--> statement-breakpoint
ALTER TABLE "solicitud_traslado" DROP CONSTRAINT "solicitud_traslado_via_ingreso_id_via_ingreso_id_fk";
--> statement-breakpoint
ALTER TABLE "solicitud_traslado" DROP CONSTRAINT "solicitud_traslado_operadora_id_usuario_id_fk";
--> statement-breakpoint
ALTER TABLE "solicitud_traslado" DROP CONSTRAINT "solicitud_traslado_clave_id_clave_traslado_id_fk";
--> statement-breakpoint
ALTER TABLE "solicitud_traslado" DROP CONSTRAINT "solicitud_traslado_servicio_origen_id_servicio_id_fk";
--> statement-breakpoint
ALTER TABLE "solicitud_traslado" DROP CONSTRAINT "solicitud_traslado_paciente_id_paciente_id_fk";
--> statement-breakpoint
ALTER TABLE "solicitud_traslado" DROP CONSTRAINT "solicitud_traslado_destino_solicitado_id_recinto_id_fk";
--> statement-breakpoint
ALTER TABLE "solicitud_traslado" DROP CONSTRAINT "solicitud_traslado_destino_final_id_recinto_id_fk";
--> statement-breakpoint
ALTER TABLE "solicitud_traslado" DROP CONSTRAINT "solicitud_traslado_tipo_movil_req_id_tipo_movil_id_fk";
--> statement-breakpoint
ALTER TABLE "solicitud_traslado" DROP CONSTRAINT "solicitud_traslado_clave_final_id_clave_traslado_id_fk";
--> statement-breakpoint
ALTER TABLE "solicitud_traslado" DROP CONSTRAINT "solicitud_traslado_motivo_suspension_id_motivo_suspension_id_fk";
--> statement-breakpoint
ALTER TABLE "solicitud_traslado" DROP CONSTRAINT "solicitud_traslado_solicitud_origen_id_solicitud_traslado_id_fk";
--> statement-breakpoint
ALTER TABLE "tripulante_atencion" DROP CONSTRAINT "tripulante_atencion_atencion_id_atencion_traslado_id_fk";
--> statement-breakpoint
ALTER TABLE "tripulante_atencion" DROP CONSTRAINT "tripulante_atencion_usuario_id_usuario_id_fk";
--> statement-breakpoint
ALTER TABLE "usuario" DROP CONSTRAINT "usuario_rol_id_rol_id_fk";
--> statement-breakpoint
ALTER TABLE "usuario" DROP CONSTRAINT "usuario_base_id_base_id_fk";
--> statement-breakpoint
ALTER TABLE "entrega_paciente" ADD COLUMN "observacion" text;--> statement-breakpoint
ALTER TABLE "atencion_traslado" ADD CONSTRAINT "atencion_traslado_solicitud_id_solicitud_traslado_id_fk" FOREIGN KEY ("solicitud_id") REFERENCES "public"."solicitud_traslado"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "atencion_traslado" ADD CONSTRAINT "atencion_traslado_movil_id_movil_id_fk" FOREIGN KEY ("movil_id") REFERENCES "public"."movil"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "atencion_traslado" ADD CONSTRAINT "atencion_traslado_despachador_id_usuario_id_fk" FOREIGN KEY ("despachador_id") REFERENCES "public"."usuario"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "auditoria_acceso" ADD CONSTRAINT "auditoria_acceso_usuario_id_usuario_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuario"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "control_signos" ADD CONSTRAINT "control_signos_atencion_id_atencion_traslado_id_fk" FOREIGN KEY ("atencion_id") REFERENCES "public"."atencion_traslado"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "control_signos" ADD CONSTRAINT "control_signos_registrado_por_usuario_id_fk" FOREIGN KEY ("registrado_por") REFERENCES "public"."usuario"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dispositivo" ADD CONSTRAINT "dispositivo_usuario_id_usuario_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuario"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "documento_atencion" ADD CONSTRAINT "documento_atencion_atencion_id_atencion_traslado_id_fk" FOREIGN KEY ("atencion_id") REFERENCES "public"."atencion_traslado"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "documento_atencion" ADD CONSTRAINT "documento_atencion_documento_tipo_id_documento_tipo_id_fk" FOREIGN KEY ("documento_tipo_id") REFERENCES "public"."documento_tipo"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "entrega_paciente" ADD CONSTRAINT "entrega_paciente_atencion_id_atencion_traslado_id_fk" FOREIGN KEY ("atencion_id") REFERENCES "public"."atencion_traslado"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "entrega_paciente" ADD CONSTRAINT "entrega_paciente_recinto_id_recinto_id_fk" FOREIGN KEY ("recinto_id") REFERENCES "public"."recinto"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evento" ADD CONSTRAINT "evento_actor_id_usuario_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."usuario"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evento" ADD CONSTRAINT "evento_dispositivo_id_dispositivo_id_fk" FOREIGN KEY ("dispositivo_id") REFERENCES "public"."dispositivo"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "exportacion_estadistica" ADD CONSTRAINT "exportacion_estadistica_generado_por_usuario_id_fk" FOREIGN KEY ("generado_por") REFERENCES "public"."usuario"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hito_atencion" ADD CONSTRAINT "hito_atencion_atencion_id_atencion_traslado_id_fk" FOREIGN KEY ("atencion_id") REFERENCES "public"."atencion_traslado"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hito_atencion" ADD CONSTRAINT "hito_atencion_tipo_hito_id_tipo_hito_id_fk" FOREIGN KEY ("tipo_hito_id") REFERENCES "public"."tipo_hito"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hito_atencion" ADD CONSTRAINT "hito_atencion_registrado_por_usuario_id_fk" FOREIGN KEY ("registrado_por") REFERENCES "public"."usuario"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hito_atencion" ADD CONSTRAINT "hito_atencion_evento_id_evento_id_fk" FOREIGN KEY ("evento_id") REFERENCES "public"."evento"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "incidente" ADD CONSTRAINT "incidente_atencion_id_atencion_traslado_id_fk" FOREIGN KEY ("atencion_id") REFERENCES "public"."atencion_traslado"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "incidente" ADD CONSTRAINT "incidente_tipo_incidente_id_tipo_incidente_id_fk" FOREIGN KEY ("tipo_incidente_id") REFERENCES "public"."tipo_incidente"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "intento_cama" ADD CONSTRAINT "intento_cama_solicitud_id_solicitud_traslado_id_fk" FOREIGN KEY ("solicitud_id") REFERENCES "public"."solicitud_traslado"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "intento_cama" ADD CONSTRAINT "intento_cama_recinto_id_recinto_id_fk" FOREIGN KEY ("recinto_id") REFERENCES "public"."recinto"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "intento_cama" ADD CONSTRAINT "intento_cama_gestor_id_usuario_id_fk" FOREIGN KEY ("gestor_id") REFERENCES "public"."usuario"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "movil" ADD CONSTRAINT "movil_tipo_movil_id_tipo_movil_id_fk" FOREIGN KEY ("tipo_movil_id") REFERENCES "public"."tipo_movil"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "movil" ADD CONSTRAINT "movil_base_id_base_id_fk" FOREIGN KEY ("base_id") REFERENCES "public"."base"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "preparacion_atencion" ADD CONSTRAINT "preparacion_atencion_atencion_id_atencion_traslado_id_fk" FOREIGN KEY ("atencion_id") REFERENCES "public"."atencion_traslado"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "preparacion_atencion" ADD CONSTRAINT "preparacion_atencion_preparacion_tipo_id_preparacion_tipo_id_fk" FOREIGN KEY ("preparacion_tipo_id") REFERENCES "public"."preparacion_tipo"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "servicio" ADD CONSTRAINT "servicio_recinto_id_recinto_id_fk" FOREIGN KEY ("recinto_id") REFERENCES "public"."recinto"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "solicitud_requerimiento" ADD CONSTRAINT "solicitud_requerimiento_solicitud_id_solicitud_traslado_id_fk" FOREIGN KEY ("solicitud_id") REFERENCES "public"."solicitud_traslado"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "solicitud_requerimiento" ADD CONSTRAINT "solicitud_requerimiento_requerimiento_id_requerimiento_id_fk" FOREIGN KEY ("requerimiento_id") REFERENCES "public"."requerimiento"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "solicitud_traslado" ADD CONSTRAINT "solicitud_traslado_via_ingreso_id_via_ingreso_id_fk" FOREIGN KEY ("via_ingreso_id") REFERENCES "public"."via_ingreso"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "solicitud_traslado" ADD CONSTRAINT "solicitud_traslado_operadora_id_usuario_id_fk" FOREIGN KEY ("operadora_id") REFERENCES "public"."usuario"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "solicitud_traslado" ADD CONSTRAINT "solicitud_traslado_clave_id_clave_traslado_id_fk" FOREIGN KEY ("clave_id") REFERENCES "public"."clave_traslado"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "solicitud_traslado" ADD CONSTRAINT "solicitud_traslado_servicio_origen_id_servicio_id_fk" FOREIGN KEY ("servicio_origen_id") REFERENCES "public"."servicio"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "solicitud_traslado" ADD CONSTRAINT "solicitud_traslado_paciente_id_paciente_id_fk" FOREIGN KEY ("paciente_id") REFERENCES "public"."paciente"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "solicitud_traslado" ADD CONSTRAINT "solicitud_traslado_destino_solicitado_id_recinto_id_fk" FOREIGN KEY ("destino_solicitado_id") REFERENCES "public"."recinto"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "solicitud_traslado" ADD CONSTRAINT "solicitud_traslado_destino_final_id_recinto_id_fk" FOREIGN KEY ("destino_final_id") REFERENCES "public"."recinto"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "solicitud_traslado" ADD CONSTRAINT "solicitud_traslado_tipo_movil_req_id_tipo_movil_id_fk" FOREIGN KEY ("tipo_movil_req_id") REFERENCES "public"."tipo_movil"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "solicitud_traslado" ADD CONSTRAINT "solicitud_traslado_clave_final_id_clave_traslado_id_fk" FOREIGN KEY ("clave_final_id") REFERENCES "public"."clave_traslado"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "solicitud_traslado" ADD CONSTRAINT "solicitud_traslado_motivo_suspension_id_motivo_suspension_id_fk" FOREIGN KEY ("motivo_suspension_id") REFERENCES "public"."motivo_suspension"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "solicitud_traslado" ADD CONSTRAINT "solicitud_traslado_solicitud_origen_id_solicitud_traslado_id_fk" FOREIGN KEY ("solicitud_origen_id") REFERENCES "public"."solicitud_traslado"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tripulante_atencion" ADD CONSTRAINT "tripulante_atencion_atencion_id_atencion_traslado_id_fk" FOREIGN KEY ("atencion_id") REFERENCES "public"."atencion_traslado"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tripulante_atencion" ADD CONSTRAINT "tripulante_atencion_usuario_id_usuario_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuario"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "usuario" ADD CONSTRAINT "usuario_rol_id_rol_id_fk" FOREIGN KEY ("rol_id") REFERENCES "public"."rol"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "usuario" ADD CONSTRAINT "usuario_base_id_base_id_fk" FOREIGN KEY ("base_id") REFERENCES "public"."base"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "control_signos" ADD CONSTRAINT "control_signos_pa_sistolica" CHECK (pa_sistolica BETWEEN 30 AND 270);--> statement-breakpoint
ALTER TABLE "control_signos" ADD CONSTRAINT "control_signos_pa_diastolica" CHECK (pa_diastolica BETWEEN 10 AND 245);--> statement-breakpoint
ALTER TABLE "control_signos" ADD CONSTRAINT "control_signos_fr" CHECK (fr BETWEEN 0 AND 150);--> statement-breakpoint
ALTER TABLE "control_signos" ADD CONSTRAINT "control_signos_hgt" CHECK (hgt BETWEEN 20 AND 600);--> statement-breakpoint
ALTER TABLE "control_signos" ADD CONSTRAINT "control_signos_temperatura" CHECK (temperatura BETWEEN 25.0 AND 45.0);--> statement-breakpoint
ALTER TABLE "entrega_paciente" ADD CONSTRAINT "entrega_paciente_observacion_largo" CHECK (observacion IS NULL OR char_length(observacion) <= 200);--> statement-breakpoint
ALTER TABLE "entrega_paciente" ADD CONSTRAINT "entrega_paciente_no_conforme_observacion" CHECK (conforme OR (observacion IS NOT NULL AND btrim(observacion) <> ''));--> statement-breakpoint
ALTER TABLE "evento" ADD CONSTRAINT "evento_origen_valores" CHECK (origen IN ('web', 'pwa', 'sistema'));--> statement-breakpoint
ALTER TABLE "incidente" ADD CONSTRAINT "incidente_descripcion_largo" CHECK (descripcion IS NULL OR char_length(descripcion) <= 200);