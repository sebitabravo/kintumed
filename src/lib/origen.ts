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
