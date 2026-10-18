import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CLAVE_EVALUACION_CAMA } from "../../src/lib/estados";
import { catalogosBase, CLAVES_TRASLADO_BASE, type CatalogosBase } from "./catalogos-base";

const MIGRACION_BASE = new URL("../../supabase/migrations/00018_catalogos_base.sql", import.meta.url);
const MIGRACION_VIA = new URL("../../supabase/migrations/00020_via_ingreso_catalogo.sql", import.meta.url);

const TIPOS_CLAVE = ["destino", "resultado"];

// El guard anti-hardcodeo tiene que mirar lo que la app puede leer, no solo TypeScript: un catálogo
// escrito en un componente Astro o en una isla Preact cuenta igual. `.svelte` no existe en el repo.
const EXTENSIONES_FUENTE = [".ts", ".tsx", ".astro"];

// En SQL los literales van entre comillas simples y se duplican si el texto trae una.
const comoLiteral = (valor: string): string => `'${valor.replaceAll("'", "''")}'`;

const sqlBooleano = (valor: boolean): string => (valor ? "true" : "false");
const sqlTexto = (valor: string | null): string => (valor === null ? "NULL" : comoLiteral(valor));

// Cada fila como tupla SQL completa: comparar solo literales dejaría pasar cambios en `vigente`,
// `requiere_cama` o `tipo`.
const tuplasDe = (catalogos: CatalogosBase): string[] => [
  ...catalogos.claveTraslado.map((fila) =>
    `(${fila.id}, ${comoLiteral(fila.descripcion)}, ${comoLiteral(fila.tipo)}, `
    + `${sqlBooleano(fila.requiereCama)}, ${sqlBooleano(fila.vigente)})`),
  ...catalogos.base.map((fila) =>
    `(${fila.id}, ${comoLiteral(fila.codigo)}, ${comoLiteral(fila.nombre)}, ${sqlBooleano(fila.vigente)})`),
  ...catalogos.recinto.map((fila) =>
    `(${fila.id}, ${comoLiteral(fila.codigo)}, ${comoLiteral(fila.nombre)}, ${comoLiteral(fila.tipo)}, `
    + `${sqlTexto(fila.comuna)})`),
  ...catalogos.tipoMovil.map((fila) =>
    `(${fila.id}, ${comoLiteral(fila.codigo)}, ${comoLiteral(fila.nombre)}, ${sqlTexto(fila.dotacionMinima)})`),
  ...catalogos.motivoSuspension.map((fila) => `(${fila.id}, ${comoLiteral(fila.nombre)})`),
  ...catalogos.requerimiento.map((fila) =>
    `(${fila.id}, ${comoLiteral(fila.codigo)}, ${comoLiteral(fila.nombre)}, ${comoLiteral(fila.categoria)})`),
];

// La vía de ingreso vive en la migración `00020` (KIN-007), aparte de las seis tablas de `00018`.
const tuplasDeVia = (catalogos: CatalogosBase): string[] =>
  catalogos.viaIngreso.map((fila) => `(${fila.id}, ${comoLiteral(fila.nombre)})`);

const textosDelCatalogo = (catalogos: CatalogosBase): string[] => [
  ...catalogos.claveTraslado.map((clave) => clave.descripcion),
  ...catalogos.base.map((fila) => fila.codigo),
  ...catalogos.recinto.flatMap((fila) => [fila.codigo, fila.nombre, fila.tipo]),
  ...catalogos.tipoMovil.flatMap((fila) => [fila.codigo, fila.nombre, fila.dotacionMinima ?? ""]),
  ...catalogos.motivoSuspension.map((fila) => fila.nombre),
  ...catalogos.requerimiento.flatMap((fila) => [fila.codigo, fila.nombre, fila.categoria]),
].filter((valor) => valor.length > 0);

// `withFileTypes` evita el `stat` por entrada: con barra final sobre un archivo, POSIX responde ENOTDIR y
// el fallo solo aparecía en el CI de Linux (Windows lo tolera).
const fuentesDe = (directorio: URL): URL[] =>
  readdirSync(directorio, { withFileTypes: true }).flatMap((entrada): URL[] => {
    const ruta = new URL(entrada.name, directorio);

    if (entrada.isDirectory()) return fuentesDe(new URL(`${entrada.name}/`, directorio));
    return EXTENSIONES_FUENTE.some((extension) => entrada.name.endsWith(extension)) ? [ruta] : [];
  });

