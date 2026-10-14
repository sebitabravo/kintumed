ALTER TABLE "entrega_paciente" RENAME COLUMN "receptor_nombre" TO "receptor_codigo";--> statement-breakpoint
ALTER TABLE "entrega_paciente" ADD CONSTRAINT "entrega_paciente_receptor_codigo_formato" CHECK (receptor_codigo ~ '^REC-[0-9]+$');
