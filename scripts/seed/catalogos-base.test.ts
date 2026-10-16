import { readdirSync, readFileSync, statSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CLAVE_EVALUACION_CAMA } from "../../src/lib/estados";
import { catalogosBase, CLAVES_TRASLADO_BASE } from "./catalogos-base";

const TIPOS_CLAVE = ["destino", "resultado"];

const archivosDeSrc = (directorio: URL): URL[] =>
  readdirSync(directorio).flatMap((nombre): URL[] => {
    const ruta = new URL(`${nombre}/`, directorio);

    return statSync(ruta).isDirectory() ? archivosDeSrc(ruta) : ruta.pathname.endsWith(".ts") ? [ruta] : [];
  });

describe("catalogosBase", () => {
  it("carga las claves 4, 6, 15 y 16 de la unidad", () => {
    expect([...CLAVES_TRASLADO_BASE]).toEqual([4, 6, 15, 16]);
    expect(catalogosBase().claveTraslado.map((clave) => clave.id)).toEqual([4, 6, 15, 16]);
  });

  it("no inventa las claves 8 y 11, pendientes de KIN-042", () => {
    const ids = catalogosBase().claveTraslado.map((clave) => clave.id);

    expect(ids).not.toContain(8);
    expect(ids).not.toContain(11);
  });

  it("la clave 4 es la de evaluación de cama que exige la máquina de estados", () => {
    const clave4 = catalogosBase().claveTraslado.find((clave) => clave.id === 4);

    expect(CLAVE_EVALUACION_CAMA).toBe(4);
    expect(clave4).toMatchObject({ requiereCama: true, vigente: true });
  });

  it("la clave 16 es la de suspensión y la 15 no está vigente", () => {
    const { claveTraslado } = catalogosBase();

    expect(claveTraslado.find((clave) => clave.id === 16)).toMatchObject({
      descripcion: "Suspensión de traslado",
      vigente: true,
    });
    expect(claveTraslado.find((clave) => clave.id === 15)?.vigente).toBe(false);
  });

  it("los textos caben en los CHECK de src/db/schema.ts (D-17)", () => {
    const { claveTraslado, recinto, tipoMovil, motivoSuspension, requerimiento } = catalogosBase();

    for (const clave of claveTraslado) {
      expect(clave.descripcion.length).toBeLessThanOrEqual(80);
      expect(TIPOS_CLAVE).toContain(clave.tipo);
    }
    for (const fila of recinto) {
      expect(fila.codigo.length).toBeLessThanOrEqual(12);
      expect(fila.nombre.length).toBeLessThanOrEqual(120);
      expect(fila.tipo.length).toBeLessThanOrEqual(30);
      expect(fila.comuna === null || fila.comuna.length <= 60).toBe(true);
    }
    for (const fila of tipoMovil) {
      expect(fila.nombre.length).toBeLessThanOrEqual(40);
    }
    for (const fila of motivoSuspension) {
      expect(fila.nombre.length).toBeLessThanOrEqual(30);
    }
    for (const fila of requerimiento) {
      expect(fila.codigo.length).toBeLessThanOrEqual(10);
      expect(fila.nombre.length).toBeLessThanOrEqual(60);
      expect(fila.categoria.length).toBeLessThanOrEqual(15);
    }
  });

  it("no repite ids, códigos ni nombres, que son únicos en el esquema", () => {
    const { claveTraslado, recinto, tipoMovil, motivoSuspension, requerimiento } = catalogosBase();

    for (const filas of [claveTraslado, recinto, tipoMovil, motivoSuspension, requerimiento]) {
      expect(new Set(filas.map((fila) => fila.id)).size).toBe(filas.length);
    }
    for (const filas of [recinto, tipoMovil, requerimiento]) {
      expect(new Set(filas.map((fila) => fila.codigo)).size).toBe(filas.length);
    }
    for (const filas of [recinto, motivoSuspension, requerimiento]) {
      expect(new Set(filas.map((fila) => fila.nombre)).size).toBe(filas.length);
    }
  });

  it("los tipos de móvil usan los códigos del Informe 2 (RF-30, fig. 21)", () => {
    expect(catalogosBase().tipoMovil.map((tipo) => tipo.codigo)).toEqual(["ATS", "BAS", "AVA"]);
  });

  it("es determinista: dos llamadas dan el mismo contenido", () => {
    expect(catalogosBase()).toEqual(catalogosBase());
  });

  it("la app no lleva el catálogo en código (KIN-008)", () => {
    const raiz = new URL("../../src/", import.meta.url);

    for (const ruta of archivosDeSrc(raiz)) {
      const fuente = readFileSync(ruta, "utf8");
      expect(fuente, ruta.pathname).not.toMatch(/INSERT\s+INTO/i);
      for (const clave of catalogosBase().claveTraslado) {
        expect(fuente, `${ruta.pathname}: clave ${clave.id}`).not.toContain(clave.descripcion);
      }
    }
  });
});