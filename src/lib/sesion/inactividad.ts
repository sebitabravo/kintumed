// Reloj de inactividad de la consola. La consola corre en estaciones compartidas del hospital, así que una sesión
// abierta sin uso se cierra. Las funciones puras reciben el tiempo como número para probarlas sin reloj real;
// crearTemporizadorInactividad solo agenda y delega cada decisión en ellas.

export const ESPERA_INACTIVIDAD_MS = 30 * 60_000;
export const ESPERA_AVISO_MS = 60_000;
const INTERVALO_CUENTA_MS = 1_000;

export type EstadoInactividad =
  | { fase: "activa"; ultimaActividadMs: number }
  | { fase: "aviso"; avisoDesdeMs: number }
  | { fase: "vencida" };

export function iniciarInactividad(ahoraMs: number): EstadoInactividad {
  return { fase: "activa", ultimaActividadMs: ahoraMs };
}

// Con el aviso abierto el movimiento del mouse no cuenta: si lo cerrara en silencio, nadie lo confirmaría.
export function registrarActividadLocal(estado: EstadoInactividad, ahoraMs: number): EstadoInactividad {
  if (estado.fase !== "activa") return estado;
  return { fase: "activa", ultimaActividadMs: Math.max(estado.ultimaActividadMs, ahoraMs) };
}

// La cookie de sesión es compartida entre pestañas: si otra pestaña tuvo actividad después de empezar el aviso,
// el usuario sigue trabajando y el aviso se cancela.
export function registrarActividadExterna(estado: EstadoInactividad, marcaMs: number): EstadoInactividad {
  if (estado.fase === "vencida") return estado;
  if (estado.fase === "aviso") return marcaMs > estado.avisoDesdeMs ? iniciarInactividad(marcaMs) : estado;
  return { fase: "activa", ultimaActividadMs: Math.max(estado.ultimaActividadMs, marcaMs) };
}

export function seguirConectado(estado: EstadoInactividad, ahoraMs: number): EstadoInactividad {
  return estado.fase === "vencida" ? estado : iniciarInactividad(ahoraMs);
}

// Si la pestaña estuvo dormida o en segundo plano, el aviso empieza al volver: el usuario ve los 60 s completos.
export function avanzarInactividad(estado: EstadoInactividad, ahoraMs: number): EstadoInactividad {
  if (estado.fase === "activa") {
    const vencimientoMs = estado.ultimaActividadMs + ESPERA_INACTIVIDAD_MS;
    if (ahoraMs < vencimientoMs) return estado;
    return { fase: "aviso", avisoDesdeMs: Math.max(vencimientoMs, ahoraMs) };
  }
  if (estado.fase === "aviso" && ahoraMs >= estado.avisoDesdeMs + ESPERA_AVISO_MS) return { fase: "vencida" };
  return estado;
}

export function proximaEvaluacionMs(estado: EstadoInactividad, ahoraMs: number): number | null {
  if (estado.fase === "vencida") return null;
  const limiteMs = estado.fase === "activa"
    ? estado.ultimaActividadMs + ESPERA_INACTIVIDAD_MS
    : estado.avisoDesdeMs + ESPERA_AVISO_MS;
  return Math.max(0, limiteMs - ahoraMs);
}

export function segundosRestantesAviso(estado: EstadoInactividad, ahoraMs: number): number {
  if (estado.fase !== "aviso") return 0;
  return Math.max(0, Math.ceil((estado.avisoDesdeMs + ESPERA_AVISO_MS - ahoraMs) / 1000));
}

export interface OpcionesTemporizadorInactividad {
  alCambiar: (estado: EstadoInactividad) => void;
  alVencer: () => void;
}

export interface TemporizadorInactividad {
  actividadLocal(): void;
  actividadExterna(marcaMs: number): void;
  seguir(): void;
  reevaluar(): void;
  detener(): void;
}

export function crearTemporizadorInactividad(opciones: OpcionesTemporizadorInactividad): TemporizadorInactividad {
  let estado = iniciarInactividad(Date.now());
  let temporizador: ReturnType<typeof setTimeout> | undefined;
  let activo = true;

  function cancelarTemporizador(): void {
    clearTimeout(temporizador);
    temporizador = undefined;
  }

  function agendar(): void {
    cancelarTemporizador();
    if (!activo) return;
    const espera = proximaEvaluacionMs(estado, Date.now());
    if (espera === null) return;
    const siguiente = estado.fase === "aviso" ? Math.min(espera, INTERVALO_CUENTA_MS) : espera;
    temporizador = setTimeout(evaluar, siguiente);
  }

  function evaluar(): void {
    temporizador = undefined;
    estado = avanzarInactividad(estado, Date.now());
    opciones.alCambiar(estado);
    if (estado.fase === "vencida") {
      activo = false;
      opciones.alVencer();
      return;
    }
    agendar();
  }

  agendar();

  return {
    actividadLocal() {
      if (!activo) return;
      estado = registrarActividadLocal(estado, Date.now());
    },
    actividadExterna(marcaMs) {
      if (!activo) return;
      const previo = estado;
      estado = registrarActividadExterna(estado, marcaMs);
      if (estado !== previo) {
        opciones.alCambiar(estado);
        agendar();
      }
    },
    seguir() {
      if (!activo) return;
      estado = seguirConectado(estado, Date.now());
      opciones.alCambiar(estado);
      agendar();
    },
    reevaluar() {
      if (activo) evaluar();
    },
    detener() {
      activo = false;
      cancelarTemporizador();
    },
  };
}
