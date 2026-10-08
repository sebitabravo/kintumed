import { defineConfig } from "drizzle-kit";

// `generate` solo lee src/db/schema.ts y no abre conexión, así que no exige la URL.
// `migrate` sí la necesita y drizzle-kit aborta si falta. El valor vive en el entorno, nunca en el repo.
const databaseUrl = process.env.DATABASE_URL?.trim();

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/db/schema.ts",
  out: "./drizzle",
  ...(databaseUrl ? { dbCredentials: { url: databaseUrl } } : {}),
});
