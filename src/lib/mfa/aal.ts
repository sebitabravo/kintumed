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

// Una sesión iniciada mediante enlace de recuperación solo puede cambiar la contraseña o cerrarse.
export const RUTAS_RECUPERACION_CONFINADA: ReadonlySet<string> = new Set([
  "/cuenta/clave",
  "/api/cuenta/recuperacion",
  "/logout",
  "/api/auth/logout",
]);

// Un administrador sin factor verificado solo puede enrolar MFA, cambiar su clave o cerrar sesión.
const RUTAS_EXENTAS_ENROLAMIENTO_ADMIN: ReadonlySet<string> = new Set([
  "/cuenta/mfa",
  "/api/auth/mfa/alta",
  "/api/auth/mfa/confirmar-alta",
  "/cuenta/clave",
  "/api/cuenta/clave",
  "/api/cuenta/recuperacion",
  "/logout",
  "/api/auth/logout",
]);

function leerPayloadJwt(accessToken: string | null | undefined): Record<string, unknown> | null {
  if (!accessToken) return null;
  const partes = accessToken.split(".");
  if (partes.length !== 3) return null;
  try {
    const payload: unknown = JSON.parse(Buffer.from(partes[1], "base64url").toString("utf8"));
    return payload && typeof payload === "object" ? (payload as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

// El claim aal lo firma Auth; leerlo sin verificar la firma es válido solo tras getUser() del mismo token.
export function leerNivelAal(accessToken: string | null | undefined): NivelAal | null {
  const payload = leerPayloadJwt(accessToken);
  if (!payload) return null;
  return NIVELES.find((nivel) => nivel === payload.aal) ?? null;
}

// GoTrue marca las sesiones nacidas de verifyOtp(type="recovery") en amr con { method: "recovery" } sin "password".
export function esSesionRecuperacion(accessToken: string | null | undefined): boolean {
  const payload = leerPayloadJwt(accessToken);
  if (!payload || !Array.isArray(payload.amr)) return false;
  let tieneRecovery = false;
  let tienePassword = false;
  for (const entrada of payload.amr) {
    if (!entrada || typeof entrada !== "object") continue;
    const metodo = (entrada as { method?: unknown }).method;
    if (metodo === "recovery") tieneRecovery = true;
    if (metodo === "password") tienePassword = true;
  }
  return tieneRecovery && !tienePassword;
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

export function requiereConfinamientoRecuperacion(
  entrada: EstadoMfaSesion & { recuperacionActiva: boolean; ruta: string },
): boolean {
  return (
    entrada.recuperacionActiva &&
    !segundoFactorPendiente(entrada) &&
    !RUTAS_RECUPERACION_CONFINADA.has(entrada.ruta)
  );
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
    !RUTAS_EXENTAS_ENROLAMIENTO_ADMIN.has(entrada.ruta)
  );
}
