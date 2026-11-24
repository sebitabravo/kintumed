CREATE TABLE "cierre_periodo" (
	"periodo" date PRIMARY KEY NOT NULL,
	"resumen" jsonb NOT NULL,
	"generado_en" timestamp with time zone NOT NULL,
	CONSTRAINT "cierre_periodo_primer_dia" CHECK (extract(day from "cierre_periodo"."periodo") = 1)
);
--> statement-breakpoint
ALTER TABLE "cierre_periodo" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE UNIQUE INDEX "auditoria_acceso_cierre_mes_uidx" ON "auditoria_acceso" USING btree ("recurso")
  WHERE "auditoria_acceso"."accion" = 'cierre_mes';