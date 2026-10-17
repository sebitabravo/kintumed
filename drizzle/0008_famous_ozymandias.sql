CREATE TABLE "bloqueo_login" (
	"recurso" text PRIMARY KEY NOT NULL,
	"fallos" smallint DEFAULT 0 NOT NULL,
	"bloqueado_hasta" timestamp with time zone,
	CONSTRAINT "bloqueo_login_recurso_largo" CHECK (char_length("bloqueo_login"."recurso") <= 80),
	CONSTRAINT "bloqueo_login_fallos_no_negativos" CHECK ("bloqueo_login"."fallos" >= 0)
);
