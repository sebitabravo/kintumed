import { describe, expect, it } from "vitest";
import { opcionesSpawn } from "./_procesos";

describe("opcionesSpawn", () => {
  it("no pide shell en macOS ni en Linux, para no cambiar su comportamiento", () => {
    expect(opcionesSpawn("darwin").shell).toBe(false);
    expect(opcionesSpawn("linux").shell).toBe(false);
  });

  it("pide shell solo en Windows, donde `pnpm` es un shim y no un ejecutable", () => {
    expect(opcionesSpawn("win32").shell).toBe(true);
  });
});