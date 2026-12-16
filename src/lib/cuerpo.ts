// Lectura acotada del cuerpo de una petición. request.json() y request.formData() parsean el cuerpo
// completo antes de que corra cualquier validación: sin tope, un POST de varios MB llega al parser.

export const MAXIMO_CUERPO_DEFECTO = 64 * 1024;

export type RechazoCuerpo =
  | { ok: false; codigo: "cuerpo_demasiado_grande" }
  | { ok: false; codigo: "datos_invalidos"; causa: string };

export type ResultadoJson = { ok: true; entrada: unknown } | RechazoCuerpo;
export type ResultadoFormulario = { ok: true; formulario: FormData } | RechazoCuerpo;

export interface OpcionesCuerpo {
  maximoBytes?: number;
}

export const ESTADO_RECHAZO_CUERPO = {
  cuerpo_demasiado_grande: 413,
  datos_invalidos: 400,
} as const;

// Respuesta común de los endpoints JSON ante un cuerpo rechazado. Registra solo la causa, nunca el cuerpo.
export function respuestaRechazoCuerpo(rechazo: RechazoCuerpo): Response {
  if (rechazo.codigo === "datos_invalidos") console.error("cuerpo_json_ilegible", { causa: rechazo.causa });
  return new Response(JSON.stringify({ error: rechazo.codigo }), {
    status: ESTADO_RECHAZO_CUERPO[rechazo.codigo],
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

type LecturaBytes = { ok: true; bytes: Uint8Array<ArrayBuffer> } | RechazoCuerpo;

function causaDe(error: unknown): string {
  // Sin mensaje crudo: un SyntaxError puede citar fragmentos del cuerpo (PII potencial).
  if (error instanceof SyntaxError) return "sintaxis_json";
  return error instanceof Error ? error.name : "desconocida";
}

async function leerBytes(request: Request, maximoBytes: number): Promise<LecturaBytes> {
  const lector = request.body?.getReader();
  if (!lector) return { ok: true, bytes: new Uint8Array() };

  try {
    const largoDeclarado = request.headers.get("content-length");
    if (largoDeclarado && /^\d+$/.test(largoDeclarado) && Number(largoDeclarado) > maximoBytes) {
      await lector.cancel().catch(() => {});
      return { ok: false, codigo: "cuerpo_demasiado_grande" };
    }

    const partes: Uint8Array[] = [];
    let bytes = 0;
    for (;;) {
      const parte = await lector.read();
      if (parte.done) break;
      bytes += parte.value.byteLength;
      if (bytes > maximoBytes) {
        await lector.cancel().catch(() => {});
        return { ok: false, codigo: "cuerpo_demasiado_grande" };
      }
      partes.push(parte.value);
    }

    const cuerpo = new Uint8Array(bytes);
    let desplazamiento = 0;
    for (const parte of partes) {
      cuerpo.set(parte, desplazamiento);
      desplazamiento += parte.byteLength;
    }
    return { ok: true, bytes: cuerpo };
  } catch (error) {
    return { ok: false, codigo: "datos_invalidos", causa: causaDe(error) };
  } finally {
    lector.releaseLock();
  }
}

// Conserva content-type (boundary de multipart incluido) y descarta el largo original, que ya no
// describe los bytes leídos.
function respuestaSobre(request: Request, bytes: Uint8Array<ArrayBuffer>): Response {
  const cabeceras = new Headers(request.headers);
  cabeceras.delete("content-length");
  return new Response(bytes, { headers: cabeceras });
}

export async function leerJsonAcotado(request: Request, opciones: OpcionesCuerpo = {}): Promise<ResultadoJson> {
  const lectura = await leerBytes(request, opciones.maximoBytes ?? MAXIMO_CUERPO_DEFECTO);
  if (!lectura.ok) return lectura;
  try {
    return { ok: true, entrada: await respuestaSobre(request, lectura.bytes).json() };
  } catch (error) {
    return { ok: false, codigo: "datos_invalidos", causa: causaDe(error) };
  }
}

export async function leerFormularioAcotado(
  request: Request,
  opciones: OpcionesCuerpo = {},
): Promise<ResultadoFormulario> {
  const lectura = await leerBytes(request, opciones.maximoBytes ?? MAXIMO_CUERPO_DEFECTO);
  if (!lectura.ok) return lectura;
  try {
    return { ok: true, formulario: await respuestaSobre(request, lectura.bytes).formData() };
  } catch (error) {
    return { ok: false, codigo: "datos_invalidos", causa: causaDe(error) };
  }
}
