import { describe, expect, it } from "vitest";
import {
  aIsoConDesfase,
  esquemaProgramacion,
  mensajeErrorProgramacion,
  traducirErrorProgramacion,
} from "./programacion";

const ID = "00000000-0051-4000-8000-000000000001";

describe("esquemaProgramacion (RF-25)", () => {
  it("acepta una fecha ISO con desfase", () => {
    expect(esquemaProgramacion.safeParse({ solicitudId: ID, programadaPara: "2026-12-31T12:00:00.000Z" }).success).toBe(
      true,
    );
  });

  it.each(["", "mañana", "2026-12-31", "2026-12-31T12:00:00"])("rechaza %j", (valor) => {
    expect(esquemaProgramacion.safeParse({ solicitudId: ID, programadaPara: valor }).success).toBe(false);
  });

  it("rechaza claves de más", () => {
    expect(
      esquemaProgramacion.safeParse({ solicitudId: ID, programadaPara: "2026-12-31T12:00:00Z", x: 1 }).success,
    ).toBe(false);
  });
});

describe("traducirErrorProgramacion", () => {
  it.each([
    [{ code: "42501" }, 403, "rol_no_autorizado"],
    [{ code: "P0002", message: "solicitud_no_encontrada" }, 404, "solicitud_no_encontrada"],
    [{ code: "P0001", message: "estado_invalido" }, 409, "estado_invalido"],
    [{ code: "P0001", message: "programada_para_invalida" }, 422, "programada_para_invalida"],
    [{ code: "22007" }, 422, "programada_para_invalida"],
    [{ code: "XX000" }, 500, "error_interno"],
  ])("traduce %j", (error, status, codigo) => {
    expect(traducirErrorProgramacion(error)).toEqual({ status, codigo });
  });
});

describe("presentación", () => {
  it("convierte el valor local a ISO y descarta lo vacío o inválido", () => {
    expect(aIsoConDesfase("2026-12-31T12:00")).toMatch(/^2026-12-31T\d{2}:00:00\.000Z$/);
    expect(aIsoConDesfase("")).toBeNull();
    expect(aIsoConDesfase("no es fecha")).toBeNull();
  });

  it("no muestra códigos técnicos", () => {
    expect(mensajeErrorProgramacion("estado_invalido")).not.toContain("estado_invalido");
    expect(mensajeErrorProgramacion("desconocido")).toBe(mensajeErrorProgramacion("error_interno"));
  });
});
