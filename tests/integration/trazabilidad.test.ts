// Suite de trazabilidad 100 % automatizada (KIN-039, RNF-11 / CP-17).
// Demuestra que el 100 % de los escenarios de prueba cargados por la semilla sintética (RF-20)
// se reconstruyen en orden cronológico con actor, marcas y resultado (cubriendo los 9 estados
// de REQUEST_STATES e integrando hitos de atención); valida caminos rechazados (rol ajeno,
// solicitud inexistente y sintaxis inválida).

import type { PoolClient } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createClient } from "@supabase/supabase-js";
import { generarCasos } from "../../scripts/seed/generar-casos";
import { aplicarCasos } from "../../scripts/seed/persistencia";
import { REQUEST_STATES } from "../../src/db/enums";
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
const IDS_SOLICITUD = CASOS.solicitudes.map((solicitud) => solicitud.id);
const ID_INEXISTENTE = "00000000-0000-4000-8000-000000009999";

let setupError: unknown;
let cliente: PoolClient;
let tokenAuditor: string;
let tokenTripulacion: string;

beforeAll(async () => {
  try {
    await aplicarMigraciones();
    await crearUsuariosSinteticos();

    cliente = await pool.connect();
    const solicitudesCount = await cliente.query<{ total: string }>(
      "SELECT count(*) AS total FROM public.solicitud_traslado WHERE id = ANY($1::uuid[])",
      [IDS_SOLICITUD],
    );
    if (Number(solicitudesCount.rows[0]?.total ?? "0") === 0) {
      await aplicarCasos(cliente, CASOS);
    }

    tokenAuditor = await crearSesionSintetica("auditor");
    tokenTripulacion = await crearSesionSintetica("tripulacion");
  } catch (error) {
    setupError = error;
  }
});

afterAll(async () => {
  try {
    if (cliente) cliente.release();
    await limpiar();
  } finally {
    await pool.end();
  }
});

