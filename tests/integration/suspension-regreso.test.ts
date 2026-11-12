import type { PoolClient } from "pg";
import { afterAll, expect, test } from "vitest";
import { generarCasos } from "../../scripts/seed/generar-casos";
import { pool } from "./_bootstrap";

const CASOS = generarCasos();
const OPERADORA = CASOS.usuarios.find((usuario) => usuario.rolId === 1)!.id;
const TRIPULACION = CASOS.usuarios.find((usuario) => usuario.rolId === 3)!.id;
const PLANTILLA = CASOS.solicitudes[0]!.id;
const SOLICITUD = "00000000-0021-4000-8000-000000000501";
const ATENCION = "00000000-0021-4000-8000-000000000502";
const FECHA = "2026-01-01T12:00:00.000Z";

type ErrorBd = { code?: string; message?: string };

async function comoTripulacion(client: PoolClient, codigo: string, id: string, atencionId = ATENCION) {
  await client.query("SAVEPOINT kin021_hito");
  try {
    await client.query("SET LOCAL ROLE authenticated");
    await client.query("SELECT set_config('request.jwt.claim.sub', $1, true)", [TRIPULACION]);
    const result = await client.query(
      `INSERT INTO public.hito_atencion (id, atencion_id, tipo_hito_id, ocurrido_en, registrado_por)
       SELECT $1, $2, id, $3, $4 FROM public.tipo_hito WHERE codigo = $5 RETURNING id`,
      [id, atencionId, FECHA, TRIPULACION, codigo],
    );
    await client.query("RESET ROLE");
    await client.query("RELEASE SAVEPOINT kin021_hito");
    return { rows: result.rows, error: undefined as ErrorBd | undefined };
  } catch (error) {
    await client.query("ROLLBACK TO SAVEPOINT kin021_hito");
    await client.query("RELEASE SAVEPOINT kin021_hito");
    return { rows: [], error: error as ErrorBd };
  }
}

