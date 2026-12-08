import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "vitest";
import type { PoolClient, QueryResult, QueryResultRow } from "pg";
import { USER_ROLES, type UserRole } from "../../src/db/enums";
import {
  aplicarMigraciones,
  assertSetupReady,
  crearUsuariosSinteticos,
  fixtures,
  limpiar,
  pool,
} from "./_bootstrap";

const timestamp = "2026-01-01T12:00:00.000Z";
const ids = {
  extraRequest: "00000000-0000-4000-8000-000000000301",
  extraRequestAlt: "00000000-0000-4000-8000-000000000302",
  extraAttention: "00000000-0000-4000-8000-000000000303",
  otherCrew: "00000000-0000-4000-8000-000000000702",
  otherCrewEvent: "00000000-0000-4000-8000-000000000407",
  events: [
    "00000000-0000-4000-8000-000000000401",
    "00000000-0000-4000-8000-000000000402",
    "00000000-0000-4000-8000-000000000403",
    "00000000-0000-4000-8000-000000000404",
    "00000000-0000-4000-8000-000000000405",
    "00000000-0000-4000-8000-000000000406",
  ],
  audit: 90001,
  export: "00000000-0000-4000-8000-000000000501",
  device: "00000000-0000-4000-8000-000000000601",
  inactive: "00000000-0000-4000-8000-000000000701",
} as const;

type CatalogFixture = {
  table: string;
  insert: string;
  values: unknown[];
  key: number;
  readKey?: number;
  update: string;
  updateValues: unknown[];
  readUpdated: string;
  expectedUpdated: unknown;
};

const catalogs: CatalogFixture[] = [
  {
    table: "rol",
    insert: "INSERT INTO public.rol (id, codigo, nombre, descripcion) VALUES ($1, $2, $3, $4)",
    values: [301, "kin004-test-role", "Rol de prueba", null],
    key: 301,
    readKey: 1,
    update: "UPDATE public.rol SET nombre = $2 WHERE id = $1",
    updateValues: [301, "Rol actualizado KIN-004"],
    readUpdated: "SELECT nombre FROM public.rol WHERE id = $1",
    expectedUpdated: "Rol actualizado KIN-004",
  },
  {
    table: "tipo_movil",
    insert: "INSERT INTO public.tipo_movil (id, codigo, nombre, dotacion_minima) VALUES ($1, $2, $3, $4)",
    values: [301, "KIN004-TEST", "Móvil de prueba", "2"],
    key: 301,
    update: "UPDATE public.tipo_movil SET nombre = $2 WHERE id = $1",
    updateValues: [301, "Móvil actualizado KIN-004"],
    readUpdated: "SELECT nombre FROM public.tipo_movil WHERE id = $1",
    expectedUpdated: "Móvil actualizado KIN-004",
  },
  {
    table: "tipo_hito",
    insert: "INSERT INTO public.tipo_hito (id, codigo, orden) VALUES ($1, $2, $3)",
    values: [301, "KIN004-TEST", 301],
    key: 301,
    update: "UPDATE public.tipo_hito SET orden = $2 WHERE id = $1",
    updateValues: [301, 302],
    readUpdated: "SELECT orden FROM public.tipo_hito WHERE id = $1",
    expectedUpdated: 302,
  },
  {
    table: "clave_traslado",
    insert: `INSERT INTO public.clave_traslado
      (id, descripcion, tipo, requiere_cama, vigente)
      VALUES ($1, $2, 'destino', FALSE, TRUE)`,
    values: [301, "Clave de prueba KIN-004"],
    key: 301,
    update: "UPDATE public.clave_traslado SET descripcion = $2 WHERE id = $1",
    updateValues: [301, "Clave actualizada KIN-004"],
    readUpdated: "SELECT descripcion FROM public.clave_traslado WHERE id = $1",
    expectedUpdated: "Clave actualizada KIN-004",
  },
  {
    table: "base",
    insert: "INSERT INTO public.base (id, codigo, nombre) VALUES ($1, $2, $3)",
    values: [301, "B-KIN004-T", "Base de prueba KIN-004"],
    key: 301,
    update: "UPDATE public.base SET nombre = $2 WHERE id = $1",
    updateValues: [301, "Base actualizada KIN-004"],
    readUpdated: "SELECT nombre FROM public.base WHERE id = $1",
    expectedUpdated: "Base actualizada KIN-004",
  },
  {
    table: "recinto",
    insert: `INSERT INTO public.recinto (id, codigo, nombre, tipo, comuna)
      VALUES ($1, $2, $3, 'hospital', 'Comuna de prueba')`,
    values: [301, "R-KIN004-T", "Recinto de prueba KIN-004"],
    key: 301,
    update: "UPDATE public.recinto SET nombre = $2 WHERE id = $1",
    updateValues: [301, "Recinto actualizado KIN-004"],
    readUpdated: "SELECT nombre FROM public.recinto WHERE id = $1",
    expectedUpdated: "Recinto actualizado KIN-004",
  },
  {
    table: "via_ingreso",
    insert: "INSERT INTO public.via_ingreso (id, nombre) VALUES ($1, $2)",
    values: [301, "Vía de prueba KIN-004"],
    key: 301,
    update: "UPDATE public.via_ingreso SET nombre = $2 WHERE id = $1",
    updateValues: [301, "Vía actualizada KIN-004"],
    readUpdated: "SELECT nombre FROM public.via_ingreso WHERE id = $1",
    expectedUpdated: "Vía actualizada KIN-004",
  },
  {
    table: "motivo_suspension",
    insert: "INSERT INTO public.motivo_suspension (id, nombre) VALUES ($1, $2)",
    values: [301, "Motivo de prueba KIN-004"],
    key: 301,
    update: "UPDATE public.motivo_suspension SET nombre = $2 WHERE id = $1",
    updateValues: [301, "Motivo actualizado KIN-004"],
    readUpdated: "SELECT nombre FROM public.motivo_suspension WHERE id = $1",
    expectedUpdated: "Motivo actualizado KIN-004",
  },
  {
    table: "requerimiento",
    insert: "INSERT INTO public.requerimiento (id, codigo, nombre, categoria) VALUES ($1, $2, $3, $4)",
    values: [301, "K4-REQ-T", "Requerimiento de prueba", "sintética"],
    key: 301,
    update: "UPDATE public.requerimiento SET nombre = $2 WHERE id = $1",
    updateValues: [301, "Requerimiento actualizado KIN-004"],
    readUpdated: "SELECT nombre FROM public.requerimiento WHERE id = $1",
    expectedUpdated: "Requerimiento actualizado KIN-004",
  },
  {
    table: "documento_tipo",
    insert: "INSERT INTO public.documento_tipo (id, nombre) VALUES ($1, $2)",
    values: [301, "Documento de prueba KIN-004"],
    key: 301,
    update: "UPDATE public.documento_tipo SET nombre = $2 WHERE id = $1",
    updateValues: [301, "Documento actualizado KIN-004"],
    readUpdated: "SELECT nombre FROM public.documento_tipo WHERE id = $1",
    expectedUpdated: "Documento actualizado KIN-004",
  },
  {
    table: "tipo_incidente",
    insert: "INSERT INTO public.tipo_incidente (id, nombre, impide_continuar_def) VALUES ($1, $2, FALSE)",
    values: [301, "Incidente de prueba KIN-004"],
    key: 301,
    update: "UPDATE public.tipo_incidente SET nombre = $2 WHERE id = $1",
    updateValues: [301, "Incidente actualizado KIN-004"],
    readUpdated: "SELECT nombre FROM public.tipo_incidente WHERE id = $1",
    expectedUpdated: "Incidente actualizado KIN-004",
  },
  {
    table: "servicio",
    insert: "INSERT INTO public.servicio (id, recinto_id, nombre, anexo) VALUES ($1, $2, $3, NULL)",
    values: [301, 30001, "Servicio de prueba KIN-004"],
    key: 301,
    update: "UPDATE public.servicio SET nombre = $2 WHERE id = $1",
    updateValues: [301, "Servicio actualizado KIN-004"],
    readUpdated: "SELECT nombre FROM public.servicio WHERE id = $1",
    expectedUpdated: "Servicio actualizado KIN-004",
  },
  {
    table: "movil",
    insert: `INSERT INTO public.movil (id, numero, tipo_movil_id, base_id, estado)
      VALUES ($1, $2, $3, $4, 'disponible')`,
    values: [301, "K4-T-301", 30001, 30001],
    key: 301,
    update: "UPDATE public.movil SET numero = $2 WHERE id = $1",
    updateValues: [301, "K4-UP-301"],
    readUpdated: "SELECT numero FROM public.movil WHERE id = $1",
    expectedUpdated: "K4-UP-301",
  },
];

let setupError: unknown;
let client: PoolClient | undefined;

beforeAll(async () => {
  try {
    await aplicarMigraciones();
    await crearUsuariosSinteticos();
  } catch (error) {
    setupError = error;
  }
});

beforeEach(async () => {
  assertSetupReady(setupError);
  client = await pool.connect();
  await client.query("BEGIN");
  await seedPolicyFixtures(client);
});

afterEach(async () => {
  if (!client) return;
  try {
    await client.query("ROLLBACK");
  } finally {
    client.release();
    client = undefined;
  }
});

afterAll(async () => {
  try {
    await limpiar();
  } finally {
    await pool.end();
  }
});

