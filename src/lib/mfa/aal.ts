import type { UserRole } from "@/db/enums";

export type NivelAal = "aal1" | "aal2";

export interface EstadoMfaSesion {
  aal: NivelAal | null;
  factorVerificado: boolean;
}

export const SIN_MFA: Readonly<EstadoMfaSesion> = Object.freeze({ aal: null, factorVerificado: false });

const NIVELES: readonly NivelAal[] = ["aal1", "aal2"];

// Con factor verificado y sesión aal1, solo estas rutas siguen abiertas: la pantalla del código, su
// verificación y el cierre de sesión. El resto exige el segundo factor antes de cualquier otra cosa.
export const RUTAS_SEGUNDO_FACTOR: ReadonlySet<string> = new Set([
  "/login/mfa",
  "/api/auth/mfa/verificar",
  "/logout",
  "/api/auth/logout",
]);

const RUTA_ADMINISTRACION = /^\/(?:api\/)?admin(?:\/|$)/;

// El claim aal lo firma Auth; leerlo sin verificar la firma es válido solo tras getUser() del mismo token.
export function leerNivelAal(accessToken: string | null | undefined): NivelAal | null {
  if (!accessToken) return null;
  const partes = accessToken.split(".");
  if (partes.length !== 3) return null;
  try {
    const payload = JSON.parse(Buffer.from(partes[1], "base64url").toString("utf8")) as { aal?: unknown };
    return NIVELES.find((nivel) => nivel === payload.aal) ?? null;
  } catch {
    return null;
  }
}

export function tieneFactorVerificado(factores: readonly { status?: string }[] | null | undefined): boolean {
  return Boolean(factores?.some((factor) => factor.status === "verified"));
}

// Falla cerrado: sin nivel leído, un usuario con factor se trata como aal1.
export function segundoFactorPendiente(estado: EstadoMfaSesion): boolean {
  return estado.factorVerificado && estado.aal !== "aal2";
}

export function requiereVerificacionSegundoFactor(entrada: EstadoMfaSesion & { ruta: string }): boolean {
  return segundoFactorPendiente(entrada) && !RUTAS_SEGUNDO_FACTOR.has(entrada.ruta);
}

// Quitar el único factor verificado dejaría al administrador sin segundo paso: la recuperación queda en el servicio.
export function esUltimoFactorAdmin(rol: UserRole, verificados: number): boolean {
  return rol === "admin" && verificados <= 1;
}

export function requiereEnrolamientoAdmin(entrada: EstadoMfaSesion & { rol: UserRole; ruta: string }): boolean {
  return (
    entrada.rol === "admin" &&
    !entrada.factorVerificado &&
    entrada.aal !== "aal2" &&
    RUTA_ADMINISTRACION.test(entrada.ruta)
  );
}
