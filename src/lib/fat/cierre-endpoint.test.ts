import type { APIContext } from "astro";
import type { User } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { crearSesionUsuario } from "@/lib/auth";
import { GET } from "@/pages/api/atenciones/[id]/cierre";

const ATENCION_ID = "00000000-0025-4000-8000-000000000701";
const USUARIO_ID = "00000000-0025-4000-8000-000000000702";

const sesion = (rol: "tripulacion" | "operadora") =>
  crearSesionUsuario(
    {
      id: USUARIO_ID,
      app_metadata: { role: rol },
      user_metadata: {},
      aud: "authenticated",
      created_at: "2026-01-01T12:30:00.000Z",
    } as User,
    rol,
  );

function contexto(opciones: {
  id?: string;
  origin?: string;
  user?: ReturnType<typeof sesion> | null;
  rpc?: { data: unknown; error: { code: string } | null };
}): APIContext {
  const id = opciones.id ?? ATENCION_ID;
  const url = new URL(`http://localhost:4321/api/atenciones/${id}/cierre`);
  const supabase = {
    rpc: async () => opciones.rpc ?? { data: { estado: "entregada", faltantes: [] }, error: null },
  } as unknown as App.Locals["supabase"];
  return {
    url,
    request: new Request(url, { headers: opciones.origin ? { Origin: opciones.origin } : {} }),
    params: { id },
    locals: { user: opciones.user === undefined ? sesion("tripulacion") : opciones.user, supabase },
  } as unknown as APIContext;
}

const llamar = async (ctx: APIContext) => (await GET(ctx)) as Response;

describe("GET /api/atenciones/[id]/cierre (KIN-025, CU-23)", () => {
  it("rechaza un origen externo con 403", async () => {
    expect((await llamar(contexto({ origin: "https://ajeno.invalid" }))).status).toBe(403);
  });

  it("devuelve estado y faltantes de la atención asignada", async () => {
    const respuesta = await llamar(
      contexto({ rpc: { data: { estado: "entregada", faltantes: ["hito_disponible"] }, error: null } }),
    );
    expect(respuesta.status).toBe(200);
    expect(respuesta.headers.get("Cache-Control")).toBe("no-store");
    expect(await respuesta.json()).toEqual({ estado: "entregada", faltantes: ["hito_disponible"] });
  });

  it("responde 401 sin sesión y 403 a un rol ajeno", async () => {
    expect((await llamar(contexto({ user: null }))).status).toBe(401);
    expect((await llamar(contexto({ user: sesion("operadora") }))).status).toBe(403);
  });

  it("responde 400 con un id que no es UUID", async () => {
    expect((await llamar(contexto({ id: "no-es-uuid" }))).status).toBe(400);
  });

  it.each([
    ["P0002", 404],
    ["42501", 403],
    ["XX000", 500],
  ])("traduce el error %s a HTTP %s", async (code, status) => {
    const respuesta = await llamar(contexto({ rpc: { data: null, error: { code } } }));
    expect(respuesta.status).toBe(status);
  });
});
