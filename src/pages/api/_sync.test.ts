import type { APIContext } from "astro";
import { describe, expect, it, vi } from "vitest";
import { USER_ROLES, type UserRole } from "@/db/enums";
import { crearEventoCola, type EventoCola } from "@/lib/sync/cola";
import { crearTransporteHttp } from "@/lib/sync/adaptadores/transporte-http";
import type { EventoSync } from "@/lib/sync/protocolo";
import { crearSincronizador } from "@/lib/sync/sincronizador";
import { crearAlmacenMemoria } from "../../../tests/support/almacen-memoria";
import { POST } from "./sync";

const USUARIO_ID = "550e8400-e29b-41d4-a716-446655440020";
const OTRO_USUARIO_ID = "550e8400-e29b-41d4-a716-446655440099";
const ATENCION_ID = "550e8400-e29b-41d4-a716-446655440010";
const AHORA = Date.parse("2026-10-31T12:00:00.000Z");

const uuid = (indice: number): string =>
  `550e8400-e29b-41d4-a716-44665544${String(indice).padStart(4, "0")}`;

const eventoSync = (indice = 1, cambios: Partial<EventoSync> = {}): EventoSync => ({
  id: uuid(indice),
  usuarioId: USUARIO_ID,
  agregado: "atencion",
  agregadoId: ATENCION_ID,
  tipo: "hito_salida",
  ocurridoEn: new Date(AHORA + indice * 1_000).toISOString(),
  datos: { tipoHito: "salida" },
  ...cambios,
});

const eventoCola = (indice = 1, cambios: Partial<EventoCola> = {}): EventoCola => ({
  ...crearEventoCola(
    {
      agregado: "atencion",
      agregadoId: ATENCION_ID,
      tipo: "hito_salida",
      datos: { tipoHito: "salida" },
    },
    {
      usuarioId: USUARIO_ID,
      ahoraMs: AHORA + indice * 1_000,
      generarUuid: () => uuid(indice),
    },
  ),
  ...cambios,
});

interface OpcionesLlamada {
  rol?: UserRole | null;
  usuarioId?: string;
  origin?: string;
  cuerpo?: unknown;
  cuerpoCrudo?: string;
  rpc?: ReturnType<typeof vi.fn>;
}

async function llamarSync(opciones: OpcionesLlamada = {}): Promise<{
  respuesta: Response;
  rpc: ReturnType<typeof vi.fn>;
}> {
  const rpc =
    opciones.rpc ??
    vi.fn().mockResolvedValue({
      data: { resultados: [{ id: uuid(1), estado: "aceptado" }] },
      error: null,
    });
  const rol = opciones.rol === undefined ? "tripulacion" : opciones.rol;
  const url = new URL("http://localhost:4321/api/sync");
  const request = new Request(url, {
    method: "POST",
    headers: {
      Origin: opciones.origin ?? url.origin,
      "Content-Type": "application/json",
    },
    body: opciones.cuerpoCrudo ?? JSON.stringify(opciones.cuerpo ?? { eventos: [eventoSync(1)] }),
  });

  const context = {
    url,
    request,
    locals: {
      user: rol
        ? {
            id: opciones.usuarioId ?? USUARIO_ID,
            email: `${rol}@kintumed.test`,
            rol,
          }
        : null,
      supabase: { rpc },
    },
  } as unknown as APIContext;

  const respuesta = (await POST(context)) as Response;
  return { respuesta, rpc };
}

