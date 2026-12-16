import { useEffect, useState } from "preact/hooks";
import type { z } from "zod";
import Spinner from "@/components/ui/Spinner";
import { BOTON_PRIMARIO, BOTON_SECUNDARIO, CAMPO, ETIQUETA_CAMPO } from "@/components/ui/clases";
import {
  esquemaRespuestaMoviles,
  esquemaRespuestaTripulantes,
  FUNCIONES_TRIPULACION,
} from "@/lib/despacho/despacho";
import {
  armarTripulacion,
  ETIQUETA_FUNCION,
  mensajeErrorDespacho,
  type FuncionTripulacion,
} from "@/lib/despacho/presentacion";
import { codigoErrorCuerpo } from "./cuerpo-error";

interface Props {
  solicitudId: string;
}

type Movil = z.infer<typeof esquemaRespuestaMoviles>["moviles"][number];
type Tripulante = z.infer<typeof esquemaRespuestaTripulantes>["tripulantes"][number];
type Fila = { usuarioId: string; funcion: FuncionTripulacion };

const FILAS_INICIALES: Fila[] = [
  { usuarioId: "", funcion: "tango" },
  { usuarioId: "", funcion: "charly" },
];

async function leerCodigo(respuesta: Response): Promise<string> {
  const cuerpo = await respuesta.json().catch(() => null);
  return codigoErrorCuerpo(cuerpo) ?? "error_interno";
}

