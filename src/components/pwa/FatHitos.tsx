import { TIEMPO_MAXIMO_SYNC_MS } from "@/lib/sync/constantes";
import { useEffect, useState } from "preact/hooks";
import Spinner from "@/components/ui/Spinner";
import type { DocumentoFat, Fat, PreparacionFat } from "@/lib/supabase/fat";
import { AVISO_BASE, BOTON_PRIMARIO, BOTON_SECUNDARIO, TARJETA } from "@/components/ui/clases";
import Celebracion, { type FaseCelebracion } from "@/components/ui/Celebracion";
import { emitirToast } from "@/components/ui/toast";
import type { CareState, MilestoneType } from "@/db/enums";
import { transicionarHito } from "@/lib/estados";

const ETIQUETAS_HITO: Record<MilestoneType, string> = {
  despacho: "Despacho",
  salida: "Salida",
  recepcion: "Recepción",
  transporte: "Transporte",
  llegada: "Llegada",
  entrega: "Entrega",
  regreso: "Regreso",
  en_base: "En base",
  disponible: "Disponible",
};

type RespuestaHito = { id: string; tipoHito: string; ocurridoEn: string; pendiente?: boolean };

// Registra el hito en la cola local (RF-38, CU-17). Sin él, la isla usa el endpoint en línea.
export type RegistradorHito = (hito: {
  codigo: MilestoneType;
  id: string;
  ocurridoEn: string;
}) => Promise<RespuestaHito>;
type TipoChecklist = "documento" | "preparacion";

const errorHito = "No se pudo registrar el hito. Recargue la ficha para intentarlo nuevamente.";
const errorChecklist = "No se pudo actualizar la lista de verificación. Recargue la ficha para intentarlo nuevamente.";

export async function registrarHito(
  solicitar: typeof fetch,
  atencionId: string,
  tipoHito: string,
  id: string,
  ocurridoEn: string,
): Promise<RespuestaHito> {
  const respuesta = await solicitar(`/api/atenciones/${encodeURIComponent(atencionId)}/hitos`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id, tipoHito, ocurridoEn }),
    signal: AbortSignal.timeout(TIEMPO_MAXIMO_SYNC_MS),
  });
  if (!respuesta.ok) throw new Error(errorHito);
  const resultado = await respuesta.json() as {
    ok?: unknown;
    hito?: { id?: unknown; tipoHito?: unknown; ocurridoEn?: unknown };
  };
  if (
    resultado.ok !== true ||
    typeof resultado.hito?.id !== "string" ||
    typeof resultado.hito.tipoHito !== "string" ||
    typeof resultado.hito.ocurridoEn !== "string"
  ) {
    throw new Error(errorHito);
  }
  return {
    id: resultado.hito.id,
    tipoHito: resultado.hito.tipoHito,
    ocurridoEn: resultado.hito.ocurridoEn,
  };
}

export async function cambiarChecklist(
  solicitar: typeof fetch,
  atencionId: string,
  tipo: TipoChecklist,
  itemId: number,
  marcado: boolean,
): Promise<void> {
  const respuesta = await solicitar(`/api/atenciones/${encodeURIComponent(atencionId)}/checklist`, {
    method: marcado ? "POST" : "DELETE",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ tipo, itemId, marcado }),
    signal: AbortSignal.timeout(TIEMPO_MAXIMO_SYNC_MS),
  });
  if (!respuesta.ok) throw new Error(errorChecklist);
}

function formatearHora(valor: string): string {
  const fecha = new Date(valor);
  if (Number.isNaN(fecha.getTime())) return "Hora no disponible";
  return new Intl.DateTimeFormat("es-CL", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: "America/Santiago",
  }).format(fecha);
}

function textoHitoRegistrado(ocurridoEn: string, pendiente = false): string {
  const hora = formatearHora(ocurridoEn).replace(/\.$/, "");
  return pendiente
    ? `Hito registrado el ${hora}. Pendiente de sincronizar.`
    : `Hito registrado el ${hora}.`;
}

const CHECKLIST_DISABLED =
  `inline-flex min-h-11 items-center justify-center rounded-control border border-input-border bg-surface-soft
    px-4 text-base font-medium text-body cursor-not-allowed`;

