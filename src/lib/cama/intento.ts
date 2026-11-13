import { z } from "zod";
import { ATTEMPT_RESULTS, type UserRole } from "../../db/enums.ts";
import { idCatalogo } from "../solicitud/alta.ts";
import { detectarPii, type HallazgoPii } from "../solicitud/pii.ts";

const textoOpcional = (max: number) =>
  z.string().trim().max(max).nullish().transform((valor) => valor || null);

export const esquemaIntentoCama = z
  .object({
    solicitudId: z.uuid(),
    recintoId: idCatalogo,
    resultado: z.enum(ATTEMPT_RESULTS),
    receptorCargo: textoOpcional(60),
    servicioSalaCama: textoOpcional(80),
  })
  .strict()
  .superRefine((datos, contexto) => {
    if (datos.resultado !== "sin_respuesta" && !datos.receptorCargo) {
      contexto.addIssue({ code: "custom", path: ["receptorCargo"], message: "receptor_requerido" });
    }
    if (datos.resultado === "sin_respuesta" && datos.receptorCargo) {
      contexto.addIssue({ code: "custom", path: ["receptorCargo"], message: "receptor_no_aplica" });
    }
    if (datos.resultado === "aceptada" && !datos.servicioSalaCama) {
      contexto.addIssue({ code: "custom", path: ["servicioSalaCama"], message: "servicio_requerido" });
    }
    if (datos.resultado !== "aceptada" && datos.servicioSalaCama) {
      contexto.addIssue({ code: "custom", path: ["servicioSalaCama"], message: "servicio_no_aplica" });
    }
  });

export type IntentoCama = z.infer<typeof esquemaIntentoCama>;

export function revisarPiiIntento(
  datos: Partial<Pick<IntentoCama, "receptorCargo" | "servicioSalaCama">>,
): HallazgoPii[] {
  return detectarPii(
    { receptorCargo: datos.receptorCargo, servicioSalaCama: datos.servicioSalaCama },
    { nombresSinMarcadorEn: ["receptorCargo"] },
  );
}

// Suspender por cupo es tarea del gestor (SP 1.3, D-48), igual que registrar intentos.
export function puedeGestionarCama(rol: UserRole): boolean {
  return rol === "gestor_cama";
}

export const esquemaSuspensionCupo = z.object({ solicitudId: z.uuid() }).strict();

const CODIGOS_P0001 = new Set([
  "clave_no_requiere_cama",
  "resultado_invalido",
  "receptor_requerido",
  "receptor_no_aplica",
  "servicio_requerido",
  "servicio_no_aplica",
  "sin_intentos",
  "posible_pii",
]);

export function traducirErrorCama(error: {
  code?: string;
  message?: string;
}): { status: number; codigo: string } {
  if (error.code === "42501") return { status: 403, codigo: "rol_no_autorizado" };
  // Sin motivo «cupo» en el catálogo es un fallo de configuración, no un error de la solicitud.
  if (error.code === "P0002" && error.message === "motivo_cupo_no_existe") {
    return { status: 500, codigo: "error_interno" };
  }
  if (error.code === "P0002") return { status: 404, codigo: "solicitud_no_encontrada" };
  if (error.code === "P0001") {
    if (error.message === "estado_invalido") return { status: 409, codigo: "estado_invalido" };
    return {
      status: 422,
      codigo: error.message && CODIGOS_P0001.has(error.message) ? error.message : "dato_invalido",
    };
  }
  if (error.code === "23503" || error.code === "23514") return { status: 422, codigo: "dato_invalido" };
  if (error.code === "23505") return { status: 409, codigo: "conflicto" };
  return { status: 500, codigo: "error_interno" };
}
