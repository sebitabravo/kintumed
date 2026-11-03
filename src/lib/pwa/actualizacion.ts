export interface DependenciasFlujoActualizacion {
  obtenerBoton: () => { disabled: boolean } | null;
  mostrarError: () => void;
  ocultarError: () => void;
  actualizar: () => Promise<void> | undefined;
}

export interface FlujoActualizacion {
  solicitar: () => Promise<void>;
}

export function crearFlujoActualizacion(
  deps: DependenciasFlujoActualizacion,
): FlujoActualizacion {
  return {
    async solicitar(): Promise<void> {
      const boton = deps.obtenerBoton();
      if (boton) {
        boton.disabled = true;
      }
      deps.ocultarError();

      try {
        const promesa = deps.actualizar();
        if (!promesa) {
          throw new Error("actualizar_no_disponible");
        }
        await promesa;
      } catch {
        if (boton) {
          boton.disabled = false;
        }
        deps.mostrarError();
      }
    },
  };
}
