import { revisarPiiIntento, traducirErrorCama, type IntentoCama } from "@/lib/cama/intento";
import { resumirHallazgosPii, type HallazgoPiiPublico } from "@/lib/solicitud/pii";
import type { PuertoRpc } from "./puerto-rpc";

type RegistroIntentoCama = PuertoRpc<"registrar_intento_cama", {
  p_solicitud_id: string;
  p_recinto_id: number;
  p_resultado: IntentoCama["resultado"];
  p_receptor_cargo: string | null;
  p_servicio_sala_cama: string | null;
}>;

type ResultadoRegistrarIntentoCama =
  | { ok: true; intentoId: string; estado: string }
  | { ok: false; estado: number; codigo: string; hallazgos?: HallazgoPiiPublico[] };

export async function registrarIntentoCama(
  datos: IntentoCama,
  registro: RegistroIntentoCama,
): Promise<ResultadoRegistrarIntentoCama> {
  const hallazgos = revisarPiiIntento(datos);
  if (hallazgos.length > 0) {
    return { ok: false, estado: 422, codigo: "posible_pii", hallazgos: resumirHallazgosPii(hallazgos) };
  }

  const { data, error } = await registro.rpc("registrar_intento_cama", {
    p_solicitud_id: datos.solicitudId,
    p_recinto_id: datos.recintoId,
    p_resultado: datos.resultado,
    p_receptor_cargo: datos.receptorCargo ?? null,
    p_servicio_sala_cama: datos.servicioSalaCama ?? null,
  });

  if (error) {
    const traducido = traducirErrorCama(error);
    return { ok: false, estado: traducido.status, codigo: traducido.codigo };
  }

  const fila = Array.isArray(data) ? data[0] : null;
  if (
    !fila ||
    typeof fila !== "object" ||
    typeof fila.intento_id !== "string" ||
    typeof fila.estado !== "string"
  ) {
    return { ok: false, estado: 500, codigo: "error_interno" };
  }

  return { ok: true, intentoId: fila.intento_id, estado: fila.estado };
}
