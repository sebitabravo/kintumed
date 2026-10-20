// KIN-010 (CU-03, CU-04, CU-06; D-55): evaluación de la solicitud registrada desde la base. Cada
// prueba corre dentro de una transacción que se revierte, como el resto de la suite: la solicitud
// del fixture vuelve a `registrada` y los eventos no quedan. PostgreSQL real de `pnpm test:integration`.
import type { PoolClient } from "pg";
import { afterAll, beforeAll, expect, test } from "vitest";
import type { UserRole } from "../../src/db/enums";
import {
  aplicarMigraciones,
  assertSetupReady,
  crearUsuariosSinteticos,
  fixtures,
  limpiar,
  pool,
} from "./_bootstrap";

type ErrorBd = { code?: string; message?: string };

const SOLICITUD = fixtures.requestIds[0];
const CLAVE_CAMA = 4;
const CLAVE_SIN_CAMA = 6;
const LLAMAR_RPC = "SELECT estado FROM public.evaluar_solicitud($1, $2, $3, $4, $5, $6)";
const PROGRAMADA_PARA = "2026-10-20T15:00:00Z";
const MOTIVO = 2; // Falta de móvil: aplica a cualquier clave y no exige observación
const OBSERVACION = "No hay cupo en destino";
const INEXISTENTE = "00000000-0000-4000-8000-00000000ffff";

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

async function iniciarComo(rol: UserRole): Promise<PoolClient> {
  const client = await pool.connect();
  await client.query("BEGIN");
  await client.query("SET LOCAL ROLE authenticated");
  await client.query("SELECT set_config('request.jwt.claim.sub', $1, true)", [fixtures.users[rol]]);
  return client;
}

// La clave no está en las columnas que `00012` concede a la operadora: se prepara como administrador.
async function comoAdmin<T = Record<string, unknown>>(
  client: PoolClient,
  sql: string,
  params: unknown[] = [],
): Promise<T[]> {
  await client.query("RESET ROLE");
  const resultado = await client.query(sql, params);
  await client.query("SET LOCAL ROLE authenticated");
  return resultado.rows as T[];
}

async function dejarClave(client: PoolClient, clave: number): Promise<void> {
  await comoAdmin(client, "UPDATE public.solicitud_traslado SET clave_id = $2 WHERE id = $1", [
    SOLICITUD,
    clave,
  ]);
}

async function capturarError(
  client: PoolClient,
  sql: string,
  params: unknown[] = [],
): Promise<ErrorBd | undefined> {
  await client.query("SAVEPOINT intento_kin010");
  try {
    await client.query(sql, params);
    await client.query("RELEASE SAVEPOINT intento_kin010");
    return undefined;
  } catch (caught) {
    await client.query("ROLLBACK TO SAVEPOINT intento_kin010");
    return caught as ErrorBd;
  }
}

async function leerSolicitud(client: PoolClient): Promise<{ estado: string; programada_para: string | null }> {
  const [solicitud] = await comoAdmin<{ estado: string; programada_para: string | null }>(
    client,
    "SELECT estado, programada_para FROM public.solicitud_traslado WHERE id = $1",
    [SOLICITUD],
  );
  return solicitud;
}

type Evento = {
  tipo: string;
  datos: Record<string, unknown> | null;
  estado_anterior: string | null;
  estado_nuevo: string | null;
  actor_id: string;
};

async function leerEventos(client: PoolClient, tipo: string): Promise<Evento[]> {
  return comoAdmin(
    client,
    `SELECT tipo, datos, estado_anterior, estado_nuevo, actor_id FROM public.evento
     WHERE agregado = 'solicitud_traslado' AND agregado_id = $1 AND tipo = $2
     ORDER BY ocurrido_en`,
    [SOLICITUD, tipo],
  );
}

