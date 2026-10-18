// Alta de solicitud en la consola (CU-02, KIN-007). La isla no conoce catálogos: todo llega por props
// desde la página, que los lee de la base (KIN-008). El bloqueo de PII es el mismo módulo del servidor.
import { useState } from "preact/hooks";
import {
  esquemaAltaSolicitud,
  interpretarRespuestaAlta,
  revisarPiiAlta,
} from "@/lib/solicitud/alta";
import type { HallazgoPii } from "@/lib/solicitud/pii";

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

const NOMBRE_CAMPO: Record<string, string> = {
  pacienteCodigo: "el código sintético del paciente",
  claveId: "la clave de traslado",
  viaIngresoId: "la vía de ingreso",
  servicioOrigenId: "el servicio de origen",
  destinoSolicitadoId: "el recinto de destino",
  tipoMovilReqId: "el tipo de móvil requerido",
  salaCamaOrigen: "la sala o cama de origen",
  observaciones: "las observaciones",
};

const descripcionCampo = (campo: string): string => NOMBRE_CAMPO[campo] ?? "los datos";

export default function FormularioAltaSolicitud({ claves, vias, servicios, destinos, tiposMovil }: Props) {
  const [valores, setValores] = useState(FORMULARIO_VACIO);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [folio, setFolio] = useState<number | null>(null);
  const [hallazgos, setHallazgos] = useState<HallazgoPii[] | null>(null);

  const actualizar =
    (campo: keyof typeof FORMULARIO_VACIO) =>
    (evento: { currentTarget: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement }) => {
      const { value } = evento.currentTarget;
      setValores((previos) => ({ ...previos, [campo]: value }));
    };

  const enviar = async (evento: Event) => {
    evento.preventDefault();
    setError(null);
    setHallazgos(null);

    const validado = esquemaAltaSolicitud.safeParse({
      claveId: Number(valores.claveId),
      viaIngresoId: Number(valores.viaIngresoId),
      servicioOrigenId: Number(valores.servicioOrigenId),
      destinoSolicitadoId: Number(valores.destinoSolicitadoId),
      tipoMovilReqId: Number(valores.tipoMovilReqId),
      pacienteCodigo: valores.pacienteCodigo,
      salaCamaOrigen: valores.salaCamaOrigen,
      observaciones: valores.observaciones,
    });

    if (!validado.success) {
      const campo = String(validado.error.issues[0]?.path[0] ?? "");
      setError(`Revisa ${descripcionCampo(campo)}.`);
      return;
    }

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
        setFolio(resultado.folio);
      } else if (resultado.tipo === "pii") {
        setHallazgos(resultado.hallazgos);
      } else {
        setError(resultado.mensaje);
      }
    } catch {
      setError("No se pudo registrar la solicitud. Intenta nuevamente.");
    } finally {
      setEnviando(false);
    }
  };

  if (folio !== null) {
    return (
      <div class="mt-6 space-y-4">
        <p role="status" class="rounded border border-emerald-300 bg-emerald-50 p-4 text-emerald-900">
          Solicitud registrada. Folio N.º {folio}.
        </p>
        <button
          type="button"
          class="rounded bg-slate-800 px-4 py-2 text-white"
          onClick={() => {
            setFolio(null);
            setValores(FORMULARIO_VACIO);
          }}
        >
          Registrar otra
        </button>
      </div>
    );
  }

  return (
    <form class="mt-6 space-y-5" onSubmit={enviar}>
      {hallazgos && (
        <div role="alert" class="space-y-2 rounded border border-amber-400 bg-amber-50 p-4 text-amber-900">
          <p>
            El texto parece contener datos personales y no se guardará. Usa códigos sintéticos (por
            ejemplo, PAC-0001) y corrige antes de continuar:
          </p>
          <ul class="list-disc pl-5">
            {hallazgos.map((hallazgo, indice) => (
              <li key={indice}>
                Posible {hallazgo.tipo === "run" ? "RUN/RUT" : "nombre"} en {descripcionCampo(hallazgo.campo)}: «
                {hallazgo.fragmento}»
              </li>
            ))}
          </ul>
          <button type="button" class="underline" onClick={() => setHallazgos(null)}>
            Entendido
          </button>
        </div>
      )}

      {error && (
        <p role="alert" class="rounded border border-red-400 bg-red-50 p-4 text-red-900">
          {error}
        </p>
      )}

      {servicios.length === 0 && (
        <p class="rounded border border-slate-300 bg-slate-50 p-4 text-slate-700">
          No hay servicios cargados en este entorno; carga el catálogo de la unidad o la semilla de
          demostración.
        </p>
      )}

      <div>
        <label for="pacienteCodigo" class="block text-sm font-medium text-slate-700">
          Código sintético del paciente (ej.: PAC-0001)
        </label>
        <input
          id="pacienteCodigo"
          type="text"
          required
          maxlength={12}
          value={valores.pacienteCodigo}
          onChange={actualizar("pacienteCodigo")}
          class="mt-1 w-full rounded border border-slate-300 px-3 py-2"
        />
      </div>

      <div>
        <label for="claveId" class="block text-sm font-medium text-slate-700">
          Clave de traslado
        </label>
        <select
          id="claveId"
          required
          value={valores.claveId}
          onChange={actualizar("claveId")}
          class="mt-1 w-full rounded border border-slate-300 px-3 py-2"
        >
          <option value="">Selecciona una clave</option>
          {claves.map((opcion) => (
            <option key={opcion.id} value={opcion.id}>
              {opcion.etiqueta}
            </option>
          ))}
        </select>
      </div>

      <div>
        <label for="viaIngresoId" class="block text-sm font-medium text-slate-700">
          Vía de ingreso
        </label>
        <select
          id="viaIngresoId"
          required
          value={valores.viaIngresoId}
          onChange={actualizar("viaIngresoId")}
          class="mt-1 w-full rounded border border-slate-300 px-3 py-2"
        >
          <option value="">Selecciona una vía</option>
          {vias.map((opcion) => (
            <option key={opcion.id} value={opcion.id}>
              {opcion.etiqueta}
            </option>
          ))}
        </select>
      </div>

      <div>
        <label for="servicioOrigenId" class="block text-sm font-medium text-slate-700">
          Servicio de origen
        </label>
        <select
          id="servicioOrigenId"
          required
          value={valores.servicioOrigenId}
          onChange={actualizar("servicioOrigenId")}
          class="mt-1 w-full rounded border border-slate-300 px-3 py-2"
        >
          <option value="">Selecciona un servicio</option>
          {servicios.map((opcion) => (
            <option key={opcion.id} value={opcion.id}>
              {opcion.etiqueta}
            </option>
          ))}
        </select>
      </div>

      <div>
        <label for="salaCamaOrigen" class="block text-sm font-medium text-slate-700">
          Sala o cama de origen (opcional)
        </label>
        <input
          id="salaCamaOrigen"
          type="text"
          maxlength={20}
          value={valores.salaCamaOrigen}
          onChange={actualizar("salaCamaOrigen")}
          class="mt-1 w-full rounded border border-slate-300 px-3 py-2"
        />
      </div>

      <div>
        <label for="destinoSolicitadoId" class="block text-sm font-medium text-slate-700">
          Recinto de destino
        </label>
        <select
          id="destinoSolicitadoId"
          required
          value={valores.destinoSolicitadoId}
          onChange={actualizar("destinoSolicitadoId")}
          class="mt-1 w-full rounded border border-slate-300 px-3 py-2"
        >
          <option value="">Selecciona un recinto</option>
          {destinos.map((opcion) => (
            <option key={opcion.id} value={opcion.id}>
              {opcion.etiqueta}
            </option>
          ))}
        </select>
      </div>

      <div>
        <label for="tipoMovilReqId" class="block text-sm font-medium text-slate-700">
          Tipo de móvil requerido
        </label>
        <select
          id="tipoMovilReqId"
          required
          value={valores.tipoMovilReqId}
          onChange={actualizar("tipoMovilReqId")}
          class="mt-1 w-full rounded border border-slate-300 px-3 py-2"
        >
          <option value="">Selecciona un tipo</option>
          {tiposMovil.map((opcion) => (
            <option key={opcion.id} value={opcion.id}>
              {opcion.etiqueta}
            </option>
          ))}
        </select>
      </div>

      <div>
        <label for="observaciones" class="block text-sm font-medium text-slate-700">
          Observaciones (opcional)
        </label>
        <textarea
          id="observaciones"
          rows={3}
          maxlength={2000}
          value={valores.observaciones}
          onChange={actualizar("observaciones")}
          class="mt-1 w-full rounded border border-slate-300 px-3 py-2"
        />
      </div>

      <button
        type="submit"
        disabled={enviando}
        class="rounded bg-slate-800 px-4 py-2 text-white disabled:opacity-60"
      >
        {enviando ? "Registrando…" : "Registrar solicitud"}
      </button>
    </form>
  );
}
