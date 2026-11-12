import { useEffect, useState } from "preact/hooks";
import type { Fat } from "@/lib/supabase/fat";
import { esquemaResumenCierre } from "@/lib/supabase/cierre";
import FatHitos, { registrarHito, type RegistradorHito } from "./FatHitos";
import { aplicarHitosEnCola } from "./hitos-cola";
import { abrirStoreCola } from "./sync/abrirStoreCola";

interface Props {
  fat: Fat;
  usuarioId: string;
  versionManifiesto: string;
}

// Los hitos van a la cola local y se sincronizan con señal (RF-38, CU-17, Fig. 9). Al abrir la ficha se suman
// los que siguen pendientes, para que el orden de la secuencia no dependa de haberla recargado.
export default function FatHitosCola({ fat, usuarioId, versionManifiesto }: Props) {
  const [efectiva, setEfectiva] = useState<Fat>(fat);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let activo = true;
    // Al abrir la cola ya pudo enviar lo pendiente. Si el servidor tiene hitos que el HTML no, la ficha se recarga
    // para no ofrecer de nuevo un hito aceptado (se duplicaría con otro UUID).
    const hayDesfase = async (): Promise<boolean> => {
      try {
        const respuesta = await fetch(`/api/atenciones/${encodeURIComponent(fat.id)}/cierre`);
        if (!respuesta.ok) return false;
        const validado = esquemaResumenCierre.safeParse(await respuesta.json());
        if (!validado.success) return false;
        const faltantes = new Set(validado.data.faltantes);
        return fat.hitos.some((hito) => !hito.registrado && !faltantes.has(`hito_${hito.codigo}`));
      } catch {
        return false;
      }
    };

    abrirStoreCola(usuarioId, versionManifiesto)
      .then(async (store) => {
        const eventos = await store.leerEventos();
        if (!activo) return;
        if (await hayDesfase()) {
          if (activo) window.location.reload();
          return;
        }
        const aplicada = aplicarHitosEnCola(fat, eventos);
        if (aplicada === fat) return;
        setEfectiva(aplicada);
        setVersion((actual) => actual + 1);
      })
      .catch(() => undefined);
    return () => {
      activo = false;
    };
  }, [fat, usuarioId, versionManifiesto]);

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
    });
    return { id: evento.id, tipoHito: codigo, ocurridoEn: evento.ocurridoEn, pendiente: true };
  };

  return <FatHitos key={version} fat={efectiva} registrar={registrar} />;
}
