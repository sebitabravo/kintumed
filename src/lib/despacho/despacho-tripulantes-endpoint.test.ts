import type { APIContext } from "astro";
import type { User } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { crearSesionUsuario } from "@/lib/auth";
import { GET } from "@/pages/api/solicitudes/despacho/tripulantes";

const sesion = (rol: "operadora" | "tripulacion") =>
  crearSesionUsuario(
    {
      id: "00000000-0050-4000-8000-000000000001",
      app_metadata: { role: rol },
      user_metadata: {},
      aud: "authenticated",
      created_at: "2026-01-01T12:30:00.000Z",
    } as User,
    rol,
  );

function contexto(opciones: {
  user?: ReturnType<typeof sesion> | null;
  origin?: string;
  rpc?: { data: unknown; error: { code: string; message?: string } | null };
}) {
  const url = new URL("http://localhost:4321/api/solicitudes/despacho/tripulantes");
  const supabase = {
    rpc: async () => opciones.rpc ?? { data: [], error: null },
  } as unknown as App.Locals["supabase"];
  return {
    url,
    request: new Request(url, { headers: opciones.origin ? { Origin: opciones.origin } : {} }),
    locals: { user: opciones.user === undefined ? sesion("operadora") : opciones.user, supabase },
  } as unknown as APIContext;
}

const llamar = async (ctx: APIContext) => (await GET(ctx)) as Response;

describe("GET /api/solicitudes/despacho/tripulantes (CU-07)", () => {
  it("rechaza un origen externo con 403", async () => {
    expect((await llamar(contexto({ origin: "https://ajeno.invalid" }))).status).toBe(403);
  });

  it("devuelve nombre y cargo en camelCase", async () => {
    const respuesta = await llamar(
      contexto({ rpc: { data: [{ usuario_id: "u1", nombre: "Tripulante Sintético", cargo: "TENS" }], error: null } }),
    );
    expect(respuesta.status).toBe(200);
    expect(await respuesta.json()).toEqual({
      tripulantes: [{ usuarioId: "u1", nombre: "Tripulante Sintético", cargo: "TENS" }],
    });
  });

  it("responde 401 sin sesión y 403 a un rol ajeno", async () => {
    expect((await llamar(contexto({ user: null }))).status).toBe(401);
    expect((await llamar(contexto({ user: sesion("tripulacion") }))).status).toBe(403);
  });

  it("traduce el error de la RPC", async () => {
    const prohibido = await llamar(contexto({ rpc: { data: null, error: { code: "42501" } } }));
    expect(prohibido.status).toBe(403);
    const interno = await llamar(contexto({ rpc: { data: null, error: { code: "XX000" } } }));
    expect(interno.status).toBe(500);
  });
});
