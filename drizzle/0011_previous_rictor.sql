CREATE TABLE "motivo_rechazo" (
	"id" smallint PRIMARY KEY NOT NULL,
	"nombre" text NOT NULL,
	CONSTRAINT "motivo_rechazo_nombre_unique" UNIQUE("nombre"),
	CONSTRAINT "motivo_rechazo_nombre_largo" CHECK (char_length(nombre) <= 30)
);