describe("KIN-039 — Trazabilidad 100 % automatizada (RNF-11, RF-20, CP-17)", () => {
  it("reconstruye el 100 % de las 200 solicitudes sintéticas con cronología, actor y resultado", async () => {
    assertSetupReady(setupError);

    const supabase = createClient(LOCAL_API_URL, LOCAL_ANON_KEY, {
      auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
      global: { headers: { Authorization: `Bearer ${tokenAuditor}` } },
    });

    expect(CASOS.solicitudes).toHaveLength(200);

    const estadosReconstruidos = new Set<string>();
    let solicitudesConAtencion = 0;

    // Ejecución por lotes para balancear concurrencia y no saturar conexiones locales.
    const TAMANO_LOTE = 20;
    for (let i = 0; i < CASOS.solicitudes.length; i += TAMANO_LOTE) {
      const lote = CASOS.solicitudes.slice(i, i + TAMANO_LOTE);
      const resultados = await Promise.all(
        lote.map(async (solicitud) => {
          const res = await cargarHistorialSolicitud(supabase, solicitud.id);
          return { solicitud, res };
        }),
      );

      for (const { solicitud, res } of resultados) {
        expect(res.ok, `Fallo en carga de trazabilidad para solicitud ${solicitud.id}`).toBe(true);
        if (!res.ok) throw new Error(`Se esperaba éxito al cargar solicitud ${solicitud.id}`);

        const atencionesIds = CASOS.atenciones
          .filter((atencion) => atencion.solicitudId === solicitud.id)
          .map((atencion) => atencion.id);
        const eventosEsperados = CASOS.eventos.filter(
          (evento) => evento.agregadoId === solicitud.id || atencionesIds.includes(evento.agregadoId),
        );

        // 1. Número de entradas coincide exactamente con los eventos emitidos.
        expect(res.historial.entradas).toHaveLength(eventosEsperados.length);

        // 2. Cronología: orden ascendente determinista por ocurrido_en con desempate por recibido_en.
        for (let j = 1; j < res.historial.entradas.length; j++) {
          const anterior = res.historial.entradas[j - 1]!;
          const actual = res.historial.entradas[j]!;
          const tiempoAnterior = Date.parse(anterior.ocurridoEn);
          const tiempoActual = Date.parse(actual.ocurridoEn);
          expect(tiempoAnterior <= tiempoActual).toBe(true);
          if (tiempoAnterior === tiempoActual) {
            const tiempoAnteriorRecibido = Date.parse(anterior.recibidoEn);
            const tiempoActualRecibido = Date.parse(actual.recibidoEn);
            expect(tiempoAnteriorRecibido <= tiempoActualRecibido).toBe(true);
          }
        }

        // 3. Integridad de campos: actor (D-72), marcas, hito y resultado en todas las entradas.
        for (const entrada of res.historial.entradas) {
          expect(entrada.actor.trim().length).toBeGreaterThan(0);
          expect(entrada.actor).not.toBe("undefined");
          expect(Number.isFinite(Date.parse(entrada.ocurridoEn))).toBe(true);
          expect(Number.isFinite(Date.parse(entrada.recibidoEn))).toBe(true);
          expect(entrada.hito.trim().length).toBeGreaterThan(0);
          expect(entrada.resultado.trim().length).toBeGreaterThan(0);
        }

        // 4. Estado final reconstruido coincide con el estado persistido de la solicitud.
        expect(res.historial.estadoReconstruido).toBe(solicitud.estado);
        if (res.historial.estadoReconstruido) {
          estadosReconstruidos.add(res.historial.estadoReconstruido);
        }

        // 5. Validar explícitamente reconstrucción integrada de eventos de solicitud e hitos de atención.
        if (atencionesIds.length > 0) {
          solicitudesConAtencion++;
          const eventosSolicitud = eventosEsperados.filter((e) => e.agregadoId === solicitud.id);
          const eventosAtencion = eventosEsperados.filter((e) => atencionesIds.includes(e.agregadoId));
          expect(eventosSolicitud.length).toBeGreaterThan(0);
          expect(eventosAtencion.length).toBeGreaterThan(0);

          const hitosSolicitud = res.historial.entradas.filter(
            (entrada) => entrada.resultado !== "Hito registrado",
          );
          const hitosAtencion = res.historial.entradas.filter(
            (entrada) => entrada.resultado === "Hito registrado",
          );
          expect(hitosSolicitud).toHaveLength(eventosSolicitud.length);
          expect(hitosAtencion).toHaveLength(eventosAtencion.length);
        }
      }
    }

    // Validar que las 200 solicitudes cubran y reconstruyan exitosamente los 9 estados de REQUEST_STATES.
    expect(REQUEST_STATES).toHaveLength(9);
    for (const estado of REQUEST_STATES) {
      expect(estadosReconstruidos.has(estado)).toBe(true);
    }
    expect(solicitudesConAtencion).toBeGreaterThan(0);
  }, 45000);

  describe("caminos rechazados: rol ajeno, solicitud inexistente y datos corruptos", () => {
    it("niega la lectura de historial a un rol sin permiso de consola (tripulación)", async () => {
      assertSetupReady(setupError);

      const supabaseTripulacion = createClient(LOCAL_API_URL, LOCAL_ANON_KEY, {
        auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
        global: { headers: { Authorization: `Bearer ${tokenTripulacion}` } },
      });

      // La tripulación no tiene permiso para consultar solicitudes no asignadas.
      const solicitudAjena = CASOS.solicitudes[0]!;
      const resultado = await cargarHistorialSolicitud(supabaseTripulacion, solicitudAjena.id);
      expect(resultado.ok).toBe(false);
    });

    it("devuelve motivo no_encontrada ante una solicitud inexistente", async () => {
      assertSetupReady(setupError);

      const supabase = createClient(LOCAL_API_URL, LOCAL_ANON_KEY, {
        auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
        global: { headers: { Authorization: `Bearer ${tokenAuditor}` } },
      });

      const resultado = await cargarHistorialSolicitud(supabase, ID_INEXISTENTE);
      expect(resultado).toEqual({ ok: false, motivo: "no_encontrada" });
    });

    it("devuelve motivo error ante un identificador con sintaxis no válida", async () => {
      assertSetupReady(setupError);

      const supabase = createClient(LOCAL_API_URL, LOCAL_ANON_KEY, {
        auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
        global: { headers: { Authorization: `Bearer ${tokenAuditor}` } },
      });

      const resultado = await cargarHistorialSolicitud(supabase, "id-invalido-no-uuid");
      expect(resultado).toEqual({ ok: false, motivo: "error" });
    });
  });
});
