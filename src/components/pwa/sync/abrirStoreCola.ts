import { crearAlmacenIdb } from "@/lib/sync/adaptadores/almacen-idb";
import { crearTransporteHttp } from "@/lib/sync/adaptadores/transporte-http";
import { obtenerDispositivoId } from "@/lib/sync/adaptadores/dispositivo-navegador";
import {
  asegurarUsuarioPwa,
  escucharCambioUsuarioPwa,
  leerUsuarioPwa,
} from "@/lib/sync/adaptadores/usuario-navegador";
import { obtenerStoreCola, type StoreCola } from "@/lib/sync/store-cola";

// Mismos parámetros que IndicadorCola: obtenerStoreCola devuelve el store ya activo para este usuario.
export async function abrirStoreCola(usuarioId: string, versionManifiesto: string): Promise<StoreCola> {
  asegurarUsuarioPwa(usuarioId);
  const almacen = await crearAlmacenIdb({ usuarioId, versionManifiesto });
  return obtenerStoreCola({
    usuarioId,
    versionManifiesto,
    almacen,
    transporte: crearTransporteHttp({ dispositivoId: () => obtenerDispositivoId(usuarioId) }),
    usuarioVigente: () => leerUsuarioPwa(usuarioId),
    alCambiarUsuario: escucharCambioUsuarioPwa,
  });
}
