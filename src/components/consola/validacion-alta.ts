export const CAMPOS_ALTA = [
  { campo: "pacienteCodigo", etiqueta: "Código sintético del paciente" },
  { campo: "edad", etiqueta: "Edad sintética" },
  { campo: "prevision", etiqueta: "Previsión sintética" },
  { campo: "claveId", etiqueta: "Clave de traslado" },
  { campo: "viaIngresoId", etiqueta: "Vía de ingreso" },
  { campo: "servicioOrigenId", etiqueta: "Servicio de origen" },
  { campo: "destinoSolicitadoId", etiqueta: "Recinto de destino" },
  { campo: "tipoMovilReqId", etiqueta: "Tipo de móvil requerido" },
  { campo: "salaCamaOrigen", etiqueta: "Sala o cama de origen" },
  { campo: "solicitanteCargo", etiqueta: "Cargo del solicitante" },
  { campo: "diasEspera", etiqueta: "Días de espera" },
  { campo: "observaciones", etiqueta: "Observaciones" },
] as const;

export type CampoAlta = (typeof CAMPOS_ALTA)[number]["campo"];
export type ErroresAlta = Partial<Record<CampoAlta, string>>;

export type ErrorResumenAlta = {
  campo: CampoAlta;
  etiqueta: string;
  id: string;
  mensaje: string;
};

export function crearResumenErroresAlta(errores: ErroresAlta): ErrorResumenAlta[] {
  return CAMPOS_ALTA.flatMap(({ campo, etiqueta }) => {
    const mensaje = errores[campo];
    return mensaje ? [{ campo, etiqueta, id: `${campo}-error`, mensaje }] : [];
  });
}
