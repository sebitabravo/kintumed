import type { APIContext } from "astro";
import type { PoolClient } from "pg";
import { afterAll, beforeAll, expect, test } from "vitest";
import type { registrarSolicitud } from "../../src/actions/registrar-solicitud";
import type { UserRole } from "../../src/db/enums";
import { POST } from "../../src/pages/api/solicitudes";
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

type PgError = { code?: string; message?: string; constraint?: string };

type AltaRpc = Parameters<typeof registrarSolicitud>[1];
type ParametrosRpc = Parameters<AltaRpc["rpc"]>[1];
type ParametrosAlta = Omit<ParametrosRpc, "p_operacion_id"> & {
  p_operacion_id?: string;
  p_solicitante_cargo?: string | null;
  p_dias_espera?: number | null;
  p_edad?: number | null;
  p_prevision?: string | null;
  p_registro_diferido?: boolean;
};

const ALTA_VALIDA: ParametrosAlta = {
  p_clave_id: 30001,
  p_via_ingreso_id: 30001,
  p_servicio_origen_id: 30001,
  p_destino_solicitado_id: 30001,
  p_tipo_movil_req_id: 30001,
  p_paciente_codigo: "PAC-0001",
  p_sala_cama_origen: "Sala 4",
  p_observaciones: null,
  p_requerimientos: [],
};

const LLAMADA = `SELECT id, folio FROM public.registrar_solicitud(
  p_clave_id => $1, p_via_ingreso_id => $2, p_servicio_origen_id => $3,
  p_destino_solicitado_id => $4, p_tipo_movil_req_id => $5,
  p_paciente_codigo => $6, p_sala_cama_origen => $7, p_observaciones => $8, p_requerimientos => $9,
  p_operacion_id => $10)`;

let secuenciaOperacion = 0;
const nuevaOperacion = () => `550e8400-e29b-41d4-a716-${String(++secuenciaOperacion).padStart(12, "0")}`;

const ordenado = (parametros: ParametrosAlta): unknown[] => [
  parametros.p_clave_id,
  parametros.p_via_ingreso_id,
  parametros.p_servicio_origen_id,
  parametros.p_destino_solicitado_id,
  parametros.p_tipo_movil_req_id,
  parametros.p_paciente_codigo,
  parametros.p_sala_cama_origen,
  parametros.p_observaciones,
  parametros.p_requerimientos,
  parametros.p_operacion_id ?? nuevaOperacion(),
];

async function iniciarTransaccion(rol: UserRole = "operadora"): Promise<PoolClient> {
  const client = await pool.connect();
  await client.query("BEGIN");
  await client.query("SET LOCAL ROLE authenticated");
  await client.query("SELECT set_config('request.jwt.claim.sub', $1, true)", [fixtures.users[rol]]);
  return client;
}

// Deja el savepoint intacto cuando el alta funciona, para poder inspeccionar las filas.
async function intentarAlta(
  client: PoolClient,
  parametros: ParametrosAlta = ALTA_VALIDA,
): Promise<{ id?: string; folio?: number; error?: PgError }> {
  await client.query("SAVEPOINT alta_intento");
  try {
    const valores = ordenado(parametros);
    const ampliada = "p_solicitante_cargo" in parametros || "p_dias_espera" in parametros;
    const demografica = "p_edad" in parametros || "p_prevision" in parametros;
    const diferida = "p_registro_diferido" in parametros;
    const resultado = demografica || diferida
      ? await client.query(
        LLAMADA.replace(
          /\)$/,
          `, p_solicitante_cargo => $11, p_dias_espera => $12, p_edad => $13, p_prevision => $14` +
            `${diferida ? ", p_registro_diferido => $15" : ""})`,
        ),
        [
          ...valores,
          parametros.p_solicitante_cargo ?? null,
          parametros.p_dias_espera ?? null,
          parametros.p_edad ?? null,
          parametros.p_prevision ?? null,
          ...(diferida ? [parametros.p_registro_diferido] : []),
        ],
      )
      : ampliada
      ? await client.query(
        LLAMADA.replace(/\)$/, ", p_solicitante_cargo => $11, p_dias_espera => $12)"),
        [...valores, parametros.p_solicitante_cargo ?? null, parametros.p_dias_espera ?? null],
      )
      : await client.query(LLAMADA, valores);
    return resultado.rows[0];
  } catch (error) {
    await client.query("ROLLBACK TO SAVEPOINT alta_intento");
    return { error: error as PgError };
  }
}

