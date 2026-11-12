import type { APIContext } from "astro";
import type { PoolClient } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ESPERA_MAXIMA_MS, crearEventoCola } from "../../src/lib/sync/cola";
import { crearTransporteHttp } from "../../src/lib/sync/adaptadores/transporte-http";
import { crearStoreCola, type StoreCola } from "../../src/lib/sync/store-cola";
import { POST as postSync } from "../../src/pages/api/sync";
import { crearAlmacenMemoria } from "../support/almacen-memoria";
import {
  aplicarMigraciones,
  assertSetupReady,
  crearUsuariosSinteticos,
  fixtures,
  limpiar,
  pool,
} from "./_bootstrap";

// KIN-023 (#29): sincronización offline/online contra Postgres real. Reloj y temporizadores inyectados;
// la respuesta HTTP sale del handler real de /api/sync. Los casos ya cubiertos en otros archivos
// (replay en sync-rpc, rechazos en sync-http, backoff en la unidad del sincronizador) no se repiten aquí.

type DbError = { code?: string; message?: string };
type Llamada = { ids: string[]; estados: string[] };

const timestamp = "2026-01-01T12:30:00.000Z";
const requestId = "00000000-0023-4000-8000-000000000900";
const driverId = "00000000-0023-4000-8000-000000000901";
const movilId = 30231;
const baseId = 30232;
const inicio = Date.parse(timestamp);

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

async function asUser(
  client: PoolClient,
  input: { user: string; sql: string; values: unknown[] },
) {
  await client.query("SAVEPOINT sync_kin023");
  try {
    await client.query("SET LOCAL ROLE authenticated");
    await client.query("SELECT set_config('request.jwt.claim.sub', $1, true)", [input.user]);
    const result = await client.query(input.sql, input.values);
    await client.query("RESET ROLE");
    await client.query("RELEASE SAVEPOINT sync_kin023");
    return { rows: result.rows, error: undefined as DbError | undefined };
  } catch (error) {
    await client.query("ROLLBACK TO SAVEPOINT sync_kin023");
    await client.query("RELEASE SAVEPOINT sync_kin023");
    return { rows: [], error: error as DbError };
  }
}

// Una atención despachada por operadora, con la tripulación asignada. Todo se revierte al final.
async function transaccion(action: (client: PoolClient, atencion: string) => Promise<void>): Promise<void> {
  assertSetupReady(setupError);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const tipo = await client.query<{ id: number }>("SELECT id FROM public.tipo_movil WHERE codigo = 'ATS'");
    await client.query(
      `INSERT INTO public.usuario (id, rol_id, nombre_visible, cargo, activo, creado_en)
       VALUES ($1, 3, 'Conductor sintético KIN-023', 'Personal sintético', true, $2)`,
      [driverId, timestamp],
    );
    await client.query(
      `INSERT INTO public.base (id, codigo, nombre, vigente) VALUES ($1, 'B23', 'Base sintética KIN-023', true)`,
      [baseId],
    );
    await client.query(
      `INSERT INTO public.movil (id, numero, tipo_movil_id, base_id, estado)
       VALUES ($1, 'K23-001', $2, $3, 'disponible')`,
      [movilId, tipo.rows[0].id, baseId],
    );
    await client.query(
      `INSERT INTO public.solicitud_traslado
       (id, recibida_en, via_ingreso_id, operadora_id, clave_id, servicio_origen_id,
        paciente_id, destino_solicitado_id, tipo_movil_req_id, estado, programada_para, creada_en)
       VALUES ($1, $2, 30001, $3, 30001, 30001, $4, 30001, $5, 'programada', $2, $2)`,
      [requestId, timestamp, fixtures.users.operadora, fixtures.patientIds[0], tipo.rows[0].id],
    );
    const crew = [
      { usuario_id: fixtures.users.tripulacion, funcion: "tango" },
      { usuario_id: driverId, funcion: "charly" },
    ];
    const despacho = await asUser(client, {
      user: fixtures.users.operadora,
      sql: "SELECT * FROM public.despachar_solicitud($1, $2::smallint, $3::jsonb)",
      values: [requestId, movilId, JSON.stringify(crew)],
    });
    expect(despacho.error).toBeUndefined();
    await action(client, despacho.rows[0].id as string);
  } finally {
    await client.query("ROLLBACK");
    client.release();
  }
}

