import { afterAll, beforeAll, expect, test } from "vitest";
import { aplicarMigraciones, assertSetupReady, pool } from "./_bootstrap";

const INDICES = [
  ["solicitud_traslado", "solicitud_traslado_estado_recibida_en_idx", "(estado, recibida_en)"],
  ["evento", "evento_agregado_agregado_id_ocurrido_en_idx", "(agregado, agregado_id, ocurrido_en)"],
  ["control_signos", "control_signos_atencion_id_medido_en_idx", "(atencion_id, medido_en)"],
  ["hito_atencion", "hito_atencion_atencion_tipo_uk", "(atencion_id, tipo_hito_id)"],
  ["preparacion_tipo", "preparacion_tipo_pkey", "(id)"],
  [
    "preparacion_atencion",
    "preparacion_atencion_preparacion_tipo_id_idx",
    "(preparacion_tipo_id)",
  ],
] as const;

let setupError: unknown;

beforeAll(async () => {
  try {
    await aplicarMigraciones();
  } catch (error) {
    setupError = error;
  }
});

afterAll(async () => {
  await pool.end();
});

test("the indexes planned in Informe 2 exist with the right column order", async () => {
  assertSetupReady(setupError);
  const missing: string[] = [];

  for (const [tableName, indexName, columns] of INDICES) {
    const { rows } = await pool.query<{ indexdef: string }>(
      `SELECT indexdef
       FROM pg_indexes
       WHERE schemaname = 'public' AND tablename = $1 AND indexname = $2`,
      [tableName, indexName],
    );
    const indexdef = rows[0]?.indexdef;
    const isHitoUnique = tableName !== "hito_atencion" || indexdef?.includes("UNIQUE");

    if (!indexdef?.includes(columns) || !isHitoUnique) missing.push(indexName);
  }

  expect(missing).toEqual([]);
});
