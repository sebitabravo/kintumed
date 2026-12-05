import type { APIContext, APIRoute } from "astro";
import type { User } from "@supabase/supabase-js";
import { expect, test } from "vitest";
import { USER_ROLES } from "@/db/enums";
import { crearSesionUsuario } from "@/lib/auth";
import { obtenerRolesPermitidos, tienePermisoRuta } from "@/middleware";
import { POST as registerHito } from "@/pages/api/atenciones/[id]/hitos";
import { POST as markChecklist, DELETE as unmarkChecklist } from "@/pages/api/atenciones/[id]/checklist";

type DbResult = { data: unknown; error: { code: string; message: string } | null };
const attentionId = "00000000-0015-4000-8000-000000000701";
const userId = "00000000-0015-4000-8000-000000000702";
const timestamp = "2026-01-01T12:30:00.000Z";
const input = { id: "00000000-0015-4000-8000-000000000703", tipoHito: "salida", ocurridoEn: timestamp };
const authUser: User = {
  id: userId, app_metadata: { role: "tripulacion" }, user_metadata: {}, aud: "authenticated", created_at: timestamp,
};
const user = crearSesionUsuario(authUser, "tripulacion");
const found = (data: unknown): DbResult => ({ data, error: null });

function fakeClient(results: DbResult[]) {
  const calls: unknown[][] = [];
  const supabase = {
    from(table: string) {
      calls.push([table, "from"]);
      const result = results.shift();
      if (!result) throw new Error(`Unexpected query to ${table}`);
      const promise = Promise.resolve(result);
      const query = {
        select(...args: unknown[]) { calls.push([table, "select", ...args]); return query; },
        eq(...args: unknown[]) { calls.push([table, "eq", ...args]); return query; },
        insert(...args: unknown[]) { calls.push([table, "insert", ...args]); return query; },
        delete() { calls.push([table, "delete"]); return query; },
        single() { calls.push([table, "single"]); return promise; },
        maybeSingle() { calls.push([table, "maybeSingle"]); return promise; },
        then: promise.then.bind(promise),
      };
      return query;
    },
  } as unknown as App.Locals["supabase"];
  return { supabase, calls };
}

function context(supabase: App.Locals["supabase"], body: unknown, method = "POST"): APIContext {
  const url = new URL(`http://localhost/api/atenciones/${attentionId}/hitos`);
  return {
    url, params: { id: attentionId }, locals: { user, supabase },
    request: new Request(url, { method, headers: { Origin: url.origin }, body: JSON.stringify(body) }),
  } as unknown as APIContext;
}

async function response(handler: APIRoute, ctx: APIContext) {
  return await handler(ctx) as Response;
}

test("hito handler preserves the device UUID and timestamp and does not supply evento_id", async () => {
  const fake = fakeClient([
    found({ id: attentionId }), found({ id: 2 }), found({ id: input.id, ocurrido_en: timestamp }),
  ]);
  const result = await response(registerHito, context(fake.supabase, input));
  expect(result.status).toBe(201);
  expect(await result.json()).toEqual({ ok: true, hito: { id: input.id, tipoHito: "salida", ocurridoEn: timestamp } });
  expect(fake.calls).toContainEqual(["atencion_traslado", "eq", "id", attentionId]);
  expect(fake.calls).toContainEqual(["tipo_hito", "eq", "codigo", "salida"]);
  expect(fake.calls).toContainEqual(["hito_atencion", "insert", {
    id: input.id, atencion_id: attentionId, tipo_hito_id: 2, ocurrido_en: timestamp, registrado_por: userId,
  }]);
  expect(fake.calls).toContainEqual(["hito_atencion", "select", "id, ocurrido_en"]);
});

test("hito handler rejects a future device time (2099) with 422 before any query", async () => {
  const fake = fakeClient([]);
  const result = await response(registerHito,
    context(fake.supabase, { ...input, ocurridoEn: "2099-01-01T00:00:00.000Z" }));
  expect(result.status).toBe(422);
  expect(await result.json()).toEqual({ error: "hora_fuera_de_rango" });
  expect(fake.calls).toEqual([]);
});

