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
const RECINTO_ORIGEN = 30001;
const RECINTO_ACEPTA = 30002;
const SERVICIO = "Medicina interna, sala 3, cama 12";
const LLAMAR_RPC = "SELECT intento_id, estado FROM public.registrar_intento_cama($1, $2, $3, $4, $5)";
const RECHAZO = [SOLICITUD, RECINTO_ORIGEN, "rechazada", "Coordinadora de camas", null];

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
  await actuarComo(client, rol);
  return client;
}

async function actuarComo(client: PoolClient, rol: UserRole): Promise<void> {
  await client.query("SET LOCAL ROLE authenticated");
  await client.query("SELECT set_config('request.jwt.claim.sub', $1, true)", [fixtures.users[rol]]);
}

// La preparación corre como operadora: 00012 aplica reglas de gestor a cualquier UPDATE con JWT de gestor.
async function preparar(client: PoolClient, sql: string, params: unknown[] = []): Promise<void> {
  await actuarComo(client, "operadora");
  await client.query("RESET ROLE");
  await client.query(sql, params);
  await actuarComo(client, "gestor_cama");
}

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

async function capturarError(client: PoolClient, sql: string, params: unknown[] = []): Promise<ErrorBd | undefined> {
  await client.query("SAVEPOINT intento_kin009");
  try {
    await client.query(sql, params);
    await client.query("RELEASE SAVEPOINT intento_kin009");
    return undefined;
  } catch (caught) {
    await client.query("ROLLBACK TO SAVEPOINT intento_kin009");
    return caught as ErrorBd;
  }
}

async function dejarEnGestionCama(client: PoolClient): Promise<void> {
  await preparar(client, "UPDATE public.solicitud_traslado SET estado = 'en_gestion_cama' WHERE id = $1", [SOLICITUD]);
}

async function crearRecintoAceptante(client: PoolClient): Promise<void> {
  await preparar(
    client,
    `INSERT INTO public.recinto (id, codigo, nombre, tipo, comuna)
     VALUES ($1, 'REC-0002', 'Recinto sintético KIN-009', 'clinica', 'Comuna sintética')`,
    [RECINTO_ACEPTA],
  );
}

async function contarIntentos(client: PoolClient): Promise<number> {
  const filas = await comoAdmin<{ total: number }>(
    client,
    "SELECT count(*)::int AS total FROM public.intento_cama WHERE solicitud_id = $1",
    [SOLICITUD],
  );
  return filas[0]?.total ?? -1;
}

test("records a rejected attempt with time, receptor and result and keeps the request in en_gestion_cama", async () => {
  assertSetupReady(setupError);
  const client = await iniciarComo("gestor_cama");
  try {
    await dejarEnGestionCama(client);
    const { rows } = await client.query(LLAMAR_RPC, RECHAZO);
    const [intento] = await comoAdmin(
      client,
      `SELECT resultado, receptor_cargo, gestor_id, consultado_en IS NOT NULL AS tiene_hora
       FROM public.intento_cama WHERE id = $1`,
      [rows[0]?.intento_id],
    );
    const [solicitud] = await comoAdmin<{ estado: string }>(
      client,
      "SELECT estado FROM public.solicitud_traslado WHERE id = $1",
      [SOLICITUD],
    );
    const [eventos] = await comoAdmin<{ total: number }>(
      client,
      `SELECT count(*)::int AS total FROM public.evento
       WHERE agregado = 'solicitud_traslado' AND agregado_id = $1 AND tipo = 'intento_cama'`,
      [SOLICITUD],
    );

    expect(rows).toEqual([{ intento_id: expect.any(String), estado: "en_gestion_cama" }]);
    expect(intento).toEqual({
      resultado: "rechazada",
      receptor_cargo: "Coordinadora de camas",
      gestor_id: fixtures.users.gestor_cama,
      tiene_hora: true,
    });
    expect(solicitud?.estado).toBe("en_gestion_cama");
    expect(eventos?.total).toBe(1);
    const [evento] = await comoAdmin(
      client,
      "SELECT datos FROM public.evento WHERE agregado_id = $1 AND tipo = 'intento_cama'",
      [SOLICITUD],
    );
    expect(evento?.datos).toEqual({
      intento_id: rows[0]?.intento_id,
      recinto_id: RECINTO_ORIGEN,
      resultado: "rechazada",
      receptor_cargo: "Coordinadora de camas",
    });
  } finally {
    await client.query("ROLLBACK");
    client.release();
  }
});