async function contarEscrituras(client: PoolClient): Promise<Record<string, number>> {
  const resultado = await client.query(
    `SELECT (SELECT count(*) FROM public.solicitud_traslado)::int AS solicitudes,
            (SELECT count(*) FROM public.evento)::int AS eventos,
            (SELECT count(*) FROM public.paciente)::int AS pacientes`,
  );
  return resultado.rows[0];
}

async function cerrar(client: PoolClient): Promise<void> {
  await client.query("ROLLBACK");
  client.release();
}

test("registra la solicitud y su evento en la misma llamada, con folio de identidad", async () => {
  assertSetupReady(setupError);
  const client = await iniciarTransaccion();
  try {
    const antes = await contarEscriturasAlRolear(client);
    const alta = await intentarAlta(client);
    expect(alta.error).toBeUndefined();
    expect(alta.id).toEqual(expect.any(String));
    expect(alta.folio).toBeGreaterThanOrEqual(10001);

    // Las inspecciones corren como postgres: RLS ocultaría el evento a la operadora.
    await client.query("RESET ROLE");
    const solicitud = await client.query(
      `SELECT folio, estado, operadora_id, paciente_id, sala_cama_origen, observaciones,
              recibida_en = creada_en AS timestamps_coinciden
       FROM public.solicitud_traslado WHERE id = $1`,
      [alta.id],
    );
    expect(solicitud.rows).toEqual([
      {
        folio: alta.folio,
        estado: "registrada",
        operadora_id: fixtures.users.operadora,
        paciente_id: fixtures.patientIds[0],
        sala_cama_origen: "Sala 4",
        observaciones: null,
        timestamps_coinciden: true,
      },
    ]);

    const eventos = await client.query(
      `SELECT agregado, agregado_id, tipo, estado_anterior, estado_nuevo, actor_id, origen,
              ocurrido_en = (SELECT recibida_en FROM public.solicitud_traslado WHERE id = $1) AS ocurrido_coincide,
              recibido_en = (SELECT recibida_en FROM public.solicitud_traslado WHERE id = $1) AS recibido_coincide
       FROM public.evento WHERE agregado_id = $1`,
      [alta.id],
    );
    expect(eventos.rows).toEqual([
      {
        agregado: "solicitud_traslado",
        agregado_id: alta.id,
        tipo: "registrar",
        estado_anterior: null,
        estado_nuevo: "registrada",
        actor_id: fixtures.users.operadora,
        origen: "web",
        ocurrido_coincide: true,
        recibido_coincide: true,
      },
    ]);

    const despues = await contarEscrituras(client);
    expect(despues.solicitudes).toBe(antes.solicitudes + 1);
    expect(despues.eventos).toBe(antes.eventos + 1);
    expect(despues.pacientes).toBe(antes.pacientes);
  } finally {
    await cerrar(client);
  }
});

test("repite un alta con el mismo folio y conserva un solo evento", async () => {
  assertSetupReady(setupError);
  const client = await iniciarTransaccion();
  try {
    const antes = await contarEscriturasAlRolear(client);
    const datos = { ...ALTA_VALIDA, p_operacion_id: nuevaOperacion() };
    const primera = await intentarAlta(client, datos);
    expect(primera.id).toBeTruthy();
    expect(await intentarAlta(client, datos)).toEqual(primera);
    const distinta = await intentarAlta(client, { ...datos, p_sala_cama_origen: "Sala 5" });
    expect(distinta.error).toMatchObject({ code: "23505", message: "operacion_en_conflicto" });
    const despues = await contarEscriturasAlRolear(client);
    expect(despues.solicitudes).toBe(antes.solicitudes + 1);
    expect(despues.eventos).toBe(antes.eventos + 1);
  } finally {
    await cerrar(client);
  }
});

