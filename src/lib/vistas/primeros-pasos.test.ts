import { describe, expect, it } from "vitest";
import type { UserRole } from "@/db/enums";
import { ETIQUETA_ROL_MANUAL, SECCIONES_MANUAL } from "@/manual/contenido";
import { hrefPaso, pasosPrimerosPasos } from "./primeros-pasos";

const ROLES = Object.keys(ETIQUETA_ROL_MANUAL) as UserRole[];

const seccionDelManual = (id: string) => SECCIONES_MANUAL.find((seccion) => seccion.id === id);

describe("pasosPrimerosPasos", () => {
  it.each(ROLES)("ofrece entre 3 y 5 pasos para %s", (rol) => {
    const cantidad = pasosPrimerosPasos(rol).length;

    expect(cantidad).toBeGreaterThanOrEqual(3);
    expect(cantidad).toBeLessThanOrEqual(5);
  });

  it.each(ROLES)("apunta cada paso de %s a una sección del manual que incluye ese rol", (rol) => {
    for (const paso of pasosPrimerosPasos(rol)) {
      const seccion = seccionDelManual(paso.seccionManual);

      expect(seccion, `ancla inexistente: ${paso.seccionManual}`).toBeDefined();
      expect(seccion?.roles, paso.seccionManual).toContain(rol);
    }
  });

  it.each(ROLES)("no repite una sección entre los pasos de %s", (rol) => {
    const anclas = pasosPrimerosPasos(rol).map((paso) => paso.seccionManual);

    expect(new Set(anclas).size).toBe(anclas.length);
  });

  it.each(ROLES)("da título y descripción a cada paso de %s", (rol) => {
    for (const paso of pasosPrimerosPasos(rol)) {
      expect(paso.titulo.trim()).not.toBe("");
      expect(paso.descripcion.trim()).not.toBe("");
    }
  });
});

describe("hrefPaso", () => {
  it("apunta al ancla de la sección dentro de /manual", () => {
    const [primero] = pasosPrimerosPasos("gestor_cama");

    expect(hrefPaso(primero!)).toBe("/manual#gestion-cama");
  });
});