// Franja del resultado del envío (aviso base con su tono): éxito usa el fondo de finalizado y el error
// el de alerta; el texto ya lleva el estado literal, así que el color no es el único portador.
export function claseEstadoEnvio(tipo: "error" | "exito"): string {
  return `${AVISO_BASE} ${tipo === "error" ? "bg-alert-background" : "bg-finished-background"}`;
}

// Pausa antes de cerrarse sola: deja leer la confirmación sin bloquear la ficha (T10b/S4).
export const DURACION_CELEBRACION_MS = 5000;

/* Gesto de celebración según el hito real (design/hanami/20-celebracion.html): despacho sale por la ruta,
   entrega y llegada la recorren completa; el resto entra con el gesto de alta. */
const FASES_CELEBRACION: Record<MilestoneType, FaseCelebracion> = {
  despacho: "despacho",
  salida: "alta",
  recepcion: "alta",
  transporte: "alta",
  llegada: "llegada",
  entrega: "llegada",
  regreso: "alta",
  en_base: "alta",
  disponible: "alta",
};

export type CelebracionHito = {
  /** Id del hito confirmado: clave de montaje para que cada envío dispare su propia apertura. */
  id: string;
  titulo: string;
  detalle: string;
  fase: FaseCelebracion;
};

/* Celebra el momento en que el usuario completó la acción: el envío queda guardado (pendiente de
   sincronizar) o confirmado por el servidor. El texto dice la verdad de cada caso. Esta función por
   sí sola no distingue el origen del envío: la garantía de que reenvíos, replays y remontajes no
   celebran vive en los llamadores, que la invocan solo desde registrar(), tras la acción del usuario. */
export function celebracionDeHito(codigo: MilestoneType, respuesta: RespuestaHito): CelebracionHito {
  const hora = formatearHora(respuesta.ocurridoEn).replace(/\.$/, "");
  if (respuesta.pendiente) {
    return {
      id: respuesta.id,
      titulo: `Hito ${ETIQUETAS_HITO[codigo]} guardado en este dispositivo.`,
      detalle: `Registrado el ${hora}. Pendiente de sincronizar.`,
      fase: FASES_CELEBRACION[codigo],
    };
  }
  return {
    id: respuesta.id,
    titulo: `Hito ${ETIQUETAS_HITO[codigo]} confirmado.`,
    detalle: `Registrado el ${hora}.`,
    fase: FASES_CELEBRACION[codigo],
  };
}

type ControlChecklistProps = {
  tipo: TipoChecklist;
  item: DocumentoFat | PreparacionFat;
  estado: CareState;
  ocupado: boolean;
  alCambiar: (tipo: TipoChecklist, itemId: number, marcado: boolean) => Promise<void>;
};

function ControlChecklist({ tipo, item, estado, ocupado, alCambiar }: ControlChecklistProps) {
  const [error, setError] = useState(false);
  const vigente = !("vigente" in item) || item.vigente;
  const deshabilitado = estado === "cerrada" || ocupado || (!vigente && !item.marcado);
  const razonId = estado === "cerrada" ? `checklist-${tipo}-cerrada` : `checklist-${tipo}-${item.id}-estado`;
  const accion = item.marcado ? "Desmarcar" : "Marcar";
  const estadoTexto = item.marcado ? "Marcado" : "Sin marcar";

  const cambiar = async (): Promise<void> => {
    setError(false);
    try {
      await alCambiar(tipo, item.id, !item.marcado);
    } catch {
      setError(true);
    }
  };

  return (
    <li class="min-w-0">
      <button
        type="button"
        role="checkbox"
        aria-checked={item.marcado}
        aria-label={`${accion} ${item.nombre}`}
        aria-describedby={razonId}
        aria-busy={ocupado}
        disabled={deshabilitado}
        onClick={cambiar}
        class={`${deshabilitado ? CHECKLIST_DISABLED : BOTON_SECUNDARIO} rounded-control w-full justify-between gap-3 p-3 text-left ${
          !deshabilitado && item.marcado ? "border-brand bg-brand-soft" : ""
        }`}
      >
        <span class="min-w-0 break-words">{item.nombre}</span>
        <span class="shrink-0 text-label font-medium text-body">
          {estadoTexto}
        </span>
      </button>
      <span class="solo-imprimir text-label text-ink">{`${item.nombre}: ${estadoTexto}`}</span>
      {estado !== "cerrada" && (
        <p id={razonId} class="mt-1 text-label text-body no-imprimir">
          {error
            ? errorChecklist
            : !vigente && !item.marcado
              ? "Preparación no vigente; no puede marcarse."
              : item.marcado
                ? "Elemento marcado."
                : "Elemento sin marcar."}
        </p>
      )}
    </li>
  );
}

