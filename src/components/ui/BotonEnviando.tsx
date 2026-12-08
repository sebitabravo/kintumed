// Primitiva de envío para formularios (hueco de UX declarado en DESIGN.md, Known Gaps: indicador de
// carga). Un formulario que envía algo muestra el estado: el botón pasa a «Enviando…» deshabilitado
// conservando su objetivo de 44 px y su contraste (`disabled:bg-muted` de las clases BOTON_*), la
// barra fina del shell (`.barra-carga`) muestra el avance y el texto secundario accesible
// («Enviando…», aria-live polite) lo anuncia sin cambiar el texto visible final. Sin spinners que
// tapen contenido ni bloqueos que impidan leer lo enviado (Acciones y campos, Tablas e inbox).
import { useEffect } from "preact/hooks";
import type { ComponentChildren } from "preact";
import Spinner from "@/components/ui/Spinner";

interface Props {
  enviando: boolean;
  children: ComponentChildren;
  class?: string;
  type?: "submit" | "button";
  id?: string;
  "aria-describedby"?: string;
  disabled?: boolean;
  onClick?: (evento: Event) => void;
}

// Activa la barra fina del shell (`.barra-carga`, con la misma convención de carga-filtros) y
// devuelve la función de limpieza que la devuelve al reposo; sin barra, no toca nada.
export function activarBarraCarga(documento: Pick<Document, "querySelector">): () => void {
  const barra = documento.querySelector<HTMLElement>("[data-barra-carga]");
  if (!barra) return () => undefined;
  barra.dataset.estado = "cargando";
  return () => {
    barra.dataset.estado = "reposo";
  };
}

export default function BotonEnviando({ enviando, children, class: clase, disabled, ...resto }: Props) {
  useEffect(() => {
    if (enviando) return activarBarraCarga(document);
    return undefined;
  }, [enviando]);

  return (
    <>
      <button {...resto} disabled={disabled || enviando} aria-busy={enviando || undefined} class={clase}>
        {enviando && <Spinner />}
        {children}
      </button>
      {/* La región vive siempre montada para que el cambio de texto sea lo que se anuncia. */}
      <span aria-live="polite" class="sr-only">{enviando ? "Enviando…" : ""}</span>
    </>
  );
}
