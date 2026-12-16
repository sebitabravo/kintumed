import { TIEMPO_MAXIMO_SYNC_MS } from "@/lib/sync/constantes";
import { useEffect, useState } from "preact/hooks";
import Spinner from "@/components/ui/Spinner";
import type { DocumentoFat, Fat, PreparacionFat } from "@/lib/supabase/fat";
import { ANILLO_FOCO, AVISO_BASE, BOTON_PRIMARIO, TARJETA } from "@/components/ui/clases";
import { emitirToast } from "@/components/ui/toast";
import { vibrarConfirmacion } from "@/components/ui/vibracion";
import type { CareState, MilestoneType } from "@/db/enums";
import { transicionarHito } from "@/lib/estados";
import { crearColaMarcas } from "./cola-marcas";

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

const CHECKLIST_BASE =
  `inline-flex min-h-11 w-full select-none touch-manipulation items-center justify-center gap-3 rounded-pill px-5
    py-2 text-center text-base font-semibold boton-presion ${ANILLO_FOCO}`;

const CHECKLIST_SIN_MARCAR =
  `${CHECKLIST_BASE} border border-input-border bg-canvas text-ink hover:border-brand hover:bg-brand-soft`;

const CHECKLIST_MARCADO =
  `${CHECKLIST_BASE} border-2 border-brand bg-brand-soft text-brand-strong hover:border-brand-strong`;

const CHECKLIST_DISABLED =
  `inline-flex min-h-11 w-full items-center justify-center gap-3 rounded-pill border-input-border bg-surface-soft
    px-5 py-2 text-center text-base font-medium text-body cursor-not-allowed ${ANILLO_FOCO}`;

// Franja del resultado del envío (aviso base con su tono): éxito usa el fondo y borde de finalizado y el error
// los de alerta; el texto ya lleva el estado literal, así que el color no es el único portador.
export function claseEstadoEnvio(tipo: "error" | "exito"): string {
  return `${AVISO_BASE} ${
    tipo === "error"
      ? "border-alert-accent bg-alert-background"
      : "border-finished-accent bg-finished-background"
  }`;
}

// Un hito futuro no se ofrece en el teléfono: solo ocupa pantalla y se confunde con uno disponible.
const BLOQUEADO = "boton-bloqueado max-sm:hidden";

// Duración del resaltado sutil sobre la fila del hito recién registrado (retroalimentación en sitio).
export const DURACION_RESALTADO_HITO_MS = 900;

type ControlChecklistProps = {
  tipo: TipoChecklist;
  item: DocumentoFat | PreparacionFat;
  estado: CareState;
  error: boolean;
  alCambiar: (tipo: TipoChecklist, itemId: number, marcado: boolean) => Promise<void>;
};