// CU-07 (Informe 2, Tabla 15): elegir móvil compatible y tripulación, verificar la dotación y confirmar el despacho.
export default function DespachoSolicitud({ solicitudId }: Props) {
  const [moviles, setMoviles] = useState<Movil[] | null>(null);
  const [tripulantes, setTripulantes] = useState<Tripulante[] | null>(null);
  const [errorCarga, setErrorCarga] = useState<string | null>(null);
  const [movilId, setMovilId] = useState("");
  const [filas, setFilas] = useState<Fila[]>(FILAS_INICIALES);
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    let activo = true;
    const cargar = async (): Promise<void> => {
      try {
        const [respMoviles, respTripulantes] = await Promise.all([
          fetch(`/api/solicitudes/despacho/moviles?solicitudId=${encodeURIComponent(solicitudId)}`),
          fetch("/api/solicitudes/despacho/tripulantes"),
        ]);
        if (!respMoviles.ok) throw new Error(await leerCodigo(respMoviles));
        if (!respTripulantes.ok) throw new Error(await leerCodigo(respTripulantes));
        const datosMoviles = esquemaRespuestaMoviles.parse(await respMoviles.json());
        const datosTripulantes = esquemaRespuestaTripulantes.parse(await respTripulantes.json());
        if (!activo) return;
        setMoviles(datosMoviles.moviles);
        setTripulantes(datosTripulantes.tripulantes);
      } catch (caught) {
        if (activo) setErrorCarga(mensajeErrorDespacho(caught instanceof Error ? caught.message : "error_interno"));
      }
    };
    void cargar();
    return () => {
      activo = false;
    };
  }, [solicitudId]);

  const cambiarFila = (indice: number, cambios: Partial<Fila>): void =>
    setFilas((actuales) => actuales.map((fila, i) => (i === indice ? { ...fila, ...cambios } : fila)));

  const confirmar = async (evento: Event): Promise<void> => {
    evento.preventDefault();
    setError(null);
    if (movilId === "") {
      setError(mensajeErrorDespacho("movil_requerido"));
      return;
    }
    const tripulacion = armarTripulacion(filas);
    if (!tripulacion.ok) {
      setError(mensajeErrorDespacho(tripulacion.codigo));
      return;
    }
    setEnviando(true);
    try {
      const respuesta = await fetch("/api/solicitudes/despacho", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ solicitudId, movilId: Number(movilId), tripulacion: tripulacion.tripulacion }),
      });
      if (respuesta.status === 201) {
        window.location.reload();
        return;
      }
      setError(mensajeErrorDespacho(await leerCodigo(respuesta)));
    } catch {
      setError(mensajeErrorDespacho("error_interno"));
    } finally {
      setEnviando(false);
    }
  };

  if (errorCarga) {
    return (
      <p role="alert" class="rounded-control border border-alert-accent bg-alert-background p-4 text-base text-ink">
        {errorCarga}
      </p>
    );
  }
  if (moviles === null || tripulantes === null) {
    return (
      <p role="status" class="text-base text-body">
        Cargando móviles y tripulantes…
      </p>
    );
  }
  // CU-07 2a: sin móviles compatibles se informa y la solicitud permanece Programada.
  if (moviles.length === 0) {
    return (
      <p role="status" class="rounded-control border border-pending-accent bg-pending-background p-4 text-base text-ink">
        No hay móviles disponibles del tipo requerido. La solicitud permanece programada. Administración debe
        verificar que haya un móvil disponible asignado a una base vigente.
      </p>
    );
  }

  return (
    <form onSubmit={confirmar} noValidate aria-busy={enviando || undefined} class="space-y-5" aria-label="Asignar móvil y tripulación">
      <div class="grid gap-1">
        <label for="despacho-movil" class={ETIQUETA_CAMPO}>
          Móvil disponible
        </label>
        <select
          id="despacho-movil"
          class={CAMPO}
          value={movilId}
          disabled={enviando}
          onChange={(evento) => setMovilId(evento.currentTarget.value)}
        >
          <option value="">Seleccione un móvil</option>
          {moviles.map((movil) => (
            <option key={movil.movilId} value={movil.movilId}>
              {movil.numero} · {movil.tipoCodigo} · {movil.baseNombre}
            </option>
          ))}
        </select>
      </div>

      <fieldset class="space-y-3">
        <legend class={ETIQUETA_CAMPO}>Tripulación (al menos un Tango y un Charly)</legend>
        {filas.map((fila, indice) => (
          <div key={indice} class="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-end">
            <div class="grid gap-1">
              <label for={`despacho-funcion-${indice}`} class={ETIQUETA_CAMPO}>
                Función {indice + 1}
              </label>
              <select
                id={`despacho-funcion-${indice}`}
                class={CAMPO}
                value={fila.funcion}
                disabled={enviando}
                onChange={(evento) => cambiarFila(indice, { funcion: evento.currentTarget.value as FuncionTripulacion })}
              >
                {FUNCIONES_TRIPULACION.map((funcion) => (
                  <option key={funcion} value={funcion}>
                    {ETIQUETA_FUNCION[funcion]}
                  </option>
                ))}
              </select>
            </div>
            <div class="grid gap-1">
              <label for={`despacho-funcionario-${indice}`} class={ETIQUETA_CAMPO}>
                Funcionario {indice + 1}
              </label>
              <select
                id={`despacho-funcionario-${indice}`}
                class={CAMPO}
                value={fila.usuarioId}
                disabled={enviando}
                onChange={(evento) => cambiarFila(indice, { usuarioId: evento.currentTarget.value })}
              >
                <option value="">Seleccione un funcionario</option>
                {tripulantes.map((tripulante) => (
                  <option key={tripulante.usuarioId} value={tripulante.usuarioId}>
                    {tripulante.nombre}
                    {tripulante.cargo ? ` · ${tripulante.cargo}` : ""}
                  </option>
                ))}
              </select>
            </div>
            {filas.length > 2 && (
              <button
                type="button"
                class={BOTON_SECUNDARIO}
                disabled={enviando}
                onClick={() => {
                  setFilas((actuales) => actuales.filter((_, i) => i !== indice));
                  // El botón desaparece con la fila: el foco pasa a «Agregar funcionario» (WCAG 2.4.3).
                  document.getElementById("despacho-agregar")?.focus();
                }}
              >
                Quitar funcionario {indice + 1}
              </button>
            )}
          </div>
        ))}
        <button
          id="despacho-agregar"
          type="button"
          class={BOTON_SECUNDARIO}
          disabled={enviando}
          onClick={() => setFilas((actuales) => [...actuales, { usuarioId: "", funcion: "otro" }])}
        >
          Agregar funcionario
        </button>
      </fieldset>

      {error && (
        <p role="alert" class="rounded-control border border-alert-accent bg-alert-background p-4 text-base font-medium text-ink">
          {error}
        </p>
      )}

      <button id="despacho-confirmar" type="submit" class={BOTON_PRIMARIO} disabled={enviando}>
        {enviando && <Spinner />}
        <span>{enviando ? "Confirmando despacho…" : "Confirmar despacho"}</span>
      </button>
    </form>
  );
}
