CREATE TABLE "motivo_rechazo" (
	"id" smallint PRIMARY KEY NOT NULL,
	"nombre" text NOT NULL,
	"exige_clave_con_cama" boolean DEFAULT false NOT NULL,
	"exige_observacion" boolean DEFAULT false NOT NULL,
	CONSTRAINT "motivo_rechazo_nombre_unique" UNIQUE("nombre"),
	CONSTRAINT "motivo_rechazo_nombre_largo" CHECK (char_length(nombre) <= 30)
);
