import type { APIContext, APIRoute } from "astro";
import { expect, test } from "vitest";
import { POST as suspender } from "@/pages/api/solicitudes/suspension";
import { POST as reprogramar } from "@/pages/api/solicitudes/reprogramacion";

const ID = "00000000-0021-4000-8000-000000000101";
const HIJA = "00000000-0021-4000-8000-000000000102";
const VALIDOS = {
  suspension: { solicitudId: ID, motivoSuspensionId: 9005, observacion: "  Móvil averiado  " },
  reprogramacion: { origenId: ID, observacion: "  Nuevo horario  " },
};
type Resultado = { data: unknown; error: { code: string; message: string } | null };

function crearContexto(opciones: {
  cuerpo?: unknown;
  resultado?: Resultado;
  rol?: string | null;
  origen?: string;
  jsonInvalido?: boolean;
}) {
  const llamadas: unknown[][] = [];
  const supabase = {
    rpc(nombre: string, parametros: unknown) {
      llamadas.push([nombre, parametros]);
      return Promise.resolve(opciones.resultado ?? { data: null, error: null });
    },
  } as unknown as App.Locals["supabase"];
  const url = new URL("http://localhost/api/solicitudes/accion");
  const request = new Request(url, {
    method: "POST", headers: { Origin: opciones.origen ?? url.origin },
    body: opciones.jsonInvalido ? "{" : JSON.stringify(opciones.cuerpo),
  });
  const user = opciones.rol === null ? null : { rol: opciones.rol ?? "operadora" } as App.Locals["user"];
  return { ctx: { url, request, locals: { user, supabase } } as APIContext, llamadas };
}

async function ejecutar(handler: APIRoute, ctx: APIContext): Promise<Response> {
  return await handler(ctx) as Response;
}

test("suspender responde 200 y pasa a la RPC el texto normalizado", async () => {
  const { ctx, llamadas } = crearContexto({
    cuerpo: VALIDOS.suspension, resultado: { data: [{ estado: "suspendida" }], error: null },
  });
  const result = await ejecutar(suspender, ctx);
  expect(result.status).toBe(200);
  expect(await result.json()).toEqual({ estado: "suspendida" });
  expect(llamadas).toEqual([["suspender_solicitud", {
    p_solicitud_id: ID, p_motivo_id: 9005, p_observacion: "Móvil averiado",
  }]]);
});

test("reprogramar responde 201 con la hija y pasa la observación normalizada", async () => {
  const { ctx, llamadas } = crearContexto({
    cuerpo: VALIDOS.reprogramacion, resultado: { data: [{ id: HIJA }], error: null },
  });
  const result = await ejecutar(reprogramar, ctx);
  expect(result.status).toBe(201);
  expect(await result.json()).toEqual({ id: HIJA });
  expect(llamadas).toEqual([["reprogramar_solicitud", { p_origen_id: ID, p_observacion: "Nuevo horario" }]]);
});

test.each([
  ["suspensión", suspender, VALIDOS.suspension], ["reprogramación", reprogramar, VALIDOS.reprogramacion],
] as const)("%s verifica origen, sesión, rol, JSON y PII antes de la RPC", async (_nombre, handler, cuerpo) => {
  const casos = [
    { opciones: { origen: "https://ajeno.invalid", cuerpo }, status: 403, error: "origen_invalido" },
    { opciones: { rol: null, cuerpo }, status: 401, error: "sesion_requerida" },
    { opciones: { rol: "tripulacion", cuerpo }, status: 403, error: "rol_no_autorizado" },
    { opciones: { jsonInvalido: true, cuerpo }, status: 400, error: "datos_invalidos" },
    { opciones: { cuerpo: { ...cuerpo, observacion: "nombre Persona" } }, status: 422, error: "posible_pii" },
  ];
  for (const caso of casos) {
    const { ctx, llamadas } = crearContexto(caso.opciones);
    const result = await ejecutar(handler, ctx);
    expect(result.status).toBe(caso.status);
    expect(await result.json()).toMatchObject({ error: caso.error });
    expect(llamadas).toEqual([]);
  }
});

test("suspensión sin motivo no llega a la RPC", async () => {
  const { ctx, llamadas } = crearContexto({ cuerpo: { solicitudId: ID } });
  const result = await ejecutar(suspender, ctx);
  expect(result.status).toBe(400);
  expect(await result.json()).toEqual({ error: "datos_invalidos" });
  expect(llamadas).toEqual([]);
});

test.each([
  [suspender, VALIDOS.suspension], [reprogramar, VALIDOS.reprogramacion],
] as const)("el handler traduce errores de la base sin filtrar detalles", async (handler, cuerpo) => {
  const casos = [
    [{ code: "42501", message: "rol_no_autorizado" }, 403, "rol_no_autorizado"],
    [{ code: "P0002", message: "solicitud_no_encontrada" }, 404, "solicitud_no_encontrada"],
    [{ code: "P0001", message: "estado_invalido" }, 409, "estado_invalido"],
    [{ code: "P0001", message: "origen_ya_reprogramado" }, 409, "origen_ya_reprogramado"],
    [{ code: "P0001", message: "sin_intentos" }, 400, "sin_intentos"],
    [{ code: "P0001", message: "motivo_invalido" }, 400, "motivo_invalido"],
    [{ code: "P0001", message: "detalle interno" }, 400, "dato_invalido"],
    [{ code: "XX000", message: "detalle interno" }, 500, "error_interno"],
  ] as const;
  for (const [error, status, codigo] of casos) {
    const { ctx } = crearContexto({ cuerpo, resultado: { data: null, error } });
    const result = await ejecutar(handler, ctx);
    expect(result.status).toBe(status);
    expect(await result.json()).toEqual({ error: codigo });
  }
});

test.each([
  [suspender, VALIDOS.suspension], [reprogramar, VALIDOS.reprogramacion],
] as const)("el handler rechaza una respuesta de RPC mal formada", async (handler, cuerpo) => {
  const { ctx } = crearContexto({ cuerpo, resultado: { data: [{}], error: null } });
  const result = await ejecutar(handler, ctx);
  expect(result.status).toBe(500);
  expect(await result.json()).toEqual({ error: "error_interno" });
});
