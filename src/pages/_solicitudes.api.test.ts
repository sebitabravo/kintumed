import type { APIContext } from "astro";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST as solicitudesPost } from "./api/solicitudes";

const ALTA_VALIDA = {
  claveId: 30001,
  viaIngresoId: 30002,
  servicioOrigenId: 30003,
  destinoSolicitadoId: 30004,
  tipoMovilReqId: 30005,
  pacienteCodigo: "PAC-0001",
};

const OPERADORA = { id: "usr-op", rol: "operadora", email: "operadora@kintumed.local" };
const OPERACION = "550e8400-e29b-41d4-a716-446655440021";

describe("POST /api/solicitudes", () => {
  let mockRpc: ReturnType<typeof vi.fn>;

  const crearContexto = (
    opciones: { cuerpo?: unknown; cuerpoCrudo?: string; usuario?: unknown; origen?: string; clave?: string } = {},
  ): APIContext => {
    const url = new URL("http://localhost:4321/api/solicitudes");
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    const clave = opciones.clave ?? OPERACION;
    if (clave) headers["Idempotency-Key"] = clave;
    if (opciones.origen) headers.Origin = opciones.origen;
    const request = new Request(url, {
      method: "POST",
      headers,
      body: opciones.cuerpoCrudo ?? JSON.stringify(opciones.cuerpo ?? ALTA_VALIDA),
    });

    return {
      url,
      request,
      cookies: { get: vi.fn(), set: vi.fn(), delete: vi.fn() },
      locals: {
        supabase: { rpc: mockRpc },
        user: opciones.usuario === undefined ? OPERADORA : opciones.usuario,
      },
      redirect: vi.fn(),
    } as unknown as APIContext;
  };

  beforeEach(() => {
    vi.restoreAllMocks();
    mockRpc = vi.fn().mockResolvedValue({ data: [{ id: "sol-1", folio: 10001 }], error: null });
  });

  it("rechaza un origen externo sin llamar al RPC (CSRF)", async () => {
    const res = await solicitudesPost(crearContexto({ origen: "https://sitio-malicioso.com" }));

    expect(res.status).toBe(403);
    expect((await res.json()).error).toBe("origen_invalido");
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it("responde 401 sin sesión y 403 con rol ajeno, sin llamar al RPC", async () => {
    const sinSesion = await solicitudesPost(crearContexto({ usuario: null }));
    expect(sinSesion.status).toBe(401);
    expect((await sinSesion.json()).error).toBe("sesion_requerida");

    const ajeno = await solicitudesPost(
      crearContexto({ usuario: { id: "usr-gc", rol: "gestor_cama", email: "gestor@kintumed.local" } }),
    );
    expect(ajeno.status).toBe(403);
    expect((await ajeno.json()).error).toBe("rol_no_autorizado");
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it("rechaza JSON malformado y datos fuera del esquema con 400", async () => {
    const malformado = await solicitudesPost(crearContexto({ cuerpoCrudo: "{ no es json" }));
    expect(malformado.status).toBe(400);
    expect((await malformado.json()).error).toBe("datos_invalidos");

    const invalido = await solicitudesPost(crearContexto({ cuerpo: { ...ALTA_VALIDA, pacienteCodigo: "P-1" } }));
    expect(invalido.status).toBe(400);
    expect((await invalido.json()).error).toBe("datos_invalidos");
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it("bloquea el texto con apariencia de PII (CP-02) sin llamar al RPC", async () => {
    const res = await solicitudesPost(
      crearContexto({ cuerpo: { ...ALTA_VALIDA, observaciones: "referencia 00.000.000-0" } }),
    );

    expect(res.status).toBe(422);
    const json = await res.json();
    expect(json.error).toBe("posible_pii");
    expect(json.hallazgos).toEqual([{ campo: "observaciones", tipo: "run" }]);
    expect(JSON.stringify(json)).not.toContain("00.000.000-0");
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it("responde 500 error_interno si la RPC devuelve un registro sin id", async () => {
    mockRpc.mockResolvedValueOnce({ data: [{ folio: 10001 }], error: null });
    const res = await solicitudesPost(crearContexto());
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: "error_interno" });
  });

  it("registra el alta con los parámetros exactos y devuelve 201 con id y folio", async () => {
    const res = await solicitudesPost(crearContexto());

    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ ok: true, id: "sol-1", folio: 10001 });
    expect(mockRpc).toHaveBeenCalledWith("registrar_solicitud", {
      p_clave_id: 30001,
      p_via_ingreso_id: 30002,
      p_servicio_origen_id: 30003,
      p_destino_solicitado_id: 30004,
      p_tipo_movil_req_id: 30005,
      p_paciente_codigo: "PAC-0001",
      p_sala_cama_origen: null,
      p_observaciones: null,
      p_requerimientos: [],
      p_operacion_id: OPERACION,
    });
  });

  it("envía el cargo sintético normalizado y conserva cero días de espera", async () => {
    const res = await solicitudesPost(crearContexto({
      cuerpo: { ...ALTA_VALIDA, solicitanteCargo: " coordinación de turno ", diasEspera: 0 },
    }));
    expect(res.status).toBe(201);
    expect(mockRpc).toHaveBeenCalledWith("registrar_solicitud", expect.objectContaining({
      p_solicitante_cargo: "coordinación de turno",
      p_dias_espera: 0,
    }));
  });

  it("envía edad y previsión sintéticas por la RPC ampliada", async () => {
    const res = await solicitudesPost(crearContexto({
      cuerpo: { ...ALTA_VALIDA, edad: 42, prevision: " Fonasa B " },
    }));

    expect(res.status).toBe(201);
    expect(mockRpc).toHaveBeenCalledWith("registrar_solicitud", expect.objectContaining({
      p_solicitante_cargo: null,
      p_dias_espera: null,
      p_edad: 42,
      p_prevision: "Fonasa B",
    }));
  });

  it("envía la marca de origen en papel por la RPC ampliada", async () => {
    const res = await solicitudesPost(crearContexto({
      cuerpo: { ...ALTA_VALIDA, registroDiferido: true },
    }));

    expect(res.status).toBe(201);
    expect(mockRpc).toHaveBeenCalledWith("registrar_solicitud", expect.objectContaining({
      p_solicitante_cargo: null,
      p_dias_espera: null,
      p_edad: null,
      p_prevision: null,
      p_registro_diferido: true,
    }));
  });

  it("bloquea nombre o RUN dentro de previsión antes de la RPC", async () => {
    const res = await solicitudesPost(crearContexto({
      cuerpo: { ...ALTA_VALIDA, prevision: "Nombre Sintético" },
    }));

    expect(res.status).toBe(422);
    expect((await res.json()).error).toBe("posible_pii");
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it.each([-1, 1.5, 32768])("rechaza días de espera fuera del dominio: %s", async (diasEspera) => {
    const res = await solicitudesPost(crearContexto({ cuerpo: { ...ALTA_VALIDA, diasEspera } }));
    expect(res.status).toBe(400);
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it("bloquea el cargo si parece contener un nombre", async () => {
    const res = await solicitudesPost(crearContexto({
      cuerpo: { ...ALTA_VALIDA, solicitanteCargo: "Nombre Ejemplo" },
    }));
    expect(res.status).toBe(422);
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it.each(["", "no-es-uuid"])("rechaza un alta sin clave de operación válida (%j)", async (clave) => {
    const res = await solicitudesPost(crearContexto({ clave }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("clave_operacion_invalida");
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it("normaliza los textos opcionales vacíos a null y conserva los válidos", async () => {
    const res = await solicitudesPost(
      crearContexto({ cuerpo: { ...ALTA_VALIDA, salaCamaOrigen: " Sala 4 ", observaciones: "  " } }),
    );

    expect(res.status).toBe(201);
    expect(mockRpc).toHaveBeenCalledWith(
      "registrar_solicitud",
      expect.objectContaining({ p_sala_cama_origen: "Sala 4", p_observaciones: null }),
    );
  });

  it("traduce los SQLSTATE del RPC a 403, 422 y 500", async () => {
    const casos = [
      [{ code: "42501", message: "rol_no_autorizado" }, 403, "rol_no_autorizado"],
      [{ code: "P0001", message: "clave_no_vigente" }, 422, "dato_invalido"],
      [{ code: "P0001", message: "paciente_invalido" }, 422, "dato_invalido"],
      [{ code: "23503", message: "fk" }, 422, "dato_invalido"],
      [{ code: "23514", message: "check" }, 422, "dato_invalido"],
      [{ code: "23505", message: "operacion_en_conflicto" }, 409, "operacion_en_conflicto"],
      [{ code: "XX000", message: "boom" }, 500, "error_interno"],
    ] as const;

    for (const [error, estado, codigo] of casos) {
      mockRpc.mockResolvedValueOnce({ data: null, error });
      const res = await solicitudesPost(crearContexto());

      expect(res.status, error.message).toBe(estado);
      expect((await res.json()).error, error.message).toBe(codigo);
    }
  });

  it("responde 500 si el RPC no devuelve folio", async () => {
    mockRpc.mockResolvedValueOnce({ data: null, error: null });
    const res = await solicitudesPost(crearContexto());

    expect(res.status).toBe(500);
    expect((await res.json()).error).toBe("error_interno");
  });
});
