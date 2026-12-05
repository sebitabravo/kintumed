// Preferencia de descarte del panel «Primeros pasos». Vive solo en el navegador (localStorage) y se
// separa por usuario: no hay estado en el servidor, ni permisos nuevos, ni escrituras de datos.

export interface AlmacenPanel {
  getItem(clave: string): string | null;
  setItem(clave: string, valor: string): void;
  removeItem(clave: string): void;
}

// El atributo hidden del DOM admite "until-found" además del booleano: por eso el tipo es más amplio.
export interface Ocultable {
  hidden: boolean | string;
}

export interface Enfocable {
  focus(): void;
}

export interface Pulsable {
  addEventListener(tipo: "click", oyente: () => void): void;
}

export interface ElementosPanel {
  panel: Ocultable;
  ocultar: Pulsable;
  reabrir: Pulsable & Enfocable & Ocultable;
  titulo: Enfocable;
}

export const VALOR_OCULTO = "oculto";

export function claveOcultoPrimerosPasos(usuarioId: string): string {
  if (!usuarioId.trim()) throw new Error("El panel necesita el id del usuario para su clave");
  return `kintumed.primerosPasos.${usuarioId}`;
}

const ALMACEN_SIN_EFECTO: AlmacenPanel = {
  getItem: () => null,
  setItem: () => undefined,
  removeItem: () => undefined,
};

// Leer window.localStorage ya puede lanzar con el almacenamiento bloqueado.
export function almacenDelNavegador(): AlmacenPanel {
  try {
    return globalThis.localStorage ?? ALMACEN_SIN_EFECTO;
  } catch {
    return ALMACEN_SIN_EFECTO;
  }
}

// Con el almacenamiento bloqueado (modo privado, cookies rechazadas) el panel queda visible: es el valor seguro.
export function estaOculto(almacen: AlmacenPanel, clave: string): boolean {
  try {
    return almacen.getItem(clave) === VALOR_OCULTO;
  } catch {
    return false;
  }
}

// Si el almacenamiento falla, el descarte dura solo hasta la siguiente carga de la página.
export function guardarOculto(almacen: AlmacenPanel, clave: string, oculto: boolean): void {
  try {
    if (oculto) almacen.setItem(clave, VALOR_OCULTO);
    else almacen.removeItem(clave);
  } catch {
    return;
  }
}

export function aplicarEstado(elementos: ElementosPanel, oculto: boolean): void {
  elementos.panel.hidden = oculto;
  elementos.reabrir.hidden = !oculto;
}

// El foco se mueve a un control visible: el que se oculta no puede conservarlo.
export function conectarPrimerosPasos(elementos: ElementosPanel, almacen: AlmacenPanel, clave: string): void {
  aplicarEstado(elementos, estaOculto(almacen, clave));

  elementos.ocultar.addEventListener("click", () => {
    guardarOculto(almacen, clave, true);
    aplicarEstado(elementos, true);
    elementos.reabrir.focus();
  });

  elementos.reabrir.addEventListener("click", () => {
    guardarOculto(almacen, clave, false);
    aplicarEstado(elementos, false);
    elementos.titulo.focus();
  });
}