test("los datos logísticos se guardan con el alta y distinguen reintentos divergentes", async () => {
  assertSetupReady(setupError);
  const client = await iniciarTransaccion();
  try {
    const datos = {
      ...ALTA_VALIDA, p_operacion_id: nuevaOperacion(), p_solicitante_cargo: "coordinación de turno", p_dias_espera: 0,
    };
    const alta = await intentarAlta(client, datos);
    expect(alta.id).toBeTruthy();
    expect(await intentarAlta(client, datos)).toEqual(alta);
    for (const cambio of [{ p_dias_espera: 1 }, { p_solicitante_cargo: "gestión de traslados" }]) {
      const resultado = await intentarAlta(client, { ...datos, ...cambio });
      expect(resultado.error).toMatchObject({ code: "23505", message: "operacion_en_conflicto" });
    }
    const anterior = await intentarAlta(client, { ...ALTA_VALIDA, p_operacion_id: datos.p_operacion_id });
    expect(anterior.error).toMatchObject({ code: "23505", message: "operacion_en_conflicto" });
    const { rows } = await client.query(
      "SELECT solicitante_cargo, dias_espera FROM public.solicitud_traslado WHERE id = $1", [alta.id],
    );
    expect(rows).toEqual([{ solicitante_cargo: "coordinación de turno", dias_espera: 0 }]);
  } finally {
    await cerrar(client);
  }
});

test("marca el registro diferido en la solicitud y el evento sin backdating", async () => {
  assertSetupReady(setupError);
  const client = await iniciarTransaccion();
  try {
    const datos = {
      ...ALTA_VALIDA,
      p_operacion_id: nuevaOperacion(),
      p_registro_diferido: true,
    };
    const alta = await intentarAlta(client, datos);
    expect(alta.id).toBeTruthy();
    expect(await intentarAlta(client, datos)).toEqual(alta);
    expect(await intentarAlta(client, { ...datos, p_registro_diferido: false })).toMatchObject({
      error: { code: "23505", message: "operacion_en_conflicto" },
    });

    await client.query("RESET ROLE");
    const solicitud = await client.query(
      `SELECT registro_diferido, recibida_en = transaction_timestamp() AS hora_digitalizacion
       FROM public.solicitud_traslado WHERE id = $1`,
      [alta.id],
    );
    expect(solicitud.rows).toEqual([{ registro_diferido: true, hora_digitalizacion: true }]);

    const evento = await client.query(
      "SELECT datos->>'registro_diferido' AS registro_diferido FROM public.evento WHERE agregado_id = $1",
      [alta.id],
    );
    expect(evento.rows).toEqual([{ registro_diferido: "true" }]);
  } finally {
    await cerrar(client);
  }
});

test("la RPC ampliada recupera un alta sin datos logísticos y rechaza cargo con PII o espera negativa", async () => {
  assertSetupReady(setupError);
  const client = await iniciarTransaccion();
  try {
    const datos = { ...ALTA_VALIDA, p_operacion_id: nuevaOperacion() };
    const alta = await intentarAlta(client, datos);
    expect(alta.id).toBeTruthy();
    expect(await intentarAlta(client, { ...datos, p_solicitante_cargo: null, p_dias_espera: null })).toEqual(alta);
    const antes = await contarEscriturasAlRolear(client);
    const cargo = await intentarAlta(client, { ...ALTA_VALIDA, p_solicitante_cargo: "Nombre Ejemplo" });
    expect(cargo.error).toMatchObject({ code: "P0001", message: "texto_con_pii" });
    const dias = await intentarAlta(client, { ...ALTA_VALIDA, p_dias_espera: -1 });
    expect(dias.error).toMatchObject({ code: "P0001", message: "dias_espera_invalidos" });
    expect(await contarEscriturasAlRolear(client)).toEqual(antes);
  } finally {
    await cerrar(client);
  }
});

