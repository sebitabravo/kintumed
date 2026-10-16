// Catálogos base de KIN-008. Son datos: la app los lee de la base y no los lleva en código.
//
// El Excel de la unidad no está en el repo y D-11 prohíbe versionar sus filas, así que este catálogo es
// sintético y se reemplaza cuando llegue la especificación de la unidad. Lo único que no es sintético son
// los números de clave, que son los que usa la unidad: el `id` de `clave_traslado` es el número de clave.
//
// Procedencia de cada clave, toda ya documentada en el repo:
// - 4: `CLAVE_EVALUACION_CAMA` (Informe 2, fig. 17) y CU-05. La única que abre la gestión de cama.
// - 6: CP-01, «Registrar solicitud clave 6».
// - 15: sin significado documentado. Se carga no vigente para que la app no ofrezca una clave sin definir.
// - 16: CU-09, «Suspender traslado (clave 16)», y RF-42, la única clave con catálogo de motivo.
// Las claves 8 y 11 no se inventan: dependen de KIN-042.
import { CLAVE_TYPES, VEHICLE_TYPES } from "../../src/db/enums.ts";
import { ID_CATALOGO_BASE } from "./semilla.ts";

const MARCA_CATALOGO = "KIN-008";

type ClaveType = (typeof CLAVE_TYPES)[number];

export type ClaveTrasladoFila = {
  id: number;
  descripcion: string;
  tipo: ClaveType;
  requiereCama: boolean;
  vigente: boolean;
};
export type RecintoFila = { id: number; codigo: string; nombre: string; tipo: string; comuna: string | null };
export type TipoMovilFila = { id: number; codigo: string; nombre: string; dotacionMinima: string | null };
export type MotivoFila = { id: number; nombre: string };
export type RequerimientoFila = { id: number; codigo: string; nombre: string; categoria: string };

export type CatalogosBase = {
  claveTraslado: ClaveTrasladoFila[];
  recinto: RecintoFila[];
  tipoMovil: TipoMovilFila[];
  motivoSuspension: MotivoFila[];
  requerimiento: RequerimientoFila[];
};

export const CLAVES_TRASLADO_BASE = [4, 6, 15, 16] as const;

const nombre = (sufijo: string): string => `${sufijo} sintético ${MARCA_CATALOGO}`;

const CLAVE_TRASLADO: readonly ClaveTrasladoFila[] = [
  {
    id: 4,
    descripcion: "Evaluación de cama (Informe 2, fig. 17)",
    tipo: "destino",
    requiereCama: true,
    vigente: true,
  },
  { id: 6, descripcion: "Registro de solicitud de traslado", tipo: "destino", requiereCama: false, vigente: true },
  {
    id: 15,
    descripcion: "Clave 15: significado pendiente de la unidad",
    tipo: "destino",
    requiereCama: false,
    vigente: false,
  },
  { id: 16, descripcion: "Suspensión de traslado", tipo: "resultado", requiereCama: false, vigente: true },
];

// Ids en el rango 9001+ que reservan `semilla.ts`, y no en el de los fixtures de integración (30001+), para
// que los catálogos del dataset de demostración sigan apuntando a filas existentes.
const RECINTO: readonly RecintoFila[] = [
  {
    id: ID_CATALOGO_BASE,
    codigo: "REC-KIN008-A",
    nombre: nombre("Recinto A"),
    tipo: "hospital",
    comuna: null,
  },
  {
    id: ID_CATALOGO_BASE + 1,
    codigo: "REC-KIN008-B",
    nombre: nombre("Recinto B"),
    tipo: "hospital",
    comuna: null,
  },
];

// Códigos del Informe 2 (RF-30, fig. 21). El Excel los llama BÁSICO, AVANZADO y AVIÓN y el mapeo es un
// pendiente humano (`docs/TODO-de-la-IA.md`), así que la dotación sigue siendo sintética.
const TIPO_MOVIL: readonly TipoMovilFila[] = VEHICLE_TYPES.map((codigo, indice) => ({
  id: ID_CATALOGO_BASE + indice,
  codigo,
  nombre: `Móvil ${codigo}`,
  dotacionMinima: "2",
}));

// Ningún motivo está documentado como catálogo. CP-10 menciona «móvil» como motivo de suspensión, pero es
// un caso de prueba de KIN-021 y no el catálogo completo: queda anotado como pista para la especificación.
const MOTIVO_SUSPENSION: readonly MotivoFila[] = [
  { id: ID_CATALOGO_BASE, nombre: nombre("Motivo A") },
  { id: ID_CATALOGO_BASE + 1, nombre: nombre("Motivo B") },
];

const REQUERIMIENTO: readonly RequerimientoFila[] = ["A", "B", "C"].map((letra, indice) => ({
  id: ID_CATALOGO_BASE + indice,
  codigo: `KIN008-${letra}`,
  nombre: nombre(`Requerimiento ${letra}`),
  categoria: "sintetica",
}));

export function catalogosBase(): CatalogosBase {
  return {
    claveTraslado: [...CLAVE_TRASLADO],
    recinto: [...RECINTO],
    tipoMovil: [...TIPO_MOVIL],
    motivoSuspension: [...MOTIVO_SUSPENSION],
    requerimiento: [...REQUERIMIENTO],
  };
}