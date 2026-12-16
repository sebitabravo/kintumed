// Alta de solicitud en la consola (CU-02, KIN-007). La isla no conoce catálogos: todo llega por props
// desde la página, que los lee de la base (KIN-008). El bloqueo de PII es el mismo módulo del servidor.
import { useEffect, useRef, useState } from "preact/hooks";
import BotonEnviando from "@/components/ui/BotonEnviando";
import { ANILLO_FOCO, BOTON_PRIMARIO, BOTON_SECUNDARIO, CAMPO, ETIQUETA_CAMPO } from "@/components/ui/clases";
import {
  MAX_DIAS_ESPERA,
  MAX_EDAD_PACIENTE,
  esquemaAltaSolicitud,
  interpretarRespuestaAlta,
  revisarPiiAlta,
  resumirHallazgosPii,
  type HallazgoPiiPublico,
} from "@/lib/solicitud/alta";
import { BORRADOR_VACIO, guardarBorrador, leerBorrador, type BorradorAlta } from "./borrador-alta";
import {
  CAMPOS_ALTA,
  crearResumenErroresAlta,
  type CampoAlta,
  type ErroresAlta,
} from "./validacion-alta";

export type Opcion = { id: number; etiqueta: string };
export type OpcionRequerimiento = Opcion & { categoria: string };

const ETIQUETA_CATEGORIA: Readonly<Record<string, string>> = {
  posicion: "Posición",
  dispositivo: "Dispositivos",
  condicion: "Condición del paciente",
};

interface Props {
  cuentaId: string;
  claves: Opcion[];
  vias: Opcion[];
  servicios: Opcion[];
  destinos: Opcion[];
  tiposMovil: Opcion[];
  // SP 1.1: requerimientos y condiciones del paciente, del catálogo vigente.
  requerimientos?: OpcionRequerimiento[];
}

type ValoresFormulario = BorradorAlta["valores"];

const CAMPOS_CATALOGO: CampoAlta[] = [
  "claveId",
  "viaIngresoId",
  "servicioOrigenId",
  "destinoSolicitadoId",
  "tipoMovilReqId",
];