test("rejects the request and records the motive and the operator in one immutable event", async () => {
  assertSetupReady(setupError);
  const client = await iniciarComo("operadora");
  try {
    await dejarClave(client, CLAVE_SIN_CAMA);
    const error = await capturarError(client, LLAMAR_RPC, [SOLICITUD, "rechazar", null, MOTIVO, OBSERVACION, true]);

    expect(error).toBeUndefined();
    expect((await leerSolicitud(client)).estado).toBe("rechazada");
    expect(await leerEventos(client, "rechazar")).toEqual([
      {
        tipo: "rechazar",
        datos: { motivo_rechazo_id: MOTIVO, observacion: OBSERVACION, servicio_notificado: true },
        estado_anterior: "registrada",
        estado_nuevo: "rechazada",
        actor_id: fixtures.users.operadora,
      },
    ]);
  } finally {
    await client.query("ROLLBACK");
    client.release();
  }
});

test("keeps the rejection out of the event log when the motive id is missing", async () => {
  assertSetupReady(setupError);
  const client = await iniciarComo("operadora");
  try {
    await dejarClave(client, CLAVE_SIN_CAMA);
    const error = await capturarError(client, LLAMAR_RPC, [SOLICITUD, "rechazar", null, null, null, true]);

    expect(error).toMatchObject({ code: "P0001", message: "motivo_requerido" });
    expect((await leerSolicitud(client)).estado).toBe("registrada");
    expect(await leerEventos(client, "rechazar")).toEqual([]);
  } finally {
    await client.query("ROLLBACK");
    client.release();
  }
});

test("rejects a motive id that is not in the official catalog", async () => {
  assertSetupReady(setupError);
  const client = await iniciarComo("operadora");
  try {
    await dejarClave(client, CLAVE_SIN_CAMA);
    const error = await capturarError(client, LLAMAR_RPC, [SOLICITUD, "rechazar", null, 99, null, true]);

    expect(error).toMatchObject({ code: "P0001", message: "motivo_rechazo_invalido" });
    expect((await leerSolicitud(client)).estado).toBe("registrada");
    expect(await leerEventos(client, "rechazar")).toEqual([]);
  } finally {
    await client.query("ROLLBACK");
    client.release();
  }
});

test("rejects an observation longer than the maximum even when the RPC is called directly", async () => {
  assertSetupReady(setupError);
  const client = await iniciarComo("operadora");
  try {
    await dejarClave(client, CLAVE_SIN_CAMA);
    const error = await capturarError(client, LLAMAR_RPC, [SOLICITUD, "rechazar", null, MOTIVO, "a".repeat(201), true]);

    expect(error).toMatchObject({ code: "P0001", message: "observacion_larga" });
    expect((await leerSolicitud(client)).estado).toBe("registrada");
    expect(await leerEventos(client, "rechazar")).toEqual([]);
  } finally {
    await client.query("ROLLBACK");
    client.release();
  }
});

const CAMBIAR_ESTADO = "UPDATE public.solicitud_traslado SET estado = $2 WHERE id = $1";
const PROGRAMAR_CON_FECHA =
  "UPDATE public.solicitud_traslado SET estado = 'programada', programada_para = $2 WHERE id = $1";
const ACTUALIZAR_FECHA = "UPDATE public.solicitud_traslado SET programada_para = $2 WHERE id = $1";
const A_GESTION_CAMA = "en_gestion_cama";
const A_PROGRAMADA = "programada";

test("rejects a rejection without motive through the direct update path", async () => {
  assertSetupReady(setupError);
  const client = await iniciarComo("operadora");
  try {
    await dejarClave(client, CLAVE_SIN_CAMA);
    const error = await capturarError(client, CAMBIAR_ESTADO, [SOLICITUD, "rechazada"]);

    expect(error).toMatchObject({ code: "P0001", message: "motivo_requerido" });
    expect((await leerSolicitud(client)).estado).toBe("registrada");
    expect(await leerEventos(client, "rechazar")).toEqual([]);
  } finally {
    await client.query("ROLLBACK");
    client.release();
  }
});

