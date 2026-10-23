import { randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import { inject } from "vitest";
import { Pool } from "pg";
import { USER_ROLES, type UserRole } from "../../src/db/enums";
import { comandoSpawn } from "../../scripts/plataforma";
import { exigirUrlLocal } from "../../scripts/seed/entorno";

// Lo escribe global-setup.ts una vez por corrida (TestProject.provide).
declare module "vitest" {
  export interface ProvidedContext {
    migracionesAplicadas: boolean;
  }
}

type LocalStack = {
  apiUrl: string;
  databaseUrl: string;
  serviceRoleKey: string;
  anonKey: string;
};

type AuthUser = { id: string; email?: string };

const fixedTimestamp = "2026-01-01T12:00:00.000Z";
const fixtureIds = {
  base: 30001,
  recinto: 30001,
  tipoMovil: 30001,
  tipoHito: 30001,
  claveTraslado: 30001,
  viaIngreso: 30001,
  motivoSuspension: 30001,
  requerimiento: 30001,
  documentoTipo: 30001,
  tipoIncidente: 30001,
  servicio: 30001,
  movil: 30001,
} as const;
const fixtureMarkers = {
  base: "B-KIN004",
  recinto: "REC-0001",
  mobile: "KIN004-ATS",
  vehicleNumber: "K4-30001",
  milestone: "KIN004-DESPACHO",
  attentionObservation: "Fixture de integración KIN-004",
} as const;
const roleEmails: Record<UserRole, string> = {
  operadora: "kin004-operadora@kintumed.test",
  gestor_cama: "kin004-gestor-cama@kintumed.test",
  tripulacion: "kin004-tripulacion@kintumed.test",
  jefatura: "kin004-jefatura@kintumed.test",
  admin: "kin004-admin@kintumed.test",
  auditor: "kin004-auditor@kintumed.test",
};
const roleIds: Record<UserRole, number> = {
  operadora: 1,
  gestor_cama: 2,
  tripulacion: 3,
  jefatura: 4,
  admin: 5,
  auditor: 6,
};

const stack = resolveLocalStack();
// El teardown borra filas y usuarios de Auth: ambas URLs deben ser el stack local, nunca una remota.
export const DATABASE_URL = exigirUrlLocal(stack.databaseUrl);
export const LOCAL_API_URL = exigirUrlLocal(stack.apiUrl);
export const LOCAL_SERVICE_ROLE_KEY = stack.serviceRoleKey;
export const LOCAL_ANON_KEY = stack.anonKey;
export const pool = new Pool({ connectionString: DATABASE_URL });

export const fixtures = {
  users: {} as Record<UserRole, string>,
  patientCodes: ["PAC-0001", "PAC-0002", "PAC-0003", "PAC-0004"],
  patientIds: [
    "00000000-0000-4000-8000-000000000001",
    "00000000-0000-4000-8000-000000000002",
    "00000000-0000-4000-8000-000000000003",
    "00000000-0000-4000-8000-000000000004",
  ],
  requestIds: [
    "00000000-0000-4000-8000-000000000101",
    "00000000-0000-4000-8000-000000000102",
  ],
  attentionIds: [
    "00000000-0000-4000-8000-000000000201",
    "00000000-0000-4000-8000-000000000202",
  ],
};

let migrationsReady = false;

// Corre una vez por corrida desde global-setup.ts. Las migraciones son lentas y, repetidas en cada archivo,
// consumían el timeout de hook (10 s por defecto) cuando la máquina está cargada.
export function ejecutarMigraciones(): void {
  // C2's scoped RLS run applies Supabase migrations only, without advancing Drizzle state.
  if (process.env.KIN_C2_SUPABASE_ONLY !== "1") {
    runCommand("pnpm", ["db:migrate"], { DATABASE_URL });
  }
  runCommand("pnpm", ["exec", "supabase", "migration", "up", "--local"]);
}

// Si la corrida ya migró (globalSetup), no se repite. Sin globalSetup (ejecución aislada) migra aquí.
export async function aplicarMigraciones(): Promise<void> {
  if (!migracionesYaAplicadas()) ejecutarMigraciones();
  migrationsReady = true;
}

function migracionesYaAplicadas(): boolean {
  try {
    return inject("migracionesAplicadas") === true;
  } catch {
    return false;
  }
}

export async function crearUsuariosSinteticos(): Promise<void> {
  if (!migrationsReady) {
    throw new Error("Ejecuta aplicarMigraciones() antes de crear los fixtures de integración.");
  }

  await limpiar();
  const users: Record<UserRole, string> = {} as Record<UserRole, string>;

  try {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await insertCatalogs(client);
      await insertPatients(client);
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }

    for (const role of USER_ROLES) {
      const authUser = await createAuthUser(roleEmails[role]);
      users[role] = authUser.id;
      fixtures.users[role] = authUser.id;
    }

    const fixtureClient = await pool.connect();
    try {
      await fixtureClient.query("BEGIN");
      for (const role of USER_ROLES) {
        await fixtureClient.query(
          `INSERT INTO public.usuario
            (id, rol_id, nombre_visible, cargo, base_id, activo, creado_en)
           VALUES ($1, $2, $3, $4, $5, TRUE, $6)`,
          [
            users[role],
            roleIds[role],
            `Usuario sintético ${role}`,
            "Personal de prueba",
            fixtureIds.base,
            fixedTimestamp,
          ],
        );
      }
      await insertVehicle(fixtureClient);
      await insertRequestsAndAttentions(fixtureClient, users);
      await fixtureClient.query("COMMIT");
    } catch (error) {
      await fixtureClient.query("ROLLBACK");
      throw error;
    } finally {
      fixtureClient.release();
    }
  } catch (error) {
    try {
      await limpiar();
    } catch (cleanupError) {
      throw combineSetupCleanupErrors(error, cleanupError);
    }
    throw error;
  }
}

