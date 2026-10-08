import { defineConfig } from "drizzle-kit";

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/db/schema.ts",
  out: "./drizzle",
  dbCredentials: {
    // Solo el nombre de la variable: el valor vive en .env (local) o en la plataforma de despliegue.
    url: process.env.DATABASE_URL ?? "",
  },
});
