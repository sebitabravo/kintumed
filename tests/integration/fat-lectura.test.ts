import { afterAll, afterEach, beforeEach, expect, test } from "vitest";
import type { PoolClient } from "pg";
import { generarCasos } from "../../scripts/seed/generar-casos";
import { pool } from "./_bootstrap";

const CASOS = generarCasos();
const solicitudPorId = new Map(CASOS.solicitudes.map((solicitud) => [solicitud.id, solicitud]));
const atencionConHitoProgramado = CASOS.atenciones.find((atencion) => {
  const solicitud = solicitudPorId.get(atencion.solicitudId);
  const tieneRequerimientos = CASOS.requerimientos.some((fila) => fila.solicitudId === atencion.solicitudId);
  return Boolean(
    solicitud?.programadaPara &&
      tieneRequerimientos &&
      CASOS.hitos.some(
        (hito) => hito.atencionId === atencion.id && hito.ocurridoEn !== solicitud.programadaPara,
      ),
  );
});
if (!atencionConHitoProgramado) {
  throw new Error("La semilla sintética debe incluir una atención asignada con programación e hitos.");
}
const solicitud = solicitudPorId.get(atencionConHitoProgramado.solicitudId)!;
const hitoEsperado = CASOS.hitos.find(
  (hito) => hito.atencionId === atencionConHitoProgramado.id && hito.ocurridoEn !== solicitud.programadaPara,
)!;
const tripulante = CASOS.tripulantes.find((fila) => fila.atencionId === atencionConHitoProgramado.id)!;
const atencionesAsignadas = CASOS.tripulantes
  .filter((fila) => fila.usuarioId === tripulante.usuarioId)
  .map((fila) => fila.atencionId)
  .sort();
const atencionNoAsignada = CASOS.atenciones.find((atencion) => !atencionesAsignadas.includes(atencion.id));
if (!atencionNoAsignada) throw new Error("La semilla sintética debe incluir una atención no asignada al equipo.");

let client: PoolClient | undefined;

beforeEach(async () => {
  client = await pool.connect();
  await client.query("BEGIN");
  await client.query("SET LOCAL ROLE authenticated");
  await client.query("SELECT set_config('request.jwt.claim.sub', $1, true)", [tripulante.usuarioId]);
});

afterEach(async () => {
  if (!client) return;
  try {
    // Las pruebas de lectura no insertan fixtures; rollback también descarta el rol y la identidad local.
    await client.query("ROLLBACK");
  } finally {
    client.release();
    client = undefined;
  }
});

afterAll(async () => {
  await pool.end();
});

function comoIso(valor: Date | string): string {
  return new Date(valor).toISOString();
}

test("RLS lista solo las atenciones asignadas a la tripulación", async () => {
  const lista = await client!.query<{ id: string }>(
    "SELECT id::text AS id FROM public.atencion_traslado ORDER BY id",
  );
  expect(lista.rows.map((fila) => fila.id).sort()).toEqual(atencionesAsignadas);

  const ajena = await client!.query<{ id: string }>(
    "SELECT id::text AS id FROM public.atencion_traslado WHERE id = $1",
    [atencionNoAsignada.id],
  );
  expect(ajena.rows).toEqual([]);
});

