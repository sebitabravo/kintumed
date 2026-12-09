import { useEffect, useState } from "preact/hooks";
import { BOTON_SECUNDARIO } from "@/components/ui/clases";

/* Fases del disparo único: alta entra, despacho sale por la ruta y llegada la recorre completa
   (design/hanami/20-celebracion.html). El «reposo» solo vive en CSS: la isla nunca anima por sí misma. */
export type FaseCelebracion = "alta" | "despacho" | "llegada";

/* Props de la isla: celebraciones de hitos confirmados por el servidor. `fase` marca el gesto del disparo;
   sin fase no hay disparo y la escena queda en reposo. `onCerrar` solo es cableable desde otra isla o
   desde quien gestione el estado: Celebracion.astro no puede pasar funciones desde el SSR. */
export interface CelebracionProps {
  /** Muestra o apaga la celebración; apagar limpia el disparo y permite repetirlo en la próxima apertura. */
  visible: boolean;
  /** Texto accesible de la confirmación: nunca depende solo del color del check. */
  titulo: string;
  detalle?: string;
  fase?: FaseCelebracion;
  onCerrar?: () => void;
}

/* Disparo único: la fase se reproduce una vez por apertura; repetirla con la escena abierta no retriggea
   la animación, porque el timing vive en el CSS y data-fase no cambia (T9). */
export function planificarDisparo(
  anterior: FaseCelebracion | null,
  { visible, fase }: { visible: boolean; fase?: FaseCelebracion },
): FaseCelebracion | null {
  if (!visible || !fase) return null;
  return anterior === fase ? anterior : fase;
}

export default function Celebracion({ visible, titulo, detalle, fase, onCerrar }: CelebracionProps) {
  const [disparada, setDisparada] = useState<FaseCelebracion | null>(null);

  useEffect(() => {
    setDisparada(planificarDisparo(disparada, { visible, fase }));
  }, [visible, fase, disparada]);

  if (!visible) return null;

  const enfocarEscena = (elemento: HTMLDivElement | null) => {
    if (!elemento || typeof window === "undefined") return;
    const reducido =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    elemento.scrollIntoView?.({ behavior: reducido ? "auto" : "smooth", block: "nearest" });
  };

  return (
    <div
      ref={enfocarEscena}
      class="bloque bloque-3 flex flex-col gap-3 rounded-surface sombra-suave border border-hairline bg-canvas p-4"
      role="status"
    >
      <div class="flex max-w-full justify-center overflow-hidden">
        <div class="celebracion-escena" data-fase={disparada ?? "reposo"}>
          <svg class="ruta" viewBox="0 0 520 128" aria-hidden="true" focusable="false">
            <path
              class="ruta-banda"
              d="M 52 92 C 165 92, 205 46, 315 46 C 385 46, 415 72, 468 72"
            />
            <path
              class="ruta-linea"
              d="M 52 92 C 165 92, 205 46, 315 46 C 385 46, 415 72, 468 72"
            />
            <circle class="nodo-origen-aro" cx="52" cy="92" r="10" />
            <circle class="nodo-origen" cx="52" cy="92" r="4" />
            <circle class="halo-destino" cx="468" cy="72" r="24" />
            <circle class="nodo-destino" cx="468" cy="72" r="12" />
            <path class="nodo-destino-marca" d="M 468 66 V 78 M 462 72 H 474" />
          </svg>
          <svg class="ambulancia" viewBox="0 0 76 42" aria-hidden="true" focusable="false">
            <rect class="luz-a" x="12" y="2" width="9" height="5" rx="2" />
            <rect class="luz-b" x="24" y="2" width="9" height="5" rx="2" />
            <path class="carroceria" d="M7 8h39v24H4V11a3 3 0 0 1 3-3z" />
            <path class="carroceria" d="M46 14h12.5l9.5 9v9H46z" />
            <path class="ventana" d="M50 18h7l6 6H50z" />
            <path class="simbolo" d="M11 27c6 0 4-10 11-10h10" />
            <circle class="simbolo-nodo" cx="11" cy="27" r="2.5" />
            <path class="simbolo-nodo" d="M33 14l5 3-5 3z" />
            <circle class="rueda" cx="17" cy="33" r="6" />
            <circle class="cubo" cx="17" cy="33" r="2" />
            <circle class="rueda" cx="56" cy="33" r="6" />
            <circle class="cubo" cx="56" cy="33" r="2" />
          </svg>
        </div>
      </div>
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div class="min-w-0 space-y-0.5">
          <p class="flex items-center gap-2 text-base font-semibold text-ink">
            <svg
              class={`check-sutil${disparada ? " activo" : ""}`}
              viewBox="0 0 20 20"
              aria-hidden="true"
              focusable="false"
            >
              <circle cx="10" cy="10" r="8.5" />
              <path d="M6 10.5l2.8 2.8L14.2 7.6" />
            </svg>
            <span>{titulo}</span>
          </p>
          {detalle && <p class="pl-7 text-label text-body">{detalle}</p>}
        </div>
        {onCerrar && (
          <button type="button" class={`${BOTON_SECUNDARIO} shrink-0`} onClick={onCerrar}>
            Cerrar
          </button>
        )}
      </div>
    </div>
  );
}
