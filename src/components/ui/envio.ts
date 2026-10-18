export type BotonEnvio = {
  disabled: boolean;
  textContent: string | null;
  dataset: { loadingText?: string };
};

export function marcarEnvio(boton: BotonEnvio): void {
  // Evita que el formulario se envíe dos veces.
  boton.disabled = true;
  const textoCarga = boton.dataset.loadingText;
  if (textoCarga !== undefined) boton.textContent = textoCarga;
}
