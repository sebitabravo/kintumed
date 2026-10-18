import { useState } from "preact/hooks";
import {
  construirPayloadIntento,
  ETIQUETA_RESULTADO,
  MENSAJES_ERROR_CAMA,
  camposVisiblesIntento,
  type ErroresIntentoCama,
  type ValoresIntentoCama,
} from "@/lib/cama/presentacion";

interface Props {
  solicitudId: string;
  recintos: { id: number; nombre: string }[];
}

const RESULTADOS = Object.keys(ETIQUETA_RESULTADO) as Array<keyof typeof ETIQUETA_RESULTADO>;

export default function FormularioIntentoCama({ solicitudId, recintos }: Props) {
  const [valores, setValores] = useState<ValoresIntentoCama>({
    recintoId: "",
    resultado: "",
    receptorCargo: "",
    servicioSalaCama: "",
  });
  const [errores, setErrores] = useState<ErroresIntentoCama>({});
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const actualizar = (campo: keyof ValoresIntentoCama, valor: string) => {
    setValores((previos) => ({ ...previos, [campo]: valor }));
    setErrores((previos) => {
      if (!previos[campo]) return previos;
      const siguientes = { ...previos };
      delete siguientes[campo];
      return siguientes;
    });
  };

  const cambiarResultado = (resultado: string) => {
    setValores((previos) => ({
      ...previos,
      resultado,
      receptorCargo: resultado === "sin_respuesta" ? "" : previos.receptorCargo,
      servicioSalaCama: resultado === "aceptada" ? previos.servicioSalaCama : "",
    }));
    setErrores({});
  };

  const enviar = async (evento: Event) => {
    evento.preventDefault();
    setError(null);
    const validacion = construirPayloadIntento(valores, solicitudId);
    if (!validacion.ok) {
      setErrores(validacion.errores);
      const primerCampo = Object.keys(validacion.errores)[0];
      if (primerCampo) document.getElementById(primerCampo)?.focus();
      return;
    }

    setErrores({});
    setEnviando(true);
    try {
      const respuesta = await fetch("/api/intentos-cama", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(validacion.datos),
      });
      if (respuesta.status === 201) {
        window.location.reload();
        return;
      }
      const cuerpo = await respuesta.json().catch(() => null) as { error?: string } | null;
      setError(MENSAJES_ERROR_CAMA[cuerpo?.error ?? ""] ?? MENSAJES_ERROR_CAMA.error_interno);
    } catch {
      setError(MENSAJES_ERROR_CAMA.error_interno);
    } finally {
      setEnviando(false);
    }
  };

  const resultado = RESULTADOS.find((item) => item === valores.resultado);
  const visibles = resultado ? camposVisiblesIntento(resultado) : { receptorCargo: false, servicioSalaCama: false };

  return (
    <form class="space-y-5" onSubmit={enviar} noValidate>
      <div>
        <label for="recintoId" class="block text-base font-medium text-body">Recinto</label>
        <select
          id="recintoId"
          required
          value={valores.recintoId}
          onChange={(evento) => actualizar("recintoId", evento.currentTarget.value)}
          aria-invalid={errores.recintoId ? "true" : undefined}
          aria-describedby="recintoId-error"
          class="mt-1 min-h-11 w-full rounded-control border border-input-border bg-canvas px-3 text-base
            text-ink focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2"
        >
          <option value="">Seleccione un recinto</option>
          {recintos.map((recinto) => <option key={recinto.id} value={recinto.id}>{recinto.nombre}</option>)}
        </select>
        <p id="recintoId-error" class="mt-1 text-base text-ink">{errores.recintoId}</p>
      </div>

      <fieldset>
        <legend class="block text-base font-medium text-body">Resultado</legend>
        <div class="mt-2 space-y-2">
          {RESULTADOS.map((opcion) => (
            <label key={opcion} class="flex min-h-11 items-center gap-2 text-base text-ink">
              <input
                id={opcion === RESULTADOS[0] ? "resultado" : `resultado-${opcion}`}
                type="radio"
                name="resultado"
                value={opcion}
                required
                checked={valores.resultado === opcion}
                onChange={() => cambiarResultado(opcion)}
                aria-invalid={errores.resultado ? "true" : undefined}
                aria-describedby="resultado-error"
                class="min-h-5 min-w-5 focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2"
              />
              {ETIQUETA_RESULTADO[opcion]}
            </label>
          ))}
        </div>
        <p id="resultado-error" class="mt-1 text-base text-ink">{errores.resultado}</p>
      </fieldset>

      {visibles.receptorCargo && (
        <div>
          <label for="receptorCargo" class="block text-base font-medium text-body">Cargo del receptor</label>
          <input
            id="receptorCargo"
            type="text"
            required
            value={valores.receptorCargo}
            onInput={(evento) => actualizar("receptorCargo", evento.currentTarget.value)}
            aria-invalid={errores.receptorCargo ? "true" : undefined}
            aria-describedby="receptorCargo-error"
            class="mt-1 min-h-11 w-full rounded-control border border-input-border bg-canvas px-3 text-base
              text-ink focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2"
          />
          <p id="receptorCargo-error" class="mt-1 text-base text-ink">{errores.receptorCargo}</p>
        </div>
      )}

      {visibles.servicioSalaCama && (
        <div>
          <label for="servicioSalaCama" class="block text-base font-medium text-body">
            Servicio, sala y cama en destino
          </label>
          <input
            id="servicioSalaCama"
            type="text"
            required
            value={valores.servicioSalaCama}
            onInput={(evento) => actualizar("servicioSalaCama", evento.currentTarget.value)}
            aria-invalid={errores.servicioSalaCama ? "true" : undefined}
            aria-describedby="servicioSalaCama-error"
            class="mt-1 min-h-11 w-full rounded-control border border-input-border bg-canvas px-3 text-base
              text-ink focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2"
          />
          <p id="servicioSalaCama-error" class="mt-1 text-base text-ink">{errores.servicioSalaCama}</p>
        </div>
      )}

      {error && (
        <p role="alert" class="rounded-control border border-input-border bg-alert-background p-4 text-base text-ink">
          {error}
        </p>
      )}

      <button
        type="submit"
        disabled={enviando}
        class="min-h-11 rounded-control bg-primary px-4 py-2 text-base text-canvas disabled:bg-muted
          disabled:cursor-not-allowed focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2"
      >
        {enviando ? "Registrando intento" : "Registrar intento"}
      </button>
    </form>
  );
}