// Reloj y temporizadores simulados. El store recibe los mismos inyectables que en producción.
function crearEscenario(client: PoolClient, atencion: string) {
  let instante = inicio;
  let caida = false;
  let respuestasPerdidas = 0;
  const llamadas: Llamada[] = [];
  const temporizadores: { id: number; vence: number; fn: () => void }[] = [];
  const programados: number[] = [];
  let siguiente = 1;

  const ahora = (): number => instante;
  const programar = (fn: () => void, ms: number): number => {
    const id = siguiente++;
    programados.push(ms);
    temporizadores.push({ id, vence: instante + Math.max(0, ms), fn });
    return id;
  };
  const cancelar = (id: number): void => {
    const indice = temporizadores.findIndex((temporizador) => temporizador.id === id);
    if (indice >= 0) temporizadores.splice(indice, 1);
  };

  const solicitar = async (_entrada: unknown, init?: RequestInit): Promise<Response> => {
    if (caida) throw new TypeError("Failed to fetch");
    const cuerpo = JSON.parse(String(init?.body ?? "{}")) as { eventos: { id: string }[] };
    const url = new URL("http://localhost/api/sync");
    const contexto = {
      url,
      params: {},
      locals: {
        user: { id: fixtures.users.tripulacion, email: "kin004-tripulacion@kintumed.test", rol: "tripulacion" },
        supabase: {
          rpc: async (_fn: string, { p_eventos }: { p_eventos: unknown }) => {
            const res = await asUser(client, {
              user: fixtures.users.tripulacion,
              sql: "SELECT public.sincronizar_eventos($1::jsonb) AS respuesta",
              values: [JSON.stringify(p_eventos)],
            });
            if (res.error) return { data: null, error: res.error };
            return { data: res.rows[0]?.respuesta ?? null, error: null };
          },
        },
      },
      request: new Request(url, {
        method: "POST",
        headers: { Origin: url.origin, "Content-Type": "application/json" },
        body: JSON.stringify(cuerpo),
      }),
    } as unknown as APIContext;
    const respuesta = (await postSync(contexto)) as Response;
    const json = (await respuesta.clone().json()) as { resultados?: { estado: string }[] };
    llamadas.push({
      ids: cuerpo.eventos.map((evento) => evento.id),
      estados: (json.resultados ?? []).map((resultado) => resultado.estado),
    });
    if (respuestasPerdidas > 0) {
      respuestasPerdidas -= 1;
      throw new TypeError("Failed to fetch");
    }
    return respuesta;
  };

  const almacen = crearAlmacenMemoria();
  const canal = { publicar: () => undefined, suscribirse: () => () => undefined, cerrar: () => undefined };
  const store: StoreCola = crearStoreCola({
    usuarioId: fixtures.users.tripulacion,
    versionManifiesto: "kin023-test",
    almacen,
    transporte: crearTransporteHttp({ solicitar: solicitar as unknown as typeof fetch }),
    ahora,
    programar,
    cancelar,
    canal,
    usuarioVigente: () => fixtures.users.tripulacion,
    alCambiarUsuario: () => () => undefined,
    conBloqueo: (fn) => fn(),
  });

  // Ejecuta, en orden de vencimiento, los temporizadores vencidos hasta `hasta`, esperando cada envío.
  async function avanzarHasta(hasta: number): Promise<void> {
    for (;;) {
      const vencidos = temporizadores.filter((temporizador) => temporizador.vence <= hasta);
      if (!vencidos.length) break;
      vencidos.sort((a, b) => a.vence - b.vence || a.id - b.id);
      const primero = vencidos[0];
      cancelar(primero.id);
      instante = Math.max(instante, primero.vence);
      primero.fn();
      await asentar();
    }
    instante = hasta;
  }

  async function asentar(): Promise<void> {
    for (let i = 0; i < 400; i++) {
      await new Promise((resolver) => setTimeout(resolver, 5));
      if (!store.leerEstado().sincronizando) return;
    }
    throw new Error("El sincronizador no terminó dentro del límite de espera de la prueba.");
  }

  async function conteoPorTipo(): Promise<Record<string, number>> {
    const { rows } = await client.query<{ tipo: string; total: number }>(
      // El despacho lo registra la operadora antes del escenario: no cuenta para la tripulación.
      `SELECT tipo, count(*)::int AS total FROM public.evento
       WHERE agregado_id = $1 AND tipo <> 'hito_despacho' GROUP BY tipo`,
      [atencion],
    );
    return Object.fromEntries(rows.map((fila) => [fila.tipo, fila.total]));
  }

  return {
    store,
    almacen,
    llamadas,
    programados,
    ahora,
    avanzarHasta,
    asentar,
    conteoPorTipo,
    instante: () => instante,
    caer: () => {
      caida = true;
    },
    recuperar: () => {
      caida = false;
    },
    perderRespuesta: (veces: number) => {
      respuestasPerdidas = veces;
    },
    encolar: async (tipo: string, datos: Record<string, unknown>, ocurridoEn: number, uuid?: string) => {
      const evento = crearEventoCola(
        { agregado: "atencion", agregadoId: atencion, tipo, datos },
        {
          usuarioId: fixtures.users.tripulacion,
          versionManifiesto: "kin023-test",
          ahoraMs: ocurridoEn,
          ...(uuid ? { generarUuid: () => uuid } : {}),
        },
      );
      // El evento ocurre ahora: el reloj avanza hasta su instante para que el sincronizador lo considere vencido.
      instante = Math.max(instante, ocurridoEn);
      await almacen.encolar(evento);
      return evento.id;
    },
  };
}