test("guarda edad y previsión sintéticas y rechaza reintentos divergentes o valores con PII", async () => {
  assertSetupReady(setupError);
  const client = await iniciarTransaccion();
  try {
    const codigo = await primerCodigoLibre(client);
    const datos = {
      ...ALTA_VALIDA,
      p_paciente_codigo: codigo,
      p_operacion_id: nuevaOperacion(),
      p_edad: 42,
      p_prevision: "Fonasa B",
    };
    const alta = await intentarAlta(client, datos);

    expect(alta.error).toBeUndefined();
    expect(await intentarAlta(client, datos)).toEqual(alta);
    for (const cambio of [{ p_edad: 43 }, { p_prevision: "Isapre" }]) {
      expect(await intentarAlta(client, { ...datos, ...cambio })).toMatchObject({
        error: { code: "23505", message: "operacion_en_conflicto" },
      });
    }
    await client.query("RESET ROLE");
    const paciente = await client.query(
      "SELECT edad, prevision, es_sintetico FROM public.paciente WHERE codigo_sintetico = $1",
      [codigo],
    );
    expect(paciente.rows).toEqual([{ edad: 42, prevision: "Fonasa B", es_sintetico: true }]);
    await client.query("SET LOCAL ROLE authenticated");

    const edadNegativa = await intentarAlta(client, { ...ALTA_VALIDA, p_edad: -1 });
    expect(edadNegativa.error).toMatchObject({ code: "P0001", message: "edad_invalida" });
    const previsionLarga = await intentarAlta(client, { ...ALTA_VALIDA, p_prevision: "P".repeat(21) });
    expect(previsionLarga.error).toMatchObject({ code: "P0001", message: "prevision_invalida" });
    const previsionConPii = await intentarAlta(client, { ...ALTA_VALIDA, p_prevision: "Nombre Sintético" });
    expect(previsionConPii.error).toMatchObject({ code: "P0001", message: "texto_con_pii" });
  } finally {
    await cerrar(client);
  }
});

// El handler real llama a Postgres sobre la conexión de la prueba para que el alta sea reversible.
async function postWithViaIngreso(client: PoolClient, viaIngresoId: number): Promise<Response> {
  const supabase: AltaRpc = {
    async rpc(name, params) {
      expect(name).toBe("registrar_solicitud");
      const alta = await intentarAlta(client, params);
      return alta.error ? { data: null, error: alta.error } : { data: [alta], error: null };
    },
  };
  const url = new URL("http://localhost/api/solicitudes");
  const request = new Request(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: url.origin, "Idempotency-Key": nuevaOperacion() },
    body: JSON.stringify({
      claveId: ALTA_VALIDA.p_clave_id,
      viaIngresoId,
      servicioOrigenId: ALTA_VALIDA.p_servicio_origen_id,
      destinoSolicitadoId: ALTA_VALIDA.p_destino_solicitado_id,
      tipoMovilReqId: ALTA_VALIDA.p_tipo_movil_req_id,
      pacienteCodigo: ALTA_VALIDA.p_paciente_codigo,
    }),
  });
  return POST({
    url,
    request,
    locals: { user: { id: fixtures.users.operadora, rol: "operadora" }, supabase },
  } as APIContext);
}

test("RF-29: persiste el canal de ingreso elegido del catálogo base", async () => {
  assertSetupReady(setupError);
  const client = await iniciarTransaccion();
  try {
    const viaIngresoId = 9002;
    const response = await postWithViaIngreso(client, viaIngresoId);
    expect(response.status).toBe(201);
    const body = await response.json();
    expect(body).toEqual({ ok: true, id: expect.any(String), folio: expect.any(Number) });

    await client.query("RESET ROLE");
    const { rows } = await client.query(
      `SELECT s.via_ingreso_id, v.nombre
       FROM public.solicitud_traslado AS s
       JOIN public.via_ingreso AS v ON v.id = s.via_ingreso_id
       WHERE s.id = $1`,
      [body.id],
    );
    expect(rows).toEqual([{ via_ingreso_id: viaIngresoId, nombre: "teléfono" }]);
  } finally {
    await cerrar(client);
  }
});

test("RF-29: un canal inexistente devuelve 422 dato_invalido sin escrituras", async () => {
  assertSetupReady(setupError);
  const client = await iniciarTransaccion();
  try {
    const missingId = 32767;
    const { rows } = await client.query("SELECT id FROM public.via_ingreso WHERE id = $1", [missingId]);
    expect(rows).toEqual([]);
    const antes = await contarEscriturasAlRolear(client);

    const response = await postWithViaIngreso(client, missingId);

    expect(response.status).toBe(422);
    expect(await response.json()).toEqual({ error: "dato_invalido" });
    expect(await contarEscriturasAlRolear(client)).toEqual(antes);
  } finally {
    await cerrar(client);
  }
});