for (const [tipo, table, column] of [
  ["documento", "documento_atencion", "documento_tipo_id"],
  ["preparacion", "preparacion_atencion", "preparacion_tipo_id"],
] as const) {
  for (const marcado of [true, false]) {
    test(`${tipo} handler ${marcado ? "marks" : "unmarks"} and requests affected rows`, async () => {
      const fake = fakeClient([found({ id: attentionId }), found({ id: 1 }), found([{ atencion_id: attentionId }])]);
      const result = await response(marcado ? markChecklist : unmarkChecklist,
        context(fake.supabase, { tipo, itemId: 1, marcado }, marcado ? "POST" : "DELETE"));
      expect(result.status).toBe(200);
      expect(await result.json()).toEqual({ ok: true, marcado });
      expect(fake.calls).toContainEqual([`${tipo}_tipo`, "eq", "id", 1]);
      expect(fake.calls).toContainEqual([table, "select", "atencion_id"]);
      if (marcado) {
        expect(fake.calls).toContainEqual([table, "insert", { atencion_id: attentionId, [column]: 1 }]);
      } else {
        expect(fake.calls).toContainEqual([table, "delete"]);
        expect(fake.calls).toContainEqual([table, "eq", "atencion_id", attentionId]);
        expect(fake.calls).toContainEqual([table, "eq", column, 1]);
      }
    });
  }

  test(`${tipo} handler rejects unmarking zero rows`, async () => {
    const fake = fakeClient([found({ id: attentionId }), found({ id: 1 }), found([])]);
    const result = await response(unmarkChecklist,
      context(fake.supabase, { tipo, itemId: 1, marcado: false }, "DELETE"));
    expect(result.status).toBe(409);
    expect(await result.json()).toEqual({ error: "checklist_sin_cambio" });
  });

  test(`${tipo} handler prechecks a missing catalog item`, async () => {
    const fake = fakeClient([found({ id: attentionId }), found(null)]);
    const result = await response(markChecklist, context(fake.supabase, { tipo, itemId: 32767, marcado: true }));
    expect(result.status).toBe(404);
    expect(await result.json()).toEqual({ error: "item_no_encontrado" });
  });
}

test.each([
  [markChecklist, "POST", false], [unmarkChecklist, "DELETE", true],
] as const)("checklist method and marcado must agree (%s %s %s)", async (handler, method, marcado) => {
  const fake = fakeClient([]);
  const result = await response(handler, context(fake.supabase, { tipo: "documento", itemId: 1, marcado }, method));
  expect(result.status).toBe(400);
  expect(await result.json()).toEqual({ error: "datos_invalidos" });
  expect(fake.calls).toEqual([]);
});

test("hito handler prechecks a missing catalog code", async () => {
  const fake = fakeClient([found({ id: attentionId }), found(null)]);
  const result = await response(registerHito, context(fake.supabase, input));
  expect(result.status).toBe(404);
  expect(await result.json()).toEqual({ error: "tipo_hito_no_encontrado" });
});

test("hito handler translates trigger errors instead of returning a successful response", async () => {
  const fake = fakeClient([
    found({ id: attentionId }), found({ id: 2 }),
    { data: null, error: { code: "P0001", message: "hito_fuera_de_orden" } },
  ]);
  const result = await response(registerHito, context(fake.supabase, input));
  expect(result.status).toBe(409);
  expect(await result.json()).toEqual({ error: "hito_fuera_de_orden" });
});

test("checklist handler translates inactive preparation errors", async () => {
  const fake = fakeClient([
    found({ id: attentionId }), found({ id: 1 }),
    { data: null, error: { code: "P0001", message: "item_no_vigente" } },
  ]);
  const result = await response(markChecklist,
    context(fake.supabase, { tipo: "preparacion", itemId: 1, marcado: true }));
  expect(result.status).toBe(422);
  expect(await result.json()).toEqual({ error: "item_no_vigente" });
});

test.each(["not-a-uuid", undefined])("invalid attention parameter %s is rejected before querying", async (id) => {
  const fake = fakeClient([]);
  const ctx = context(fake.supabase, input);
  ctx.params.id = id;
  const result = await response(registerHito, ctx);
  expect(result.status).toBe(400);
  expect(fake.calls).toEqual([]);
});

test("the FAT API route is private and grants only crew", () => {
  expect(obtenerRolesPermitidos(`/api/atenciones/${attentionId}/hitos`)).toEqual(["tripulacion"]);
  for (const role of USER_ROLES) {
    expect(tienePermisoRuta(`/api/atenciones/${attentionId}/checklist`, role)).toBe(role === "tripulacion");
  }
});
