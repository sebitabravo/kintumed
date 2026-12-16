import { useState } from "preact/hooks";
import Spinner from "@/components/ui/Spinner";
import { BOTON_PRIMARIO, CAMPO, ETIQUETA_CAMPO } from "@/components/ui/clases";
import { mensajeErrorSuspension, prepararReprogramacion } from "@/lib/solicitud/suspension-presentacion";
import { esquemaReprogramacion } from "@/lib/solicitud/suspension";

export default function ReprogramarSolicitud({ origenId }: { origenId: string }) {
  const [observacion, setObservacion] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errorObservacion, setErrorObservacion] = useState(false);

  const enviar = async (evento: Event) => {
    evento.preventDefault();
    setError(null);
    setErrorObservacion(false);
    const preparado = prepararReprogramacion(origenId, observacion);
    if (!preparado.ok) {
      setError(mensajeErrorSuspension(preparado.codigo));
      setErrorObservacion(true);
      return;
    }
    setEnviando(true);
    try {
      const respuesta = await fetch("/api/solicitudes/reprogramacion", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(preparado.datos),
      });
      const cuerpo = await respuesta.json().catch(() => null) as { id?: unknown; error?: string } | null;
      if (respuesta.status === 201 && esquemaReprogramacion.shape.origenId.safeParse(cuerpo?.id).success) {
        window.location.assign(`/consola/solicitudes/${encodeURIComponent(String(cuerpo?.id))}`);
        return;
      }
      setError(mensajeErrorSuspension(cuerpo?.error ?? "error_interno"));
    } catch {
      setError(mensajeErrorSuspension("error_interno"));
    } finally {
      setEnviando(false);
    }
  };

  return (
    <form onSubmit={enviar} noValidate aria-busy={enviando || undefined} class="space-y-4">
      <div class="grid gap-1">
        <label for="reprogramacion-observacion" class={ETIQUETA_CAMPO}>
          Observación de la nueva solicitud (opcional)
        </label>
        <textarea
          id="reprogramacion-observacion" rows={3} maxlength={2000} value={observacion} disabled={enviando}
          onInput={(evento) => setObservacion(evento.currentTarget.value)} class={`${CAMPO} py-2`}
          aria-invalid={errorObservacion ? "true" : undefined}
          aria-describedby={errorObservacion ? "reprogramacion-ayuda reprogramacion-error" : "reprogramacion-ayuda"}
        />
        <p id="reprogramacion-ayuda" class="text-base text-body">
          Máximo 2000 caracteres. Use solo datos sintéticos.
        </p>
      </div>
      {error && (
        <p id="reprogramacion-error" role="alert" class="rounded-control border border-alert-accent bg-alert-background p-4 text-base text-ink">
          {error}
        </p>
      )}
      <button type="submit" disabled={enviando} class={BOTON_PRIMARIO}>
        {enviando && <Spinner />}
        <span>{enviando ? "Creando solicitud…" : "Crear solicitud reprogramada"}</span>
      </button>
    </form>
  );
}
