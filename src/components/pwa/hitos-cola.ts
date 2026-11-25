import { CARE_STATES, MILESTONE_TYPES, type CareState } from "@/db/enums";
import { transicionarHito } from "@/lib/estados";
import type { Fat } from "@/lib/supabase/fat";

export type EventoColaHito = {
  id: string;
  agregadoId: string;
  tipo: string;
  estado: "pendiente" | "en_revision";
  ocurridoEn: string;
  creadoEn: number;
};

// Suma a la FAT los hitos que siguen en la cola local, en el orden en que se encolaron (FIFO). Cada uno pasa por
// la misma máquina que el servidor; uno que no encaja se ignora y el servidor decide al sincronizar (RF-38, CU-17).
export function aplicarHitosEnCola(fat: Fat, eventos: readonly EventoColaHito[]): Fat {
  const pendientes = eventos
    .filter((evento) => evento.agregadoId === fat.id && evento.estado === "pendiente" && evento.tipo.startsWith("hito_"))
    .sort((primero, segundo) => primero.creadoEn - segundo.creadoEn);
  if (pendientes.length === 0) return fat;

  const suspendida = fat.solicitudEstado === "suspendida";
  let estado = fat.estado as CareState;
  const hitos = fat.hitos.map((hito) => ({ ...hito }));

  for (const evento of pendientes) {
    const codigo = evento.tipo.slice("hito_".length);
    const hito = hitos.find((item) => item.codigo === codigo);
    if (!hito || hito.registrado) continue;
    const registrados = hitos
      .filter((item) => item.registrado)
      .map((item) => ({ codigo: item.codigo, orden: item.orden }));
    const transicion = transicionarHito(estado, registrados, { codigo, orden: hito.orden }, suspendida);
    if (!transicion.ok) continue;
    hito.registrado = { id: evento.id, ocurridoEn: evento.ocurridoEn, pendiente: true };
    estado = transicion.estadoNuevo;
  }

  return { ...fat, estado, hitos };
}

// Tras sincronizar, la ficha deja de decir «Pendiente»: un hito que ya no está en la cola quedó aceptado y uno
// que pasó a revisión el servidor no lo aceptó, así que vuelve a mostrarse sin registrar (RF-38, CU-17).
export function reconciliarHitosConCola(
  fat: Fat,
  eventos: readonly EventoColaHito[],
  persistidos: ReadonlySet<string> = new Set(),
): { fat: Fat; rechazados: string[] } {
  const delaAtencion = eventos.filter((evento) => evento.agregadoId === fat.id && evento.tipo.startsWith("hito_"));
  const rechazados: string[] = [];
  let cambio = false;
  const hitos = fat.hitos.map((hito) => {
    if (!hito.registrado?.pendiente) return hito;
    // Se empareja por el id del evento: uno viejo en revisión no tapa a uno nuevo pendiente del mismo hito.
    const evento = delaAtencion.find((item) => item.id === hito.registrado?.id);
    if (evento?.estado === "pendiente") return hito;
    cambio = true;
    if (evento?.estado === "en_revision") {
      // El cierre ya lo tiene: no reactivar el botón aunque este UUID haya quedado en revisión.
      if (persistidos.has(hito.codigo)) {
        return { ...hito, registrado: { id: hito.registrado.id, ocurridoEn: hito.registrado.ocurridoEn } };
      }
      rechazados.push(hito.codigo);
      return { ...hito, registrado: null };
    }
    return { ...hito, registrado: { id: hito.registrado.id, ocurridoEn: hito.registrado.ocurridoEn } };
  });
  return { fat: cambio ? { ...fat, hitos } : fat, rechazados };
}

function esEstadoCuidado(estado: string): estado is CareState {
  return (CARE_STATES as readonly string[]).includes(estado);
}

function codigosPersistidos(faltantes: readonly string[]): Set<string> {
  return new Set(MILESTONE_TYPES.filter((codigo) => !faltantes.includes(`hito_${codigo}`)));
}

// Aplica lo recién encolado por otra isla y, si hubo revisión, contrasta con el cierre antes de reactivar.
export function incorporarHitosDeCola(
  fat: Fat,
  eventos: readonly EventoColaHito[],
  servidor?: { estado: string; faltantes: readonly string[] },
): { fat: Fat; rechazados: string[] } {
  const aplicada = aplicarHitosEnCola(fat, eventos);
  const reconciliada = reconciliarHitosConCola(
    aplicada,
    eventos,
    servidor ? codigosPersistidos(servidor.faltantes) : undefined,
  );
  if (!servidor || !esEstadoCuidado(servidor.estado)) return reconciliada;
  if (reconciliada.fat.hitos.some((hito) => hito.registrado?.pendiente)) return reconciliada;
  if (reconciliada.fat.estado === servidor.estado) return reconciliada;
  return { fat: { ...reconciliada.fat, estado: servidor.estado }, rechazados: reconciliada.rechazados };
}
