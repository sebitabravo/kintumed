import { describe, expect, it } from "vitest";
import { usuarioVigente } from "./vigencia";

describe("usuarioVigente", () => {
  it("acepta el mismo usuario", () => {
    expect(usuarioVigente("usuario-a", "usuario-a")).toBe(true);
  });

  it("rechaza otro usuario", () => {
    expect(usuarioVigente("usuario-a", "usuario-b")).toBe(false);
  });

  it("rechaza un usuario actual nulo", () => {
    expect(usuarioVigente("usuario-a", null)).toBe(false);
  });

  it("rechaza un usuario de store vacío", () => {
    expect(usuarioVigente("", "usuario-a")).toBe(false);
  });
});