async function seedPolicyFixtures(db: PoolClient): Promise<void> {
  await db.query("INSERT INTO public.tipo_hito (id, codigo, orden) VALUES (30002, 'KIN004-SALIDA', 2)");
  await db.query("INSERT INTO public.documento_tipo (id, nombre) VALUES (30002, 'Documento auxiliar KIN-004')");
  await db.query(
    `INSERT INTO public.requerimiento (id, codigo, nombre, categoria)
     VALUES (30002, 'K4-REQ-A', 'Requerimiento auxiliar', 'sintética')`,
  );
  await db.query(
    `INSERT INTO public.usuario (id, rol_id, nombre_visible, cargo, base_id, activo, creado_en)
     VALUES ($1, 3, 'Usuario sintético tripulación adicional', 'Personal de prueba', 30001, TRUE, $2)`,
    [ids.otherCrew, timestamp],
  );
  const patientId = fixtures.patientIds[2];
  const requestId = ids.extraRequest;
  await db.query(
    `INSERT INTO public.solicitud_traslado
      (id, folio, recibida_en, via_ingreso_id, operadora_id, clave_id, servicio_origen_id,
       paciente_id, destino_solicitado_id, tipo_movil_req_id, estado, observaciones, creada_en)
     VALUES ($1, 4301, $2, 30001, $3, 30001, 30001, $4, 30001, 30001, 'en_gestion_cama', 'Fixture sintético KIN-004', $2)`,
    [requestId, timestamp, fixtures.users.gestor_cama, patientId],
  );
  await db.query(
    `INSERT INTO public.solicitud_traslado
      (id, folio, recibida_en, via_ingreso_id, operadora_id, clave_id, servicio_origen_id,
       paciente_id, destino_solicitado_id, tipo_movil_req_id, estado, motivo_suspension_id, observaciones, creada_en)
     VALUES ($1, 4302, $2, 30001, $3, 30001, 30001, $4, 30001, 30001, 'en_gestion_cama', 30001, 'Fixture sintético KIN-004', $2)`,
    [ids.extraRequestAlt, timestamp, fixtures.users.gestor_cama, patientId],
  );
  await db.query(
    `INSERT INTO public.atencion_traslado
      (id, solicitud_id, numero_fat, movil_id, despachador_id, estado)
     VALUES ($1, $2, 4302, 30001, $3, 'despachada')`,
    [ids.extraAttention, ids.extraRequestAlt, fixtures.users.gestor_cama],
  );
  await db.query(
    `INSERT INTO public.solicitud_requerimiento (solicitud_id, requerimiento_id, detalle)
     VALUES ($1, 30001, 'Detalle sintético de prueba'), ($2, 30001, 'Detalle sintético sin asignación')`,
    [fixtures.requestIds[0], fixtures.requestIds[1]],
  );
  await db.query(
    `INSERT INTO public.intento_cama
      (id, solicitud_id, recinto_id, consultado_en, receptor_cargo, resultado, gestor_id)
     VALUES ('00000000-0000-4000-8000-000000000801', $1, 30001, $2, 'Cargo sintético', 'aceptada', $3)`,
    [fixtures.requestIds[0], timestamp, fixtures.users.gestor_cama],
  );
  await db.query(
    `INSERT INTO public.documento_atencion (atencion_id, documento_tipo_id)
     VALUES ($1, 30001), ($2, 30001)`,
    [fixtures.attentionIds[0], fixtures.attentionIds[1]],
  );
  await db.query(
    `INSERT INTO public.tripulante_atencion (atencion_id, usuario_id, funcion)
     VALUES ($1, $2, 'charly')`,
    [fixtures.attentionIds[1], ids.otherCrew],
  );
  for (const role of USER_ROLES) {
    const index = USER_ROLES.indexOf(role);
    await db.query(
      `INSERT INTO public.evento
        (id, agregado, agregado_id, tipo, actor_id, origen, ocurrido_en, recibido_en)
       VALUES ($1, 'solicitud_traslado', $2, 'fixture', $3, 'sistema', $4, $4)`,
      [ids.events[index], fixtures.requestIds[0], fixtures.users[role], timestamp],
    );
    await db.query(
      `INSERT INTO public.dispositivo (id, usuario_id, etiqueta)
       VALUES ($1, $2, $3)`,
      [deviceId(role), fixtures.users[role], `Dispositivo sintético ${role}`],
    );
  }
  await db.query(
    `INSERT INTO public.evento
      (id, agregado, agregado_id, tipo, actor_id, origen, ocurrido_en, recibido_en)
     VALUES ($1, 'solicitud_traslado', $2, 'fixture', $3, 'sistema', $4, $4)`,
    [ids.otherCrewEvent, fixtures.requestIds[0], ids.otherCrew, timestamp],
  );
  await db.query(
    `INSERT INTO public.hito_atencion
      (id, atencion_id, tipo_hito_id, ocurrido_en, registrado_por, evento_id)
     VALUES ('00000000-0000-4000-8000-000000000901', $1, 30001, $2, $3, $4)`,
    [fixtures.attentionIds[0], timestamp, fixtures.users.tripulacion, ids.events[2]],
  );
  await db.query(
    `INSERT INTO public.control_signos (id, atencion_id, medido_en, fc, sat, registrado_por)
     VALUES ('00000000-0000-4000-8000-000000000902', $1, $2, 80, 98, $3)`,
    [fixtures.attentionIds[0], timestamp, fixtures.users.tripulacion],
  );
  await db.query(
    `INSERT INTO public.incidente
      (id, atencion_id, tipo_incidente_id, ocurrido_en, descripcion, impide_continuar)
     VALUES ('00000000-0000-4000-8000-000000000903', $1, 30001, $2, 'Incidente sintético', FALSE)`,
    [fixtures.attentionIds[0], timestamp],
  );
  await db.query(
    `INSERT INTO public.entrega_paciente
      (id, atencion_id, recinto_id, receptor_nombre, receptor_cargo, entregado_en, conforme)
     VALUES ('00000000-0000-4000-8000-000000000904', $1, 30001, 'Receptor sintético', 'Cargo sintético', $2, TRUE)`,
    [fixtures.attentionIds[1], timestamp],
  );
  await db.query(
    `INSERT INTO public.auditoria_acceso (id, usuario_id, accion, recurso, resultado, ocurrido_en)
     OVERRIDING SYSTEM VALUE VALUES ($1, $2, 'lectura', 'fixture', 'correcto', $3)`,
    [ids.audit, fixtures.users.operadora, timestamp],
  );
  await db.query(
    `INSERT INTO public.exportacion_estadistica
      (id, desde, hasta, formato, filas, hash_sha256, generado_por, generado_en)
     VALUES ($1, '2026-01-01', '2026-01-01', 'csv', 1, 'kin004-test-hash', $2, $3)`,
    [ids.export, fixtures.users.jefatura, timestamp],
  );
}

function deviceId(role: UserRole): string {
  return ids.device.replace("601", String(610 + USER_ROLES.indexOf(role)));
}

function activeClient(): PoolClient {
  if (!client) throw new Error("No hay transacción de prueba activa.");
  return client;
}

async function asRole<T>(role: UserRole, action: (db: PoolClient) => Promise<T>): Promise<T> {
  const db = activeClient();
  await setRole(db, role);
  return action(db);
}

async function setRole(db: PoolClient, role: UserRole): Promise<void> {
  await setIdentity(db, fixtures.users[role]);
}

async function setIdentity(db: PoolClient, userId: string): Promise<void> {
  await db.query("RESET ROLE");
  await db.query("SET LOCAL ROLE authenticated");
  await db.query("SELECT set_config('request.jwt.claim.sub', $1, true)", [userId]);
  const identity = await db.query<{ current_user: string; user_id: string }>(
    "SELECT current_user, auth.uid()::text AS user_id",
  );
  expect(identity.rows[0]).toEqual({ current_user: "authenticated", user_id: userId });
}

async function expectDenied(
  db: PoolClient,
  statement: string,
  values: unknown[] = [],
  label = "Expected PostgreSQL authorization denial",
): Promise<void> {
  await db.query("SAVEPOINT expected_denial");
  let code: string | undefined;
  try {
    await db.query(statement, values);
  } catch (error) {
    code = (error as { code?: string }).code;
  }
  await db.query("ROLLBACK TO SAVEPOINT expected_denial");
  await db.query("RELEASE SAVEPOINT expected_denial");
  expect(code, label).toBe("42501");
}

async function expectZeroRows<T extends QueryResultRow>(
  result: QueryResult<T>,
  label = "Expected no visible or affected rows",
): Promise<void> {
  expect(result.rowCount, label).toBe(0);
}

async function expectOneRow(
  db: PoolClient,
  query: string,
  values: unknown[],
  label: string,
): Promise<void> {
  const result = await db.query(query, values);
  expect(result.rowCount, label).toBe(1);
}

async function privilegedRows<T extends QueryResultRow>(
  db: PoolClient,
  query: string,
  values: unknown[] = [],
): Promise<QueryResult<T>> {
  await db.query("RESET ROLE");
  const identity = await db.query<{ current_user: string }>("SELECT current_user");
  expect(identity.rows[0]?.current_user).toBe("postgres");
  return db.query<T>(query, values);
}

async function expectHiddenExistingRow(
  userId: string,
  selectQuery: string,
  selectValues: unknown[],
  baselineQuery: string,
  baselineValues: unknown[],
  label: string,
): Promise<void> {
  const db = activeClient();
  const before = await privilegedRows(db, baselineQuery, baselineValues);
  expect(before.rowCount, `${label} exists in privileged fixture`).toBe(1);
  await setIdentity(db, userId);
  await expectZeroRows(await db.query(selectQuery, selectValues), `${label} is filtered for this identity`);
  const after = await privilegedRows(db, baselineQuery, baselineValues);
  expect(after.rows, `${label} unchanged after filtered SELECT`).toEqual(before.rows);
}

async function expectZeroRowsUnchanged(
  role: UserRole,
  statement: string,
  values: unknown[],
  snapshotQuery: string,
  snapshotValues: unknown[],
  label: string,
): Promise<void> {
  const db = activeClient();
  const before = await privilegedRows(db, snapshotQuery, snapshotValues);
  expect(before.rowCount, `${label} exists in privileged fixture`).toBe(1);
  await setRole(db, role);
  // Denegación válida: RLS filtra la fila (0 filas) o el privilegio fue revocado (42501, p. ej. DELETE en catálogos, CU-14).
  await db.query("SAVEPOINT denegada");
  let resultado: QueryResult<QueryResultRow>;
  try {
    resultado = await db.query(statement, values);
    await db.query("RELEASE SAVEPOINT denegada");
  } catch (error) {
    if ((error as { code?: string }).code !== "42501") throw error;
    await db.query("ROLLBACK TO SAVEPOINT denegada");
    resultado = { rowCount: 0, rows: [] } as unknown as QueryResult<QueryResultRow>;
  }
  await expectZeroRows(resultado, `${label} must be filtered by RLS or denied`);
  const after = await privilegedRows(db, snapshotQuery, snapshotValues);
  expect(after.rows, `${label} unchanged after denied write`).toEqual(before.rows);
}

async function expectErrorUnchanged(
  role: UserRole,
  statement: string,
  values: unknown[],
  snapshotQuery: string,
  snapshotValues: unknown[],
  code: string,
  label: string,
): Promise<void> {
  const db = activeClient();
  const before = await privilegedRows(db, snapshotQuery, snapshotValues);
  expect(before.rowCount, `${label} exists in privileged fixture`).toBe(1);
  await setRole(db, role);
  await expectPgCode(db, statement, values, code, label);
  const after = await privilegedRows(db, snapshotQuery, snapshotValues);
  expect(after.rows, `${label} unchanged after PostgreSQL rejection`).toEqual(before.rows);
}

async function expectPgCode(
  db: PoolClient,
  statement: string,
  values: unknown[],
  code: string,
  label: string,
): Promise<void> {
  await db.query("SAVEPOINT expected_database_error");
  let actualCode: string | undefined;
  try {
    await db.query(statement, values);
  } catch (error) {
    actualCode = (error as { code?: string }).code;
  }
  await db.query("ROLLBACK TO SAVEPOINT expected_database_error");
  await db.query("RELEASE SAVEPOINT expected_database_error");
  expect(actualCode, label).toBe(code);
}

