import { crearNombreCachePaginasPwa, PREFIJO_CACHE_PAGINAS_PWA } from "./cache-name.mjs";

declare const __PWA_BUILD_ID__: string;

export const CLAVE_USUARIO_PWA = "kintumed_pwa_uid";

export const NOMBRE_CACHE_PAGINAS_PWA = crearNombreCachePaginasPwa(
  typeof __PWA_BUILD_ID__ === "undefined" ? "desarrollo" : __PWA_BUILD_ID__,
);

export { crearNombreCachePaginasPwa };

interface OpcionesPurga {
  cacheStorage?: Pick<CacheStorage, "delete"> & Partial<Pick<CacheStorage, "keys">>;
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

// Borra cada versión del caché de páginas, no solo la del build actual: el caché de un build anterior también es FAT.
export async function purgarTodasLasPaginasPwa(
  opciones: OpcionesPurga = {},
): Promise<boolean> {
  try {
    const cacheStorage = opciones.cacheStorage ?? globalThis.caches;
    if (typeof cacheStorage.keys !== "function") {
      return await purgarPaginasPwa(opciones);
    }
    const nombres = await cacheStorage.keys();
    await Promise.all(
      nombres.filter((n) => n.startsWith(PREFIJO_CACHE_PAGINAS_PWA)).map((n) => cacheStorage.delete(n)),
    );
    return true;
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
    const cambioUsuario = usuarioAnterior !== null && usuarioAnterior !== usuarioActual;
    storage.setItem(CLAVE_USUARIO_PWA, usuarioActual);
    if (cambioUsuario) {
      await purgarTodasLasPaginasPwa(opcionesPurga);
    }
  } catch {
    await purgarTodasLasPaginasPwa(opcionesPurga);
  }
}
