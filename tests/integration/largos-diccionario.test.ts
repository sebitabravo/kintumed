import { afterAll, beforeAll, expect, test } from "vitest";
import { aplicarMigraciones, assertSetupReady, pool } from "./_bootstrap";

const LARGOS = [
  ["atencion_traslado", "estado", 20],
  ["auditoria_acceso", "accion", 30],
  ["auditoria_acceso", "resultado", 10],
  ["base", "codigo", 10],
  ["base", "nombre", 60],
  ["clave_traslado", "descripcion", 80],
  ["clave_traslado", "tipo", 15],
  ["dispositivo", "etiqueta", 40],
  ["documento_tipo", "nombre", 60],
  ["entrega_paciente", "receptor_cargo", 60],
  ["entrega_paciente", "receptor_nombre", 80],
  ["evento", "agregado", 20],
  ["evento", "estado_anterior", 20],
  ["evento", "estado_nuevo", 20],
  ["evento", "origen", 10],
  ["evento", "tipo", 40],
  ["exportacion_estadistica", "formato", 4],
  ["intento_cama", "receptor_cargo", 60],
  ["intento_cama", "resultado", 15],
  ["motivo_suspension", "nombre", 30],
  ["movil", "estado", 20],
  ["movil", "numero", 10],
  ["paciente", "codigo_sintetico", 12],
  ["paciente", "prevision", 20],
  ["recinto", "codigo", 12],
  ["recinto", "comuna", 60],
  ["recinto", "nombre", 120],
  ["recinto", "tipo", 30],
  ["requerimiento", "categoria", 15],
  ["requerimiento", "codigo", 10],
  ["requerimiento", "nombre", 60],
  ["rol", "codigo", 30],
  ["rol", "nombre", 60],
  ["servicio", "anexo", 10],
  ["servicio", "nombre", 80],
  ["solicitud_requerimiento", "detalle", 40],
  ["solicitud_traslado", "estado", 20],
  ["solicitud_traslado", "sala_cama_origen", 20],
  ["solicitud_traslado", "servicio_sala_cama_destino", 80],
  ["solicitud_traslado", "solicitante_cargo", 60],
  ["tipo_hito", "codigo", 15],
  ["tipo_incidente", "nombre", 40],
  ["tipo_movil", "nombre", 40],
  ["tripulante_atencion", "funcion", 10],
  ["usuario", "cargo", 60],
  ["usuario", "nombre_visible", 80],
  ["via_ingreso", "nombre", 30],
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

test("every dictionary length is enforced by a named CHECK", async () => {
  assertSetupReady(setupError);
  const missing: string[] = [];

  for (const [tabla, columna, largo] of LARGOS) {
    const { rows } = await pool.query<{ conname: string; definition: string }>(
      `SELECT conname, pg_get_constraintdef(oid) AS definition
       FROM pg_constraint
       WHERE contype = 'c' AND conrelid = $1::regclass`,
      [`public.${tabla}`],
    );
    const name = `${tabla}_${columna}_largo`;
    const definition = rows.find((constraint) => constraint.conname === name)?.definition;
    const expected = `char_length(${columna}) <= ${largo}`;

    if (!definition?.includes(expected)) missing.push(`${name}: ${expected}`);
  }

  expect(missing).toEqual([]);
});

test("a value longer than the dictionary limit is rejected", async () => {
  assertSetupReady(setupError);
  const client = await pool.connect();
  let code: string | undefined;

  try {
    await client.query("BEGIN");
    try {
      await client.query(
        "INSERT INTO public.base (id, codigo, nombre) VALUES ($1, $2, $3)",
        [30002, "B-KIN004-XY", "Base sintética de prueba"],
      );
    } catch (error) {
      code = (error as { code?: string }).code;
    }
    expect(code).toBe("23514");
  } finally {
    await client.query("ROLLBACK");
    client.release();
  }
});

test("auditoria_acceso.recurso keeps no length limit", async () => {
  assertSetupReady(setupError);
  const client = await pool.connect();

  try {
    await client.query("BEGIN");
    const result = await client.query(
      `INSERT INTO public.auditoria_acceso (accion, recurso, resultado, ocurrido_en)
       VALUES ($1, $2, $3, $4)`,
      ["lectura", `cuenta:${"a".repeat(64)}`, "correcto", "2026-01-01T12:00:00.000Z"],
    );
    expect(result.rowCount).toBe(1);
  } finally {
    await client.query("ROLLBACK");
    client.release();
  }
});
