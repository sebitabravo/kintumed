import { createHmac, timingSafeEqual } from "node:crypto";
import { leerClaveServiceRole } from "@/lib/env";

export const COOKIE_RECUPERACION = "kintumed_recuperacion";
export const DURACION_RECUPERACION_MS = 15 * 60_000;

type ContenidoSello = { usuarioId: string; expiraEn: number };

function claveFirma(secreto: string): Buffer {
  return createHmac("sha256", secreto).update("kintumed/password-recovery/v1").digest();
}

export function crearSelloRecuperacion(
  usuarioId: string,
  expiraEn: number,
  secreto = leerClaveServiceRole(),
): string {
  const payload = Buffer.from(JSON.stringify({ usuarioId, expiraEn } satisfies ContenidoSello)).toString("base64url");
  const firma = createHmac("sha256", claveFirma(secreto)).update(payload).digest("base64url");
  return `${payload}.${firma}`;
}

export function validarSelloRecuperacion(
  sello: string | undefined,
  usuarioId: string,
  ahora = Date.now(),
  secreto?: string,
): boolean {
  if (!sello) return false;
  const [payload, firma, extra] = sello.split(".");
  if (!payload || !firma || extra !== undefined) return false;

  try {
    const firmaEsperada = createHmac("sha256", claveFirma(secreto ?? leerClaveServiceRole())).update(payload).digest();
    const firmaRecibida = Buffer.from(firma, "base64url");
    if (firmaEsperada.length !== firmaRecibida.length || !timingSafeEqual(firmaEsperada, firmaRecibida)) return false;

    const contenido = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as Partial<ContenidoSello>;
    return contenido.usuarioId === usuarioId &&
      typeof contenido.expiraEn === "number" &&
      Number.isSafeInteger(contenido.expiraEn) &&
      contenido.expiraEn > ahora &&
      contenido.expiraEn <= ahora + DURACION_RECUPERACION_MS + 30_000;
  } catch {
    return false;
  }
}