test("dos altas generan folios distintos y crecientes", async () => {
  assertSetupReady(setupError);
  const client = await iniciarTransaccion();
  try {
    const primera = await intentarAlta(client);
    const segunda = await intentarAlta(client);

    expect(primera.error).toBeUndefined();
    expect(segunda.error).toBeUndefined();
    expect(segunda.folio).toBeGreaterThan(primera.folio!);
  } finally {
    await cerrar(client);
  }
});

test("crea el paciente sintético ausente y reutiliza el existente", async () => {
  assertSetupReady(setupError);
  const client = await iniciarTransaccion();
  try {
    // La semilla puede ocupar códigos bajos: se usa el primer código libre, no uno fijo.
    const codigo = await primerCodigoLibre(client);
    const antes = await contarEscriturasAlRolear(client);
    const primera = await intentarAlta(client, { ...ALTA_VALIDA, p_paciente_codigo: codigo });
    const segunda = await intentarAlta(client, { ...ALTA_VALIDA, p_paciente_codigo: codigo });
    expect(primera.error).toBeUndefined();
    expect(segunda.error).toBeUndefined();

    const despues = await contarEscriturasAlRolear(client);
    expect(despues.pacientes).toBe(antes.pacientes + 1);

    const pacientes = await client.query(
      "SELECT DISTINCT paciente_id FROM public.solicitud_traslado WHERE id = ANY($1::uuid[])",
      [[primera.id, segunda.id]],
    );
    expect(pacientes.rows).toHaveLength(1);

    const sintetico = await client.query("SELECT es_sintetico FROM public.paciente WHERE codigo_sintetico = $1", [
      codigo,
    ]);
    expect(sintetico.rows).toEqual([{ es_sintetico: true }]);
  } finally {
    await cerrar(client);
  }
});

test("solo la operadora registra: otro rol recibe 42501 sin escribir nada", async () => {
  assertSetupReady(setupError);
  const client = await iniciarTransaccion("gestor_cama");
  try {
    const antes = await contarEscriturasAlRolear(client);
    const alta = await intentarAlta(client);

    expect(alta.error).toMatchObject({ code: "42501", message: "rol_no_autorizado" });
    const despues = await contarEscriturasAlRolear(client);
    expect(despues).toEqual(antes);
  } finally {
    await cerrar(client);
  }
});

test("sin sesión autenticada el rol no autoriza (defensa de la función)", async () => {
  assertSetupReady(setupError);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SET LOCAL ROLE authenticated");
    const alta = await intentarAlta(client);

    expect(alta.error).toMatchObject({ code: "42501", message: "rol_no_autorizado" });
  } finally {
    await cerrar(client);
  }
});

test("acepta la clave 11 vigente y la persiste en la solicitud", async () => {
  assertSetupReady(setupError);
  const client = await iniciarTransaccion();
  try {
    const alta = await intentarAlta(client, { ...ALTA_VALIDA, p_clave_id: 11 });
    expect(alta.error).toBeUndefined();
    expect(alta.id).toEqual(expect.any(String));

    const { rows } = await client.query("SELECT clave_id FROM public.solicitud_traslado WHERE id = $1", [alta.id]);
    expect(rows).toEqual([{ clave_id: 11 }]);
  } finally {
    await cerrar(client);
  }
});

test("exige una clave vigente y existente", async () => {
  assertSetupReady(setupError);
  const client = await iniciarTransaccion();
  try {
    const antes = await contarEscriturasAlRolear(client);
    // D-120: 3, 5 y 8 están cargadas pero inactivas. La 9999 no existe.
    for (const claveId of [3, 5, 8, 9999]) {
      const alta = await intentarAlta(client, { ...ALTA_VALIDA, p_clave_id: claveId });
      expect(alta.error, `clave ${claveId}`).toMatchObject({ code: "P0001", message: "clave_no_vigente" });
    }
    const despues = await contarEscriturasAlRolear(client);
    expect(despues).toEqual(antes);
  } finally {
    await cerrar(client);
  }
});

