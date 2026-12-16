// Suite de trazabilidad 100 % automatizada (KIN-039, RNF-11 / CP-17).
// Lee las 200 solicitudes de la semilla sintética (RF-20) por PostgREST como `auditor`, bajo RLS
// real, y compara cada entrada con una proyección independiente construida desde `CASOS.eventos`:
// orden por ocurridoEn, recibidoEn e id; actor; marcas; hito; resultado y detalle. El oráculo no
// usa `reconstruirHistorial` ni `ordenarEventos` de producción.

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createClient } from "@supabase/supabase-js";
import { generarCasos, type CasosSeed } from "../../scripts/seed/generar-casos";
import { cargarHistorialSolicitud } from "../../src/lib/supabase/historial";
import {
  aplicarMigraciones,
  assertSetupReady,
  crearSesionSintetica,
  crearUsuariosSinteticos,
  LOCAL_ANON_KEY,
  LOCAL_API_URL,
  limpiar,
  pool,
} from "./_bootstrap";

const CASOS = generarCasos();
const ID_INEXISTENTE = "00000000-0000-4000-8000-000000009999";
const TAMANO_LOTE = 20;

type EventoSeed = CasosSeed["eventos"][number];

// Etiquetas esperadas, independientes de la capa de presentación de producción.
const ETIQUETA_HITO_ESPERADA: Record<string, string> = {
  registrar: "Registro de la solicitud",
  evaluar: "Evaluación de la solicitud",
  programar: "Programación del traslado",
  rechazar: "Rechazo de la solicitud",
  cama_confirmada: "Cama confirmada",
  intento_cama: "Intento de cama",
  suspender: "Suspensión de la solicitud",
  reprogramar: "Reprogramación de la solicitud",
  asignar_movil: "Asignación de móvil",
  hito_salida: "Salida del móvil",
  registrar_entrega: "Registro de entrega",
  cerrar: "Cierre de la solicitud",
  hito_despacho: "Despacho del móvil",
  hito_recepcion: "Recepción en el origen",
  hito_transporte: "En traslado",
  hito_llegada: "Llegada al destino",
  hito_entrega: "Entrega del paciente",
  hito_regreso: "Regreso a la base",
  hito_en_base: "Móvil en base",
  hito_disponible: "Móvil disponible",
};

const ETIQUETA_ESTADO_ESPERADA: Record<string, string> = {
  registrada: "Registrada",
  en_gestion_cama: "En gestión de cama",
  programada: "Programada",
  despachada: "Despachada",
  en_curso: "En curso",
  entregada: "Entregada",
  cerrada: "Cerrada",
  rechazada: "Rechazada",
  suspendida: "Suspendida",
};

const ETIQUETA_INTENTO_ESPERADA: Record<string, string> = {
  aceptada: "Aceptada",
  rechazada: "Rechazada",
  sin_respuesta: "Sin respuesta",
};

let setupError: unknown;
let tokenAuditor: string;
let tokenTripulacion: string;