test("rejects an observation with a run or a marked name even when the RPC is called directly", async () => {
  assertSetupReady(setupError);
  const client = await iniciarComo("operadora");
  try {
    await dejarClave(client, CLAVE_SIN_CAMA);
    for (const motivo of ["Paciente con RUN 12.345.678-5", "nombre Juan Perez", "Sra. María", "Juan Perez confirmó"]) {
      const error = await capturarError(client, LLAMAR_RPC, [SOLICITUD, "rechazar", null, MOTIVO, motivo, true]);

      expect(error, motivo).toMatchObject({ code: "P0001", message: "observacion_con_pii" });
    }
    expect((await leerSolicitud(client)).estado).toBe("registrada");
    expect(await leerEventos(client, "rechazar")).toEqual([]);
  } finally {
    await client.query("ROLLBACK");
    client.release();
  }
});

test("rejects the bed motive for a key that does not require a bed", async () => {
  assertSetupReady(setupError);
  const client = await iniciarComo("operadora");
  try {
    await dejarClave(client, CLAVE_SIN_CAMA);
    const error = await capturarError(client, LLAMAR_RPC, [SOLICITUD, "rechazar", null, 1, null, true]);

    expect(error).toMatchObject({ code: "P0001", message: "motivo_no_aplica_a_clave" });
    expect((await leerSolicitud(client)).estado).toBe("registrada");
    expect(await leerEventos(client, "rechazar")).toEqual([]);
  } finally {
    await client.query("ROLLBACK");
    client.release();
  }
});

test("accepts the bed motive for a key that requires a bed", async () => {
  assertSetupReady(setupError);
  const client = await iniciarComo("operadora");
  try {
    await dejarClave(client, CLAVE_CAMA);
    const error = await capturarError(client, LLAMAR_RPC, [SOLICITUD, "rechazar", null, 1, null, true]);

    expect(error).toBeUndefined();
    expect((await leerSolicitud(client)).estado).toBe("rechazada");
  } finally {
    await client.query("ROLLBACK");
    client.release();
  }
});

test("rejects a rejection when the requesting service is not confirmed as notified", async () => {
  assertSetupReady(setupError);
  const client = await iniciarComo("operadora");
  try {
    await dejarClave(client, CLAVE_SIN_CAMA);
    for (const notificado of [false, null]) {
      const error = await capturarError(client, LLAMAR_RPC, [SOLICITUD, "rechazar", null, MOTIVO, OBSERVACION, notificado]);

      expect(error, String(notificado)).toMatchObject({ code: "P0001", message: "servicio_no_notificado" });
    }
    expect((await leerSolicitud(client)).estado).toBe("registrada");
    expect(await leerEventos(client, "rechazar")).toEqual([]);
  } finally {
    await client.query("ROLLBACK");
    client.release();
  }
});

test("requires an observation for the transfer and medical-indication motives", async () => {
  assertSetupReady(setupError);
  const client = await iniciarComo("operadora");
  try {
    await dejarClave(client, CLAVE_SIN_CAMA);
    for (const motivo of [3, 4]) {
      const error = await capturarError(client, LLAMAR_RPC, [SOLICITUD, "rechazar", null, motivo, "   ", true]);

      expect(error, String(motivo)).toMatchObject({ code: "P0001", message: "observacion_requerida" });
    }
    expect((await leerSolicitud(client)).estado).toBe("registrada");
    expect(await leerEventos(client, "rechazar")).toEqual([]);
  } finally {
    await client.query("ROLLBACK");
    client.release();
  }
});

test("accepts a clinical state after a person marker that is not a name", async () => {
  assertSetupReady(setupError);
  const client = await iniciarComo("operadora");
  try {
    await dejarClave(client, CLAVE_SIN_CAMA);
    const error = await capturarError(client, LLAMAR_RPC, [SOLICITUD, "rechazar", null, MOTIVO, "Paciente Estable", true]);

    expect(error).toBeUndefined();
    expect((await leerSolicitud(client)).estado).toBe("rechazada");
  } finally {
    await client.query("ROLLBACK");
    client.release();
  }
});

