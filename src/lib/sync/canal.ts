export type MensajeCanalCola =
  | { tipo: "encolado"; id: string }
  | { tipo: "actualizado" };

export interface CanalCola {
  publicar(mensaje: MensajeCanalCola): void;
  suscribirse(oyente: (mensaje: MensajeCanalCola) => void): () => void;
  cerrar(): void;
}

export function crearCanalCola(nombre: string = "kintumed-sync-canal"): CanalCola {
  if (typeof globalThis.BroadcastChannel !== "undefined") {
    const canal = new globalThis.BroadcastChannel(nombre);
    const oyentes = new Set<(mensaje: MensajeCanalCola) => void>();

    canal.onmessage = (evento) => {
      if (evento.data && typeof evento.data === "object") {
        oyentes.forEach((oyente) => oyente(evento.data as MensajeCanalCola));
      }
    };

    return {
      publicar(mensaje) {
        try {
          canal.postMessage(mensaje);
        } catch {
          // Ignorar si el canal falló al publicar
        }
      },
      suscribirse(oyente) {
        oyentes.add(oyente);
        return () => {
          oyentes.delete(oyente);
        };
      },
      cerrar() {
        oyentes.clear();
        canal.close();
      },
    };
  }

  return {
    publicar() {},
    suscribirse() {
      return () => {};
    },
    cerrar() {},
  };
}
