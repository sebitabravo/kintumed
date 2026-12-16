import { TIEMPO_LECTURA_PWA_MS, TIEMPO_MAXIMO_SYNC_MS } from "@/lib/sync/constantes";
import { useEffect, useState } from "preact/hooks";
import { z } from "zod";
import BotonEnviando from "@/components/ui/BotonEnviando";
import { emitirToast } from "@/components/ui/toast";
import { vibrarConfirmacion } from "@/components/ui/vibracion";
import {
  BOTON_PRIMARIO,
  BOTON_SECUNDARIO,
  claseAviso,
  TARJETA,
} from "@/components/ui/clases";
import {
  CODIGOS_CIERRE,
  estadoCierreEnCola,
  etiquetaFaltante,
  faltantesTrasCola,
} from "@/lib/fat/cierre";
import { esquemaResumenCierre } from "@/lib/supabase/cierre";
import type { EventoCola } from "@/lib/sync/cola";
import type { StoreCola } from "@/lib/sync/store-cola";
import { obtenerDispositivoId } from "@/lib/sync/adaptadores/dispositivo-navegador";
import { abrirStoreCola } from "./sync/abrirStoreCola";

interface Props {
  atencionId: string;
  usuarioId: string;
  versionManifiesto: string;
  estadoAtencion: string;
  solicitudEstado: string;
  // null: el servidor no pudo calcular lo que falta; el cierre queda bloqueado hasta recargar.
  faltantes: string[] | null;
}

type Tono = "exito" | "neutro" | "error";
type Aviso = { tono: Tono; texto: string };

const MENSAJE_SIN_COLA =
  "No se pudo abrir la cola local. El cierre se enviará directamente al servidor y necesita señal.";
const MENSAJE_ENVIO_DIRECTO =
  "No se pudo enviar el cierre. Verifique la señal e intente nuevamente.";
const MENSAJE_CIERRE_YA_RESUELTO =
  "La atención ya no admite el cierre. Recargue la ficha para ver su estado actual.";
const MENSAJE_GUARDADO = "No se pudo guardar el cierre en este dispositivo. Intente nuevamente.";
const MENSAJE_SIN_DATOS =
  "No se pudo cargar lo que falta para el cierre. Recargue la ficha para intentarlo nuevamente.";
const MENSAJE_REVISION =
  "El servidor no aceptó el cierre. Revise lo que falta, complételo y vuelva a cerrar la atención.";

// Cuerpo de confirmación de /api/sync; `looseObject` para no descartar campos futuros del backend.
const esquemaRespuestaSync = z.looseObject({
  resultados: z.array(z.looseObject({ estado: z.string().optional() })).optional(),
});

// Ante un cuerpo que no cumple la forma (o no es JSON) no hay estado, y la respuesta se trata
// como envío directo fallido o duplicado no confirmado.
export function estadoPrimerResultado(cuerpo: unknown): string | undefined {
  const parseo = esquemaRespuestaSync.safeParse(cuerpo);
  return parseo.success ? parseo.data.resultados?.[0]?.estado : undefined;
}

type Estado = "registrado" | "pendiente" | "falta" | "sin_datos";

const TEXTO_ESTADO: Record<Estado, string> = {
  registrado: "Registrado",
  pendiente: "Pendiente de sincronizar",
  falta: "Falta",
  sin_datos: "Sin datos",
};
const MENSAJE_REFRESCO = "No se pudo actualizar lo que falta. Se volverá a intentar al sincronizar.";