test("programs the request only through the accepted attempt and stores the accepting recinto as destination", async () => {
  assertSetupReady(setupError);
  const client = await iniciarComo("gestor_cama");
  try {
    await dejarEnGestionCama(client);
    await crearRecintoAceptante(client);
    await client.query(LLAMAR_RPC, RECHAZO);
    await client.query(LLAMAR_RPC, [SOLICITUD, RECINTO_ORIGEN, "sin_respuesta", null, null]);
    const aceptada = await client.query(LLAMAR_RPC, [
      SOLICITUD,
      RECINTO_ACEPTA,
      "aceptada",
      "Jefa de turno",
      SERVICIO,
    ]);
    const [solicitud] = await comoAdmin(
      client,
      "SELECT estado, destino_final_id, servicio_sala_cama_destino FROM public.solicitud_traslado WHERE id = $1",
      [SOLICITUD],
    );
    const [intentos] = await comoAdmin(
      client,
      `SELECT count(*)::int AS total, count(*) FILTER (WHERE resultado = 'aceptada')::int AS aceptadas
       FROM public.intento_cama WHERE solicitud_id = $1`,
      [SOLICITUD],
    );
    const eventos = await comoAdmin(
      client,
      `SELECT tipo, count(*)::int AS total FROM public.evento
       WHERE agregado = 'solicitud_traslado' AND agregado_id = $1 AND tipo IN ('intento_cama', 'cama_confirmada')
       GROUP BY tipo ORDER BY tipo`,
      [SOLICITUD],
    );
    const cronologia = await comoAdmin<{ intento_antes_de_confirmacion: boolean }>(
      client,
      `SELECT intento.ocurrido_en < confirmacion.ocurrido_en AS intento_antes_de_confirmacion
       FROM public.evento AS intento
       CROSS JOIN public.evento AS confirmacion
       WHERE intento.agregado_id = $1
         AND intento.tipo = 'intento_cama'
         AND intento.datos->>'resultado' = 'aceptada'
         AND confirmacion.agregado_id = $1
         AND confirmacion.tipo = 'cama_confirmada'`,
      [SOLICITUD],
    );

    expect(aceptada.rows).toEqual([{ intento_id: expect.any(String), estado: "programada" }]);
    expect(solicitud).toEqual({
      estado: "programada",
      destino_final_id: RECINTO_ACEPTA,
      servicio_sala_cama_destino: SERVICIO,
    });
    expect(intentos).toEqual({ total: 3, aceptadas: 1 });
    expect(eventos).toEqual([
      { tipo: "cama_confirmada", total: 1 },
      { tipo: "intento_cama", total: 3 },
    ]);
    expect(cronologia).toEqual([{ intento_antes_de_confirmacion: true }]);
  } finally {
    await client.query("ROLLBACK");
    client.release();
  }
});

// RF-28 (Informe 1, Anexo A): el autorizador se identifica por su rol, no por su nombre. La base lo exige aunque
// la llamada llegue directo por PostgREST, sin pasar por el filtro del endpoint.
test("rejects a person's name as the authorizing role with posible_pii and writes no attempt (RF-28)", async () => {
  assertSetupReady(setupError);
  const client = await iniciarComo("gestor_cama");
  try {
    await dejarEnGestionCama(client);
    const error = await capturarError(client, LLAMAR_RPC, [SOLICITUD, RECINTO_ORIGEN, "rechazada", "Juan Pérez", null]);
    expect(error).toMatchObject({ code: "P0001", message: "posible_pii" });
    expect(await contarIntentos(client)).toBe(0);
  } finally {
    await client.query("ROLLBACK");
    client.release();
  }
});

test("rejects every role except gestor_cama with rol_no_autorizado and writes no attempt", async () => {
  assertSetupReady(setupError);
  const client = await iniciarComo("gestor_cama");
  try {
    await dejarEnGestionCama(client);
    for (const rol of ["operadora", "tripulacion", "jefatura", "admin", "auditor"] as const) {
      await actuarComo(client, rol);
      const error = await capturarError(client, LLAMAR_RPC, RECHAZO);
      expect(error, rol).toMatchObject({ code: "42501", message: "rol_no_autorizado" });
    }

    expect(await contarIntentos(client)).toBe(0);
  } finally {
    await client.query("ROLLBACK");
    client.release();
  }
});

