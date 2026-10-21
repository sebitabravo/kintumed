import type { APIContext } from "astro";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as tokenGet } from "./api/auth/token";

const AHORA = Math.floor(new Date("2026-10-21T12:00:00.000Z").getTime() / 1000);

type Opciones = {
  sesion?: { access_token: string; expires_at: number } | null;
  refresco?: { access_token: string; expires_at: number } | null;
  origen?: string;
  user?: { id: string; rol: string } | null;
};

const crearContexto = (opciones: Opciones = {}) => {
  const getSession = vi.fn(async () => ({ data: { session: opciones.sesion ?? null }, error: null }));
  const refreshSession = vi.fn(async () => ({
    data: { session: opciones.refresco ?? null, user: null },
    error: opciones.refresco ? null : { message: "sin sesión" },
  }));
  const url = new URL("http://localhost:4321/api/auth/token");
  const headers: Record<string, string> = {};
  if (opciones.origen) headers.Origin = opciones.origen;
  const contexto = {
    url,
    request: new Request(url, { headers }),
    locals: {
      user: opciones.user === undefined ? { id: "u1", rol: "operadora" } : opciones.user,
      supabase: { auth: { getSession, refreshSession } },
    },
  } as unknown as APIContext;
  return { contexto, getSession, refreshSession };
};

describe("GET /api/auth/token", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-10-21T12:00:00.000Z"));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("entrega el access token sin refresh_token y sin caché", async () => {
    const { contexto } = crearContexto({
      sesion: { access_token: "jwt-demo", expires_at: AHORA + 3600 },
    });
    const respuesta = await tokenGet(contexto);
    const clon = respuesta.clone();
    expect(respuesta.status).toBe(200);
    expect(await respuesta.json()).toEqual({ accessToken: "jwt-demo", expiresAt: AHORA + 3600 });
    expect(respuesta.headers.get("Cache-Control")).toContain("no-store");
    expect(respuesta.headers.get("Pragma")).toBe("no-cache");
    expect(await clon.text()).not.toContain("refresh_token");
  });

  it("renueva una sesión a punto de expirar", async () => {
    const { contexto, refreshSession } = crearContexto({
      sesion: { access_token: "viejo", expires_at: AHORA + 30 },
      refresco: { access_token: "nuevo", expires_at: AHORA + 3600 },
    });
    const respuesta = await tokenGet(contexto);
    expect(respuesta.status).toBe(200);
    expect(await respuesta.json()).toEqual({ accessToken: "nuevo", expiresAt: AHORA + 3600 });
    expect(refreshSession).toHaveBeenCalledTimes(1);
  });

  it("rechaza sin sesión, con origen externo o con refresco fallido", async () => {
    expect((await tokenGet(crearContexto({ user: null }).contexto)).status).toBe(401);
    expect((await tokenGet(crearContexto({ sesion: null }).contexto)).status).toBe(401);
    expect((await tokenGet(crearContexto({ origen: "https://evil.example" }).contexto)).status).toBe(
      403,
    );
    const vencida = crearContexto({
      sesion: { access_token: "viejo", expires_at: AHORA - 10 },
      refresco: null,
    });
    expect((await tokenGet(vencida.contexto)).status).toBe(401);
  });

  it("no entrega un token si la sesión no trae vencimiento calculable", async () => {
    const { contexto } = crearContexto({
      sesion: { access_token: "sin-vencimiento", expires_at: Number.NaN },
    });
    expect((await tokenGet(contexto)).status).toBe(401);
  });
});
