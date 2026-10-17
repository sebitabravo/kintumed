import { readdirSync, readFileSync, statSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CLAVE_EVALUACION_CAMA } from "../../src/lib/estados";
import { catalogosBase, CLAVES_TRASLADO_BASE, type CatalogosBase } from "./catalogos-base";

const MIGRACION = new URL("../../supabase/migrations/00018_catalogos_base.sql", import.meta.url);

const TIPOS_CLAVE = ["destino", "resultado"];

// En SQL los literales van entre comillas simples y se duplican si el texto trae una.
const comoLiteral = (valor: string): string => `'${valor.replaceAll("'", "''")}'`;

const textosDelCatalogo = (catalogos: CatalogosBase): string[] => [
  ...catalogos.claveTraslado.map((clave) => clave.descripcion),
  ...catalogos.recinto.flatMap((fila) => [fila.codigo, fila.nombre, fila.tipo]),
  ...catalogos.tipoMovil.flatMap((fila) => [fila.codigo, fila.nombre, fila.dotacionMinima ?? ""]),
  ...catalogos.motivoSuspension.map((fila) => fila.nombre),
  ...catalogos.requerimiento.flatMap((fila) => [fila.codigo, fila.nombre, fila.categoria]),
].filter((valor) => valor.length > 0);

// El `stat` va sobre la ruta real, sin barra final: en POSIX una barra sobre un archivo que no es
// directorio da ENOTDIR, y Windows lo tolera, así que el fallo solo aparecía en el CI de Linux.
const archivosDeSrc = (directorio: URL): URL[] =>
  readdirSync(directorio).flatMap((nombre): URL[] => {
    const ruta = new URL(nombre, directorio);

    return statSync(ruta).isDirectory()
      ? archivosDeSrc(new URL(`${nombre}/`, directorio))
      : ruta.pathname.endsWith(".ts") ? [ruta] : [];
  });

describe("catalogosBase", () => {
  it("carga las claves 4, 6, 11, 15 y 16 de D-31", () => {
    expect([...CLAVES_TRASLADO_BASE]).toEqual([4, 6, 11, 15, 16]);
    expect(catalogosBase().claveTraslado.map((clave) => clave.id)).toEqual([4, 6, 11, 15, 16]);
  });

  it("no carga las claves Excel 3, 5, 7/1 y 8, pendientes de KIN-042", () => {
    const ids = catalogosBase().claveTraslado.map((clave) => clave.id);

    for (const pendiente of [3, 5, 7, 8]) expect(ids).not.toContain(pendiente);
  });

  it("la clave 4 es la de cama que exige la máquina de estados, y 15 y 16 son las de D-31", () => {
    const { claveTraslado } = catalogosBase();
    const clave4 = claveTraslado.find((clave) => clave.id === 4);

    expect(CLAVE_EVALUACION_CAMA).toBe(4);
    expect(clave4).toMatchObject({
      descripcion: "Traslado a otro centro hospitalario",
      requiereCama: true,
      vigente: true,
    });
    expect(claveTraslado.find((clave) => clave.id === 16)).toMatchObject({
      descripcion: "Traslado suspendido",
      vigente: true,
    });
    expect(claveTraslado.find((clave) => clave.id === 15)).toMatchObject({
      descripcion: "Otros trámites",
      vigente: true,
    });
  });

  it("la clave 11 se carga pero no vigente: su significado es verbal y D-31 no lo respalda", () => {
    const clave11 = catalogosBase().claveTraslado.find((clave) => clave.id === 11);

    expect(clave11).toMatchObject({
      descripcion: "Domicilio a control hospital o procedimiento hospital",
      requiereCama: false,
      vigente: false,
    });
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

  it("la migración versionada lleva las mismas filas que el módulo, y eso se comprueba sin Docker", () => {
    // El CI solo corre la suite unitaria, así que el desvío entre el módulo y el SQL tiene que fallar
    // aquí. La integración repite la comparación contra la base real, donde además manda RLS.
    const sql = readFileSync(MIGRACION, "utf8");
    const catalogos = catalogosBase();

    for (const tabla of ["clave_traslado", "recinto", "tipo_movil", "motivo_suspension", "requerimiento"]) {
      expect(sql, tabla).toContain(`INSERT INTO public.${tabla} (`);
    }
    for (const clave of catalogos.claveTraslado) {
      expect(sql, `clave ${clave.id}`).toContain(`(${clave.id}, ${comoLiteral(clave.descripcion)}`);
    }
    for (const texto of textosDelCatalogo(catalogos)) {
      expect(sql, texto).toContain(comoLiteral(texto));
    }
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