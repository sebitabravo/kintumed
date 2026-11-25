// Catálogos base de KIN-008. Son datos: la app los lee de la base y no los lleva en código.
//
// Contenido según D-31, D-120 (`docs/decisiones.md`) y el criterio de aceptación de KIN-008:
// - Claves 4, 6, 11, 15 y 16 vigentes. El nombre de la 11 sigue pendiente de KIN-042. Las claves 3, 5 y 8
//   se cargan inactivas hasta confirmación. `7/1` no cabe en el id smallint y no se convierte en 7.
// - Móviles ATS, BAS y AVA según el Informe 2; AEM según la digitación y las fuentes citadas abajo.
// - Recintos de D-31, con `comuna` nula. El recinto CAT conserva la sigla del Informe 2 sin nombre expandido.
// - Bases del Excel 3, 9, 13, 15, 18, 20 y ASA, las siete inactivas: el Informe no define sus nombres, así
//   que el nombre técnico es el código.
// - Vías de ingreso del Informe 2 (RF-02): correo, teléfono y presencial. KIN-008 las difirió; KIN-007 las
//   canoniza porque el alta las necesita en un entorno sin semilla.
//
// El `id` de `clave_traslado` es el número de clave que usa la unidad.
// Las migraciones `00018` y `00020` cargan las filas iniciales; `00058` aplica D-120 y `00059` incorpora AEM.
// Las pruebas contrastan el módulo con el SQL y con la base real.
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

// Ids en el rango 9001+ que reservan `semilla.ts`, y no en el de los fixtures de integración (30001+), para
// que los catálogos del dataset de demostración sigan apuntando a filas existentes.
const id = (indice: number): number => ID_CATALOGO_BASE + indice;

// `tipo` y `requiereCama` son obligatorios en el esquema: estos valores no definen un flujo para claves inactivas.
const claveProvisoria = (id: number): ClaveTrasladoFila => ({
  id,
  descripcion: "Clave observada en la digitación de la unidad; significado pendiente (KIN-042)",
  tipo: "destino",
  requiereCama: false,
  vigente: false,
});

const CLAVE_TRASLADO: readonly ClaveTrasladoFila[] = [
  claveProvisoria(3),
  { id: 4, descripcion: "Traslado a otro centro hospitalario", tipo: "destino", requiereCama: true, vigente: true },
  claveProvisoria(5),
  { id: 6, descripcion: "Traslado a domicilio", tipo: "destino", requiereCama: false, vigente: true },
  claveProvisoria(8),
  {
    id: 11,
    descripcion: "Domicilio a control hospital o procedimiento hospital",
    tipo: "destino",
    requiereCama: false,
    vigente: true,
  },
  { id: 15, descripcion: "Otros trámites", tipo: "destino", requiereCama: false, vigente: true },
  { id: 16, descripcion: "Traslado suspendido", tipo: "resultado", requiereCama: false, vigente: true },
];

export const CLAVES_TRASLADO_BASE: readonly number[] = CLAVE_TRASLADO.map(({ id }) => id);

// Las siete bases del Excel que D-31 deja inactivas; sin nombre oficial, el nombre técnico es el código.
const BASE: readonly BaseFila[] = ["3", "9", "13", "15", "18", "20", "ASA"].map((codigo, indice) => ({
  id: id(indice),
  codigo,
  nombre: codigo,
  vigente: false,
}));

// D-69: `nivel_tipo_movil` (00037) lee el orden de capacidad del catálogo.
// BAS y AVA siguen la clasificación del RIS SAMU 2026 y la Norma General Técnica N° 17 del MINSAL.
// AEM se respalda en la licitación de avión ambulancia del HHHA (1380-216-LR26) y el Decreto 83 del MINSAL.
// La dotación mínima de 2 es un valor del producto, no una exigencia legal.
const NIVEL_TIPO_MOVIL: Record<(typeof VEHICLE_TYPES)[number], number> = { ATS: 1, BAS: 2, AVA: 3, AEM: 4 };

const TIPO_MOVIL: readonly TipoMovilFila[] = VEHICLE_TYPES.map((codigo, indice) => ({
  id: id(indice),
  codigo,
  nombre: ({ ATS: "Transporte simple", BAS: "Básico", AVA: "Avanzado", AEM: "Aeromédico" })[codigo],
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
