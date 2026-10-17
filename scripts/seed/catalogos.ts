import { MILESTONE_TYPES, MOVIL_STATES, USER_ROLES, VEHICLE_TYPES } from "../../src/db/enums.ts";
import {
  catalogosBase,
  type ClaveTrasladoFila,
  type MotivoFila,
  type RecintoFila,
  type RequerimientoFila,
  type TipoMovilFila,
} from "./catalogos-base.ts";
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

// Los ids de tipo de móvil son los del catálogo base de KIN-008: una sola fuente para los móviles.
export const IDS_TIPO_MOVIL: Record<TipoMovil, number> = Object.fromEntries(
  catalogosBase().tipoMovil.map((tipo) => [tipo.codigo, tipo.id]),
) as Record<TipoMovil, number>;

export const IDS_TIPO_HITO: Record<Hito, number> = Object.fromEntries(
  MILESTONE_TYPES.map((codigo, indice) => [codigo, ID_CATALOGO_BASE + indice]),
) as Record<Hito, number>;

export type CatalogosSeed = {
  roles: { id: number; codigo: string; nombre: string; descripcion: string }[];
  tipoMovil: TipoMovilFila[];
  tipoHito: { id: number; codigo: string; orden: number }[];
  claveTraslado: ClaveTrasladoFila[];
  base: { id: number; codigo: string; nombre: string; vigente: boolean }[];
  recinto: RecintoFila[];
  servicio: { id: number; recintoId: number; nombre: string; anexo: string | null }[];
  viaIngreso: { id: number; nombre: string }[];
  motivoSuspension: MotivoFila[];
  requerimiento: RequerimientoFila[];
  tipoIncidente: { id: number; nombre: string; impideContinuarDef: boolean }[];
  movil: { id: number; numero: string; tipoMovilId: number; baseId: number; estado: EstadoMovil }[];
};

// Catálogos mínimos del dataset de demostración para cumplir FK. Los cinco catálogos base vienen de
// KIN-008, que los carga la migración `00018`: aquí no se inventan filas.
const nombreCatalogo = (sufijo: string): string => `${sufijo} sintético ${MARCA_SINTETICA}`;

export function catalogosSinteticos(): CatalogosSeed {
  return {
    ...catalogosBase(),
    roles: USER_ROLES.map((codigo, indice) => ({
      id: indice + 1,
      codigo,
      nombre: `Rol ${codigo}`,
      descripcion: nombreCatalogo(codigo),
    })),
    tipoHito: MILESTONE_TYPES.map((codigo, indice) => ({
      id: IDS_TIPO_HITO[codigo],
      codigo,
      orden: indice + 1,
    })),
    base: ["3", "9", "13", "15", "18", "20", "ASA"].map((codigo, indice) => ({
      id: ID_CATALOGO_BASE + indice,
      codigo,
      nombre: codigo,
      vigente: false,
    })),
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
    viaIngreso: ["correo", "teléfono", "presencial"].map((nombre, indice) => ({
      id: ID_CATALOGO_BASE + indice,
      nombre,
    })),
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