import type { ErrorAlmacenCodigo } from "@/lib/sync/almacen";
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

export function textoEstado(
  estado: EstadoIndicadorCola,
  codigoErrorAlmacen?: ErrorAlmacenCodigo,
): string | null {
  if (estado.error === "sin_almacen") {
    if (codigoErrorAlmacen === "apertura_bloqueada") {
      return "Cierre las otras pestañas de Kintumed y recargue esta página para guardar eventos.";
    }
    return "No se pudo abrir la cola local; los eventos no se pueden guardar en este dispositivo.";
  }
  if (estado.error === "error_almacen") {
    return "No se pudo acceder a la cola local. Los eventos guardados siguen en este dispositivo y se enviarán cuando vuelva a responder.";
  }
  if (estado.error === "sesion_vencida") {
    return "La sesión venció. Vuelva a ingresar para sincronizar.";
  }
  if (estado.error === "cuenta_cambiada") {
    return (
      "La cuenta cambió en otra pestaña. Los eventos de la cuenta anterior " +
      "siguen guardados en este dispositivo y no se envían."
    );
  }
  if (estado.sincronizando) return "Sincronizando eventos pendientes.";
  if (estado.error === "sin_red") return "Sin conexión: se reintentará al recuperar la red.";
  if (estado.error === "error") {
    return "No se pudieron sincronizar los eventos. Se reintentará automáticamente.";
  }
  return null;
}

export function textoAvisoCierreSesion(total: number): string {
  if (total <= 0) {
    return "No hay eventos pendientes de sincronizar en este dispositivo.";
  }
  if (total === 1) {
    return "Este dispositivo tiene 1 evento sin sincronizar. Se guardará aquí y se enviará cuando vuelva a ingresar con esta cuenta.";
  }
  return `Este dispositivo tiene ${total} eventos sin sincronizar. Se guardarán aquí y se enviarán cuando vuelva a ingresar con esta cuenta.`;
}

export const TEXTO_ERROR_ACTUALIZACION = "No se pudo actualizar la aplicación. Vuelva a intentarlo.";

