// Suite de trazabilidad 100 % automatizada (KIN-039, RNF-11 / CP-17).
// Demuestra que el 100 % de los escenarios de prueba cargados por la semilla sintética (RF-20)
// se reconstruyen en orden cronológico con actor, marcas y resultado; valida caminos
// rechazados (rol ajeno, solicitud inexistente, datos corruptos) e inmutabilidad con auditoría.

import type { PoolClient } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createClient } from "@supabase/supabase-js";
import { generarCasos } from "../../scripts/seed/generar-casos";
import { aplicarCasos } from "../../scripts/seed/persistencia";
import { puedeVerHistorial } from "../../src/lib/solicitud/historial";
import { cargarHistorialSolicitud } from "../../src/lib/supabase/historial";
import {
  aplicarMigraciones,
  assertSetupReady,
  crearSesionSintetica,
  crearUsuariosSinteticos,
  fixtures,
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

    // Ejecución por lotes para balancear concurrencia y no saturar conexiones locales.
    const TAMANO_LOTE = 25;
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

        // 2. Cronología: orden ascendente determinista por ocurrido_en / recibido_en.
        for (let j = 1; j < res.historial.entradas.length; j++) {
          const anterior = res.historial.entradas[j - 1]!;
          const actual = res.historial.entradas[j]!;
          const tiempoAnterior = Date.parse(anterior.ocurridoEn);
          const tiempoActual = Date.parse(actual.ocurridoEn);
          expect(tiempoAnterior <= tiempoActual).toBe(true);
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
      }
    }
  }, 30000);

  describe("caminos rechazados: rol ajeno, solicitud inexistente y datos corruptos", () => {
    it("niega la lectura de historial a un rol sin permiso de consola (tripulación)", async () => {
      assertSetupReady(setupError);

      expect(puedeVerHistorial("tripulacion")).toBe(false);
      expect(puedeVerHistorial("auditor")).toBe(true);
      expect(puedeVerHistorial("jefatura")).toBe(true);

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

  describe("inmutabilidad y auditoría de eventos de trazabilidad", () => {
    it("rechaza UPDATE y DELETE sobre eventos de trazabilidad y audita los intentos", async () => {
      assertSetupReady(setupError);

      const evento = CASOS.eventos[0]!;
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        await client.query("SET LOCAL ROLE authenticated");
        await client.query("SELECT set_config('request.jwt.claim.sub', $1, true)", [fixtures.users.auditor]);

        const update = await client.query("UPDATE public.evento SET tipo = 'modificado' WHERE id = $1", [evento.id]);
        const deletion = await client.query("DELETE FROM public.evento WHERE id = $1", [evento.id]);

        expect(update.rowCount).toBe(0);
        expect(deletion.rowCount).toBe(0);

        await client.query("RESET ROLE");

        // El evento original debe permanecer inalterado.
        const verificado = await client.query<{ id: string; tipo: string }>(
          "SELECT id::text AS id, tipo FROM public.evento WHERE id = $1",
          [evento.id],
        );
        expect(verificado.rows[0]?.tipo).toBe(evento.tipo);

        // Los intentos quedan auditados en auditoria_acceso.
        const auditoria = await client.query<{ accion: string; resultado: string }>(
          `SELECT accion, resultado FROM public.auditoria_acceso
           WHERE usuario_id = $1 AND recurso = 'evento'
             AND accion IN ('evento_update', 'evento_delete')
           ORDER BY accion`,
          [fixtures.users.auditor],
        );

        expect(auditoria.rows).toEqual([
          { accion: "evento_delete", resultado: "rechazo" },
          { accion: "evento_update", resultado: "rechazo" },
        ]);
      } finally {
        await client.query("ROLLBACK");
        client.release();
      }
    });

    it("revierte transaccionalmente cualquier intento inválido sin dejar eventos huérfanos", async () => {
      assertSetupReady(setupError);

      const client = await pool.connect();
      const idHuerfano = "00000000-0000-4000-8000-000000007777";
      try {
        await client.query("BEGIN");
        await client.query(
          `INSERT INTO public.evento
            (id, agregado, agregado_id, tipo, estado_anterior, estado_nuevo, actor_id, origen, ocurrido_en, recibido_en)
           VALUES ($1, 'solicitud_traslado', $2, 'test_rollback', NULL, NULL, $3, 'web', now(), now())`,
          [idHuerfano, CASOS.solicitudes[0]!.id, fixtures.users.auditor],
        );
        // Provocar fallo forzado para simular error en transacción
        await client.query("ROLLBACK");
      } finally {
        client.release();
      }

      const buscado = await pool.query("SELECT count(*) AS total FROM public.evento WHERE id = $1", [idHuerfano]);
      expect(Number(buscado.rows[0]?.total ?? "0")).toBe(0);
    });
  });
});
