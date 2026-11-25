ALTER TABLE "tipo_movil" DROP CONSTRAINT "tipo_movil_nivel";--> statement-breakpoint
ALTER TABLE "tipo_movil" ADD CONSTRAINT "tipo_movil_nivel" CHECK (nivel IS NULL OR nivel BETWEEN 1 AND 4);