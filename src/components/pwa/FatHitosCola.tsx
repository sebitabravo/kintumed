import { TIEMPO_LECTURA_PWA_MS } from "@/lib/sync/constantes";
import { useEffect, useState } from "preact/hooks";
import type { Fat } from "@/lib/supabase/fat";
import { esquemaResumenCierre } from "@/lib/supabase/cierre";
import FatHitos, { registrarHito, type EstadoColaHitos, type RegistradorHito } from "./FatHitos";
import { aplicarHitosEnCola, incorporarHitosDeCola } from "./hitos-cola";
import { publicarEstadoFicha } from "./estado-ficha";
import { abrirStoreCola } from "./sync/abrirStoreCola";

interface Props {
  fat: Fat;
  usuarioId: string;
  versionManifiesto: string;
}

const AVISO_REVISION =
  "El servidor no aceptó un hito. Revise los eventos en revisión y recargue la ficha para ver su estado actual.";

// Los hitos van a la cola local y se sincronizan con señal (RF-38, CU-17, Fig. 9). Al abrir la ficha se suman
// los que siguen pendientes, para que el orden de la secuencia no dependa de haberla recargado.
export default function FatHitosCola({ fat, usuarioId, versionManifiesto }: Props) {
  const [efectiva, setEfectiva] = useState<Fat>(fat);
  const [estadoCola, setEstadoCola] = useState<EstadoColaHitos>("abriendo");
  const [aviso, setAviso] = useState<string | null>(null);
  // Última FAT que la isla de hitos conoce: incluye lo registrado en esta sesión, para que una reconciliación o un
  // montaje nuevo no lo pierda (un segundo toque generaría hito_duplicado).
  const [memoria] = useState<{ actual: Fat }>({ actual: fat });

  useEffect(() => {
    let activo = true;
    setEstadoCola("abriendo");
    // Al abrir la cola ya pudo enviar lo pendiente. Si el servidor tiene hitos que el HTML no, la ficha se recarga
    // para no ofrecer de nuevo un hito aceptado (se duplicaría con otro UUID).
    const leerResumen = async (): Promise<{ estado: string; faltantes: string[] } | null> => {
      try {
        const respuesta = await fetch(`/api/atenciones/${encodeURIComponent(fat.id)}/cierre`, {
          signal: AbortSignal.timeout(TIEMPO_LECTURA_PWA_MS),
        });
        if (!respuesta.ok) return null;
        const validado = esquemaResumenCierre.safeParse(await respuesta.json());
        return validado.success ? validado.data : null;
      } catch {
        return null;
      }
    };

    const hayDesfase = async (): Promise<boolean> => {
      const resumen = await leerResumen();
      if (!resumen) return false;
      const faltantes = new Set(resumen.faltantes);
      return fat.hitos.some((hito) => !hito.registrado && !faltantes.has(`hito_${hito.codigo}`));
    };

    let desuscribir = (): void => undefined;
    let lecturaVigente = 0;

    abrirStoreCola(usuarioId, versionManifiesto)
      .then(async (store) => {
        if (!activo) return;
        const eventos = await store.leerEventos();
        if (!activo) return;
        const aplicada = aplicarHitosEnCola(memoria.actual, eventos);
        if (aplicada !== memoria.actual) {
          memoria.actual = aplicada;
          setEfectiva(aplicada);
        }
        publicarEstadoFicha(fat.id, memoria.actual.estado);
        // Cada cambio de la cola suma hitos encolados por otra isla y reconcilia los ya aplicados. Se suscribe
        // después de la lectura inicial, para que ninguna reconciliación corra contra una FAT vieja.
        desuscribir = store.suscribirse(() => {
          const lectura = ++lecturaVigente;
          void store
            .leerEventos()
            .then(async (lista) => {
              if (!activo || lectura !== lecturaVigente) return;
              let siguiente = incorporarHitosDeCola(memoria.actual, lista);
              if (siguiente.rechazados.length > 0) {
                const resumen = await leerResumen();
                if (!activo || lectura !== lecturaVigente) return;
                // Sin contraste no se reactiva: un hito ya persistido no debe volver a ofrecerse.
                if (!resumen) {
                  setAviso(AVISO_REVISION);
                  return;
                }
                siguiente = incorporarHitosDeCola(memoria.actual, lista, resumen);
              }
              if (siguiente.rechazados.length > 0) setAviso(AVISO_REVISION);
              if (siguiente.fat !== memoria.actual) {
                memoria.actual = siguiente.fat;
                setEfectiva(siguiente.fat);
              }
              publicarEstadoFicha(fat.id, memoria.actual.estado);
            })
            .catch(() => undefined);
        });
        if (navigator.onLine !== false) {
          void hayDesfase().then((desfase) => {
            if (!activo) return;
            if (desfase) {
              window.location.reload();
              return;
            }
            setEstadoCola("lista");
          });
        } else {
          setEstadoCola("lista");
        }
      }, () => {
        if (activo) setEstadoCola("fallida");
      })
      .catch(() => {
        if (activo) setEstadoCola("sin_lectura");
      });
    return () => {
      activo = false;
      desuscribir();
    };
  }, [fat, usuarioId, versionManifiesto, memoria]);

  const registrar: RegistradorHito = async ({ codigo, id, ocurridoEn }) => {
    let store;
    try {
      store = await abrirStoreCola(usuarioId, versionManifiesto);
    } catch {
      // Sin cola local (almacenamiento bloqueado) el hito sigue entrando por el endpoint en línea.
      return registrarHito(fetch, fat.id, codigo, id, ocurridoEn);
    }
    const { evento } = await store.encolar({
      agregado: "atencion",
      agregadoId: fat.id,
      tipo: `hito_${codigo}`,
      datos: { tipoHito: codigo },
    }, { id, ahoraMs: Date.parse(ocurridoEn) });
    return { id: evento.id, tipoHito: codigo, ocurridoEn: evento.ocurridoEn, pendiente: true };
  };

  const actualizarFat = (actualizar: (actual: Fat) => Fat): void => {
    memoria.actual = actualizar(memoria.actual);
    setEfectiva(memoria.actual);
    publicarEstadoFicha(fat.id, memoria.actual.estado);
  };

  return (
    <>
      {aviso && (
        <p role="alert" class="mb-4 text-base font-medium text-ink">
          {aviso}
        </p>
      )}
      {/* La reconciliación no debe desmontar la isla y perder un envío en curso o su confirmación. */}
      <FatHitos fat={efectiva} registrar={registrar} estadoCola={estadoCola} alRegistrar={actualizarFat} />
    </>
  );
}
