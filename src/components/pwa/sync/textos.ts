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

export const TEXTO_ERROR_ALMACEN =
  "No se pudo acceder a la cola local. Los eventos pendientes permanecen en este dispositivo y se enviarán cuando vuelva a responder; los eventos en revisión se conservan, pero no se envían automáticamente.";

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
    return TEXTO_ERROR_ALMACEN;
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

export const TEXTO_SYNC_ENVIADO = "Enviado al servidor.";
export const TEXTO_SYNC_REVISION = "En revisión por el servidor.";

export type ClaseAvisoRegistro = "recepcion" | "entrega" | "control" | "incidente" | "incidente_impide";
export type FaseAvisoSync = "pendiente" | "enviado" | "en_revision" | "sin_acuse";
export type TonoAvisoRegistro = "exito" | "neutro";

const AVISO_PENDIENTE: Record<ClaseAvisoRegistro, string> = {
  recepcion: "Recepción confirmada en este dispositivo: pendiente de sincronizar.",
  entrega: "Entrega declarada en este dispositivo: pendiente de sincronizar.",
  control: "Control registrado en este dispositivo: pendiente de sincronizar.",
  incidente: "Incidente registrado en este dispositivo: pendiente de sincronizar.",
  incidente_impide:
    "Incidente registrado en este dispositivo: pendiente de sincronizar. " +
    "Al sincronizar se pedirá a la operadora suspender el traslado.",
};

const CONFIRMACION_SUSPENSION = "Se pidió a la operadora suspender el traslado.";

const PREFIJO_AVISO: Record<ClaseAvisoRegistro, string> = {
  recepcion: "Recepción confirmada.",
  entrega: "Entrega declarada.",
  control: "Control registrado.",
  incidente: "Incidente registrado.",
  incidente_impide: "Incidente registrado.",
};

export function textoAvisoRegistro(clase: ClaseAvisoRegistro, fase: FaseAvisoSync): string {
  if (fase === "pendiente") return AVISO_PENDIENTE[clase];
  if (fase === "sin_acuse") return "Sin acuse del servidor. Verifique el registro antes de continuar.";
  const cierre = fase === "enviado" ? TEXTO_SYNC_ENVIADO : TEXTO_SYNC_REVISION;
  // La suspensión solo se afirma con acuse del servidor: en revisión todavía no está confirmada.
  const confirmacion = clase === "incidente_impide" && fase === "enviado" ? ` ${CONFIRMACION_SUSPENSION}` : "";
  return `${PREFIJO_AVISO[clase]}${confirmacion} ${cierre}`;
}

export function avisoRegistro(
  clase: ClaseAvisoRegistro,
  fase: FaseAvisoSync,
): { tono: TonoAvisoRegistro; texto: string } {
  return {
    tono: (fase === "pendiente" || fase === "enviado") && clase !== "entrega" ? "exito" : "neutro",
    texto: textoAvisoRegistro(clase, fase),
  };
}

// La ausencia de un evento no prueba que el servidor lo recibió.
export function faseAvisoSync(
  ids: readonly string[],
  eventos: readonly { id: string; estado: "pendiente" | "en_revision" }[],
  acuses: ReadonlySet<string> = new Set(),
): FaseAvisoSync | null {
  if (ids.length === 0) return null;
  const porId = new Map(eventos.map((evento) => [evento.id, evento.estado]));
  const estados = ids.map((id) => porId.get(id));
  if (estados.some((estado) => estado === "en_revision")) return "en_revision";
  if (estados.some((estado) => estado === "pendiente")) return "pendiente";
  return ids.every((id) => acuses.has(id)) ? "enviado" : "sin_acuse";
}

