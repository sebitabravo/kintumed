import { useState } from "preact/hooks";
import Spinner from "@/components/ui/Spinner";
import { BOTON_PRIMARIO, CAMPO, ETIQUETA_CAMPO } from "@/components/ui/clases";
import { mensajeErrorSuspension, prepararSuspension } from "@/lib/solicitud/suspension-presentacion";
import { codigoErrorCuerpo } from "./cuerpo-error";

interface Props {
  solicitudId: string;
  motivos: { id: number; nombre: string }[];
}

export default function SuspensionSolicitud({ solicitudId, motivos }: Props) {
  const [motivo, setMotivo] = useState<number | undefined>();
  const [observacion, setObservacion] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errorObservacion, setErrorObservacion] = useState(false);

  const enviar = async (evento: Event) => {
    evento.preventDefault();
    setError(null);
    setErrorObservacion(false);
    const preparado = prepararSuspension(solicitudId, motivo, observacion);
    if (!preparado.ok) {
      setError(mensajeErrorSuspension(preparado.codigo));
      setErrorObservacion(preparado.codigo === "posible_pii" || preparado.codigo === "observacion_invalida");
      return;
    }
    setEnviando(true);
    try {
      const respuesta = await fetch("/api/solicitudes/suspension", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(preparado.datos),
      });
      if (respuesta.status === 200) {
        window.location.reload();
        return;
      }
      const cuerpo = await respuesta.json().catch(() => null);
      setError(mensajeErrorSuspension(codigoErrorCuerpo(cuerpo) ?? "error_interno"));
    } catch {
      setError(mensajeErrorSuspension("error_interno"));
    } finally {
      setEnviando(false);
    }
  };

  return (
    <form onSubmit={enviar} noValidate aria-busy={enviando || undefined} class="space-y-4">
      <div class="grid gap-1">
        <label for="suspension-motivo" class={ETIQUETA_CAMPO}>Motivo de la suspensión</label>
        <select
          id="suspension-motivo" required value={motivo ?? ""} disabled={enviando} class={CAMPO}
          aria-describedby="suspension-motivo-ayuda"
          onChange={(evento) => setMotivo(evento.currentTarget.value ? Number(evento.currentTarget.value) : undefined)}
        >
          <option value="">Seleccione un motivo</option>
          {motivos.map((item) => <option key={item.id} value={item.id}>{item.nombre}</option>)}
        </select>
        <p id="suspension-motivo-ayuda" class="text-base text-body">
          {motivos.length === 0 ? "No hay motivos disponibles. Recargue la página." :
            motivo === undefined ? "Seleccione un motivo para habilitar la suspensión." : "Motivo seleccionado."}
        </p>
      </div>
      <div class="grid gap-1">
        <label for="suspension-observacion" class={ETIQUETA_CAMPO}>Observación (opcional)</label>
        <textarea
          id="suspension-observacion" rows={3} maxlength={300} value={observacion} disabled={enviando}
          onInput={(evento) => setObservacion(evento.currentTarget.value)} class={`${CAMPO} py-2`}
          aria-invalid={errorObservacion ? "true" : undefined}
          aria-describedby={errorObservacion
            ? "suspension-observacion-ayuda suspension-error" : "suspension-observacion-ayuda"}
        />
        <p id="suspension-observacion-ayuda" class="text-base text-body">
          Máximo 300 caracteres. Use solo datos sintéticos.
        </p>
      </div>
      {error && (
        <p id="suspension-error" role="alert" class="rounded-control border border-alert-accent bg-alert-background p-4 text-base text-ink">
          {error}
        </p>
      )}
      <button
        type="submit" disabled={motivo === undefined || enviando} aria-describedby="suspension-motivo-ayuda"
        class={BOTON_PRIMARIO}
      >
        {enviando && <Spinner />}
        <span>{enviando ? "Suspendiendo traslado…" : "Suspender traslado"}</span>
      </button>
    </form>
  );
}
