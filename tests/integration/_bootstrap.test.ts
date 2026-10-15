import { afterAll, beforeAll, describe, expect, test } from "vitest";
import {
  aplicarMigraciones,
  assertSetupReady,
  combineSetupCleanupErrors,
  crearUsuariosSinteticos,
  fixtures,
  limpiar,
  pool,
} from "./_bootstrap";

describe("integration bootstrap", () => {
  let setupError: unknown;

  beforeAll(async () => {
    try {
      await aplicarMigraciones();
      await crearUsuariosSinteticos();
    } catch (error) {
      setupError = error;
    }
  });

  afterAll(async () => {
    try {
      await limpiar();
    } finally {
      await pool.end();
    }
  });

  test("reports setup failures instead of skipping dependent assertions", () => {
    const setupFailure = new Error("simulated local database failure");

    expect(() => assertSetupReady(setupFailure)).toThrow(
      "No se pudo preparar la base local de integración: simulated local database failure",
    );
  });

  test("preserves both the original setup error and cleanup failure", () => {
    const setupFailure = new Error("setup failure");
    const cleanupFailure = new Error("cleanup failure");
    const combined = combineSetupCleanupErrors(setupFailure, cleanupFailure);

    expect(combined.cause).toBe(setupFailure);
    expect(combined.errors).toEqual([setupFailure, cleanupFailure]);
  });

  test("creates six auth-linked synthetic users with their roles", async () => {
    assertSetupReady(setupError);

    const result = await pool.query<{ id: string; codigo: string }>(
      `SELECT u.id::text, r.codigo
       FROM public.usuario u
       JOIN public.rol r ON r.id = u.rol_id
       JOIN auth.users a ON a.id = u.id
       WHERE u.id = ANY($1::uuid[])
         AND r.codigo = ANY($2::text[])
         AND u.activo IS TRUE`,
      [Object.values(fixtures.users), ["operadora", "gestor_cama", "tripulacion", "jefatura", "admin", "auditor"]],
    );

    expect(Object.fromEntries(result.rows.map((row) => [row.codigo, row.id]))).toEqual(fixtures.users);
  });

  test("creates four synthetic patients and exactly two assigned requests", async () => {
    assertSetupReady(setupError);

    const patients = await pool.query<{ count: string }>(
      "SELECT count(*) FROM public.paciente WHERE codigo_sintetico = ANY($1::text[]) AND es_sintetico IS TRUE",
      [fixtures.patientCodes],
    );
    const requests = await pool.query<{ count: string }>(
      "SELECT count(*) FROM public.solicitud_traslado WHERE id = ANY($1::uuid[])",
      [fixtures.requestIds],
    );
    const attentions = await pool.query<{ count: string }>(
      "SELECT count(*) FROM public.atencion_traslado WHERE id = ANY($1::uuid[])",
      [fixtures.attentionIds],
    );
    const requestAssignments = await pool.query<{ assigned: string; unassigned: string }>(
      `SELECT count(*) FILTER (WHERE ta.usuario_id = $2::uuid) AS assigned,
              count(*) FILTER (WHERE ta.usuario_id IS NULL) AS unassigned
       FROM public.solicitud_traslado s
       JOIN public.atencion_traslado a ON a.solicitud_id = s.id
       LEFT JOIN public.tripulante_atencion ta ON ta.atencion_id = a.id
       WHERE s.id = ANY($1::uuid[])`,
      [fixtures.requestIds, fixtures.users.tripulacion],
    );

    expect(Number(patients.rows[0]?.count)).toBe(4);
    expect(Number(requests.rows[0]?.count)).toBe(2);
    expect(Number(attentions.rows[0]?.count)).toBe(2);
    expect(Number(requestAssignments.rows[0]?.assigned)).toBe(1);
    expect(Number(requestAssignments.rows[0]?.unassigned)).toBe(1);
  });
});
