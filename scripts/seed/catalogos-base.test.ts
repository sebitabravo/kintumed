import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { catalogosBase, CLAVES_TRASLADO_BASE, type CatalogosBase } from "./catalogos-base";
import { generarCasos } from "./generar-casos";

const MIGRACION_BASE = new URL("../../supabase/migrations/00018_catalogos_base.sql", import.meta.url);
const MIGRACION_VIA = new URL("../../supabase/migrations/00020_via_ingreso_catalogo.sql", import.meta.url);

const MIGRACION_DIGITACION = new URL("../../supabase/migrations/00058_catalogos_digitacion.sql", import.meta.url);
const MIGRACION_AEROMEDICO = new URL("../../supabase/migrations/00059_tipo_movil_aeromedico.sql", import.meta.url);
const MIGRACION_DESCRIPCIONES = new URL(
  "../../supabase/migrations/00060_clave_traslado_descripciones.sql", import.meta.url,
);
const TIPOS_CLAVE = ["destino", "resultado"];
const CLAVES_PROVISORIAS = [3, 5, 8];
const DESCRIPCION_PROVISORIA = "Clave observada en la digitación de la unidad; significado pendiente (KIN-042)";

// El guard anti-hardcodeo tiene que mirar lo que la app puede leer, no solo TypeScript: un catálogo
// escrito en un componente Astro o en una isla Preact cuenta igual. `.svelte` no existe en el repo.
const EXTENSIONES_FUENTE = [".ts", ".tsx", ".astro"];

// En SQL los literales van entre comillas simples y se duplican si el texto trae una.
const comoLiteral = (valor: string): string => `'${valor.replaceAll("'", "''")}'`;

const sqlBooleano = (valor: boolean): string => (valor ? "true" : "false");
const sqlTexto = (valor: string | null): string => (valor === null ? "NULL" : comoLiteral(valor));

// Cada fila como tupla SQL completa: comparar solo literales dejaría pasar cambios en `vigente`,
// `requiere_cama` o `tipo`.
const tuplaClave = (fila: CatalogosBase["claveTraslado"][number]): string =>
  `(${fila.id}, ${comoLiteral(fila.descripcion)}, ${comoLiteral(fila.tipo)}, `
  + `${sqlBooleano(fila.requiereCama)}, ${sqlBooleano(fila.vigente)})`;