function clienteConToken(token: string) {
  return createClient(LOCAL_API_URL, LOCAL_ANON_KEY, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
}

function marcaIso(valor: string): string {
  return new Date(valor).toISOString();
}

// Orden esperado por las tres claves del contrato, sin reutilizar el comparador de producción.
function ordenarEventosDeLaSemilla(eventos: readonly EventoSeed[]): EventoSeed[] {
  return [...eventos].sort(
    (primero, segundo) =>
      primero.ocurridoEn.localeCompare(segundo.ocurridoEn) ||
      primero.recibidoEn.localeCompare(segundo.recibidoEn) ||
      primero.id.localeCompare(segundo.id),
  );
}

function eventosDeLaSolicitud(solicitudId: string): EventoSeed[] {
  const atenciones = new Set(
    CASOS.atenciones
      .filter((atencion) => atencion.solicitudId === solicitudId)
      .map((atencion) => atencion.id),
  );
  return CASOS.eventos.filter(
    (evento) => evento.agregadoId === solicitudId || atenciones.has(evento.agregadoId),
  );
}

function resultadoEsperado(evento: EventoSeed): string {
  if (evento.estadoNuevo !== null && Object.hasOwn(ETIQUETA_ESTADO_ESPERADA, evento.estadoNuevo)) {
    return ETIQUETA_ESTADO_ESPERADA[evento.estadoNuevo]!;
  }
  if (evento.tipo.startsWith("hito_")) return "Hito registrado";
  if (evento.tipo === "intento_cama") {
    const resultado = evento.datos.resultado;
    if (typeof resultado !== "string") return "Resultado no disponible";
    return ETIQUETA_INTENTO_ESPERADA[resultado] ?? "Resultado no disponible";
  }
  return "Evento registrado";
}

// La semilla no escribe `programada_para` ni `motivo_rechazo_id`; por eso esos detalles son null.
function detalleEsperado(evento: EventoSeed, recintos: ReadonlyMap<number, string>): string | null {
  switch (evento.tipo) {
    case "intento_cama": {
      const recintoId = evento.datos.recinto_id;
      if (typeof recintoId !== "number" || !Number.isInteger(recintoId)) return null;
      const recinto = recintos.get(recintoId);
      return recinto ? `Recinto: ${recinto}` : null;
    }
    case "evaluar":
      return "Derivada a gestión de cama";
    case "suspender": {
      // La semilla guarda el id del catálogo como texto; el historial muestra su nombre.
      const motivo = CASOS.catalogos.motivoSuspension.find(({ id }) => String(id) === evento.datos.motivo);
      if (!motivo) throw new Error(`La semilla suspende con un motivo fuera del catálogo: ${evento.id}`);
      return `Motivo: ${motivo.nombre}`;
    }
    default:
      return null;
  }
}

function proyectarEsperado(evento: EventoSeed, recintos: ReadonlyMap<number, string>) {
  return {
    ocurridoEn: marcaIso(evento.ocurridoEn),
    recibidoEn: marcaIso(evento.recibidoEn),
    actor: evento.actorId,
    hito: evento.tipo === "hito_salida" && evento.agregado === "solicitud_traslado"
      ? "Inicio del traslado"
      : ETIQUETA_HITO_ESPERADA[evento.tipo] ?? "Evento registrado",
    resultado: resultadoEsperado(evento),
    detalle: detalleEsperado(evento, recintos),
  };
}

beforeAll(async () => {
  try {
    await aplicarMigraciones();
    await crearUsuariosSinteticos();
    tokenAuditor = await crearSesionSintetica("auditor");
    tokenTripulacion = await crearSesionSintetica("tripulacion");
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

describe("KIN-039 — trazabilidad 100 % automatizada (RNF-11, RF-20, CP-17)", () => {
  it("reconstruye las 200 solicitudes con la proyección exacta de la semilla", async () => {
    assertSetupReady(setupError);
    const supabase = clienteConToken(tokenAuditor);
    const recintos = new Map(
      CASOS.catalogos.recinto.map((recinto) => [recinto.id, recinto.nombre]),
    );

    expect(CASOS.solicitudes).toHaveLength(200);
    let solicitudesConEmpate = 0;
    let solicitudesConActoresDistintos = 0;
    const estadosFinales = new Set<string>();

    for (let inicio = 0; inicio < CASOS.solicitudes.length; inicio += TAMANO_LOTE) {
      const lote = CASOS.solicitudes.slice(inicio, inicio + TAMANO_LOTE);
      const resultados = await Promise.all(
        lote.map(async (solicitud) => ({
          solicitud,
          resultado: await cargarHistorialSolicitud(supabase, solicitud.id),
        })),
      );

      for (const { solicitud, resultado } of resultados) {
        expect(resultado.ok, `solicitud ${solicitud.folio}`).toBe(true);
        if (!resultado.ok) throw new Error(`No se pudo cargar el historial del folio ${solicitud.folio}.`);
        const { historial } = resultado;

        const eventos = ordenarEventosDeLaSemilla(eventosDeLaSolicitud(solicitud.id));
        const esperado = eventos.map((evento) => proyectarEsperado(evento, recintos));
        const obtenido = historial.entradas.map((entrada) => ({
          ocurridoEn: marcaIso(entrada.ocurridoEn),
          recibidoEn: marcaIso(entrada.recibidoEn),
          actor: entrada.actor,
          hito: entrada.hito,
          resultado: entrada.resultado,
          detalle: entrada.detalle,
        }));

        expect(obtenido, `folio ${solicitud.folio}`).toEqual(esperado);
        expect(historial.solicitud.id).toBe(solicitud.id);
        expect(historial.solicitud.folio).toBe(solicitud.folio);
        expect(historial.solicitud.estado).toBe(solicitud.estado);
        expect(historial.estadoReconstruido).toBe(solicitud.estado);

        const gruposDeEmpate = new Map<string, EventoSeed[]>();
        for (const evento of eventos) {
          const clave = `${evento.ocurridoEn}|${evento.recibidoEn}`;
          const grupo = gruposDeEmpate.get(clave) ?? [];
          grupo.push(evento);
          gruposDeEmpate.set(clave, grupo);
        }
        for (const grupo of gruposDeEmpate.values()) {
          if (grupo.length < 2) continue;
          const proyecciones = new Set(
            grupo.map((evento) => JSON.stringify(proyectarEsperado(evento, recintos))),
          );
          expect(
            proyecciones.size,
            `empate indistinguible en folio ${solicitud.folio}`,
          ).toBe(grupo.length);
          solicitudesConEmpate++;
        }
        if (new Set(eventos.map((evento) => evento.actorId)).size > 1) {
          solicitudesConActoresDistintos++;
        }
        if (historial.estadoReconstruido) estadosFinales.add(historial.estadoReconstruido);
      }
    }

    // Guardas de la fixture: sin empates ni actores distintos, la comparación no ejercitaría
    // el desempate por id ni el contrato de actor UUID de D-72.
    expect(solicitudesConEmpate).toBeGreaterThan(0);
    expect(solicitudesConActoresDistintos).toBeGreaterThan(0);
    // Cobertura de los nueve estados finales; las transiciones se prueban en
    // tests/integration/transiciones-figura-17.test.ts.
    expect(estadosFinales.size).toBe(9);
  });

  describe("caminos rechazados: rol ajeno, solicitud inexistente e identificador inválido", () => {
    it("RLS oculta a tripulación la solicitud no asignada y auditor la lee como control positivo", async () => {
      assertSetupReady(setupError);
      const solicitud = CASOS.solicitudes[0]!;

      const control = await cargarHistorialSolicitud(clienteConToken(tokenAuditor), solicitud.id);
      expect(control.ok).toBe(true);
      if (!control.ok) throw new Error("El control positivo de auditoría debía leer la solicitud.");

      const denegado = await cargarHistorialSolicitud(
        clienteConToken(tokenTripulacion),
        solicitud.id,
      );
      expect(denegado).toEqual({ ok: false, motivo: "no_encontrada" });
    });

    it("devuelve no_encontrada ante una solicitud inexistente", async () => {
      assertSetupReady(setupError);

      const resultado = await cargarHistorialSolicitud(
        clienteConToken(tokenAuditor),
        ID_INEXISTENTE,
      );
      expect(resultado).toEqual({ ok: false, motivo: "no_encontrada" });
    });

    it("devuelve error ante un identificador con sintaxis UUID inválida", async () => {
      assertSetupReady(setupError);

      const resultado = await cargarHistorialSolicitud(
        clienteConToken(tokenAuditor),
        "id-invalido-no-uuid",
      );
      expect(resultado).toEqual({ ok: false, motivo: "error" });
    });
  });
});
