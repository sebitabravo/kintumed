import type { APIContext, APIRoute } from "astro";
import { createClient } from "@supabase/supabase-js";
import { afterAll, afterEach, beforeAll, beforeEach, expect, test } from "vitest";
import { crearSesionUsuario } from "../../src/lib/auth";
import { POST as registerHito } from "../../src/pages/api/atenciones/[id]/hitos";
import { POST as markChecklist, DELETE as unmarkChecklist } from "../../src/pages/api/atenciones/[id]/checklist";
import {
  aplicarMigraciones, crearSesionSintetica, crearUsuariosSinteticos, fixtures,
  LOCAL_ANON_KEY, LOCAL_API_URL, limpiar, pool,
} from "./_bootstrap";

const timestamp = "2026-01-01T12:30:00.000Z";
const hito = { id: "00000000-0015-4000-8000-000000000704", tipoHito: "salida", ocurridoEn: timestamp };
const routes = [
  { name: "hito", handler: registerHito, method: "POST", body: hito },
  { name: "mark", handler: markChecklist, method: "POST", body: { tipo: "documento", itemId: 1, marcado: true } },
  { name: "unmark", handler: unmarkChecklist, method: "DELETE",
    body: { tipo: "documento", itemId: 1, marcado: false } },
] as const;
const clients = {} as Record<"tripulacion" | "operadora", App.Locals>;
let existingHitoId: string;
let before: unknown;

beforeAll(async () => {
  await aplicarMigraciones();
  await crearUsuariosSinteticos();
  for (const role of ["tripulacion", "operadora"] as const) {
    const token = await crearSesionSintetica(role);
    const supabase = createClient(LOCAL_API_URL, LOCAL_ANON_KEY, {
      global: { headers: { Authorization: `Bearer ${token}` } },
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
    const { data, error } = await supabase.auth.getUser(token);
    expect(error).toBeNull();
    expect(data.user).not.toBeNull();
    clients[role] = { supabase, user: crearSesionUsuario(data.user!, role) };
  }
  existingHitoId = (await pool.query<{ id: string }>(
    "SELECT id FROM public.hito_atencion ORDER BY id LIMIT 1",
  )).rows[0].id;
});
afterAll(async () => { try { await limpiar(); } finally { await pool.end(); } });

async function snapshot() {
  return (await pool.query(
    `SELECT (SELECT count(*)::int FROM public.evento) AS events,
      (SELECT count(*)::int FROM public.hito_atencion) AS hitos,
      (SELECT count(*)::int FROM public.documento_atencion) AS documents,
      (SELECT count(*)::int FROM public.preparacion_atencion) AS preparations,
      (SELECT jsonb_agg(jsonb_build_array(id, estado) ORDER BY id)
       FROM public.atencion_traslado WHERE id = ANY($1::uuid[])) AS attentions,
      (SELECT jsonb_agg(jsonb_build_array(id, estado) ORDER BY id)
       FROM public.solicitud_traslado WHERE id = ANY($2::uuid[])) AS requests`,
    [fixtures.attentionIds, fixtures.requestIds],
  )).rows[0];
}
beforeEach(async () => { before = await snapshot(); });
afterEach(async () => { expect(await snapshot()).toEqual(before); });

type Input = {
  role?: "tripulacion" | "operadora" | null;
  origin?: string;
  attention?: string;
  body?: unknown;
  rawBody?: string;
};

async function call(route: (typeof routes)[number], input: Input = {}) {
  const role = input.role === undefined ? "tripulacion" : input.role;
  const locals = role ? clients[role] : {
    user: null,
    supabase: createClient(LOCAL_API_URL, LOCAL_ANON_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    }),
  };
  const suffix = route.name === "hito" ? "hitos" : "checklist";
  const url = new URL(`http://localhost/api/atenciones/${input.attention ?? fixtures.attentionIds[0]}/${suffix}`);
  const context = {
    url, params: { id: input.attention ?? fixtures.attentionIds[0] }, locals,
    request: new Request(url, {
      method: route.method,
      headers: { Origin: input.origin ?? url.origin, "Content-Type": "application/json" },
      body: input.rawBody ?? JSON.stringify(input.body ?? route.body),
    }),
  } as unknown as APIContext;
  return await (route.handler as APIRoute)(context) as Response;
}

async function rejected(response: Response, status: number, error: string) {
  expect(response.status).toBe(status);
  expect(await response.json()).toEqual({ error });
}

for (const route of routes) {
  test(`${route.name}: no session gives 401`, async () => {
    await rejected(await call(route, { role: null }), 401, "sesion_requerida");
  });
  test(`${route.name}: invalid origin gives 403 before session validation`, async () => {
    await rejected(await call(route, { role: null, origin: "https://foreign.invalid" }), 403, "origen_invalido");
  });
  test(`${route.name}: another role gives 403`, async () => {
    await rejected(await call(route, { role: "operadora" }), 403, "rol_no_autorizado");
  });
  test(`${route.name}: invalid body gives 400`, async () => {
    await rejected(await call(route, { body: {} }), 400, "datos_invalidos");
  });
  test(`${route.name}: malformed JSON gives 400`, async () => {
    await rejected(await call(route, { rawBody: "{" }), 400, "datos_invalidos");
  });
  test(`${route.name}: unassigned attention is hidden by PostgREST RLS and gives 404`, async () => {
    await rejected(await call(route, { attention: fixtures.attentionIds[1] }), 404, "atencion_no_encontrada");
  });
}

test("hito: a UUID already stored returns 409 over PostgREST without side effects", async () => {
  await rejected(await call(routes[0], { body: { ...hito, id: existingHitoId, tipoHito: "despacho" } }),
    409, "hito_duplicado");
});

test("hito: skipped order returns 409 over PostgREST without side effects", async () => {
  await rejected(await call(routes[0], { body: { ...hito, tipoHito: "entrega" } }), 409, "hito_fuera_de_orden");
});

test("hito: unknown catalog code gives 404", async () => {
  await rejected(await call(routes[0], { body: { ...hito, tipoHito: "inexistente" } }),
    404, "tipo_hito_no_encontrado");
});

for (const tipo of ["documento", "preparacion"] as const) {
  test(`${tipo}: unmarking an absent item gives 409 without an event`, async () => {
    await rejected(await call(routes[2], { body: { tipo, itemId: 1, marcado: false } }), 409, "checklist_sin_cambio");
  });
}
