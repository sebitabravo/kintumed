import { useEffect, useState } from "preact/hooks";
import { BOTON_SECUNDARIO, ENLACE, TARJETA } from "@/components/ui/clases";
import { crearAlmacenIdb } from "@/lib/sync/adaptadores/almacen-idb";
import { crearTransporteHttp } from "@/lib/sync/adaptadores/transporte-http";
import type { EstadoIndicadorCola } from "@/lib/sync/cola";
import { obtenerStoreCola, type StoreCola } from "@/lib/sync/store-cola";
import { textoContador, textoEstado } from "./textos";

interface Props {
  usuarioId?: string;
  versionManifiesto: string;
}

export default function IndicadorCola({ usuarioId = "", versionManifiesto }: Props) {
  const [estado, setEstado] = useState<EstadoIndicadorCola | null>(null);
  const [store, setStore] = useState<StoreCola | null>(null);
  const [falloAlmacen, setFalloAlmacen] = useState(false);

  useEffect(() => {
    let activo = true;
    let desuscribir: (() => void) | null = null;

    if (!usuarioId) {
      setEstado({ pendientes: 0, enRevision: 0, sincronizando: false });
      return;
    }

    void (async () => {
      try {
        const almacen = await crearAlmacenIdb({ usuarioId, versionManifiesto });
        const nuevoStore = await obtenerStoreCola({
          usuarioId,
          versionManifiesto,
          almacen,
          transporte: crearTransporteHttp(),
        });

        if (!activo) return;
        setStore(nuevoStore);
        desuscribir = nuevoStore.suscribirse((nuevo) => {
          if (activo) setEstado(nuevo);
        });
      } catch {
        if (activo) setFalloAlmacen(true);
      }
    })();

    return () => {
      activo = false;
      desuscribir?.();
    };
  }, [usuarioId, versionManifiesto]);

  const vista: EstadoIndicadorCola | null =
    falloAlmacen && !estado
      ? { pendientes: 0, enRevision: 0, sincronizando: false, error: "sin_almacen" }
      : estado;

  if (vista?.error === "sin_almacen") {
    return (
      <section data-indicador-cola class={`${TARJETA} mb-6 p-4`}>
        <p role="alert" aria-atomic="true" class="text-base text-ink">
          {textoEstado(vista)}
        </p>
      </section>
    );
  }

  return (
    <section data-indicador-cola class={`${TARJETA} mb-6 p-4`}>
      <div role="status" aria-live="polite" aria-atomic="true">
        <p class="text-base font-medium text-ink">
          {vista ? textoContador(vista) : "Revisando eventos pendientes."}
        </p>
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
            Reintentar ahora
          </button>
          {vista.error === "sesion_vencida" && (
            <a href="/login" class={ENLACE}>
              Volver a ingresar
            </a>
          )}
        </div>
      )}
    </section>
  );
}
