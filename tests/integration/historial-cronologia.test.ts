import { afterAll, beforeAll, expect, test } from "vitest";
import { reconstruirEstado, reconstruirHistorial, type EventoHistorial } from "../../src/lib/solicitud/historial";
import { aplicarMigraciones, assertSetupReady, pool } from "./_bootstrap";

// CP-17 (Informe 2) sin circularidad: el estado y el orden se comparan contra la base y contra literales, no contra
// la misma función que se prueba. Usa la semilla de 200 casos que carga el globalSetup.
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

const ETIQUETAS_LITERALES: Record<string, string> = {
  registrar: "Registro de la solicitud",
  hito_despacho: "Despacho del móvil",
  hito_salida: "Salida del móvil",
  hito_entrega: "Entrega del paciente",
  hito_disponible: "Móvil disponible",
  cerrar: "Cierre de la solicitud",
};

test("CP-17: el estado reconstruido de las 200 solicitudes sintéticas coincide con el de la base", async () => {
  assertSetupReady(setupError);
  const solicitudes = await pool.query<{ id: string; estado: string }>(
    "SELECT id::text, estado FROM public.solicitud_traslado WHERE folio BETWEEN 6001 AND 6200",
  );
  expect(solicitudes.rows).toHaveLength(200);
  const eventos = await pool.query<{
    id: string; agregado: string; agregado_id: string; solicitud_id: string; tipo: string;
    estado_anterior: string | null; estado_nuevo: string | null; datos: Record<string, unknown> | null;
    actor_id: string; origen: string; ocurrido_en: string; recibido_en: string;
  }>(
    `SELECT e.id::text, e.agregado, e.agregado_id::text,
            COALESCE(a.solicitud_id, e.agregado_id)::text AS solicitud_id, e.tipo, e.estado_anterior, e.estado_nuevo,
            e.datos, e.actor_id::text, e.origen, e.ocurrido_en::text, e.recibido_en::text
     FROM public.evento e
     JOIN public.solicitud_traslado s ON s.id = e.agregado_id AND e.agregado = 'solicitud_traslado'
       OR e.agregado = 'atencion' AND s.id = (SELECT solicitud_id FROM public.atencion_traslado WHERE id = e.agregado_id)
     LEFT JOIN public.atencion_traslado a ON a.id = e.agregado_id AND e.agregado = 'atencion'
     WHERE s.folio BETWEEN 6001 AND 6200`,
  );

  const porSolicitud = Map.groupBy(eventos.rows, (fila) => fila.solicitud_id);
  for (const solicitud of solicitudes.rows) {
    const filas = porSolicitud.get(solicitud.id) ?? [];
    const dominio: EventoHistorial[] = filas.map((fila) => ({
      id: fila.id, agregado: fila.agregado, tipo: fila.tipo, estadoAnterior: fila.estado_anterior,
      estadoNuevo: fila.estado_nuevo, datos: fila.datos, actorId: fila.actor_id, origen: fila.origen,
      ocurridoEn: fila.ocurrido_en, recibidoEn: fila.recibido_en,
    }));
    expect(reconstruirEstado(dominio), `estado de ${solicitud.id}`).toBe(solicitud.estado);

    const entradas = reconstruirHistorial(dominio, { recintos: new Map(), motivosRechazo: new Map() });
    const instantes = entradas.map((entrada) => Date.parse(entrada.ocurridoEn));
    expect(instantes, `cronología de ${solicitud.id}`).toEqual([...instantes].sort((a, b) => a - b));
    for (const entrada of entradas) expect(entrada.hito.trim()).not.toBe("");
  }

  // Etiquetas contra literales independientes de la tabla del dominio.
  const tipos = new Set(eventos.rows.map(({ tipo }) => tipo));
  for (const [tipo, etiqueta] of Object.entries(ETIQUETAS_LITERALES)) {
    if (!tipos.has(tipo)) continue;
    const fila = eventos.rows.find((evento) => evento.tipo === tipo)!;
    const [entrada] = reconstruirHistorial(
      [{
        id: fila.id, agregado: fila.agregado, tipo: fila.tipo, estadoAnterior: fila.estado_anterior,
        estadoNuevo: fila.estado_nuevo, datos: fila.datos, actorId: fila.actor_id, origen: fila.origen,
        ocurridoEn: fila.ocurrido_en, recibidoEn: fila.recibido_en,
      }],
      { recintos: new Map(), motivosRechazo: new Map() },
    );
    const esperado = tipo === "hito_salida" && fila.agregado === "solicitud_traslado"
      ? "Inicio del traslado"
      : etiqueta;
    expect(entrada?.hito, tipo).toBe(esperado);
  }
});