test("rejects a request outside en_gestion_cama with estado_invalido, also after it is programmed", async () => {
  assertSetupReady(setupError);
  const client = await iniciarComo("gestor_cama");
  try {
    const registrada = await capturarError(client, LLAMAR_RPC, RECHAZO);
    await dejarEnGestionCama(client);
    await crearRecintoAceptante(client);
    await client.query(LLAMAR_RPC, [SOLICITUD, RECINTO_ACEPTA, "aceptada", "Jefa de turno", SERVICIO]);
    const programada = await capturarError(client, LLAMAR_RPC, RECHAZO);

    expect(registrada).toMatchObject({ code: "P0001", message: "estado_invalido" });
    expect(programada).toMatchObject({ code: "P0001", message: "estado_invalido" });
  } finally {
    await client.query("ROLLBACK");
    client.release();
  }
});

test("rejects a clave that does not require a bed with clave_no_requiere_cama", async () => {
  assertSetupReady(setupError);
  const client = await iniciarComo("gestor_cama");
  try {
    await preparar(
      client,
      `INSERT INTO public.clave_traslado (id, descripcion, tipo, requiere_cama, vigente)
       VALUES (30002, 'Clave sin cama sintética KIN-009', 'destino', FALSE, TRUE)`,
    );
    // La solicitud entra a gestión de cama con la clave que sí requiere cama (KIN-010): cambiar la
    // clave después es lo que permite comprobar que la RPC rechaza una clave sin cama.
    await dejarEnGestionCama(client);
    await preparar(client, "UPDATE public.solicitud_traslado SET clave_id = 30002 WHERE id = $1", [SOLICITUD]);
    const error = await capturarError(client, LLAMAR_RPC, RECHAZO);

    expect(error).toMatchObject({ code: "P0001", message: "clave_no_requiere_cama" });
    expect(await contarIntentos(client)).toBe(0);
  } finally {
    await client.query("ROLLBACK");
    client.release();
  }
});

test("rejects invalid attempt data with the message the API maps to 422", async () => {
  assertSetupReady(setupError);
  const client = await iniciarComo("gestor_cama");
  try {
    await dejarEnGestionCama(client);
    await crearRecintoAceptante(client);
    const casos: Array<{ args: unknown[]; esperado: ErrorBd }> = [
      {
        args: [SOLICITUD, RECINTO_ORIGEN, "otro", "Coordinadora de camas", null],
        esperado: { code: "P0001", message: "resultado_invalido" },
      },
      {
        args: [SOLICITUD, RECINTO_ORIGEN, "rechazada", null, null],
        esperado: { code: "P0001", message: "receptor_requerido" },
      },
      {
        args: [SOLICITUD, RECINTO_ORIGEN, "sin_respuesta", "Coordinadora de camas", null],
        esperado: { code: "P0001", message: "receptor_no_aplica" },
      },
      {
        args: [SOLICITUD, RECINTO_ACEPTA, "aceptada", "Jefa de turno", null],
        esperado: { code: "P0001", message: "servicio_requerido" },
      },
      {
        args: [SOLICITUD, RECINTO_ORIGEN, "rechazada", "Coordinadora de camas", SERVICIO],
        esperado: { code: "P0001", message: "servicio_no_aplica" },
      },
      {
        args: [SOLICITUD, 32000, "rechazada", "Coordinadora de camas", null],
        esperado: { code: "23503" },
      },
    ];
    for (const caso of casos) {
      const error = await capturarError(client, LLAMAR_RPC, caso.args);
      expect(error, JSON.stringify(caso.args)).toMatchObject(caso.esperado);
    }

    expect(await contarIntentos(client)).toBe(0);
  } finally {
    await client.query("ROLLBACK");
    client.release();
  }
});

test("rolls back the attempt when the request update fails, leaving no partial effect", async () => {
  assertSetupReady(setupError);
  const client = await iniciarComo("gestor_cama");
  try {
    await dejarEnGestionCama(client);
    await crearRecintoAceptante(client);
    const error = await capturarError(client, LLAMAR_RPC, [
      SOLICITUD,
      RECINTO_ACEPTA,
      "aceptada",
      "Jefa de turno",
      "x".repeat(81),
    ]);
    const [solicitud] = await comoAdmin<{ estado: string; destino_final_id: number | null }>(
      client,
      "SELECT estado, destino_final_id FROM public.solicitud_traslado WHERE id = $1",
      [SOLICITUD],
    );

    expect(error).toMatchObject({ code: "23514" });
    expect(await contarIntentos(client)).toBe(0);
    expect(solicitud).toEqual({ estado: "en_gestion_cama", destino_final_id: null });
  } finally {
    await client.query("ROLLBACK");
    client.release();
  }
});