test("la vía directa no deriva a gestión de cama una clave que no la requiere y no deja evento", async () => {
  assertSetupReady(setupError);
  const client = await iniciarComo("operadora");
  try {
    await dejarClave(client, CLAVE_SIN_CAMA);
    const error = await capturarError(client, CAMBIAR_ESTADO, [SOLICITUD, A_GESTION_CAMA]);

    expect(error).toMatchObject({ code: "P0001", message: "clave_no_evaluable" });
    expect((await leerSolicitud(client)).estado).toBe("registrada");
    expect(await leerEventos(client, "evaluar")).toEqual([]);
  } finally {
    await client.query("ROLLBACK");
    client.release();
  }
});

test("la vía directa no programa sin fecha y no deja evento", async () => {
  assertSetupReady(setupError);
  const client = await iniciarComo("operadora");
  try {
    await dejarClave(client, CLAVE_SIN_CAMA);
    const error = await capturarError(client, CAMBIAR_ESTADO, [SOLICITUD, A_PROGRAMADA]);

    expect(error).toMatchObject({ code: "P0001", message: "programada_para_requerido" });
    expect((await leerSolicitud(client)).estado).toBe("registrada");
    expect(await leerEventos(client, "programar")).toEqual([]);
  } finally {
    await client.query("ROLLBACK");
    client.release();
  }
});

test("la vía directa sigue admitiendo la derivación a cama cuando la clave la requiere", async () => {
  assertSetupReady(setupError);
  const client = await iniciarComo("operadora");
  try {
    await dejarClave(client, CLAVE_CAMA);
    const error = await capturarError(client, CAMBIAR_ESTADO, [SOLICITUD, A_GESTION_CAMA]);

    expect(error).toBeUndefined();
    expect((await leerSolicitud(client)).estado).toBe("en_gestion_cama");
    expect(await leerEventos(client, "evaluar")).toHaveLength(1);
  } finally {
    await client.query("ROLLBACK");
    client.release();
  }
});

test("la vía directa sigue admitiendo la programación cuando hay fecha", async () => {
  assertSetupReady(setupError);
  const client = await iniciarComo("operadora");
  try {
    await dejarClave(client, CLAVE_SIN_CAMA);
    const error = await capturarError(client, PROGRAMAR_CON_FECHA, [SOLICITUD, PROGRAMADA_PARA]);

    expect(error).toBeUndefined();
    expect((await leerSolicitud(client)).estado).toBe("programada");
    expect(await leerEventos(client, "programar")).toHaveLength(1);
  } finally {
    await client.query("ROLLBACK");
    client.release();
  }
});

test("la vía directa no programa con una fecha infinita", async () => {
  assertSetupReady(setupError);
  const client = await iniciarComo("operadora");
  try {
    await dejarClave(client, CLAVE_SIN_CAMA);
    for (const fecha of ["infinity", "-infinity"]) {
      const error = await capturarError(client, PROGRAMAR_CON_FECHA, [SOLICITUD, fecha]);

      expect(error).toMatchObject({ code: "P0001", message: "programada_para_invalida" });
      expect((await leerSolicitud(client)).estado).toBe("registrada");
      expect(await leerEventos(client, "programar")).toEqual([]);
    }
  } finally {
    await client.query("ROLLBACK");
    client.release();
  }
});

test("la vía directa no reemplaza una fecha programada por una infinita", async () => {
  assertSetupReady(setupError);
  const client = await iniciarComo("operadora");
  try {
    await dejarClave(client, CLAVE_SIN_CAMA);
    const programada = await capturarError(client, LLAMAR_RPC, [SOLICITUD, "programar", PROGRAMADA_PARA, null, null, null]);
    expect(programada).toBeUndefined();

    const error = await capturarError(client, ACTUALIZAR_FECHA, [SOLICITUD, "infinity"]);

    expect(error).toMatchObject({ code: "P0001", message: "programada_para_invalida" });
    const solicitud = await leerSolicitud(client);
    expect(solicitud.estado).toBe("programada");
    expect(new Date(solicitud.programada_para ?? "").toISOString()).toBe("2026-10-20T15:00:00.000Z");
  } finally {
    await client.query("ROLLBACK");
    client.release();
  }
});

