import type { CareState } from "@/db/enums";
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