describe("sincronización offline/online contra Postgres real (KIN-023, CP-08, KPI-S4, SLA-02)", () => {
  it("CP-08: 3 hitos, 2 controles y la entrega sin conexión llegan todos a la base tras reconectar", () =>
    transaccion(async (client, atencion) => {
      const escenario = crearEscenario(client, atencion);
      const { store } = escenario;
      await store.iniciar({ intentoInicial: false });

      // Prefijo en línea: salida y recepción.
      await escenario.encolar("hito_salida", { tipoHito: "salida" }, inicio + 1_000);
      await escenario.encolar("hito_recepcion", { tipoHito: "recepcion" }, inicio + 2_000);
      await store.reintentar({ inmediato: false });
      await escenario.asentar();
      expect(await escenario.conteoPorTipo()).toMatchObject({ hito_salida: 1, hito_recepcion: 1 });

      // Sin conexión: transporte, llegada, 2 controles y el hito de entrega. Los controles van antes del hito.
      escenario.caer();
      const fin = inicio + 5_000;
      await escenario.encolar("hito_transporte", { tipoHito: "transporte" }, inicio + 3_000);
      await escenario.encolar("hito_llegada", { tipoHito: "llegada" }, inicio + 3_500);
      await escenario.encolar("control_signos", { glasgow: 14 }, inicio + 4_000);
      await escenario.encolar("control_signos", { glasgow: 13 }, inicio + 4_200);
      await escenario.encolar("hito_entrega", { tipoHito: "entrega" }, fin);
      await escenario.encolar("entrega", {
        recintoId: 9001,
        receptorNombre: "Ana Sintética",
        receptorCargo: "Enfermera sintética",
        conforme: true,
      }, fin + 1_000);
      await store.reintentar({ inmediato: false });
      await escenario.asentar();
      expect(store.leerEstado().pendientes).toBe(6);
      expect(await escenario.conteoPorTipo()).toMatchObject({ hito_salida: 1, hito_recepcion: 1 });

      // Reconexión por el disparador online: el mismo camino que manejarDisparador("online") (store-cola.ts:115).
      escenario.recuperar();
      const inicioReconexion = escenario.instante();
      await store.reintentar({ inmediato: true });
      await escenario.asentar();

      expect(store.leerEstado().pendientes).toBe(0);
      expect(store.leerEstado().enRevision).toBe(0);
      // 0 duplicados: un evento por cada registro enviado.
      expect(await escenario.conteoPorTipo()).toEqual({
        hito_salida: 1,
        hito_recepcion: 1,
        hito_transporte: 1,
        hito_llegada: 1,
        hito_entrega: 1,
        control_signos: 2,
        entrega: 1,
      });
      const { rows } = await client.query<{ estado: string; total: number }>(
        `SELECT a.estado, (SELECT count(*)::int FROM public.entrega_paciente WHERE atencion_id = a.id) AS total
         FROM public.atencion_traslado a WHERE a.id = $1`,
        [atencion],
      );
      expect(rows[0]).toEqual({ estado: "entregada", total: 1 });
      // KPI-S4 / SLA-02: todo sincronizado dentro de 60 s desde la reconexión.
      expect(escenario.instante() - inicioReconexion).toBeLessThanOrEqual(ESPERA_MAXIMA_MS);
    }));

  it("respuesta perdida: el reenvío con el mismo UUID responde duplicado y no crea filas", () =>
    transaccion(async (client, atencion) => {
      const escenario = crearEscenario(client, atencion);
      const { store } = escenario;
      await store.iniciar({ intentoInicial: false });

      escenario.perderRespuesta(1);
      await escenario.encolar(
        "hito_salida",
        { tipoHito: "salida" },
        inicio + 1_000,
        "00000000-0023-4000-8000-000000000a01",
      );
      await store.reintentar({ inmediato: false });
      await escenario.asentar();

      // El servidor confirmó, pero la respuesta no llegó: el evento sigue pendiente en el cliente.
      expect(store.leerEstado().pendientes).toBe(1);
      expect(await escenario.conteoPorTipo()).toEqual({ hito_salida: 1 });

      await escenario.avanzarHasta(escenario.instante() + ESPERA_MAXIMA_MS);
      expect(store.leerEstado().pendientes).toBe(0);
      expect(escenario.llamadas.at(-1)?.estados).toEqual(["duplicado"]);
      expect(await escenario.conteoPorTipo()).toEqual({ hito_salida: 1 });
    }));

  it("UUID divergente: el mismo UUID con otra carga queda en revisión y no se reenvía", () =>
    transaccion(async (client, atencion) => {
      const escenario = crearEscenario(client, atencion);
      const { store } = escenario;
      await store.iniciar({ intentoInicial: false });

      const uuid = "00000000-0023-4000-8000-000000000b01";
      await escenario.encolar("hito_salida", { tipoHito: "salida" }, inicio + 1_000, uuid);
      await store.reintentar({ inmediato: false });
      await escenario.asentar();
      expect(store.leerEstado().pendientes).toBe(0);

      // Mismo UUID, otro contenido (un control en vez de la salida).
      await escenario.encolar("control_signos", { glasgow: 14 }, inicio + 2_000, uuid);
      await store.reintentar({ inmediato: false });
      await escenario.asentar();

      expect(escenario.llamadas.at(-1)?.estados).toEqual(["en_revision"]);
      expect(store.leerEstado().enRevision).toBe(1);
      const enviadosAntes = escenario.llamadas.length;
      await store.reintentar({ inmediato: true });
      await escenario.asentar();
      expect(escenario.llamadas.length).toBe(enviadosAntes);
      expect(await escenario.conteoPorTipo()).toEqual({ hito_salida: 1 });
    }));

  it("fuera de orden: el culpable queda en revisión y los eventos válidos alrededor se liquidan", () =>
    transaccion(async (client, atencion) => {
      const escenario = crearEscenario(client, atencion);
      const { store } = escenario;
      await store.iniciar({ intentoInicial: false });

      await escenario.encolar("hito_salida", { tipoHito: "salida" }, inicio + 500);
      await store.reintentar({ inmediato: false });
      await escenario.asentar();

      // Entrega antes de transporte y llegada: fuera de orden. Recepción y transporte son válidos.
      await escenario.encolar("hito_recepcion", { tipoHito: "recepcion" }, inicio + 1_000);
      await escenario.encolar("hito_entrega", { tipoHito: "entrega" }, inicio + 2_000);
      await escenario.encolar("hito_transporte", { tipoHito: "transporte" }, inicio + 3_000);
      await store.reintentar({ inmediato: false });
      await escenario.asentar();

      expect(await escenario.conteoPorTipo()).toEqual({
        hito_salida: 1,
        hito_recepcion: 1,
        hito_transporte: 1,
      });
      expect(store.leerEstado().enRevision).toBe(1);
      expect(store.leerEstado().pendientes).toBe(0);
    }));

  it("KPI-S4 sin disparador online: tras el backoff, reconectar sincroniza dentro de 60 s", () =>
    transaccion(async (client, atencion) => {
      const escenario = crearEscenario(client, atencion);
      const { store } = escenario;
      await store.iniciar({ intentoInicial: false });

      escenario.caer();
      await escenario.encolar("hito_salida", { tipoHito: "salida" }, inicio + 1_000);
      await store.reintentar({ inmediato: false });
      await escenario.asentar();
      // Varios fallos de red: el backoff crece hasta el tope de 60 s.
      for (let intento = 0; intento < 8; intento++) {
        const ultimo = escenario.programados.at(-1) ?? 1;
        await escenario.avanzarHasta(escenario.instante() + Math.max(ultimo, 1));
      }
      expect(Math.max(...escenario.programados)).toBeLessThanOrEqual(ESPERA_MAXIMA_MS);

      escenario.recuperar();
      const inicioReconexion = escenario.instante();
      await escenario.avanzarHasta(inicioReconexion + ESPERA_MAXIMA_MS);

      expect(store.leerEstado().pendientes).toBe(0);
      expect(await escenario.conteoPorTipo()).toEqual({ hito_salida: 1 });
      expect(escenario.instante() - inicioReconexion).toBeLessThanOrEqual(ESPERA_MAXIMA_MS);
    }));

  it("KPI-S4 multi-lote: 60 eventos sin conexión salen en dos lotes sin esperar entre ellos", () =>
    transaccion(async (client, atencion) => {
      const escenario = crearEscenario(client, atencion);
      const { store } = escenario;
      await store.iniciar({ intentoInicial: false });

      await escenario.encolar("hito_salida", { tipoHito: "salida" }, inicio + 500);
      await store.reintentar({ inmediato: false });
      await escenario.asentar();

      escenario.caer();
      for (let indice = 0; indice < 60; indice++) {
        await escenario.encolar("control_signos", { glasgow: 14 }, inicio + 1_000 + indice);
      }
      await store.reintentar({ inmediato: false });
      await escenario.asentar();
      expect(store.leerEstado().pendientes).toBe(60);

      escenario.recuperar();
      const programadosAntes = escenario.programados.length;
      const inicioReconexion = escenario.instante();
      await store.reintentar({ inmediato: true });
      await escenario.asentar();
      // El primer lote sale al reconectar; el segundo queda programado y corre cuando vence su temporizador.
      const demoraSegundoLote = escenario.programados.slice(programadosAntes);
      await escenario.avanzarHasta(inicioReconexion + ESPERA_MAXIMA_MS);

      const envios = escenario.llamadas.slice(-2);
      expect(envios.map((llamada) => llamada.ids.length)).toEqual([50, 10]);
      expect(store.leerEstado().pendientes).toBe(0);
      expect(await escenario.conteoPorTipo()).toEqual({ hito_salida: 1, control_signos: 60 });
      // Entre los dos lotes no debía haber espera: el segundo lote tendría que salir sin demora.
      expect(demoraSegundoLote).toEqual([0]);
    }));
});