function ControlChecklist({ tipo, item, estado, error, alCambiar }: ControlChecklistProps) {
  const vigente = !("vigente" in item) || item.vigente;
  const deshabilitado = estado === "cerrada" || (!vigente && !item.marcado);
  const razonId = estado === "cerrada" ? `checklist-${tipo}-cerrada` : `checklist-${tipo}-${item.id}-estado`;
  const accion = item.marcado ? "Desmarcar" : "Marcar";
  const estadoTexto = item.marcado ? "Marcado" : "Sin marcar";

  return (
    <li class="min-w-0">
      <button
        type="button"
        role="checkbox"
        aria-checked={item.marcado}
        aria-label={`${accion} ${item.nombre}`}
        aria-describedby={razonId}
        disabled={deshabilitado}
        onClick={() => alCambiar(tipo, item.id, !item.marcado)}
        class={
          deshabilitado
            ? `${CHECKLIST_DISABLED} ${item.marcado ? "border-2" : "border"}`
            : item.marcado
              ? CHECKLIST_MARCADO
              : CHECKLIST_SIN_MARCAR
        }
      >
        <svg class="size-6 shrink-0" viewBox="0 0 24 24" fill="none" aria-hidden="true" focusable="false">
          <rect
            x="3" y="3" width="18" height="18" rx="5" stroke="currentColor" stroke-width="1.75"
            fill={item.marcado ? "currentColor" : "none"}
          />
          {item.marcado && (
            <path
              class="text-canvas"
              d="M7.5 12.4l3 3 6-6.4"
              stroke="currentColor"
              stroke-width="2.25"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
          )}
        </svg>
        <span class="min-w-0 flex-1 break-words text-left">{item.nombre}</span>
        <span
          class={`shrink-0 text-label ${
            deshabilitado
              ? "font-medium text-body"
              : item.marcado
                ? "font-semibold text-brand-strong"
                : "font-medium text-muted"
          }`}
        >
          {estadoTexto}
        </span>
      </button>
      <span class="solo-imprimir text-label text-ink">{`${item.nombre}: ${estadoTexto}`}</span>
      {estado !== "cerrada" && (
        <p
          id={razonId}
          role={error ? "alert" : undefined}
          class={
            error || (!vigente && !item.marcado)
              ? "mt-1 text-label text-body no-imprimir"
              : "sr-only no-imprimir"
          }
        >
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

type GuardadoMarcas = { tipo: TipoChecklist; fase: "guardando" | "guardado" } | null;

const claveMarca = (tipo: TipoChecklist, itemId: number): string => `${tipo}-${itemId}`;

type Mensaje =
  | { tipo: "error"; texto: string }
  | { tipo: "exito"; texto: string; hitoPendiente?: MilestoneType }
  | null;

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
  const [hitoRecienGuardado, setHitoRecienGuardado] = useState<MilestoneType | null>(null);
  useEffect(() => {
    if (!hitoRecienGuardado) return;
    const temporizador = setTimeout(() => setHitoRecienGuardado(null), DURACION_RESALTADO_HITO_MS);
    return () => clearTimeout(temporizador);
  }, [hitoRecienGuardado]);
  const solicitudSuspendida = fat.solicitudEstado === "suspendida";
  const hitosVisibles = hitos.filter((hito) => Object.hasOwn(ETIQUETAS_HITO, hito.codigo));
  const codigosHito = new Set(hitosVisibles.map((hito) => hito.codigo));
  const ordenesHito = new Set(hitosVisibles.map((hito) => hito.orden));
  const catalogoValido = codigosHito.size === 9 && ordenesHito.size === 9;

  const [guardadoMarcas, setGuardadoMarcas] = useState<GuardadoMarcas>(null);
  const [marcasFallidas, setMarcasFallidas] = useState<readonly string[]>([]);

  const fijarMarca = (clave: string, marcado: boolean): void => {
    const aplicar = <T extends { id: number; marcado: boolean }>(tipo: TipoChecklist) => (items: T[]): T[] =>
      items.map((item) => claveMarca(tipo, item.id) === clave ? { ...item, marcado } : item);
    setDocumentos(aplicar("documento"));
    setPreparaciones(aplicar("preparacion"));
  };

  const [colaMarcas] = useState(crearColaMarcas({
    enviar: (clave, marcado) => {
      const [tipo, itemId] = clave.split("-") as [TipoChecklist, string];
      return cambiarChecklist(fetch, fat.id, tipo, Number(itemId), marcado);
    },
    alFallar: (clave, confirmado) => {
      fijarMarca(clave, confirmado);
      setMarcasFallidas((actuales) => [...actuales, clave]);
    },
  }));

  const cambiarMarca = async (tipo: TipoChecklist, itemId: number, marcado: boolean): Promise<void> => {
    const clave = claveMarca(tipo, itemId);
    fijarMarca(clave, marcado);
    setMarcasFallidas((actuales) => actuales.filter((fallida) => fallida !== clave));
    setGuardadoMarcas({ tipo, fase: "guardando" });
    await colaMarcas.solicitar(clave, marcado);
    if (colaMarcas.pendientes === 0) setGuardadoMarcas({ tipo, fase: "guardado" });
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
        ...(respuesta.pendiente ? { hitoPendiente: codigo } : {}),
      });
      setHitoRecienGuardado(codigo);
      vibrarConfirmacion();
      emitirToast(
        respuesta.pendiente
          ? `Hito ${ETIQUETAS_HITO[codigo]} guardado en cola local`
          : `Hito ${ETIQUETAS_HITO[codigo]} registrado`,
        respuesta.pendiente ? "info" : "exito",
      );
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
  const totalHitos = hitosVisibles.length || 9;
  const proporcionHitos = Math.min(1, hitosRegistrados.length / totalHitos);
  const todosHitosRegistrados = catalogoValido && hitosRegistrados.length >= totalHitos;
  // Si el hito encolado ya se sincronizó (o se revirtió), el aviso deja de decir «pendiente de sincronizar».
  const textoMensaje = (() => {
    if (!mensaje) return null;
    if (mensaje.tipo === "exito" && mensaje.hitoPendiente) {
      const hito = hitosVisibles.find((item) => item.codigo === mensaje.hitoPendiente);
      if (!hito?.registrado) return null;
      if (!hito.registrado.pendiente) {
        return `Hito ${ETIQUETAS_HITO[mensaje.hitoPendiente]} sincronizado y registrado.`;
      }
    }
    return mensaje.texto;
  })();

  const textoGuardado = (tipo: TipoChecklist): string => {
    if (guardadoMarcas?.tipo !== tipo) return "";
    if (guardadoMarcas.fase === "guardando") return " · Guardando…";
    return marcasFallidas.length === 0 ? " · Guardado" : "";
  };

  return (
    <div class="space-y-6" data-testid="fat-hitos">
      <section aria-labelledby="hitos-titulo" class={`${TARJETA} p-4 sm:p-6`}>
        <div class="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="hitos-titulo" class="text-heading-small font-semibold text-ink">Hitos</h2>
          {catalogoValido && (
            <p class="text-label font-medium tabular-nums text-body" data-progreso-hitos-texto>
              {hitosRegistrados.length} de {totalHitos} hitos
            </p>
          )}
        </div>
        {catalogoValido && (
          <div
            aria-hidden="true"
            class="mt-3 h-2 w-full overflow-hidden rounded-pill bg-surface-soft"
          >
            <div
              data-progreso-hitos-barra
              class={`progreso-hitos-relleno h-full w-full origin-left rounded-pill ${
                todosHitosRegistrados ? "bg-finished-accent" : "bg-brand"
              }`}
              style={{ transform: `scaleX(${proporcionHitos})` }}
            />
          </div>
        )}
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
              const recienGuardado = hitoRecienGuardado === codigo;
              return (
                <li
                  key={hito.codigo}
                  data-recien-guardado={recienGuardado ? "true" : undefined}
                  class={`grid min-w-0 gap-2 rounded-control border p-4 transition-colors sm:grid-cols-[minmax(0,1fr)_auto]
                      sm:items-center sm:gap-4 ${
                    recienGuardado
                      ? "hito-confirmado border-finished-accent bg-finished-background"
                      : puedeRegistrar
                        ? "border-brand bg-brand-soft"
                        : hito.registrado
                          ? "border-hairline bg-surface-soft"
                          : "border-hairline bg-canvas sm:border-input-border"
                  }`}
                >
                  <div class="min-w-0">
                    <h3 class="flex items-center gap-2 text-base font-semibold text-ink">
                      {hito.registrado && (
                        <svg
                          class="size-5 shrink-0 text-finished-accent"
                          viewBox="0 0 20 20"
                          fill="none"
                          aria-hidden="true"
                          focusable="false"
                        >
                          <circle cx="10" cy="10" r="8.5" stroke="currentColor" stroke-width="1.5" />
                          <path
                            d="M6.5 10.3l2.3 2.4 4.7-4.8"
                            stroke="currentColor"
                            stroke-width="2"
                            stroke-linecap="round"
                            stroke-linejoin="round"
                          />
                        </svg>
                      )}
                      <span>{etiqueta}</span>
                    </h3>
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
                      class={`${BOTON_PRIMARIO} w-full sm:w-auto ${siguienteHito ? "" : BLOQUEADO}`}
                    >
                      {ocupado === `hito-${codigo}` && <Spinner />}
                      <span>
                        {ocupado === `hito-${codigo}`
                          ? `Registrando ${etiqueta.toLocaleLowerCase("es-CL")}…`
                          : `Registrar ${etiqueta.toLocaleLowerCase("es-CL")}`}
                      </span>
                    </button>
                  )}
                  {!hito.registrado && codigo === "entrega" && transicion.ok && (
                    <a href="#fat-entrega" class={`${BOTON_PRIMARIO} no-imprimir w-full sm:w-auto`}>
                      Ir a «Entrega y receptor»
                    </a>
                  )}
                </li>
              );
            })}
          </ol>
        )}
      </section>

      {mensaje && textoMensaje && (
        <p class={claseEstadoEnvio(mensaje.tipo)}
          role={mensaje.tipo === "error" ? "alert" : "status"}>
          {textoMensaje}
        </p>
      )}
      {ocupado?.startsWith("hito-") && <p role="status" aria-live="polite">Registrando el hito.</p>}

      <section aria-labelledby="documentos-titulo" class={`${TARJETA} p-4 sm:p-6`}>
        <div class="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="documentos-titulo" class="text-heading-small font-semibold text-ink">Documentos de salida</h2>
          {documentos.length > 0 && (
            <p class="text-label font-medium tabular-nums text-body">
              {documentos.filter(({ marcado }) => marcado).length} de {documentos.length} marcados
              {textoGuardado("documento")}
            </p>
          )}
        </div>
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
                error={marcasFallidas.includes(claveMarca("documento", item.id))}
                alCambiar={cambiarMarca}
              />
            ))}
          </ul>
        ) : (
          <p class="mt-3 text-body">No hay documentos de salida disponibles.</p>
        )}
      </section>

      <section aria-labelledby="preparacion-titulo" class={`${TARJETA} p-4 sm:p-6`}>
        <div class="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="preparacion-titulo" class="text-heading-small font-semibold text-ink">Aseo y seguridad</h2>
          {preparaciones.length > 0 && (
            <p class="text-label font-medium tabular-nums text-body">
              {preparaciones.filter(({ marcado }) => marcado).length} de {preparaciones.length} marcados
              {textoGuardado("preparacion")}
            </p>
          )}
        </div>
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
                error={marcasFallidas.includes(claveMarca("preparacion", item.id))}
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