const tuplasDe = (catalogos: CatalogosBase): string[] => [
  ...catalogos.claveTraslado.map(tuplaClave),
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
// - Los códigos de `VEHICLE_TYPES` ya forman un conjunto de filtros en `src/db/enums.ts`; los de `base`
//   son numéricos. Solo se controlan los nombres de tipos de móvil.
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
  it("carga las claves de D-31 y las numéricas de D-120, sin convertir 7/1 en 7", () => {
    expect([...CLAVES_TRASLADO_BASE]).toEqual([3, 4, 5, 6, 8, 11, 15, 16]);
    expect(catalogosBase().claveTraslado.map((clave) => clave.id)).toEqual([...CLAVES_TRASLADO_BASE]);
  });

  it("carga la clave 11 vigente con descripción provisoria hasta que la unidad la confirme", () => {
    expect(catalogosBase().claveTraslado.find(({ id }) => id === 11)).toEqual({
      id: 11,
      descripcion: DESCRIPCION_PROVISORIA,
      tipo: "destino",
      requiereCama: false,
      vigente: true,
    });
  });

  it("activa la 11 sin cambiar las claves ni los conteos de la historia sintética", () => {
    const { catalogos, solicitudes, eventos, intentos } = generarCasos();

    expect(catalogos.claveTraslado.find(({ id }) => id === 11)?.vigente).toBe(true);
    expect([...new Set(solicitudes.map(({ claveId }) => claveId))].sort((a, b) => a - b)).toEqual([4, 6, 15]);
    expect(eventos).toHaveLength(1060);
    expect(intentos).toHaveLength(75);
  });

  it("reserva las claves 3, 5 y 8 como provisorias e inactivas", () => {
    expect(catalogosBase().claveTraslado.filter((clave) => !clave.vigente)).toEqual(
      CLAVES_PROVISORIAS.map((id) => ({
        id, descripcion: DESCRIPCION_PROVISORIA, tipo: "destino", requiereCama: false, vigente: false,
      })),
    );
  });

  it.each([
    [4, "Traslado a otro centro hospitalario", "destino", true],
    [6, "Traslado a domicilio", "destino", false],
    [15, "Otros trámites", "destino", false],
    [16, "Traslado no realizado o suspendido", "resultado", false],
  ])("carga la clave %i según el Anexo E sin cambiar sus reglas", (id, descripcion, tipo, requiereCama) => {
    expect(catalogosBase().claveTraslado.find((clave) => clave.id === id)).toEqual({
      id, descripcion, tipo, requiereCama, vigente: true,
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

  it("conserva los tipos del Informe 2 (RF-30) y carga AEM con nivel 4 y dotación mínima 2", () => {
    expect(catalogosBase().tipoMovil).toEqual([
      { id: 9001, codigo: "ATS", nombre: "Transporte simple", dotacionMinima: "2", nivel: 1 },
      { id: 9002, codigo: "BAS", nombre: "Básico", dotacionMinima: "2", nivel: 2 },
      { id: 9003, codigo: "AVA", nombre: "Avanzado", dotacionMinima: "2", nivel: 3 },
      { id: 9004, codigo: "AEM", nombre: "Aeromédico", dotacionMinima: "2", nivel: 4 },
    ]);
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

  it("la migración 00018 conserva las filas históricas", () => {
    // Las migraciones son forward-only: 00058 activa la 11 y 00060 corrige las descripciones de 11 y 16.
    const sql = readFileSync(MIGRACION_BASE, "utf8");
    const catalogos = catalogosBase();
    catalogos.tipoMovil = catalogos.tipoMovil.filter(({ codigo }) => codigo !== "AEM");
    catalogos.claveTraslado = catalogos.claveTraslado.filter((fila) => !CLAVES_PROVISORIAS.includes(fila.id))
      .map((fila) => {
        if (fila.id === 11) {
          return { ...fila, vigente: false, descripcion: "Domicilio a control hospital o procedimiento hospital" };
        }
        if (fila.id === 16) return { ...fila, descripcion: "Traslado suspendido" };
        return fila;
      });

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

  it("la migración 00058 carga las claves provisorias y solo cambia la vigencia de la 11", () => {
    const sql = readFileSync(MIGRACION_DIGITACION, "utf8").replace(/\s+/g, " ");
    const provisorias = catalogosBase().claveTraslado.filter((fila) => CLAVES_PROVISORIAS.includes(fila.id));

    expect(provisorias.map((fila) => fila.id)).toEqual(CLAVES_PROVISORIAS);
    for (const fila of provisorias) expect(sql).toContain(tuplaClave(fila));
    expect(sql).toMatch(/UPDATE public\.clave_traslado SET vigente = true WHERE id = 11\b/i);
  });

  it("la migración 00059 carga el mismo aeromédico que el módulo", () => {
    const fila = catalogosBase().tipoMovil.find(({ codigo }) => codigo === "AEM");
    expect(fila).toBeDefined();
    if (!fila) throw new Error("Falta AEM en el catálogo base.");

    const sql = readFileSync(MIGRACION_AEROMEDICO, "utf8").replace(/\s+/g, " ");
    expect(sql).toContain("INSERT INTO public.tipo_movil (id, codigo, nombre, dotacion_minima, nivel) VALUES");
    const textos = [fila.codigo, fila.nombre, fila.dotacionMinima].map(sqlTexto).join(", ");
    expect(sql).toContain(`(${fila.id}, ${textos}, ${fila.nivel})`);
  });

  it("la migración 00060 solo corrige las descripciones de 11 y 16 con los textos del módulo", () => {
    const sql = readFileSync(MIGRACION_DESCRIPCIONES, "utf8").replace(/^--.*$/gm, "").replace(/\s+/g, " ").trim();
    const correcciones = catalogosBase().claveTraslado.filter(({ id }) => id === 11 || id === 16)
      .map(({ id, descripcion }) => `(${id}, ${comoLiteral(descripcion)})`);

    expect(sql).toBe([
      "BEGIN; UPDATE public.clave_traslado AS clave SET descripcion = correccion.descripcion",
      `FROM (VALUES ${correcciones.join(", ")} ) AS correccion(id, descripcion)`,
      "WHERE clave.id = correccion.id AND clave.descripcion IS DISTINCT FROM correccion.descripcion; COMMIT;",
    ].join(" "));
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
