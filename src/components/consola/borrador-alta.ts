import { z } from "zod";
import { esquemaAltaSolicitud, revisarPiiAlta } from "@/lib/solicitud/alta";

const FORMULARIO_VACIO = {
  pacienteCodigo: "",
  edad: "",
  prevision: "",
  claveId: "",
  viaIngresoId: "",
  servicioOrigenId: "",
  destinoSolicitadoId: "",
  tipoMovilReqId: "",
  salaCamaOrigen: "",
  solicitanteCargo: "",
  diasEspera: "",
  observaciones: "",
};

const opcion = z.string().regex(/^\d{0,5}$/);
const codigoParcial = z.string().regex(/^(?:P|PA|PAC|PAC-\d{0,8})?$/);
const esquemaBorrador = z.object({
  valores: z.object({
    pacienteCodigo: codigoParcial,
    edad: z.string().max(16).default(""),
    prevision: z.string().max(20).default(""),
    claveId: opcion,
    viaIngresoId: opcion,
    servicioOrigenId: opcion,
    destinoSolicitadoId: opcion,
    tipoMovilReqId: opcion,
    salaCamaOrigen: z.string().max(20),
    solicitanteCargo: z.string().max(60).default(""),
    diasEspera: z.string().max(16).default(""),
    observaciones: z.string().max(2000),
  }),
  registroDiferido: z.boolean().default(false),
  seleccion: esquemaAltaSolicitud.shape.requerimientoIds,
  operacion: z.uuidv4().nullable(),
});

export type BorradorAlta = z.infer<typeof esquemaBorrador>;
export const BORRADOR_VACIO: BorradorAlta = {
  valores: FORMULARIO_VACIO,
  registroDiferido: false,
  seleccion: [],
  operacion: null,
};

function depurarBorrador(borrador: BorradorAlta): BorradorAlta {
  const valores = { ...borrador.valores, pacienteCodigo: borrador.valores.pacienteCodigo.trim() };
  if (!codigoParcial.safeParse(valores.pacienteCodigo).success) valores.pacienteCodigo = "";
  for (const { campo } of revisarPiiAlta(valores)) {
    if (
      campo === "salaCamaOrigen" || campo === "observaciones" || campo === "solicitanteCargo" || campo === "prevision"
    ) {
      valores[campo] = "";
    }
  }
  return { ...borrador, valores };
}

export function leerBorrador(clave: string): BorradorAlta | null {
  try {
    const raw = sessionStorage.getItem(clave);
    if (!raw) return null;
    const borrador = esquemaBorrador.safeParse(JSON.parse(raw));
    return borrador.success ? depurarBorrador(borrador.data) : null;
  } catch {
    return null;
  }
}

export function guardarBorrador(clave: string, borrador: BorradorAlta | null): void {
  try {
    if (borrador) sessionStorage.setItem(clave, JSON.stringify(depurarBorrador(borrador)));
    else sessionStorage.removeItem(clave);
  } catch {
    // El navegador puede bloquear el almacenamiento. El alta sigue disponible con el estado en memoria.
  }
}