export async function crearSesionSintetica(rol: UserRole): Promise<string> {
  const usuarioId = fixtures.users[rol];
  if (!usuarioId) {
    throw new Error(`No hay usuario sintético creado para el rol ${rol}.`);
  }

  // La prueba de Realtime necesita un JWT real por rol. La contraseña es aleatoria y vive solo en
  // memoria: no se imprime ni se escribe en disco.
  const password = `Kin004-${randomUUID()}-Aa1`;
  await adminRequest(`/admin/users/${encodeURIComponent(usuarioId)}`, {
    method: "PUT",
    body: JSON.stringify({ password }),
  });

  const response = await fetch(new URL("/auth/v1/token?grant_type=password", stack.apiUrl), {
    method: "POST",
    headers: {
      apikey: stack.anonKey,
      Authorization: `Bearer ${stack.anonKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ email: roleEmails[rol], password }),
  });
  if (!response.ok) {
    throw new Error(`Supabase Auth rechazó la sesión sintética del rol ${rol} (HTTP ${response.status}).`);
  }

  const sesion = (await response.json()) as { access_token?: unknown };
  if (typeof sesion.access_token !== "string" || !sesion.access_token) {
    throw new Error(`Supabase Auth no devolvió un access_token para el rol ${rol}.`);
  }
  return sesion.access_token;
}

export function assertSetupReady(setupError: unknown): void {
  if (setupError === undefined) return;
  const reason = setupError instanceof Error ? setupError.message : String(setupError);
  throw new Error(`No se pudo preparar la base local de integración: ${reason}`, { cause: setupError });
}

export function combineSetupCleanupErrors(
  setupError: unknown,
  cleanupError: unknown,
): AggregateError {
  return new AggregateError(
    [setupError, cleanupError],
    "Falló la preparación de fixtures y también su limpieza; se preservan ambos errores.",
    { cause: setupError },
  );
}

export async function limpiar(): Promise<void> {
  if (!migrationsReady) return;

  const authUsers = await listFixtureAuthUsers();
  const ids = [...new Set(authUsers.map((user) => user.id))];

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query(
      `DELETE FROM public.tripulante_atencion
       WHERE atencion_id = ANY($1::uuid[]) AND usuario_id = ANY($2::uuid[])`,
      [fixtures.attentionIds, ids],
    );
    await client.query(
      `DELETE FROM public.atencion_traslado
       WHERE (id, solicitud_id, numero_fat) IN
        (($1::uuid, $3::uuid, 4001), ($2::uuid, $4::uuid, 4002))`,
      [...fixtures.attentionIds, ...fixtures.requestIds],
    );
    await client.query(
      `DELETE FROM public.solicitud_traslado
       WHERE (id, folio, observaciones) IN
        (($1::uuid, 4001, $3), ($2::uuid, 4002, $3))`,
      [...fixtures.requestIds, fixtureMarkers.attentionObservation],
    );
    await client.query(
      `DELETE FROM public.paciente
       WHERE (id, codigo_sintetico) IN
        (($1::uuid, 'PAC-0001'), ($2::uuid, 'PAC-0002'),
         ($3::uuid, 'PAC-0003'), ($4::uuid, 'PAC-0004'))`,
      fixtures.patientIds,
    );
    // Las pruebas de administración dejan auditoría con estos actores; sin borrarla, la FK impide quitar el usuario.
    await client.query("DELETE FROM public.auditoria_acceso WHERE usuario_id = ANY($1::uuid[])", [ids]);
    await client.query(
      "DELETE FROM public.usuario WHERE id = ANY($1::uuid[]) AND nombre_visible LIKE 'Usuario sintético %'",
      [ids],
    );
    await client.query(
      "DELETE FROM public.movil WHERE id = $1 AND numero = $2",
      [fixtureIds.movil, fixtureMarkers.vehicleNumber],
    );
    await client.query(
      "DELETE FROM public.servicio WHERE id = $1 AND nombre = $2",
      [fixtureIds.servicio, "Servicio sintético KIN-004"],
    );
    await client.query(
      "DELETE FROM public.tipo_movil WHERE id = $1 AND codigo = $2",
      [fixtureIds.tipoMovil, fixtureMarkers.mobile],
    );
    await client.query(
      "DELETE FROM public.tipo_hito WHERE id = $1 AND codigo = $2",
      [fixtureIds.tipoHito, fixtureMarkers.milestone],
    );
    await client.query(
      "DELETE FROM public.base WHERE id = $1 AND codigo = $2",
      [fixtureIds.base, fixtureMarkers.base],
    );
    await client.query(
      "DELETE FROM public.recinto WHERE id = $1 AND codigo = $2",
      [fixtureIds.recinto, fixtureMarkers.recinto],
    );
    await client.query(
      "DELETE FROM public.clave_traslado WHERE id = $1 AND descripcion = $2",
      [fixtureIds.claveTraslado, "Clave sintética KIN-004"],
    );
    await client.query(
      "DELETE FROM public.via_ingreso WHERE id = $1 AND nombre = $2",
      [fixtureIds.viaIngreso, "Vía sintética KIN-004"],
    );
    await client.query(
      "DELETE FROM public.motivo_suspension WHERE id = $1 AND nombre = $2",
      [fixtureIds.motivoSuspension, "Motivo sintético KIN-004"],
    );
    await client.query(
      "DELETE FROM public.requerimiento WHERE id = $1 AND codigo = $2",
      [fixtureIds.requerimiento, "KIN004-REQ"],
    );
    await client.query(
      "DELETE FROM public.documento_tipo WHERE id = $1 AND nombre = $2",
      [fixtureIds.documentoTipo, "Documento sintético KIN-004"],
    );
    await client.query(
      "DELETE FROM public.tipo_incidente WHERE id = $1 AND nombre = $2",
      [fixtureIds.tipoIncidente, "Incidente sintético KIN-004"],
    );
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }

  for (const user of authUsers) {
    await adminRequest(`/admin/users/${encodeURIComponent(user.id)}`, { method: "DELETE" });
  }

  for (const role of USER_ROLES) delete fixtures.users[role];
}

function resolveLocalStack(): LocalStack {
  const docker = spawnSync("docker", ["info"], { stdio: "ignore" });
  if (docker.status !== 0) {
    throw new Error("Docker no está disponible. Inicia Docker u OrbStack antes de ejecutar la suite.");
  }

  const spawn = comandoSpawn("pnpm", ["exec", "supabase", "status", "-o", "json"]);
  const status = spawnSync(spawn.command, spawn.args, {
    encoding: "utf8",
    shell: spawn.shell,
  });
  if (status.status !== 0) {
    throw new Error("Supabase local no está disponible. Ejecuta `pnpm db:start` antes de la suite.");
  }

  let result: Record<string, unknown>;
  try {
    result = JSON.parse(status.stdout) as Record<string, unknown>;
  } catch {
    throw new Error("Supabase local no devolvió un estado JSON válido; no se imprimieron credenciales.");
  }

  const apiUrl = result.API_URL;
  const databaseUrl = result.DB_URL;
  const serviceRoleKey = result.SERVICE_ROLE_KEY ?? result.service_role_key;
  const anonKey = result.ANON_KEY ?? result.anon_key;
  if (
    typeof apiUrl !== "string" ||
    typeof databaseUrl !== "string" ||
    typeof serviceRoleKey !== "string" ||
    typeof anonKey !== "string"
  ) {
    throw new Error("El estado local de Supabase no contiene API_URL, DB_URL, ANON_KEY y SERVICE_ROLE_KEY.");
  }

  return { apiUrl, databaseUrl, serviceRoleKey, anonKey };
}

function runCommand(command: string, args: string[], extraEnv: NodeJS.ProcessEnv = {}): void {
  const spawn = comandoSpawn(command, args);
  const result = spawnSync(spawn.command, spawn.args, {
    cwd: process.cwd(),
    env: { ...process.env, ...extraEnv },
    stdio: "inherit",
    shell: spawn.shell,
  });
  if (result.status !== 0) {
    throw new Error(`Falló ${command} ${args.join(" ")} (código ${result.status ?? "desconocido"}).`);
  }
}

async function adminRequest(path: string, init: RequestInit = {}): Promise<unknown> {
  const response = await fetch(new URL(`/auth/v1${path}`, stack.apiUrl), {
    ...init,
    headers: {
      apikey: stack.serviceRoleKey,
      Authorization: `Bearer ${stack.serviceRoleKey}`,
      "Content-Type": "application/json",
      ...init.headers,
    },
  });
  if (!response.ok) {
    throw new Error(`Supabase Auth Admin respondió HTTP ${response.status} en ${init.method ?? "GET"} ${path}.`);
  }
  if (response.status === 204) return undefined;
  return response.json() as Promise<unknown>;
}

async function createAuthUser(email: string): Promise<AuthUser> {
  const user = (await adminRequest("/admin/users", {
    method: "POST",
    body: JSON.stringify({ email, email_confirm: true }),
  })) as AuthUser;
  if (!user || typeof user.id !== "string") {
    throw new Error("Supabase Auth Admin no devolvió el UUID del usuario creado.");
  }
  return user;
}

// Solo los seis correos de fixture: consulta directa a auth.users, sin paginar todas las cuentas de Auth.
async function listFixtureAuthUsers(): Promise<AuthUser[]> {
  const { rows } = await pool.query<{ id: string; email: string }>(
    "SELECT id, email FROM auth.users WHERE email = ANY($1::text[])",
    [Object.values(roleEmails)],
  );
  return rows;
}

async function insertCatalogs(client: import("pg").PoolClient): Promise<void> {
  await client.query(
    "INSERT INTO public.base (id, codigo, nombre) VALUES ($1, $2, $3)",
    [fixtureIds.base, fixtureMarkers.base, "Base sintética KIN-004"],
  );
  await client.query(
    `INSERT INTO public.recinto (id, codigo, nombre, tipo, comuna)
     VALUES ($1, $2, 'Recinto sintético KIN-004', 'hospital', 'Comuna sintética')`,
    [fixtureIds.recinto, fixtureMarkers.recinto],
  );
  await client.query(
    `INSERT INTO public.tipo_movil (id, codigo, nombre, dotacion_minima)
     VALUES ($1, $2, 'Móvil sintético KIN-004', '2')`,
    [fixtureIds.tipoMovil, fixtureMarkers.mobile],
  );
  await client.query(
    "INSERT INTO public.tipo_hito (id, codigo, orden) VALUES ($1, $2, 1)",
    [fixtureIds.tipoHito, fixtureMarkers.milestone],
  );
  await client.query(
    `INSERT INTO public.clave_traslado (id, descripcion, tipo, requiere_cama, vigente)
     VALUES ($1, 'Clave sintética KIN-004', 'destino', TRUE, TRUE)`,
    [fixtureIds.claveTraslado],
  );
  await client.query(
    "INSERT INTO public.via_ingreso (id, nombre) VALUES ($1, 'Vía sintética KIN-004')",
    [fixtureIds.viaIngreso],
  );
  await client.query(
    "INSERT INTO public.motivo_suspension (id, nombre) VALUES ($1, 'Motivo sintético KIN-004')",
    [fixtureIds.motivoSuspension],
  );
  await client.query(
    `INSERT INTO public.requerimiento (id, codigo, nombre, categoria)
     VALUES ($1, 'KIN004-REQ', 'Requerimiento sintético KIN-004', 'sintética')`,
    [fixtureIds.requerimiento],
  );
  await client.query(
    "INSERT INTO public.documento_tipo (id, nombre) VALUES ($1, 'Documento sintético KIN-004')",
    [fixtureIds.documentoTipo],
  );
  await client.query(
    `INSERT INTO public.tipo_incidente (id, nombre, impide_continuar_def)
     VALUES ($1, 'Incidente sintético KIN-004', FALSE)`,
    [fixtureIds.tipoIncidente],
  );
  await client.query(
    `INSERT INTO public.servicio (id, recinto_id, nombre, anexo)
     VALUES ($1, $2, 'Servicio sintético KIN-004', NULL)`,
    [fixtureIds.servicio, fixtureIds.recinto],
  );
}

async function insertVehicle(client: import("pg").PoolClient): Promise<void> {
  await client.query(
    `INSERT INTO public.movil (id, numero, tipo_movil_id, base_id, estado)
     VALUES ($1, $2, $3, $4, 'disponible')`,
    [fixtureIds.movil, fixtureMarkers.vehicleNumber, fixtureIds.tipoMovil, fixtureIds.base],
  );
}

async function insertPatients(client: import("pg").PoolClient): Promise<void> {
  for (let index = 0; index < fixtures.patientCodes.length; index += 1) {
    await client.query(
      `INSERT INTO public.paciente (id, codigo_sintetico, es_sintetico, prevision, edad)
       VALUES ($1, $2, TRUE, 'sintética', 40)`,
      [fixtures.patientIds[index], fixtures.patientCodes[index]],
    );
  }
}

async function insertRequestsAndAttentions(
  client: import("pg").PoolClient,
  users: Record<UserRole, string>,
): Promise<void> {
  for (let index = 0; index < fixtures.requestIds.length; index += 1) {
    await client.query(
      `INSERT INTO public.solicitud_traslado
        (id, folio, recibida_en, via_ingreso_id, operadora_id, clave_id, servicio_origen_id,
         paciente_id, destino_solicitado_id, tipo_movil_req_id, estado, observaciones, creada_en)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'registrada', $11, $3)`,
      [
        fixtures.requestIds[index],
        4001 + index,
        fixedTimestamp,
        fixtureIds.viaIngreso,
        users.operadora,
        fixtureIds.claveTraslado,
        fixtureIds.servicio,
        fixtures.patientIds[index],
        fixtureIds.recinto,
        fixtureIds.tipoMovil,
        fixtureMarkers.attentionObservation,
      ],
    );
    await client.query(
      `INSERT INTO public.atencion_traslado
        (id, solicitud_id, numero_fat, movil_id, despachador_id, estado)
       VALUES ($1, $2, $3, $4, $5, 'despachada')`,
      [
        fixtures.attentionIds[index],
        fixtures.requestIds[index],
        4001 + index,
        fixtureIds.movil,
        users.operadora,
      ],
    );
  }
  await client.query(
    `INSERT INTO public.tripulante_atencion (atencion_id, usuario_id, funcion)
     VALUES ($1, $2, 'tango')`,
    [fixtures.attentionIds[0], users.tripulacion],
  );
}
