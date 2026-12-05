import { afterEach, describe, expect, it, vi } from "vitest";
import {
  aplicarEstado,
  almacenDelNavegador,
  claveOcultoPrimerosPasos,
  conectarPrimerosPasos,
  estaOculto,
  guardarOculto,
  VALOR_OCULTO,
  type AlmacenPanel,
  type ElementosPanel,
} from "./primeros-pasos-estado";

const almacenMemoria = (): AlmacenPanel & { datos: Map<string, string> } => {
  const datos = new Map<string, string>();
  return {
    datos,
    getItem: (clave) => datos.get(clave) ?? null,
    setItem: (clave, valor) => {
      datos.set(clave, valor);
    },
    removeItem: (clave) => {
      datos.delete(clave);
    },
  };
};

const almacenBloqueado: AlmacenPanel = {
  getItem: () => {
    throw new Error("SecurityError: almacenamiento bloqueado");
  },
  setItem: () => {
    throw new Error("QuotaExceededError");
  },
  removeItem: () => {
    throw new Error("SecurityError");
  },
};

const botonFalso = () => {
  const oyentes: Array<() => void> = [];
  return {
    hidden: false,
    enfoques: 0,
    addEventListener: (_tipo: "click", oyente: () => void) => {
      oyentes.push(oyente);
    },
    focus() {
      this.enfoques += 1;
    },
    pulsar() {
      oyentes.forEach((oyente) => oyente());
    },
  };
};

const panelFalso = () => {
  const ocultar = botonFalso();
  const reabrir = botonFalso();
  const titulo = { enfoques: 0, focus() { this.enfoques += 1; } };
  const panel = { hidden: false };
  const elementos: ElementosPanel = { panel, ocultar, reabrir, titulo };
  return { elementos, panel, ocultar, reabrir, titulo };
};

describe("claveOcultoPrimerosPasos", () => {
  it("separa la preferencia de cada usuario en su propia clave", () => {
    expect(claveOcultoPrimerosPasos("usuario-a")).not.toBe(claveOcultoPrimerosPasos("usuario-b"));
  });

  it("rechaza un identificador vacío para no compartir una clave entre usuarios", () => {
    expect(() => claveOcultoPrimerosPasos("")).toThrow();
  });
});

describe("estaOculto y guardarOculto", () => {
  const clave = claveOcultoPrimerosPasos("usuario-a");

  it("muestra el panel cuando no hay preferencia guardada", () => {
    expect(estaOculto(almacenMemoria(), clave)).toBe(false);
  });

  it("recuerda el descarte solo en el almacenamiento recibido", () => {
    const almacen = almacenMemoria();
    guardarOculto(almacen, clave, true);

    expect(estaOculto(almacen, clave)).toBe(true);
    expect(almacen.datos.get(clave)).toBe(VALOR_OCULTO);
  });

  it("al reabrir borra la preferencia en vez de dejar un valor residual", () => {
    const almacen = almacenMemoria();
    guardarOculto(almacen, clave, true);
    guardarOculto(almacen, clave, false);

    expect(almacen.datos.has(clave)).toBe(false);
  });

  it("con almacenamiento bloqueado lee como visible y no lanza error", () => {
    expect(estaOculto(almacenBloqueado, clave)).toBe(false);
    expect(() => guardarOculto(almacenBloqueado, clave, true)).not.toThrow();
  });
});

describe("almacenDelNavegador", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("devuelve un almacén sin efecto cuando el navegador bloquea localStorage", () => {
    vi.stubGlobal("localStorage", undefined);
    const almacen = almacenDelNavegador();

    expect(almacen.getItem("cualquiera")).toBeNull();
    expect(() => almacen.setItem("cualquiera", VALOR_OCULTO)).not.toThrow();
  });
});

describe("aplicarEstado", () => {
  it("oculta el panel y ofrece reabrirlo cuando el panel está descartado", () => {
    const { elementos, panel, reabrir } = panelFalso();
    aplicarEstado(elementos, true);

    expect(panel.hidden).toBe(true);
    expect(reabrir.hidden).toBe(false);
  });
});

describe("conectarPrimerosPasos", () => {
  it("aplica un descarte previo del navegador al conectar", () => {
    const almacen = almacenMemoria();
    const clave = claveOcultoPrimerosPasos("usuario-a");
    guardarOculto(almacen, clave, true);
    const { elementos, panel, reabrir } = panelFalso();

    conectarPrimerosPasos(elementos, almacen, clave);

    expect(panel.hidden).toBe(true);
    expect(reabrir.hidden).toBe(false);
  });

  it("al ocultar guarda la preferencia y mueve el foco a reabrir", () => {
    const almacen = almacenMemoria();
    const clave = claveOcultoPrimerosPasos("usuario-a");
    const { elementos, panel, ocultar, reabrir } = panelFalso();
    conectarPrimerosPasos(elementos, almacen, clave);

    ocultar.pulsar();

    expect(almacen.datos.get(clave)).toBe(VALOR_OCULTO);
    expect(panel.hidden).toBe(true);
    expect(reabrir.hidden).toBe(false);
    expect(reabrir.enfoques).toBe(1);
  });

  it("al reabrir borra la preferencia y mueve el foco al título del panel", () => {
    const almacen = almacenMemoria();
    const clave = claveOcultoPrimerosPasos("usuario-a");
    const { elementos, panel, ocultar, reabrir, titulo } = panelFalso();
    conectarPrimerosPasos(elementos, almacen, clave);
    ocultar.pulsar();

    reabrir.pulsar();

    expect(almacen.datos.has(clave)).toBe(false);
    expect(panel.hidden).toBe(false);
    expect(reabrir.hidden).toBe(true);
    expect(titulo.enfoques).toBe(1);
  });

  it("con almacenamiento bloqueado ocultar sigue funcionando durante la sesión", () => {
    const clave = claveOcultoPrimerosPasos("usuario-a");
    const { elementos, panel, ocultar } = panelFalso();
    conectarPrimerosPasos(elementos, almacenBloqueado, clave);

    expect(() => ocultar.pulsar()).not.toThrow();
    expect(panel.hidden).toBe(true);
  });

  it("ocultar y reabrir no usan la red", () => {
    const fetchEspia = vi.fn();
    vi.stubGlobal("fetch", fetchEspia);
    const almacen = almacenMemoria();
    const clave = claveOcultoPrimerosPasos("usuario-a");
    const { elementos, ocultar, reabrir } = panelFalso();
    conectarPrimerosPasos(elementos, almacen, clave);

    ocultar.pulsar();
    reabrir.pulsar();

    expect(fetchEspia).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it("el descarte de un usuario no oculta el panel de otro en el mismo navegador", () => {
    const almacen = almacenMemoria();
    const claveA = claveOcultoPrimerosPasos("usuario-a");
    const claveB = claveOcultoPrimerosPasos("usuario-b");
    const primero = panelFalso();
    conectarPrimerosPasos(primero.elementos, almacen, claveA);
    primero.ocultar.pulsar();

    const segundo = panelFalso();
    conectarPrimerosPasos(segundo.elementos, almacen, claveB);

    expect(segundo.panel.hidden).toBe(false);
  });
});