test("exige el patrón PAC-numérico sin escribir nada", async () => {
  assertSetupReady(setupError);
  const client = await iniciarTransaccion();
  try {
    const antes = await contarEscriturasAlRolear(client);
    const minusculas = await intentarAlta(client, { ...ALTA_VALIDA, p_paciente_codigo: "pac-0001" });
    const sufijo = await intentarAlta(client, { ...ALTA_VALIDA, p_paciente_codigo: "PAC-0001x" });

    expect(minusculas.error).toMatchObject({ code: "P0001", message: "paciente_invalido" });
    expect(sufijo.error).toMatchObject({ code: "P0001", message: "paciente_invalido" });
    const despues = await contarEscriturasAlRolear(client);
    expect(despues).toEqual(antes);
  } finally {
    await cerrar(client);
  }
});

test("una falla a mitad del alta no deja efectos parciales", async () => {
  assertSetupReady(setupError);
  const client = await iniciarTransaccion();
  try {
    const antes = await contarEscriturasAlRolear(client);
    const falla = await intentarAlta(client, { ...ALTA_VALIDA, p_tipo_movil_req_id: 3999 });

    expect(falla.error).toMatchObject({ code: "23503" });
    const despues = await contarEscriturasAlRolear(client);
    expect(despues).toEqual(antes);
  } finally {
    await cerrar(client);
  }
});

test("anon no puede ejecutar la función", async () => {
  assertSetupReady(setupError);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SET LOCAL ROLE anon");
    const alta = await intentarAlta(client);

    expect(alta.error).toMatchObject({ code: "42501" });
  } finally {
    await cerrar(client);
  }
});

// Primer código PAC-n libre en la BD actual (determinista: no depende del reloj ni del azar).
async function primerCodigoLibre(client: PoolClient): Promise<string> {
  await client.query("RESET ROLE");
  for (let numero = 9001; numero < 10000; numero += 1) {
    const codigo = `PAC-${numero}`;
    const ocupado = await client.query("SELECT 1 FROM public.paciente WHERE codigo_sintetico = $1", [codigo]);
    if (ocupado.rowCount === 0) return codigo;
  }
  throw new Error("No hay código PAC-n libre entre 9001 y 9999");
}

// Las cuentas se hacen como postgres para que RLS no oculte filas de otros roles.
async function contarEscriturasAlRolear(client: PoolClient): Promise<Record<string, number>> {
  await client.query("RESET ROLE");
  const conteo = await contarEscrituras(client);
  await client.query("SET LOCAL ROLE authenticated");
  return conteo;
}

test("rechaza un texto libre con RUN o nombre marcado aunque la llamada no pase por la aplicación", async () => {
  assertSetupReady(setupError);
  const client = await iniciarTransaccion();
  try {
    for (const observaciones of ["Paciente con RUN 12.345.678-5", "nombre Juan Perez", "Juan Perez llegó estable"]) {
      const alta = await intentarAlta(client, { ...ALTA_VALIDA, p_observaciones: observaciones });

      expect(alta.error, observaciones).toMatchObject({ code: "P0001", message: "texto_con_pii" });
    }
    await client.query("RESET ROLE");
    const { rows } = await client.query<{ n: number }>(
      "SELECT count(*)::int AS n FROM public.solicitud_traslado WHERE observaciones ~* 'juan|12\\.345'",
    );
    expect(rows[0]?.n).toBe(0);
  } finally {
    await cerrar(client);
  }
});

test("rechaza un UPDATE directo que deja datos personales en las observaciones", async () => {
  assertSetupReady(setupError);
  const client = await iniciarTransaccion();
  try {
    const alta = await intentarAlta(client);
    expect(alta.error).toBeUndefined();

    await client.query("RESET ROLE");
    await client.query("SAVEPOINT actualizar_pii");
    let error: PgError | undefined;
    try {
      await client.query("UPDATE public.solicitud_traslado SET observaciones = $2 WHERE id = $1", [
        alta.id,
        "nombre Juan Perez",
      ]);
    } catch (caught) {
      error = caught as PgError;
      await client.query("ROLLBACK TO SAVEPOINT actualizar_pii");
    }
    expect(error).toMatchObject({ code: "P0001", message: "texto_con_pii" });
  } finally {
    await cerrar(client);
  }
});
