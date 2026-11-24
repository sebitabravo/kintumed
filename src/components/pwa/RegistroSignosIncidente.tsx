import { useEffect, useState } from "preact/hooks";
import Spinner from "@/components/ui/Spinner";
import {
  ANILLO_FOCO,
  AVISO_BASE,
  BOTON_PRIMARIO,
  CAMPO,
  ETIQUETA_CAMPO,
  TARJETA,
} from "@/components/ui/clases";
import {
  construirControlSignos,
  construirIncidente,
  enControl,
  enRuta,
  type ErroresCampo,
} from "@/lib/fat/registro-campo";
import type { StoreCola } from "@/lib/sync/store-cola";
import type { TipoIncidente } from "@/lib/supabase/incidentes";
import { abrirStoreCola } from "./sync/abrirStoreCola";

interface Props {
  atencionId: string;
  usuarioId: string;
  versionManifiesto: string;
  estadoAtencion: string;
  tipos: TipoIncidente[] | null;
}

type Aviso = { tono: "exito" | "error"; texto: string };

const MENSAJE_FUERA_DE_RUTA =
  "Los controles y los incidentes se registran mientras el móvil va en ruta.";
const MENSAJE_SOLO_CONTROL =
  "Los incidentes se registran mientras el móvil va en ruta. El control de signos se puede completar hasta el cierre.";
const MENSAJE_SIN_COLA =
  "No se pudo abrir la cola local; los eventos no se pueden guardar en este dispositivo.";
const MENSAJE_GUARDADO = "No se pudo guardar el registro en este dispositivo. Intente nuevamente.";
const MENSAJE_CATALOGO_FALLIDO =
  "No se pudo cargar el catálogo de incidentes. Recargue la ficha para intentarlo nuevamente.";

// `type="text"` con `inputMode`: el `type="number"` no acepta la coma decimal chilena.
const CAMPOS_CONTROL = [
  { campo: "fc", etiqueta: "Frecuencia cardíaca (lpm)", modo: "numeric" },
  { campo: "sat", etiqueta: "Saturación SAT (%)", modo: "numeric" },
  { campo: "glasgow", etiqueta: "Glasgow (3 a 15)", modo: "numeric" },
  { campo: "paSistolica", etiqueta: "Presión sistólica (mmHg)", modo: "numeric" },
  { campo: "paDiastolica", etiqueta: "Presión diastólica (mmHg)", modo: "numeric" },
  { campo: "fr", etiqueta: "Frecuencia respiratoria (por minuto)", modo: "numeric" },
  { campo: "hgt", etiqueta: "HGT (mg/dL)", modo: "numeric" },
  { campo: "temperatura", etiqueta: "Temperatura (°C)", modo: "decimal" },
] as const;

const rolAviso = (tono: Aviso["tono"]): "alert" | "status" => (tono === "error" ? "alert" : "status");

const claseAviso = (tono: Aviso["tono"]): string =>
  `${AVISO_BASE} ${tono === "exito" ? "bg-finished-background" : "bg-alert-background"}`;

