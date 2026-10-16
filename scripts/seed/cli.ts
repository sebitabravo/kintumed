#!/usr/bin/env node
import { Pool } from "pg";
import { AVISO_NO_CLINICO } from "../../src/lib/aviso.ts";
import { exigirEntornoLocal } from "./entorno.ts";
import { loadSeedGenerator } from "./load-generator.ts";
import { aplicarEnTransaccion } from "./persistencia.ts";

async function main(): Promise<void> {
  const url = exigirEntornoLocal();
  const { generarCasos } = await loadSeedGenerator();
  const casos = generarCasos();
  const pool = new Pool({ connectionString: url });

  try {
    const cliente = await pool.connect();
    try {
      const resumen = await aplicarEnTransaccion(cliente, casos);
      console.log(`Semilla KIN-006 aplicada sobre la base local (${resumen.solicitudes} solicitudes).`);
      for (const [tabla, cantidad] of Object.entries(resumen)) {
        console.log(`  ${tabla}: ${cantidad}`);
      }
    } finally {
      cliente.release();
    }
  } finally {
    await pool.end();
  }
}

try {
  await main();
} catch (error) {
  console.error(`No se pudo aplicar la semilla: ${(error as Error).message}`);
  process.exitCode = 1;
}

console.log(AVISO_NO_CLINICO);
