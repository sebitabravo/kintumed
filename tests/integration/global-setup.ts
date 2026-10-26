import type { TestProject } from "vitest/node";
import { generarCasos } from "../../scripts/seed/generar-casos";
import { aplicarCasos } from "../../scripts/seed/persistencia";
import { ejecutarMigraciones, pool } from "./_bootstrap";

// Migra y carga casos sintéticos una vez por corrida para probar el historial vía PostgREST real.
export default async function setup(proyecto: TestProject): Promise<void> {
  ejecutarMigraciones();
  const cliente = await pool.connect();
  try {
    await cliente.query("BEGIN");
    await aplicarCasos(cliente, generarCasos());
    await cliente.query("COMMIT");
  } catch (error) {
    await cliente.query("ROLLBACK");
    throw error;
  } finally {
    cliente.release();
  }
  proyecto.provide("migracionesAplicadas", true);
}
