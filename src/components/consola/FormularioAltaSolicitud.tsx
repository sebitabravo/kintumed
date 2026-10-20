// Alta de solicitud en la consola (CU-02, KIN-007). La isla no conoce catálogos: todo llega por props
// desde la página, que los lee de la base (KIN-008). El bloqueo de PII es el mismo módulo del servidor.
import { useState } from "preact/hooks";
import {
  esquemaAltaSolicitud,
  interpretarRespuestaAlta,
  revisarPiiAlta,
} from "@/lib/solicitud/alta";
import type { HallazgoPii } from "@/lib/solicitud/pii";
import {
  CAMPOS_ALTA,
  crearResumenErroresAlta,
  type CampoAlta,
  type ErroresAlta,
} from "./validacion-alta";

export type Opcion = { id: number; etiqueta: string };

interface Props {
  claves: Opcion[];
  vias: Opcion[];
  servicios: Opcion[];
  destinos: Opcion[];
  tiposMovil: Opcion[];
}

const FORMULARIO_VACIO = {
  pacienteCodigo: "",
  claveId: "",
  viaIngresoId: "",
  servicioOrigenId: "",
  destinoSolicitadoId: "",
  tipoMovilReqId: "",
  salaCamaOrigen: "",
  observaciones: "",
};

type ValoresFormulario = typeof FORMULARIO_VACIO;

const CAMPOS_CATALOGO: CampoAlta[] = [
  "claveId",
  "viaIngresoId",
  "servicioOrigenId",
  "destinoSolicitadoId",
  "tipoMovilReqId",
];

const prepararDatos = (valores: ValoresFormulario) => ({
  claveId: Number(valores.claveId),
  viaIngresoId: Number(valores.viaIngresoId),
  servicioOrigenId: Number(valores.servicioOrigenId),
  destinoSolicitadoId: Number(valores.destinoSolicitadoId),
  tipoMovilReqId: Number(valores.tipoMovilReqId),
  pacienteCodigo: valores.pacienteCodigo,
  salaCamaOrigen: valores.salaCamaOrigen,
  observaciones: valores.observaciones,
});

function mensajeValidacion(
  campo: CampoAlta,
  issue: { code: string; maximum?: number | bigint },
): string {
  if (campo === "pacienteCodigo") {
    return "Ingrese un código sintético válido, por ejemplo PAC-0001.";
  }
  if (CAMPOS_CATALOGO.includes(campo)) {
    return "Seleccione una opción disponible.";
  }
  if (issue.code === "too_big" && issue.maximum !== undefined) {
    return `Reduzca el texto a ${issue.maximum} caracteres como máximo.`;
  }
  return "Verifique el dato ingresado.";
}

function obtenerErrores(
  issues: readonly { path: PropertyKey[]; code: string; maximum?: number | bigint }[],
): ErroresAlta {
  const errores: ErroresAlta = {};
  for (const issue of issues) {
    const campo = String(issue.path[0] ?? "");
    if (CAMPOS_ALTA.some((item) => item.campo === campo)) {
      const campoAlta = campo as CampoAlta;
      errores[campoAlta] ??= mensajeValidacion(campoAlta, issue);
    }
  }
  return errores;
}

