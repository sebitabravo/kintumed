import { useEffect, useRef, useState } from "preact/hooks";
import Spinner from "@/components/ui/Spinner";
import { emitirToast } from "@/components/ui/toast";
import { vibrarConfirmacion } from "@/components/ui/vibracion";
import {
  ANILLO_FOCO,
  BOTON_PRIMARIO,
  CAMPO,
  claseAviso,
  ETIQUETA_CAMPO,
  TARJETA,
} from "@/components/ui/clases";
import { construirEntrega, enEntrega, type ErroresCampo } from "@/lib/fat/registro-campo";
import type { StoreCola } from "@/lib/sync/store-cola";
import type { Recinto } from "@/lib/supabase/recintos";
import { suscribirEstadoFicha } from "./estado-ficha";
import { reforzarFormularioBloqueado } from "./formulario-bloqueado";
import { abrirStoreCola } from "./sync/abrirStoreCola";
import { avisoRegistro, faseAvisoSync, type ClaseAvisoRegistro } from "./sync/textos";

interface Props {
  atencionId: string;
  usuarioId: string;
  versionManifiesto: string;
  estadoAtencion: string;
  hitoEntregaRegistrado: boolean;
  recintos: Recinto[] | null;
  destinoRecintoId: number | null;
  receptorRegistrado: boolean;
}

type Tono = "exito" | "neutro" | "error";
type Aviso = { tono: Tono; texto: string };

const MENSAJE_FUERA_DE_ENTREGA =
  "La entrega se registra con la atención en curso o entregada.";
const MENSAJE_SIN_COLA =
  "No se pudo abrir la cola local; los eventos no se pueden guardar en este dispositivo.";
const MENSAJE_GUARDADO =
  "No se pudo guardar la entrega en este dispositivo. Intente nuevamente.";
const MENSAJE_CATALOGO_FALLIDO =
  "No se pudo cargar el catálogo de recintos. Recargue la ficha para intentarlo nuevamente.";
const MENSAJE_YA_REGISTRADA = "La entrega y el receptor ya están registrados.";

// Sin señal de éxito para una entrega sin conformidad (DESIGN.md, Entrega declarada y recepción confirmada).
const claseAvisoRegistro = (conforme: boolean): ClaseAvisoRegistro => (conforme ? "recepcion" : "entrega");

type Valores = {
  recintoId: string;
  receptorNombre: string;
  receptorCargo: string;
  conforme: boolean;
  observacion: string;
};

