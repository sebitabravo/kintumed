import type { PoolClient } from "pg";
import { afterAll, expect, test } from "vitest";
import { generarCasos } from "../../scripts/seed/generar-casos";
import { pool } from "./_bootstrap";

const CASOS = generarCasos();
const OPERADORA = CASOS.usuarios.find((usuario) => usuario.rolId === 1)!.id;
const ORIGEN = "00000000-0021-4000-8000-000000000101";
const FECHA = "2026-01-01T12:00:00.000Z";
const PLANTILLA = CASOS.solicitudes[0]!.id;
const REQUERIMIENTO = CASOS.catalogos.requerimiento[0]!.id;

type ErrorBd = { code?: string; message?: string };

async function transaction(estado: string, run: (client: PoolClient) => Promise<void>): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query(
      `INSERT INTO public.solicitud_traslado
        (id, folio, recibida_en, via_ingreso_id, operadora_id, clave_id, servicio_origen_id,
         sala_cama_origen, solicitante_cargo, solicitante_telefono, paciente_id, destino_solicitado_id,
         tipo_movil_req_id, estado, programada_para, motivo_suspension_id, creada_en)
       SELECT $1, 21000001, $2, via_ingreso_id, $3, clave_id, servicio_origen_id,
              sala_cama_origen, solicitante_cargo, solicitante_telefono, paciente_id, destino_solicitado_id,
              tipo_movil_req_id, $4, $2, CASE WHEN $4 = 'suspendida' THEN 9005 ELSE NULL END, $2
       FROM public.solicitud_traslado WHERE id = $5`,
      [ORIGEN, FECHA, OPERADORA, estado, PLANTILLA],
    );
    await client.query(
      "INSERT INTO public.solicitud_requerimiento (solicitud_id, requerimiento_id) VALUES ($1, $2)",
      [ORIGEN, REQUERIMIENTO],
    );
    await run(client);
  } finally {
    await client.query("ROLLBACK");
    client.release();
  }
}

async function llamar(client: PoolClient, sql: string, values: unknown[], usuario = OPERADORA) {
  await client.query("SAVEPOINT kin021_actor");
  try {
    await client.query("SET LOCAL ROLE authenticated");
    await client.query("SELECT set_config('request.jwt.claim.sub', $1, true)", [usuario]);
    const result = await client.query(sql, values);
    await client.query("RESET ROLE");
    await client.query("RELEASE SAVEPOINT kin021_actor");
    return { rows: result.rows, error: undefined as ErrorBd | undefined };
  } catch (error) {
    await client.query("ROLLBACK TO SAVEPOINT kin021_actor");
    await client.query("RELEASE SAVEPOINT kin021_actor");
    return { rows: [], error: error as ErrorBd };
  }
}

afterAll(async () => { await pool.end(); });

test("la operadora suspende y registra motivo y observación en un evento", async () => {
  await transaction("despachada", async (client) => {
    const result = await llamar(client, "SELECT * FROM public.suspender_solicitud($1, $2::smallint, $3)",
      [ORIGEN, 9005, "Cambio de móvil"]);
    expect(result.error).toBeUndefined();
    expect(result.rows).toEqual([{ estado: "suspendida" }]);
    const evento = await client.query(
      "SELECT tipo, datos FROM public.evento WHERE agregado_id = $1 ORDER BY recibido_en, id", [ORIGEN],
    );
    expect(evento.rows).toEqual([{
      tipo: "suspender",
      datos: { motivo_suspension_id: 9005, motivo: "móvil", observacion: "Cambio de móvil" },
    }]);
  });
});

