export type ElementoOcultable = {
  hidden: boolean;
};

export type BotonEnvio = {
  disabled: boolean;
  textContent: string | null;
  dataset: { loadingText?: string; envioBloqueado?: string };
  hasAttribute?: (nombre: string) => boolean;
  querySelector?: (selector: string) => ElementoOcultable | null;
};

export function marcarEnvio(boton: BotonEnvio): void {
  // Evita que el formulario se envíe dos veces y distingue los botones que ya venían deshabilitados en el HTML.
  if (!boton.disabled) {
    boton.dataset.envioBloqueado = "1";
    boton.disabled = true;
  }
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
  // En navegadores reales `boton.disabled = true` refleja el atributo `disabled`; restaurar solo si lo bloqueó marcarEnvio
  // o si el botón no venía deshabilitado desde el HTML.
  if (boton.dataset.envioBloqueado === "1") {
    boton.disabled = false;
    delete boton.dataset.envioBloqueado;
  } else if (!boton.hasAttribute?.("disabled")) {
    boton.disabled = false;
  }
  const spinner = boton.querySelector?.("[data-spinner-envio]");
  const texto = boton.querySelector?.("[data-texto-envio]");
  if (spinner && texto) {
    spinner.hidden = true;
    texto.hidden = false;
  }
}
