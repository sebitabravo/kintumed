import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { USER_ROLES } from "@/db/enums";
import {
  CONVENCIONES_MANUAL,
  GLOSARIO_MANUAL,
  GRUPOS_INDICE,
  ID_GLOSARIO_MANUAL,
  PROPOSITO_MANUAL,
  SECCIONES_MANUAL,
  type SeccionManual,
  seccionesParaRol,
} from "./contenido";

describe("contenido del manual", () => {
  it("usa identificadores únicos con formato de ancla", () => {
    const ids = SECCIONES_MANUAL.map((seccion) => seccion.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) {
      expect(id).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
    }
  });

  it("toda sección trae título, párrafo, pasos y errores", () => {
    expect(SECCIONES_MANUAL.length).toBeGreaterThan(0);
    for (const seccion of SECCIONES_MANUAL) {
      expect(seccion.titulo.trim(), seccion.id).not.toBe("");
      expect(seccion.parrafo.trim(), seccion.id).not.toBe("");
      expect(seccion.pasos.length, seccion.id).toBeGreaterThan(0);
      for (const paso of seccion.pasos) {
        expect(paso.trim(), seccion.id).not.toBe("");
      }
      expect(seccion.errores.length, seccion.id).toBeGreaterThan(0);
      for (const error of seccion.errores) {
        expect(error.situacion.trim(), seccion.id).not.toBe("");
        expect(error.salida.trim(), seccion.id).not.toBe("");
      }
    }
  });

  it("los roles de cada sección son códigos válidos y no vacíos", () => {
    for (const seccion of SECCIONES_MANUAL) {
      expect(seccion.roles.length, seccion.id).toBeGreaterThan(0);
      for (const rol of seccion.roles) {
        expect(USER_ROLES as readonly string[], seccion.id).toContain(rol);
      }
    }
  });

  it("la sección de conexión cita los textos reales de la cola", () => {
    const conexion = SECCIONES_MANUAL.find((seccion) => seccion.id === "conexion-sin-internet");
    expect(conexion).toBeDefined();
    const texto = [
      conexion!.parrafo,
      ...conexion!.pasos,
      conexion!.offline ?? "",
      ...conexion!.errores.flatMap((error) => [error.situacion, error.salida]),
    ].join("\n");
    expect(texto).toContain("eventos pendientes de sincronizar");
    expect(texto).toContain("Sin conexión: se reintentará al recuperar la red.");
    expect(texto).toContain("Reintentar ahora");
    expect(texto).toContain("Sin conexión");
    expect(texto).toContain("cerrar sesión puede impedir enviarlos");
    expect(texto).toContain("Si no puede acceder, contacte al administrador");
  });

  it("la sección de hitos explica qué hacer si se marca mal la llegada", () => {
    const hitos = SECCIONES_MANUAL.find((seccion) => seccion.id === "pwa-hitos");
    expect(hitos).toBeDefined();
    const texto = hitos!.errores.map((error) => `${error.situacion} ${error.salida}`).join("\n");
    expect(texto).toMatch(/llegada/i);
  });

  it("filtra secciones por rol sin mezclar otros roles", () => {
    const operadora = seccionesParaRol("operadora");
    expect(operadora.length).toBeGreaterThan(0);
    for (const seccion of operadora) {
      expect(seccion.roles).toContain("operadora");
    }
    const tripulacion = seccionesParaRol("tripulacion");
    expect(tripulacion.length).toBeGreaterThan(0);
    for (const seccion of tripulacion) {
      expect(seccion.roles).toContain("tripulacion");
    }
    expect(operadora.map((seccion) => seccion.id)).not.toContain("pwa-hitos");
  });
});

const RAIZ_SRC = fileURLToPath(new URL("..", import.meta.url));
const RAIZ_PAGES = join(RAIZ_SRC, "pages");

const normalizar = (texto: string): string => texto.replace(/[«»"'`+\\]/g, "").replace(/\s+/g, " ").trim();
const escapar = (texto: string): string => texto.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const sinComentarios = (texto: string): string =>
  texto
    .split("\n")
    .filter((linea) => !/^\s*(\/\/|\/\*|\*|<!--)/.test(linea))
    .join("\n")
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, " ");

// Corpus: solo código de la aplicación. Se excluyen tests y el propio contenido del manual,
// porque si no cada cita se verificaría contra sí misma.
const CORPUS_APP = readdirSync(RAIZ_SRC, { recursive: true, encoding: "utf8" })
  .map((relativa) => join(RAIZ_SRC, relativa))
  .filter((ruta) => /\.(ts|tsx|astro)$/.test(ruta) && !/\.test\.[a-z]+$/.test(ruta))
  .filter((ruta) => !ruta.startsWith(join(RAIZ_SRC, "manual") + sep))
  .map((ruta) => normalizar(sinComentarios(readFileSync(ruta, "utf8"))))
  .join(" | ");

const textosDeSeccion = (seccion: SeccionManual): string[] => [
  seccion.titulo,
  seccion.parrafo,
  ...seccion.pasos,
  seccion.resultado,
  seccion.offline ?? "",
  ...seccion.errores.flatMap((error) => [error.situacion, error.salida]),
];

const TEXTOS_MANUAL: string[] = [
  PROPOSITO_MANUAL,
  CONVENCIONES_MANUAL,
  ...SECCIONES_MANUAL.flatMap(textosDeSeccion),
  ...GLOSARIO_MANUAL.flatMap((entrada) => [entrada.termino, entrada.definicion]),
];

// Un marcador {algo} de la cita (dato variable) equivale a cualquier texto en el código.
function aparecEnCodigo(cita: string): boolean {
  const partes = normalizar(cita).split(/\{[^}]*\}/).map(escapar);
  return new RegExp(partes.join(".+?")).test(CORPUS_APP);
}

