// Catálogos que el administrador puede agregar o desactivar (KIN-028, CU-14; Informe 2, CU-14).
// Columnas y largos según el Informe 2 (Tablas 63–71) y el esquema (src/db/schema.ts).
import { z } from "zod";
import { CLAVE_TYPES, MOVIL_STATES } from "@/db/enums";

export const CATALOGOS_ADMINISTRABLES = ["clave_traslado", "base", "recinto", "movil", "requerimiento"] as const;
export type CatalogoAdministrable = (typeof CATALOGOS_ADMINISTRABLES)[number];

// Informe 2, Tabla 64: hospital_red, clinica, dialisis, domicilio u otro.
export const TIPOS_RECINTO = ["hospital_red", "clinica", "dialisis", "domicilio", "otro"] as const;

export interface CampoCatalogo {
  nombre: string;
  etiqueta: string;
  tipo: "texto" | "entero" | "booleano" | "lista" | "referencia";
  opciones?: readonly string[];
  referencia?: "tipo_movil" | "base";
  opcional?: boolean;
}

export interface DefinicionCatalogo {
  etiqueta: string;
  columnas: readonly string[];
  campos: readonly CampoCatalogo[];
  esquema: z.ZodType<Record<string, string | number | boolean | undefined>>;
}

const texto = (maximo: number) => z.string().trim().min(1).max(maximo);
const entero = z.number().int().min(1).max(32767);

const DEFINICIONES = {
  clave_traslado: {
    etiqueta: "Claves de traslado",
    columnas: ["id", "descripcion", "tipo", "requiere_cama", "vigente"],
    campos: [
      { nombre: "id", etiqueta: "Número de clave asignado por la unidad", tipo: "entero" },
      { nombre: "descripcion", etiqueta: "Descripción", tipo: "texto" },
      { nombre: "tipo", etiqueta: "Tipo", tipo: "lista", opciones: CLAVE_TYPES },
      { nombre: "requiere_cama", etiqueta: "Requiere gestión de cama", tipo: "booleano" },
    ],
    esquema: z
      .object({
        id: entero,
        descripcion: texto(80),
        tipo: z.enum(CLAVE_TYPES),
        requiere_cama: z.boolean(),
      })
      .strict(),
  },
  base: {
    etiqueta: "Bases",
    columnas: ["id", "codigo", "nombre", "vigente"],
    campos: [
      { nombre: "codigo", etiqueta: "Código", tipo: "texto" },
      { nombre: "nombre", etiqueta: "Nombre", tipo: "texto" },
    ],
    esquema: z.object({ codigo: texto(10), nombre: texto(60) }).strict(),
  },
  recinto: {
    etiqueta: "Recintos",
    columnas: ["id", "codigo", "nombre", "tipo", "comuna", "vigente"],
    campos: [
      { nombre: "codigo", etiqueta: "Sigla", tipo: "texto" },
      { nombre: "nombre", etiqueta: "Nombre", tipo: "texto" },
      { nombre: "tipo", etiqueta: "Tipo", tipo: "lista", opciones: TIPOS_RECINTO },
      { nombre: "comuna", etiqueta: "Comuna", tipo: "texto", opcional: true },
    ],
    esquema: z
      .object({
        codigo: texto(12),
        nombre: texto(120),
        tipo: z.enum(TIPOS_RECINTO),
        comuna: z.string().trim().max(60).optional(),
      })
      .strict(),
  },
  movil: {
    etiqueta: "Móviles",
    columnas: ["id", "numero", "tipo_movil_id", "base_id", "estado", "vigente"],
    campos: [
      { nombre: "numero", etiqueta: "Número del móvil", tipo: "texto" },
      { nombre: "tipo_movil_id", etiqueta: "Tipo de móvil", tipo: "referencia", referencia: "tipo_movil" },
      { nombre: "base_id", etiqueta: "Base asignada", tipo: "referencia", referencia: "base" },
      { nombre: "estado", etiqueta: "Estado inicial", tipo: "lista", opciones: MOVIL_STATES },
    ],
    esquema: z
      .object({
        numero: texto(10),
        tipo_movil_id: entero,
        base_id: entero,
        estado: z.enum(MOVIL_STATES),
      })
      .strict(),
  },
  requerimiento: {
    etiqueta: "Requerimientos",
    columnas: ["id", "codigo", "nombre", "categoria", "vigente"],
    campos: [
      { nombre: "codigo", etiqueta: "Código", tipo: "texto" },
      { nombre: "nombre", etiqueta: "Nombre", tipo: "texto" },
      { nombre: "categoria", etiqueta: "Categoría", tipo: "texto" },
    ],
    esquema: z
      .object({ codigo: texto(10), nombre: texto(60), categoria: texto(15) })
      .strict(),
  },
} satisfies Record<CatalogoAdministrable, DefinicionCatalogo>;

export function definicionCatalogo(catalogo: CatalogoAdministrable): DefinicionCatalogo {
  return DEFINICIONES[catalogo];
}

export function esCatalogoAdministrable(valor: string): valor is CatalogoAdministrable {
  return (CATALOGOS_ADMINISTRABLES as readonly string[]).includes(valor);
}

// Los formularios envían texto: esta función convierte cada campo según su tipo antes de validar.
export function convertirCampos(
  catalogo: CatalogoAdministrable,
  crudo: Record<string, string>,
): Record<string, string | number | boolean | undefined> {
  const resultado: Record<string, string | number | boolean | undefined> = {};
  const campos: readonly CampoCatalogo[] = DEFINICIONES[catalogo].campos;
  for (const campo of campos) {
    const valor = crudo[campo.nombre];
    if (valor === undefined || (valor === "" && campo.opcional)) continue;
    if (campo.tipo === "entero" || campo.tipo === "referencia") {
      resultado[campo.nombre] = Number(valor);
    } else if (campo.tipo === "booleano") {
      resultado[campo.nombre] = valor === "true";
    } else {
      resultado[campo.nombre] = valor;
    }
  }
  return resultado;
}
