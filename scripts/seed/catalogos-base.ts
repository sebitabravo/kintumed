// Catálogos base de KIN-008. Son datos: la app los lee de la base y no los lleva en código.
//
// Contenido según D-31 (`docs/decisiones.md`) y el criterio de aceptación de KIN-008:
// - Claves 4, 6, 15 y 16 vigentes; la 11 («Domicilio a control hospital o procedimiento hospital») se carga
//   inactiva por decisión del dueño registrada en D-31 (17-oct-2026), hasta que el owner la active. No se
//   cargan 3, 5, 7/1 ni 8 hasta KIN-042; `7/1` no se mapea a 7 porque la Tabla 63 define `id` como smallint.
// - Móviles ATS (Transporte simple), BAS (Básico) y AVA (Avanzado). AEROMÉDICO (`AEM`) sigue propuesto y
//   sin confirmar: no se carga.
// - Recintos de D-31, con `comuna` nula. El recinto CAT conserva la sigla del Informe 2 sin nombre expandido.
// - Bases del Excel 3, 9, 13, 15, 18, 20 y ASA, las siete inactivas: el Informe no define sus nombres, así
//   que el nombre técnico es el código.
// - Vías de ingreso del Informe 2 (RF-02): correo, teléfono y presencial. KIN-008 las difirió; KIN-007 las
//   canoniza porque el alta las necesita en un entorno sin semilla.
//
// El `id` de `clave_traslado` es el número de clave que usa la unidad: por eso van 4, 6, 11, 15 y 16.
// La migración `00018` carga las seis tablas de KIN-008 y la `00020` la vía de ingreso; el test
// `scripts/seed/catalogos-base.test.ts` falla si se desvían del módulo, y `tests/integration/catalogos-base.test.ts`
// repite la comparación contra la base real.
import { CLAVE_TYPES, VEHICLE_TYPES } from "../../src/db/enums.ts";
import { ID_CATALOGO_BASE } from "./semilla.ts";

type ClaveType = (typeof CLAVE_TYPES)[number];

export type ClaveTrasladoFila = {
  id: number;
  descripcion: string;
  tipo: ClaveType;
  requiereCama: boolean;
  vigente: boolean;
};
export type BaseFila = { id: number; codigo: string; nombre: string; vigente: boolean };
export type RecintoFila = { id: number; codigo: string; nombre: string; tipo: string; comuna: string | null };
export type TipoMovilFila = {
  id: number;
  codigo: string;
  nombre: string;
  dotacionMinima: string | null;
  nivel: number | null;
};
export type MotivoFila = { id: number; nombre: string };
export type RequerimientoFila = { id: number; codigo: string; nombre: string; categoria: string };
export type ViaIngresoFila = { id: number; nombre: string };

export type CatalogosBase = {
  claveTraslado: ClaveTrasladoFila[];
  base: BaseFila[];
  recinto: RecintoFila[];
  tipoMovil: TipoMovilFila[];
  motivoSuspension: MotivoFila[];
  requerimiento: RequerimientoFila[];
  viaIngreso: ViaIngresoFila[];
};

export const CLAVES_TRASLADO_BASE = [4, 6, 11, 15, 16] as const;

// Ids en el rango 9001+ que reservan `semilla.ts`, y no en el de los fixtures de integración (30001+), para
// que los catálogos del dataset de demostración sigan apuntando a filas existentes.
const id = (indice: number): number => ID_CATALOGO_BASE + indice;

const CLAVE_TRASLADO: readonly ClaveTrasladoFila[] = [
  { id: 4, descripcion: "Traslado a otro centro hospitalario", tipo: "destino", requiereCama: true, vigente: true },
  { id: 6, descripcion: "Traslado a domicilio", tipo: "destino", requiereCama: false, vigente: true },
  {
    id: 11,
    descripcion: "Domicilio a control hospital o procedimiento hospital",
    tipo: "destino",
    requiereCama: false,
    vigente: false,
  },
  { id: 15, descripcion: "Otros trámites", tipo: "destino", requiereCama: false, vigente: true },
  { id: 16, descripcion: "Traslado suspendido", tipo: "resultado", requiereCama: false, vigente: true },
];

// Las siete bases del Excel que D-31 deja inactivas; sin nombre oficial, el nombre técnico es el código.
const BASE: readonly BaseFila[] = ["3", "9", "13", "15", "18", "20", "ASA"].map((codigo, indice) => ({
  id: id(indice),
  codigo,
  nombre: codigo,
  vigente: false,
}));

