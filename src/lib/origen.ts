/**
 * Valida que el origen de la petición (Origin o Referer) coincida con el host del servidor.
 * Protege contra ataques de Login CSRF inducidos por formularios en sitios externos.
 */
export function validarOrigenPeticion(request: Request, url: URL): boolean {
  const origin = request.headers.get("origin");
  if (origin) {
    try {
      const originUrl = new URL(origin);
      if (originUrl.origin !== url.origin) {
        return false;
      }
    } catch {
      return false;
    }
  }

  const referer = request.headers.get("referer");
  if (referer) {
    try {
      const refererUrl = new URL(referer);
      if (refererUrl.origin !== url.origin) {
        return false;
      }
    } catch {
      return false;
    }
  }

  return true;
}

/**
 * Convierte URLSearchParams en mapa plano y rechaza parámetros repetidos (HTTP Parameter Pollution).
 */
export function leerParametrosUnicos(
  searchParams: URLSearchParams,
  opciones: { omitir?: readonly string[] } = {},
): Record<string, string> | null {
  const omitidos = new Set(opciones.omitir ?? []);
  const vistos = new Set<string>();
  const resultado: Record<string, string> = {};

  for (const [clave, valor] of searchParams) {
    if (vistos.has(clave)) return null;
    vistos.add(clave);
    if (omitidos.has(clave)) continue;
    if (valor.trim() !== "") resultado[clave] = valor;
  }

  return resultado;
}
