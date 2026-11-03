import { z } from "zod";
import type { EventoCola } from "../cola";
import { MAX_LOTE_SYNC, TIEMPO_MAXIMO_SYNC_MS } from "../constantes";
import {
  SesionVencidaError,
  ServidorError,
  SinRedError,
  type TransporteSync,
} from "../transporte";

export interface OpcionesTransporteHttp {
  solicitar?: typeof fetch;
  timeoutMs?: number;
  programar?: (fn: () => void, ms: number) => number;
  cancelar?: (id: number) => void;
}

function esAborto(error: unknown): boolean {
  if (error instanceof Error) {
    return error.name === "AbortError" || error.name === "TimeoutError";
  }
  return false;
}

const esquemaRespuesta = z
  .object({
    resultados: z
      .array(
        z
          .object({
            id: z.uuid(),
            estado: z.enum(["aceptado", "duplicado", "en_revision"]),
          })
          .strict(),
      )
      .max(MAX_LOTE_SYNC),
  })
  .strict();

const cuerpoEvento = (evento: EventoCola) => ({
  id: evento.id,
  agregado: evento.agregado,
  agregadoId: evento.agregadoId,
  tipo: evento.tipo,
  ocurridoEn: evento.ocurridoEn,
  datos: evento.datos,
});

// El servidor de /api/sync llega en KIN-018; aquí se fija solo el contrato que el cliente ya usa.
export function crearTransporteHttp(
  opcionesOsolicitar?: typeof fetch | OpcionesTransporteHttp,
): TransporteSync {
  const opciones =
    typeof opcionesOsolicitar === "function"
      ? { solicitar: opcionesOsolicitar }
      : (opcionesOsolicitar ?? {});

  const solicitar = opciones.solicitar ?? globalThis.fetch;
  const timeoutMs = opciones.timeoutMs ?? TIEMPO_MAXIMO_SYNC_MS;
  const programar =
    opciones.programar ??
    ((fn: () => void, ms: number) => globalThis.setTimeout(fn, ms) as unknown as number);
  const cancelar =
    opciones.cancelar ??
    ((id: number) => globalThis.clearTimeout(id as unknown as ReturnType<typeof globalThis.setTimeout>));

  return {
    async enviar(eventos) {
      const control = new AbortController();
      const temporizador = programar(() => control.abort(), timeoutMs);

      try {
        let respuesta: Response;
        try {
          respuesta = await solicitar("/api/sync", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ eventos: eventos.map(cuerpoEvento) }),
            signal: control.signal,
          });
        } catch (error) {
          if (control.signal.aborted || esAborto(error)) {
            throw new SinRedError(error);
          }
          throw new SinRedError(error);
        }

        if (respuesta.status === 401) throw new SesionVencidaError();
        if (!respuesta.ok) throw new ServidorError("error_servidor", respuesta.status);

        let cuerpo: unknown;
        try {
          const promesaAborto = new Promise<never>((_, reject) => {
            if (control.signal.aborted) {
              const err = new Error("The operation was aborted.");
              err.name = "AbortError";
              reject(err);
              return;
            }
            control.signal.addEventListener(
              "abort",
              () => {
                const err = new Error("The operation was aborted.");
                err.name = "AbortError";
                reject(err);
              },
              { once: true },
            );
          });
          cuerpo = await Promise.race([respuesta.json(), promesaAborto]);
        } catch (error) {
          if (control.signal.aborted || esAborto(error)) {
            throw new SinRedError(error);
          }
          throw new ServidorError("respuesta_invalida", respuesta.status);
        }

        const validado = esquemaRespuesta.safeParse(cuerpo);
        if (!validado.success) throw new ServidorError("respuesta_invalida", respuesta.status);
        return validado.data.resultados;
      } finally {
        cancelar(temporizador);
      }
    },
  };
}
