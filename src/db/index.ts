import { drizzle } from "drizzle-orm/pg-proxy";
import * as schema from "./schema";

// Cliente Drizzle sobre Supavisor (puerto 6543) vía DATABASE_URL.
// pg-proxy no abre conexión al importar: las consultas fallan con un error claro
// hasta que el issue que necesite consultas en vivo cablee el transporte real.
// `pg` es devDependency para drizzle-kit (migraciones); el runtime todavía no lo usa.
const readDatabaseUrl = (): string | undefined => process.env.DATABASE_URL?.trim() || undefined;

const runQuery = async (): Promise<{ rows: unknown[] }> => {
  if (!readDatabaseUrl()) {
    throw new Error("[db] DATABASE_URL ausente: apunta al pool Supavisor (puerto 6543).");
  }
  throw new Error("[db] transporte postgres pendiente: requiere el driver `pg` (node-postgres).");
};

export const db = drizzle(runQuery, { schema });

export type Database = typeof db;
