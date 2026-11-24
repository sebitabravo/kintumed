CREATE TABLE "sonda_estado" (
	"componente" text NOT NULL,
	"ok" boolean NOT NULL,
	"latencia_ms" integer NOT NULL,
	"medido_en" timestamp with time zone NOT NULL,
	CONSTRAINT "sonda_estado_componente_medido_en_pk" PRIMARY KEY("componente","medido_en"),
	CONSTRAINT "sonda_estado_componente_valido" CHECK (componente IN ('base', 'auth')),
	CONSTRAINT "sonda_estado_latencia_no_negativa" CHECK ("sonda_estado"."latencia_ms" >= 0)
);
--> statement-breakpoint
ALTER TABLE "sonda_estado" ENABLE ROW LEVEL SECURITY;