test("reprogramar crea una hija y su primer evento sin alterar la solicitud origen", async () => {
  await transaction("suspendida", async (client) => {
    const result = await llamar(client, "SELECT * FROM public.reprogramar_solicitud($1, $2)",
      [ORIGEN, "Cambio de horario"]);
    expect(result.error).toBeUndefined();
    const id = result.rows[0].id as string;
    const hija = await client.query(
      "SELECT estado, solicitud_origen_id, observaciones FROM public.solicitud_traslado WHERE id = $1", [id],
    );
    expect(hija.rows).toEqual([{
      estado: "registrada", solicitud_origen_id: ORIGEN, observaciones: "Cambio de horario",
    }]);
    const evento = await client.query(
      `SELECT tipo, estado_anterior, estado_nuevo, datos FROM public.evento
       WHERE agregado_id = $1 ORDER BY recibido_en, id`, [id],
    );
    expect(evento.rows).toEqual([{
      tipo: "reprogramar", estado_anterior: null, estado_nuevo: "registrada", datos: { solicitudOrigenId: ORIGEN },
    }]);
    const origen = await client.query("SELECT estado FROM public.solicitud_traslado WHERE id = $1", [ORIGEN]);
    expect(origen.rows).toEqual([{ estado: "suspendida" }]);
  });
});

const GESTOR = CASOS.usuarios.find((usuario) => usuario.rolId === 2)!.id;
const TRIPULACION = CASOS.usuarios.find((usuario) => usuario.rolId === 3)!.id;
const SUSPENDER = "SELECT * FROM public.suspender_solicitud($1, $2::smallint, $3)";
const REPROGRAMAR = "SELECT * FROM public.reprogramar_solicitud($1, $2)";
const AUSENTE = "00000000-0021-4000-8000-000000000999";

test.each(["en_gestion_cama", "programada", "despachada", "en_curso"])(
  "la operadora suspende desde %s y agrega exactamente un evento",
  async (estado) => {
    await transaction(estado, async (client) => {
      const antes = await client.query(
        "SELECT count(*)::int AS total FROM public.evento WHERE agregado_id = $1", [ORIGEN],
      );
      const result = await llamar(client, SUSPENDER, [ORIGEN, 9005, "  Móvil no disponible  "]);
      expect(result.error).toBeUndefined();
      expect(result.rows).toEqual([{ estado: "suspendida" }]);
      const solicitud = await client.query(
        "SELECT estado, motivo_suspension_id FROM public.solicitud_traslado WHERE id = $1", [ORIGEN],
      );
      expect(solicitud.rows).toEqual([{ estado: "suspendida", motivo_suspension_id: 9005 }]);
      const eventos = await client.query(
        "SELECT tipo, estado_anterior, estado_nuevo, datos FROM public.evento WHERE agregado_id = $1", [ORIGEN],
      );
      expect(eventos.rowCount).toBe(antes.rows[0].total + 1);
      expect(eventos.rows[0]).toEqual({
        tipo: "suspender", estado_anterior: estado, estado_nuevo: "suspendida",
        datos: { motivo_suspension_id: 9005, motivo: "móvil", observacion: "Móvil no disponible" },
      });
    });
  },
);

test.each([9001, 9002, 9003, 9004, 9005])("se admite el motivo de catálogo %i", async (motivo) => {
  await transaction("despachada", async (client) => {
    const result = await llamar(client, SUSPENDER, [ORIGEN, motivo, "  "]);
    expect(result.error).toBeUndefined();
    const evento = await client.query("SELECT datos FROM public.evento WHERE agregado_id = $1", [ORIGEN]);
    expect(evento.rows[0].datos.motivo_suspension_id).toBe(motivo);
    expect(evento.rows[0].datos).not.toHaveProperty("observacion");
  });
});

