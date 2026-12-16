import { revisarPiiAlta, resumirHallazgosPii, type AltaSolicitud, type HallazgoPiiPublico } from "@/lib/solicitud/alta";
import type { PuertoRpc } from "./puerto-rpc";

type RegistroSolicitud = PuertoRpc<"registrar_solicitud", {
  p_clave_id: number;
  p_via_ingreso_id: number;
  p_servicio_origen_id: number;
  p_destino_solicitado_id: number;
  p_tipo_movil_req_id: number;
  p_paciente_codigo: string;
  p_sala_cama_origen: string | null;
  p_observaciones: string | null;
  p_requerimientos: number[];
  p_operacion_id: string;
  p_solicitante_cargo?: string | null;
  p_dias_espera?: number | null;
  p_edad?: number | null;
  p_prevision?: string | null;
  p_registro_diferido?: boolean;
}>;

type ResultadoRegistrarSolicitud =
  | { ok: true; id: string; folio: number }
  | {
      ok: false;
      estado: number;
      codigo: "posible_pii" | "rol_no_autorizado" | "dato_invalido" | "operacion_en_conflicto" | "error_interno";
      hallazgos?: HallazgoPiiPublico[];
    };

// P0001 y las violaciones de CHECK/FK son datos inválidos; la RPC vuelve a exigir el rol (D-44).
const ESTADOS_RPC: Record<string, number> = {
  "42501": 403,
  P0001: 422,
  "23503": 422,
  "23514": 422,
};

export async function registrarSolicitud(
  datos: AltaSolicitud,
  registro: RegistroSolicitud,
  operacionId: string,
): Promise<ResultadoRegistrarSolicitud> {
  // Bloqueo estricto (D-42): un texto con apariencia de RUN/RUT o nombre no se guarda jamás.
  const hallazgos = revisarPiiAlta(datos);
  if (hallazgos.length > 0) {
    return { ok: false, estado: 422, codigo: "posible_pii", hallazgos: resumirHallazgosPii(hallazgos) };
  }

  const cargo = datos.solicitanteCargo ?? null;
  const dias = datos.diasEspera ?? null;
  const edad = datos.edad ?? null;
  const prevision = datos.prevision ?? null;
  const incluirDatosSinteticos = edad !== null || prevision !== null;
  const incluirDatosLogisticos = cargo !== null || dias !== null;
  const registroDiferido = datos.registroDiferido;
  const { data, error } = await registro.rpc("registrar_solicitud", {
    p_clave_id: datos.claveId,
    p_via_ingreso_id: datos.viaIngresoId,
    p_servicio_origen_id: datos.servicioOrigenId,
    p_destino_solicitado_id: datos.destinoSolicitadoId,
    p_tipo_movil_req_id: datos.tipoMovilReqId,
    p_paciente_codigo: datos.pacienteCodigo,
    p_sala_cama_origen: datos.salaCamaOrigen ?? null,
    p_observaciones: datos.observaciones ?? null,
    p_requerimientos: datos.requerimientoIds,
    p_operacion_id: operacionId,
    ...(registroDiferido
      ? {
        p_solicitante_cargo: cargo,
        p_dias_espera: dias,
        p_edad: edad,
        p_prevision: prevision,
        p_registro_diferido: true,
      }
      : incluirDatosSinteticos
      ? {
        p_solicitante_cargo: cargo,
        p_dias_espera: dias,
        p_edad: edad,
        p_prevision: prevision,
      }
      : incluirDatosLogisticos ? { p_solicitante_cargo: cargo, p_dias_espera: dias } : {}),
  });

  if (error) {
    if (error.code === "23505" && error.message === "operacion_en_conflicto") {
      return { ok: false, estado: 409, codigo: "operacion_en_conflicto" };
    }
    const estado = ESTADOS_RPC[error.code ?? ""] ?? 500;
    const codigo = estado === 403 ? "rol_no_autorizado" : estado === 422 ? "dato_invalido" : "error_interno";
    return { ok: false, estado, codigo };
  }

  // La función devuelve TABLE (id, folio); PostgREST lo serializa como arreglo de una fila.
  const fila = (Array.isArray(data) ? data[0] : data) as { id?: unknown; folio?: unknown } | null;
  if (!fila || typeof fila.id !== "string" || typeof fila.folio !== "number") {
    return { ok: false, estado: 500, codigo: "error_interno" };
  }

  return { ok: true, id: fila.id, folio: fila.folio };
}
