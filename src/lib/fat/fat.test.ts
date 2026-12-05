import { describe, expect, it } from "vitest";
import { USER_ROLES } from "@/db/enums";
import { esquemaChecklist, esquemaRegistroHito, puedeRegistrarHito, traducirErrorFat } from "./fat";

const hito = {
  id: "00000000-0015-4000-8000-000000000601", tipoHito: "salida", ocurridoEn: "2026-01-01T12:30:00.000Z",
};

describe("esquemaRegistroHito", () => {
  it("accepts a device UUID and UTC timestamp", () => {
    expect(esquemaRegistroHito.safeParse(hito)).toMatchObject({ success: true, data: hito });
  });
  it.each([
    { ...hito, eventoId: hito.id }, { ...hito, id: "not-a-uuid" },
    { ...hito, ocurridoEn: "2026-01-01T12:30:00" },
    { ...hito, ocurridoEn: "2026-01-01T12:30:00+00:00" },
    { ...hito, ocurridoEn: "2026-02-30T12:30:00Z" },
    ...["", "SALIDA", "hito-1", "abcdefghijklmnop", "salida\n"].map((tipoHito) => ({ ...hito, tipoHito })),
    {}, null,
  ])("rejects invalid input %j", (input) => {
    expect(esquemaRegistroHito.safeParse(input).success).toBe(false);
  });
  it("validates catalog code syntax without hardcoding catalog contents", () => {
    expect(esquemaRegistroHito.safeParse({ ...hito, tipoHito: "catalogo_nuevo" }).success).toBe(true);
  });
});

describe("esquemaChecklist", () => {
  it.each(["documento", "preparacion"])("accepts %s at both smallint boundaries", (tipo) => {
    for (const itemId of [1, 32767]) for (const marcado of [true, false]) {
      const input = { tipo, itemId, marcado };
      expect(esquemaChecklist.safeParse(input)).toMatchObject({ success: true, data: input });
    }
  });
  it.each([
    { tipo: "otro", itemId: 1, marcado: true },
    ...[0, -1, 32768, 1.5, "1"].map((itemId) => ({ tipo: "documento", itemId, marcado: true })),
    { tipo: "documento", itemId: 1, marcado: "false" },
    { tipo: "documento", itemId: 1 },
    { tipo: "documento", itemId: 1, marcado: true, extra: true },
  ])("rejects invalid checklist %j", (input) => {
    expect(esquemaChecklist.safeParse(input).success).toBe(false);
  });
});

it.each(USER_ROLES)("only crew may register hitos: %s", (role) => {
  expect(puedeRegistrarHito(role)).toBe(role === "tripulacion");
});

it.each([
  ["42501", "permission denied", "hito", 403, "rol_no_autorizado"],
  ["22P02", "invalid input", "hito", 422, "dato_invalido"],
  ...["atencion_no_encontrada", "tipo_hito_no_encontrado", "item_no_encontrado"]
    .map((message) => ["P0002", message, "hito", 404, message]),
  ...["estado_invalido", "hito_duplicado", "hito_fuera_de_orden", "checklist_sin_cambio"]
    .map((message) => ["P0001", message, "hito", 409, message]),
  ["P0001", "item_no_vigente", "checklist", 422, "item_no_vigente"],
  ["P0001", "hito_hora_incoherente", "hito", 409, "hito_hora_incoherente"],
  ["P0001", "hora_fuera_de_rango", "hito", 422, "hora_fuera_de_rango"],
  ["23505", "duplicate", "hito", 409, "hito_duplicado"],
  ["23505", "duplicate", "checklist", 409, "checklist_sin_cambio"],
  ["P0001", "unexpected secret detail", "hito", 500, "error_interno"],
  ["P0002", "unknown detail", "checklist", 500, "error_interno"],
  ["23503", "foreign key detail", "hito", 500, "error_interno"],
])("maps %s/%s in %s to %s/%s", (code, message, operation, status, codigo) => {
  expect(traducirErrorFat({ code: String(code), message: String(message) },
    operation as "hito" | "checklist")).toEqual({ status, codigo });
});
