import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const aviso = readFileSync(new URL("./AvisoConexion.astro", import.meta.url), "utf8");

describe("aviso de conectividad PWA", () => {
  it("usa la frase de copia guardada, accesible y disponible dentro del HTML offline", () => {
    expect(aviso).toContain("Sin conexión: mostrando la última copia guardada.");
    expect(aviso).toContain('role="status"');
    expect(aviso).toContain('aria-live="polite"');
    expect(aviso).toContain('<script is:inline>');
    expect(aviso).toContain('window.addEventListener("offline"');
    expect(aviso).toContain('window.addEventListener("online"');
  });

  it("lo presenta como franja informativa Hanami (T8/S2, D-112)", () => {
    expect(aviso).toContain("rounded-surface");
    expect(aviso).toContain("border-pending-accent");
    expect(aviso).toContain("bg-pending-background");
  });
});
