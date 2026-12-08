import { getTableColumns } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { solicitudTraslado } from "./schema";

describe("solicitud_traslado", () => {
  it("declara el origen diferido como marca booleana opcional por defecto", () => {
    const columna = getTableColumns(solicitudTraslado).registroDiferido;

    expect(columna.name).toBe("registro_diferido");
    expect(columna.notNull).toBe(true);
    expect(columna.default).toBe(false);
  });
});