test("leaves the rejected event immutable after the rejection", async () => {
  assertSetupReady(setupError);
  const client = await iniciarComo("operadora");
  try {
    await client.query(LLAMAR_RPC, [SOLICITUD, "rechazar", null, MOTIVO, OBSERVACION, true]);
    await comoAdmin(client, "DELETE FROM public.evento WHERE agregado_id = $1 AND tipo = 'rechazar'", [
      SOLICITUD,
    ]);

    expect((await leerEventos(client, "rechazar")).length).toBe(1);
  } finally {
    await client.query("ROLLBACK");
    client.release();
  }
});

test("programs the request with its scheduled time when the key needs no bed", async () => {
  assertSetupReady(setupError);
  const client = await iniciarComo("operadora");
  try {
    await dejarClave(client, CLAVE_SIN_CAMA);
    const error = await capturarError(client, LLAMAR_RPC, [SOLICITUD, "programar", PROGRAMADA_PARA, null, null, null]);

    expect(error).toBeUndefined();
    const solicitud = await leerSolicitud(client);
    expect(solicitud.estado).toBe("programada");
    expect(new Date(solicitud.programada_para ?? "").toISOString()).toBe("2026-10-20T15:00:00.000Z");
    const eventos = await leerEventos(client, "programar");
    expect(eventos.length).toBe(1);
    expect(eventos[0]).toMatchObject({ estado_anterior: "registrada", estado_nuevo: "programada" });
    expect(eventos[0]?.datos?.clave).toBe(CLAVE_SIN_CAMA);
    expect(typeof eventos[0]?.datos?.programada_para).toBe("string");
  } finally {
    await client.query("ROLLBACK");
    client.release();
  }
});

test("rejects programming a bed request without touching the row", async () => {
  assertSetupReady(setupError);
  const client = await iniciarComo("operadora");
  try {
    await dejarClave(client, CLAVE_CAMA);
    const error = await capturarError(client, LLAMAR_RPC, [SOLICITUD, "programar", PROGRAMADA_PARA, null, null, null]);

    expect(error).toMatchObject({ code: "P0001", message: "clave_no_programable" });
    expect((await leerSolicitud(client)).estado).toBe("registrada");
    expect(await leerEventos(client, "programar")).toEqual([]);
  } finally {
    await client.query("ROLLBACK");
    client.release();
  }
});

test("rejects programming without a scheduled time", async () => {
  assertSetupReady(setupError);
  const client = await iniciarComo("operadora");
  try {
    await dejarClave(client, CLAVE_SIN_CAMA);
    const error = await capturarError(client, LLAMAR_RPC, [SOLICITUD, "programar", null, null, null, null]);

    expect(error).toMatchObject({ code: "P0001", message: "programada_para_requerido" });
    expect((await leerSolicitud(client)).estado).toBe("registrada");
    expect(await leerEventos(client, "programar")).toEqual([]);
  } finally {
    await client.query("ROLLBACK");
    client.release();
  }
});

test("rejects programming with a non-finite scheduled time even through the RPC", async () => {
  assertSetupReady(setupError);
  const client = await iniciarComo("operadora");
  try {
    await dejarClave(client, CLAVE_SIN_CAMA);
    for (const fecha of ["infinity", "-infinity"]) {
      const error = await capturarError(client, LLAMAR_RPC, [SOLICITUD, "programar", fecha, null, null, null]);

      expect(error).toMatchObject({ code: "P0001", message: "programada_para_invalida" });
      expect((await leerSolicitud(client)).estado).toBe("registrada");
      expect(await leerEventos(client, "programar")).toEqual([]);
    }
  } finally {
    await client.query("ROLLBACK");
    client.release();
  }
});