function rutasDePaginas(): string[] {
  return readdirSync(RAIZ_PAGES, { recursive: true, encoding: "utf8" })
    .filter((relativa) => statSync(join(RAIZ_PAGES, relativa)).isFile())
    .map((ruta) => ruta.split(sep))
    .filter((partes) => !partes.some((parte) => parte.startsWith("_")) && !/\.test\./.test(partes.at(-1) ?? ""))
    .map((partes) => {
      const ultima = (partes.at(-1) ?? "").replace(/\.(astro|ts)$/, "");
      const segmentos = ultima === "index" ? partes.slice(0, -1) : [...partes.slice(0, -1), ultima];
      return `/${segmentos.join("/")}`;
    });
}

const coincideRuta = (ruta: string, patron: string): boolean => {
  const a = ruta.split("/");
  const b = patron.split("/");
  return a.length === b.length && b.every((segmento, i) => segmento === a[i] || /^\[.+\]$/.test(segmento));
};

describe("contenido del manual: citas, rutas y registro", () => {
  it("cada cita entre «» aparece en el código de la aplicación", () => {
    const citas = TEXTOS_MANUAL.flatMap((texto) => [...texto.matchAll(/«([^»]+)»/g)].map((m) => m[1] ?? ""));
    expect(citas.length).toBeGreaterThan(0);
    expect(citas.filter((cita) => !aparecEnCodigo(cita))).toEqual([]);
  });

  it("toda ruta citada en el manual existe como página o endpoint", () => {
    const rutas = TEXTOS_MANUAL.join(" ").match(/(?<![\w/.])\/[a-z][\w-]*(?:\/[\w-]+)*/g) ?? [];
    const paginas = rutasDePaginas();
    expect(rutas).toContain("/manual");
    expect(rutas.filter((ruta) => !paginas.some((patron) => coincideRuta(ruta, patron)))).toEqual([]);
  });

  it("las instrucciones empiezan con imperativo de usted, fuera de las citas de pantalla", () => {
    const imperativosDeTu = new Set([
      "presiona", "escribe", "selecciona", "revisa", "abre", "elige", "cambia", "ingresa", "marca",
      "completa", "lee", "espera", "verifica", "avisa", "recarga", "usa", "haz", "pon",
    ]);
    const oraciones = SECCIONES_MANUAL.flatMap((seccion) => [...seccion.pasos, ...seccion.errores.map((e) => e.salida)])
      .flatMap((texto) => texto.replace(/«[^»]*»/g, " ").split(/(?<=[.!?])\s+/));
    const primeras = oraciones.map((oracion) => oracion.trim().split(/\s+/)[0]?.toLowerCase() ?? "");
    expect(primeras.filter((palabra) => imperativosDeTu.has(palabra))).toEqual([]);
  });

  it("mantiene cada paso breve, de hasta 40 palabras", () => {
    const largos = SECCIONES_MANUAL.flatMap((seccion) => seccion.pasos).filter((paso) => paso.split(/\s+/).length > 40);
    expect(largos).toEqual([]);
  });

  it("cada sección declara su resultado esperado", () => {
    for (const seccion of SECCIONES_MANUAL) {
      expect(seccion.resultado.trim(), seccion.id).not.toBe("");
    }
  });

  it("cada sección y el glosario aparecen en exactamente un grupo del índice", () => {
    const enGrupos = GRUPOS_INDICE.flatMap((grupo) => grupo.ids);
    const esperados = [...SECCIONES_MANUAL.map((seccion) => seccion.id), ID_GLOSARIO_MANUAL];
    expect(new Set(enGrupos).size).toBe(enGrupos.length);
    expect([...enGrupos].sort()).toEqual([...esperados].sort());
  });

  it("el glosario tiene términos únicos y definiciones no vacías", () => {
    const terminos = GLOSARIO_MANUAL.map((entrada) => entrada.termino);
    expect(new Set(terminos).size).toBe(terminos.length);
    for (const entrada of GLOSARIO_MANUAL) {
      expect(entrada.definicion.trim(), entrada.termino).not.toBe("");
    }
  });

  it("la sección de límites declara datos sintéticos y que no reemplaza los sistemas del hospital", () => {
    const limites = SECCIONES_MANUAL.find((seccion) => seccion.id === "limites-piloto");
    const pasos = limites?.pasos.join(" ") ?? "";
    expect(pasos).toContain("Use solo códigos sintéticos para el paciente");
    expect(pasos).toContain("no reemplaza los sistemas del hospital");
    expect(limites?.parrafo).not.toContain("Piloto académico");
  });

  it("documenta el rol de cada pantalla con los roles reales del sistema", () => {
    for (const seccion of SECCIONES_MANUAL) {
      for (const rol of seccion.roles) {
        expect(USER_ROLES as readonly string[], seccion.id).toContain(rol);
      }
    }
    expect(seccionesParaRol("tripulacion").map((seccion) => seccion.id)).toContain("pwa-hitos");
  });
});