// Devuelve el catálogo que una fuente lleva embebido, o `null` si está limpia. Se prueban sus dos casos
// (detecta y no detecta) para que el guard no se vuelva verde por no mirar nada.
//
// Dos decisiones para que el guard no señale de más ni de menos:
// - Quedan fuera los valores que el esquema ya declara por sí mismo: los códigos de `VEHICLE_TYPES` viven en
//   `src/db/enums.ts` como conjunto acotado del CHECK, y los de `base` son numéricos.
// - Exigimos dos o más valores distintos del mismo catálogo. Una palabra suelta como «paciente» es también
//   el nombre de una tabla, pero una lista de recintos o de motivos sí es un catálogo hardcodeado.
const CATALOGOS_TEXTO = (catalogos: CatalogosBase): [string, string[]][] => [
  ["claves", catalogos.claveTraslado.map((fila) => fila.descripcion)],
  ["recintos", catalogos.recinto.flatMap((fila) => [fila.codigo, fila.nombre])],
  ["moviles", catalogos.tipoMovil.map((fila) => fila.nombre)],
  ["motivos", catalogos.motivoSuspension.map((fila) => fila.nombre)],
  ["requerimientos", catalogos.requerimiento.flatMap((fila) => [fila.codigo, fila.nombre])],
  ["vias", catalogos.viaIngreso.map((fila) => fila.nombre)],
];

const MINIMO_VALORES = 2;
const LARGO_MINIMO = 4;
const escaparRegex = (valor: string): string => valor.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const contieneLiteralCompleto = (fuente: string, valor: string): boolean => {
  const literal = escaparRegex(valor);
  return new RegExp("(['\"`])\\s*" + literal + "\\s*\\1|>\\s*" + literal + "\\s*<").test(fuente);
};

const detectaCatalogo = (fuente: string, catalogos: CatalogosBase): string | null => {
  if (/INSERT\s+INTO/i.test(fuente)) return "INSERT INTO";

  for (const [nombre, valores] of CATALOGOS_TEXTO(catalogos)) {
    const encontrados = new Set(
      valores.filter((valor) => valor.length >= LARGO_MINIMO && contieneLiteralCompleto(fuente, valor)),
    );
    if (encontrados.size >= MINIMO_VALORES) return nombre;
  }

  return null;
};

