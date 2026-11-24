import type { PoolClient } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  aplicarMigraciones,
  assertSetupReady,
  crearUsuariosSinteticos,
  fixtures,
  limpiar,
  pool,
} from "./_bootstrap";

// Auditoría de deuda (KIN-025): lo que el cliente no puede escribir directo (00049, D-32, D-50, D-83, D-104, D-106).
type DbError = { code?: string; message?: string };

const timestamp = "2026-01-01T12:30:00.000Z";
const ids = {
  control: "00000000-0049-4000-8000-000000000001",
  incidente: "00000000-0049-4000-8000-000000000002",
  tipo: 30491,
};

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

async function comoUsuario(
  client: PoolClient,
  usuario: string,
  sql: string,
  values: unknown[] = [],
): Promise<{ rows: Record<string, unknown>[]; error?: DbError }> {
  await client.query("SAVEPOINT escritura");
  try {
    await client.query("SET LOCAL ROLE authenticated");
    await client.query("SELECT set_config('request.jwt.claim.sub', $1, true)", [usuario]);
    const resultado = await client.query(sql, values);
    await client.query("RESET ROLE");
    await client.query("RELEASE SAVEPOINT escritura");
    return { rows: resultado.rows };
  } catch (caught) {
    await client.query("ROLLBACK TO SAVEPOINT escritura");
    await client.query("RELEASE SAVEPOINT escritura");
    return { rows: [], error: caught as DbError };
  }
}

async function transaccion(accion: (client: PoolClient) => Promise<void>): Promise<void> {
  assertSetupReady(setupError);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query(
      `INSERT INTO public.tipo_incidente (id, nombre, impide_continuar_def)
       VALUES ($1, 'Incidente sintético KIN-025', false)`,
      [ids.tipo],
    );
    await accion(client);
  } finally {
    await client.query("ROLLBACK");
    client.release();
  }
}

const poner = (client: PoolClient, estado: string) =>
  client.query("UPDATE public.atencion_traslado SET estado = $2 WHERE id = $1", [
    fixtures.attentionIds[0],
    estado,
  ]);

const incidente = (client: PoolClient, descripcion: string | null) =>
  comoUsuario(
    client,
    fixtures.users.tripulacion,
    `INSERT INTO public.incidente (id, atencion_id, tipo_incidente_id, ocurrido_en, descripcion, impide_continuar)
     VALUES ($1, $2, $3, $4, $5, false)`,
    [ids.incidente, fixtures.attentionIds[0], ids.tipo, timestamp, descripcion],
  );

const control = (client: PoolClient) =>
  comoUsuario(
    client,
    fixtures.users.tripulacion,
    `INSERT INTO public.control_signos (id, atencion_id, medido_en, glasgow, registrado_por)
     VALUES ($1, $2, $3, 15, $4)`,
    [ids.control, fixtures.attentionIds[0], timestamp, fixtures.users.tripulacion],
  );

describe("escrituras directas del cliente (auditoría KIN-025)", () => {
  it("la tripulación no escribe el estado ni la fecha de cierre de su atención (D-32, D-83)", () =>
    transaccion(async (client) => {
      const estado = await comoUsuario(
        client,
        fixtures.users.tripulacion,
        "UPDATE public.atencion_traslado SET estado = 'entregada' WHERE id = $1",
        [fixtures.attentionIds[0]],
      );
      expect(estado.error).toMatchObject({ code: "42501" });
      const cierre = await comoUsuario(
        client,
        fixtures.users.tripulacion,
        "UPDATE public.atencion_traslado SET cerrada_en = now() WHERE id = $1",
        [fixtures.attentionIds[0]],
      );
      expect(cierre.error).toMatchObject({ code: "42501" });
    }));

  it("la tripulación sí sigue editando las observaciones de su atención", () =>
    transaccion(async (client) => {
      const observacion = await comoUsuario(
        client,
        fixtures.users.tripulacion,
        "UPDATE public.atencion_traslado SET observaciones_traslado = 'Observación sintética' WHERE id = $1",
        [fixtures.attentionIds[0]],
      );
      expect(observacion.error).toBeUndefined();
    }));

  it("rechaza un RUN en la descripción de un incidente directo (Tabla 56)", () =>
    transaccion(async (client) => {
      await poner(client, "en_curso");
      const respuesta = await incidente(client, "Paciente 12.345.678-5 con fiebre");
      expect(respuesta.error).toMatchObject({ code: "P0001", message: "posible_pii" });
    }));

  it("rechaza un incidente directo con descripción NULL (D-107.5)", () =>
    transaccion(async (client) => {
      await poner(client, "en_curso");
      expect((await incidente(client, null)).error).toMatchObject({ code: "23502" });
    }));

  it("acepta un incidente directo con descripción sintética en ruta", () =>
    transaccion(async (client) => {
      await poner(client, "en_curso");
      expect((await incidente(client, "Vía cortada sintética")).error).toBeUndefined();
    }));

  it("rechaza un incidente directo con la atención entregada, como el sync", () =>
    transaccion(async (client) => {
      await poner(client, "entregada");
      expect((await incidente(client, null)).error).toMatchObject({ code: "P0001", message: "estado_invalido" });
    }));

  it("admite un control directo con la atención entregada y lo rechaza con la atención cerrada", () =>
    transaccion(async (client) => {
      await poner(client, "entregada");
      expect((await control(client)).error).toBeUndefined();
      await poner(client, "cerrada");
      expect((await control(client)).error).toMatchObject({ code: "P0001", message: "estado_invalido" });
    }));

  it("rechaza por RPC un cargo de receptor con nombre de persona (queda en un evento inmutable)", () =>
    transaccion(async (client) => {
      // La transición necesita actor: la identidad de la operadora se fija y el UPDATE corre como dueño.
      await client.query("SELECT set_config('request.jwt.claim.sub', $1, true)", [fixtures.users.operadora]);
      await client.query("UPDATE public.solicitud_traslado SET estado = 'en_gestion_cama' WHERE id = $1", [
        fixtures.requestIds[0],
      ]);
      const respuesta = await comoUsuario(
        client,
        fixtures.users.gestor_cama,
        "SELECT * FROM public.registrar_intento_cama($1, $2::smallint, 'rechazada', $3, NULL)",
        [fixtures.requestIds[0], 30001, "Juan Perez"],
      );
      expect(respuesta.error).toMatchObject({ code: "P0001", message: "posible_pii" });
      const eventos = await client.query(
        "SELECT count(*)::int AS total FROM public.evento WHERE agregado_id = $1 AND tipo = 'intento_cama'",
        [fixtures.requestIds[0]],
      );
      expect(eventos.rows[0].total).toBe(0);
    }));
});