describe("POST /api/sync (KIN-018, CU-22)", () => {
  it("rechaza origen inválido con 403 antes de tocar sesión o BD", async () => {
    const { respuesta, rpc } = await llamarSync({
      rol: null,
      origin: "https://ajeno.invalid",
    });
    expect(respuesta.status).toBe(403);
    expect(await respuesta.json()).toEqual({ error: "origen_invalido" });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("rechaza peticiones sin sesión con 401 sesion_requerida", async () => {
    const { respuesta, rpc } = await llamarSync({ rol: null });
    expect(respuesta.status).toBe(401);
    expect(await respuesta.json()).toEqual({ error: "sesion_requerida" });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("rechaza todos los roles distintos de tripulacion con 403 rol_no_autorizado", async () => {
    for (const rol of USER_ROLES.filter((r) => r !== "tripulacion")) {
      const { respuesta, rpc } = await llamarSync({ rol });
      expect(respuesta.status).toBe(403);
      expect(await respuesta.json()).toEqual({ error: "rol_no_autorizado" });
      expect(rpc).not.toHaveBeenCalled();
    }
  });

  it("rechaza JSON malformado, lote vacío y lote > 50 eventos con 400 sin efectos", async () => {
    const malformado = await llamarSync({ cuerpoCrudo: "{" });
    expect(malformado.respuesta.status).toBe(400);
    expect(await malformado.respuesta.json()).toEqual({ error: "datos_invalidos" });
    expect(malformado.rpc).not.toHaveBeenCalled();

    const vacio = await llamarSync({ cuerpo: { eventos: [] } });
    expect(vacio.respuesta.status).toBe(400);
    expect(await vacio.respuesta.json()).toEqual({ error: "datos_invalidos" });
    expect(vacio.rpc).not.toHaveBeenCalled();

    const excedido = await llamarSync({
      cuerpo: { eventos: Array.from({ length: 51 }, (_, i) => eventoSync(i + 1)) },
    });
    expect(excedido.respuesta.status).toBe(400);
    expect(await excedido.respuesta.json()).toEqual({ error: "datos_invalidos" });
    expect(excedido.rpc).not.toHaveBeenCalled();
  });

  it("limita los bytes recibidos sin depender de Content-Length", async () => {
    const cuerpo = JSON.stringify({ eventos: [eventoSync()] });
    const respuesta = await llamarSync({ cuerpoCrudo: `${cuerpo}${" ".repeat(131_072)}` });
    expect(respuesta.respuesta.status).toBe(413);
    expect(await respuesta.respuesta.json()).toEqual({ error: "cuerpo_demasiado_grande" });
    expect(respuesta.rpc).not.toHaveBeenCalled();
  });

  it("rechaza con 422 hora_fuera_de_rango un evento con hora futura (2099) sin llamar a la RPC", async () => {
    const { respuesta, rpc } = await llamarSync({
      cuerpo: { eventos: [eventoSync(1), eventoSync(2, { ocurridoEn: "2099-01-01T00:00:00.000Z" })] },
    });
    expect(respuesta.status).toBe(422);
    expect(await respuesta.json()).toEqual({ error: "hora_fuera_de_rango" });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("responde 400 datos_invalidos, sin lanzar, a datos anidados a gran profundidad", async () => {
    const profundidad = 5_000;
    const anidado = `${'{"a":'.repeat(profundidad)}1${"}".repeat(profundidad)}`;
    const evento = JSON.stringify(eventoSync(1)).replace('{"tipoHito":"salida"}', anidado);
    const { respuesta, rpc } = await llamarSync({ cuerpoCrudo: `{"eventos":[${evento}]}` });
    expect(respuesta.status).toBe(400);
    expect(await respuesta.json()).toEqual({ error: "datos_invalidos" });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("rechaza el lote completo con 403 usuario_no_coincide si algún evento tiene otro usuarioId (N117-03)", async () => {
    const { respuesta, rpc } = await llamarSync({
      cuerpo: {
        eventos: [
          eventoSync(1),
          eventoSync(2, { usuarioId: OTRO_USUARIO_ID }),
        ],
      },
    });
    expect(respuesta.status).toBe(403);
    expect(await respuesta.json()).toEqual({ error: "usuario_no_coincide" });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("rechaza el lote completo con 422 dato_invalido si algún evento tiene carga inválida (0 efectos parciales)", async () => {
    const { respuesta, rpc } = await llamarSync({
      cuerpo: {
        eventos: [
          eventoSync(1),
          eventoSync(2, { tipo: "hito_salida", datos: { tipoHito: "entrega" } }),
        ],
      },
    });
    expect(respuesta.status).toBe(422);
    expect(await respuesta.json()).toEqual({ error: "dato_invalido" });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("envía a la RPC un incidente con descripción válida", async () => {
    const incidente = eventoSync(1, {
      tipo: "incidente",
      datos: { tipoIncidenteId: 3, impideContinuar: false, descripcion: "Vía cortada sintética" },
    });
    const { respuesta, rpc } = await llamarSync({ cuerpo: { eventos: [incidente] } });
    expect(respuesta.status).toBe(200);
    expect(rpc).toHaveBeenCalledWith("sincronizar_eventos", { p_eventos: [incidente] });
  });

  it.each(["", "  "])("rechaza la descripción vacía %j sin llamar a la RPC", async (descripcion) => {
    const incidente = eventoSync(1, {
      tipo: "incidente",
      datos: { tipoIncidenteId: 3, impideContinuar: false, descripcion },
    });
    const { respuesta, rpc } = await llamarSync({ cuerpo: { eventos: [incidente] } });
    expect(respuesta.status).toBe(422);
    expect(await respuesta.json()).toEqual({ error: "dato_invalido" });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("rechaza datos con claves ajenas al evento con 400 datos_invalidos", async () => {
    const { respuesta, rpc } = await llamarSync({
      cuerpo: {
        eventos: [eventoSync(1, { datos: { tipoHito: "salida", nota: "texto libre" } })],
      },
    });
    expect(respuesta.status).toBe(400);
    expect(await respuesta.json()).toEqual({ error: "datos_invalidos" });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("acepta un lote válido de hasta 50 eventos y delega a la RPC sincronizar_eventos", async () => {
    const cincuenta = Array.from({ length: 50 }, (_, i) => eventoSync(i + 1));
    const resultadosEsperados = cincuenta.map((e) => ({ id: e.id, estado: "aceptado" as const }));
    const rpc = vi.fn().mockResolvedValue({
      data: { resultados: resultadosEsperados },
      error: null,
    });

    const { respuesta } = await llamarSync({
      cuerpo: { eventos: cincuenta },
      rpc,
    });

    expect(respuesta.status).toBe(200);
    expect(await respuesta.json()).toEqual({ resultados: resultadosEsperados });
    expect(rpc).toHaveBeenCalledWith("sincronizar_eventos", { p_eventos: cincuenta });
  });

  it("traduce errores de la RPC y falla con 500 si la RPC devuelve una forma inválida", async () => {
    const conflicto = await llamarSync({
      rpc: vi.fn().mockResolvedValue({
        data: null,
        error: { code: "P0001", message: "hito_fuera_de_orden" },
      }),
    });
    expect(conflicto.respuesta.status).toBe(409);
    expect(await conflicto.respuesta.json()).toEqual({ error: "hito_fuera_de_orden" });

    const respuestaInvalida = await llamarSync({
      rpc: vi.fn().mockResolvedValue({ data: { resultados: "invalido" }, error: null }),
    });
    expect(respuestaInvalida.respuesta.status).toBe(500);
    expect(await respuestaInvalida.respuesta.json()).toEqual({ error: "error_interno" });
  });

  it("registra la forma inválida de la RPC en console.error antes de responder 500", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const { respuesta } = await llamarSync({
        rpc: vi.fn().mockResolvedValue({ data: { resultados: "invalido" }, error: null }),
      });
      expect(respuesta.status).toBe(500);
      expect(await respuesta.json()).toEqual({ error: "error_interno" });
      expect(errorSpy).toHaveBeenCalledWith("respuesta_rpc_invalida", {
        issues: [expect.objectContaining({ path: ["resultados"] })],
      });
    } finally {
      errorSpy.mockRestore();
    }
  });

  it("registra en console.error y responde 500 error_interno ante un error no mapeado de la RPC", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const { respuesta } = await llamarSync({
        rpc: vi.fn().mockResolvedValue({
          data: null,
          error: { code: "XX000", message: "fallo_inesperado" },
        }),
      });
      expect(respuesta.status).toBe(500);
      expect(await respuesta.json()).toEqual({ error: "error_interno" });
      expect(errorSpy).toHaveBeenCalledWith("error_interno_sync", {
        code: "XX000",
      });
    } finally {
      errorSpy.mockRestore();
    }
  });

  it("cubre desconexión, respuesta perdida (replay duplicado), UUID divergente (en_revision) y fuera de orden", async () => {
    let sinRed = true;
    let perderRespuesta = false;

    const rpc = vi
      .fn()
      .mockResolvedValueOnce({
        data: { resultados: [{ id: uuid(1), estado: "aceptado" }] },
        error: null,
      })
      .mockResolvedValueOnce({
        data: { resultados: [{ id: uuid(1), estado: "duplicado" }] },
        error: null,
      })
      .mockResolvedValueOnce({
        data: null,
        error: { code: "P0001", message: "hito_fuera_de_orden" },
      })
      .mockResolvedValueOnce({
        data: null,
        error: { code: "P0001", message: "hito_fuera_de_orden" },
      })
      .mockResolvedValueOnce({
        data: null,
        error: { code: "P0001", message: "hito_fuera_de_orden" },
      })
      .mockResolvedValueOnce({
        data: { resultados: [{ id: uuid(3), estado: "aceptado" }] },
        error: null,
      })
      .mockResolvedValueOnce({
        data: { resultados: [{ id: uuid(1), estado: "en_revision" }] },
        error: null,
      });

    const solicitar = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      if (sinRed) throw new TypeError("Failed to fetch");
      const { respuesta } = await llamarSync({
        cuerpoCrudo: String(init?.body ?? ""),
        rpc,
      });
      if (perderRespuesta) {
        perderRespuesta = false;
        throw new TypeError("Network connection lost after commit");
      }
      return respuesta;
    }) as unknown as typeof fetch;

    const e1 = eventoCola(1);
    const almacen = crearAlmacenMemoria([e1]);
    const transporte = crearTransporteHttp({ solicitar });
    const sincronizador = crearSincronizador({
      usuarioId: USUARIO_ID,
      almacen,
      transporte,
      ahora: () => AHORA,
    });

    await sincronizador.intentar({ inmediato: true });
    expect(await almacen.listar()).toHaveLength(1);
    expect(rpc).not.toHaveBeenCalled();

    sinRed = false;
    perderRespuesta = true;
    await sincronizador.intentar({ inmediato: true });
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(await almacen.listar()).toHaveLength(1);

    await sincronizador.intentar({ inmediato: true });
    expect(rpc).toHaveBeenCalledTimes(2);
    expect(await almacen.listar()).toEqual([]);

    const divergente = eventoCola(1, {
      ocurridoEn: new Date(AHORA + 9_000).toISOString(),
    });
    const fueraDeOrden = eventoCola(2, {
      tipo: "hito_entrega",
      datos: { tipoHito: "entrega" },
    });
    const valido = eventoCola(3, {
      tipo: "checklist_marcado",
      datos: { tipo: "preparacion", itemId: 1 },
    });
    const almacenMixto = crearAlmacenMemoria([divergente, fueraDeOrden, valido]);
    const sincMixto = crearSincronizador({
      usuarioId: USUARIO_ID,
      almacen: almacenMixto,
      transporte,
      ahora: () => AHORA,
    });

    await sincMixto.intentar({ inmediato: true });

    expect(rpc).toHaveBeenCalledTimes(7);
    const restantes = await almacenMixto.listar();
    expect(restantes.map((r) => ({ id: r.id, estado: r.estado }))).toEqual([
      { id: uuid(1), estado: "en_revision" },
      { id: uuid(2), estado: "en_revision" },
    ]);
  });
});
