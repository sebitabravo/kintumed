export const PREFIJO_CACHE_PAGINAS_PWA = "kintumed-pwa-paginas-";

/** @param {string} identificadorBuild */
export function crearNombreCachePaginasPwa(identificadorBuild) {
  return `${PREFIJO_CACHE_PAGINAS_PWA}${identificadorBuild}`;
}
