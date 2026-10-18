import { useState } from "preact/hooks";
import { MENSAJES_ERROR_CAMA } from "@/lib/cama/presentacion";

interface Props {
  solicitudId: string;
}

export default function SuspenderPorCupo({ solicitudId }: Props) {
  const [confirmando, setConfirmando] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const confirmar = async () => {
    setError(null);
    setEnviando(true);
    try {
      const respuesta = await fetch("/api/suspensiones-cama", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ solicitudId }),
      });
      if (respuesta.status === 201) {
        window.location.reload();
        return;
      }
      const cuerpo = await respuesta.json().catch(() => null) as { error?: string } | null;
      setError(MENSAJES_ERROR_CAMA[cuerpo?.error ?? ""] ?? MENSAJES_ERROR_CAMA.error_interno);
    } catch {
      setError(MENSAJES_ERROR_CAMA.error_interno);
    } finally {
      setEnviando(false);
    }
  };

  return (
    <section class="space-y-3">
      {confirmando ? (
        <div class="space-y-3">
          <p class="text-base text-ink">Se suspende la solicitud con motivo cupo. Esta acción queda registrada.</p>
          <div class="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={enviando}
              onClick={confirmar}
              class="min-h-11 rounded-control bg-primary px-4 py-2 text-base text-canvas disabled:bg-muted
                disabled:cursor-not-allowed focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2"
            >
              {enviando ? "Registrando suspensión" : "Confirmar suspensión"}
            </button>
            <button
              type="button"
              disabled={enviando}
              onClick={() => {
                setError(null);
                setConfirmando(false);
              }}
              class="min-h-11 rounded-control border border-input-border bg-surface-soft px-4 py-2
                text-base text-ink focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2"
            >
              Cancelar
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setConfirmando(true)}
          class="min-h-11 rounded-control border border-input-border bg-surface-soft px-4 py-2
            text-base text-ink focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2"
        >
          Suspender por cupo
        </button>
      )}
      {error && (
        <p role="alert" class="rounded-control border border-input-border bg-alert-background p-4 text-base text-ink">
          {error}
        </p>
      )}
    </section>
  );
}