describe("RLS positive matrix: declared policies have allowed paths", () => {
  test("C2 applies the intended request-update privileges and policies", async () => {
    const db = activeClient();
    const privileges = await privilegedRows<{
      estado: boolean;
      programada_para: boolean;
      motivo_suspension_id: boolean;
      clave_final_id: boolean;
      destino_final_id: boolean;
      servicio_sala_cama_destino: boolean;
      observaciones: boolean;
    }>(
      db,
      `SELECT
         has_column_privilege('authenticated', 'public.solicitud_traslado', 'estado', 'UPDATE') AS estado,
         has_column_privilege('authenticated', 'public.solicitud_traslado', 'programada_para', 'UPDATE') AS programada_para,
         has_column_privilege('authenticated', 'public.solicitud_traslado', 'motivo_suspension_id', 'UPDATE') AS motivo_suspension_id,
         has_column_privilege('authenticated', 'public.solicitud_traslado', 'clave_final_id', 'UPDATE') AS clave_final_id,
         has_column_privilege('authenticated', 'public.solicitud_traslado', 'destino_final_id', 'UPDATE') AS destino_final_id,
         has_column_privilege('authenticated', 'public.solicitud_traslado', 'servicio_sala_cama_destino', 'UPDATE') AS servicio_sala_cama_destino,
         has_column_privilege('authenticated', 'public.solicitud_traslado', 'observaciones', 'UPDATE') AS observaciones`,
    );
    expect(privileges.rows[0]).toEqual({
      estado: true,
      programada_para: true,
      motivo_suspension_id: true,
      clave_final_id: true,
      destino_final_id: true,
      servicio_sala_cama_destino: true,
      observaciones: false,
    });

    const policies = await privilegedRows<{ policyname: string }>(
      db,
      `SELECT policyname FROM pg_policies
       WHERE schemaname = 'public'
       AND tablename IN ('paciente', 'solicitud_requerimiento', 'tripulante_atencion')
       AND cmd = 'INSERT' ORDER BY policyname`,
    );
    // D-67: tripulante_atencion ya no tiene política de INSERT; SP 2.1 lo escribe solo despachar_solicitud.
    expect(policies.rows).toEqual([
      { policyname: "paciente_insert" },
      { policyname: "solicitud_requerimiento_insert" },
    ]);
  });

  test("operadora can add requirements only to requests she created (SP 1.1)", async () => {
    await asRole("operadora", async (db) => {
      const inserted = await db.query(
        `INSERT INTO public.solicitud_requerimiento (solicitud_id, requerimiento_id, detalle)
         VALUES ($1, 30002, 'Requerimiento autorizado por SP 1.1')`,
        [fixtures.requestIds[0]],
      );
      expect(inserted.rowCount).toBe(1);
      await expectDenied(
        db,
        `INSERT INTO public.solicitud_requerimiento (solicitud_id, requerimiento_id, detalle)
         VALUES ($1, 30002, 'Requerimiento de solicitud ajena')`,
        [ids.extraRequest],
        "operadora INSERT requirement on request not created by her (SP 1.1)",
      );
    });
  });

  test("operadora can insert only synthetic patients (SP 1.1)", async () => {
    await asRole("operadora", async (db) => {
      const role = await db.query<{ role: string }>("SELECT public.rol_actual() AS role");
      expect(role.rows[0]?.role).toBe("operadora");
      const inserted = await db.query(
        `INSERT INTO public.paciente (id, codigo_sintetico, es_sintetico, prevision, edad)
         VALUES ('00000000-0000-4000-8000-000000000990', 'PAC-0090', TRUE, 'sintética', 40)`,
      );
      expect(inserted.rowCount).toBe(1);
      await expectDenied(
        db,
        `INSERT INTO public.paciente (id, codigo_sintetico, es_sintetico, prevision, edad)
         VALUES ('00000000-0000-4000-8000-000000000991', 'PAC-0091', FALSE, 'sintética', 40)`,
        [],
        "operadora INSERT paciente with es_sintetico = false (SP 1.1)",
      );
    });
    const saved = await privilegedRows<{ codigo_sintetico: string; es_sintetico: boolean }>(
      activeClient(),
      "SELECT codigo_sintetico, es_sintetico FROM public.paciente WHERE id = $1",
      ["00000000-0000-4000-8000-000000000990"],
    );
    expect(saved.rows[0]).toEqual({ codigo_sintetico: "PAC-0090", es_sintetico: true });
  });

  test.each(["gestor_cama", "tripulacion"] as const)(
    "%s cannot insert patients through SP 1.1",
    async (role) => {
      await asRole(role, async (db) => {
        await expectDenied(
          db,
          `INSERT INTO public.paciente (id, codigo_sintetico, es_sintetico, prevision, edad)
           VALUES ('00000000-0000-4000-8000-000000000992', 'PAC-0092', TRUE, 'sintética', 40)`,
          [],
          `${role} INSERT paciente (SP 1.1)`,
        );
      });
    },
  );

  // D-67: la operadora ya no escribe tripulación directamente; SP 2.1 pasa por despachar_solicitud.
  test("operadora cannot assign crew directly: SP 2.1 goes through despachar_solicitud (D-67)", async () => {
    await asRole("operadora", async (db) => {
      await expectDenied(
        db,
        `INSERT INTO public.tripulante_atencion (atencion_id, usuario_id, funcion)
         VALUES ($1, $2, 'charly')`,
        [fixtures.attentionIds[0], ids.otherCrew],
        "operadora INSERT crew on her own attention (D-67)",
      );
      await expectDenied(
        db,
        `INSERT INTO public.tripulante_atencion (atencion_id, usuario_id, funcion)
         VALUES ($1, $2, 'charly')`,
        [ids.extraAttention, ids.otherCrew],
        "operadora INSERT crew on an attention she did not dispatch (D-67)",
      );
    });
  });

  test("gestor_cama can set destination details only during bed evaluation (CU-05/SP 1.3)", async () => {
    await asRole("gestor_cama", async (db) => {
      const updated = await db.query(
        `UPDATE public.solicitud_traslado
         SET destino_final_id = 30001, servicio_sala_cama_destino = 'Cama sintética 42'
         WHERE id = $1`,
        [ids.extraRequest],
      );
      expect(updated.rowCount).toBe(1);
    });
    await expectZeroRowsUnchanged(
      "gestor_cama",
      "UPDATE public.solicitud_traslado SET destino_final_id = 30001 WHERE id = $1",
      [fixtures.requestIds[0]],
      "SELECT to_jsonb(s) AS row_value FROM public.solicitud_traslado AS s WHERE id = $1",
      [fixtures.requestIds[0]],
      "gestor_cama changes destination outside en_gestion_cama (CU-05/SP 1.3)",
    );
  });

  test.each([
    { requestId: ids.extraRequest, nextState: "programada" },
    { requestId: ids.extraRequestAlt, nextState: "suspendida" },
  ] as const)(
    "gestor_cama can transition en_gestion_cama to $nextState only (CU-05)",
    async ({ requestId, nextState }) => {
      await asRole("gestor_cama", async (db) => {
        if (nextState === "programada") {
          // La guarda de BD (KIN-009) exige una cama aceptada; el INSERT directo es solo de owner (D-47).
          await db.query("RESET ROLE");
          await db.query(
            `INSERT INTO public.intento_cama (solicitud_id, recinto_id, consultado_en, receptor_cargo, resultado, gestor_id)
             VALUES ($1, 30001, now(), 'Cargo sintético', 'aceptada', $2)`,
            [requestId, fixtures.users.gestor_cama],
          );
          await setRole(db, "gestor_cama");
          await db.query(
            `UPDATE public.solicitud_traslado
             SET destino_final_id = 30001, servicio_sala_cama_destino = 'Cama sintética 42'
             WHERE id = $1`,
            [requestId],
          );
        }
        const updated = await db.query(
          "UPDATE public.solicitud_traslado SET estado = $2 WHERE id = $1",
          [requestId, nextState],
        );
        expect(updated.rowCount).toBe(1);
      });
    },
  );

  test("operadora can update scheduling, suspension and final-key fields while other roles cannot (CU-06/CU-09)", async () => {
    await asRole("operadora", async (db) => {
      const updated = await db.query(
        `UPDATE public.solicitud_traslado
         SET programada_para = $2, motivo_suspension_id = 30001, clave_final_id = 30001
         WHERE id = $1`,
        [fixtures.requestIds[0], timestamp],
      );
      expect(updated.rowCount).toBe(1);
    });
    await expectErrorUnchanged(
      "gestor_cama",
      "UPDATE public.solicitud_traslado SET programada_para = $2 WHERE id = $1",
      [ids.extraRequest, timestamp],
      "SELECT to_jsonb(s) AS row_value FROM public.solicitud_traslado AS s WHERE id = $1",
      [ids.extraRequest],
      "42501",
      "gestor_cama cannot change operadora-only request fields (CU-06/CU-09)",
    );
    await expectErrorUnchanged(
      "operadora",
      "UPDATE public.solicitud_traslado SET destino_final_id = 30001 WHERE id = $1",
      [fixtures.requestIds[0]],
      "SELECT to_jsonb(s) AS row_value FROM public.solicitud_traslado AS s WHERE id = $1",
      [fixtures.requestIds[0]],
      "42501",
      "operadora cannot change gestor_cama-only destination fields (CU-05/SP 1.3)",
    );
  });

  test("all six roles read every catalog row", async () => {
    for (const role of USER_ROLES) {
      await asRole(role, async (db) => {
        for (const catalog of catalogs.filter(({ table }) => table !== "rol")) {
          const result = await db.query(
            `SELECT id FROM public.${catalog.table} WHERE id = $1`,
            [catalog.readKey ?? 30001],
          );
          expect(result.rowCount, `${role} SELECT ${catalog.table}`).toBe(1);
        }
      });
    }
  });

  test("operational roles read only their own rol row while supervision reads every rol row", async () => {
    const roleIds = { operadora: 1, gestor_cama: 2, tripulacion: 3 } as const;
    for (const [role, ownRoleId] of Object.entries(roleIds) as [UserRole, number][]) {
      await asRole(role, async (db) => {
        const visible = await db.query<{ id: number }>("SELECT id FROM public.rol WHERE id BETWEEN 1 AND 6");
        expect(visible.rows, `${role} sees only its own rol`).toEqual([{ id: ownRoleId }]);
      });
    }
    for (const role of ["jefatura", "admin", "auditor"] as const) {
      await asRole(role, async (db) => {
        const visible = await db.query("SELECT id FROM public.rol WHERE id BETWEEN 1 AND 6");
        expect(visible.rowCount, `${role} reads every rol`).toBe(6);
      });
    }
  });

  test("admin can select, insert, and update each of the 13 catalogs, but never delete them (CU-14)", async () => {
    const db = activeClient();
    await setRole(db, "admin");
    for (const catalog of catalogs) {
      const inserted = await db.query(catalog.insert, catalog.values);
      expect(inserted.rowCount, `admin INSERT ${catalog.table}`).toBe(1);
      expect((await db.query(
        `SELECT id FROM public.${catalog.table} WHERE id = $1`,
        [catalog.key],
      )).rowCount, `admin SELECT ${catalog.table}`).toBe(1);
      const updated = await db.query(catalog.update, catalog.updateValues);
      expect(updated.rowCount, `admin UPDATE ${catalog.table}`).toBe(1);
      const persisted = await privilegedRows(db, catalog.readUpdated, [catalog.key]);
      expect(Object.values(persisted.rows[0] ?? {})[0], `admin changed ${catalog.table}`).toBe(
        catalog.expectedUpdated,
      );
      // Informe 2, CU-14: elemento en uso solo se desactiva. El privilegio DELETE está revocado.
      await setRole(db, "admin");
      await db.query("SAVEPOINT sin_borrado");
      const error = await db
        .query(`DELETE FROM public.${catalog.table} WHERE id = $1`, [catalog.key])
        .then(
          () => null,
          (caught: { code?: string }) => caught,
        );
      await db.query("ROLLBACK TO SAVEPOINT sin_borrado");
      expect(error?.code, `admin DELETE ${catalog.table}`).toBe("42501");
    }
  });

  test("admin can manage usuario rows while operational roles can read their own row", async () => {
    for (const role of ["operadora", "gestor_cama", "tripulacion"] as const) {
      await asRole(role, async (db) => {
        const ownProfile = await db.query(
          "SELECT id FROM public.usuario WHERE id = $1",
          [fixtures.users[role]],
        );
        expect(ownProfile.rowCount).toBe(1);
      });
    }
    for (const role of ["jefatura", "admin", "auditor"] as const) {
      await asRole(role, async (db) => {
        expect((await db.query("SELECT id FROM public.usuario WHERE id = $1", [fixtures.users.operadora])).rowCount,
          `${role} reads another user's profile`).toBe(1);
      });
    }
    await asRole("admin", async (db) => {
      const userId = "00000000-0000-4000-8000-000000000951";
      // 00076 (SA-003): el alta directa en usuario se retiró; toda gestión pasa por las RPC auditadas de 00031.
      await expectDenied(
        db,
        `INSERT INTO public.usuario (id, rol_id, nombre_visible, cargo, base_id, activo, creado_en)
         VALUES ($1, 1, 'Usuario sintético CRUD', 'Cargo de prueba', 30001, TRUE, $2)`,
        [userId, timestamp],
        "admin direct INSERT into usuario (must use audited RPC)",
      );
      // D-121 (00070): el cambio de un usuario va solo por las RPC auditadas de 00031; el PATCH directo no afecta filas.
      expect((await db.query("UPDATE public.usuario SET activo = FALSE WHERE id = $1", [fixtures.users.operadora])).rowCount).toBe(0);
    });
  });

  test("assigned tripulacion updates only the care columns of its attention", async () => {
    await asRole("tripulacion", async (db) => {
      const updated = await db.query(
        `UPDATE public.atencion_traslado
         SET observaciones_traslado = 'Observación sintética'
         WHERE id = $1`,
        [fixtures.attentionIds[0]],
      );
      expect(updated.rowCount).toBe(1);
    });
  });

  // CP-12 (Informe 2, KIN-013 · #19): tripulación consulta atención no asignada → 0 filas.
  test("CP-12: tripulacion reads its assigned attention and gets 0 rows for an unassigned one", async () => {
    await asRole("tripulacion", async (db) => {
      await expectOneRow(
        db,
        "SELECT id FROM public.atencion_traslado WHERE id = $1",
        [fixtures.attentionIds[0]],
        "tripulacion SELECT assigned attention (CP-12 positivo)",
      );
    });
    await expectHiddenExistingRow(
      fixtures.users.tripulacion,
      "SELECT id FROM public.atencion_traslado WHERE id = $1",
      [fixtures.attentionIds[1]],
      "SELECT id FROM public.atencion_traslado WHERE id = $1",
      [fixtures.attentionIds[1]],
      "tripulacion SELECT unassigned attention (CP-12 negativo)",
    );
  });

  test("derived reads follow the parent-table visibility policies", async () => {
    for (const role of USER_ROLES) {
      await asRole(role, async (db) => {
        const visibleRequest = fixtures.requestIds[0];
        await expectOneRow(
          db,
          "SELECT id FROM public.solicitud_traslado WHERE id = $1",
          [visibleRequest],
          `${role} SELECT assigned request`,
        );
        await expectOneRow(
          db,
          "SELECT id FROM public.evento WHERE id = $1",
          [ids.events[USER_ROLES.indexOf(role)]],
          `${role} SELECT own event`,
        );
        await expectOneRow(
          db,
          "SELECT id FROM public.atencion_traslado WHERE id = $1",
          [fixtures.attentionIds[0]],
          `${role} SELECT assigned attention`,
        );
        await expectOneRow(
          db,
          "SELECT atencion_id FROM public.tripulante_atencion WHERE atencion_id = $1",
          [fixtures.attentionIds[0]],
          `${role} SELECT assignment`,
        );
        await expectOneRow(
          db,
          "SELECT atencion_id FROM public.documento_atencion WHERE atencion_id = $1",
          [fixtures.attentionIds[0]],
          `${role} SELECT attention document`,
        );
        await expectOneRow(
          db,
          "SELECT id FROM public.paciente WHERE id = $1",
          [fixtures.patientIds[0]],
          `${role} SELECT related synthetic patient`,
        );
        await expectOneRow(
          db,
          "SELECT solicitud_id FROM public.solicitud_requerimiento WHERE solicitud_id = $1",
          [fixtures.requestIds[0]],
          `${role} SELECT request requirement`,
        );
        await expectOneRow(
          db,
          "SELECT id FROM public.dispositivo WHERE usuario_id = $1",
          [fixtures.users[role]],
          `${role} SELECT own device`,
        );
        if (["jefatura", "admin", "auditor"].includes(role)) {
          await expectOneRow(
            db,
            "SELECT id FROM public.dispositivo WHERE usuario_id = $1",
            [fixtures.users.operadora],
            `${role} SELECT another user's device`,
          );
          await expectOneRow(
            db,
            "SELECT id FROM public.evento WHERE id = $1",
            [ids.events[0]],
            `${role} SELECT another actor's event`,
          );
        }
      });
    }
    for (const role of ["operadora", "gestor_cama", "tripulacion"] as const) {
      const otherUser = role === "tripulacion" ? fixtures.users.operadora : fixtures.users.tripulacion;
      await expectHiddenExistingRow(
        fixtures.users[role],
        "SELECT id FROM public.usuario WHERE id = $1",
        [otherUser],
        "SELECT to_jsonb(u) AS row_value FROM public.usuario AS u WHERE id = $1",
        [otherUser],
        `${role} cannot read another user's profile`,
      );
      await expectHiddenExistingRow(
        fixtures.users[role],
        "SELECT id FROM public.dispositivo WHERE usuario_id = $1",
        [otherUser],
        "SELECT to_jsonb(d) AS row_value FROM public.dispositivo AS d WHERE usuario_id = $1 LIMIT 1",
        [otherUser],
        `${role} cannot read another user's device`,
      );
    }
    for (const role of ["operadora", "gestor_cama", "jefatura", "admin", "auditor"] as const) {
      await asRole(role, async (db) => {
        await expectOneRow(
          db,
          "SELECT id FROM public.intento_cama WHERE id = $1",
          ["00000000-0000-4000-8000-000000000801"],
          `${role} SELECT bed attempt`,
        );
      });
    }
    for (const role of ["operadora", "jefatura", "admin", "auditor"] as const) {
      await asRole(role, async (db) => {
        for (const table of ["hito_atencion", "control_signos", "incidente", "entrega_paciente"]) {
          const attentionId = table === "entrega_paciente" ? fixtures.attentionIds[1] : fixtures.attentionIds[0];
          await expectOneRow(
            db,
            `SELECT id FROM public.${table} WHERE atencion_id = $1`,
            [attentionId],
            `${role} SELECT ${table}`,
          );
        }
      });
    }
    for (const role of ["jefatura", "admin", "auditor"] as const) {
      await asRole(role, async (db) => {
        await expectOneRow(
          db,
          "SELECT id FROM public.auditoria_acceso WHERE id = $1",
          [ids.audit],
          `${role} SELECT auditoria_acceso`,
        );
        await expectOneRow(
          db,
          "SELECT id FROM public.exportacion_estadistica WHERE id = $1",
          [ids.export],
          `${role} SELECT exportacion_estadistica`,
        );
      });
    }
  });

  test.each(["operadora", "gestor_cama", "jefatura", "admin"] as const)(
    "%s reads every fixture actor's evento (unqualified read, not own-only)",
    async (role) => {
      await asRole(role, async (db) => {
        const result = await db.query<{ id: string; actor_id: string }>(
          "SELECT id, actor_id FROM public.evento WHERE id = ANY($1::uuid[]) ORDER BY id",
          [[...ids.events, ids.otherCrewEvent]],
        );
        expect(result.rowCount).toBe(ids.events.length + 1);
        expect(result.rows).toEqual([
          ...USER_ROLES.map((actor, index) => ({ id: ids.events[index], actor_id: fixtures.users[actor] })),
          { id: ids.otherCrewEvent, actor_id: ids.otherCrew },
        ]);
      });
    },
  );

  test("rechaza el INSERT directo de operadora en solicitud_traslado (42501, sin fila ni evento)", async () => {
    await asRole("operadora", async (db) => {
      const solicitudId = "00000000-0000-4000-8000-000000000952";
      const antes = await privilegedRows(
        db,
        `SELECT (SELECT count(*) FROM public.solicitud_traslado WHERE id = $1)::int AS solicitudes,
                (SELECT count(*) FROM public.evento)::int AS eventos`,
        [solicitudId],
      );
      await setRole(db, "operadora");

      await expectPgCode(
        db,
        `INSERT INTO public.solicitud_traslado
          (id, folio, recibida_en, via_ingreso_id, operadora_id, clave_id, servicio_origen_id,
           paciente_id, destino_solicitado_id, tipo_movil_req_id, estado, creada_en)
         VALUES ('00000000-0000-4000-8000-000000000952', 4952, $1, 30001, $2, 30001, 30001,
                 $3, 30001, 30001, 'registrada', $1)`,
        [timestamp, fixtures.users.operadora, fixtures.patientIds[3]],
        "42501",
        "el INSERT directo de operadora debe rechazarse",
      );

      const despues = await privilegedRows(
        db,
        `SELECT (SELECT count(*) FROM public.solicitud_traslado WHERE id = $1)::int AS solicitudes,
                (SELECT count(*) FROM public.evento)::int AS eventos`,
        [solicitudId],
      );
      expect(despues.rows).toEqual(antes.rows);
    });
  });

  test("gestor_cama cannot insert an attempt directly: only registrar_intento_cama writes it (D-47)", async () => {
    await asRole("gestor_cama", async (db) => {
      await expectDenied(
        db,
        `INSERT INTO public.intento_cama
          (id, solicitud_id, recinto_id, consultado_en, receptor_cargo, resultado, gestor_id)
         VALUES ('00000000-0000-4000-8000-000000000953', $1, 30001, $2, 'Cargo sintético', 'rechazada', $3)`,
        [fixtures.requestIds[0], timestamp, fixtures.users.gestor_cama],
        "gestor_cama direct INSERT intento_cama",
      );
    });
  });

  // D-67: la atención la crea solo despachar_solicitud; el INSERT directo de la operadora queda denegado.
  test("operadora cannot insert an attention directly: despachar_solicitud is the only path (D-67)", async () => {
    await asRole("operadora", async (db) => {
      await expectDenied(
        db,
        `INSERT INTO public.atencion_traslado (id, solicitud_id, numero_fat, movil_id, despachador_id, estado)
         VALUES ('00000000-0000-4000-8000-000000000955', $1, 4955, 30001, $2, 'despachada')`,
        [ids.extraRequest, fixtures.users.operadora],
        "operadora INSERT attention directly (D-67)",
      );
    });
  });

  test("assigned tripulacion can update the observations of its attention (estado: 00049, escrituras-directas.test.ts)", async () => {
    await asRole("tripulacion", async (db) => {
      const updated = await db.query(
        "UPDATE public.atencion_traslado SET observaciones_traslado = 'Observación sintética' WHERE id = $1",
        [fixtures.attentionIds[0]],
      );
      expect(updated.rowCount).toBe(1);
    });
  });

  test("ningún rol inserta evento desde el cliente: lo generan funciones y triggers (D-32, D-50)", async () => {
    for (const role of USER_ROLES) {
      await asRole(role, async (db) => {
        await expectDenied(
          db,
          `INSERT INTO public.evento
            (id, agregado, agregado_id, tipo, actor_id, origen, ocurrido_en, recibido_en)
           VALUES ($1, 'atencion', $2, 'prueba', $3, 'sistema', $4, $4)`,
          ["00000000-0000-4000-8000-000000000961", fixtures.attentionIds[0], fixtures.users[role], timestamp],
          `${role} cannot insert evento directly`,
        );
      });
    }
  });

  test("tripulacion registra hito, signos, incidente y entrega sobre un evento generado por el sistema", async () => {
    const eventId = "00000000-0000-4000-8000-000000000963";
    await activeClient().query(
      `INSERT INTO public.evento
        (id, agregado, agregado_id, tipo, actor_id, origen, ocurrido_en, recibido_en)
       VALUES ($1, 'atencion', $2, 'prueba', $3, 'sistema', $4, $4)`,
      [eventId, fixtures.attentionIds[0], fixtures.users.tripulacion, timestamp],
    );
    await asRole("tripulacion", async (db) => {
      const milestone = await db.query(
        `INSERT INTO public.hito_atencion (id, atencion_id, tipo_hito_id, ocurrido_en, registrado_por, evento_id)
         VALUES ('00000000-0000-4000-8000-000000000964', $1, 30002, $2, $3, $4)`,
        [fixtures.attentionIds[0], timestamp, fixtures.users.tripulacion, eventId],
      );
      expect(milestone.rowCount).toBe(1);
      const vitals = await db.query(
        `INSERT INTO public.control_signos (id, atencion_id, medido_en, fc, sat, registrado_por)
         VALUES ('00000000-0000-4000-8000-000000000965', $1, $2, 80, 98, $3)`,
        [fixtures.attentionIds[0], timestamp, fixtures.users.tripulacion],
      );
      expect(vitals.rowCount).toBe(1);
      expect((await db.query(
        `INSERT INTO public.incidente
          (id, atencion_id, tipo_incidente_id, ocurrido_en, descripcion, impide_continuar)
         VALUES ('00000000-0000-4000-8000-000000000966', $1, 30001, $2, 'Incidente sintético', FALSE)`,
        [fixtures.attentionIds[0], timestamp],
      )).rowCount).toBe(1);
    });
  });

  // D-105 (00052): la entrega directa también exige la atención entregada, como el sync.
  test("tripulacion registra la entrega solo con la atención entregada", async () => {
    const insertar = (db: PoolClient) =>
      db.query(
        `INSERT INTO public.entrega_paciente
          (id, atencion_id, recinto_id, receptor_nombre, receptor_cargo, entregado_en, conforme)
         VALUES ('00000000-0000-4000-8000-000000000967', $1, 30001,
           'Receptor sintético', 'Cargo sintético', $2, TRUE)`,
        [fixtures.attentionIds[0], timestamp],
      );
    await asRole("tripulacion", async (db) => {
      await db.query("SAVEPOINT entrega_fuera_de_estado");
      await expect(insertar(db)).rejects.toMatchObject({ code: "P0001", message: "estado_invalido" });
      await db.query("ROLLBACK TO SAVEPOINT entrega_fuera_de_estado");
    });
    await activeClient().query("RESET ROLE");
    await activeClient().query("UPDATE public.atencion_traslado SET estado = 'entregada' WHERE id = $1", [
      fixtures.attentionIds[0],
    ]);
    await asRole("tripulacion", async (db) => {
      expect((await insertar(db)).rowCount).toBe(1);
    });
  });

  test("operational roles cannot forge evento actors and crew cannot read another crew member's event", async () => {
    await expectHiddenExistingRow(
      fixtures.users.tripulacion,
      "SELECT id FROM public.evento WHERE id = $1",
      [ids.otherCrewEvent],
      "SELECT to_jsonb(e) AS row_value FROM public.evento AS e WHERE id = $1",
      [ids.otherCrewEvent],
      "another crew member's event",
    );
    for (const role of ["operadora", "gestor_cama", "tripulacion"] as const) {
      await asRole(role, async (db) => {
        await expectDenied(
          db,
          `INSERT INTO public.evento
            (id, agregado, agregado_id, tipo, actor_id, origen, ocurrido_en, recibido_en)
           VALUES ('00000000-0000-4000-8000-000000000993', 'solicitud_traslado', $1,
             'prueba', $2, 'sistema', $3, $3)`,
          [fixtures.requestIds[0], ids.otherCrew, timestamp],
          `${role} cannot forge evento.actor_id`,
        );
      });
    }
  });

  test("tripulacion cannot create attention records outside its assignment", async () => {
    await asRole("tripulacion", async (db) => {
      await expectDenied(
        db,
        `INSERT INTO public.hito_atencion
          (id, atencion_id, tipo_hito_id, ocurrido_en, registrado_por, evento_id)
         VALUES ('00000000-0000-4000-8000-000000000994', $1, 30002, $2, $3, $4)`,
        [fixtures.attentionIds[1], timestamp, fixtures.users.tripulacion, ids.events[2]],
        "tripulacion cannot insert hito for unassigned attention",
      );
      await expectDenied(
        db,
        `INSERT INTO public.control_signos (id, atencion_id, medido_en, fc, sat, registrado_por)
         VALUES ('00000000-0000-4000-8000-000000000995', $1, $2, 80, 98, $3)`,
        [fixtures.attentionIds[1], timestamp, fixtures.users.tripulacion],
        "tripulacion cannot insert control for unassigned attention",
      );
      await expectDenied(
        db,
        `INSERT INTO public.incidente
          (id, atencion_id, tipo_incidente_id, ocurrido_en, descripcion, impide_continuar)
         VALUES ('00000000-0000-4000-8000-000000000996', $1, 30001, $2, 'Incidente sintético', FALSE)`,
        [fixtures.attentionIds[1], timestamp],
        "tripulacion cannot insert incident for unassigned attention",
      );
      await expectDenied(
        db,
        `INSERT INTO public.entrega_paciente
          (id, atencion_id, recinto_id, receptor_nombre, receptor_cargo, entregado_en, conforme)
         VALUES ('00000000-0000-4000-8000-000000000997', $1, 30001,
           'Receptor sintético', 'Cargo sintético', $2, TRUE)`,
        [fixtures.attentionIds[1], timestamp],
        "tripulacion cannot insert delivery for unassigned attention",
      );
    });
  });

  test("rechaza INSERT directo de solicitud antes de validar el estado", async () => {
    await asRole("operadora", async (db) => {
      await expectPgCode(
        db,
        `INSERT INTO public.solicitud_traslado
          (id, folio, recibida_en, via_ingreso_id, operadora_id, clave_id, servicio_origen_id,
           paciente_id, destino_solicitado_id, tipo_movil_req_id, estado, creada_en)
         VALUES ('00000000-0000-4000-8000-000000000998', 4998, $1, 30001, $2,
           30001, 30001, $3, 30001, 30001, 'estado-invalido', $1)`,
        [timestamp, fixtures.users.operadora, fixtures.patientIds[3]],
        "42501",
        "direct request insert is denied before state validation",
      );
    });
    await asRole("gestor_cama", async (db) => {
      // El CHECK de catálogo se prueba como owner: ningún rol lo ejecuta por INSERT directo (D-47).
      await db.query("RESET ROLE");
      await expectPgCode(
        db,
        `INSERT INTO public.intento_cama
          (id, solicitud_id, recinto_id, consultado_en, resultado, gestor_id)
         VALUES ('00000000-0000-4000-8000-000000000999', $1, 30001, $2, 'resultado-invalido', $3)`,
        [fixtures.requestIds[0], timestamp, fixtures.users.gestor_cama],
        "23514",
        "owner-level bed-attempt insert with invalid result (catalog CHECK)",
      );
    });
  });
});

