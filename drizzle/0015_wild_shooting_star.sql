CREATE TABLE "preparacion_atencion" (
	"atencion_id" uuid NOT NULL,
	"preparacion_tipo_id" smallint NOT NULL,
	CONSTRAINT "preparacion_atencion_atencion_id_preparacion_tipo_id_pk" PRIMARY KEY("atencion_id","preparacion_tipo_id")
);
--> statement-breakpoint
CREATE TABLE "preparacion_tipo" (
	"id" smallint PRIMARY KEY NOT NULL,
	"codigo" text NOT NULL,
	"nombre" text NOT NULL,
	"vigente" boolean DEFAULT true NOT NULL,
	CONSTRAINT "preparacion_tipo_codigo_unique" UNIQUE("codigo"),
	CONSTRAINT "preparacion_tipo_nombre_unique" UNIQUE("nombre"),
	CONSTRAINT "preparacion_tipo_codigo_largo" CHECK (char_length(codigo) <= 15),
	CONSTRAINT "preparacion_tipo_nombre_largo" CHECK (char_length(nombre) <= 60)
);
--> statement-breakpoint
ALTER TABLE "preparacion_atencion" ADD CONSTRAINT "preparacion_atencion_atencion_id_atencion_traslado_id_fk" FOREIGN KEY ("atencion_id") REFERENCES "public"."atencion_traslado"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "preparacion_atencion" ADD CONSTRAINT "preparacion_atencion_preparacion_tipo_id_preparacion_tipo_id_fk" FOREIGN KEY ("preparacion_tipo_id") REFERENCES "public"."preparacion_tipo"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "preparacion_atencion_preparacion_tipo_id_idx" ON "preparacion_atencion" USING btree ("preparacion_tipo_id");