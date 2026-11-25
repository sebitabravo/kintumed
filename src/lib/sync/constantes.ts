export const NOMBRE_BD_COLA = "kintumed-sync";
export const VERSION_BD_COLA = 2;
export const ALMACEN_EVENTOS = "eventos";
export const ALMACEN_META = "meta";
export const CLAVE_VERSION_MANIFIESTO = "version_manifiesto";
export const EVENTO_COLA_ACTUALIZADA = "kintumed:cola-actualizada";
export const MAX_LOTE_SYNC = 50;
export const TIEMPO_LECTURA_PWA_MS = 3_000;
export const TIEMPO_MAXIMO_SYNC_MS = 15_000;
export const REINTENTO_ALMACEN_MS = 30_000;
// Limita la espera cuando otra pestaña conserva una conexión antigua durante la actualización.
export const BLOQUEO_APERTURA_MS = 10_000;

// `__PWA_BUILD_ID__` lo define Vite; en Node (tests unitarios) no existe y se usa una etiqueta estable.
export const VERSION_MANIFIESTO_PWA =
  typeof __PWA_BUILD_ID__ === "undefined" ? "desarrollo" : __PWA_BUILD_ID__;