// D-69: orden de capacidad del catálogo. Lo lee `nivel_tipo_movil` (00037), no un CASE en SQL.
const NIVEL_TIPO_MOVIL: Record<(typeof VEHICLE_TYPES)[number], number> = { ATS: 1, BAS: 2, AVA: 3 };

const TIPO_MOVIL: readonly TipoMovilFila[] = VEHICLE_TYPES.map((codigo, indice) => ({
  id: id(indice),
  codigo,
  nombre: ({ ATS: "Transporte simple", BAS: "Básico", AVA: "Avanzado" })[codigo],
  dotacionMinima: "2",
  nivel: NIVEL_TIPO_MOVIL[codigo],
}));

const RECINTO: readonly RecintoFila[] = [
  { id: id(0), codigo: "HHHA", nombre: "Hospital Dr. Hernán Henríquez Aravena", tipo: "hospital_red", comuna: null },
  { id: id(1), codigo: "HCUM", nombre: "Hospital Clínico Universidad Mayor", tipo: "clinica", comuna: null },
  {
    id: id(2),
    codigo: "CAT",
    nombre: "Sin nombre en Informe 2 (sigla CAT)",
    tipo: "otro",
    comuna: null,
  },
  { id: id(3), codigo: "CONAC", nombre: "Corporación Nacional del Cáncer", tipo: "otro", comuna: null },
  { id: id(4), codigo: "DIALISIS", nombre: "Centros de diálisis", tipo: "dialisis", comuna: null },
  { id: id(5), codigo: "DOMICILIO", nombre: "Domicilio", tipo: "domicilio", comuna: null },
];

const MOTIVO_SUSPENSION: readonly MotivoFila[] =
  ["cupo", "clínico", "administrativo", "paciente", "móvil"].map((nombre, indice) => ({ id: id(indice), nombre }));

// Canales del Informe 2 (RF-02); los ids 9001–9003 son los que ya usaba la semilla de demostración.
const VIA_INGRESO: readonly ViaIngresoFila[] = ["correo", "teléfono", "presencial"].map((nombre, indice) => ({
  id: id(indice),
  nombre,
}));

// Se carga solo el checklist operativo; categorías siguen el dominio de Tabla 71 y códigos caben en el CHECK D-17.
const REQUERIMIENTO: readonly RequerimientoFila[] = [
  { id: id(0), codigo: "CAMILLA", nombre: "Camilla", categoria: "posicion" },
  { id: id(1), codigo: "SENTADO", nombre: "Sentado", categoria: "posicion" },
  { id: id(2), codigo: "INMOVILIZA", nombre: "Inmovilización", categoria: "dispositivo" },
  { id: id(3), codigo: "BIC", nombre: "BIC", categoria: "dispositivo" },
  { id: id(4), codigo: "INCUBADORA", nombre: "Incubadora", categoria: "dispositivo" },
  { id: id(5), codigo: "OXIGENO", nombre: "Oxígeno", categoria: "dispositivo" },
  { id: id(6), codigo: "CVC", nombre: "CVC", categoria: "dispositivo" },
  { id: id(7), codigo: "TET", nombre: "TET", categoria: "dispositivo" },
  { id: id(8), codigo: "VVP", nombre: "Vía venosa", categoria: "dispositivo" },
  { id: id(9), codigo: "SNY", nombre: "SNY", categoria: "dispositivo" },
  { id: id(10), codigo: "SNG", nombre: "SNG", categoria: "dispositivo" },
  { id: id(11), codigo: "SFOLEY", nombre: "Sonda Foley", categoria: "dispositivo" },
  { id: id(12), codigo: "CONTENCION", nombre: "Contención", categoria: "dispositivo" },
  { id: id(13), codigo: "AISLAMIENT", nombre: "Aislamiento", categoria: "condicion" },
  { id: id(14), codigo: "NOVIDENTE", nombre: "No vidente", categoria: "condicion" },
  { id: id(15), codigo: "HIPOACUSIC", nombre: "Hipoacúsico", categoria: "condicion" },
  { id: id(16), codigo: "OBESO", nombre: "Obeso", categoria: "condicion" },
  { id: id(17), codigo: "POSTRADO", nombre: "Postrado", categoria: "condicion" },
];

export function catalogosBase(): CatalogosBase {
  return {
    claveTraslado: [...CLAVE_TRASLADO],
    base: [...BASE],
    recinto: [...RECINTO],
    tipoMovil: [...TIPO_MOVIL],
    motivoSuspension: [...MOTIVO_SUSPENSION],
    requerimiento: [...REQUERIMIENTO],
    viaIngreso: [...VIA_INGRESO],
  };
}
