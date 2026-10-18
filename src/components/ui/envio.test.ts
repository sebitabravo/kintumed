import { describe, expect, it } from "vitest";
import { marcarEnvio } from "./envio";

describe("marcarEnvio", () => {
  it("deshabilita el botón y muestra el texto de carga", () => {
    const boton = { disabled: false, textContent: "Iniciar sesión", dataset: { loadingText: "Iniciando sesión…" } };

    marcarEnvio(boton);

    expect(boton).toEqual({
      disabled: true,
      textContent: "Iniciando sesión…",
      dataset: { loadingText: "Iniciando sesión…" },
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
});
