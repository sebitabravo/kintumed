interface OpcionesColaMarcas {
  enviar: (clave: string, marcado: boolean) => Promise<void>;
  alFallar: (clave: string, confirmado: boolean) => void;
}

interface EnvioMarca {
  deseado: boolean;
  fin: Promise<void>;
}

// Cada marca es un evento de auditoría propio (RF-10, RF-32), así que se envía una por una y no como lote.
// Ítems distintos viajan en paralelo; sobre el mismo ítem hay un envío a la vez, para que el orden no se invierta.
export function crearColaMarcas({ enviar, alFallar }: OpcionesColaMarcas) {
  const envios = new Map<string, EnvioMarca>();

  const procesar = async (clave: string, envio: EnvioMarca): Promise<void> => {
    let confirmado = !envio.deseado;
    try {
      while (confirmado !== envio.deseado) {
        const objetivo = envio.deseado;
        await enviar(clave, objetivo);
        confirmado = objetivo;
      }
    } catch {
      alFallar(clave, confirmado);
    } finally {
      envios.delete(clave);
    }
  };

  return {
    solicitar(clave: string, marcado: boolean): Promise<void> {
      const enCurso = envios.get(clave);
      if (enCurso) {
        enCurso.deseado = marcado;
        return enCurso.fin;
      }
      const envio: EnvioMarca = { deseado: marcado, fin: Promise.resolve() };
      envios.set(clave, envio);
      envio.fin = procesar(clave, envio);
      return envio.fin;
    },
    get pendientes(): number {
      return envios.size;
    },
  };
}