test.each([
  [null, null, "motivo_requerido"],
  [32000, null, "motivo_invalido"],
  [9005, "a".repeat(301), "observacion_invalida"],
  [9005, "nombre Persona", "observacion_con_pii"],
])("suspensión inválida (%s, %s) no cambia el estado ni crea eventos", async (motivo, observacion, error) => {
  await transaction("despachada", async (client) => {
    const antes = await client.query(
      "SELECT count(*)::int AS total FROM public.evento WHERE agregado_id = $1", [ORIGEN],
    );
    const result = await llamar(client, SUSPENDER, [ORIGEN, motivo, observacion]);
    expect(result.error).toMatchObject({ code: "P0001", message: error });
    const solicitud = await client.query(
      "SELECT estado, motivo_suspension_id FROM public.solicitud_traslado WHERE id = $1", [ORIGEN],
    );
    expect(solicitud.rows).toEqual([{ estado: "despachada", motivo_suspension_id: null }]);
    const despues = await client.query(
      "SELECT count(*)::int AS total FROM public.evento WHERE agregado_id = $1", [ORIGEN],
    );
    expect(despues.rows).toEqual(antes.rows);
  });
});

test.each(["registrada", "rechazada", "suspendida", "entregada"])(
  "no se suspende desde %s", async (estado) => {
    await transaction(estado, async (client) => {
      const result = await llamar(client, SUSPENDER, [ORIGEN, 9005, null]);
      expect(result.error).toMatchObject({ code: "P0001", message: "estado_invalido" });
    });
  },
);

test("cupo de operadora en gestión de cama requiere intento", async () => {
  await transaction("en_gestion_cama", async (client) => {
    const result = await llamar(client, SUSPENDER, [ORIGEN, 9001, null]);
    expect(result.error).toMatchObject({ code: "P0001", message: "sin_intentos" });
    const solicitud = await client.query("SELECT estado FROM public.solicitud_traslado WHERE id = $1", [ORIGEN]);
    expect(solicitud.rows).toEqual([{ estado: "en_gestion_cama" }]);
    const eventos = await client.query(
      "SELECT count(*)::int AS total FROM public.evento WHERE agregado_id = $1", [ORIGEN],
    );
    expect(eventos.rows).toEqual([{ total: 0 }]);
  });
});

test("cupo de operadora en gestión de cama procede con un intento", async () => {
  await transaction("en_gestion_cama", async (client) => {
    await client.query(
      `INSERT INTO public.intento_cama (id, solicitud_id, recinto_id, consultado_en, resultado, gestor_id)
       SELECT '00000000-0021-4000-8000-000000000201', id, destino_solicitado_id, $2, 'sin_respuesta', $3
       FROM public.solicitud_traslado WHERE id = $1`, [ORIGEN, FECHA, GESTOR],
    );
    const result = await llamar(client, SUSPENDER, [ORIGEN, 9001, "Sin cupo"]);
    expect(result.error).toBeUndefined();
    expect(result.rows).toEqual([{ estado: "suspendida" }]);
    const evento = await client.query("SELECT datos FROM public.evento WHERE agregado_id = $1", [ORIGEN]);
    expect(evento.rows).toEqual([{ datos: { motivo_suspension_id: 9001, motivo: "cupo", observacion: "Sin cupo" } }]);
  });
});

test.each([GESTOR, TRIPULACION])("solo la operadora puede ejecutar ambas RPC (%s)", async (usuario) => {
  await transaction("suspendida", async (client) => {
    const suspension = await llamar(client, SUSPENDER, [ORIGEN, 9005, null], usuario);
    expect(suspension.error).toMatchObject({ code: "42501", message: "rol_no_autorizado" });
    const reprogramacion = await llamar(client, REPROGRAMAR, [ORIGEN, null], usuario);
    expect(reprogramacion.error).toMatchObject({ code: "42501", message: "rol_no_autorizado" });
  });
});

test("ambas RPC rechazan solicitudes inexistentes", async () => {
  await transaction("despachada", async (client) => {
    const suspension = await llamar(client, SUSPENDER, [AUSENTE, 9005, null]);
    expect(suspension.error).toMatchObject({ code: "P0002", message: "solicitud_no_encontrada" });
    const reprogramacion = await llamar(client, REPROGRAMAR, [AUSENTE, null]);
    expect(reprogramacion.error).toMatchObject({ code: "P0002", message: "solicitud_no_encontrada" });
  });
});