type Mensaje = { tipo: "error" | "exito"; texto: string } | null;

export type EstadoColaHitos = "abriendo" | "lista" | "fallida" | "sin_lectura";

interface FatHitosProps {
  fat: Fat;
  registrar?: RegistradorHito;
  estadoCola?: EstadoColaHitos;
  alRegistrar?: (actualizar: (actual: Fat) => Fat) => void;
}

export default function FatHitos({ fat, registrar: registrarEnCola, estadoCola, alRegistrar }: FatHitosProps) {
  const [fatLocal, setFatLocal] = useState(fat);
  const fuente = alRegistrar ? fat : fatLocal;
  const estado = fuente.estado as CareState;
  const { hitos } = fuente;
  const registroBloqueado = estadoCola === "abriendo" || estadoCola === "sin_lectura";
  const [documentos, setDocumentos] = useState(fat.documentos);
  const [preparaciones, setPreparaciones] = useState(fat.preparaciones);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [mensaje, setMensaje] = useState<Mensaje>(null);
  const [celebracion, setCelebracion] = useState<CelebracionHito | null>(null);
  // La escena se cierra sola tras la pausa; el temporizador se limpia si la isla se desmonta antes.
  useEffect(() => {
    if (!celebracion) return;
    const temporizador = setTimeout(() => setCelebracion(null), DURACION_CELEBRACION_MS);
    return () => clearTimeout(temporizador);
  }, [celebracion]);
  const solicitudSuspendida = fat.solicitudEstado === "suspendida";
  const hitosVisibles = hitos.filter((hito) => Object.hasOwn(ETIQUETAS_HITO, hito.codigo));
  const codigosHito = new Set(hitosVisibles.map((hito) => hito.codigo));
  const ordenesHito = new Set(hitosVisibles.map((hito) => hito.orden));
  const catalogoValido = codigosHito.size === 9 && ordenesHito.size === 9;

  const cambiarMarca = async (tipo: TipoChecklist, itemId: number, marcado: boolean): Promise<void> => {
    const clave = `checklist-${tipo}-${itemId}`;
    setOcupado(clave);
    setMensaje(null);
    try {
      await cambiarChecklist(fetch, fat.id, tipo, itemId, marcado);
      if (tipo === "documento") {
        setDocumentos((actuales) => actuales.map((item) => item.id === itemId ? { ...item, marcado } : item));
      } else {
        setPreparaciones((actuales) => actuales.map((item) => item.id === itemId ? { ...item, marcado } : item));
      }
      setMensaje({ tipo: "exito", texto: "Lista de verificación actualizada." });
      emitirToast("Lista de verificación actualizada.");
    } catch {
      setMensaje({ tipo: "error", texto: errorChecklist });
      throw new Error(errorChecklist);
    } finally {
      setOcupado(null);
    }
  };

  const [envioHito] = useState({ bloqueado: false });
  const registrar = async (codigo: MilestoneType, orden: number): Promise<void> => {
    if (registroBloqueado || ocupado !== null || envioHito.bloqueado) return;
    const hito = hitosVisibles.find((item) => item.codigo === codigo && item.orden === orden);
    if (!hito) return;
    const registrados = hitosVisibles
      .filter((item) => item.registrado)
      .map((item) => ({ codigo: item.codigo, orden: item.orden }));
    const transicion = transicionarHito(estado, registrados, { codigo, orden }, solicitudSuspendida);
    if (!transicion.ok) return;

    const ocurridoEn = new Date().toISOString();
    const horaIncoherente = hitosVisibles.some((item) => item.codigo !== "despacho" &&
      item.registrado && Date.parse(ocurridoEn) < Date.parse(item.registrado.ocurridoEn));
    if (horaIncoherente) {
      setMensaje({ tipo: "error", texto: "La hora del teléfono es anterior al último hito. Verifique el reloj e intente nuevamente." });
      return;
    }
    envioHito.bloqueado = true;
    setOcupado(`hito-${codigo}`);
    setMensaje(null);
    try {
      const id = crypto.randomUUID();
      const respuesta = registrarEnCola
        ? await registrarEnCola({ codigo, id, ocurridoEn })
        : await registrarHito(fetch, fat.id, codigo, id, ocurridoEn);
      if (respuesta.tipoHito !== codigo) throw new Error(errorHito);
      const actualizarFat = alRegistrar ?? setFatLocal;
      actualizarFat((actual) => ({
        ...actual,
        estado: transicion.estadoNuevo,
        hitos: actual.hitos.map((item) => item.codigo === codigo
          ? {
              ...item,
              registrado: {
                id: respuesta.id,
                ocurridoEn: respuesta.ocurridoEn,
                ...(respuesta.pendiente ? { pendiente: true } : {}),
              },
            }
          : item),
      }));
      setMensaje({
        tipo: "exito",
        texto: respuesta.pendiente
          ? `Hito ${ETIQUETAS_HITO[codigo]} guardado en este dispositivo: pendiente de sincronizar.`
          : `Hito ${ETIQUETAS_HITO[codigo]} registrado.`,
      });
      const festejo = celebracionDeHito(codigo, respuesta);
      if (festejo) setCelebracion(festejo);
    } catch {
      setMensaje({ tipo: "error", texto: errorHito });
    } finally {
      envioHito.bloqueado = false;
      setOcupado(null);
    }
  };

  const hitosRegistrados = hitosVisibles
    .filter((hito) => hito.registrado)
    .map((hito) => ({ codigo: hito.codigo, orden: hito.orden }));
  const ultimoOrden = hitosRegistrados.reduce((mayor, hito) => Math.max(mayor, hito.orden), 0);

  return (
    <div class="space-y-6" data-testid="fat-hitos">
      <section aria-labelledby="hitos-titulo" class={`${TARJETA} p-4 sm:p-6`}>
        <h2 id="hitos-titulo" class="text-heading-small font-semibold text-ink">Hitos</h2>
        {solicitudSuspendida && (
          <p id="hitos-suspension-aviso" class="mt-1 text-label text-body">
            Traslado suspendido: solo se permite la secuencia de regreso, en base y disponible.
          </p>
        )}
        {registroBloqueado && estado !== "cerrada" && (
          <p id="hitos-cola-estado" role={estadoCola === "abriendo" ? "status" : "alert"}
            class="mt-1 text-label text-body">
            {estadoCola === "abriendo"
              ? "Abriendo cola local…"
              : "No se pudo leer la cola local. Recargue la ficha para registrar hitos."}
          </p>
        )}
        {!catalogoValido ? (
          <p role="alert" class="mt-3 text-body">
            No se pudo cargar el catálogo de hitos. Recargue la ficha para intentarlo nuevamente.
          </p>
        ) : (
          <ol aria-label="Secuencia de hitos" class="mt-4 space-y-3">
            {hitosVisibles.map((hito) => {
              const codigo = hito.codigo as MilestoneType;
              const etiqueta = ETIQUETAS_HITO[codigo];
              const transicion = transicionarHito(estado, hitosRegistrados, {
                codigo: hito.codigo,
                orden: hito.orden,
              }, solicitudSuspendida);
              // La entrega se registra solo desde «Entrega y receptor» (D-105, P-3): aquí no hay botón.
              const siguienteHito = !hito.registrado && transicion.ok && codigo !== "entrega";
              const puedeRegistrar = siguienteHito && !registroBloqueado && ocupado === null;
              const codigoSiguiente = hitosVisibles.find(
                (anterior) => anterior.orden === ultimoOrden + 1,
              )?.codigo ?? "despacho";
              const razon = hito.registrado
                ? textoHitoRegistrado(hito.registrado.ocurridoEn, hito.registrado.pendiente)
                : estado === "cerrada"
                  ? "La atención está cerrada."
                  : transicion.ok
                    ? codigo === "entrega"
                      ? "Se registra en «Entrega y receptor»."
                      : registroBloqueado
                        ? "Registro no disponible."
                        : "Siguiente hito disponible."
                    : solicitudSuspendida
                      ? "Registro no disponible."
                      : transicion.razon === "hito_duplicado"
                        ? "Este hito ya está registrado."
                        : transicion.razon === "hito_fuera_de_orden"
                          ? `Registre primero «${ETIQUETAS_HITO[codigoSiguiente as MilestoneType]}».`
                          : "No se puede registrar este hito.";
              const razonId = `hito-${hito.orden}-estado`;
              const descripcionId = siguienteHito && registroBloqueado ? "hitos-cola-estado" : razonId;
              return (
                <li
                  key={hito.codigo}
                  class={`grid min-w-0 gap-2 rounded-control border p-4 sm:grid-cols-[minmax(0,1fr)_auto]
                      sm:items-center sm:gap-4 ${
                    puedeRegistrar
                      ? "border-brand bg-brand-soft"
                      : hito.registrado
                        ? "border-hairline bg-surface-soft"
                        : "border-input-border bg-canvas"
                  }`}
                >
                  <div class="min-w-0">
                    <h3 class="text-base font-semibold text-ink">{etiqueta}</h3>
                    <p id={razonId} class="mt-1 text-label text-body">{razon}</p>
                  </div>
                  {!hito.registrado && codigo !== "entrega" && (
                    <button
                      type="button"
                      data-hito-siguiente={puedeRegistrar ? etiqueta : undefined}
                      aria-label={`Registrar ${etiqueta.toLocaleLowerCase("es-CL")}`}
                      aria-describedby={solicitudSuspendida ? `${descripcionId} hitos-suspension-aviso` : descripcionId}
                      aria-busy={ocupado === `hito-${codigo}`}
                      disabled={!puedeRegistrar}
                      onClick={() => registrar(codigo, hito.orden)}
                      class={`${BOTON_PRIMARIO} w-full sm:w-auto`}
                    >
                      {ocupado === `hito-${codigo}` && <Spinner />}
                      <span>
                        {ocupado === `hito-${codigo}`
                          ? `Registrando ${etiqueta.toLocaleLowerCase("es-CL")}…`
                          : `Registrar ${etiqueta.toLocaleLowerCase("es-CL")}`}
                      </span>
                    </button>
                  )}
                </li>
              );
            })}
          </ol>
        )}
      </section>

      {mensaje && (
        <p class={claseEstadoEnvio(mensaje.tipo)}
          role={mensaje.tipo === "error" ? "alert" : "status"}>
          {mensaje.texto}
        </p>
      )}
      {celebracion && (
        <Celebracion
          key={celebracion.id}
          visible
          titulo={celebracion.titulo}
          detalle={celebracion.detalle}
          fase={celebracion.fase}
          onCerrar={() => setCelebracion(null)}
        />
      )}
      {ocupado?.startsWith("hito-") && <p role="status" aria-live="polite">Registrando el hito.</p>}
      {ocupado?.startsWith("checklist-") && (
        <p role="status" aria-live="polite">Actualizando la lista de verificación.</p>
      )}

      <section aria-labelledby="documentos-titulo" class={`${TARJETA} p-4 sm:p-6`}>
        <h2 id="documentos-titulo" class="text-heading-small font-semibold text-ink">Documentos de salida</h2>
        {estado === "cerrada" && (
          <p id="checklist-documento-cerrada" class="mt-1 text-label text-body">La atención está cerrada.</p>
        )}
        {documentos.length ? (
          <ul aria-label="Documentos de salida" class="mt-4 grid gap-3 sm:grid-cols-2">
            {documentos.map((item) => (
              <ControlChecklist
                key={item.id}
                tipo="documento"
                item={item}
                estado={estado}
                ocupado={ocupado !== null}
                alCambiar={cambiarMarca}
              />
            ))}
          </ul>
        ) : (
          <p class="mt-3 text-body">No hay documentos de salida disponibles.</p>
        )}
      </section>

      <section aria-labelledby="preparacion-titulo" class={`${TARJETA} p-4 sm:p-6`}>
        <h2 id="preparacion-titulo" class="text-heading-small font-semibold text-ink">Aseo y seguridad</h2>
        {estado === "cerrada" && (
          <p id="checklist-preparacion-cerrada" class="mt-1 text-label text-body">La atención está cerrada.</p>
        )}
        {preparaciones.length ? (
          <ul aria-label="Aseo y seguridad" class="mt-4 grid gap-3 sm:grid-cols-2">
            {preparaciones.map((item) => (
              <ControlChecklist
                key={item.id}
                tipo="preparacion"
                item={item}
                estado={estado}
                ocupado={ocupado !== null}
                alCambiar={cambiarMarca}
              />
            ))}
          </ul>
        ) : (
          <p class="mt-3 text-body">No hay preparaciones disponibles.</p>
        )}
      </section>
    </div>
  );
}