test("guards the move to programada for direct updates: needs an accepted attempt for the final destination", async () => {
  assertSetupReady(setupError);
  const client = await iniciarComo("gestor_cama");
  try {
    await dejarEnGestionCama(client);
    await crearRecintoAceptante(client);
    const sinIntento = await capturarError(
      client,
      "UPDATE public.solicitud_traslado SET estado = 'programada' WHERE id = $1",
      [SOLICITUD],
    );
    await preparar(
      client,
      `INSERT INTO public.intento_cama (solicitud_id, recinto_id, consultado_en, receptor_cargo, resultado, gestor_id)
       VALUES ($1, $2, now(), 'Jefa de turno', 'aceptada', $3)`,
      [SOLICITUD, RECINTO_ORIGEN, fixtures.users.gestor_cama],
    );
    const otroDestino = await capturarError(
      client,
      `UPDATE public.solicitud_traslado
       SET estado = 'programada', destino_final_id = $2, servicio_sala_cama_destino = $3 WHERE id = $1`,
      [SOLICITUD, RECINTO_ACEPTA, SERVICIO],
    );
    const [antes] = await comoAdmin<{ estado: string }>(
      client,
      "SELECT estado FROM public.solicitud_traslado WHERE id = $1",
      [SOLICITUD],
    );
    const coincide = await capturarError(
      client,
      `UPDATE public.solicitud_traslado
       SET estado = 'programada', destino_final_id = $2, servicio_sala_cama_destino = $3 WHERE id = $1`,
      [SOLICITUD, RECINTO_ORIGEN, SERVICIO],
    );

    expect(sinIntento).toMatchObject({ code: "P0001", message: "cama_no_confirmada" });
    expect(otroDestino).toMatchObject({ code: "P0001", message: "cama_no_confirmada" });
    expect(antes?.estado).toBe("en_gestion_cama");
    expect(coincide).toBeUndefined();
  } finally {
    await client.query("ROLLBACK");
    client.release();
  }
});

test("rejects a direct INSERT by the gestor: the RPC is the only write path and writes no event", async () => {
  assertSetupReady(setupError);
  const client = await iniciarComo("gestor_cama");
  try {
    await dejarEnGestionCama(client);
    const error = await capturarError(
      client,
      `INSERT INTO public.intento_cama (solicitud_id, recinto_id, consultado_en, receptor_cargo, resultado, gestor_id)
       VALUES ($1, $2, now(), 'Coordinadora de camas', 'rechazada', $3)`,
      [SOLICITUD, RECINTO_ORIGEN, fixtures.users.gestor_cama],
    );
    const eventos = await comoAdmin(
      client,
      "SELECT id FROM public.evento WHERE agregado_id = $1 AND tipo = 'intento_cama'",
      [SOLICITUD],
    );

    expect(error).toMatchObject({ code: "42501" });
    expect(await contarIntentos(client)).toBe(0);
    expect(eventos).toHaveLength(0);
  } finally {
    await client.query("ROLLBACK");
    client.release();
  }
});

test("requires receptor_cargo when there was an answer and forbids it when there was none", async () => {
  assertSetupReady(setupError);
  const client = await iniciarComo("gestor_cama");
  try {
    await dejarEnGestionCama(client);
    // Como owner: la prueba es del CHECK de la tabla, no del privilegio de INSERT (KIN-009, D-47).
    await client.query("RESET ROLE");
    const rechazadaSinReceptor = await capturarError(
      client,
      `INSERT INTO public.intento_cama (solicitud_id, recinto_id, consultado_en, receptor_cargo, resultado, gestor_id)
       VALUES ($1, $2, now(), NULL, 'rechazada', $3)`,
      [SOLICITUD, RECINTO_ORIGEN, fixtures.users.gestor_cama],
    );
    const sinRespuestaConReceptor = await capturarError(
      client,
      `INSERT INTO public.intento_cama (solicitud_id, recinto_id, consultado_en, receptor_cargo, resultado, gestor_id)
       VALUES ($1, $2, now(), 'Coordinadora de camas', 'sin_respuesta', $3)`,
      [SOLICITUD, RECINTO_ORIGEN, fixtures.users.gestor_cama],
    );

    expect(rechazadaSinReceptor).toMatchObject({ code: "23514" });
    expect(sinRespuestaConReceptor).toMatchObject({ code: "23514" });
    expect(await contarIntentos(client)).toBe(0);
  } finally {
    await client.query("ROLLBACK");
    client.release();
  }
});