describe("RLS denied matrix: forbidden cells and row scopes", () => {
  test.each(USER_ROLES)("%s cannot write through derived tables outside the C2 exceptions", async (role) => {
    const cases = [
      {
        table: "paciente",
        insert: `INSERT INTO public.paciente (id, codigo_sintetico, es_sintetico, prevision, edad)
          VALUES ('00000000-0000-4000-8000-000000000982', 'PAC-0098', TRUE, 'sintética', 40)`,
        update: "UPDATE public.paciente SET prevision = 'cambio' WHERE id = $1",
        updateValues: [fixtures.patientIds[0]],
        remove: "DELETE FROM public.paciente WHERE id = $1",
        removeValues: [fixtures.patientIds[0]],
        snapshot: "SELECT to_jsonb(p) AS row_value FROM public.paciente AS p WHERE id = $1",
        snapshotValues: [fixtures.patientIds[0]],
      },
      {
        table: "dispositivo",
        insert: `INSERT INTO public.dispositivo (id, usuario_id, etiqueta)
          VALUES ('00000000-0000-4000-8000-000000000983', $1, 'Dispositivo no autorizado')`,
        insertValues: [fixtures.users[role]],
        update: "UPDATE public.dispositivo SET etiqueta = 'cambio' WHERE id = $1",
        updateValues: [deviceId(role)],
        remove: "DELETE FROM public.dispositivo WHERE id = $1",
        removeValues: [deviceId(role)],
        snapshot: "SELECT to_jsonb(d) AS row_value FROM public.dispositivo AS d WHERE id = $1",
        snapshotValues: [deviceId(role)],
      },
      {
        table: "solicitud_requerimiento",
        insert: `INSERT INTO public.solicitud_requerimiento (solicitud_id, requerimiento_id, detalle)
          VALUES ($1, 30002, 'Detalle no autorizado')`,
        insertValues: [fixtures.requestIds[0]],
        update: `UPDATE public.solicitud_requerimiento SET detalle = 'cambio'
          WHERE solicitud_id = $1 AND requerimiento_id = $2`,
        updateValues: [fixtures.requestIds[0], 30001],
        remove: `DELETE FROM public.solicitud_requerimiento
          WHERE solicitud_id = $1 AND requerimiento_id = $2`,
        removeValues: [fixtures.requestIds[0], 30001],
        snapshot: `SELECT to_jsonb(sr) AS row_value FROM public.solicitud_requerimiento AS sr
          WHERE solicitud_id = $1 AND requerimiento_id = $2`,
        snapshotValues: [fixtures.requestIds[0], 30001],
      },
      {
        table: "tripulante_atencion",
        insert: `INSERT INTO public.tripulante_atencion (atencion_id, usuario_id, funcion)
          VALUES ($1, $2, 'tango')`,
        insertValues: [fixtures.attentionIds[1], fixtures.users[role]],
        update: `UPDATE public.tripulante_atencion SET usuario_id = $1
          WHERE atencion_id = $2 AND usuario_id = $3`,
        updateValues: [ids.otherCrew, fixtures.attentionIds[0], fixtures.users.tripulacion],
        remove: `DELETE FROM public.tripulante_atencion
          WHERE atencion_id = $1 AND usuario_id = $2`,
        removeValues: [fixtures.attentionIds[0], fixtures.users.tripulacion],
        snapshot: `SELECT to_jsonb(ta) AS row_value FROM public.tripulante_atencion AS ta
          WHERE atencion_id = $1 AND usuario_id = $2`,
        snapshotValues: [fixtures.attentionIds[0], fixtures.users.tripulacion],
      },
      {
        table: "documento_atencion",
        insert: `INSERT INTO public.documento_atencion (atencion_id, documento_tipo_id)
          VALUES ($1, 30002)`,
        insertValues: [fixtures.attentionIds[0]],
        update: `UPDATE public.documento_atencion SET documento_tipo_id = $1
          WHERE atencion_id = $2 AND documento_tipo_id = $3`,
        updateValues: [30002, fixtures.attentionIds[0], 30001],
        remove: `DELETE FROM public.documento_atencion
          WHERE atencion_id = $1 AND documento_tipo_id = $2`,
        removeValues: [fixtures.attentionIds[0], 30001],
        snapshot: `SELECT to_jsonb(da) AS row_value FROM public.documento_atencion AS da
          WHERE atencion_id = $1 AND documento_tipo_id = $2`,
        snapshotValues: [fixtures.attentionIds[0], 30001],
      },
      {
        table: "exportacion_estadistica",
        insert: `INSERT INTO public.exportacion_estadistica
          (id, desde, hasta, formato, filas, hash_sha256, generado_por, generado_en)
          VALUES ('00000000-0000-4000-8000-000000000984', '2026-01-01', '2026-01-01',
            'csv', 1, 'kin004-denied-hash', $1, $2)`,
        insertValues: [fixtures.users[role], timestamp],
        update: "UPDATE public.exportacion_estadistica SET filas = 2 WHERE id = $1",
        updateValues: [ids.export],
        remove: "DELETE FROM public.exportacion_estadistica WHERE id = $1",
        removeValues: [ids.export],
        snapshot: "SELECT to_jsonb(e) AS row_value FROM public.exportacion_estadistica AS e WHERE id = $1",
        snapshotValues: [ids.export],
      },
    ];

    for (const row of cases) {
      const operadoraInsertAllowed = role === "operadora"
        && ["paciente", "solicitud_requerimiento", "tripulante_atencion"].includes(row.table);
      const crewDocumentAllowed = role === "tripulacion" && row.table === "documento_atencion";
      if (crewDocumentAllowed) {
        await asRole(role, async (db) => {
          await db.query("SAVEPOINT crew_document_insert");
          expect((await db.query(row.insert, row.insertValues)).rowCount).toBe(1);
          await db.query("ROLLBACK TO SAVEPOINT crew_document_insert");
          await db.query("RELEASE SAVEPOINT crew_document_insert");
        });
      } else if (!operadoraInsertAllowed) {
        await asRole(role, async (db) => {
          await expectDenied(
            db,
            row.insert,
            "insertValues" in row ? row.insertValues : [],
            `${role} INSERT ${row.table}`,
          );
        });
      }
      await expectZeroRowsUnchanged(
        role,
        row.update,
        row.updateValues,
        row.snapshot,
        row.snapshotValues,
        `${role} UPDATE ${row.table}`,
      );
      if (crewDocumentAllowed) {
        await asRole(role, async (db) => {
          await db.query("SAVEPOINT crew_document_delete");
          expect((await db.query(row.remove, row.removeValues)).rowCount).toBe(1);
          await db.query("ROLLBACK TO SAVEPOINT crew_document_delete");
          await db.query("RELEASE SAVEPOINT crew_document_delete");
        });
      } else {
        await expectZeroRowsUnchanged(
          role,
          row.remove,
          row.removeValues,
          row.snapshot,
          row.snapshotValues,
          `${role} DELETE ${row.table}`,
        );
      }
    }
  });

  test.each(["operadora", "gestor_cama", "tripulacion", "jefatura", "auditor"] as const)(
    "%s cannot modify catalogs",
    async (role) => {
      for (const catalog of catalogs) {
        const existingId = catalog.readKey ?? 30001;
        await asRole(role, async (db) => {
          await expectDenied(db, catalog.insert, catalog.values, `${role} INSERT ${catalog.table}`);
        });
        const snapshot = `SELECT to_jsonb(c) AS row_value FROM public.${catalog.table} AS c WHERE id = $1`;
        const changedValue = catalog.updateValues[1];
        await expectZeroRowsUnchanged(
          role,
          catalog.update,
          [existingId, changedValue],
          snapshot,
          [existingId],
          `${role} UPDATE ${catalog.table}`,
        );
        await expectZeroRowsUnchanged(
          role,
          `DELETE FROM public.${catalog.table} WHERE id = $1`,
          [existingId],
          snapshot,
          [existingId],
          `${role} DELETE ${catalog.table}`,
        );
      }
    },
  );

  test.each(["operadora", "gestor_cama", "tripulacion", "jefatura", "auditor"] as const)(
    "%s cannot manage usuario rows",
    async (role) => {
      const existingId = fixtures.users[role];
      await asRole(role, async (db) => {
      await expectDenied(db,
        `INSERT INTO public.usuario (id, rol_id, nombre_visible, cargo, base_id, activo, creado_en)
         VALUES ('00000000-0000-4000-8000-000000000981', 1,
           'Usuario sintético no autorizado', 'Prueba', 30001, TRUE, $1)`,
        [timestamp],
        `${role} INSERT usuario`,
      );
      });
      const snapshot = "SELECT to_jsonb(u) AS row_value FROM public.usuario AS u WHERE id = $1";
      await expectZeroRowsUnchanged(
        role,
        "UPDATE public.usuario SET activo = FALSE WHERE id = $1",
        [existingId],
        snapshot,
        [existingId],
        `${role} UPDATE usuario`,
      );
      await expectZeroRowsUnchanged(
        role,
        "DELETE FROM public.usuario WHERE id = $1",
        [existingId],
        snapshot,
        [existingId],
        `${role} DELETE usuario`,
      );
    },
  );

  test("admin cannot delete usuario rows because deactivation is logical", async () => {
    const existingId = fixtures.users.operadora;
    await expectZeroRowsUnchanged(
      "admin",
      "DELETE FROM public.usuario WHERE id = $1",
      [existingId],
      "SELECT to_jsonb(u) AS row_value FROM public.usuario AS u WHERE id = $1",
      [existingId],
      "admin DELETE usuario",
    );
  });

  test.each([
    ["numero_fat", 4999],
    ["movil_id", 30001],
    ["despachador_id", "00000000-0000-4000-8000-000000000702"],
  ] as const)("assigned tripulacion cannot change dispatch field %s", async (column, value) => {
    const attentionId = fixtures.attentionIds[0];
    await expectErrorUnchanged(
      "tripulacion",
      `UPDATE public.atencion_traslado SET ${column} = $2 WHERE id = $1`,
      [attentionId, value],
      "SELECT to_jsonb(a) AS row_value FROM public.atencion_traslado AS a WHERE id = $1",
      [attentionId],
      "42501",
      `tripulacion UPDATE atencion_traslado.${column}`,
    );
  });

  test.each(USER_ROLES)("%s update or delete on evento affects no rows and is audited by statement", async (role) => {
    const eventoId = ids.events[0];
    await asRole(role, async (db) => {
      const update = await db.query("UPDATE public.evento SET tipo = 'alterado' WHERE id = $1", [eventoId]);
      const deletion = await db.query("DELETE FROM public.evento WHERE id = $1", [eventoId]);
      expect(update.rowCount).toBe(0);
      expect(deletion.rowCount).toBe(0);

      await db.query("RESET ROLE");
      const evento = await db.query("SELECT tipo FROM public.evento WHERE id = $1", [eventoId]);
      const auditoria = await db.query<{ accion: string; usuario_id: string }>(
        `SELECT accion, usuario_id FROM public.auditoria_acceso
         WHERE recurso = 'evento' AND usuario_id = $1 ORDER BY id`,
        [fixtures.users[role]],
      );
      expect(evento.rows).toEqual([{ tipo: "fixture" }]);
      expect(auditoria.rows).toEqual([
        { accion: "evento_update", usuario_id: fixtures.users[role] },
        { accion: "evento_delete", usuario_id: fixtures.users[role] },
      ]);
    });
  });

  test("tripulacion update or delete on its own evento is audited", async () => {
    const eventoId = ids.events[USER_ROLES.indexOf("tripulacion")];
    await asRole("tripulacion", async (db) => {
      const update = await db.query("UPDATE public.evento SET tipo = 'alterado' WHERE id = $1", [eventoId]);
      const deletion = await db.query("DELETE FROM public.evento WHERE id = $1", [eventoId]);
      expect(update.rowCount).toBe(0);
      expect(deletion.rowCount).toBe(0);

      await db.query("RESET ROLE");
      const auditoria = await db.query<{ accion: string; usuario_id: string }>(
        `SELECT accion, usuario_id FROM public.auditoria_acceso
         WHERE recurso = 'evento' AND usuario_id = $1 ORDER BY id`,
        [fixtures.users.tripulacion],
      );
      expect(auditoria.rows).toEqual([
        { accion: "evento_update", usuario_id: fixtures.users.tripulacion },
        { accion: "evento_delete", usuario_id: fixtures.users.tripulacion },
      ]);
    });
  });

  test.each(USER_ROLES)("%s cannot insert, update, or delete auditoria_acceso", async (role) => {
    await asRole(role, async (db) => {
      await expectDenied(db,
        `INSERT INTO public.auditoria_acceso (usuario_id, accion, resultado, ocurrido_en)
         VALUES ($1, 'prueba', 'correcto', $2)`,
        [fixtures.users[role], timestamp],
      );
      await expectDenied(db, "UPDATE public.auditoria_acceso SET resultado = 'alterado' WHERE id = $1", [ids.audit]);
      await expectDenied(db, "DELETE FROM public.auditoria_acceso WHERE id = $1", [ids.audit]);
    });
  });

  test.each(USER_ROLES)("%s cannot write operational rows outside its allowed cells", async (role) => {
    if (role !== "operadora") {
      await asRole(role, async (authenticated) => {
        await expectDenied(
          authenticated,
          `INSERT INTO public.solicitud_traslado
            (id, folio, recibida_en, via_ingreso_id, operadora_id, clave_id, servicio_origen_id,
             paciente_id, destino_solicitado_id, tipo_movil_req_id, estado, creada_en)
           VALUES ('00000000-0000-4000-8000-000000000985', 4985, $1, 30001, $2, 30001,
             30001, $3, 30001, 30001, 'registrada', $1)`,
          [timestamp, fixtures.users[role], fixtures.patientIds[3]],
          `${role} INSERT solicitud_traslado`,
        );
      });
    }
    if (role !== "gestor_cama") {
      await asRole(role, async (authenticated) => {
        await expectDenied(
          authenticated,
          `INSERT INTO public.intento_cama
            (id, solicitud_id, recinto_id, consultado_en, resultado, gestor_id)
           VALUES ('00000000-0000-4000-8000-000000000986', $1, 30001, $2, 'aceptada', $3)`,
          [fixtures.requestIds[0], timestamp, fixtures.users[role]],
          `${role} INSERT intento_cama`,
        );
      });
    }
    if (role !== "operadora") {
      await asRole(role, async (authenticated) => {
        await expectDenied(
          authenticated,
          `INSERT INTO public.atencion_traslado
            (id, solicitud_id, numero_fat, movil_id, despachador_id, estado)
           VALUES ('00000000-0000-4000-8000-000000000987', $1, 4987, 30001, $2, 'despachada')`,
          [ids.extraRequest, fixtures.users[role]],
          `${role} INSERT atencion_traslado`,
        );
      });
    }
    if (!["operadora", "gestor_cama", "tripulacion"].includes(role)) {
      await asRole(role, async (authenticated) => {
        await expectDenied(
          authenticated,
          `INSERT INTO public.evento
            (id, agregado, agregado_id, tipo, actor_id, origen, ocurrido_en, recibido_en)
           VALUES ('00000000-0000-4000-8000-000000000988', 'solicitud_traslado', $1, 'prueba', $2, 'sistema', $3, $3)`,
          [fixtures.requestIds[0], fixtures.users[role], timestamp],
          `${role} INSERT evento`,
        );
      });
    }
    if (role !== "tripulacion") {
      await asRole(role, async (authenticated) => {
        await expectDenied(
          authenticated,
          `INSERT INTO public.hito_atencion
            (id, atencion_id, tipo_hito_id, ocurrido_en, registrado_por, evento_id)
           VALUES ('00000000-0000-4000-8000-000000000989', $1, 30002, $2, $3, $4)`,
          [fixtures.attentionIds[0], timestamp, fixtures.users[role], ids.events[2]],
          `${role} INSERT hito_atencion`,
        );
        await expectDenied(
          authenticated,
          `INSERT INTO public.control_signos (id, atencion_id, medido_en, fc, sat, registrado_por)
           VALUES ('00000000-0000-4000-8000-000000000990', $1, $2, 80, 98, $3)`,
          [fixtures.attentionIds[0], timestamp, fixtures.users[role]],
          `${role} INSERT control_signos`,
        );
        await expectDenied(
          authenticated,
          `INSERT INTO public.incidente
            (id, atencion_id, tipo_incidente_id, ocurrido_en, descripcion, impide_continuar)
           VALUES ('00000000-0000-4000-8000-000000000991', $1, 30001, $2, 'Incidente sintético', FALSE)`,
          [fixtures.attentionIds[0], timestamp],
          `${role} INSERT incidente`,
        );
        await expectDenied(
          authenticated,
          `INSERT INTO public.entrega_paciente
            (id, atencion_id, recinto_id, receptor_nombre, receptor_cargo, entregado_en, conforme)
           VALUES ('00000000-0000-4000-8000-000000000992', $1, 30001,
             'Receptor sintético', 'Cargo sintético', $2, TRUE)`,
          [fixtures.attentionIds[0], timestamp],
          `${role} INSERT entrega_paciente`,
        );
      });
    }

    const attentionId = role === "tripulacion" ? fixtures.attentionIds[1] : fixtures.attentionIds[0];
    await expectZeroRowsUnchanged(
      role,
      "UPDATE public.atencion_traslado SET estado = 'en_curso' WHERE id = $1",
      [attentionId],
      "SELECT to_jsonb(a) AS row_value FROM public.atencion_traslado AS a WHERE id = $1",
      [attentionId],
      `${role} UPDATE unassigned atencion_traslado`,
    );
    await expectZeroRowsUnchanged(
      role,
      "DELETE FROM public.atencion_traslado WHERE id = $1",
      [fixtures.attentionIds[0]],
      "SELECT to_jsonb(a) AS row_value FROM public.atencion_traslado AS a WHERE id = $1",
      [fixtures.attentionIds[0]],
      `${role} DELETE atencion_traslado`,
    );
    const readOnlyOperational = [
      {
        table: "intento_cama",
        key: "00000000-0000-4000-8000-000000000801",
        snapshot: "SELECT to_jsonb(i) AS row_value FROM public.intento_cama AS i WHERE id = $1",
        update: "UPDATE public.intento_cama SET resultado = 'sin_respuesta' WHERE id = $1",
      },
      {
        table: "hito_atencion",
        key: "00000000-0000-4000-8000-000000000901",
        snapshot: "SELECT to_jsonb(h) AS row_value FROM public.hito_atencion AS h WHERE id = $1",
        update: "UPDATE public.hito_atencion SET registrado_por = $1 WHERE id = $2",
      },
      {
        table: "control_signos",
        key: "00000000-0000-4000-8000-000000000902",
        snapshot: "SELECT to_jsonb(c) AS row_value FROM public.control_signos AS c WHERE id = $1",
        update: "UPDATE public.control_signos SET fc = 81 WHERE id = $1",
      },
      {
        table: "incidente",
        key: "00000000-0000-4000-8000-000000000903",
        snapshot: "SELECT to_jsonb(i) AS row_value FROM public.incidente AS i WHERE id = $1",
        update: "UPDATE public.incidente SET descripcion = 'Incidente actualizado' WHERE id = $1",
      },
      {
        table: "entrega_paciente",
        key: "00000000-0000-4000-8000-000000000904",
        snapshot: "SELECT to_jsonb(e) AS row_value FROM public.entrega_paciente AS e WHERE id = $1",
        update: "UPDATE public.entrega_paciente SET conforme = FALSE WHERE id = $1",
      },
    ] as const;
    for (const row of readOnlyOperational) {
      const updateValues = row.table === "hito_atencion"
        ? [fixtures.users.operadora, row.key]
        : [row.key];
      await expectZeroRowsUnchanged(
        role,
        row.update,
        updateValues,
        row.snapshot,
        [row.key],
        `${role} UPDATE ${row.table}`,
      );
      await expectZeroRowsUnchanged(
        role,
        `DELETE FROM public.${row.table} WHERE id = $1`,
        [row.key],
        row.snapshot,
        [row.key],
        `${role} DELETE ${row.table}`,
      );
    }
  });

  test("tripulacion cannot read an unassigned request or its patient", async () => {
    await expectHiddenExistingRow(
      fixtures.users.tripulacion,
      "SELECT id FROM public.solicitud_traslado WHERE id = $1",
      [fixtures.requestIds[1]],
      "SELECT to_jsonb(s) AS row_value FROM public.solicitud_traslado AS s WHERE id = $1",
      [fixtures.requestIds[1]],
      "unassigned request",
    );
    await expectHiddenExistingRow(
      fixtures.users.tripulacion,
      "SELECT id FROM public.paciente WHERE id = $1",
      [fixtures.patientIds[1]],
      "SELECT to_jsonb(p) AS row_value FROM public.paciente AS p WHERE id = $1",
      [fixtures.patientIds[1]],
      "patient of unassigned request",
    );
    await expectHiddenExistingRow(
      fixtures.users.tripulacion,
      "SELECT id FROM public.atencion_traslado WHERE id = $1",
      [fixtures.attentionIds[1]],
      "SELECT to_jsonb(a) AS row_value FROM public.atencion_traslado AS a WHERE id = $1",
      [fixtures.attentionIds[1]],
      "unassigned attention",
    );
    await expectHiddenExistingRow(
      fixtures.users.tripulacion,
      "SELECT solicitud_id FROM public.solicitud_requerimiento WHERE solicitud_id = $1",
      [fixtures.requestIds[1]],
      `SELECT to_jsonb(sr) AS row_value FROM public.solicitud_requerimiento AS sr
       WHERE solicitud_id = $1 AND requerimiento_id = 30001`,
      [fixtures.requestIds[1]],
      "requirement for unassigned request",
    );
    await expectHiddenExistingRow(
      fixtures.users.tripulacion,
      "SELECT atencion_id FROM public.documento_atencion WHERE atencion_id = $1",
      [fixtures.attentionIds[1]],
      `SELECT to_jsonb(da) AS row_value FROM public.documento_atencion AS da
       WHERE atencion_id = $1 AND documento_tipo_id = 30001`,
      [fixtures.attentionIds[1]],
      "document for unassigned attention",
    );
    await expectHiddenExistingRow(
      fixtures.users.tripulacion,
      "SELECT atencion_id FROM public.tripulante_atencion WHERE atencion_id = $1 AND usuario_id = $2",
      [fixtures.attentionIds[1], ids.otherCrew],
      `SELECT to_jsonb(ta) AS row_value FROM public.tripulante_atencion AS ta
       WHERE atencion_id = $1 AND usuario_id = $2`,
      [fixtures.attentionIds[1], ids.otherCrew],
      "another crew member's assignment",
    );
  });

  test("tripulacion cannot update the state of its assigned request", async () => {
    const requestId = fixtures.requestIds[0];
    await asRole("tripulacion", async (db) => {
      const visibleRequest = await db.query(
        "SELECT id, estado FROM public.solicitud_traslado WHERE id = $1",
        [requestId],
      );
      expect(visibleRequest.rows).toEqual([{ id: requestId, estado: "registrada" }]);
    });

    await expectZeroRowsUnchanged(
      "tripulacion",
      "UPDATE public.solicitud_traslado SET estado = 'en_gestion_cama' WHERE id = $1",
      [requestId],
      "SELECT to_jsonb(s) AS row_value FROM public.solicitud_traslado AS s WHERE id = $1",
      [requestId],
      "tripulacion UPDATE assigned request estado",
    );
  });

  test.each(["gestor_cama", "tripulacion"] as const)("%s cannot read operational milestones", async (role) => {
    const records = [
      ["hito_atencion", "00000000-0000-4000-8000-000000000901"],
      ["control_signos", "00000000-0000-4000-8000-000000000902"],
      ["incidente", "00000000-0000-4000-8000-000000000903"],
      ["entrega_paciente", "00000000-0000-4000-8000-000000000904"],
    ] as const;
    for (const [table, id] of records) {
      if (role === "tripulacion" && table === "hito_atencion") {
        const db = activeClient();
        await asRole(role, (connection) => expectOneRow(
          connection, "SELECT id FROM public.hito_atencion WHERE id = $1", [id], "assigned crew SELECT hito",
        ));
        await db.query("SAVEPOINT unassigned_milestone");
        try {
          await privilegedRows(
            db,
            "DELETE FROM public.tripulante_atencion WHERE atencion_id = $1 AND usuario_id = $2",
            [fixtures.attentionIds[0], fixtures.users.tripulacion],
          );
          await expectHiddenExistingRow(
            fixtures.users[role],
            "SELECT id FROM public.hito_atencion WHERE id = $1", [id],
            "SELECT to_jsonb(h) AS row_value FROM public.hito_atencion AS h WHERE id = $1", [id],
            "unassigned crew hito",
          );
        } finally {
          await db.query("ROLLBACK TO SAVEPOINT unassigned_milestone");
          await db.query("RELEASE SAVEPOINT unassigned_milestone");
        }
      } else {
        await expectHiddenExistingRow(
          fixtures.users[role],
          `SELECT id FROM public.${table} WHERE id = $1`,
          [id],
          `SELECT to_jsonb(r) AS row_value FROM public.${table} AS r WHERE id = $1`,
          [id],
          `${role} ${table} row`,
        );
      }
    }
  });

  test.each(["tripulacion", "operadora", "gestor_cama"] as const)("%s cannot read access audit rows", async (role) => {
    const selectQuery = "SELECT id FROM public.auditoria_acceso WHERE id = $1";
    await asRole("jefatura", async (db) => {
      await expectOneRow(db, selectQuery, [ids.audit], "jefatura SELECT access audit positive control");
    });
    await expectHiddenExistingRow(
      fixtures.users[role],
      selectQuery,
      [ids.audit],
      "SELECT to_jsonb(a) AS row_value FROM public.auditoria_acceso AS a WHERE id = $1",
      [ids.audit],
      `${role} audit row`,
    );
  });

  test.each(["operadora", "gestor_cama", "tripulacion"] as const)(
    "%s cannot read statistical exports",
    async (role) => {
      await expectHiddenExistingRow(
        fixtures.users[role],
        "SELECT id FROM public.exportacion_estadistica WHERE id = $1",
        [ids.export],
        "SELECT to_jsonb(e) AS row_value FROM public.exportacion_estadistica AS e WHERE id = $1",
        [ids.export],
        `${role} statistical export`,
      );
    },
  );

  test("tripulacion cannot read a bed attempt visible to gestor_cama", async () => {
    const selectQuery = "SELECT id FROM public.intento_cama WHERE id = $1";
    const attemptId = "00000000-0000-4000-8000-000000000801";
    await asRole("gestor_cama", async (db) => {
      await expectOneRow(db, selectQuery, [attemptId], "gestor_cama SELECT bed attempt positive control");
    });
    await expectHiddenExistingRow(
      fixtures.users.tripulacion,
      selectQuery,
      [attemptId],
      "SELECT to_jsonb(i) AS row_value FROM public.intento_cama AS i WHERE id = $1",
      [attemptId],
      "tripulacion bed attempt row",
    );
  });

  test("tripulacion cannot insert a bed attempt", async () => {
    await asRole("tripulacion", async (db) => {
      await expectDenied(db,
        `INSERT INTO public.intento_cama (id, solicitud_id, recinto_id, consultado_en, resultado, gestor_id)
         VALUES ('00000000-0000-4000-8000-000000000971', $1, 30001, $2, 'aceptada', $3)`,
        [fixtures.requestIds[0], timestamp, fixtures.users.tripulacion],
      );
    });
  });

  test("tripulacion cannot create a request", async () => {
    await asRole("tripulacion", async (db) => {
      await expectDenied(db,
        `INSERT INTO public.solicitud_traslado
          (id, folio, recibida_en, via_ingreso_id, operadora_id, clave_id, servicio_origen_id,
           paciente_id, destino_solicitado_id, tipo_movil_req_id, estado, creada_en)
         VALUES ('00000000-0000-4000-8000-000000000972', 4972, $1, 30001, $2, 30001, 30001,
                 $3, 30001, 30001, 'registrada', $1)`,
        [timestamp, fixtures.users.tripulacion, fixtures.patientIds[3]],
      );
    });
  });

  test("solicitud_traslado update is limited to estado and policy-visible rows", async () => {
    await asRole("operadora", async (db) => {
      await expectDenied(
        db,
        "UPDATE public.solicitud_traslado SET observaciones = 'cambio' WHERE id = $1",
        [fixtures.requestIds[0]],
      );
    });
    for (const role of ["gestor_cama", "tripulacion", "jefatura", "admin", "auditor"] as const) {
      await expectZeroRowsUnchanged(
        role,
        "UPDATE public.solicitud_traslado SET estado = 'en_curso' WHERE id = $1",
        [fixtures.requestIds[1]],
        "SELECT to_jsonb(s) AS row_value FROM public.solicitud_traslado AS s WHERE id = $1",
        [fixtures.requestIds[1]],
        `${role} UPDATE solicitud_traslado`,
      );
    }
    await expectErrorUnchanged(
      "operadora",
      "UPDATE public.solicitud_traslado SET observaciones = 'cambio' WHERE id = $1",
      [fixtures.requestIds[0]],
      "SELECT to_jsonb(s) AS row_value FROM public.solicitud_traslado AS s WHERE id = $1",
      [fixtures.requestIds[0]],
      "42501",
      "operadora UPDATE non-state request field",
    );
    for (const role of USER_ROLES) {
      await expectZeroRowsUnchanged(
        role,
        "DELETE FROM public.solicitud_traslado WHERE id = $1",
        [fixtures.requestIds[0]],
        "SELECT to_jsonb(s) AS row_value FROM public.solicitud_traslado AS s WHERE id = $1",
        [fixtures.requestIds[0]],
        `${role} DELETE solicitud_traslado`,
      );
    }
  });

  test("inactive users have no access even when JWT identity and role row exist", async () => {
    await activeClient().query(
      `INSERT INTO public.usuario (id, rol_id, nombre_visible, cargo, base_id, activo, creado_en)
       VALUES ($1, 1, 'Usuario sintético inactivo', 'Cargo de prueba', 30001, FALSE, $2)`,
      [ids.inactive, timestamp],
    );
    await expectHiddenExistingRow(
      ids.inactive,
      "SELECT id FROM public.solicitud_traslado WHERE id = $1",
      [fixtures.requestIds[0]],
      "SELECT to_jsonb(s) AS row_value FROM public.solicitud_traslado AS s WHERE id = $1",
      [fixtures.requestIds[0]],
      "request visible to active roles",
    );
    await expectHiddenExistingRow(
      ids.inactive,
      "SELECT id FROM public.usuario WHERE id = $1",
      [ids.inactive],
      "SELECT to_jsonb(u) AS row_value FROM public.usuario AS u WHERE id = $1",
      [ids.inactive],
      "inactive profile",
    );
    await setIdentity(activeClient(), ids.inactive);
    await expectDenied(activeClient(),
      `INSERT INTO public.solicitud_traslado
        (id, folio, recibida_en, via_ingreso_id, operadora_id, clave_id, servicio_origen_id,
         paciente_id, destino_solicitado_id, tipo_movil_req_id, estado, creada_en)
       VALUES ('00000000-0000-4000-8000-000000000973', 4973, $1, 30001, $2, 30001, 30001,
               $3, 30001, 30001, 'registrada', $1)`,
      [timestamp, ids.inactive, fixtures.patientIds[3]],
    );
  });

  test("crew cannot change their own role or active flag", async () => {
    const snapshot = "SELECT to_jsonb(u) AS row_value FROM public.usuario AS u WHERE id = $1";
    await expectZeroRowsUnchanged(
      "tripulacion",
      "UPDATE public.usuario SET rol_id = 5 WHERE id = $1",
      [fixtures.users.tripulacion],
      snapshot,
      [fixtures.users.tripulacion],
      "tripulacion self-escalation through rol_id",
    );
    await expectZeroRowsUnchanged(
      "tripulacion",
      "UPDATE public.usuario SET activo = FALSE WHERE id = $1",
      [fixtures.users.tripulacion],
      snapshot,
      [fixtures.users.tripulacion],
      "tripulacion self-disable through activo",
    );
  });

  test("crew cannot self-assign through tripulante_atencion", async () => {
    await asRole("tripulacion", async (db) => {
      await expectDenied(db,
        "INSERT INTO public.tripulante_atencion (atencion_id, usuario_id, funcion) VALUES ($1, $2, 'tango')",
        [fixtures.attentionIds[1], fixtures.users.tripulacion],
        "tripulacion INSERT own assignment to an unassigned attention",
      );
    });
    const snapshot = `SELECT to_jsonb(ta) AS row_value FROM public.tripulante_atencion AS ta
      WHERE atencion_id = $1 AND usuario_id = $2`;
    await expectZeroRowsUnchanged(
      "tripulacion",
      "UPDATE public.tripulante_atencion SET atencion_id = $1 WHERE atencion_id = $2 AND usuario_id = $3",
      [fixtures.attentionIds[1], fixtures.attentionIds[0], fixtures.users.tripulacion],
      snapshot,
      [fixtures.attentionIds[0], fixtures.users.tripulacion],
      "tripulacion UPDATE assignment attention_id",
    );
    await expectZeroRowsUnchanged(
      "tripulacion",
      "UPDATE public.tripulante_atencion SET usuario_id = $1 WHERE atencion_id = $2 AND usuario_id = $3",
      [ids.otherCrew, fixtures.attentionIds[0], fixtures.users.tripulacion],
      snapshot,
      [fixtures.attentionIds[0], fixtures.users.tripulacion],
      "tripulacion UPDATE assignment usuario_id",
    );
    await expectZeroRowsUnchanged(
      "tripulacion",
      "DELETE FROM public.tripulante_atencion WHERE atencion_id = $1 AND usuario_id = $2",
      [fixtures.attentionIds[0], fixtures.users.tripulacion],
      snapshot,
      [fixtures.attentionIds[0], fixtures.users.tripulacion],
      "tripulacion DELETE own assignment",
    );
  });

  test("crew cannot forge the actor on a milestone", async () => {
    await asRole("tripulacion", async (db) => {
      await expectDenied(db,
        `INSERT INTO public.hito_atencion (id, atencion_id, tipo_hito_id, ocurrido_en, registrado_por, evento_id)
         VALUES ('00000000-0000-4000-8000-000000000974', $1, 30002, $2, $3, $4)`,
        [fixtures.attentionIds[0], timestamp, fixtures.users.operadora, ids.events[2]],
      );
      await expectZeroRows(await db.query(
        "UPDATE public.hito_atencion SET registrado_por = $1 WHERE id = '00000000-0000-4000-8000-000000000901'",
        [fixtures.users.operadora],
      ));
    });
    await expectZeroRowsUnchanged(
      "tripulacion",
      "UPDATE public.hito_atencion SET registrado_por = $1 WHERE id = $2",
      [fixtures.users.operadora, "00000000-0000-4000-8000-000000000901"],
      "SELECT to_jsonb(h) AS row_value FROM public.hito_atencion AS h WHERE id = $1",
      ["00000000-0000-4000-8000-000000000901"],
      "tripulacion UPDATE forged milestone actor",
    );
  });
});
