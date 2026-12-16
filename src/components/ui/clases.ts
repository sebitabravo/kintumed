// Clases compartidas entre páginas Astro e islas Preact. Los valores viven en DESIGN.md y se
// consumen como tokens de `src/styles/global.css`; aquí solo se componen utilidades.

const FOCO = "focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2";

export const BOTON_PRIMARIO =
  `inline-flex min-h-11 select-none touch-manipulation items-center justify-center gap-2 rounded-pill bg-primary px-5
    text-base font-semibold text-canvas boton-presion boton-eleva hover:bg-primary-strong
    active:bg-primary-strong disabled:cursor-not-allowed disabled:bg-muted ${FOCO}`;

export const BOTON_SECUNDARIO =
  `inline-flex min-h-11 select-none touch-manipulation items-center justify-center gap-2 rounded-pill border
    border-input-border bg-canvas px-5 text-base font-semibold text-ink boton-presion hover:border-brand
    hover:bg-brand-soft disabled:cursor-not-allowed disabled:text-muted ${FOCO}`;

export const BOTON_TERCIARIO =
  `inline-flex min-h-11 select-none touch-manipulation items-center justify-center gap-2 rounded-pill px-4 text-base
    font-semibold text-brand boton-presion hover:bg-brand-soft hover:text-brand-strong
    pointer-coarse:border pointer-coarse:border-input-border pointer-coarse:bg-canvas ${FOCO}`;

export const ENLACE =
  `inline-flex min-h-11 touch-manipulation items-center gap-1 rounded-pill text-brand-strong underline-offset-4
    transition-colors hover:text-ink hover:underline pointer-coarse:underline ${FOCO}`;

export const CAMPO =
  `min-h-11 w-full rounded-control border border-input-border bg-canvas px-3 text-base text-ink
    placeholder-muted transition-colors hover:border-input-border-hover hover:bg-input-background-hover
    active:border-input-border-pressed active:bg-input-background-pressed ${FOCO}`;

export const ETIQUETA_CAMPO = "text-label font-medium text-body";

export const TARJETA = "rounded-surface sombra-suave border border-hairline bg-canvas";

export const TARJETA_INTERACTIVA =
  `${TARJETA} tarjeta-interactiva focus-visible:outline-2 focus-visible:outline-offset-2
    focus-visible:outline-focus`;

export const ANILLO_FOCO = FOCO;

export const AVISO_BASE =
  `flex items-start gap-3 rounded-surface border p-4 text-base text-ink`;

export function claseAviso(tono: "exito" | "error" | "alerta" | "neutro"): string {
  switch (tono) {
    case "exito":
      return `${AVISO_BASE} border-finished-accent bg-finished-background`;
    case "error":
      return `${AVISO_BASE} border-alert-accent bg-alert-background`;
    case "alerta":
      return `${AVISO_BASE} border-pending-accent bg-pending-background`;
    case "neutro":
      return `${AVISO_BASE} border-hairline bg-surface-soft`;
  }
}

// Píldora informativa (chips de vacíos, etiquetas no interactivas): nunca control pulsable; para
// controles usar los BOTON_*. El grupo neutro vive en fuji (DESIGN.md, Colors).
export const PILDORA =
  "inline-flex min-h-7 items-center gap-1.5 whitespace-nowrap rounded-pill border border-fuji-accent bg-fuji-background px-3 text-label font-semibold text-ink";

// Cifras tabulares explícitas donde la base del documento no aplique (islas, spans sueltos).
export const CIFRAS_TABULARES = "tabular-nums";

// Filas de tabla de 48 px con separador decorativo (DESIGN.md, Tablas e inbox).
export const FILA_TABLA = "h-12 align-middle";
