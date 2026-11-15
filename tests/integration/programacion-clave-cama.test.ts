import type { PoolClient } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { aplicarMigraciones, assertSetupReady, crearUsuariosSinteticos, fixtures, limpiar, pool } from "./_bootstrap";

// RF-25 / CU-06: la solicitud programada por `cama_confirmada` queda sin fecha; la operadora la fija y el despacho la exige.
type ErrorBd = { code?: string; message?: string };

const SOLICITUD = "00000000-0051-4000-8000-000000000001";
const FECHA = "2026-12-31T12:00:00.000Z";
const timestamp = "2026-01-01T12:30:00.000Z";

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

async function como(client: PoolClient, usuario: string, sql: string, values: unknown[] = []) {
  await client.query("SAVEPOINT programacion");
  try {
    await client.query("SET LOCAL ROLE authenticated");
    await client.query("SELECT set_config('request.jwt.claim.sub', $1, true)", [usuario]);
    const resultado = await client.query(sql, values);
    await client.query("RESET ROLE");
    await client.query("RELEASE SAVEPOINT programacion");
    return { rows: resultado.rows as Record<string, unknown>[], error: undefined as ErrorBd | undefined };
  } catch (error) {
    await client.query("ROLLBACK TO SAVEPOINT programacion");
    await client.query("RELEASE SAVEPOINT programacion");
    return { rows: [], error: error as ErrorBd };
  }
}

async function transaccion(prueba: (client: PoolClient, tipoMovil: number) => Promise<void>): Promise<void> {
  assertSetupReady(setupError);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const tipo = await client.query<{ id: number }>("SELECT id FROM public.tipo_movil WHERE codigo = 'ATS'");
    // `programada` sin fecha: el estado al que llega una clave con cama tras `cama_confirmada`.
    await client.query(
      `INSERT INTO public.solicitud_traslado
       (id, recibida_en, via_ingreso_id, operadora_id, clave_id, servicio_origen_id,
        paciente_id, destino_solicitado_id, tipo_movil_req_id, estado, creada_en)
       VALUES ($1, $2, 30001, $3, 30001, 30001, $4, 30001, $5, 'programada', $2)`,
      [SOLICITUD, timestamp, fixtures.users.operadora, fixtures.patientIds[0], tipo.rows[0].id],
    );
    await prueba(client, tipo.rows[0].id);
  } finally {
    await client.query("ROLLBACK");
    client.release();
  }
}

const fijar = (client: PoolClient, usuario: string, fecha: string | null = FECHA) =>
  como(client, usuario, "SELECT public.fijar_programacion($1, $2::timestamptz) AS fecha", [SOLICITUD, fecha]);

const leer = async (client: PoolClient) =>
  (await client.query("SELECT estado, programada_para FROM public.solicitud_traslado WHERE id = $1", [SOLICITUD]))
    .rows[0];

describe("fecha de programación de una solicitud programada (RF-25, CU-06)", () => {
  it("la operadora fija la fecha sin mover el estado y queda un evento", () =>
    transaccion(async (client) => {
      const respuesta = await fijar(client, fixtures.users.operadora);
      expect(respuesta.error).toBeUndefined();
      expect(await leer(client)).toMatchObject({ estado: "programada", programada_para: new Date(FECHA) });
      const eventos = await client.query(
        "SELECT tipo, datos FROM public.evento WHERE agregado_id = $1 AND tipo = 'fijar_programacion'",
        [SOLICITUD],
      );
      expect(eventos.rows).toEqual([{ tipo: "fijar_programacion", datos: { programada_para: FECHA.replace(".000Z", "+00:00") } }]);
    }));

  it("no sobrescribe una fecha ya fijada ni sirve fuera de programada", () =>
    transaccion(async (client) => {
      await fijar(client, fixtures.users.operadora);
      expect((await fijar(client, fixtures.users.operadora)).error).toMatchObject({
        code: "P0001",
        message: "estado_invalido",
      });
      const registrada = "00000000-0051-4000-8000-000000000003";
      const tipo = await client.query<{ id: number }>("SELECT id FROM public.tipo_movil WHERE codigo = 'ATS'");
      await client.query(
        `INSERT INTO public.solicitud_traslado
         (id, recibida_en, via_ingreso_id, operadora_id, clave_id, servicio_origen_id,
          paciente_id, destino_solicitado_id, tipo_movil_req_id, estado, creada_en)
         VALUES ($1, $2, 30001, $3, 30001, 30001, $4, 30001, $5, 'registrada', $2)`,
        [registrada, timestamp, fixtures.users.operadora, fixtures.patientIds[1], tipo.rows[0].id],
      );
      const fueraDeProgramada = await como(
        client,
        fixtures.users.operadora,
        "SELECT public.fijar_programacion($1, $2::timestamptz)",
        [registrada, FECHA],
      );
      expect(fueraDeProgramada.error).toMatchObject({ message: "estado_invalido" });
    }));

  it("exige una fecha válida", () =>
    transaccion(async (client) => {
      expect((await fijar(client, fixtures.users.operadora, null)).error).toMatchObject({
        message: "programada_para_requerido",
      });
      expect((await fijar(client, fixtures.users.operadora, "infinity")).error).toMatchObject({
        message: "programada_para_invalida",
      });
    }));

  it.each(["tripulacion", "gestor_cama", "jefatura"] as const)("rechaza a %s", (rol) =>
    transaccion(async (client) => {
      expect((await fijar(client, fixtures.users[rol])).error).toMatchObject({
        code: "42501",
        message: "rol_no_autorizado",
      });
      expect((await leer(client)).programada_para).toBeNull();
    }));

  it("el despacho exige la fecha y funciona cuando ya está fijada", () =>
    transaccion(async (client, tipoMovil) => {
      await client.query("INSERT INTO public.base (id, codigo, nombre, vigente) VALUES (30511, 'B51', 'Base KIN-025', true)");
      await client.query(
        "INSERT INTO public.movil (id, numero, tipo_movil_id, base_id, estado) VALUES (30512, 'K51-1', $1, 30511, 'disponible')",
        [tipoMovil],
      );
      const conductor = "00000000-0051-4000-8000-000000000002";
      await client.query(
        `INSERT INTO public.usuario (id, rol_id, nombre_visible, cargo, activo, creado_en)
         VALUES ($1, 3, 'Conductor sintético KIN-025', 'Personal sintético', true, $2)`,
        [conductor, timestamp],
      );
      const tripulacion = JSON.stringify([
        { usuario_id: fixtures.users.tripulacion, funcion: "tango" },
        { usuario_id: conductor, funcion: "charly" },
      ]);
      const sinFecha = await como(
        client,
        fixtures.users.operadora,
        "SELECT * FROM public.despachar_solicitud($1, 30512::smallint, $2::jsonb)",
        [SOLICITUD, tripulacion],
      );
      expect(sinFecha.error).toMatchObject({ code: "P0001", message: "programacion_requerida" });
      expect((await leer(client)).estado).toBe("programada");
    }));
});
