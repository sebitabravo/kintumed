import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { detectarPii } from "../../src/lib/solicitud/pii";
import { CASOS_PII } from "../support/pii-casos";
import { aplicarMigraciones, pool } from "./_bootstrap";

// Paridad TS-SQL (CP-02, D-42, D-57): `detectar_pii_motivo` decide igual que `detectarPii` en cada caso.
beforeAll(async () => {
  await aplicarMigraciones();
});

afterAll(async () => {
  await pool.end();
});

describe("detectar_pii_motivo espeja detectarPii", () => {
  it.each(CASOS_PII)("$nombre", async ({ texto, sinMarcador, bloquea }) => {
    const { rows } = await pool.query<{ bloquea: boolean }>(
      "SELECT public.detectar_pii_motivo($1, $2) AS bloquea",
      [texto, sinMarcador],
    );
    const hallazgos = detectarPii({ texto }, sinMarcador ? { nombresSinMarcadorEn: ["texto"] } : {});

    expect(rows[0]?.bloquea).toBe(bloquea);
    expect(hallazgos.length > 0).toBe(bloquea);
  });
});
