import { describe, expect, it } from "vitest";
import { opcionesSpawn } from "./plataforma";

// Vive en el proyecto `unit` a propósito: `pnpm test` es lo que corre el CI, y esta decisión de
// plataforma no puede quedar solo cubierta por la suite de integración.
describe("opcionesSpawn", () => {
  it("no pide shell en macOS ni en Linux, para no cambiar su comportamiento", () => {
    expect(opcionesSpawn("darwin").shell).toBe(false);
    expect(opcionesSpawn("linux").shell).toBe(false);
  });

  it("pide shell solo en Windows, donde `pnpm` es un shim y no un ejecutable", () => {
    expect(opcionesSpawn("win32").shell).toBe(true);
  });
});