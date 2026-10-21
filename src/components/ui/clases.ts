// Clases compartidas entre páginas Astro e islas Preact. Los valores viven en DESIGN.md y se
// consumen como tokens de `src/styles/global.css`; aquí solo se componen utilidades.

const FOCO = "focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2";

export const BOTON_PRIMARIO =
  `inline-flex min-h-11 items-center justify-center gap-2 rounded-control bg-primary px-4 text-base font-medium
    text-canvas boton-presion hover:bg-primary-strong active:scale-95 active:bg-primary-strong
    disabled:cursor-not-allowed disabled:bg-muted ${FOCO}`;

export const BOTON_SECUNDARIO =
  `inline-flex min-h-11 items-center justify-center gap-2 rounded-control border border-input-border bg-canvas px-4
    text-base font-medium text-ink boton-presion hover:bg-surface-soft active:scale-95
    disabled:cursor-not-allowed disabled:text-muted ${FOCO}`;

export const BOTON_TERCIARIO =
  `inline-flex min-h-11 items-center justify-center gap-2 rounded-control px-3 text-base font-medium text-brand
    boton-presion hover:bg-brand-soft active:scale-95 ${FOCO}`;

export const ENLACE =
  `inline-flex min-h-11 items-center gap-1 rounded-control text-brand underline-offset-4 transition-colors
    hover:underline ${FOCO}`;

export const CAMPO =
  `min-h-11 w-full rounded-control border border-input-border bg-canvas px-3 text-base text-ink
    placeholder-muted ${FOCO}`;

export const ETIQUETA_CAMPO = "text-label font-medium text-body";

export const TARJETA = "rounded-surface border border-hairline bg-canvas";

export const TARJETA_INTERACTIVA =
  `${TARJETA} transition-colors hover:border-brand focus-visible:outline-2 focus-visible:outline-offset-2
    focus-visible:outline-focus`;

export const ANILLO_FOCO = FOCO;

export const AVISO_BASE = "flex items-start gap-3 rounded-control p-4 text-base text-ink";
