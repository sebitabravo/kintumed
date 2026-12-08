import type { APIContext } from "astro";
import { describe, expect, it, vi } from "vitest";
import { GET } from "../health";

const mocks = vi.hoisted(() => ({
  medirSalud: vi.fn(async () => ({
    base: { ok: true, latenciaMs: 4 },
    auth: { ok: true, latenciaMs: 6 },
  })),
  responderSalud: vi.fn(
    () =>
      new Response(JSON.stringify({ estado: "ok", componentes: { base: "ok", auth: "ok" } }), {
        status: 200,
        headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
      }),
  ),
}));

vi.mock("./_sondas", () => ({
  medirSalud: mocks.medirSalud,
  responderSalud: mocks.responderSalud,
}));

describe("GET /api/health", () => {
  it("responde liveness 200 sin consultar la base ni Auth cuando probe=liveness", async () => {
    mocks.medirSalud.mockClear();
    const res = await GET({
      url: new URL("http://localhost:4321/api/health?probe=liveness"),
    } as unknown as APIContext);

    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({ estado: "ok", sonda: "liveness" });
    expect(mocks.medirSalud).not.toHaveBeenCalled();
  });

  it("mantiene el readiness completo por defecto", async () => {
    mocks.medirSalud.mockClear();
    const res = await GET({
      url: new URL("http://localhost:4321/api/health"),
    } as unknown as APIContext);

    expect(res.status).toBe(200);
    expect(mocks.medirSalud).toHaveBeenCalledTimes(1);
    expect(await res.json()).toEqual({ estado: "ok", componentes: { base: "ok", auth: "ok" } });
  });
});