export default function FormularioAltaSolicitud({ claves, vias, servicios, destinos, tiposMovil }: Props) {
  const [valores, setValores] = useState(FORMULARIO_VACIO);
  const [errores, setErrores] = useState<ErroresAlta>({});
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [folio, setFolio] = useState<{ id: string; folio: number } | null>(null);
  const [hallazgos, setHallazgos] = useState<HallazgoPii[] | null>(null);

  const actualizar =
    (campo: CampoAlta) =>
    (evento: { currentTarget: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement }) => {
      const { value } = evento.currentTarget;
      setValores((previos) => ({ ...previos, [campo]: value }));
      setErrores((previos) => {
        if (!previos[campo]) return previos;
        const siguientes = { ...previos };
        delete siguientes[campo];
        return siguientes;
      });
    };

  const validarCampo = (campo: CampoAlta) => {
    const resultado = esquemaAltaSolicitud.safeParse(prepararDatos(valores));
    const issue = resultado.success
      ? undefined
      : resultado.error.issues.find((item) => item.path[0] === campo);
    setErrores((previos) => {
      if (!issue) {
        const siguientes = { ...previos };
        delete siguientes[campo];
        return siguientes;
      }
      return { ...previos, [campo]: mensajeValidacion(campo, issue) };
    });
  };

  const enviar = async (evento: Event) => {
    evento.preventDefault();
    setError(null);
    setHallazgos(null);

    const validado = esquemaAltaSolicitud.safeParse(prepararDatos(valores));
    if (!validado.success) {
      const siguientes = obtenerErrores(validado.error.issues);
      const resumen = crearResumenErroresAlta(siguientes);
      setErrores(siguientes);
      document.getElementById(resumen[0]?.campo ?? "")?.focus();
      return;
    }
    setErrores({});

    // Bloqueo estricto (D-42): un texto con apariencia de RUN/nombre no sale del navegador.
    const posibles = revisarPiiAlta(validado.data);
    if (posibles.length > 0) {
      setHallazgos(posibles);
      return;
    }

    setEnviando(true);
    try {
      const respuesta = await fetch("/api/solicitudes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(validado.data),
      });
      const cuerpo = await respuesta.json().catch(() => null);
      const resultado = interpretarRespuestaAlta({
        estado: respuesta.status,
        cuerpo,
        redirigidoALogin: respuesta.redirected && respuesta.url.includes("/login"),
      });

      if (resultado.tipo === "exito") {
        setFolio({ id: resultado.id, folio: resultado.folio });
      } else if (resultado.tipo === "pii") {
        setHallazgos(resultado.hallazgos);
      } else {
        setError(resultado.mensaje);
      }
    } catch {
      setError("No se pudo registrar la solicitud. Intente nuevamente.");
    } finally {
      setEnviando(false);
    }
  };

  if (folio !== null) {
    return (
      <div class="mt-6 space-y-4">
        <p role="status" class="rounded-control border border-input-border bg-surface-soft p-4 text-base text-ink">
          Solicitud registrada. Folio N.º {folio.folio}.
        </p>
        <div class="flex flex-wrap gap-2">
          <a
            class="inline-flex min-h-11 items-center rounded-control bg-primary px-4 py-2 text-base
              text-canvas focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2"
            href={`/consola/solicitudes/${folio.id}`}
          >
            Evaluar la solicitud
          </a>
          <button
            type="button"
            class="min-h-11 rounded-control border border-input-border bg-surface-soft px-4 py-2
              text-base text-ink focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2"
            onClick={() => {
              setFolio(null);
              setErrores({});
              setValores(FORMULARIO_VACIO);
            }}
          >
            Registrar otra solicitud
          </button>
        </div>
      </div>
    );
  }

  const resumenErrores = crearResumenErroresAlta(errores);

  return (
    <form class="mt-6 space-y-5" onSubmit={enviar} noValidate>
      {resumenErrores.length > 0 && (
        <div role="alert" class="space-y-2 rounded-control border border-input-border bg-alert-background p-4 text-base text-ink">
          <p>Corrija los siguientes datos antes de continuar:</p>
          <ul class="list-disc pl-5">
            {resumenErrores.map((item) => (
              <li key={item.campo}>
                <a class="underline focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2" href={`#${item.campo}`}>
                  {item.etiqueta}: {item.mensaje}
                </a>
              </li>
            ))}
          </ul>
        </div>
      )}

      {hallazgos && (
        <div role="alert" class="space-y-2 rounded-control border border-input-border bg-alert-background p-4 text-base text-ink">
          <p>
            El texto parece contener datos personales y no se guardará. Use códigos sintéticos (por
            ejemplo, PAC-0001) y corrija antes de continuar:
          </p>
          <ul class="list-disc pl-5">
            {hallazgos.map((hallazgo, indice) => (
              <li key={indice}>
                Posible dato personal en {CAMPOS_ALTA.find((item) => item.campo === hallazgo.campo)?.etiqueta ?? "un campo"}:
                «{hallazgo.fragmento}»
              </li>
            ))}
          </ul>
          <button
            type="button"
            class="min-h-11 rounded-control px-2 text-base text-ink underline focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2"
            onClick={() => setHallazgos(null)}
          >
            Cerrar aviso
          </button>
        </div>
      )}

      {error && (
        <p role="alert" class="rounded-control border border-input-border bg-alert-background p-4 text-base text-ink">
          {error}
        </p>
      )}

      {servicios.length === 0 && (
        <p class="rounded-control border border-input-border bg-surface-soft p-4 text-base text-ink">
          No hay servicios cargados en este entorno. Cargue el catálogo de la unidad o la semilla de
          demostración.
        </p>
      )}

      <div>
        <label for="pacienteCodigo" class="block text-base font-medium text-body">
          Código sintético del paciente (ej.: PAC-0001)
        </label>
        <input
          id="pacienteCodigo"
          type="text"
          required
          maxlength={12}
          value={valores.pacienteCodigo}
          onChange={actualizar("pacienteCodigo")}
          onBlur={() => validarCampo("pacienteCodigo")}
          aria-invalid={errores.pacienteCodigo ? "true" : undefined}
          aria-describedby="pacienteCodigo-error"
          class="mt-1 min-h-11 w-full rounded-control border border-input-border bg-canvas px-3 text-base text-ink focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2"
        />
        <p id="pacienteCodigo-error" class="mt-1 text-base text-ink">{errores.pacienteCodigo}</p>
      </div>

      <div>
        <label for="claveId" class="block text-base font-medium text-body">
          Clave de traslado
        </label>
        <select
          id="claveId"
          required
          value={valores.claveId}
          onChange={actualizar("claveId")}
          onBlur={() => validarCampo("claveId")}
          aria-invalid={errores.claveId ? "true" : undefined}
          aria-describedby="claveId-error"
          class="mt-1 min-h-11 w-full rounded-control border border-input-border bg-canvas px-3 text-base text-ink focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2"
        >
          <option value="">Seleccione una clave</option>
          {claves.map((opcion) => (
            <option key={opcion.id} value={opcion.id}>
              {opcion.etiqueta}
            </option>
          ))}
        </select>
        <p id="claveId-error" class="mt-1 text-base text-ink">{errores.claveId}</p>
      </div>

      <div>
        <label for="viaIngresoId" class="block text-base font-medium text-body">
          Vía de ingreso
        </label>
        <select
          id="viaIngresoId"
          required
          value={valores.viaIngresoId}
          onChange={actualizar("viaIngresoId")}
          onBlur={() => validarCampo("viaIngresoId")}
          aria-invalid={errores.viaIngresoId ? "true" : undefined}
          aria-describedby="viaIngresoId-error"
          class="mt-1 min-h-11 w-full rounded-control border border-input-border bg-canvas px-3 text-base text-ink focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2"
        >
          <option value="">Seleccione una vía</option>
          {vias.map((opcion) => (
            <option key={opcion.id} value={opcion.id}>
              {opcion.etiqueta}
            </option>
          ))}
        </select>
        <p id="viaIngresoId-error" class="mt-1 text-base text-ink">{errores.viaIngresoId}</p>
      </div>

      <div>
        <label for="servicioOrigenId" class="block text-base font-medium text-body">
          Servicio de origen
        </label>
        <select
          id="servicioOrigenId"
          required
          value={valores.servicioOrigenId}
          onChange={actualizar("servicioOrigenId")}
          onBlur={() => validarCampo("servicioOrigenId")}
          aria-invalid={errores.servicioOrigenId ? "true" : undefined}
          aria-describedby="servicioOrigenId-error"
          class="mt-1 min-h-11 w-full rounded-control border border-input-border bg-canvas px-3 text-base text-ink focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2"
        >
          <option value="">Seleccione un servicio</option>
          {servicios.map((opcion) => (
            <option key={opcion.id} value={opcion.id}>
              {opcion.etiqueta}
            </option>
          ))}
        </select>
        <p id="servicioOrigenId-error" class="mt-1 text-base text-ink">{errores.servicioOrigenId}</p>
      </div>

      <div>
        <label for="salaCamaOrigen" class="block text-base font-medium text-body">
          Sala o cama de origen (opcional)
        </label>
        <input
          id="salaCamaOrigen"
          type="text"
          maxlength={20}
          value={valores.salaCamaOrigen}
          onChange={actualizar("salaCamaOrigen")}
          onBlur={() => validarCampo("salaCamaOrigen")}
          aria-invalid={errores.salaCamaOrigen ? "true" : undefined}
          aria-describedby="salaCamaOrigen-error"
          class="mt-1 min-h-11 w-full rounded-control border border-input-border bg-canvas px-3 text-base text-ink focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2"
        />
        <p id="salaCamaOrigen-error" class="mt-1 text-base text-ink">{errores.salaCamaOrigen}</p>
      </div>

      <div>
        <label for="destinoSolicitadoId" class="block text-base font-medium text-body">
          Recinto de destino
        </label>
        <select
          id="destinoSolicitadoId"
          required
          value={valores.destinoSolicitadoId}
          onChange={actualizar("destinoSolicitadoId")}
          onBlur={() => validarCampo("destinoSolicitadoId")}
          aria-invalid={errores.destinoSolicitadoId ? "true" : undefined}
          aria-describedby="destinoSolicitadoId-error"
          class="mt-1 min-h-11 w-full rounded-control border border-input-border bg-canvas px-3 text-base text-ink focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2"
        >
          <option value="">Seleccione un recinto</option>
          {destinos.map((opcion) => (
            <option key={opcion.id} value={opcion.id}>
              {opcion.etiqueta}
            </option>
          ))}
        </select>
        <p id="destinoSolicitadoId-error" class="mt-1 text-base text-ink">{errores.destinoSolicitadoId}</p>
      </div>

      <div>
        <label for="tipoMovilReqId" class="block text-base font-medium text-body">
          Tipo de móvil requerido
        </label>
        <select
          id="tipoMovilReqId"
          required
          value={valores.tipoMovilReqId}
          onChange={actualizar("tipoMovilReqId")}
          onBlur={() => validarCampo("tipoMovilReqId")}
          aria-invalid={errores.tipoMovilReqId ? "true" : undefined}
          aria-describedby="tipoMovilReqId-error"
          class="mt-1 min-h-11 w-full rounded-control border border-input-border bg-canvas px-3 text-base text-ink focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2"
        >
          <option value="">Seleccione un tipo</option>
          {tiposMovil.map((opcion) => (
            <option key={opcion.id} value={opcion.id}>
              {opcion.etiqueta}
            </option>
          ))}
        </select>
        <p id="tipoMovilReqId-error" class="mt-1 text-base text-ink">{errores.tipoMovilReqId}</p>
      </div>

      <div>
        <label for="observaciones" class="block text-base font-medium text-body">
          Observaciones (opcional)
        </label>
        <textarea
          id="observaciones"
          rows={3}
          maxlength={2000}
          value={valores.observaciones}
          onChange={actualizar("observaciones")}
          onBlur={() => validarCampo("observaciones")}
          aria-invalid={errores.observaciones ? "true" : undefined}
          aria-describedby="observaciones-error"
          class="mt-1 min-h-11 w-full rounded-control border border-input-border bg-canvas px-3 py-2 text-base text-ink focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2"
        />
        <p id="observaciones-error" class="mt-1 text-base text-ink">{errores.observaciones}</p>
      </div>

      <button
        type="submit"
        disabled={enviando}
        class="min-h-11 rounded-control bg-primary px-4 py-2 text-base text-canvas disabled:bg-muted disabled:cursor-not-allowed focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2"
      >
        {enviando ? "Registrando solicitud…" : "Registrar solicitud"}
      </button>
    </form>
  );
}
