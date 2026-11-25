#!/usr/bin/env node
import { Pool, type PoolConfig } from "pg";
import { exigirEntornoLocal, exigirEntornoRemoto } from "./entorno.ts";
import { generarCasos } from "./generar-casos.ts";
import { aplicarEnTransaccion } from "./persistencia.ts";

const usage = `Uso: pnpm db:seed [--permitir-remoto]
Por defecto usa Supabase local. Para staging: DATABASE_URL directa, KIN_SEED_CONFIRMAR=si
 y KIN_SEED_HOSTS_PERMITIDOS con el host de staging. En una red sin IPv6, el pooler de
 sesión (puerto 5432) exige KIN_SEMILLA_POOLER=si y ese host en la lista. Nunca uses producción.`;

async function main(args: string[]): Promise<void> {
  if (args.length === 1 && ["--help", "-h"].includes(args[0])) {
    console.log(usage);
    return;
  }
  const remote = args.length === 1 && args[0] === "--permitir-remoto";
  if (args.length && !remote) throw new Error(usage);

  const config: PoolConfig = remote ? exigirEntornoRemoto() : { connectionString: exigirEntornoLocal() };
  if (config.host) console.log(`Semilla KIN-006: host destino ${config.host}.`);
  const casos = generarCasos();
  const pool = new Pool(config);

  try {
    const cliente = await pool.connect();
    try {
      const resumen = await aplicarEnTransaccion(cliente, casos);
      const destino = config.host ? `staging (${config.host})` : "la base local";
      console.log(`Semilla KIN-006 aplicada sobre ${destino} (${resumen.solicitudes} solicitudes).`);
      for (const [tabla, cantidad] of Object.entries(resumen)) {
        console.log(`  ${tabla}: ${cantidad}`);
      }
    } finally {
      cliente.release();
    }
  } catch (error) {
    if (!remote) throw error;
    // Los errores del driver pueden contener valores sensibles de la conexión o de las filas.
    throw new Error("Falló la carga de staging. Revisa TLS, permisos, migraciones y estado del fixture.", {
      cause: error,
    });
  } finally {
    await pool.end();
  }
}

try {
  await main(process.argv.slice(2));
} catch (error) {
  console.error(`No se pudo aplicar la semilla: ${(error as Error).message}`);
  process.exitCode = 1;
}
