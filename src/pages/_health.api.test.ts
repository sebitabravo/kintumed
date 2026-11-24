import type { APIContext } from "astro";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "./api/health";

const { crearClienteAdmin, from, select, limit, retry, abortSignal } = vi.hoisted(() => {
  const abortSignal = vi.fn();
  const retry = vi.fn(() => ({ abortSignal }));
  const limit = vi.fn(() => ({ retry }));
  const select = vi.fn(() => ({ limit }));
  const from = vi.fn(() => ({ select }));
  const crearClienteAdmin = vi.fn(() => ({ from }));
  return { crearClienteAdmin, from, select, limit, retry, abortSignal };
});
vi.mock("@/lib/supabase/admin", () => ({ crearClienteAdmin }));
vi.mock("@/lib/supabase/client", () => ({
  obtenerConfiguracionSupabase: () => ({ url: "https://supabase.example", anonKey: "anon-sintetica" }),
}));

const fetchAuth = vi.fn();

async function getHealth() {
  const url = new URL("http://localhost:4321/api/health");
  return GET({ request: new Request(url), url, locals: {} } as APIContext);
}

describe("GET /api/health (KIN-030)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    abortSignal.mockResolvedValue({ error: null, data: [] });
    fetchAuth.mockImplementation(async () => new Response('{"version":"interna"}'));
    vi.stubGlobal("fetch", fetchAuth);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("devuelve 200 sin sesión, realiza ambas comprobaciones y no admite caché", async () => {
    const response = await getHealth();

    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe("application/json");
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(await response.json()).toEqual({ estado: "ok", componentes: { base: "ok", auth: "ok" } });
    expect(crearClienteAdmin).toHaveBeenCalledTimes(1);
    expect(from).toHaveBeenCalledExactlyOnceWith("tipo_movil");
    expect(select).toHaveBeenCalledExactlyOnceWith("id");
    expect(limit).toHaveBeenCalledExactlyOnceWith(1);
    expect(retry).toHaveBeenCalledExactlyOnceWith(false);
    expect(abortSignal).toHaveBeenCalledExactlyOnceWith(expect.any(AbortSignal));
    expect(fetchAuth).toHaveBeenCalledExactlyOnceWith(
      new URL("https://supabase.example/auth/v1/health"),
      expect.objectContaining({
        headers: { apikey: "anon-sintetica" },
        redirect: "error",
        signal: expect.any(AbortSignal),
      }),
    );
  });

  it("devuelve 503 y no-store si la consulta a Postgres falla", async () => {
    abortSignal.mockResolvedValue({ error: { message: "https://base.interna.example/diagnostico" } });

    const response = await getHealth();

    expect(response.status).toBe(503);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(await response.json()).toEqual({ estado: "degradado", componentes: { base: "degradado", auth: "ok" } });
  });

  it("devuelve 503 si Auth responde con error, sin propagar su cuerpo", async () => {
    fetchAuth.mockResolvedValue(new Response("diagnóstico privado", { status: 500 }));

    const response = await getHealth();

    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ estado: "degradado", componentes: { base: "ok", auth: "degradado" } });
  });

  it("no publica mensajes, URLs ni stacks si fallan ambos clientes", async () => {
    const privateError = new Error("diagnóstico reservado de https://servicio.interno.example");
    abortSignal.mockRejectedValue(privateError);
    fetchAuth.mockRejectedValue(privateError);

    const response = await getHealth();

    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({
      estado: "degradado",
      componentes: { base: "degradado", auth: "degradado" },
    });
  });
});
