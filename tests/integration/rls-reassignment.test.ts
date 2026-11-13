import { afterAll, beforeAll, expect, test } from "vitest";
import {
  aplicarMigraciones,
  assertSetupReady,
  crearUsuariosSinteticos,
  fixtures,
  limpiar,
  pool,
} from "./_bootstrap";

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

test("crew cannot reassign an attention to an unassigned request", async () => {
  assertSetupReady(setupError);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("DELETE FROM public.atencion_traslado WHERE id = $1", [
      fixtures.attentionIds[1],
    ]);
    await client.query("SET LOCAL ROLE authenticated");
    await client.query("SELECT set_config('request.jwt.claim.sub', $1, true)", [
      fixtures.users.tripulacion,
    ]);
    await client.query("SAVEPOINT reassignment");

    let errorCode: string | undefined;
    try {
      await client.query(
        "UPDATE public.atencion_traslado SET solicitud_id = $1 WHERE id = $2",
        [fixtures.requestIds[1], fixtures.attentionIds[0]],
      );
    } catch (error) {
      errorCode = (error as { code?: string }).code;
      await client.query("ROLLBACK TO SAVEPOINT reassignment");
    }
    const leakedRequest = await client.query(
      "SELECT id FROM public.solicitud_traslado WHERE id = $1",
      [fixtures.requestIds[1]],
    );

    expect(leakedRequest.rowCount).toBe(0);
    expect(errorCode).toBe("42501");

    const careUpdate = await client.query(
      "UPDATE public.atencion_traslado SET observaciones_traslado = 'Observación sintética' WHERE id = $1",
      [fixtures.attentionIds[0]],
    );
    expect(careUpdate.rowCount).toBe(1);
    await client.query("RESET ROLE");
    const persisted = await client.query(
      "SELECT solicitud_id, observaciones_traslado FROM public.atencion_traslado WHERE id = $1",
      [fixtures.attentionIds[0]],
    );
    expect(persisted.rows[0]).toEqual({
      solicitud_id: fixtures.requestIds[0],
      observaciones_traslado: "Observación sintética",
    });
  } finally {
    await client.query("ROLLBACK");
    client.release();
  }
});
