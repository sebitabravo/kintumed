// Identificador corto por petición. Va en X-Request-Id y, en los 5xx JSON, en el cuerpo, para que soporte
// pueda cruzar un reporte con el registro del servidor. No identifica a la persona ni a la sesión.

const BYTES_ID_PETICION = 6;
const CABECERA_ID_PETICION = "X-Request-Id";

export type FuenteAleatoria = (bytes: Uint8Array<ArrayBuffer>) => Uint8Array<ArrayBuffer>;

export function generarIdPeticion(fuente: FuenteAleatoria = (bytes) => crypto.getRandomValues(bytes)): string {
  const bytes = fuente(new Uint8Array(BYTES_ID_PETICION));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function objetoJsonONulo(texto: string): Record<string, unknown> | null {
  try {
    const valor: unknown = JSON.parse(texto);
    return typeof valor === "object" && valor !== null && !Array.isArray(valor)
      ? (valor as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

// Los 4xx no cambian: el cliente ya depende de su contrato de error. Los 5xx que no son JSON (por ejemplo, la
// página de error de Astro) solo reciben la cabecera, sin leer el cuerpo.
export async function adjuntarIdPeticion(respuesta: Response, idPeticion: string): Promise<Response> {
  const cabeceras = new Headers(respuesta.headers);
  cabeceras.set(CABECERA_ID_PETICION, idPeticion);
  const { status, statusText } = respuesta;

  if (status < 500 || !cabeceras.get("Content-Type")?.includes("application/json")) {
    return new Response(respuesta.body, { status, statusText, headers: cabeceras });
  }

  const texto = await respuesta.text();
  const cuerpo = objetoJsonONulo(texto);
  if (!cuerpo) return new Response(texto, { status, statusText, headers: cabeceras });

  // El largo original ya no describe el cuerpo reescrito.
  cabeceras.delete("Content-Length");
  return new Response(JSON.stringify({ ...cuerpo, idPeticion }), { status, statusText, headers: cabeceras });
}
