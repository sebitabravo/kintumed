import { useEffect, useState } from "preact/hooks";
import { BOTON_SECUNDARIO, ENLACE, TARJETA } from "@/components/ui/clases";
import type { AlmacenCola } from "@/lib/sync/almacen";
import { crearAlmacenIdb } from "@/lib/sync/adaptadores/almacen-idb";
import {
  contarCola,
  type EstadoIndicadorCola,
} from "@/lib/sync/cola";
import { textoContador, textoEstado } from "./textos";
import { EVENTO_COLA_ACTUALIZADA } from "@/lib/sync/constantes";
import { crearSincronizador, type Sincronizador } from "@/lib/sync/sincronizador";
import { crearTransporteHttp } from "@/lib/sync/adaptadores/transporte-http";

interface Props {
  versionManifiesto: string;
}

interface Motor {
  almacen: AlmacenCola;
  sincronizador: Sincronizador;
}

// El motor y sus disparadores viven fuera del componente para sobrevivir a la navegación cliente:
// la cola se revisa una sola vez por pestaña aunque el indicador se vuelva a montar.
const suscriptores = new Set<(estado: EstadoIndicadorCola) => void>();
let motor: Motor | null = null;
let arranque: Promise<Motor> | null = null;
let ultimoEstado: EstadoIndicadorCola | null = null;
let disparadoresInstalados = false;

function notificar(estado: EstadoIndicadorCola): void {
  ultimoEstado = estado;
  suscriptores.forEach((suscriptor) => suscriptor(estado));
}

async function refrescarContador(): Promise<void> {
  if (!motor) return;
  const eventos = await motor.almacen.listar();
  notificar({ ...contarCola(eventos), sincronizando: false });
}

function reintentar(inmediato = true): void {
  if (motor) void motor.sincronizador.intentar({ inmediato });
}

function instalarDisparadores(): void {
  if (disparadoresInstalados) return;
  disparadoresInstalados = true;
  window.addEventListener("online", () => reintentar());
  window.addEventListener("pageshow", () => reintentar());
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") reintentar();
  });
  window.addEventListener(EVENTO_COLA_ACTUALIZADA, () => {
    void refrescarContador();
  });
}

async function abrirMotor(versionManifiesto: string): Promise<Motor> {
  if (motor) return motor;
  if (!arranque) {
    arranque = (async () => {
      const almacen = await crearAlmacenIdb(versionManifiesto);
      const sincronizador = crearSincronizador({
        almacen,
        transporte: crearTransporteHttp(),
        alCambiar: notificar,
      });
      motor = { almacen, sincronizador };
      instalarDisparadores();
      // Reabrir la app ignora la espera pendiente; una navegación interna conserva la reprogramación.
      void sincronizador.intentar({ inmediato: true });
      return motor;
    })().catch((error: unknown) => {
      arranque = null;
      throw error;
    });
  }
  return arranque;
}

export default function IndicadorCola({ versionManifiesto }: Props) {
  const [estado, setEstado] = useState<EstadoIndicadorCola | null>(null);
  const [falloAlmacen, setFalloAlmacen] = useState(false);

  useEffect(() => {
    let activo = true;
    const escuchar = (nuevo: EstadoIndicadorCola) => {
      if (activo) setEstado(nuevo);
    };
    suscriptores.add(escuchar);
    if (ultimoEstado) setEstado(ultimoEstado);

    void abrirMotor(versionManifiesto)
      .then(() => {
        if (activo && ultimoEstado) setEstado(ultimoEstado);
      })
      .catch(() => {
        if (activo) setFalloAlmacen(true);
      });

    return () => {
      activo = false;
      suscriptores.delete(escuchar);
    };
  }, [versionManifiesto]);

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
            onClick={() => reintentar()}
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