export default function RegistroSignosIncidente({
  atencionId,
  usuarioId,
  versionManifiesto,
  estadoAtencion,
  tipos,
}: Props) {
  const [store, setStore] = useState<StoreCola | null>(null);
  const [colaFallida, setColaFallida] = useState(false);

  const [valoresControl, setValoresControl] = useState<Record<string, string>>({});
  const [erroresControl, setErroresControl] = useState<ErroresCampo>({});
  const [avisoControl, setAvisoControl] = useState<Aviso | null>(null);
  const [enviandoControl, setEnviandoControl] = useState(false);

  const [tipoIncidente, setTipoIncidente] = useState("");
  const [impideContinuar, setImpideContinuar] = useState(false);
  const [descripcionIncidente, setDescripcionIncidente] = useState("");
  const [erroresIncidente, setErroresIncidente] = useState<ErroresCampo>({});
  const [avisoIncidente, setAvisoIncidente] = useState<Aviso | null>(null);
  const [enviandoIncidente, setEnviandoIncidente] = useState(false);

  const habilitado = enRuta(estadoAtencion);
  const habilitadoControl = enControl(estadoAtencion);
  const sinCatalogo = tipos !== null && tipos.length === 0;
  const puedeEnviar = habilitado && store !== null;
  const puedeEnviarControl = habilitadoControl && store !== null;

  useEffect(() => {
    let activo = true;
    abrirStoreCola(usuarioId, versionManifiesto)
      .then((nuevo) => {
        if (activo) setStore(nuevo);
      })
      .catch(() => {
        if (activo) setColaFallida(true);
      });
    return () => {
      activo = false;
    };
  }, [usuarioId, versionManifiesto]);

  // Foco al primer error, sin depender de que el elemento exista antes del render.
  useEffect(() => {
    const primero = Object.keys(erroresControl)[0];
    if (primero) document.getElementById(`control-${primero}`)?.focus();
  }, [erroresControl]);

  useEffect(() => {
    const primero = Object.keys(erroresIncidente)[0];
    if (primero) document.getElementById(`incidente-${primero}`)?.focus();
  }, [erroresIncidente]);

  async function encolar(tipo: string, datos: Record<string, unknown>): Promise<void> {
    if (!store) throw new Error("cola_no_disponible");
    await store.encolar({ agregado: "atencion", agregadoId: atencionId, tipo, datos });
  }

  async function registrarControl(evento: Event) {
    evento.preventDefault();
    const resultado = construirControlSignos(valoresControl);
    if (!resultado.ok) {
      setAvisoControl(null);
      setErroresControl(resultado.errores);
      return;
    }
    setErroresControl({});
    setAvisoControl(null);
    setEnviandoControl(true);
    try {
      await encolar("control_signos", resultado.datos);
      setValoresControl({});
      setAvisoControl({
        tono: "exito",
        texto: "Control registrado en este dispositivo: pendiente de sincronizar.",
      });
    } catch {
      setAvisoControl({ tono: "error", texto: MENSAJE_GUARDADO });
    } finally {
      setEnviandoControl(false);
    }
  }

  async function registrarIncidente(evento: Event) {
    evento.preventDefault();
    const resultado = construirIncidente({
      tipoIncidenteId: tipoIncidente,
      impideContinuar,
      descripcion: descripcionIncidente,
    });
    if (!resultado.ok) {
      setAvisoIncidente(null);
      setErroresIncidente(resultado.errores);
      return;
    }
    setErroresIncidente({});
    setAvisoIncidente(null);
    setEnviandoIncidente(true);
    try {
      await encolar("incidente", resultado.datos);
      setTipoIncidente("");
      setImpideContinuar(false);
      setDescripcionIncidente("");
      setAvisoIncidente({
        tono: "exito",
        texto: "Incidente registrado en este dispositivo: pendiente de sincronizar.",
      });
    } catch {
      setAvisoIncidente({ tono: "error", texto: MENSAJE_GUARDADO });
    } finally {
      setEnviandoIncidente(false);
    }
  }

  return (
    <div class="space-y-6">
      {!habilitado && (
        <p role="status" class={claseAviso("exito")}>
          {habilitadoControl ? MENSAJE_SOLO_CONTROL : MENSAJE_FUERA_DE_RUTA}
        </p>
      )}
      {colaFallida && (
        <p role="alert" class={claseAviso("error")}>
          {MENSAJE_SIN_COLA}
        </p>
      )}

      <section aria-labelledby="control-titulo" class={`${TARJETA} p-4 sm:p-6`}>
        <h2 id="control-titulo" class="text-heading-small font-semibold text-ink">
          Control de signos
        </h2>
        <form class="mt-4 grid gap-4 sm:grid-cols-2" onSubmit={registrarControl} noValidate>
          {CAMPOS_CONTROL.map(({ campo, etiqueta, modo }) => (
            <div class="min-w-0 space-y-1" key={campo}>
              <label for={`control-${campo}`} class={ETIQUETA_CAMPO}>
                {etiqueta}
              </label>
              <input
                id={`control-${campo}`}
                name={campo}
                type="text"
                inputMode={modo}
                autoComplete="off"
                class={CAMPO}
                disabled={!puedeEnviarControl || enviandoControl}
                value={valoresControl[campo] ?? ""}
                onInput={(e) =>
                  setValoresControl({ ...valoresControl, [campo]: e.currentTarget.value })
                }
                aria-invalid={erroresControl[campo] ? "true" : undefined}
                aria-describedby={erroresControl[campo] ? `error-control-${campo}` : undefined}
              />
              {erroresControl[campo] && (
                <p id={`error-control-${campo}`} role="alert" class="text-base font-medium text-ink">
                  {erroresControl[campo]}
                </p>
              )}
            </div>
          ))}

          {erroresControl.general && (
            <p id="control-general" role="alert" tabIndex={-1} class="sm:col-span-2 text-base font-medium text-ink">
              {erroresControl.general}
            </p>
          )}

          <div class="sm:col-span-2">
            <button type="submit" class={BOTON_PRIMARIO} disabled={!puedeEnviarControl || enviandoControl}>
              {enviandoControl && <Spinner />}
              <span>{enviandoControl ? "Registrando control…" : "Registrar control"}</span>
            </button>
          </div>

          {!store && !colaFallida && habilitadoControl && (
            <p role="status" class="sm:col-span-2 text-base text-body">
              Abriendo cola local…
            </p>
          )}
          {avisoControl && (
            <p role={rolAviso(avisoControl.tono)} class={`sm:col-span-2 ${claseAviso(avisoControl.tono)}`}>
              {avisoControl.texto}
            </p>
          )}
        </form>
      </section>

      <section aria-labelledby="incidente-titulo" class={`${TARJETA} p-4 sm:p-6`}>
        <h2 id="incidente-titulo" class="text-heading-small font-semibold text-ink">
          Incidente en ruta
        </h2>
        {tipos === null && (
          <p role="alert" class={`mt-4 ${claseAviso("error")}`}>
            {MENSAJE_CATALOGO_FALLIDO}
          </p>
        )}
        {sinCatalogo && (
          <p role="status" class="mt-4 text-base text-body">
            No hay tipos de incidente en el catálogo. Consulte con la operadora.
          </p>
        )}
        <form class="mt-4 grid gap-4 sm:grid-cols-2" onSubmit={registrarIncidente} noValidate>
          <div class="min-w-0 space-y-1 sm:col-span-2">
            <label for="incidente-tipoIncidenteId" class={ETIQUETA_CAMPO}>
              Tipo de incidente
            </label>
            <select
              id="incidente-tipoIncidenteId"
              name="tipoIncidenteId"
              class={CAMPO}
              disabled={!puedeEnviar || enviandoIncidente || tipos === null || sinCatalogo}
              value={tipoIncidente}
              onChange={(e) => setTipoIncidente(e.currentTarget.value)}
              aria-invalid={erroresIncidente.tipoIncidenteId ? "true" : undefined}
              aria-describedby={
                erroresIncidente.tipoIncidenteId ? "error-incidente-tipoIncidenteId" : undefined
              }
            >
              <option value="">Seleccione un tipo</option>
              {(tipos ?? []).map((tipo) => (
                <option value={String(tipo.id)} key={tipo.id}>
                  {tipo.nombre}
                </option>
              ))}
            </select>
            {erroresIncidente.tipoIncidenteId && (
              <p id="error-incidente-tipoIncidenteId" role="alert" class="text-base font-medium text-ink">
                {erroresIncidente.tipoIncidenteId}
              </p>
            )}
          </div>

          <div class="min-w-0 space-y-1 sm:col-span-2">
            <label for="incidente-descripcion" class={ETIQUETA_CAMPO}>
              Descripción del incidente
            </label>
            <textarea
              id="incidente-descripcion"
              name="descripcion"
              rows={3}
              autoComplete="off"
              class={`${CAMPO} py-2`}
              disabled={!puedeEnviar || enviandoIncidente || tipos === null || sinCatalogo}
              value={descripcionIncidente}
              onInput={(e) => setDescripcionIncidente(e.currentTarget.value)}
              aria-invalid={erroresIncidente.descripcion ? "true" : undefined}
              aria-describedby={
                erroresIncidente.descripcion ? "error-incidente-descripcion" : "ayuda-incidente-descripcion"
              }
            />
            <p id="ayuda-incidente-descripcion" class="text-label text-body">
              Máximo 200 caracteres, sin contar espacios al inicio y al final.
              Use solo datos sintéticos: sin RUN ni nombres de personas.
            </p>
            {erroresIncidente.descripcion && (
              <p id="error-incidente-descripcion" role="alert" class="text-base font-medium text-ink">
                {erroresIncidente.descripcion}
              </p>
            )}
          </div>

          <label class="sm:col-span-2 flex min-h-11 items-center gap-3 text-base text-ink">
            <input
              id="incidente-impideContinuar"
              name="impideContinuar"
              type="checkbox"
              class={`h-5 w-5 ${ANILLO_FOCO}`}
              disabled={!puedeEnviar || enviandoIncidente || tipos === null || sinCatalogo}
              checked={impideContinuar}
              onChange={(e) => setImpideContinuar(e.currentTarget.checked)}
            />
            El incidente impide continuar el traslado
          </label>

          <div class="sm:col-span-2">
            <button
              type="submit"
              class={BOTON_PRIMARIO}
              disabled={!puedeEnviar || enviandoIncidente || tipos === null || sinCatalogo}
            >
              {enviandoIncidente && <Spinner />}
              <span>{enviandoIncidente ? "Registrando incidente…" : "Registrar incidente"}</span>
            </button>
          </div>

          {avisoIncidente && (
            <p role={rolAviso(avisoIncidente.tono)} class={`sm:col-span-2 ${claseAviso(avisoIncidente.tono)}`}>
              {avisoIncidente.texto}
            </p>
          )}
        </form>
      </section>
    </div>
  );
}
