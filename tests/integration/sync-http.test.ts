import type { APIContext } from "astro";
import { createClient } from "@supabase/supabase-js";
import { afterAll, afterEach, beforeAll, beforeEach, expect, test } from "vitest";
import { crearSesionUsuario } from "../../src/lib/auth";
import { POST as postSync } from "../../src/pages/api/sync";
import {
  aplicarMigraciones,
  assertSetupReady,
  crearSesionSintetica,
  crearUsuariosSinteticos,
  fixtures,
  LOCAL_ANON_KEY,
  LOCAL_API_URL,
  limpiar,
  pool,
} from "./_bootstrap";

const timestamp = "2026-01-01T12:30:00.000Z";
const clients = {} as Record<"tripulacion" | "operadora", App.Locals>;
let setupError: unknown;
let before: unknown;

beforeAll(async () => {
  try {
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
  } catch (error) {
    setupError = error;
  }
});

afterAll(async () => {
  try {
    await limpiar();
  } finally {
    await pool.end();
  }
});

async function snapshot() {
  return (
    await pool.query(
      `SELECT (SELECT count(*)::int FROM public.evento) AS events,
        (SELECT count(*)::int FROM public.hito_atencion) AS hitos,
        (SELECT count(*)::int FROM public.documento_atencion) AS documents,
        (SELECT count(*)::int FROM public.preparacion_atencion) AS preparations,
        (SELECT jsonb_agg(jsonb_build_array(id, estado) ORDER BY id)
         FROM public.atencion_traslado WHERE id = ANY($1::uuid[])) AS attentions,
        (SELECT jsonb_agg(jsonb_build_array(id, estado) ORDER BY id)
         FROM public.solicitud_traslado WHERE id = ANY($2::uuid[])) AS requests`,
      [fixtures.attentionIds, fixtures.requestIds],
    )
  ).rows[0];
}

beforeEach(async () => {
  assertSetupReady(setupError);
  before = await snapshot();
});

afterEach(async () => {
  expect(await snapshot()).toEqual(before);
});

type Input = {
  role?: "tripulacion" | "operadora" | null;
  origin?: string;
  body?: unknown;
  rawBody?: string;
};

function validEvent(overrides: Record<string, unknown> = {}) {
  return {
    id: "00000000-0018-4000-8000-000000000801",
    usuarioId: fixtures.users.tripulacion,
    agregado: "atencion",
    agregadoId: fixtures.attentionIds[0],
    tipo: "hito_salida",
    ocurridoEn: timestamp,
    datos: { tipoHito: "salida" },
    ...overrides,
  };
}

async function call(input: Input = {}): Promise<Response> {
  const role = input.role === undefined ? "tripulacion" : input.role;
  const locals = role
    ? clients[role]
    : {
        user: null,
        supabase: createClient(LOCAL_API_URL, LOCAL_ANON_KEY, {
          auth: { persistSession: false, autoRefreshToken: false },
        }),
      };
  const url = new URL("http://localhost/api/sync");
  const context = {
    url,
    params: {},
    locals,
    request: new Request(url, {
      method: "POST",
      headers: {
        Origin: input.origin ?? url.origin,
        "Content-Type": "application/json",
      },
      body: input.rawBody ?? JSON.stringify(input.body ?? { eventos: [validEvent()] }),
    }),
  } as unknown as APIContext;
  return (await postSync(context)) as Response;
}

async function rejected(response: Response, status: number, error: string) {
  expect(response.status).toBe(status);
  expect(await response.json()).toEqual({ error });
}

test("POST /api/sync: no session gives 401 sesion_requerida", async () => {
  await rejected(await call({ role: null }), 401, "sesion_requerida");
});

test("POST /api/sync: invalid origin gives 403 before session validation", async () => {
  await rejected(
    await call({ role: null, origin: "https://foreign.invalid" }),
    403,
    "origen_invalido",
  );
});

test("POST /api/sync: operadora role gives 403 rol_no_autorizado", async () => {
  await rejected(await call({ role: "operadora" }), 403, "rol_no_autorizado");
});

test("POST /api/sync: mismatched usuarioId in batch gives 403 usuario_no_coincide without side effects (N117-03)", async () => {
  await rejected(
    await call({
      body: {
        eventos: [
          validEvent(),
          validEvent({
            id: "00000000-0018-4000-8000-000000000802",
            usuarioId: fixtures.users.operadora,
          }),
        ],
      },
    }),
    403,
    "usuario_no_coincide",
  );
});

test("POST /api/sync: empty batch or > 50 events gives 400 datos_invalidos", async () => {
  await rejected(await call({ body: { eventos: [] } }), 400, "datos_invalidos");
  const fiftyOne = Array.from({ length: 51 }, (_, i) =>
    validEvent({
      id: `00000000-0018-4000-8000-${String(900 + i).padStart(12, "0")}`,
    }),
  );
  await rejected(await call({ body: { eventos: fiftyOne } }), 400, "datos_invalidos");
});

test("POST /api/sync: batch with valid first event and invalid second event rolls back over PostgREST with 0 partial effects", async () => {
  const response = await call({
    body: {
      eventos: [
        validEvent({
          id: "00000000-0018-4000-8000-000000000810",
          tipo: "checklist_marcado",
          datos: { tipo: "preparacion", itemId: 1 },
        }),
        validEvent({
          id: "00000000-0018-4000-8000-000000000811",
          tipo: "hito_entrega",
          datos: { tipoHito: "entrega" },
        }),
      ],
    },
  });
  await rejected(response, 409, "hito_fuera_de_orden");
});

test("POST /api/sync: unassigned attention in batch rolls back over PostgREST with 403 rol_no_autorizado and 0 partial effects", async () => {
  const response = await call({
    body: {
      eventos: [
        validEvent({
          id: "00000000-0018-4000-8000-000000000820",
          tipo: "checklist_marcado",
          datos: { tipo: "preparacion", itemId: 1 },
        }),
        validEvent({
          id: "00000000-0018-4000-8000-000000000821",
          agregadoId: fixtures.attentionIds[1],
          tipo: "checklist_marcado",
          datos: { tipo: "preparacion", itemId: 2 },
        }),
      ],
    },
  });
  await rejected(response, 403, "rol_no_autorizado");
});

test("POST /api/sync: non-existent attention gives 404 atencion_no_encontrada without side effects", async () => {
  const response = await call({
    body: {
      eventos: [
        validEvent({
          id: "00000000-0018-4000-8000-000000000830",
          agregadoId: "00000000-0018-4000-8000-999999999999",
        }),
      ],
    },
  });
  await rejected(response, 404, "atencion_no_encontrada");
});

test("POST /api/sync: datos con claves ajenas al evento dan 400 datos_invalidos sin efectos", async () => {
  await rejected(
    await call({
      body: {
        eventos: [
          validEvent({
            id: "00000000-0018-4000-8000-000000000840",
            datos: { tipoHito: "salida", nota: "texto libre" },
          }),
        ],
      },
    }),
    400,
    "datos_invalidos",
  );
});