test("allows at most one accepted attempt per request", async () => {
  assertSetupReady(setupError);
  const client = await iniciarComo("gestor_cama");
  try {
    await dejarEnGestionCama(client);
    await client.query("RESET ROLE");
    const aceptada = `INSERT INTO public.intento_cama (solicitud_id, recinto_id, consultado_en, receptor_cargo, resultado, gestor_id)
       VALUES ($1, $2, now(), 'Jefa de turno', 'aceptada', $3)`;
    await client.query(aceptada, [SOLICITUD, RECINTO_ORIGEN, fixtures.users.gestor_cama]);
    const segunda = await capturarError(client, aceptada, [SOLICITUD, RECINTO_ORIGEN, fixtures.users.gestor_cama]);

    expect(segunda).toMatchObject({ code: "23505" });
  } finally {
    await client.query("ROLLBACK");
    client.release();
  }
});

test("keeps the intento_cama event append-only: an UPDATE by the owner affects no rows", async () => {
  assertSetupReady(setupError);
  const client = await iniciarComo("gestor_cama");
  try {
    await dejarEnGestionCama(client);
    await client.query(LLAMAR_RPC, RECHAZO);
    // El trigger de 00005 devuelve NULL sin RAISE (para conservar la auditoría): 0 filas, sin error.
    await client.query("RESET ROLE");
    const { rowCount } = await client.query(
      "UPDATE public.evento SET tipo = 'manipulado' WHERE agregado_id = $1 AND tipo = 'intento_cama'",
      [SOLICITUD],
    );
    const manipulados = await comoAdmin<{ total: number }>(
      client,
      "SELECT count(*)::int AS total FROM public.evento WHERE tipo = 'manipulado'",
    );

    expect(rowCount).toBe(0);
    expect(manipulados).toEqual([{ total: 0 }]);
  } finally {
    await client.query("ROLLBACK");
    client.release();
  }
});

const SUSPENDER_CUPO = "SELECT estado FROM public.suspender_solicitud_por_cupo($1)";

async function idMotivo(client: PoolClient, nombre: string): Promise<number> {
  const [motivo] = await comoAdmin<{ id: number }>(
    client,
    "SELECT id FROM public.motivo_suspension WHERE nombre = $1",
    [nombre],
  );
  return motivo?.id ?? -1;
}

test("suspends an en_gestion_cama request with motivo cupo after at least one attempt (D-48)", async () => {
  assertSetupReady(setupError);
  const client = await iniciarComo("gestor_cama");
  try {
    await dejarEnGestionCama(client);
    await client.query(LLAMAR_RPC, RECHAZO);
    const { rows } = await client.query(SUSPENDER_CUPO, [SOLICITUD]);
    const [solicitud] = await comoAdmin<{ estado: string; motivo_nombre: string }>(
      client,
      `SELECT s.estado, m.nombre AS motivo_nombre
       FROM public.solicitud_traslado AS s
       JOIN public.motivo_suspension AS m ON m.id = s.motivo_suspension_id
       WHERE s.id = $1`,
      [SOLICITUD],
    );
    const eventos = await comoAdmin<{ datos: Record<string, unknown> }>(
      client,
      "SELECT datos FROM public.evento WHERE agregado_id = $1 AND tipo = 'suspender'",
      [SOLICITUD],
    );

    expect(rows).toEqual([{ estado: "suspendida" }]);
    expect(solicitud).toEqual({ estado: "suspendida", motivo_nombre: "cupo" });
    expect(eventos).toHaveLength(1);
    expect(eventos[0]?.datos).toEqual({
      motivo_suspension_id: await idMotivo(client, "cupo"),
      motivo: "cupo",
    });
  } finally {
    await client.query("ROLLBACK");
    client.release();
  }
});