test("sends a bed request to bed management with its key in the event", async () => {
  assertSetupReady(setupError);
  const client = await iniciarComo("operadora");
  try {
    await dejarClave(client, CLAVE_CAMA);
    const error = await capturarError(client, LLAMAR_RPC, [SOLICITUD, "evaluar", null, null, null, null]);

    expect(error).toBeUndefined();
    expect((await leerSolicitud(client)).estado).toBe("en_gestion_cama");
    expect(await leerEventos(client, "evaluar")).toEqual([
      {
        tipo: "evaluar",
        datos: { clave: CLAVE_CAMA },
        estado_anterior: "registrada",
        estado_nuevo: "en_gestion_cama",
        actor_id: fixtures.users.operadora,
      },
    ]);
  } finally {
    await client.query("ROLLBACK");
    client.release();
  }
});

test("refuses to send a request without bed to bed management", async () => {
  assertSetupReady(setupError);
  const client = await iniciarComo("operadora");
  try {
    await dejarClave(client, CLAVE_SIN_CAMA);
    const error = await capturarError(client, LLAMAR_RPC, [SOLICITUD, "evaluar", null, null, null, null]);

    expect(error).toMatchObject({ code: "P0001", message: "clave_no_evaluable" });
    expect((await leerSolicitud(client)).estado).toBe("registrada");
    expect(await leerEventos(client, "evaluar")).toEqual([]);
  } finally {
    await client.query("ROLLBACK");
    client.release();
  }
});

test.each(["gestor_cama", "tripulacion", "jefatura", "auditor", "admin"] as const)(
  "refuses the role %s without writing anything",
  async (rol) => {
    assertSetupReady(setupError);
    const client = await iniciarComo(rol);
    try {
      const error = await capturarError(client, LLAMAR_RPC, [SOLICITUD, "rechazar", null, MOTIVO, OBSERVACION, true]);

      expect(error).toMatchObject({ code: "42501" });
      expect((await leerSolicitud(client)).estado).toBe("registrada");
      expect(await leerEventos(client, "rechazar")).toEqual([]);
    } finally {
      await client.query("ROLLBACK");
      client.release();
    }
  },
);

test("refuses a request that is no longer registered", async () => {
  assertSetupReady(setupError);
  const client = await iniciarComo("operadora");
  try {
    await client.query(LLAMAR_RPC, [SOLICITUD, "rechazar", null, MOTIVO, OBSERVACION, true]);
    const error = await capturarError(client, LLAMAR_RPC, [SOLICITUD, "rechazar", null, MOTIVO, OBSERVACION, true]);

    expect(error).toMatchObject({ code: "P0001", message: "estado_invalido" });
    expect(await leerEventos(client, "rechazar")).toHaveLength(1);
  } finally {
    await client.query("ROLLBACK");
    client.release();
  }
});

test("refuses an action that the state machine does not list", async () => {
  assertSetupReady(setupError);
  const client = await iniciarComo("operadora");
  try {
    const error = await capturarError(client, LLAMAR_RPC, [SOLICITUD, "cerrar", null, null, null, null]);

    expect(error).toMatchObject({ code: "P0001", message: "accion_invalida" });
    expect((await leerSolicitud(client)).estado).toBe("registrada");
  } finally {
    await client.query("ROLLBACK");
    client.release();
  }
});

test("reports a request that does not exist", async () => {
  assertSetupReady(setupError);
  const client = await iniciarComo("operadora");
  try {
    const error = await capturarError(client, LLAMAR_RPC, [INEXISTENTE, "rechazar", null, MOTIVO, null, true]);

    expect(error).toMatchObject({ code: "P0002", message: "solicitud_no_encontrada" });
  } finally {
    await client.query("ROLLBACK");
    client.release();
  }
});