test("la hija copia todos los requerimientos y conserva intacta la solicitud original", async () => {
  await transaction("suspendida", async (client) => {
    await client.query("UPDATE public.solicitud_requerimiento SET detalle = $2 WHERE solicitud_id = $1", [
      ORIGEN, "Detalle sintético",
    ]);
    const original = await client.query("SELECT * FROM public.solicitud_traslado WHERE id = $1", [ORIGEN]);
    const requerimientos = await client.query(
      "SELECT requerimiento_id, detalle FROM public.solicitud_requerimiento WHERE solicitud_id = $1", [ORIGEN],
    );
    const eventosPrevios = await client.query(
      "SELECT count(*)::int AS total FROM public.evento WHERE agregado_id = $1", [ORIGEN],
    );
    const result = await llamar(client, REPROGRAMAR, [ORIGEN, "  Nuevo horario  "]);
    expect(result.error).toBeUndefined();
    const id = result.rows[0].id;
    const hija = await client.query(
      `SELECT estado, solicitud_origen_id, observaciones, programada_para, dias_espera, motivo_suspension_id,
              clave_final_id, destino_final_id, servicio_sala_cama_destino, operadora_id
       FROM public.solicitud_traslado WHERE id = $1`, [id],
    );
    expect(hija.rows).toEqual([{
      estado: "registrada", solicitud_origen_id: ORIGEN, observaciones: "Nuevo horario", programada_para: null,
      dias_espera: 0, motivo_suspension_id: null, clave_final_id: null, destino_final_id: null,
      servicio_sala_cama_destino: null, operadora_id: OPERADORA,
    }]);
    const copia = await client.query(
      "SELECT requerimiento_id, detalle FROM public.solicitud_requerimiento WHERE solicitud_id = $1", [id],
    );
    expect(copia.rows).toEqual(requerimientos.rows);
    const originalDespues = await client.query("SELECT * FROM public.solicitud_traslado WHERE id = $1", [ORIGEN]);
    expect(originalDespues.rows).toEqual(original.rows);
    const eventosDespues = await client.query(
      "SELECT count(*)::int AS total FROM public.evento WHERE agregado_id = $1", [ORIGEN],
    );
    expect(eventosDespues.rows).toEqual(eventosPrevios.rows);
    const eventosHija = await client.query(
      "SELECT tipo, estado_anterior, estado_nuevo, datos FROM public.evento WHERE agregado_id = $1", [id],
    );
    expect(eventosHija.rows).toEqual([{
      tipo: "reprogramar", estado_anterior: null, estado_nuevo: "registrada", datos: { solicitudOrigenId: ORIGEN },
    }]);
  });
});

test("reprogramar exige origen suspendido y no crea hijas si falla", async () => {
  await transaction("despachada", async (client) => {
    const result = await llamar(client, REPROGRAMAR, [ORIGEN, null]);
    expect(result.error).toMatchObject({ code: "P0001", message: "estado_invalido" });
    const hijas = await client.query(
      "SELECT count(*)::int AS total FROM public.solicitud_traslado WHERE solicitud_origen_id = $1", [ORIGEN],
    );
    expect(hijas.rows).toEqual([{ total: 0 }]);
  });
});

test("no se permite una segunda hija para la misma solicitud", async () => {
  await transaction("suspendida", async (client) => {
    const primera = await llamar(client, REPROGRAMAR, [ORIGEN, null]);
    expect(primera.error).toBeUndefined();
    const segunda = await llamar(client, REPROGRAMAR, [ORIGEN, null]);
    expect(segunda.error).toMatchObject({ code: "P0001", message: "origen_ya_reprogramado" });
    const hijas = await client.query(
      "SELECT count(*)::int AS total FROM public.solicitud_traslado WHERE solicitud_origen_id = $1", [ORIGEN],
    );
    expect(hijas.rows).toEqual([{ total: 1 }]);
  });
});

