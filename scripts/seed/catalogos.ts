import { MILESTONE_TYPES, MOVIL_STATES, USER_ROLES, VEHICLE_TYPES } from "../../src/db/enums.ts";
import { ID_CATALOGO_BASE, MARCA_SINTETICA } from "./semilla.ts";

type Rol = (typeof USER_ROLES)[number];
type TipoMovil = (typeof VEHICLE_TYPES)[number];
type Hito = (typeof MILESTONE_TYPES)[number];
type EstadoMovil = (typeof MOVIL_STATES)[number];

// Los ids de rol coinciden con el orden de USER_ROLES, el mismo que usan los fixtures de KIN-004.
export const ID_ROLES: Record<Rol, number> = {
  operadora: 1,
  gestor_cama: 2,
  tripulacion: 3,
  jefatura: 4,
  admin: 5,
  auditor: 6,
};

export const IDS_TIPO_MOVIL: Record<TipoMovil, number> = {
  ATS: ID_CATALOGO_BASE,
  BAS: ID_CATALOGO_BASE + 1,
  AVA: ID_CATALOGO_BASE + 2,
};

export const IDS_TIPO_HITO: Record<Hito, number> = Object.fromEntries(
  MILESTONE_TYPES.map((codigo, indice) => [codigo, ID_CATALOGO_BASE + indice]),
) as Record<Hito, number>;

export type CatalogosSeed = {
  roles: { id: number; codigo: string; nombre: string; descripcion: string }[];
  tipoMovil: { id: number; codigo: string; nombre: string; dotacionMinima: string }[];
  tipoHito: { id: number; codigo: string; orden: number }[];
  claveTraslado: {
    id: number;
    descripcion: string;
    tipo: "destino" | "resultado";
    requiereCama: boolean;
    vigente: boolean;
  }[];
  base: { id: number; codigo: string; nombre: string }[];
  recinto: { id: number; codigo: string; nombre: string; tipo: string; comuna: string | null }[];
  servicio: { id: number; recintoId: number; nombre: string; anexo: string | null }[];
  viaIngreso: { id: number; nombre: string }[];
  motivoSuspension: { id: number; nombre: string }[];
  requerimiento: { id: number; codigo: string; nombre: string; categoria: string }[];
  tipoIncidente: { id: number; nombre: string; impideContinuarDef: boolean }[];
  movil: { id: number; numero: string; tipoMovilId: number; baseId: number; estado: EstadoMovil }[];
};

// Catálogos mínimos para cumplir FK. Los de la unidad son de KIN-008: aquí no se copian.
const nombreCatalogo = (sufijo: string): string => `${sufijo} sintético ${MARCA_SINTETICA}`;

export function catalogosSinteticos(): CatalogosSeed {
  return {
    roles: USER_ROLES.map((codigo, indice) => ({
      id: indice + 1,
      codigo,
      nombre: `Rol ${codigo}`,
      descripcion: nombreCatalogo(codigo),
    })),
    tipoMovil: VEHICLE_TYPES.map((codigo) => ({
      id: IDS_TIPO_MOVIL[codigo],
      codigo,
      nombre: `Móvil ${codigo}`,
      dotacionMinima: "2",
    })),
    tipoHito: MILESTONE_TYPES.map((codigo, indice) => ({
      id: IDS_TIPO_HITO[codigo],
      codigo,
      orden: indice + 1,
    })),
    claveTraslado: [0, 1, 2, 3].map((indice) => ({
      id: ID_CATALOGO_BASE + indice,
      descripcion: nombreCatalogo(`Clave ${indice + 1}`),
      tipo: indice % 2 === 0 ? ("destino" as const) : ("resultado" as const),
      requiereCama: indice % 2 === 0,
      vigente: true,
    })),
    base: [{ id: ID_CATALOGO_BASE, codigo: "B-KIN006", nombre: nombreCatalogo("Base") }],
    recinto: [
      {
        id: ID_CATALOGO_BASE,
        codigo: "REC-KIN006-A",
        nombre: nombreCatalogo("Recinto A"),
        tipo: "hospital",
        comuna: null,
      },
      {
        id: ID_CATALOGO_BASE + 1,
        codigo: "REC-KIN006-B",
        nombre: nombreCatalogo("Recinto B"),
        tipo: "hospital",
        comuna: null,
      },
    ],
    servicio: [
      { id: ID_CATALOGO_BASE, recintoId: ID_CATALOGO_BASE, nombre: nombreCatalogo("Servicio A"), anexo: null },
      { id: ID_CATALOGO_BASE + 1, recintoId: ID_CATALOGO_BASE, nombre: nombreCatalogo("Servicio B"), anexo: null },
      {
        id: ID_CATALOGO_BASE + 2,
        recintoId: ID_CATALOGO_BASE + 1,
        nombre: nombreCatalogo("Servicio C"),
        anexo: null,
      },
    ],
    viaIngreso: [
      { id: ID_CATALOGO_BASE, nombre: nombreCatalogo("Vía A") },
      { id: ID_CATALOGO_BASE + 1, nombre: nombreCatalogo("Vía B") },
    ],
    motivoSuspension: [
      { id: ID_CATALOGO_BASE, nombre: nombreCatalogo("Motivo A") },
      { id: ID_CATALOGO_BASE + 1, nombre: nombreCatalogo("Motivo B") },
    ],
    requerimiento: [
      { id: ID_CATALOGO_BASE, codigo: "KIN006-A", nombre: nombreCatalogo("Requerimiento A"), categoria: "sintetica" },
      {
        id: ID_CATALOGO_BASE + 1,
        codigo: "KIN006-B",
        nombre: nombreCatalogo("Requerimiento B"),
        categoria: "sintetica",
      },
      {
        id: ID_CATALOGO_BASE + 2,
        codigo: "KIN006-C",
        nombre: nombreCatalogo("Requerimiento C"),
        categoria: "sintetica",
      },
    ],
    tipoIncidente: [
      { id: ID_CATALOGO_BASE, nombre: nombreCatalogo("Incidente A"), impideContinuarDef: false },
      { id: ID_CATALOGO_BASE + 1, nombre: nombreCatalogo("Incidente B"), impideContinuarDef: true },
    ],
    movil: [0, 1, 2, 3, 4, 5].map((indice) => ({
      id: ID_CATALOGO_BASE + indice,
      numero: `KIN006-${String(indice + 1).padStart(2, "0")}`,
      tipoMovilId: IDS_TIPO_MOVIL[VEHICLE_TYPES[indice % VEHICLE_TYPES.length]!],
      baseId: ID_CATALOGO_BASE,
      estado: (["despachado", "en_ruta", "disponible", "disponible", "fuera_servicio", "disponible"] as const)[
        indice
      ],
    })),
  };
}
