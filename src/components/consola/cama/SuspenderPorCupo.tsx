import { useState } from "preact/hooks";
import { z } from "zod";
import Spinner from "@/components/ui/Spinner";
import { ANILLO_FOCO, AVISO_BASE, BOTON_SECUNDARIO } from "@/components/ui/clases";
import { MENSAJES_ERROR_CAMA } from "@/lib/cama/presentacion";

interface Props {
  solicitudId: string;
}

// Cuerpo de error de la API de cama; `looseObject` para no descartar campos futuros del backend.
const esquemaCuerpoError = z.looseObject({ error: z.string().optional() });

// Ante un cuerpo que no cumple la forma (o no es JSON) se cae en el mensaje del error interno.
export function mensajeErrorRespuesta(cuerpo: unknown): string {
  const parseo = esquemaCuerpoError.safeParse(cuerpo);
  const codigo = parseo.success ? parseo.data.error : undefined;
  return MENSAJES_ERROR_CAMA[codigo ?? ""] ?? MENSAJES_ERROR_CAMA.error_interno;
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
      const cuerpo = await respuesta.json().catch(() => null);
      setError(mensajeErrorRespuesta(cuerpo));
    } catch {
      setError(MENSAJES_ERROR_CAMA.error_interno);
    } finally {
      setEnviando(false);
    }
  };

  return (
    <div class="space-y-3" aria-busy={enviando || undefined}>
      {confirmando ? (
        <div role="group" aria-label="Confirmar suspensión por cupo" class="space-y-3">
          <p class="text-base text-ink">Se suspende la solicitud con motivo cupo. Esta acción queda registrada.</p>
          <div class="flex flex-wrap gap-2">
            <button
              type="button"
              data-suspender-cupo-confirmar
              disabled={enviando}
              onClick={confirmar}
              class={`inline-flex min-h-11 select-none touch-manipulation items-center justify-center gap-2
                rounded-pill border border-alert-accent bg-alert-background px-5 text-base font-semibold
                text-ink boton-presion hover:border-brand disabled:cursor-not-allowed disabled:opacity-60
                ${ANILLO_FOCO}`}
            >
              {enviando && <Spinner />}
              <span>{enviando ? "Registrando suspensión…" : "Confirmar suspensión"}</span>
            </button>
            <button
              type="button"
              disabled={enviando}
              onClick={() => {
                setError(null);
                setConfirmando(false);
                queueMicrotask(() => document.querySelector<HTMLElement>("[data-suspender-cupo-abrir]")?.focus());
              }}
              class={BOTON_SECUNDARIO}
            >
              Cancelar
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          data-suspender-cupo-abrir
          onClick={() => {
            setConfirmando(true);
            queueMicrotask(() => document.querySelector<HTMLElement>("[data-suspender-cupo-confirmar]")?.focus());
          }}
          class={BOTON_SECUNDARIO}
        >
          Suspender por cupo
        </button>
      )}
      {error && (
        <p role="alert" data-entrar class={`${AVISO_BASE} border-alert-accent bg-alert-background`}>
          {error}
        </p>
      )}
    </div>
  );
}
