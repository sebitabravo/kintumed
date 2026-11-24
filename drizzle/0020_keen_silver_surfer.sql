UPDATE "public"."incidente"
SET "descripcion" = 'Descripción no registrada (dato histórico)'
WHERE "descripcion" IS NULL;
--> statement-breakpoint
ALTER TABLE "public"."incidente" ALTER COLUMN "descripcion" SET NOT NULL;