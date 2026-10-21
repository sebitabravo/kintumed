ALTER TABLE "movil" ADD COLUMN "vigente" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "recinto" ADD COLUMN "vigente" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "requerimiento" ADD COLUMN "vigente" boolean DEFAULT true NOT NULL;