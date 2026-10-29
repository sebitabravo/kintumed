import { crearNombreCachePaginasPwa } from "./cache-name.mjs";

declare const __PWA_BUILD_ID__: string;

const CLAVE_USUARIO_PWA = "kintumed_pwa_uid";

export const NOMBRE_CACHE_PAGINAS_PWA = crearNombreCachePaginasPwa(
  typeof __PWA_BUILD_ID__ === "undefined" ? "desarrollo" : __PWA_BUILD_ID__,
);

export { crearNombreCachePaginasPwa };

interface OpcionesPurga {
  cacheStorage?: Pick<CacheStorage, "delete">;
  nombreCache?: string;
}

interface OpcionesUsuarioPwa extends OpcionesPurga {
  storage?: Pick<Storage, "getItem" | "setItem">;
}

export async function purgarPaginasPwa(opciones: OpcionesPurga = {}): Promise<boolean> {
  try {
    const cacheStorage = opciones.cacheStorage ?? globalThis.caches;
    const nombreCache = opciones.nombreCache ?? NOMBRE_CACHE_PAGINAS_PWA;
    return await cacheStorage.delete(nombreCache);
  } catch {
    return false;
  }
}

export async function sincronizarUsuarioPwa(
  usuarioActual: string,
  opciones: OpcionesUsuarioPwa = {},
): Promise<void> {
  const opcionesPurga = {
    cacheStorage: opciones.cacheStorage,
    nombreCache: opciones.nombreCache,
  };

  try {
    const storage = opciones.storage ?? globalThis.localStorage;
    const usuarioAnterior = storage.getItem(CLAVE_USUARIO_PWA);
    if (usuarioAnterior && usuarioAnterior !== usuarioActual) {
      await purgarPaginasPwa(opcionesPurga);
    }
    storage.setItem(CLAVE_USUARIO_PWA, usuarioActual);
  } catch {
    await purgarPaginasPwa(opcionesPurga);
  }
}