test("la observación con PII de la hija se rechaza sin crear hija ni evento", async () => {
  await transaction("suspendida", async (client) => {
    const result = await llamar(client, REPROGRAMAR, [ORIGEN, "nombre Persona"]);
    expect(result.error).toMatchObject({ code: "P0001", message: "texto_con_pii" });
    const hijas = await client.query(
      "SELECT count(*)::int AS total FROM public.solicitud_traslado WHERE solicitud_origen_id = $1", [ORIGEN],
    );
    expect(hijas.rows).toEqual([{ total: 0 }]);
  });
});

test("la suspensión conserva el historial previo y solo agrega un evento", async () => {
  await transaction("despachada", async (client) => {
    await client.query(
      `INSERT INTO public.evento
         (id, agregado, agregado_id, tipo, estado_anterior, estado_nuevo, actor_id, origen, ocurrido_en, recibido_en)
       VALUES ('00000000-0021-4000-8000-000000000301', 'solicitud_traslado', $1, 'registrar', NULL,
               'registrada', $2, 'web', $3, $3)`, [ORIGEN, OPERADORA, FECHA],
    );
    const anterior = await client.query("SELECT * FROM public.evento WHERE agregado_id = $1", [ORIGEN]);
    const result = await llamar(client, SUSPENDER, [ORIGEN, 9005, "Desperfecto de móvil"]);
    expect(result.error).toBeUndefined();
    const posterior = await client.query(
      "SELECT * FROM public.evento WHERE agregado_id = $1 ORDER BY ocurrido_en", [ORIGEN],
    );
    expect(posterior.rowCount).toBe(anterior.rowCount! + 1);
    expect(posterior.rows[0]).toEqual(anterior.rows[0]);
    expect(posterior.rows[1]).toMatchObject({ tipo: "suspender", estado_nuevo: "suspendida" });
  });
});

test("KPI-P4: ninguna solicitud suspendida carece de motivo", async () => {
  await transaction("suspendida", async (client) => {
    const resultado = await client.query(
      `SELECT count(*)::int AS total FROM public.solicitud_traslado
       WHERE estado = 'suspendida' AND motivo_suspension_id IS NULL`,
    );
    expect(resultado.rows).toEqual([{ total: 0 }]);
  });
});

test("KPI-P4: rechazo nuevo exige motivo y escribe su id", async () => {
  await transaction("registrada", async (client) => {
    const sql = "SELECT estado FROM public.evaluar_solicitud($1, $2, $3, $4, $5, $6)";
    const sinMotivo = await llamar(client, sql, [ORIGEN, "rechazar", null, null, null, true]);
    expect(sinMotivo.error).toMatchObject({ code: "P0001", message: "motivo_requerido" });
    const antes = await client.query(
      "SELECT count(*)::int AS total FROM public.evento WHERE agregado_id = $1", [ORIGEN],
    );
    expect(antes.rows).toEqual([{ total: 0 }]);
    const conMotivo = await llamar(client, sql, [ORIGEN, "rechazar", null, 2, "Sin móvil", true]);
    expect(conMotivo.error).toBeUndefined();
    expect(conMotivo.rows).toEqual([{ estado: "rechazada" }]);
    const eventos = await client.query(
      "SELECT tipo, datos FROM public.evento WHERE agregado_id = $1", [ORIGEN],
    );
    expect(eventos.rows).toEqual([{
      tipo: "rechazar", datos: { motivo_rechazo_id: 2, observacion: "Sin móvil", servicio_notificado: true },
    }]);
  });
});

test("KPI-P4: suspensión nueva escribe el id de motivo y observación", async () => {
  await transaction("despachada", async (client) => {
    const resultado = await llamar(client, SUSPENDER, [ORIGEN, 9005, "Cambio de móvil"]);
    expect(resultado.error).toBeUndefined();
    const eventos = await client.query("SELECT tipo, datos FROM public.evento WHERE agregado_id = $1", [ORIGEN]);
    expect(eventos.rows).toEqual([{
      tipo: "suspender", datos: { motivo_suspension_id: 9005, motivo: "móvil", observacion: "Cambio de móvil" },
    }]);
  });
});