test.each([
  ["despachada", ["despacho"], "salida"],
  ["en_curso", ["despacho", "salida", "recepcion", "transporte", "llegada"], "entrega"],
] as const)("D-93: tripulación registra regreso tras suspensión desde %s", async (estado, anteriores, bloqueado) => {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query(
      `INSERT INTO public.solicitud_traslado
        (id, folio, recibida_en, via_ingreso_id, operadora_id, clave_id, servicio_origen_id,
         sala_cama_origen, solicitante_cargo, solicitante_telefono, paciente_id, destino_solicitado_id,
         tipo_movil_req_id, estado, motivo_suspension_id, creada_en)
       SELECT $1, 21000002, $2, via_ingreso_id, $3, clave_id, servicio_origen_id,
              sala_cama_origen, solicitante_cargo, solicitante_telefono, paciente_id, destino_solicitado_id,
              tipo_movil_req_id, 'suspendida', 9005, $2
       FROM public.solicitud_traslado WHERE id = $4`, [SOLICITUD, FECHA, OPERADORA, PLANTILLA],
    );
    await client.query(
      `INSERT INTO public.atencion_traslado (id, numero_fat, solicitud_id, movil_id, despachador_id, estado)
       SELECT $1, 21000002, $2, id, $3, $4 FROM public.movil WHERE vigente ORDER BY id LIMIT 1`,
      [ATENCION, SOLICITUD, OPERADORA, estado],
    );
    await client.query(
      "INSERT INTO public.tripulante_atencion (atencion_id, usuario_id, funcion) VALUES ($1, $2, 'tango')",
      [ATENCION, TRIPULACION],
    );
    const solicitudSinSuspension = "00000000-0021-4000-8000-000000000503";
    const atencionSinSuspension = "00000000-0021-4000-8000-000000000504";
    await client.query(
      `INSERT INTO public.solicitud_traslado
        (id, folio, recibida_en, via_ingreso_id, operadora_id, clave_id, servicio_origen_id,
         sala_cama_origen, solicitante_cargo, solicitante_telefono, paciente_id, destino_solicitado_id,
         tipo_movil_req_id, estado, motivo_suspension_id, creada_en)
       SELECT $1, 21000003, $2, via_ingreso_id, $3, clave_id, servicio_origen_id,
              sala_cama_origen, solicitante_cargo, solicitante_telefono, paciente_id, destino_solicitado_id,
              tipo_movil_req_id, $5, NULL, $2
       FROM public.solicitud_traslado WHERE id = $4`,
      [solicitudSinSuspension, FECHA, OPERADORA, PLANTILLA, estado],
    );
    await client.query(
      `INSERT INTO public.atencion_traslado (id, numero_fat, solicitud_id, movil_id, despachador_id, estado)
       SELECT $1, 21000003, $2, m.id, $3, $4
       FROM public.movil AS m
       WHERE m.vigente AND m.id <> (
         SELECT a.movil_id FROM public.atencion_traslado AS a WHERE a.id = $5
       )
       ORDER BY m.id LIMIT 1`,
      [atencionSinSuspension, solicitudSinSuspension, OPERADORA, estado, ATENCION],
    );
    await client.query(
      "INSERT INTO public.tripulante_atencion (atencion_id, usuario_id, funcion) VALUES ($1, $2, 'tango')",
      [atencionSinSuspension, TRIPULACION],
    );
    for (const [indice, codigo] of anteriores.entries()) {
      const eventoId = `00000000-0021-4000-8000-${String(600 + indice).padStart(12, "0")}`;
      await client.query(
        `INSERT INTO public.evento (id, agregado, agregado_id, tipo, actor_id, origen, ocurrido_en, recibido_en)
         VALUES ($1, 'atencion', $2, $3, $4, 'pwa', $5, $5)`,
        [eventoId, ATENCION, `hito_${codigo}`, TRIPULACION, FECHA],
      );
      await client.query(
        `INSERT INTO public.hito_atencion (atencion_id, tipo_hito_id, ocurrido_en, registrado_por, evento_id)
         SELECT $1, id, $2, $3, $4 FROM public.tipo_hito WHERE codigo = $5`,
        [ATENCION, FECHA, TRIPULACION, eventoId, codigo],
      );
    }
    const fuera = await comoTripulacion(client, bloqueado, "00000000-0021-4000-8000-000000000701");
    expect(fuera.error).toMatchObject({ code: "P0001", message: "estado_invalido" });
    const regresoAnticipado = await comoTripulacion(
      client, "en_base", "00000000-0021-4000-8000-000000000703",
    );
    expect(regresoAnticipado.error).toMatchObject({ code: "P0001", message: "hito_fuera_de_orden" });
    const fueraDeOrdenSinSuspension = await comoTripulacion(
      client, "regreso", "00000000-0021-4000-8000-000000000704", atencionSinSuspension,
    );
    expect(fueraDeOrdenSinSuspension.error).toMatchObject({ code: "P0001", message: "hito_fuera_de_orden" });
    const regreso = await comoTripulacion(client, "regreso", "00000000-0021-4000-8000-000000000702");
    expect(regreso.error).toBeUndefined();
    expect(regreso.rows).toHaveLength(1);
    const regresoDuplicado = await comoTripulacion(
      client, "regreso", "00000000-0021-4000-8000-000000000707",
    );
    expect(regresoDuplicado.error).toMatchObject({ code: "P0001", message: "hito_duplicado" });
    const enBase = await comoTripulacion(client, "en_base", "00000000-0021-4000-8000-000000000705");
    expect(enBase.error).toBeUndefined();
    expect(enBase.rows).toHaveLength(1);
    const disponible = await comoTripulacion(client, "disponible", "00000000-0021-4000-8000-000000000706");
    expect(disponible.error).toBeUndefined();
    expect(disponible.rows).toHaveLength(1);
    // D-106: en la ruta suspendida `disponible` cierra la atención; después no se acepta ningún hito.
    const trasCierre = await comoTripulacion(client, "regreso", "00000000-0021-4000-8000-000000000708");
    expect(trasCierre.error).toMatchObject({ code: "P0001", message: "estado_invalido" });
  } finally {
    await client.query("ROLLBACK");
    client.release();
  }
});

afterAll(async () => { await pool.end(); });