const prepararDatos = (valores: ValoresFormulario, requerimientoIds: number[], registroDiferido: boolean) => ({
  claveId: Number(valores.claveId),
  viaIngresoId: Number(valores.viaIngresoId),
  servicioOrigenId: Number(valores.servicioOrigenId),
  destinoSolicitadoId: Number(valores.destinoSolicitadoId),
  tipoMovilReqId: Number(valores.tipoMovilReqId),
  pacienteCodigo: valores.pacienteCodigo,
  edad: valores.edad === "" ? null : Number(valores.edad),
  prevision: valores.prevision,
  salaCamaOrigen: valores.salaCamaOrigen,
  solicitanteCargo: valores.solicitanteCargo,
  diasEspera: valores.diasEspera === "" ? null : Number(valores.diasEspera),
  observaciones: valores.observaciones,
  requerimientoIds,
  registroDiferido,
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
  if (campo === "diasEspera") {
    return `Ingrese un número entero entre 0 y ${MAX_DIAS_ESPERA}.`;
  }
  if (campo === "edad") {
    return `Ingrese un número entero entre 0 y ${MAX_EDAD_PACIENTE}.`;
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

export default function FormularioAltaSolicitud({
  cuentaId,
  claves,
  vias,
  servicios,
  destinos,
  tiposMovil,
  requerimientos = [],
}: Props) {
  const claveBorrador = `kintumed:alta:v1:${cuentaId}`;
  const [borrador, setBorrador] = useState(BORRADOR_VACIO);
  const { valores, seleccion, operacion } = borrador;
  const [errores, setErrores] = useState<ErroresAlta>({});
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [folio, setFolio] = useState<{ id: string; folio: number } | null>(null);
  const [hallazgos, setHallazgos] = useState<HallazgoPiiPublico[] | null>(null);
  const envioEnCurso = useRef(false);

  useEffect(() => {
    setBorrador(leerBorrador(claveBorrador) ?? BORRADOR_VACIO);
  }, [claveBorrador]);

  const conservar = (siguiente: BorradorAlta) => {
    setBorrador(siguiente);
    guardarBorrador(claveBorrador, siguiente);
  };

  const actualizar =
    (campo: CampoAlta) =>
    (evento: { currentTarget: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement }) => {
      const { value } = evento.currentTarget;
      conservar({ ...borrador, valores: { ...valores, [campo]: value } });
      setErrores((previos) => {
        if (!previos[campo]) return previos;
        const siguientes = { ...previos };
        delete siguientes[campo];
        return siguientes;
      });
    };

  const validarCampo = (campo: CampoAlta) => {
    const resultado = esquemaAltaSolicitud.safeParse(prepararDatos(valores, seleccion, borrador.registroDiferido));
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
    if (envioEnCurso.current) return;
    setError(null);
    setHallazgos(null);

    const validado = esquemaAltaSolicitud.safeParse(prepararDatos(valores, seleccion, borrador.registroDiferido));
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
      setHallazgos(resumirHallazgosPii(posibles));
      return;
    }

    envioEnCurso.current = true;
    setEnviando(true);
    try {
      const claveOperacion = operacion ?? crypto.randomUUID();
      // Un reintento tras recargar debe poder recuperar el folio aunque el servidor ya haya escrito el alta.
      conservar({ ...borrador, operacion: claveOperacion });
      const respuesta = await fetch("/api/solicitudes", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Idempotency-Key": claveOperacion },
        body: JSON.stringify(validado.data),
      });
      const cuerpo = await respuesta.json().catch(() => null);
      const resultado = interpretarRespuestaAlta({
        estado: respuesta.status,
        cuerpo,
        redirigidoALogin: respuesta.redirected && respuesta.url.includes("/login"),
      });

      if (resultado.tipo === "exito") {
        guardarBorrador(claveBorrador, null);
        setBorrador(BORRADOR_VACIO);
        setFolio({ id: resultado.id, folio: resultado.folio });
      } else if (resultado.tipo === "pii") {
        setHallazgos(resultado.hallazgos);
      } else {
        setError(resultado.mensaje);
      }
    } catch {
      setError("No se pudo registrar la solicitud. Intente nuevamente.");
    } finally {
      envioEnCurso.current = false;
      setEnviando(false);
    }
  };

  if (folio !== null) {
    return (
      <div class="space-y-4">
        <div role="status" class="space-y-1 rounded-control border border-finished-accent bg-finished-background p-4 text-base
            text-ink">
          <p class="font-semibold">Solicitud registrada. Folio N.º {folio.folio}.</p>
          <p>El registro quedó en el historial y la solicitud está disponible para evaluación.</p>
        </div>
        <div class="flex flex-wrap gap-2">
          <a class={BOTON_PRIMARIO} href={`/consola/solicitudes/${folio.id}`}>
            Evaluar la solicitud
          </a>
          <button
            type="button"
            class={BOTON_SECUNDARIO}
            onClick={() => {
              setFolio(null);
              setErrores({});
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
    <form class="space-y-6" onSubmit={enviar} noValidate aria-busy={enviando || undefined}>
      {resumenErrores.length > 0 && (
        <div role="alert" data-entrar class="space-y-2 rounded-control border border-alert-accent bg-alert-background p-4 text-base
            text-ink">
          <p class="font-semibold">Corrija los siguientes datos antes de continuar:</p>
          <ul class="list-disc space-y-1 pl-5">
            {resumenErrores.map((item) => (
              <li key={item.campo}>
                <a
                  class={`inline-flex min-h-11 min-w-11 items-center rounded-control underline underline-offset-4
                    ${ANILLO_FOCO}`}
                  href={`#${item.campo}`}
                >
                  {item.etiqueta}: {item.mensaje}
                </a>
              </li>
            ))}
          </ul>
        </div>
      )}

      {hallazgos && (
        <div role="alert" data-entrar class="space-y-2 rounded-control border border-alert-accent bg-alert-background p-4 text-base
            text-ink">
          <p>
            El texto parece contener datos personales y no se guardará. Use códigos sintéticos (por
            ejemplo, PAC-0001) y corrija antes de continuar:
          </p>
          <ul class="list-disc space-y-1 pl-5">
            {hallazgos.map((hallazgo, indice) => (
              <li key={indice}>
                Posible dato personal en {CAMPOS_ALTA.find((item) => item.campo === hallazgo.campo)?.etiqueta ??
                  "un campo"}.
                Corrija ese campo con información sintética.
              </li>
            ))}
          </ul>
          <button
            type="button"
            class="min-h-11 rounded-control px-2 text-base font-medium text-brand underline focus-visible:ring-2
                focus-visible:ring-focus focus-visible:ring-offset-2"
            onClick={() => setHallazgos(null)}
          >
            Cerrar aviso
          </button>
        </div>
      )}

      {error && (
        <p role="alert" data-entrar class="rounded-control border border-alert-accent bg-alert-background p-4 text-base text-ink">
          {error}
        </p>
      )}

      {servicios.length === 0 && (
        <p class="rounded-control border border-hairline bg-surface-soft p-4 text-base text-ink">
          No hay servicios cargados en este entorno. Cargue el catálogo de la unidad o la semilla de
          demostración.
        </p>
      )}

      <fieldset class="space-y-4">
        <legend class="text-heading-small font-semibold text-ink">Paciente y origen</legend>
        <div class="grid gap-4 md:grid-cols-2">
          <div class="grid gap-1 md:col-span-2">
            <label for="pacienteCodigo" class={ETIQUETA_CAMPO}>
              Código sintético del paciente (ej.: PAC-0001)
            </label>
            <input
              id="pacienteCodigo"
              type="text"
              required
              maxlength={12}
              value={valores.pacienteCodigo}
              onInput={actualizar("pacienteCodigo")}
              onBlur={() => validarCampo("pacienteCodigo")}
              aria-invalid={errores.pacienteCodigo ? "true" : undefined}
              aria-describedby="pacienteCodigo-error"
              class={`${CAMPO} sm:max-w-xs`}
            />
            <p id="pacienteCodigo-error" class="text-base text-ink">{errores.pacienteCodigo}</p>
          </div>

          <div class="grid gap-1">
            <label for="edad" class={ETIQUETA_CAMPO}>Edad sintética (opcional)</label>
            <input
              id="edad"
              type="number"
              inputmode="numeric"
              min={0}
              max={MAX_EDAD_PACIENTE}
              step={1}
              value={valores.edad}
              onInput={actualizar("edad")}
              onBlur={() => validarCampo("edad")}
              aria-invalid={errores.edad ? "true" : undefined}
              aria-describedby="edad-ayuda edad-error"
              class={CAMPO}
            />
            <p id="edad-ayuda" class="text-base text-body">
              Use solo valores sintéticos de prueba; no ingrese datos de pacientes reales.
            </p>
            <p id="edad-error" class="text-base text-ink">{errores.edad}</p>
          </div>

          <div class="grid gap-1">
            <label for="prevision" class={ETIQUETA_CAMPO}>Previsión sintética (opcional)</label>
            <input
              id="prevision"
              type="text"
              maxlength={20}
              autocomplete="off"
              value={valores.prevision}
              onInput={actualizar("prevision")}
              onBlur={() => validarCampo("prevision")}
              aria-invalid={errores.prevision ? "true" : undefined}
              aria-describedby="prevision-ayuda prevision-error"
              class={CAMPO}
            />
            <p id="prevision-ayuda" class="text-base text-body">
              Use una categoría genérica de prueba; no escriba nombres ni identificadores reales.
            </p>
            <p id="prevision-error" class="text-base text-ink">{errores.prevision}</p>
          </div>

          <div class="grid gap-1">
            <label for="claveId" class={ETIQUETA_CAMPO}>Clave de traslado</label>
            <select
              id="claveId"
              required
              value={valores.claveId}
              onChange={actualizar("claveId")}
              onBlur={() => validarCampo("claveId")}
              aria-invalid={errores.claveId ? "true" : undefined}
              aria-describedby="claveId-error"
              class={CAMPO}
            >
              <option value="">Seleccione una clave</option>
              {claves.map((opcion) => (
                <option key={opcion.id} value={opcion.id}>{opcion.etiqueta}</option>
              ))}
            </select>
            <p id="claveId-error" class="text-base text-ink">{errores.claveId}</p>
          </div>

          <div class="grid gap-1">
            <label for="viaIngresoId" class={ETIQUETA_CAMPO}>Vía de ingreso</label>
            <select
              id="viaIngresoId"
              required
              value={valores.viaIngresoId}
              onChange={actualizar("viaIngresoId")}
              onBlur={() => validarCampo("viaIngresoId")}
              aria-invalid={errores.viaIngresoId ? "true" : undefined}
              aria-describedby="viaIngresoId-error"
              class={CAMPO}
            >
              <option value="">Seleccione una vía</option>
              {vias.map((opcion) => (
                <option key={opcion.id} value={opcion.id}>{opcion.etiqueta}</option>
              ))}
            </select>
            <p id="viaIngresoId-error" class="text-base text-ink">{errores.viaIngresoId}</p>
          </div>

          <div class="grid gap-1">
            <label for="servicioOrigenId" class={ETIQUETA_CAMPO}>Servicio de origen</label>
            <select
              id="servicioOrigenId"
              required
              value={valores.servicioOrigenId}
              onChange={actualizar("servicioOrigenId")}
              onBlur={() => validarCampo("servicioOrigenId")}
              aria-invalid={errores.servicioOrigenId ? "true" : undefined}
              aria-describedby="servicioOrigenId-error"
              class={CAMPO}
            >
              <option value="">Seleccione un servicio</option>
              {servicios.map((opcion) => (
                <option key={opcion.id} value={opcion.id}>{opcion.etiqueta}</option>
              ))}
            </select>
            <p id="servicioOrigenId-error" class="text-base text-ink">{errores.servicioOrigenId}</p>
          </div>

          <div class="grid gap-1">
            <label for="salaCamaOrigen" class={ETIQUETA_CAMPO}>
              Sala o cama de origen (opcional)
            </label>
            <input
              id="salaCamaOrigen"
              type="text"
              maxlength={20}
              value={valores.salaCamaOrigen}
              onInput={actualizar("salaCamaOrigen")}
              onBlur={() => validarCampo("salaCamaOrigen")}
              aria-invalid={errores.salaCamaOrigen ? "true" : undefined}
              aria-describedby="salaCamaOrigen-error"
              class={CAMPO}
            />
            <p id="salaCamaOrigen-error" class="text-base text-ink">{errores.salaCamaOrigen}</p>
          </div>

          <div class="grid gap-1">
            <label for="solicitanteCargo" class={ETIQUETA_CAMPO}>Cargo del solicitante (opcional)</label>
            <input
              id="solicitanteCargo"
              type="text"
              maxlength={60}
              autocomplete="off"
              value={valores.solicitanteCargo}
              onInput={actualizar("solicitanteCargo")}
              onBlur={() => validarCampo("solicitanteCargo")}
              aria-invalid={errores.solicitanteCargo ? "true" : undefined}
              aria-describedby="solicitanteCargo-ayuda solicitanteCargo-error"
              class={CAMPO}
            />
            <p id="solicitanteCargo-ayuda" class="text-base text-body">Ingrese solo el cargo de quien solicita.</p>
            <p id="solicitanteCargo-error" class="text-base text-ink">{errores.solicitanteCargo}</p>
          </div>
          <div class="grid gap-1">
            <label for="diasEspera" class={ETIQUETA_CAMPO}>Días de espera (opcional)</label>
            <input
              id="diasEspera"
              type="number"
              inputmode="numeric"
              min={0}
              max={MAX_DIAS_ESPERA}
              step={1}
              value={valores.diasEspera}
              onInput={actualizar("diasEspera")}
              onBlur={() => validarCampo("diasEspera")}
              aria-invalid={errores.diasEspera ? "true" : undefined}
              aria-describedby="diasEspera-error"
              class={CAMPO}
            />
            <p id="diasEspera-error" class="text-base text-ink">{errores.diasEspera}</p>
          </div>
        </div>
      </fieldset>

      <fieldset class="space-y-2 border-t border-hairline pt-5">
        <legend class="text-heading-small font-semibold text-ink">Origen del registro</legend>
        <div class="grid gap-1">
          <label
            for="registroDiferido"
            class={`flex min-h-11 items-center gap-3 rounded-control text-base text-ink ${ANILLO_FOCO}`}
          >
            <input
              id="registroDiferido"
              type="checkbox"
              checked={borrador.registroDiferido}
              onChange={(evento) => conservar({ ...borrador, registroDiferido: evento.currentTarget.checked })}
              aria-describedby="registroDiferido-ayuda"
              class={`size-5 accent-brand ${ANILLO_FOCO}`}
            />
            <span>Registro diferido (origen en papel)</span>
          </label>
          <p id="registroDiferido-ayuda" class="text-base text-body">
            Marque solo al digitalizar una solicitud recibida durante una contingencia. Se conserva la hora de
            digitalización; no ingrese datos reales.
          </p>
        </div>
      </fieldset>

      <fieldset class="space-y-4 border-t border-hairline pt-5">
        <legend class="text-heading-small font-semibold text-ink">Traslado</legend>
        <div class="grid gap-4 md:grid-cols-2">
          <div class="grid gap-1">
            <label for="destinoSolicitadoId" class={ETIQUETA_CAMPO}>Recinto de destino</label>
            <select
              id="destinoSolicitadoId"
              required
              value={valores.destinoSolicitadoId}
              onChange={actualizar("destinoSolicitadoId")}
              onBlur={() => validarCampo("destinoSolicitadoId")}
              aria-invalid={errores.destinoSolicitadoId ? "true" : undefined}
              aria-describedby="destinoSolicitadoId-error"
              class={CAMPO}
            >
              <option value="">Seleccione un recinto</option>
              {destinos.map((opcion) => (
                <option key={opcion.id} value={opcion.id}>{opcion.etiqueta}</option>
              ))}
            </select>
            <p id="destinoSolicitadoId-error" class="text-base text-ink">{errores.destinoSolicitadoId}</p>
          </div>

          <div class="grid gap-1">
            <label for="tipoMovilReqId" class={ETIQUETA_CAMPO}>Tipo de móvil requerido</label>
            <select
              id="tipoMovilReqId"
              required
              value={valores.tipoMovilReqId}
              onChange={actualizar("tipoMovilReqId")}
              onBlur={() => validarCampo("tipoMovilReqId")}
              aria-invalid={errores.tipoMovilReqId ? "true" : undefined}
              aria-describedby="tipoMovilReqId-error"
              class={CAMPO}
            >
              <option value="">Seleccione un tipo</option>
              {tiposMovil.map((opcion) => (
                <option key={opcion.id} value={opcion.id}>{opcion.etiqueta}</option>
              ))}
            </select>
            <p id="tipoMovilReqId-error" class="text-base text-ink">{errores.tipoMovilReqId}</p>
          </div>
        </div>
      </fieldset>

      {requerimientos.length > 0 && (
        <fieldset class="space-y-3 border-t border-hairline pt-5">
          <legend class="text-heading-small font-semibold text-ink">Requerimientos y condiciones (opcional)</legend>
          {[...new Set(requerimientos.map((item) => item.categoria))].map((categoria) => (
            <div key={categoria} class="space-y-1">
              <p class="text-label font-medium text-body">{ETIQUETA_CATEGORIA[categoria] ?? categoria}</p>
              <ul class="grid gap-1 sm:grid-cols-2">
                {requerimientos
                  .filter((item) => item.categoria === categoria)
                  .map((item) => (
                    <li key={item.id}>
                      <label class="flex min-h-11 items-center gap-3 text-base text-ink">
                        <input
                          type="checkbox"
                          class={`h-5 w-5 ${ANILLO_FOCO}`}
                          checked={seleccion.includes(item.id)}
                          onChange={(evento) =>
                            conservar({
                              ...borrador,
                              seleccion: evento.currentTarget.checked
                                ? [...seleccion, item.id]
                                : seleccion.filter((id) => id !== item.id),
                            })
                          }
                        />
                        {item.etiqueta}
                      </label>
                    </li>
                  ))}
              </ul>
            </div>
          ))}
        </fieldset>
      )}

      <div class="grid gap-1 border-t border-hairline pt-5">
        <label for="observaciones" class={ETIQUETA_CAMPO}>Observaciones (opcional)</label>
        <textarea
          id="observaciones"
          rows={3}
          maxlength={2000}
          value={valores.observaciones}
          onInput={actualizar("observaciones")}
          onBlur={() => validarCampo("observaciones")}
          aria-invalid={errores.observaciones ? "true" : undefined}
          aria-describedby="observaciones-error"
          class={`${CAMPO} py-2`}
        />
        <p id="observaciones-error" class="text-base text-ink">{errores.observaciones}</p>
      </div>

      <div class="flex flex-col gap-3 border-t border-hairline pt-5 sm:flex-row sm:items-center sm:justify-between">
        <p class="text-label text-body">El registro queda en el historial y no se puede deshacer.</p>
        <BotonEnviando type="submit" enviando={enviando} class={BOTON_PRIMARIO}>
          <span>{enviando ? "Registrando solicitud…" : "Registrar solicitud"}</span>
        </BotonEnviando>
      </div>
    </form>
  );
}
