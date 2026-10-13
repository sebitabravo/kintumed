CREATE TABLE "atencion_traslado" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"solicitud_id" uuid NOT NULL,
	"numero_fat" text NOT NULL,
	"movil_id" uuid,
	"despachador_id" uuid,
	"estado" text NOT NULL,
	CONSTRAINT "atencion_traslado_solicitud_id_unique" UNIQUE("solicitud_id"),
	CONSTRAINT "atencion_traslado_numero_fat_unique" UNIQUE("numero_fat"),
	CONSTRAINT "atencion_traslado_estado" CHECK (estado IN ('despachada', 'en_curso', 'entregada', 'cerrada'))
);
--> statement-breakpoint
CREATE TABLE "auditoria_acceso" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"usuario_id" uuid NOT NULL,
	"accion" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "base" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"nombre" text NOT NULL,
	CONSTRAINT "base_nombre_unique" UNIQUE("nombre")
);
--> statement-breakpoint
CREATE TABLE "clave_traslado" (
	"numero" integer PRIMARY KEY NOT NULL
);
--> statement-breakpoint
CREATE TABLE "control_signos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"atencion_id" uuid NOT NULL,
	"glasgow" integer NOT NULL,
	"sat_o2" integer NOT NULL,
	"fc" integer NOT NULL,
	"registrado_en" timestamp with time zone NOT NULL,
	CONSTRAINT "control_signos_glasgow" CHECK (glasgow BETWEEN 3 AND 15),
	CONSTRAINT "control_signos_sat_o2" CHECK (sat_o2 BETWEEN 50 AND 100),
	CONSTRAINT "control_signos_fc" CHECK (fc BETWEEN 20 AND 250)
);
--> statement-breakpoint
CREATE TABLE "dispositivo" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"nombre" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "documento_atencion" (
	"atencion_id" uuid NOT NULL,
	"documento_tipo_id" uuid NOT NULL,
	CONSTRAINT "documento_atencion_atencion_id_documento_tipo_id_pk" PRIMARY KEY("atencion_id","documento_tipo_id")
);
--> statement-breakpoint
CREATE TABLE "documento_tipo" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"nombre" text NOT NULL,
	CONSTRAINT "documento_tipo_nombre_unique" UNIQUE("nombre")
);
--> statement-breakpoint
CREATE TABLE "entrega_paciente" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"atencion_id" uuid NOT NULL,
	"receptor_nombre" text NOT NULL,
	"receptor_cargo" text NOT NULL,
	"entregado_en" timestamp with time zone NOT NULL,
	CONSTRAINT "entrega_paciente_atencion_id_unique" UNIQUE("atencion_id")
);
--> statement-breakpoint
CREATE TABLE "evento" (
	"id" uuid PRIMARY KEY NOT NULL,
	"agregado" text NOT NULL,
	"agregado_id" uuid NOT NULL,
	"ocurrido_en" timestamp with time zone NOT NULL,
	"recibido_en" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "exportacion_estadistica" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"periodo" text NOT NULL,
	"hash_sha256" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "hito_atencion" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"atencion_id" uuid NOT NULL,
	"tipo_hito_id" text NOT NULL,
	"evento_id" uuid,
	"registrado_en" timestamp with time zone NOT NULL,
	CONSTRAINT "hito_atencion_atencion_tipo_uk" UNIQUE("atencion_id","tipo_hito_id")
);
--> statement-breakpoint
CREATE TABLE "incidente" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"atencion_id" uuid NOT NULL,
	"tipo_incidente_id" uuid NOT NULL,
	"impide_continuar" boolean NOT NULL,
	"detalle" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "intento_cama" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"solicitud_id" uuid NOT NULL,
	"recinto_id" uuid NOT NULL,
	"gestor_id" uuid NOT NULL,
	"resultado" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "motivo_suspension" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"nombre" text NOT NULL,
	CONSTRAINT "motivo_suspension_nombre_unique" UNIQUE("nombre")
);
--> statement-breakpoint
CREATE TABLE "movil" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"numero" text NOT NULL,
	"tipo" text NOT NULL,
	"base_id" uuid NOT NULL,
	CONSTRAINT "movil_numero_unique" UNIQUE("numero")
);
--> statement-breakpoint
CREATE TABLE "paciente" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"codigo_sintetico" text NOT NULL,
	"es_sintetico" boolean DEFAULT true NOT NULL,
	"prevision" text,
	"edad" integer,
	CONSTRAINT "paciente_codigo_sintetico_unique" UNIQUE("codigo_sintetico"),
	CONSTRAINT "paciente_codigo_formato" CHECK (codigo_sintetico ~ '^PAC-[0-9]+$'),
	CONSTRAINT "paciente_sintetico" CHECK (es_sintetico IS TRUE)
);
--> statement-breakpoint
CREATE TABLE "recinto" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"nombre" text NOT NULL,
	"tipo" text NOT NULL,
	CONSTRAINT "recinto_nombre_unique" UNIQUE("nombre")
);
--> statement-breakpoint
CREATE TABLE "requerimiento" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"nombre" text NOT NULL,
	CONSTRAINT "requerimiento_nombre_unique" UNIQUE("nombre")
);
--> statement-breakpoint
CREATE TABLE "rol" (
	"code" text PRIMARY KEY NOT NULL
);
--> statement-breakpoint
CREATE TABLE "servicio" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"recinto_id" uuid NOT NULL,
	"nombre" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "solicitud_requerimiento" (
	"solicitud_id" uuid NOT NULL,
	"requerimiento_id" uuid NOT NULL,
	CONSTRAINT "solicitud_requerimiento_solicitud_id_requerimiento_id_pk" PRIMARY KEY("solicitud_id","requerimiento_id")
);
--> statement-breakpoint
CREATE TABLE "solicitud_traslado" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"folio" text NOT NULL,
	"recibida_en" timestamp with time zone NOT NULL,
	"via_ingreso_id" uuid NOT NULL,
	"operadora_id" uuid NOT NULL,
	"clave_traslado_id" integer NOT NULL,
	"servicio_origen_id" uuid NOT NULL,
	"paciente_id" uuid NOT NULL,
	"destino_solicitado_id" uuid NOT NULL,
	"destino_final_id" uuid,
	"tipo_movil_req" text,
	"estado" text NOT NULL,
	"clave_final_id" integer,
	"motivo_suspension_id" uuid,
	"solicitud_origen_id" uuid,
	CONSTRAINT "solicitud_traslado_folio_unique" UNIQUE("folio"),
	CONSTRAINT "solicitud_traslado_estado" CHECK (estado IN ('registrada', 'en_gestion_cama', 'programada', 'despachada', 'en_curso', 'entregada', 'cerrada', 'rechazada', 'suspendida'))
);
--> statement-breakpoint
CREATE TABLE "tipo_hito" (
	"code" text PRIMARY KEY NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tipo_incidente" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"nombre" text NOT NULL,
	CONSTRAINT "tipo_incidente_nombre_unique" UNIQUE("nombre")
);
--> statement-breakpoint
CREATE TABLE "tipo_movil" (
	"code" text PRIMARY KEY NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tripulante_atencion" (
	"atencion_id" uuid NOT NULL,
	"usuario_id" uuid NOT NULL,
	"funcion" text NOT NULL,
	CONSTRAINT "tripulante_atencion_atencion_id_usuario_id_pk" PRIMARY KEY("atencion_id","usuario_id"),
	CONSTRAINT "tripulante_atencion_funcion" CHECK (funcion IN ('tango', 'charly', 'otro'))
);
--> statement-breakpoint
CREATE TABLE "usuario" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"rol_id" text NOT NULL,
	"base_id" uuid
);
--> statement-breakpoint
CREATE TABLE "via_ingreso" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"nombre" text NOT NULL,
	CONSTRAINT "via_ingreso_nombre_unique" UNIQUE("nombre")
);
--> statement-breakpoint
ALTER TABLE "atencion_traslado" ADD CONSTRAINT "atencion_traslado_solicitud_id_solicitud_traslado_id_fk" FOREIGN KEY ("solicitud_id") REFERENCES "public"."solicitud_traslado"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "atencion_traslado" ADD CONSTRAINT "atencion_traslado_movil_id_movil_id_fk" FOREIGN KEY ("movil_id") REFERENCES "public"."movil"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "atencion_traslado" ADD CONSTRAINT "atencion_traslado_despachador_id_usuario_id_fk" FOREIGN KEY ("despachador_id") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "auditoria_acceso" ADD CONSTRAINT "auditoria_acceso_usuario_id_usuario_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "control_signos" ADD CONSTRAINT "control_signos_atencion_id_atencion_traslado_id_fk" FOREIGN KEY ("atencion_id") REFERENCES "public"."atencion_traslado"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "documento_atencion" ADD CONSTRAINT "documento_atencion_atencion_id_atencion_traslado_id_fk" FOREIGN KEY ("atencion_id") REFERENCES "public"."atencion_traslado"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "documento_atencion" ADD CONSTRAINT "documento_atencion_documento_tipo_id_documento_tipo_id_fk" FOREIGN KEY ("documento_tipo_id") REFERENCES "public"."documento_tipo"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "entrega_paciente" ADD CONSTRAINT "entrega_paciente_atencion_id_atencion_traslado_id_fk" FOREIGN KEY ("atencion_id") REFERENCES "public"."atencion_traslado"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hito_atencion" ADD CONSTRAINT "hito_atencion_atencion_id_atencion_traslado_id_fk" FOREIGN KEY ("atencion_id") REFERENCES "public"."atencion_traslado"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hito_atencion" ADD CONSTRAINT "hito_atencion_tipo_hito_id_tipo_hito_code_fk" FOREIGN KEY ("tipo_hito_id") REFERENCES "public"."tipo_hito"("code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hito_atencion" ADD CONSTRAINT "hito_atencion_evento_id_evento_id_fk" FOREIGN KEY ("evento_id") REFERENCES "public"."evento"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "incidente" ADD CONSTRAINT "incidente_atencion_id_atencion_traslado_id_fk" FOREIGN KEY ("atencion_id") REFERENCES "public"."atencion_traslado"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "incidente" ADD CONSTRAINT "incidente_tipo_incidente_id_tipo_incidente_id_fk" FOREIGN KEY ("tipo_incidente_id") REFERENCES "public"."tipo_incidente"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "intento_cama" ADD CONSTRAINT "intento_cama_solicitud_id_solicitud_traslado_id_fk" FOREIGN KEY ("solicitud_id") REFERENCES "public"."solicitud_traslado"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "intento_cama" ADD CONSTRAINT "intento_cama_recinto_id_recinto_id_fk" FOREIGN KEY ("recinto_id") REFERENCES "public"."recinto"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "intento_cama" ADD CONSTRAINT "intento_cama_gestor_id_usuario_id_fk" FOREIGN KEY ("gestor_id") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "movil" ADD CONSTRAINT "movil_tipo_tipo_movil_code_fk" FOREIGN KEY ("tipo") REFERENCES "public"."tipo_movil"("code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "movil" ADD CONSTRAINT "movil_base_id_base_id_fk" FOREIGN KEY ("base_id") REFERENCES "public"."base"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "servicio" ADD CONSTRAINT "servicio_recinto_id_recinto_id_fk" FOREIGN KEY ("recinto_id") REFERENCES "public"."recinto"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "solicitud_requerimiento" ADD CONSTRAINT "solicitud_requerimiento_solicitud_id_solicitud_traslado_id_fk" FOREIGN KEY ("solicitud_id") REFERENCES "public"."solicitud_traslado"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "solicitud_requerimiento" ADD CONSTRAINT "solicitud_requerimiento_requerimiento_id_requerimiento_id_fk" FOREIGN KEY ("requerimiento_id") REFERENCES "public"."requerimiento"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "solicitud_traslado" ADD CONSTRAINT "solicitud_traslado_via_ingreso_id_via_ingreso_id_fk" FOREIGN KEY ("via_ingreso_id") REFERENCES "public"."via_ingreso"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "solicitud_traslado" ADD CONSTRAINT "solicitud_traslado_operadora_id_usuario_id_fk" FOREIGN KEY ("operadora_id") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "solicitud_traslado" ADD CONSTRAINT "solicitud_traslado_clave_traslado_id_clave_traslado_numero_fk" FOREIGN KEY ("clave_traslado_id") REFERENCES "public"."clave_traslado"("numero") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "solicitud_traslado" ADD CONSTRAINT "solicitud_traslado_servicio_origen_id_servicio_id_fk" FOREIGN KEY ("servicio_origen_id") REFERENCES "public"."servicio"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "solicitud_traslado" ADD CONSTRAINT "solicitud_traslado_paciente_id_paciente_id_fk" FOREIGN KEY ("paciente_id") REFERENCES "public"."paciente"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "solicitud_traslado" ADD CONSTRAINT "solicitud_traslado_destino_solicitado_id_recinto_id_fk" FOREIGN KEY ("destino_solicitado_id") REFERENCES "public"."recinto"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "solicitud_traslado" ADD CONSTRAINT "solicitud_traslado_destino_final_id_recinto_id_fk" FOREIGN KEY ("destino_final_id") REFERENCES "public"."recinto"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "solicitud_traslado" ADD CONSTRAINT "solicitud_traslado_tipo_movil_req_tipo_movil_code_fk" FOREIGN KEY ("tipo_movil_req") REFERENCES "public"."tipo_movil"("code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "solicitud_traslado" ADD CONSTRAINT "solicitud_traslado_clave_final_id_clave_traslado_numero_fk" FOREIGN KEY ("clave_final_id") REFERENCES "public"."clave_traslado"("numero") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "solicitud_traslado" ADD CONSTRAINT "solicitud_traslado_motivo_suspension_id_motivo_suspension_id_fk" FOREIGN KEY ("motivo_suspension_id") REFERENCES "public"."motivo_suspension"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "solicitud_traslado" ADD CONSTRAINT "solicitud_traslado_solicitud_origen_id_solicitud_traslado_id_fk" FOREIGN KEY ("solicitud_origen_id") REFERENCES "public"."solicitud_traslado"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tripulante_atencion" ADD CONSTRAINT "tripulante_atencion_atencion_id_atencion_traslado_id_fk" FOREIGN KEY ("atencion_id") REFERENCES "public"."atencion_traslado"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tripulante_atencion" ADD CONSTRAINT "tripulante_atencion_usuario_id_usuario_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "usuario" ADD CONSTRAINT "usuario_rol_id_rol_code_fk" FOREIGN KEY ("rol_id") REFERENCES "public"."rol"("code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "usuario" ADD CONSTRAINT "usuario_base_id_base_id_fk" FOREIGN KEY ("base_id") REFERENCES "public"."base"("id") ON DELETE no action ON UPDATE no action;