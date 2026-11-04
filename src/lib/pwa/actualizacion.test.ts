import { describe, expect, it, vi } from "vitest";
import { crearFlujoActualizacion } from "./actualizacion";

describe("crearFlujoActualizacion", () => {
  it("deshabilita el botón, oculta el error y ejecuta actualizar en caso exitoso", async () => {
    const boton = { disabled: false };
    const mostrarError = vi.fn();
    const ocultarError = vi.fn();
    const actualizar = vi.fn(async () => {});

    const flujo = crearFlujoActualizacion({
      obtenerBoton: () => boton,
      mostrarError,
      ocultarError,
      actualizar,
    });

    await flujo.solicitar();

    expect(ocultarError).toHaveBeenCalled();
    expect(boton.disabled).toBe(true);
    expect(actualizar).toHaveBeenCalled();
    expect(mostrarError).not.toHaveBeenCalled();
  });

  it("si actualizar rechaza, rehabilita el botón y muestra el error", async () => {
    const boton = { disabled: false };
    const mostrarError = vi.fn();
    const ocultarError = vi.fn();
    const actualizar = vi.fn(async () => {
      throw new Error("fallo SW");
    });

    const flujo = crearFlujoActualizacion({
      obtenerBoton: () => boton,
      mostrarError,
      ocultarError,
      actualizar,
    });

    await flujo.solicitar();

    expect(ocultarError).toHaveBeenCalled();
    expect(actualizar).toHaveBeenCalled();
    expect(boton.disabled).toBe(false);
    expect(mostrarError).toHaveBeenCalled();
  });

  it("si actualizar no está definido, rehabilita el botón y muestra el error sin lanzar excepción", async () => {
    const boton = { disabled: false };
    const mostrarError = vi.fn();
    const ocultarError = vi.fn();

    const flujo = crearFlujoActualizacion({
      obtenerBoton: () => boton,
      mostrarError,
      ocultarError,
      actualizar: () => undefined,
    });

    await expect(flujo.solicitar()).resolves.toBeUndefined();

    expect(boton.disabled).toBe(false);
    expect(mostrarError).toHaveBeenCalled();
  });
});
