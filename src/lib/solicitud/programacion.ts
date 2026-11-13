// Fecha de programación de una solicitud programada sin fecha (RF-25, CU-06): dominio puro. La RPC
// `fijar_programacion` (00051) decide el rol y el estado; aquí viven el contrato de entrada y los mensajes.
import { z } from "zod";

export const esquemaProgramacion = z
  .object({
    solicitudId: z.uuid(),
    programadaPara: z
      .string()
      .trim()
      .min(1, "programada_para_requerido")
      .pipe(z.iso.datetime({ offset: true, message: "programada_para_invalida" })),
  })
  .strict();

export type EntradaProgramacion = z.infer<typeof esquemaProgramacion>;

const ERRORES_DATO = new Set(["programada_para_requerido", "programada_para_invalida"]);

export function traducirErrorProgramacion(error: { code?: string; message?: string }): {
  status: number;
  codigo: string;
} {
  const mensaje = error.message ?? "";
  if (error.code === "42501") return { status: 403, codigo: "rol_no_autorizado" };
  if (error.code === "22007" || error.code === "22008") return { status: 422, codigo: "programada_para_invalida" };
  if (error.code === "P0002") return { status: 404, codigo: "solicitud_no_encontrada" };
  if (error.code === "P0001") {
    if (mensaje === "estado_invalido") return { status: 409, codigo: "estado_invalido" };
    if (ERRORES_DATO.has(mensaje)) return { status: 422, codigo: mensaje };
  }
  return { status: 500, codigo: "error_interno" };
}

const MENSAJES: Record<string, string> = {
  programada_para_requerido: "Indique la fecha y hora de la programación.",
  programada_para_invalida: "La fecha y hora de la programación no es válida. Revísela e intente nuevamente.",
  estado_invalido: "La solicitud ya tiene fecha o no está programada. Recargue la página para ver su estado.",
  solicitud_no_encontrada: "No se encontró la solicitud. Vuelva a la bandeja.",
  rol_no_autorizado: "Su cuenta no puede programar traslados.",
  sesion_requerida: "Su sesión venció. Vuelva a iniciar sesión.",
  error_interno: "No se pudo guardar la fecha. Intente nuevamente.",
};

export function mensajeErrorProgramacion(codigo: string): string {
  return MENSAJES[codigo] ?? MENSAJES.error_interno;
}

// El campo `datetime-local` no trae zona: se interpreta en la del navegador y viaja con desfase explícito.
export function aIsoConDesfase(valorLocal: string): string | null {
  if (valorLocal.trim() === "") return null;
  const fecha = new Date(valorLocal);
  return Number.isNaN(fecha.getTime()) ? null : fecha.toISOString();
}
