import { useState } from "preact/hooks";
import {
  ETIQUETA_ACCION_EVALUACION,
  MENSAJES_ERROR_EVALUACION,
  esFechaPasada,
  mensajeErrorEvaluacion,
  prepararEnvioEvaluacion,
} from "@/lib/solicitud/presentacion";
import type { AccionEvaluacion } from "@/lib/solicitud/evaluacion";

interface MotivoRechazo {
  id: number;
  nombre: string;
  exigeObservacion: boolean;
}

interface Props {
  solicitudId: string;
  acciones: AccionEvaluacion[];
  motivosRechazo: MotivoRechazo[];
}

const ERRORES_ANCLADOS: {
  campo: "accion" | "programadaPara" | "motivoRechazoId" | "servicioNotificado" | "observacion";
  etiqueta: string;
}[] = [
  { campo: "accion", etiqueta: "Acción" },
  { campo: "programadaPara", etiqueta: "Fecha y hora" },
  { campo: "motivoRechazoId", etiqueta: "Motivo del rechazo" },
  { campo: "servicioNotificado", etiqueta: "Servicio solicitante notificado" },
  { campo: "observacion", etiqueta: "Observación" },
];

export default function EvaluacionSolicitud({ solicitudId, acciones, motivosRechazo }: Props) {
  const [accion, setAccion] = useState("");
  const [programadaPara, setProgramadaPara] = useState("");
  const [motivoRechazoId, setMotivoRechazoId] = useState<number | undefined>();
  const [servicioNotificado, setServicioNotificado] = useState(false);
  const [observacion, setObservacion] = useState("");
  const [errores, setErrores] = useState<Record<string, string | undefined>>({});
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const elegirAccion = (opcion: string) => {
    setAccion(opcion);
    setErrores({});
    setMotivoRechazoId(opcion === "rechazar" ? motivoRechazoId : undefined);
    setObservacion(opcion === "rechazar" ? observacion : "");
    setProgramadaPara(opcion === "programar" ? programadaPara : "");
  };

  const enviar = async (evento: Event) => {
    evento.preventDefault();
    setError(null);
    const preparacion = prepararEnvioEvaluacion(
      {
        accion,
        programadaPara,
        motivoRechazoId,
        servicioNotificado,
        exigeObservacion: motivosRechazo.find((motivo) => motivo.id === motivoRechazoId)?.exigeObservacion,
        observacion,
      },
      solicitudId,
    );
    if (preparacion.tipo === "pii") {
      setError(MENSAJES_ERROR_EVALUACION.posible_pii);
      return;
    }
    if (preparacion.tipo === "datos") {
      setErrores(preparacion.errores);
      const primerCampo = ERRORES_ANCLADOS.find((item) => preparacion.errores[item.campo] !== undefined);
      document.getElementById(primerCampo?.campo ?? "")?.focus();
      return;
    }

    setErrores({});
    setEnviando(true);
    try {
      const respuesta = await fetch("/api/solicitudes/evaluacion", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(preparacion.datos),
      });
      if (respuesta.status === 201) {
        window.location.reload();
        return;
      }
      const cuerpo = (await respuesta.json().catch(() => null)) as { error?: string } | null;
      setError(
        mensajeErrorEvaluacion(cuerpo?.error ?? "") ?? MENSAJES_ERROR_EVALUACION.error_interno,
      );
    } catch {
      setError(MENSAJES_ERROR_EVALUACION.error_interno);
    } finally {
      setEnviando(false);
    }
  };

  const resumenErrores = ERRORES_ANCLADOS.filter((item) => errores[item.campo] !== undefined);
  const elegida = acciones.find((item) => item === accion);
  const exigeObservacion =
    elegida === "rechazar" &&
    motivosRechazo.find((motivo) => motivo.id === motivoRechazoId)?.exigeObservacion === true;
  const fechaPasada = elegida === "programar" && esFechaPasada(programadaPara, new Date());

  return (
    <form class="space-y-5" onSubmit={enviar} noValidate>
      {resumenErrores.length > 0 && (
        <div
          role="alert"
          class="space-y-2 rounded-control border border-input-border bg-alert-background p-4 text-base text-ink"
        >
          <p>Corrija los siguientes datos antes de continuar:</p>
          <ul class="list-disc pl-5">
            {resumenErrores.map((item) => (
              <li key={item.campo}>
                <a
                  class="underline focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2"
                  href={`#${item.campo}`}
                >
                  {item.etiqueta}: {errores[item.campo]}
                </a>
              </li>
            ))}
          </ul>
        </div>
      )}

      <fieldset>
        <legend class="block text-base font-medium text-body">Acción</legend>
        <div class="mt-2 space-y-2">
          {acciones.map((opcion, indice) => (
            <label key={opcion} class="flex min-h-11 items-center gap-2 text-base text-ink">
              <input
                id={indice === 0 ? "accion" : `${opcion}-accion`}
                type="radio"
                name="accion"
                value={opcion}
                checked={accion === opcion}
                onChange={() => elegirAccion(opcion)}
                aria-invalid={errores.accion ? "true" : undefined}
                aria-describedby="accion-error"
                class="min-h-5 min-w-5 focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2"
              />
              {ETIQUETA_ACCION_EVALUACION[opcion]}
            </label>
          ))}
        </div>
        <p id="accion-error" class="mt-1 text-base text-ink">{errores.accion}</p>
      </fieldset>

      {elegida === "programar" && (
        <div>
          <label for="programadaPara" class="block text-base font-medium text-body">
            Fecha y hora de la programación
          </label>
          <input
            id="programadaPara"
            type="datetime-local"
            required
            value={programadaPara}
            onInput={(evento) => setProgramadaPara(evento.currentTarget.value)}
            aria-invalid={errores.programadaPara ? "true" : undefined}
            aria-describedby={
              fechaPasada ? "programadaPara-error programadaPara-aviso" : "programadaPara-error"
            }
            class="mt-1 min-h-11 w-full rounded-control border border-input-border bg-canvas px-3
              text-base text-ink focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2"
          />
          {fechaPasada && (
            <p
              id="programadaPara-aviso"
              role="status"
              class="mt-2 rounded-control border border-input-border bg-surface-soft p-3 text-base text-ink"
            >
              La fecha indicada ya pasó. Puede continuar, pero verifique que sea la fecha correcta.
            </p>
          )}
          <p id="programadaPara-error" class="mt-1 text-base text-ink">{errores.programadaPara}</p>
        </div>
      )}

      {elegida === "rechazar" && (
        <div class="space-y-4">
          <div>
            <label for="motivoRechazoId" class="block text-base font-medium text-body">
              Motivo del rechazo
            </label>
            <select
              id="motivoRechazoId"
              required
              value={motivoRechazoId ?? ""}
              onChange={(evento) => {
                const valor = evento.currentTarget.value;
                setMotivoRechazoId(valor === "" ? undefined : Number(valor));
              }}
              aria-invalid={errores.motivoRechazoId ? "true" : undefined}
              aria-describedby="motivoRechazoId-error"
              class="mt-1 min-h-11 w-full rounded-control border border-input-border bg-canvas px-3
                text-base text-ink focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2"
            >
              <option value="">Seleccione un motivo del catálogo</option>
              {motivosRechazo.map((motivo) => (
                <option key={motivo.id} value={motivo.id}>
                  {motivo.nombre}
                </option>
              ))}
            </select>
            <p id="motivoRechazoId-error" class="mt-1 text-base text-ink">
              {errores.motivoRechazoId}
            </p>
          </div>
          <div>
            <label class="flex min-h-11 items-center gap-2 text-base text-ink" for="servicioNotificado">
              <input
                id="servicioNotificado"
                type="checkbox"
                required
                checked={servicioNotificado}
                onChange={(evento) => setServicioNotificado(evento.currentTarget.checked)}
                aria-invalid={errores.servicioNotificado ? "true" : undefined}
                aria-describedby="servicioNotificado-error"
                class="min-h-5 min-w-5 focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2"
              />
              Servicio solicitante notificado
            </label>
            <p id="servicioNotificado-error" class="mt-1 text-base text-ink">
              {errores.servicioNotificado}
            </p>
          </div>
          <div>
            <label for="observacion" class="block text-base font-medium text-body">
              {exigeObservacion
                ? "Observación (obligatoria para este motivo)"
                : "Observación (opcional)"}
            </label>
            <textarea
              id="observacion"
              rows={3}
              maxlength={200}
              required={exigeObservacion}
              value={observacion}
              onInput={(evento) => setObservacion(evento.currentTarget.value)}
              aria-invalid={errores.observacion ? "true" : undefined}
              aria-describedby="observacion-error"
              class="mt-1 min-h-11 w-full rounded-control border border-input-border bg-canvas px-3
                py-2 text-base text-ink focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2"
            />
            <p id="observacion-error" class="mt-1 text-base text-ink">
              {errores.observacion}
            </p>
          </div>
        </div>
      )}

      {error && (
        <p role="alert" class="rounded-control border border-input-border bg-alert-background p-4 text-base text-ink">
          {error}
        </p>
      )}

      <button
        type="submit"
        disabled={enviando}
        class="min-h-11 rounded-control bg-primary px-4 py-2 text-base text-canvas disabled:bg-muted
          disabled:cursor-not-allowed focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2"
      >
        {enviando
          ? "Guardando la evaluación"
          : elegida
            ? ETIQUETA_ACCION_EVALUACION[elegida]
            : "Guardar evaluación"}
      </button>
    </form>
  );
}
