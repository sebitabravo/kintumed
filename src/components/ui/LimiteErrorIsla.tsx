import { Component, type ComponentChildren } from "preact";
import { BOTON_PRIMARIO, BOTON_SECUNDARIO, TARJETA } from "@/components/ui/clases";

interface Props {
  nombreSeccion?: string;
  children?: ComponentChildren;
}

interface Estado {
  fallo: boolean;
}

// Aísla fallos inesperados dentro de islas Preact para evitar pantallas en blanco durante el turno.
export default class LimiteErrorIsla extends Component<Props, Estado> {
  override state: Estado = { fallo: false };

  static override getDerivedStateFromError(): Estado {
    return { fallo: true };
  }

  override componentDidCatch(): void {
    // El error queda contenido en la isla sin exponer trazas técnicas al navegador.
  }

  override render() {
    if (this.state.fallo) {
      const seccion = this.props.nombreSeccion ?? "esta sección";
      return (
        <section role="alert" class={`${TARJETA} space-y-4 border-alert-accent bg-alert-background p-5`}>
          <h2 class="text-heading-small font-semibold text-ink">
            No se pudo mostrar {seccion}
          </h2>
          <p class="text-base text-body">
            Ocurrió un error inesperado al actualizar la interfaz. Puede reintentar o recargar la página sin perder los
            datos guardados en el servidor.
          </p>
          <div class="flex flex-wrap gap-3">
            <button type="button" onClick={() => this.setState({ fallo: false })} class={BOTON_PRIMARIO}>
              Reintentar
            </button>
            <button
              type="button"
              onClick={() => window.location.reload()}
              class={BOTON_SECUNDARIO}
            >
              Recargar página
            </button>
          </div>
        </section>
      );
    }

    return this.props.children;
  }
}
