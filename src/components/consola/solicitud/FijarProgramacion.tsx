import { useState } from "preact/hooks";
import Spinner from "@/components/ui/Spinner";
import { BOTON_PRIMARIO, CAMPO, ETIQUETA_CAMPO } from "@/components/ui/clases";
import { aIsoConDesfase, mensajeErrorProgramacion } from "@/lib/solicitud/programacion";
import { codigoErrorCuerpo } from "./cuerpo-error";

interface Props {
  solicitudId: string;
}

// RF-25 / CU-06: una solicitud con clave de cama llega a Programada sin fecha; la operadora la fija antes de despachar.
export default function FijarProgramacion({ solicitudId }: Props) {
  const [valor, setValor] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  const enviar = async (evento: Event): Promise<void> => {
    evento.preventDefault();
    setError(null);
    const programadaPara = aIsoConDesfase(valor);
    if (!programadaPara) {
      setError(mensajeErrorProgramacion(valor.trim() === "" ? "programada_para_requerido" : "programada_para_invalida"));
      return;
    }
    setEnviando(true);
    try {
      const respuesta = await fetch("/api/solicitudes/programacion", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ solicitudId, programadaPara }),
      });
      if (respuesta.status === 200) {
        window.location.reload();
        return;
      }
      const cuerpo = await respuesta.json().catch(() => null);
      setError(mensajeErrorProgramacion(codigoErrorCuerpo(cuerpo) ?? "error_interno"));
    } catch {
      setError(mensajeErrorProgramacion("error_interno"));
    } finally {
      setEnviando(false);
    }
  };

  return (
    <form onSubmit={enviar} noValidate aria-busy={enviando || undefined} class="space-y-4" aria-label="Fijar fecha de programación">
      <div class="grid gap-1 sm:max-w-xs">
        <label for="programacion-fecha" class={ETIQUETA_CAMPO}>
          Fecha y hora de la programación
        </label>
        <input
          id="programacion-fecha"
          type="datetime-local"
          class={CAMPO}
          value={valor}
          disabled={enviando}
          aria-invalid={error ? "true" : undefined}
          aria-describedby={error ? "programacion-error" : undefined}
          onInput={(evento) => setValor(evento.currentTarget.value)}
        />
      </div>
      {error && (
        <p id="programacion-error" role="alert" class="rounded-control border border-alert-accent bg-alert-background p-4 text-base font-medium text-ink">
          {error}
        </p>
      )}
      <button id="programacion-guardar" type="submit" class={BOTON_PRIMARIO} disabled={enviando}>
        {enviando && <Spinner />}
        <span>{enviando ? "Guardando fecha…" : "Fijar fecha"}</span>
      </button>
    </form>
  );
}
