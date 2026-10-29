import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { getPwaBuildId } from "./build-id.mjs";
import {
  crearNombreCachePaginasPwa,
  PREFIJO_CACHE_PAGINAS_PWA,
} from "../../src/lib/pwa/cache-name.mjs";

const rutaSw = resolve("dist/client/sw.js");
const marca = "kintumed-pwa-cache-cleanup-v1";
const nombreCacheActual = crearNombreCachePaginasPwa(getPwaBuildId());
const codigoLimpieza = `
/* ${marca} */
;if(!self.__${marca.replaceAll("-", "_")}){
  self.__${marca.replaceAll("-", "_")} = true;
  self.addEventListener("activate", (event) => {
    event.waitUntil(caches.keys().then((nombres) => Promise.all(
      nombres
        .filter((nombre) =>
          (nombre.startsWith(${JSON.stringify(PREFIJO_CACHE_PAGINAS_PWA)}) &&
            nombre !== ${JSON.stringify(nombreCacheActual)}) ||
          nombre === "kintumed-pwa-shell-v1"
        )
        .map((nombre) => caches.delete(nombre)),
    )));
  });
}
`;

const contenido = readFileSync(rutaSw, "utf8")
  .replaceAll("nombreCachePaginasPwa", JSON.stringify(nombreCacheActual))
  .replaceAll("PREFIJO_CACHE_PAGINAS_PWA", JSON.stringify(PREFIJO_CACHE_PAGINAS_PWA));
if (!contenido.includes(marca)) writeFileSync(rutaSw, `${contenido}${codigoLimpieza}`, "utf8");
