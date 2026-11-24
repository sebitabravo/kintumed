import { useEffect, useState } from "preact/hooks";
import { z } from "zod";
import BotonEnviando from "@/components/ui/BotonEnviando";
import { ANILLO_FOCO, AVISO_BASE, BOTON_PRIMARIO, CAMPO, ETIQUETA_CAMPO } from "@/components/ui/clases";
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
const ETIQUETAS_ERROR: Record<keyof ValoresIntentoCama, string> = {
  recintoId: "Recinto",
  resultado: "Resultado",
  receptorCargo: "Cargo del receptor",
  servicioSalaCama: "Servicio, sala y cama en destino",
};

// Cuerpo de error de la API de cama; `looseObject` para no descartar campos futuros del backend.
const esquemaCuerpoError = z.looseObject({ error: z.string().optional() });

// Ante un cuerpo que no cumple la forma (o no es JSON) se cae en el mensaje del error interno.
export function mensajeErrorRespuesta(cuerpo: unknown): string {
  const parseo = esquemaCuerpoError.safeParse(cuerpo);
  const codigo = parseo.success ? parseo.data.error : undefined;
  return MENSAJES_ERROR_CAMA[codigo ?? ""] ?? MENSAJES_ERROR_CAMA.error_interno;
}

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

  useEffect(() => {
    if (Object.keys(errores).length > 0) document.getElementById("resumenErrores")?.focus();
  }, [errores]);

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
      const cuerpo = await respuesta.json().catch(() => null);
      setError(mensajeErrorRespuesta(cuerpo));
    } catch {
      setError(MENSAJES_ERROR_CAMA.error_interno);
    } finally {
      setEnviando(false);
    }
  };

  const resultado = RESULTADOS.find((item) => item === valores.resultado);
  const visibles = resultado ? camposVisiblesIntento(resultado) : { receptorCargo: false, servicioSalaCama: false };

  return (
    <form class="space-y-5" onSubmit={enviar} noValidate aria-busy={enviando || undefined}>
      {Object.keys(errores).length > 0 && (
        <section
          id="resumenErrores"
          role="alert"
          data-entrar
          tabindex={-1}
          aria-labelledby="tituloResumenErrores"
          class="rounded-surface border border-alert-accent bg-alert-background p-4 text-base text-ink"
        >
          <h3 id="tituloResumenErrores" class="font-semibold">Revise los datos ingresados</h3>
          <ul class="mt-2 list-disc pl-5">
            {Object.keys(errores).map((campo) => (
              <li key={campo}>
                <a
                  class={`inline-flex min-h-11 min-w-11 items-center rounded-control underline underline-offset-4 ${ANILLO_FOCO}`}
                  href={`#${campo}`}
                >
                  {ETIQUETAS_ERROR[campo as keyof ValoresIntentoCama]}
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}
      <div class="grid gap-1">
        <label for="recintoId" class={ETIQUETA_CAMPO}>Recinto</label>
        <select
          id="recintoId"
          required
          value={valores.recintoId}
          onChange={(evento) => actualizar("recintoId", evento.currentTarget.value)}
          aria-invalid={errores.recintoId ? "true" : undefined}
          aria-describedby="recintoId-error"
          class={CAMPO}
        >
          <option value="">Seleccione un recinto</option>
          {recintos.map((recinto) => <option key={recinto.id} value={recinto.id}>{recinto.nombre}</option>)}
        </select>
        <p id="recintoId-error" role="alert" data-entrar class="mt-1 text-base text-ink">{errores.recintoId}</p>
      </div>

      <fieldset>
        <legend class={ETIQUETA_CAMPO}>Resultado</legend>
        <div class="mt-2 grid gap-2 md:grid-cols-3">
          {RESULTADOS.map((opcion) => (
            <label
              key={opcion}
              class="flex min-h-11 cursor-pointer items-center gap-3 rounded-control border border-input-border p-3
                  text-base text-ink transition-colors hover:bg-surface-soft has-[:checked]:border-brand
                  has-[:checked]:bg-brand-soft"
            >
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
                class="size-5 focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2"
              />
              {ETIQUETA_RESULTADO[opcion]}
            </label>
          ))}
        </div>
        <p id="resultado-error" role="alert" data-entrar class="mt-1 text-base text-ink">{errores.resultado}</p>
      </fieldset>

      {visibles.receptorCargo && (
        <div class="grid gap-1">
          <label for="receptorCargo" class={ETIQUETA_CAMPO}>Cargo del receptor</label>
          <input
            id="receptorCargo"
            type="text"
            required
            value={valores.receptorCargo}
            onInput={(evento) => actualizar("receptorCargo", evento.currentTarget.value)}
            aria-invalid={errores.receptorCargo ? "true" : undefined}
            aria-describedby="receptorCargo-error"
            class={CAMPO}
          />
          <p id="receptorCargo-error" role="alert" data-entrar class="mt-1 text-base text-ink">
            {errores.receptorCargo}
          </p>
        </div>
      )}

      {visibles.servicioSalaCama && (
        <div class="grid gap-1">
          <label for="servicioSalaCama" class={ETIQUETA_CAMPO}>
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
            class={CAMPO}
          />
          <p id="servicioSalaCama-error" role="alert" data-entrar class="mt-1 text-base text-ink">
            {errores.servicioSalaCama}
          </p>
        </div>
      )}

      {error && (
        <p role="alert" data-entrar class={`${AVISO_BASE} border-alert-accent bg-alert-background`}>
          {error}
        </p>
      )}

      <BotonEnviando type="submit" enviando={enviando} class={BOTON_PRIMARIO}>
        <span>{enviando ? "Registrando intento…" : "Registrar intento"}</span>
      </BotonEnviando>
    </form>
  );
}