test("RLS permite leer datos FAT por FK sin campos clínicos y conserva la hora del hito", async () => {
  const lectura = await client!.query<{
    id: string;
    numero_fat: number;
    estado: string;
    codigo_sintetico: string;
    origen: string;
    destino: string;
    programada_para: Date | string;
    tipo_movil: string;
    hito_id: string;
    hito_codigo: string;
    hito_orden: number;
    hito_ocurrido_en: Date | string;
  }>(
    `SELECT a.id::text AS id, a.numero_fat, a.estado, p.codigo_sintetico,
            origen.nombre || ' · ' || servicio.nombre AS origen, destino.nombre AS destino,
            solicitud.programada_para, tipo_movil.nombre AS tipo_movil,
            hito.id::text AS hito_id, tipo_hito.codigo AS hito_codigo, tipo_hito.orden AS hito_orden,
            hito.ocurrido_en AS hito_ocurrido_en
     FROM public.atencion_traslado AS a
     JOIN public.solicitud_traslado AS solicitud ON solicitud.id = a.solicitud_id
     JOIN public.servicio AS servicio ON servicio.id = solicitud.servicio_origen_id
     JOIN public.recinto AS origen ON origen.id = servicio.recinto_id
     JOIN public.recinto AS destino ON destino.id = solicitud.destino_solicitado_id
     JOIN public.paciente AS p ON p.id = solicitud.paciente_id
     JOIN public.movil AS movil ON movil.id = a.movil_id
     JOIN public.tipo_movil AS tipo_movil ON tipo_movil.id = movil.tipo_movil_id
     JOIN LATERAL (
       SELECT hitos.id, hitos.tipo_hito_id, hitos.ocurrido_en
       FROM public.hito_atencion AS hitos
       WHERE hitos.atencion_id = a.id
         AND hitos.ocurrido_en <> solicitud.programada_para
       ORDER BY hitos.ocurrido_en, hitos.id
       LIMIT 1
     ) AS hito ON TRUE
     JOIN public.tipo_hito AS tipo_hito ON tipo_hito.id = hito.tipo_hito_id
     WHERE a.id = $1`,
    [atencionConHitoProgramado.id],
  );
  expect(lectura.rows).toHaveLength(1);
  const fila = lectura.rows[0]!;
  const servicioOrigen = CASOS.catalogos.servicio.find((item) => item.id === solicitud.servicioOrigenId)!;
  const recintoOrigen = CASOS.catalogos.recinto.find((item) => item.id === servicioOrigen.recintoId)!;
  const recintoDestino = CASOS.catalogos.recinto.find((item) => item.id === solicitud.destinoSolicitadoId)!;
  const movil = CASOS.catalogos.movil.find((item) => item.id === atencionConHitoProgramado.movilId)!;
  const tipoMovil = CASOS.catalogos.tipoMovil.find((item) => item.id === movil.tipoMovilId)!;
  const paciente = CASOS.pacientes.find((item) => item.id === solicitud.pacienteId)!;
  const hitoTipo = CASOS.catalogos.tipoHito.find((item) => item.id === hitoEsperado.tipoHitoId)!;

  expect(fila).toMatchObject({
    id: atencionConHitoProgramado.id,
    numero_fat: atencionConHitoProgramado.numeroFat,
    estado: atencionConHitoProgramado.estado,
    codigo_sintetico: paciente.codigoSintetico,
    origen: `${recintoOrigen.nombre} · ${servicioOrigen.nombre}`,
    destino: recintoDestino.nombre,
    tipo_movil: tipoMovil.nombre,
    hito_id: hitoEsperado.id,
    hito_codigo: hitoTipo.codigo,
    hito_orden: hitoTipo.orden,
  });
  expect(comoIso(fila.programada_para)).toBe(comoIso(solicitud.programadaPara!));
  expect(comoIso(fila.hito_ocurrido_en)).toBe(comoIso(hitoEsperado.ocurridoEn));
  expect(comoIso(fila.hito_ocurrido_en)).not.toBe(comoIso(fila.programada_para));
  expect(Object.keys(fila).sort()).toEqual([
    "codigo_sintetico",
    "destino",
    "estado",
    "hito_codigo",
    "hito_id",
    "hito_ocurrido_en",
    "hito_orden",
    "id",
    "numero_fat",
    "origen",
    "programada_para",
    "tipo_movil",
  ]);
  expect(JSON.stringify(fila)).not.toMatch(/nombre_visible|rut|edad|prevision|diagnostico|observacion|cargo|actor_id/i);

  const requerimientos = await client!.query<{ nombre: string }>(
    `SELECT catalogo.nombre
     FROM public.solicitud_requerimiento AS asignacion
     JOIN public.requerimiento AS catalogo ON catalogo.id = asignacion.requerimiento_id
     WHERE asignacion.solicitud_id = $1
     ORDER BY catalogo.id`,
    [solicitud.id],
  );
  const requerimientosEsperados = CASOS.requerimientos
    .filter((filaRequerimiento) => filaRequerimiento.solicitudId === solicitud.id)
    .map((filaRequerimiento) => CASOS.catalogos.requerimiento.find(
      (catalogo) => catalogo.id === filaRequerimiento.requerimientoId,
    )!.nombre);
  expect(requerimientos.rows.length).toBeGreaterThan(0);
  expect(requerimientos.rows.map((filaRequerimiento) => filaRequerimiento.nombre)).toEqual(requerimientosEsperados);
});