export default function RegistroEntrega({
  atencionId,
  usuarioId,
  versionManifiesto,
  estadoAtencion,
  hitoEntregaRegistrado,
  recintos,
  destinoRecintoId,
  receptorRegistrado,
}: Props) {
  const [estado, setEstado] = useState(estadoAtencion);
  const [store, setStore] = useState<StoreCola | null>(null);
  const [colaFallida, setColaFallida] = useState(false);
  const [valores, setValores] = useState<Valores>({
    recintoId: destinoRecintoId !== null ? String(destinoRecintoId) : "",
    receptorNombre: "",
    receptorCargo: "",
    conforme: false,
    observacion: "",
  });
  const [errores, setErrores] = useState<ErroresCampo>({});
  const [aviso, setAviso] = useState<Aviso | null>(null);
  const [enviando, setEnviando] = useState(false);
  const guardando = useRef(false);
  const [registrada, setRegistrada] = useState(false);
  const seguimiento = useRef<{ ids: string[]; clase: ClaseAvisoRegistro } | null>(null);

  const habilitado = enEntrega(estado);
  const sinCatalogo = recintos !== null && recintos.length === 0;
  const bloqueado =
    !habilitado || enviando || registrada || receptorRegistrado || store === null || recintos === null || sinCatalogo;

  useEffect(() => suscribirEstadoFicha(atencionId, setEstado), [atencionId]);

  useEffect(() => {
    let activo = true;
    let desuscribir = (): void => undefined;
    abrirStoreCola(usuarioId, versionManifiesto)
      .then((nuevo) => {
        if (!activo) return;
        setStore(nuevo);
        desuscribir = nuevo.suscribirse(() => {
          const actual = seguimiento.current;
          if (!actual) return;
          void Promise.all([nuevo.leerEventos(), nuevo.leerAcuses(actual.ids)]).then(([lista, acuses]) => {
            if (!activo || seguimiento.current !== actual) return;
            const fase = faseAvisoSync(actual.ids, lista, acuses);
            if (!fase || fase === "pendiente") return;
            setAviso(avisoRegistro(actual.clase, fase));
          }).catch(() => undefined);
        });
      })
      .catch(() => {
        if (activo) setColaFallida(true);
      });
    return () => {
      activo = false;
      desuscribir();
    };
  }, [usuarioId, versionManifiesto]);

  useEffect(() => {
    if (bloqueado) reforzarFormularioBloqueado("form-entrega");
  });

  // Foco al primer error; el elemento ya existe cuando el efecto corre.
  useEffect(() => {
    const primero = Object.keys(errores)[0];
    if (primero) document.getElementById(`entrega-${primero}`)?.focus();
  }, [errores]);

  const actualizarValor = <K extends keyof Valores>(campo: K, valor: Valores[K]): void => {
    setValores({ ...valores, [campo]: valor });
    if (errores[campo]) {
      const resto = { ...errores };
      delete resto[campo];
      setErrores(resto);
    }
  };

  async function registrarEntrega(evento: Event) {
    evento.preventDefault();
    if (bloqueado || guardando.current || !store) return;
    const resultado = construirEntrega({
      recintoId: valores.recintoId,
      receptorNombre: valores.receptorNombre,
      receptorCargo: valores.receptorCargo,
      conforme: valores.conforme,
      observacion: valores.observacion,
    });
    if (!resultado.ok) {
      setAviso(null);
      setErrores(resultado.errores);
      return;
    }
    setErrores({});
    setAviso(null);
    guardando.current = true;
    setEnviando(true);
    try {
      const base = { agregado: "atencion", agregadoId: atencionId };
      const operacion = { ...base, tipo: "entrega", datos: resultado.datos };
      const entradas = hitoEntregaRegistrado ? [operacion] : [
        { ...base, tipo: "hito_entrega", datos: { tipoHito: "entrega" } },
        operacion,
      ];
      const ids = (await store.encolarLote(entradas)).map(({ evento }) => evento.id);
      const clase = claseAvisoRegistro(resultado.datos.conforme);
      seguimiento.current = { ids, clase };
      setRegistrada(true);
      setAviso(avisoRegistro(clase, "pendiente"));
      // Sin tono de éxito cuando no hay conformidad (DESIGN.md, Entrega declarada y recepción confirmada).
      vibrarConfirmacion();
      emitirToast(
        resultado.datos.conforme ? "Recepción conforme guardada" : "Entrega guardada sin conformidad",
        resultado.datos.conforme ? "exito" : "info",
      );
      void Promise.all([store.leerEventos(), store.leerAcuses(ids)]).then(([lista, acuses]) => {
        if (seguimiento.current?.ids !== ids) return;
        const fase = faseAvisoSync(ids, lista, acuses);
        if (fase && fase !== "pendiente") setAviso(avisoRegistro(clase, fase));
      }).catch(() => undefined);
    } catch {
      seguimiento.current = null;
      setAviso({ tono: "error", texto: MENSAJE_GUARDADO });
    } finally {
      guardando.current = false;
      setEnviando(false);
    }
  }

  return (
    <section aria-labelledby="entrega-titulo" class={`${TARJETA} p-4 sm:p-6`}>
      <h2 id="entrega-titulo" class="text-heading-small font-semibold text-ink">
        Entrega y receptor
      </h2>

      {receptorRegistrado && (
        <p role="status" class={`mt-3 ${claseAviso("neutro")}`}>
          {MENSAJE_YA_REGISTRADA}
        </p>
      )}
      {!habilitado && !receptorRegistrado && (
        <p role="status" class={`mt-3 ${claseAviso("neutro")}`}>
          {MENSAJE_FUERA_DE_ENTREGA}
        </p>
      )}
      {colaFallida && (
        <p role="alert" class={`mt-3 ${claseAviso("error")}`}>
          {MENSAJE_SIN_COLA}
        </p>
      )}
      {recintos === null && (
        <p role="alert" class={`mt-3 ${claseAviso("error")}`}>
          {MENSAJE_CATALOGO_FALLIDO}
        </p>
      )}
      {sinCatalogo && (
        <p role="status" class="mt-3 text-base text-body">
          No hay recintos vigentes en el catálogo. Consulte con la operadora.
        </p>
      )}

      {!receptorRegistrado && (
      <form
        id="form-entrega"
        autoComplete="off"
        class="mt-4 grid gap-4 sm:grid-cols-2"
        onSubmit={registrarEntrega}
        noValidate
      >
        <div class="min-w-0 space-y-1 sm:col-span-2">
          <label for="entrega-recintoId" class={ETIQUETA_CAMPO}>
            Recinto de entrega
          </label>
          <select
            id="entrega-recintoId"
            name="recintoId"
            class={CAMPO}
            disabled={bloqueado}
            value={valores.recintoId}
            onChange={(e) => actualizarValor("recintoId", e.currentTarget.value)}
            aria-invalid={errores.recintoId ? "true" : undefined}
            aria-describedby={errores.recintoId ? "error-entrega-recintoId" : undefined}
          >
            <option value="">Seleccione un recinto</option>
            {(recintos ?? []).map((recinto) => (
              <option value={String(recinto.id)} key={recinto.id}>
                {recinto.nombre}
              </option>
            ))}
          </select>
          {errores.recintoId && (
            <p id="error-entrega-recintoId" role="alert" class="text-base font-medium text-ink">
              {errores.recintoId}
            </p>
          )}
        </div>

        <div class="min-w-0 space-y-1">
          <label for="entrega-receptorNombre" class={ETIQUETA_CAMPO}>
            Nombre del receptor
          </label>
          <input
            id="entrega-receptorNombre"
            name="receptorNombre"
            type="text"
            maxLength={80}
            autoComplete="off"
            autoCapitalize="words"
            enterKeyHint="next"
            class={CAMPO}
            disabled={bloqueado}
            value={valores.receptorNombre}
            onInput={(e) => actualizarValor("receptorNombre", e.currentTarget.value)}
            aria-invalid={errores.receptorNombre ? "true" : undefined}
            aria-describedby={errores.receptorNombre ? "error-entrega-receptorNombre" : undefined}
          />
          {errores.receptorNombre && (
            <p id="error-entrega-receptorNombre" role="alert" class="text-base font-medium text-ink">
              {errores.receptorNombre}
            </p>
          )}
        </div>

        <div class="min-w-0 space-y-1">
          <label for="entrega-receptorCargo" class={ETIQUETA_CAMPO}>
            Cargo del receptor
          </label>
          <input
            id="entrega-receptorCargo"
            name="receptorCargo"
            type="text"
            maxLength={60}
            autoComplete="off"
            enterKeyHint="done"
            class={CAMPO}
            disabled={bloqueado}
            value={valores.receptorCargo}
            onInput={(e) => actualizarValor("receptorCargo", e.currentTarget.value)}
            aria-invalid={errores.receptorCargo ? "true" : undefined}
            aria-describedby={errores.receptorCargo ? "error-entrega-receptorCargo" : undefined}
          />
          {errores.receptorCargo && (
            <p id="error-entrega-receptorCargo" role="alert" class="text-base font-medium text-ink">
              {errores.receptorCargo}
            </p>
          )}
        </div>

        <label class="sm:col-span-2 flex min-h-11 items-center gap-3 text-base text-ink">
          <input
            id="entrega-conforme"
            name="conforme"
            type="checkbox"
            class={`h-5 w-5 ${ANILLO_FOCO}`}
            disabled={bloqueado}
            checked={valores.conforme}
            onChange={(e) => {
              const conforme = e.currentTarget.checked;
              setValores({ ...valores, conforme });
              if (conforme && errores.observacion) {
                const resto = { ...errores };
                delete resto.observacion;
                setErrores(resto);
              }
            }}
          />
          El receptor conforma la entrega
        </label>

        {!valores.conforme && (
          <div class="min-w-0 space-y-1 sm:col-span-2">
            <label for="entrega-observacion" class={ETIQUETA_CAMPO}>
              Observación (obligatoria si el receptor no conforma)
            </label>
            <textarea
              id="entrega-observacion"
              name="observacion"
              rows={3}
              maxLength={200}
              autoComplete="off"
              class={`${CAMPO} py-2`}
              disabled={bloqueado}
              value={valores.observacion}
              onInput={(e) => actualizarValor("observacion", e.currentTarget.value)}
              aria-invalid={errores.observacion ? "true" : undefined}
              aria-describedby={errores.observacion ? "error-entrega-observacion" : undefined}
            />
            {errores.observacion && (
              <p id="error-entrega-observacion" role="alert" class="text-base font-medium text-ink">
                {errores.observacion}
              </p>
            )}
          </div>
        )}

        <div class="sm:col-span-2">
          <button id="entrega-enviar" type="submit" class={BOTON_PRIMARIO} disabled={bloqueado}>
            {enviando && <Spinner />}
            <span>{enviando ? "Registrando entrega…" : "Registrar entrega"}</span>
          </button>
        </div>

        {!store && !colaFallida && habilitado && (
          <p role="status" class="sm:col-span-2 text-base text-body">
            Abriendo cola local…
          </p>
        )}
        {aviso && (
          <p
            role={aviso.tono === "error" ? "alert" : "status"}
            class={`sm:col-span-2 ${claseAviso(aviso.tono)}`}
          >
            {aviso.texto}
          </p>
        )}
      </form>
      )}
    </section>
  );
}
