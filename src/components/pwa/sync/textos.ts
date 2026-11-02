import type { EstadoIndicadorCola } from "@/lib/sync/cola";

const plural = (cantidad: number, singular: string, pluralTexto: string): string =>
  `${cantidad} ${cantidad === 1 ? singular : pluralTexto}`;

export function textoContador({
  pendientes,
  enRevision,
}: {
  pendientes: number;
  enRevision: number;
}): string {
  const partes: string[] = [];
  if (pendientes > 0) {
    partes.push(plural(pendientes, "evento pendiente de sincronizar", "eventos pendientes de sincronizar"));
  }
  if (enRevision > 0) {
    partes.push(
      pendientes > 0
        ? `${enRevision} en revisión`
        : plural(enRevision, "evento en revisión", "eventos en revisión"),
    );
  }
  return partes.length ? `${partes.join(" y ")}.` : "Sin eventos pendientes de sincronizar.";
}

export function textoEstado(estado: EstadoIndicadorCola): string | null {
  if (estado.error === "sin_almacen") {
    return "No se pudo abrir la cola local; los eventos no se pueden guardar en este dispositivo.";
  }
  if (estado.error === "sesion_vencida") {
    return "La sesión venció. Vuelva a ingresar para sincronizar.";
  }
  if (estado.sincronizando) return "Sincronizando eventos pendientes.";
  if (estado.error === "sin_red") return "Sin conexión: se reintentará al recuperar la red.";
  if (estado.error === "error") {
    return "No se pudieron sincronizar los eventos. Se reintentará automáticamente.";
  }
  return null;
}
