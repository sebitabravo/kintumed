import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const layout = readFileSync(new URL("./BaseLayout.astro", import.meta.url), "utf8");

// #124: al volver la red la pestaña vencida no recarga a ciegas. `navigator.onLine` indica interfaz, no alcance
// del servidor, y una recarga sin red deja el error del navegador en vez de la página.
describe("recarga de la sesión vencida al volver la red (#124)", () => {
  const manejador = layout.slice(layout.indexOf('addEventListener("online"'));
  const bloqueOnline = manejador.slice(0, manejador.indexOf("});") + 3);

  it("sondea el servidor antes de recargar y reintenta con espera acotada", () => {
    expect(bloqueOnline).toContain("sondear");
    expect(layout).toContain('fetch("/login"');
    expect(layout).toContain('mode: "no-cors"');
    expect(layout).toContain("[0, 500, 1000, 2000]");
  });

  it("solo recarga cuando la sonda responde", () => {
    expect(bloqueOnline).not.toMatch(/classList\.contains\([^)]*\)\)\s*location\.reload\(\)/);
    expect(bloqueOnline).toMatch(/if \(responde\) location\.reload\(\)/);
  });
});

describe("sonda de reconexión", () => {
  it("corta cada intento a los 3 s y no lanza sondeos en paralelo", () => {
    expect(layout).toContain("AbortSignal.timeout(3000)");
    expect(layout).toContain("if (sondeando ||");
  });
});