test("rejects a suspension without any attempt with sin_intentos", async () => {
  assertSetupReady(setupError);
  const client = await iniciarComo("gestor_cama");
  try {
    await dejarEnGestionCama(client);
    const error = await capturarError(client, SUSPENDER_CUPO, [SOLICITUD]);

    expect(error).toMatchObject({ code: "P0001", message: "sin_intentos" });
    const [solicitud] = await comoAdmin<{ estado: string }>(
      client,
      "SELECT estado FROM public.solicitud_traslado WHERE id = $1",
      [SOLICITUD],
    );
    expect(solicitud?.estado).toBe("en_gestion_cama");
  } finally {
    await client.query("ROLLBACK");
    client.release();
  }
});

test("rejects a suspension outside en_gestion_cama with estado_invalido", async () => {
  assertSetupReady(setupError);
  const client = await iniciarComo("gestor_cama");
  try {
    const error = await capturarError(client, SUSPENDER_CUPO, [SOLICITUD]);

    expect(error).toMatchObject({ code: "P0001", message: "estado_invalido" });
  } finally {
    await client.query("ROLLBACK");
    client.release();
  }
});

test("rejects roles other than gestor_cama with rol_no_autorizado and suspends nothing", async () => {
  assertSetupReady(setupError);
  const client = await iniciarComo("gestor_cama");
  try {
    await dejarEnGestionCama(client);
    await client.query(LLAMAR_RPC, RECHAZO);
    for (const rol of ["operadora", "tripulacion", "jefatura", "admin", "auditor"] as const) {
      await actuarComo(client, rol);
      const error = await capturarError(client, SUSPENDER_CUPO, [SOLICITUD]);
      expect(error, rol).toMatchObject({ code: "42501", message: "rol_no_autorizado" });
    }
    const [solicitud] = await comoAdmin<{ estado: string }>(
      client,
      "SELECT estado FROM public.solicitud_traslado WHERE id = $1",
      [SOLICITUD],
    );
    expect(solicitud?.estado).toBe("en_gestion_cama");
  } finally {
    await client.query("ROLLBACK");
    client.release();
  }
});

test("lets the gestor set a motivo only as part of a cupo suspension (D-48)", async () => {
  assertSetupReady(setupError);
  const client = await iniciarComo("gestor_cama");
  try {
    await dejarEnGestionCama(client);
    await client.query(LLAMAR_RPC, RECHAZO);
    const cupo = await idMotivo(client, "cupo");
    const clinico = await idMotivo(client, "clínico");
    const sinCambioDeEstado = await capturarError(
      client,
      "UPDATE public.solicitud_traslado SET motivo_suspension_id = $2 WHERE id = $1",
      [SOLICITUD, cupo],
    );
    const suspensionOtroMotivo = await capturarError(
      client,
      "UPDATE public.solicitud_traslado SET estado = 'suspendida', motivo_suspension_id = $2 WHERE id = $1",
      [SOLICITUD, clinico],
    );
    const [solicitud] = await comoAdmin<{ estado: string }>(
      client,
      "SELECT estado FROM public.solicitud_traslado WHERE id = $1",
      [SOLICITUD],
    );

    expect(sinCambioDeEstado).toMatchObject({ code: "42501" });
    expect(suspensionOtroMotivo).toMatchObject({ code: "42501" });
    expect(solicitud?.estado).toBe("en_gestion_cama");
  } finally {
    await client.query("ROLLBACK");
    client.release();
  }
});

test("rejects a suspension of a clave that does not require a bed with clave_no_requiere_cama", async () => {
  assertSetupReady(setupError);
  const client = await iniciarComo("gestor_cama");
  try {
    await preparar(
      client,
      `INSERT INTO public.clave_traslado (id, descripcion, tipo, requiere_cama, vigente)
       VALUES (30003, 'Clave sin cama sintética KIN-009 suspensión', 'destino', FALSE, TRUE)`,
    );
    await dejarEnGestionCama(client);
    await preparar(client, "UPDATE public.solicitud_traslado SET clave_id = 30003 WHERE id = $1", [SOLICITUD]);
    const error = await capturarError(client, SUSPENDER_CUPO, [SOLICITUD]);

    expect(error).toMatchObject({ code: "P0001", message: "clave_no_requiere_cama" });
  } finally {
    await client.query("ROLLBACK");
    client.release();
  }
});
