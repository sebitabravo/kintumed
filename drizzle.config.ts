import { defineConfig } from "drizzle-kit";

// Solo lo ejecuta drizzle-kit: aborta antes de conectar si la URL falta o está vacía.
const databaseUrl = process.env.DATABASE_URL?.trim();
if (!databaseUrl) {
  throw new Error("DATABASE_URL no está definida o está vacía. Defínela en tu entorno antes de usar drizzle-kit.");
}

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/db/schema.ts",
  out: "./drizzle",
  dbCredentials: {
    // Solo el nombre de la variable: el valor vive en .env (local) o en la plataforma de despliegue.
    url: databaseUrl,
  },
});
