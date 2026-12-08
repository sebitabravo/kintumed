import { afterEach, describe, expect, it, vi } from "vitest";
import { copiarAlPortapapeles } from "./portapapeles";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("copiarAlPortapapeles", () => {
  it("rechaza cadenas vacías o solo espacios", async () => {
    expect(await copiarAlPortapapeles("   ")).toBe(false);
  });

  it("usa navigator.clipboard.writeText cuando está disponible", async () => {
    const writeText = vi.fn(async () => undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    expect(await copiarAlPortapapeles("  clave-temporal  ")).toBe(true);
    expect(writeText).toHaveBeenCalledWith("clave-temporal");
    vi.unstubAllGlobals();
  });

  it("recurre a execCommand cuando navigator.clipboard falla", async () => {
    const writeText = vi.fn(async () => {
      throw new Error("denegado");
    });
    const removed = vi.fn();
    const selected = vi.fn();
    const appended = vi.fn();
    const execCommand = vi.fn(() => true);
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    vi.stubGlobal("document", {
      body: { appendChild: appended },
      createElement: () => ({
        value: "",
        style: {},
        setAttribute: vi.fn(),
        select: selected,
        remove: removed,
      }),
      execCommand,
    });

    expect(await copiarAlPortapapeles("secreto-totp")).toBe(true);
    expect(appended).toHaveBeenCalledTimes(1);
    expect(selected).toHaveBeenCalledTimes(1);
    expect(execCommand).toHaveBeenCalledWith("copy");
    expect(removed).toHaveBeenCalledTimes(1);
    vi.unstubAllGlobals();
  });
});
