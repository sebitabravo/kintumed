export type ElementoOcultable = {
  hidden: boolean;
};

export type BotonEnvio = {
  disabled: boolean;
  textContent: string | null;
  dataset: { loadingText?: string };
  hasAttribute?: (nombre: string) => boolean;
  querySelector?: (selector: string) => ElementoOcultable | null;
};

export function marcarEnvio(boton: BotonEnvio): void {
  // Evita que el formulario se envíe dos veces.
  boton.disabled = true;
  const spinner = boton.querySelector?.("[data-spinner-envio]");
  const texto = boton.querySelector?.("[data-texto-envio]");
  if (spinner && texto) {
    texto.hidden = true;
    spinner.hidden = false;
    return;
  }
  const textoCarga = boton.dataset.loadingText;
  if (textoCarga !== undefined) boton.textContent = textoCarga;
}

export function restaurarEnvio(boton: BotonEnvio): void {
  if (!boton.hasAttribute?.("disabled")) boton.disabled = false;
  const spinner = boton.querySelector?.("[data-spinner-envio]");
  const texto = boton.querySelector?.("[data-texto-envio]");
  if (spinner && texto) {
    spinner.hidden = true;
    texto.hidden = false;
  }
}