describe("catalogosBase", () => {
  it("carga las claves 4, 6, 11, 15 y 16 de D-31", () => {
    expect([...CLAVES_TRASLADO_BASE]).toEqual([4, 6, 11, 15, 16]);
    expect(catalogosBase().claveTraslado.map((clave) => clave.id)).toEqual([4, 6, 11, 15, 16]);
  });

  it("carga la clave 11 inactiva con el significado confirmado por el dueño", () => {
    expect(catalogosBase().claveTraslado.find(({ id }) => id === 11)).toEqual({
      id: 11,
      descripcion: "Domicilio a control hospital o procedimiento hospital",
      tipo: "destino",
      requiereCama: false,
      vigente: false,
    });
  });

  it("no carga las claves Excel 3, 5, 7/1 ni 8, pendientes de KIN-042", () => {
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

  it("carga las siete bases del Excel, todas inactivas", () => {
    const { base } = catalogosBase();

    expect(base.map((fila) => fila.codigo)).toEqual(["3", "9", "13", "15", "18", "20", "ASA"]);
    expect(base.every((fila) => fila.vigente === false)).toBe(true);
    // Sin nombre oficial en el Informe, el nombre técnico es el código.
    expect(base.every((fila) => fila.nombre === fila.codigo)).toBe(true);
  });

  it("carga las vías de ingreso del Informe 2 (RF-02)", () => {
    expect(catalogosBase().viaIngreso).toEqual([
      { id: 9001, nombre: "correo" },
      { id: 9002, nombre: "teléfono" },
      { id: 9003, nombre: "presencial" },
    ]);
  });

  it("los textos caben en los CHECK de src/db/schema.ts (D-17)", () => {
    const { claveTraslado, base, recinto, tipoMovil, motivoSuspension, requerimiento, viaIngreso } = catalogosBase();

    for (const clave of claveTraslado) {
      expect(clave.descripcion.length).toBeLessThanOrEqual(80);
      expect(TIPOS_CLAVE).toContain(clave.tipo);
    }
    for (const fila of base) {
      expect(fila.codigo.length).toBeLessThanOrEqual(10);
      expect(fila.nombre.length).toBeLessThanOrEqual(60);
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
    for (const fila of viaIngreso) {
      expect(fila.nombre.length).toBeLessThanOrEqual(30);
    }
  });

  it("no repite ids, códigos ni nombres, que son únicos en el esquema", () => {
    const { claveTraslado, base, recinto, tipoMovil, motivoSuspension, requerimiento, viaIngreso } = catalogosBase();

    for (const filas of [claveTraslado, base, recinto, tipoMovil, motivoSuspension, requerimiento, viaIngreso]) {
      expect(new Set(filas.map((fila) => fila.id)).size).toBe(filas.length);
    }
    for (const filas of [base, recinto, tipoMovil, requerimiento]) {
      expect(new Set(filas.map((fila) => fila.codigo)).size).toBe(filas.length);
    }
    for (const filas of [base, recinto, motivoSuspension, requerimiento, viaIngreso]) {
      expect(new Set(filas.map((fila) => fila.nombre)).size).toBe(filas.length);
    }
  });

  it("los tipos de móvil usan los códigos del Informe 2 (RF-30, fig. 21)", () => {
    expect(catalogosBase().tipoMovil.map((tipo) => tipo.codigo)).toEqual(["ATS", "BAS", "AVA"]);
  });

  it("carga los requerimientos logísticos de los formularios", () => {
    const { requerimiento } = catalogosBase();

    expect(requerimiento).toEqual([
      { id: 9001, codigo: "CAMILLA", nombre: "Camilla", categoria: "posicion" },
      { id: 9002, codigo: "SENTADO", nombre: "Sentado", categoria: "posicion" },
      { id: 9003, codigo: "INMOVILIZA", nombre: "Inmovilización", categoria: "dispositivo" },
      { id: 9004, codigo: "BIC", nombre: "BIC", categoria: "dispositivo" },
      { id: 9005, codigo: "INCUBADORA", nombre: "Incubadora", categoria: "dispositivo" },
      { id: 9006, codigo: "OXIGENO", nombre: "Oxígeno", categoria: "dispositivo" },
      { id: 9007, codigo: "CVC", nombre: "CVC", categoria: "dispositivo" },
      { id: 9008, codigo: "TET", nombre: "TET", categoria: "dispositivo" },
      { id: 9009, codigo: "VVP", nombre: "Vía venosa", categoria: "dispositivo" },
      { id: 9010, codigo: "SNY", nombre: "SNY", categoria: "dispositivo" },
      { id: 9011, codigo: "SNG", nombre: "SNG", categoria: "dispositivo" },
      { id: 9012, codigo: "SFOLEY", nombre: "Sonda Foley", categoria: "dispositivo" },
      { id: 9013, codigo: "CONTENCION", nombre: "Contención", categoria: "dispositivo" },
      { id: 9014, codigo: "AISLAMIENT", nombre: "Aislamiento", categoria: "condicion" },
      { id: 9015, codigo: "NOVIDENTE", nombre: "No vidente", categoria: "condicion" },
      { id: 9016, codigo: "HIPOACUSIC", nombre: "Hipoacúsico", categoria: "condicion" },
      { id: 9017, codigo: "OBESO", nombre: "Obeso", categoria: "condicion" },
      { id: 9018, codigo: "POSTRADO", nombre: "Postrado", categoria: "condicion" },
    ]);
    expect(requerimiento.every(({ categoria }) => ["dispositivo", "posicion", "condicion"].includes(categoria)))
      .toBe(true);
    expect(requerimiento.every(({ codigo }) => !codigo.startsWith("KIN006-"))).toBe(true);
    expect(requerimiento.every(({ categoria }) => categoria !== "sintetica")).toBe(true);
  });

  it("es determinista: dos llamadas dan el mismo contenido", () => {
    expect(catalogosBase()).toEqual(catalogosBase());
  });

  it("la migración 00018 lleva las mismas filas que el módulo, y eso se comprueba sin Docker", () => {
    // El CI solo corre la suite unitaria, así que el desvío entre el módulo y el SQL tiene que fallar
    // aquí. La comparación es por tupla completa, no por literal suelto: si cambian `vigente`,
    // `requiere_cama` o `tipo`, la tupla deja de coincidir. La integración repite la comparación contra la
    // base real, donde además manda RLS.
    const sql = readFileSync(MIGRACION_BASE, "utf8");
    const catalogos = catalogosBase();

    for (const tabla of ["clave_traslado", "base", "recinto", "tipo_movil", "motivo_suspension", "requerimiento"]) {
      expect(sql, tabla).toContain(`INSERT INTO public.${tabla} (`);
    }
    for (const tupla of tuplasDe(catalogos)) {
      expect(sql.replace(/\s+/g, " "), tupla.slice(0, 60)).toContain(tupla);
    }
    for (const texto of textosDelCatalogo(catalogos)) {
      expect(sql, texto).toContain(comoLiteral(texto));
    }
  });

  it("la migración 00020 lleva las mismas vías de ingreso que el módulo", () => {
    const sql = readFileSync(MIGRACION_VIA, "utf8");
    const catalogos = catalogosBase();

    expect(sql).toContain("INSERT INTO public.via_ingreso (");
    for (const tupla of tuplasDeVia(catalogos)) {
      expect(sql.replace(/\s+/g, " "), tupla).toContain(tupla);
    }
    for (const texto of catalogos.viaIngreso.map((fila) => fila.nombre)) {
      expect(sql, texto).toContain(comoLiteral(texto));
    }
  });

  it("el guard anti-hardcodeo ve fuentes reales y detecta un catálogo embebido", () => {
    const raiz = new URL("../../src/", import.meta.url);
    const rutas = fuentesDe(raiz).map((ruta) => decodeURIComponent(ruta.pathname));

    // Caso positivo: el recorrido tiene que encontrar lo que la app puede leer de verdad, incluidos los
    // componentes Astro y las islas, no solo los `.ts`.
    expect(rutas.length).toBeGreaterThan(10);
    expect(rutas.some((ruta) => ruta.endsWith("/src/middleware.ts"))).toBe(true);
    expect(rutas.some((ruta) => ruta.endsWith(".astro"))).toBe(true);

    // Caso negativo: el detector tiene que responder ante un catálogo escrito dentro de una isla o de un
    // componente, y no marcar código limpio ni una palabra que solo coincide por casualidad.
    expect(detectaCatalogo("const recintos = ['HHHA', 'HCUM'];", catalogosBase())).toBe("recintos");
    expect(detectaCatalogo("<label>Código del paciente</label><label>Tipo de móvil</label>", catalogosBase()))
      .toBeNull();
    expect(detectaCatalogo("<option>cupo</option><option>clínico</option>", catalogosBase())).toBe("motivos");
    expect(detectaCatalogo("const r = ['Camilla', 'Sentado'];", catalogosBase())).toBe("requerimientos");
    expect(detectaCatalogo("await db.execute(`INSERT INTO public.recinto (id) VALUES (1)`);", catalogosBase()))
      .toBe("INSERT INTO");
    expect(detectaCatalogo("const motivos = ['cupo'];", catalogosBase())).toBeNull();
    expect(detectaCatalogo("const vias = ['correo', 'teléfono'];", catalogosBase())).toBe("vias");
    expect(detectaCatalogo("export const vacio = [];", catalogosBase())).toBeNull();
  });

  it("la app no lleva el catálogo en código (KIN-008)", () => {
    const raiz = new URL("../../src/", import.meta.url);
    const catalogos = catalogosBase();

    for (const ruta of fuentesDe(raiz)) {
      expect(detectaCatalogo(readFileSync(ruta, "utf8"), catalogos), ruta.pathname).toBeNull();
    }
  });
});
