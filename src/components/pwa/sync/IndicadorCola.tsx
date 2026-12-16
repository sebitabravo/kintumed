import { useEffect, useState } from "preact/hooks";
import Spinner from "@/components/ui/Spinner";
import { ANILLO_FOCO, BOTON_SECUNDARIO, claseAviso, ENLACE, TARJETA } from "@/components/ui/clases";
import { ErrorAlmacen, type ErrorAlmacenCodigo } from "@/lib/sync/almacen";
import { solicitarPersistencia } from "@/lib/sync/adaptadores/persistencia";
import type { EstadoIndicadorCola } from "@/lib/sync/cola";
import type { StoreCola } from "@/lib/sync/store-cola";
import { abrirStoreCola } from "./abrirStoreCola";
import { textoContador, textoEstado } from "./textos";

interface Props {
  usuarioId?: string;
  versionManifiesto: string;
}

let persistenciaSolicitada = false;

export default function IndicadorCola({ usuarioId = "", versionManifiesto }: Props) {
  const [estado, setEstado] = useState<EstadoIndicadorCola | null>(null);
  const [store, setStore] = useState<StoreCola | null>(null);
  const [falloAlmacen, setFalloAlmacen] = useState<ErrorAlmacenCodigo | null>(null);
  const [confirmandoDescarte, setConfirmandoDescarte] = useState(false);
  const [errorDescarte, setErrorDescarte] = useState(false);

  const descartar = async (): Promise<void> => {
    setErrorDescarte(false);
    try {
      await store?.descartarEnRevision();
      setConfirmandoDescarte(false);
    } catch {
      setErrorDescarte(true);
    }
  };

  useEffect(() => {
    let activo = true;
    let desuscribir: (() => void) | null = null;

    if (!usuarioId) {
      setEstado({ pendientes: 0, enRevision: 0, sincronizando: false });
      return;
    }

    if (!persistenciaSolicitada && typeof navigator !== "undefined") {
      persistenciaSolicitada = true;
      void solicitarPersistencia(navigator);
    }

    void (async () => {
      try {
        const nuevoStore = await abrirStoreCola(usuarioId, versionManifiesto);

        if (!activo) return;
        setStore(nuevoStore);
        desuscribir = nuevoStore.suscribirse((nuevo) => {
          if (activo) setEstado(nuevo);
        });
      } catch (error) {
        if (activo) {
          setFalloAlmacen(error instanceof ErrorAlmacen ? error.codigo : "apertura_fallida");
        }
      }
    })();

    return () => {
      activo = false;
      desuscribir?.();
    };
  }, [usuarioId, versionManifiesto]);

  const vista: EstadoIndicadorCola | null =
    falloAlmacen !== null && !estado
      ? { pendientes: 0, enRevision: 0, sincronizando: false, error: "sin_almacen" }
      : estado;

  if (vista?.error === "sin_almacen") {
    return (
      <section data-indicador-cola class={`${TARJETA} border-alert-accent bg-alert-background mb-6 p-4`}>
        <p role="alert" aria-atomic="true" class="text-base text-ink">
          {textoEstado(vista, falloAlmacen ?? undefined)}
        </p>
      </section>
    );
  }

  const compactoEnReposo =
    vista !== null && vista.pendientes === 0 && vista.enRevision === 0 && !vista.error && !vista.sincronizando;

  if (compactoEnReposo) {
    return (
      <section data-indicador-cola class="mb-4">
        <div
          role="status"
          aria-live="polite"
          aria-atomic="true"
          class="inline-flex max-w-full items-center gap-2 rounded-pill border border-hairline bg-canvas px-3.5 py-1.5
              text-label font-medium text-body"
        >
          <span aria-hidden="true" class="size-2 shrink-0 rounded-full bg-finished-accent" />
          <span>{textoContador(vista)}</span>
        </div>
      </section>
    );
  }

  // Sin acceso a la cola o con otra cuenta no se puede afirmar que todo esté enviado: queda solo el aviso.
  const colaIncierta = vista !== null && vista.pendientes === 0 && vista.enRevision === 0 &&
    (vista.error === "error_almacen" || vista.error === "cuenta_cambiada" || vista.error === "error");

  return (
    <section data-indicador-cola class={`${TARJETA} mb-6 p-4`}>
      <div role="status" aria-live="polite" aria-atomic="true">
        {!colaIncierta && (
          <p class="text-base font-medium text-ink">
            {vista ? textoContador(vista) : "Revisando eventos pendientes."}
          </p>
        )}
        {vista && textoEstado(vista) && <p class="mt-1 text-base text-body">{textoEstado(vista)}</p>}
      </div>
      {vista && vista.pendientes > 0 && (
        <div class="mt-3 flex flex-wrap items-center gap-3">
          <button
            type="button"
            data-reintentar-cola
            disabled={vista.sincronizando}
            onClick={() => void store?.reintentar({ inmediato: true })}
            class={BOTON_SECUNDARIO}
          >
            {vista.sincronizando && <Spinner />}
            <span>Reintentar ahora</span>
          </button>
          {vista.error === "sesion_vencida" && (
            <a href="/login" class={ENLACE}>
              Volver a ingresar
            </a>
          )}
        </div>
      )}
      {vista && vista.enRevision > 0 && (
        <div class="mt-3 space-y-3">
          {!confirmandoDescarte ? (
            <button
              type="button"
              data-descartar-revision
              onClick={() => {
                setConfirmandoDescarte(true);
                queueMicrotask(() => document.querySelector<HTMLElement>("[data-confirmar-descarte]")?.focus());
              }}
              class={BOTON_SECUNDARIO}
            >
              Descartar eventos en revisión
            </button>
          ) : (
            <div role="group" aria-label="Confirmar descarte" class="space-y-3">
              <p class="text-base text-ink">
                Se eliminarán de este dispositivo los eventos que el servidor no aceptó. No se pueden recuperar.
              </p>
              <div class="flex flex-wrap gap-3">
                <button
                  type="button"
                  data-confirmar-descarte
                  onClick={() => void descartar()}
                  class={`inline-flex min-h-11 select-none touch-manipulation items-center justify-center gap-2
                    rounded-pill border border-alert-accent bg-alert-background px-5 text-base font-semibold
                    text-ink boton-presion hover:border-brand ${ANILLO_FOCO}`}
                >
                  Confirmar descarte
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setConfirmandoDescarte(false);
                    queueMicrotask(() => document.querySelector<HTMLElement>("[data-descartar-revision]")?.focus());
                  }}
                  class={BOTON_SECUNDARIO}
                >
                  Volver
                </button>
              </div>
            </div>
          )}
          {errorDescarte && (
            <p role="alert" class={claseAviso("error")}>
              No se pudo descartar. Intente nuevamente.
            </p>
          )}
        </div>
      )}
    </section>
  );
}
