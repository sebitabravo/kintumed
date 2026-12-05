import type { PoolClient } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { comoUsuario, enTransaccion } from "./_ataques";
import { aplicarMigraciones, crearUsuariosSinteticos, fixtures, limpiar, pool } from "./_bootstrap";

// Prueba adversarial DB-03: la tripulación edita observaciones_traslado por PATCH directo a PostgREST.
// Una atención cerrada es un registro clínico terminado y el texto libre no puede llevar RUN ni nombres (00065).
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

const transaccion = (accion: (client: PoolClient) => Promise<void>) => enTransaccion(setupError, accion);

async function observarComoTripulacion(client: PoolClient, texto: string) {
  const resultado = await comoUsuario(client, fixtures.users.tripulacion,
    "UPDATE public.atencion_traslado SET observaciones_traslado = $2 WHERE id = $1", [fixtures.attentionIds[0], texto]);
  return resultado.error;
}

const poner = (client: PoolClient, estado: string) =>
  client.query("UPDATE public.atencion_traslado SET estado = $2 WHERE id = $1", [fixtures.attentionIds[0], estado]);

describe("ataque DB-03: observaciones_traslado por PATCH directo", () => {
  it("rechaza editar las observaciones de una atención cerrada", () =>
    transaccion(async (client) => {
      await poner(client, "cerrada");
      expect(await observarComoTripulacion(client, "Observación sintética tardía")).toMatchObject({
        code: "P0001",
        message: "estado_invalido",
      });
    }));

  it("rechaza un RUN en las observaciones, igual que en la solicitud y el incidente", () =>
    transaccion(async (client) => {
      expect(await observarComoTripulacion(client, "Paciente 12.345.678-5 con fiebre")).toMatchObject({
        code: "P0001",
        message: "posible_pii",
      });
    }));

  it("sigue aceptando una observación sintética con la atención en curso", () =>
    transaccion(async (client) => {
      await poner(client, "en_curso");
      expect(await observarComoTripulacion(client, "Paciente estable durante el traslado")).toBeUndefined();
    }));
});
