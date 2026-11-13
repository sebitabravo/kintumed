import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const pagina = readFileSync(new URL("./pwa/sin-conexion.astro", import.meta.url), "utf8");

// #125: la página sin conexión vuelve sola cuando regresa la red, sin cambiar su texto visible.
describe("reintento automático de la página sin conexión (#125)", () => {
  it("escucha online, sondea el servidor y vuelve a la ruta de origen", () => {
    expect(pagina).toContain('addEventListener("online"');
    expect(pagina).toContain('fetch("/login"');
    expect(pagina).toContain("location.reload()");
  });

  it("si se abrió directo vuelve a la lista de atenciones", () => {
    expect(pagina).toContain('location.replace("/pwa/atenciones")');
  });

  it("conserva el enlace de reintento manual como respaldo", () => {
    expect(pagina).toContain('href="/pwa/atenciones"');
  });
});
