import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { generarMarkdown } from "./generar";

const RUTA_MANUAL = new URL("../../MANUAL_USUARIO.md", import.meta.url);

describe("generador del manual", () => {
  it("es determinista: dos corridas producen el mismo texto", () => {
    expect(generarMarkdown()).toBe(generarMarkdown());
  });

  it("incluye título, índice y las cuatro partes de cada vista", () => {
    const texto = generarMarkdown();
    expect(texto).toContain("# Manual de usuario de Kintumed");
    expect(texto).toContain("## Índice");
    expect(texto).toContain("### Para qué sirve");
    expect(texto).toContain("### Paso a paso");
    expect(texto).toContain("### ¿Qué hacer si se va el internet?");
    expect(texto).toContain("### Errores comunes");
  });

  it("MANUAL_USUARIO.md coincide exactamente con el módulo", () => {
    const archivo = readFileSync(RUTA_MANUAL, "utf8");
    expect(archivo).toBe(`${generarMarkdown()}\n`);
  });
});
