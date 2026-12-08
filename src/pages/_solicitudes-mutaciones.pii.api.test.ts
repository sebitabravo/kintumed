import type { APIContext } from "astro";
import { describe, expect, it, vi } from "vitest";
import { POST as suspensionPost } from "./api/solicitudes/suspension";
import { POST as reprogramacionPost } from "./api/solicitudes/reprogramacion";

const ID = "00000000-0000-4000-8000-000000000001";
const OPERADORA = { id: "usr-op", rol: "operadora", email: "operadora@kintumed.local" };

function crearContexto(path: string, cuerpo: unknown, rpc: ReturnType<typeof vi.fn>): APIContext {
  const url = new URL(`http://localhost:4321${path}`);
  return {
    url,
    request: new Request(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(cuerpo),
    }),
    cookies: { get: vi.fn(), set: vi.fn(), delete: vi.fn() },
    locals: { supabase: { rpc }, user: OPERADORA },
    redirect: vi.fn(),
  } as unknown as APIContext;
}

describe("respuestas PII de mutaciones de solicitud", () => {
  it("no devuelve el fragmento detectado al suspender", async () => {
    const rpc = vi.fn();
    const res = await suspensionPost(crearContexto(
      "/api/solicitudes/suspension",
      { solicitudId: ID, motivoSuspensionId: 9005, observacion: "Nombre Sintético" },
      rpc,
    ));
    const cuerpo = await res.json();

    expect(res.status).toBe(422);
    expect(cuerpo).toEqual({ error: "posible_pii", hallazgos: [{ campo: "observacion", tipo: "nombre" }] });
    expect(JSON.stringify(cuerpo)).not.toContain("Nombre Sintético");
    expect(rpc).not.toHaveBeenCalled();
  });

  it("no devuelve el fragmento detectado al reprogramar", async () => {
    const rpc = vi.fn();
    const res = await reprogramacionPost(crearContexto(
      "/api/solicitudes/reprogramacion",
      { origenId: ID, observacion: "Nombre Sintético" },
      rpc,
    ));
    const cuerpo = await res.json();

    expect(res.status).toBe(422);
    expect(cuerpo).toEqual({ error: "posible_pii", hallazgos: [{ campo: "observacion", tipo: "nombre" }] });
    expect(JSON.stringify(cuerpo)).not.toContain("Nombre Sintético");
    expect(rpc).not.toHaveBeenCalled();
  });
});