export default function CierreAtencion({
  atencionId,
  usuarioId,
  versionManifiesto,
  estadoAtencion,
  solicitudEstado,
  faltantes: faltantesIniciales,
}: Props) {
  const [store, setStore] = useState<StoreCola | null>(null);
  const [colaFallida, setColaFallida] = useState(false);
  const [eventos, setEventos] = useState<EventoCola[]>([]);
  const [servidor, setServidor] = useState({ estado: estadoAtencion, faltantes: faltantesIniciales });
  const [confirmando, setConfirmando] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [aviso, setAviso] = useState<Aviso | null>(null);
  const [encolado, setEncolado] = useState(false);
  const [refrescoFallido, setRefrescoFallido] = useState(false);
  const [foco, setFoco] = useState<"confirmar" | "razon" | null>(null);
  // Un solo UUID por intento de cierre directo: si la respuesta se pierde, el reintento responde «duplicado».
  const [directo] = useState<{ evento: { id: string; ocurridoEn: string } | null; ocupado: boolean }>({
    evento: null, ocupado: false,
  });
  // Lo que el servidor ya aceptó sale de la cola antes de que llegue el resumen nuevo: sin esto volvería a «Falta».
  const [aceptados, setAceptados] = useState<EventoCola[]>([]);

  useEffect(() => {
    let activo = true;
    let desuscribir = (): void => undefined;
    let pendientesAntes = -1;
    let lecturaVigente = 0;
    let pendientesVistos: EventoCola[] = [];
    let estadoPrevio = estadoAtencion;

    const refrescar = async (): Promise<void> => {
      try {
        const respuesta = await fetch(`/api/atenciones/${encodeURIComponent(atencionId)}/cierre`, {
          signal: AbortSignal.timeout(TIEMPO_LECTURA_PWA_MS),
        });
        const validado = respuesta.ok ? esquemaResumenCierre.safeParse(await respuesta.json()) : null;
        if (!activo) return;
        if (!validado?.success) {
          setRefrescoFallido(true);
          return;
        }
        setRefrescoFallido(false);
        setServidor(validado.data);
        // Una ficha que cambió a cerrada se recarga: las demás islas leen su estado del servidor.
        if (estadoPrevio !== "cerrada" && validado.data.estado === "cerrada") window.location.reload();
        estadoPrevio = validado.data.estado;
      } catch {
        if (activo) setRefrescoFallido(true);
      }
    };

    abrirStoreCola(usuarioId, versionManifiesto)
      .then((abierto) => {
        if (!activo) return;
        setStore(abierto);
        // Al abrir, la cola ya pudo enviar lo pendiente: el resumen del HTML puede estar viejo.
        void refrescar();
        desuscribir = abierto.suscribirse((estado) => {
          const lectura = ++lecturaVigente;
          // Solo vale la última lectura: una anterior que termina tarde no pisa a la nueva.
          void abierto
            .leerEventos()
            .then((lista) => {
              if (!activo || lectura !== lecturaVigente) return;
              const enCola = new Set(lista.map((evento) => evento.id));
              const enviados = pendientesVistos.filter((evento) => !enCola.has(evento.id));
              pendientesVistos = lista.filter((evento) => evento.estado === "pendiente");
              if (enviados.length > 0) setAceptados((previos) => [...previos, ...enviados]);
              setEventos(lista);
            })
            .catch(() => undefined);
          // La cola terminó de enviar: el servidor es la fuente de lo que ya quedó registrado.
          if (pendientesAntes > 0 && estado.pendientes === 0 && !estado.sincronizando) void refrescar();
          pendientesAntes = estado.pendientes;
        });
      })
      .catch(() => {
        if (activo) setColaFallida(true);
      });

    return () => {
      activo = false;
      desuscribir();
    };
  }, [atencionId, usuarioId, versionManifiesto]);

  useEffect(() => {
    if (foco === "confirmar") document.getElementById("cierre-confirmar")?.focus();
    if (foco === "razon") document.getElementById("cierre-razon")?.focus();
  }, [foco]);

  const cerrada = servidor.estado === "cerrada";
  const suspendida = solicitudEstado === "suspendida";
  const cierre = estadoCierreEnCola(eventos, atencionId);
  const faltantesServidor = servidor.faltantes;
  const faltantesLocales =
    faltantesServidor === null ? null : faltantesTrasCola(faltantesServidor, [...eventos, ...aceptados], atencionId);
  const puedeCerrar =
    (store !== null || colaFallida) &&
    !enviando &&
    !cerrada &&
    !suspendida &&
    cierre !== "pendiente" &&
    !(encolado && cierre === "ninguno") &&
    faltantesLocales !== null &&
    faltantesLocales.length === 0;

  const estadoDe = (codigo: string): Estado => {
    if (faltantesServidor === null) return "sin_datos";
    if (!faltantesServidor.includes(codigo)) return "registrado";
    return faltantesLocales?.includes(codigo) ? "falta" : "pendiente";
  };

  const razon =
    faltantesLocales === null
      ? MENSAJE_SIN_DATOS
      : faltantesLocales.length > 0
        ? faltantesLocales.length === 1
          ? "Falta 1 registro para cerrar la atención."
          : `Faltan ${faltantesLocales.length} registros para cerrar la atención.`
        : cierre === "pendiente"
          ? "El cierre ya está guardado y se enviará con señal."
          : "Todo está guardado. Puede cerrar la atención.";

  // Sin cola local (almacenamiento bloqueado) el cierre viaja directo por el mismo endpoint de sync.
  async function enviarDirecto(): Promise<void> {
    directo.evento ??= { id: crypto.randomUUID(), ocurridoEn: new Date().toISOString() };
    const dispositivoId = obtenerDispositivoId(usuarioId);
    const respuesta = await fetch("/api/sync", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: AbortSignal.timeout(TIEMPO_MAXIMO_SYNC_MS),
      body: JSON.stringify({
        eventos: [
          {
            id: directo.evento.id,
            ...(dispositivoId ? { dispositivoId } : {}),
            usuarioId,
            agregado: "atencion",
            agregadoId: atencionId,
            tipo: "cerrar_atencion",
            ocurridoEn: directo.evento.ocurridoEn,
            datos: {},
          },
        ],
      }),
    });
    const cuerpo = estadoPrimerResultado(await respuesta.json().catch(() => null));
    if (respuesta.status === 409) throw new Error(MENSAJE_CIERRE_YA_RESUELTO);
    if (!respuesta.ok || (cuerpo !== "aceptado" && cuerpo !== "duplicado")) throw new Error(MENSAJE_ENVIO_DIRECTO);
    window.location.reload();
  }

  async function cerrarAtencion(): Promise<void> {
    if ((!store && !colaFallida) || directo.ocupado) return;
    directo.ocupado = true;
    setEnviando(true);
    setAviso(null);
    try {
      if (!store) {
        await enviarDirecto();
        return;
      }
      await store.encolar({ agregado: "atencion", agregadoId: atencionId, tipo: "cerrar_atencion", datos: {} });
      setEncolado(true);
      setConfirmando(false);
      setFoco("razon");
      setAviso({ tono: "neutro", texto: "Cierre guardado en este dispositivo: pendiente de sincronizar." });
      vibrarConfirmacion();
      emitirToast("Cierre guardado en cola local", "info");
    } catch (error) {
      const texto = !store
        ? error instanceof Error && error.message === MENSAJE_CIERRE_YA_RESUELTO
          ? MENSAJE_CIERRE_YA_RESUELTO
          : MENSAJE_ENVIO_DIRECTO
        : MENSAJE_GUARDADO;
      setAviso({ tono: "error", texto });
    } finally {
      directo.ocupado = false;
      setEnviando(false);
    }
  }

  return (
    <section
      aria-labelledby="cierre-titulo"
      aria-busy={enviando || undefined}
      class={`${TARJETA} p-4 sm:p-6`}
      data-testid="cierre-atencion"
    >
      <h2 id="cierre-titulo" class="text-heading-small font-semibold text-ink">
        Cierre de la atención
      </h2>

      {colaFallida && (
        <p role="alert" class={`mt-3 ${claseAviso("error")}`}>
          {MENSAJE_SIN_COLA}
        </p>
      )}

      {cerrada && (
        <p role="status" class={`mt-3 ${claseAviso("exito")}`}>
          La atención está cerrada.
        </p>
      )}

      {!cerrada && suspendida && (
        <p role="status" class={`mt-3 ${claseAviso("neutro")}`}>
          Traslado suspendido: la atención se cierra al registrar «Disponible». No hace falta otro cierre.
        </p>
      )}

      {!cerrada && !suspendida && (
        <>
          <p class="mt-1 text-label text-body">
            Revise el resumen. Si falta algo, complételo y vuelva a intentar el cierre.
          </p>
          <ul aria-label="Resumen para el cierre" class="mt-4 grid sm:grid-cols-2 sm:gap-x-8">
            {CODIGOS_CIERRE.map((codigo) => {
              const estado = estadoDe(codigo);
              return (
                <li
                  key={codigo}
                  data-estado={estado}
                  class="flex min-w-0 items-center justify-between gap-3 border-b border-hairline py-3"
                >
                  <span class="flex min-w-0 items-center gap-2 text-base text-ink">
                    <svg
                      class={`size-5 shrink-0 ${estado === "registrado" ? "text-finished-accent" : "text-muted"}`}
                      viewBox="0 0 20 20"
                      fill="none"
                      stroke="currentColor"
                      aria-hidden="true"
                      focusable="false"
                    >
                      <circle
                        cx="10" cy="10" r="8.5" stroke-width="1.5"
                        stroke-dasharray={estado === "registrado" ? undefined : "3 2.5"}
                      />
                      {estado === "registrado" && (
                        <path
                          d="M6.5 10.3l2.3 2.4 4.7-4.8" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"
                        />
                      )}
                    </svg>
                    <span class="min-w-0 break-words">{etiquetaFaltante(codigo)}</span>
                  </span>
                  <span class="shrink-0 text-label font-medium text-body">{TEXTO_ESTADO[estado]}</span>
                </li>
              );
            })}
          </ul>

          <p
            id="cierre-razon"
            tabIndex={-1}
            class="mt-4 text-base text-body"
            role={faltantesLocales === null ? "alert" : undefined}
            aria-live={faltantesLocales === null ? undefined : "polite"}
          >
            {razon}
          </p>
          {refrescoFallido && (
            <p role="status" class="mt-2 text-label text-body">
              {MENSAJE_REFRESCO}
            </p>
          )}

          {cierre === "en_revision" && (
            <p role="alert" class={`mt-3 ${claseAviso("error")}`}>
              {MENSAJE_REVISION}
            </p>
          )}

          {!confirmando ? (
            <div class="mt-4">
              <button
                id="cierre-cerrar"
                type="button"
                class={`${BOTON_PRIMARIO} boton-bloqueado w-full sm:w-auto`}
                aria-describedby="cierre-razon"
                disabled={!puedeCerrar}
                onClick={() => {
                  setConfirmando(true);
                  setFoco("confirmar");
                }}
              >
                Cerrar atención
              </button>
            </div>
          ) : (
            <div role="group" aria-labelledby="cierre-confirmar" class="mt-4 space-y-3">
              <p id="cierre-confirmar" tabIndex={-1} class="text-base text-ink">
                ¿Desea cerrar la atención? El cierre queda registrado y no se puede deshacer.
              </p>
              <div class="flex flex-wrap gap-3">
                <BotonEnviando
                  id="cierre-confirmar-si"
                  type="button"
                  class={BOTON_PRIMARIO}
                  disabled={!puedeCerrar}
                  enviando={enviando}
                  onClick={cerrarAtencion}
                >
                  <span>{enviando ? "Guardando cierre…" : "Confirmar cierre"}</span>
                </BotonEnviando>
                <button
                  id="cierre-confirmar-no"
                  type="button"
                  class={BOTON_SECUNDARIO}
                  disabled={enviando}
                  onClick={() => {
                    setConfirmando(false);
                    setFoco("razon");
                  }}
                >
                  Volver
                </button>
              </div>
            </div>
          )}

          {!store && !colaFallida && (
            <p role="status" class="mt-3 text-base text-body">
              Abriendo cola local…
            </p>
          )}
          {aviso && (
            <p role={aviso.tono === "error" ? "alert" : "status"} class={`mt-3 ${claseAviso(aviso.tono)}`}>
              {aviso.texto}
            </p>
          )}
        </>
      )}
    </section>
  );
}
