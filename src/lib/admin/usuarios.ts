// Reglas de entrada para administrar cuentas (KIN-028, CU-13). La protección del último admin vive en la BD
// (migración 00031), dentro de la misma transacción que el cambio y su auditoría. La clave inicial la genera el
// servidor (src/lib/clave/temporal.ts): el formulario no la envía y el esquema estricto la rechaza.
import { z } from "zod";
import { USER_ROLES } from "@/db/enums";

export const esquemaCrearCuenta = z
  .object({
    correo: z.email(),
    rol: z.enum(USER_ROLES),
    nombreVisible: z.string().trim().min(1).max(80),
  })
  .strict();

export const esquemaCambioCuenta = z
  .object({
    rol: z.enum(USER_ROLES).optional(),
    activo: z.boolean().optional(),
  })
  .strict()
  .refine((cambio) => cambio.rol !== undefined || cambio.activo !== undefined, {
    message: "sin_cambios",
  });

export interface CambioCuenta {
  rol?: (typeof USER_ROLES)[number];
  activo?: boolean;
}
