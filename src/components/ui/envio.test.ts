import { describe, expect, it } from "vitest";
import { marcarEnvio, restaurarEnvio } from "./envio";

describe("marcarEnvio", () => {
  it("deshabilita el botón y muestra el texto de carga", () => {
    const boton = { disabled: false, textContent: "Iniciar sesión", dataset: { loadingText: "Iniciando sesión…" } };

    marcarEnvio(boton);

    expect(boton).toEqual({
      disabled: true,
      textContent: "Iniciando sesión…",
      dataset: { loadingText: "Iniciando sesión…", envioBloqueado: "1" },
    });
  });

  it("deshabilita el botón pero conserva el texto cuando falta loadingText", () => {
    const boton = { disabled: false, textContent: "Enviar", dataset: {} };

    marcarEnvio(boton);

    expect(boton.disabled).toBe(true);
    expect(boton.textContent).toBe("Enviar");
  });

  it("se puede invocar varias veces sin alterar el resultado", () => {
    const boton = { disabled: false, textContent: "Enviar", dataset: { loadingText: "Enviando…" } };

    marcarEnvio(boton);
    marcarEnvio(boton);

    expect(boton.disabled).toBe(true);
    expect(boton.textContent).toBe("Enviando…");
  });

  it("oculta el texto y muestra el spinner cuando ambos elementos existen en el botón", () => {
    const texto = { hidden: false };
    const spinner = { hidden: true };
    const boton = {
      disabled: false,
      textContent: "Iniciar sesión",
      dataset: {},
      querySelector: (selector: string) => {
        if (selector === "[data-texto-envio]") return texto;
        if (selector === "[data-spinner-envio]") return spinner;
        return null;
      },
    };

    marcarEnvio(boton);

    expect(boton.disabled).toBe(true);
    expect(boton.textContent).toBe("Iniciar sesión");
    expect(texto.hidden).toBe(true);
    expect(spinner.hidden).toBe(false);
  });

  it("restaura el botón, vuelve a mostrar el texto y oculta el spinner", () => {
    const texto = { hidden: true };
    const spinner = { hidden: false };
    const boton = {
      disabled: true,
      textContent: "Iniciar sesión",
      dataset: {},
      querySelector: (selector: string) => {
        if (selector === "[data-texto-envio]") return texto;
        if (selector === "[data-spinner-envio]") return spinner;
        return null;
      },
    };

    restaurarEnvio(boton);

    expect(boton.disabled).toBe(false);
    expect(texto.hidden).toBe(false);
    expect(spinner.hidden).toBe(true);
  });

  it("conserva deshabilitado un botón que viene bloqueado desde el HTML", () => {
    const texto = { hidden: true };
    const spinner = { hidden: false };
    const boton = {
      disabled: true,
      textContent: "Agregar elemento",
      dataset: {},
      hasAttribute: (nombre: string) => nombre === "disabled",
      querySelector: (selector: string) => {
        if (selector === "[data-texto-envio]") return texto;
        if (selector === "[data-spinner-envio]") return spinner;
        return null;
      },
    };

    restaurarEnvio(boton);

    expect(boton.disabled).toBe(true);
    expect(texto.hidden).toBe(false);
    expect(spinner.hidden).toBe(true);
  });

  it("restaura un botón real de navegador donde boton.disabled=true refleja el atributo disabled (bfcache)", () => {
    const texto = { hidden: false };
    const spinner = { hidden: true };
    const boton = {
      disabled: false,
      textContent: "Iniciar sesión",
      dataset: {} as { envioBloqueado?: string },
      hasAttribute(nombre: string) {
        return nombre === "disabled" && this.disabled;
      },
      querySelector: (selector: string) => {
        if (selector === "[data-texto-envio]") return texto;
        if (selector === "[data-spinner-envio]") return spinner;
        return null;
      },
    };

    marcarEnvio(boton);
    expect(boton.disabled).toBe(true);
    expect(boton.hasAttribute("disabled")).toBe(true);

    restaurarEnvio(boton);
    expect(boton.disabled).toBe(false);
    expect(boton.dataset.envioBloqueado).toBeUndefined();
    expect(texto.hidden).toBe(false);
    expect(spinner.hidden).toBe(true);
  });
});
