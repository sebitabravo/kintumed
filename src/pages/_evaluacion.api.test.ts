import type { APIContext } from "astro";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST as evaluacionPost } from "./api/solicitudes/evaluacion";

const SOLICITUD = "00000000-0000-4000-8000-000000000001";
const OPERADORA = { id: "usr-op", rol: "operadora", email: "operadora@kintumed.local" };

const EVALUAR = { solicitudId: SOLICITUD, accion: "evaluar" };
const PROGRAMAR = { solicitudId: SOLICITUD, accion: "programar", programadaPara: "2026-10-20T15:00:00.000Z" };
const RECHAZAR = {
  solicitudId: SOLICITUD,
  accion: "rechazar",
  motivoRechazoId: 2,
  servicioNotificado: true,
  observacion: "Sin información adicional",
};

describe("POST /api/solicitudes/evaluacion", () => {
  let mockRpc: ReturnType<typeof vi.fn>;

  const crearContexto = (
    opciones: { cuerpo?: unknown; cuerpoCrudo?: string; usuario?: unknown; origen?: string } = {},
  ): APIContext => {
    const url = new URL("http://localhost:4321/api/solicitudes/evaluacion");
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (opciones.origen) headers.Origin = opciones.origen;
    return {
      url,
      request: new Request(url, {
        method: "POST",
        headers,
        body: opciones.cuerpoCrudo ?? JSON.stringify(opciones.cuerpo ?? EVALUAR),
      }),
      cookies: { get: vi.fn(), set: vi.fn(), delete: vi.fn() },
      locals: { supabase: { rpc: mockRpc }, user: opciones.usuario === undefined ? OPERADORA : opciones.usuario },
      redirect: vi.fn(),
    } as unknown as APIContext;
  };

  beforeEach(() => {
    vi.restoreAllMocks();
    mockRpc = vi.fn().mockResolvedValue({ data: [{ estado: "en_gestion_cama" }], error: null });
  });

  it.each([
    [EVALUAR, {
      p_accion: "evaluar",
      p_motivo_rechazo_id: null,
      p_observacion: null,
      p_servicio_notificado: null,
      p_programada_para: null,
      p_solicitud_id: SOLICITUD,
    }],
    [
      PROGRAMAR,
      {
        p_accion: "programar",
        p_motivo_rechazo_id: null,
        p_observacion: null,
        p_servicio_notificado: null,
        p_programada_para: "2026-10-20T15:00:00.000Z",
        p_solicitud_id: SOLICITUD,
      },
    ],
    [
      RECHAZAR,
      {
        p_accion: "rechazar",
        p_motivo_rechazo_id: 2,
        p_observacion: "Sin información adicional",
        p_servicio_notificado: true,
        p_programada_para: null,
        p_solicitud_id: SOLICITUD,
      },
    ],
  ])("llama la RPC con los parámetros exactos de %o y devuelve 201", async (cuerpo, esperado) => {
    mockRpc.mockResolvedValueOnce({ data: [{ estado: "programada" }], error: null });

    const res = await evaluacionPost(crearContexto({ cuerpo }));

    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ ok: true, estado: "programada" });
    expect(mockRpc).toHaveBeenCalledWith("evaluar_solicitud", esperado);
  });

  it("responde 401 sin sesión y no llama a la base", async () => {
    const res = await evaluacionPost(crearContexto({ usuario: null }));

    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "sesion_requerida" });
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it.each(["gestor_cama", "tripulacion", "jefatura", "admin", "auditor"])(
    "responde 403 a %s y no llama a la base",
    async (rol) => {
      const res = await evaluacionPost(crearContexto({ usuario: { ...OPERADORA, rol } }));

      expect(res.status).toBe(403);
      expect(await res.json()).toEqual({ error: "rol_no_autorizado" });
      expect(mockRpc).not.toHaveBeenCalled();
    },
  );

  it("responde 403 a un origen no permitido sin llamar a la base", async () => {
    const res = await evaluacionPost(crearContexto({ origen: "https://evil.example" }));

    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: "origen_invalido" });
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it.each([
    ["cuerpo que no es JSON", { cuerpoCrudo: "{no-json" }],
    ["acción fuera de la máquina", { cuerpo: { solicitudId: SOLICITUD, accion: "cerrar" } }],
    ["identificador que no es UUID", { cuerpo: { ...EVALUAR, solicitudId: "abc" } }],
    ["programar sin fecha", { cuerpo: { solicitudId: SOLICITUD, accion: "programar" } }],
    ["rechazar sin motivo del catálogo", { cuerpo: { solicitudId: SOLICITUD, accion: "rechazar" } }],
    ["rechazar sin confirmar la notificación", { cuerpo: { ...RECHAZAR, servicioNotificado: undefined } }],
    ["rechazar sin confirmar la notificación", { cuerpo: { ...RECHAZAR, servicioNotificado: false } }],
    ["rechazar con un identificador no entero", { cuerpo: { ...RECHAZAR, motivoRechazoId: 1.5 } }],
    ["observación larga", { cuerpo: { ...RECHAZAR, observacion: "a".repeat(201) } }],
    ["columna que la acción no usa", { cuerpo: { ...EVALUAR, estado: "rechazada" } }],
  ])("responde 400 a %s y no llama a la base", async (_caso, opciones) => {
    const res = await evaluacionPost(crearContexto(opciones));

    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "datos_invalidos" });
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it("responde 422 con los hallazgos cuando la observación contiene datos personales", async () => {
    const res = await evaluacionPost(
      crearContexto({ cuerpo: { ...RECHAZAR, observacion: "Nombre Sintético" } }),
    );

    expect(res.status).toBe(422);
    const cuerpo = await res.json();
    expect(cuerpo.error).toBe("posible_pii");
    expect(cuerpo.hallazgos).toEqual([{ campo: "observacion", tipo: "nombre" }]);
    expect(JSON.stringify(cuerpo)).not.toContain("Nombre Sintético");
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it.each([
    [{ code: "42501", message: "rol_no_autorizado" }, 403, "rol_no_autorizado"],
    [{ code: "P0002", message: "solicitud_no_encontrada" }, 404, "solicitud_no_encontrada"],
    [{ code: "P0001", message: "estado_invalido" }, 409, "estado_invalido"],
    [{ code: "P0001", message: "transicion_invalida" }, 409, "estado_invalido"],
    [{ code: "P0001", message: "accion_invalida" }, 422, "accion_invalida"],
    [{ code: "P0001", message: "clave_no_evaluable" }, 422, "clave_no_evaluable"],
    [{ code: "P0001", message: "clave_no_programable" }, 422, "clave_no_programable"],
    [{ code: "P0001", message: "programada_para_requerido" }, 422, "programada_para_requerido"],
    [{ code: "P0001", message: "motivo_requerido" }, 422, "motivo_requerido"],
    [{ code: "P0001", message: "motivo_rechazo_invalido" }, 422, "motivo_rechazo_invalido"],
    [{ code: "P0001", message: "motivo_no_aplica_a_clave" }, 422, "motivo_no_aplica_a_clave"],
    [{ code: "P0001", message: "observacion_requerida" }, 422, "observacion_requerida"],
    [{ code: "P0001", message: "servicio_no_notificado" }, 422, "servicio_no_notificado"],
    [{ code: "P0001", message: "observacion_larga" }, 422, "observacion_larga"],
    [{ code: "P0001", message: "observacion_con_pii" }, 422, "observacion_con_pii"],
    [{ code: "P0001", message: "detalle de la base" }, 422, "dato_invalido"],
    [{ code: "23514", message: "violacion de check" }, 422, "dato_invalido"],
    [{ code: "XX000", message: "secreto" }, 500, "error_interno"],
  ])("traduce el error de la base %o a HTTP %i con %s", async (error, status, codigo) => {
    mockRpc.mockResolvedValueOnce({ data: null, error });

    const res = await evaluacionPost(crearContexto());

    expect(res.status).toBe(status);
    expect(await res.json()).toEqual({ error: codigo });
  });

  it("responde 500 si la base no devuelve el estado resultante", async () => {
    mockRpc.mockResolvedValueOnce({ data: [], error: null });

    const res = await evaluacionPost(crearContexto());

    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: "error_interno" });
  });
});
