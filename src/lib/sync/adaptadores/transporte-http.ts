import { z } from "zod";
import type { EventoCola } from "../cola";
import { MAX_LOTE_SYNC } from "../constantes";
import {
  SesionVencidaError,
  ServidorError,
  SinRedError,
  type TransporteSync,
} from "../transporte";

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
export function crearTransporteHttp(solicitar: typeof fetch = fetch): TransporteSync {
  return {
    async enviar(eventos) {
      let respuesta: Response;
      try {
        respuesta = await solicitar("/api/sync", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ eventos: eventos.map(cuerpoEvento) }),
        });
      } catch (error) {
        throw new SinRedError(error);
      }

      if (respuesta.status === 401) throw new SesionVencidaError();
      if (!respuesta.ok) throw new ServidorError("error_servidor", respuesta.status);

      let cuerpo: unknown;
      try {
        cuerpo = await respuesta.json();
      } catch {
        throw new ServidorError("respuesta_invalida", respuesta.status);
      }

      const validado = esquemaRespuesta.safeParse(cuerpo);
      if (!validado.success) throw new ServidorError("respuesta_invalida", respuesta.status);
      return validado.data.resultados;
    },
  };
}
