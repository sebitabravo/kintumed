import assert from "node:assert/strict";
import { existsSync, readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { gzipSync } from "node:zlib";

const raizCliente = resolve(".vercel/output/static");
const rutaSw = resolve(raizCliente, "sw.js");
const sw = readFileSync(rutaSw, "utf8");
const bloquePrecache = sw.match(/precacheAndRoute\(\[(.*?)\],\{directoryIndex:/s)?.[1];
assert.ok(bloquePrecache, "El Service Worker debe tener una lista de precache inspeccionable.");

const entradas = [...bloquePrecache.matchAll(/\{url:"([^"]+)",revision:(?:null|"[^"]+")\}/g)];
assert.ok(entradas.length > 0, "El precache debe contener archivos.");
const urls = entradas.map(([, url]) => url);
const rutasHtml = urls.filter((url) => !/\.[a-z0-9]+$/i.test(url));
assert.deepEqual(rutasHtml, ["pwa/sin-conexion"]);
assert.ok(urls.includes("pwa/sin-conexion"), "El fallback offline debe estar precacheado.");
assert.ok(!urls.some((url) => url.startsWith("api/")), "La API no debe entrar al precache.");

assert.match(sw, /maxAgeSeconds:3600/, "Las fichas deben vencer a la hora.");
assert.match(sw, /NetworkFirst/, "Las páginas PWA deben usar NetworkFirst.");
assert.match(sw, /networkTimeoutSeconds:3/, "NetworkFirst debe esperar tres segundos.");
assert.match(sw, /PrecacheFallbackPlugin/);
assert.match(sw, /cacheWillUpdate/, "Las respuestas redirigidas no deben entrar al caché runtime.");
assert.match(sw, /\.redirected/, "La regla de caché debe revisar si la respuesta fue redirigida.");
assert.match(sw, /redirected/, "No se deben cachear respuestas redirigidas.");
assert.match(sw, /fetchDidSucceed/, "La respuesta de /login debe invalidar el caché.");
assert.match(sw, /\/login/);
assert.match(sw, /kintumed-pwa-paginas-[a-f0-9]{12}/);
assert.match(sw, /kintumed-pwa-cache-cleanup-v1/);
assert.doesNotMatch(sw, /cacheName:"kintumed-pwa-shell-v1"/);
assert.doesNotMatch(sw, /kintumed-pwa-paginas-v1/);
assert.doesNotMatch(sw, /nombreCachePaginasPwa|PREFIJO_CACHE_PAGINAS_PWA/);

let gzipBytes = 0;
for (const url of urls) {
  let rutaArchivo = resolve(raizCliente, url);
  if (existsSync(rutaArchivo) && statSync(rutaArchivo).isDirectory()) {
    rutaArchivo = resolve(rutaArchivo, "index.html");
  }
  if (!existsSync(rutaArchivo)) rutaArchivo = resolve(raizCliente, url, "index.html");
  gzipBytes += gzipSync(readFileSync(rutaArchivo)).byteLength;
}
assert.ok(gzipBytes <= 300_000, `El precache comprimido ocupa ${gzipBytes} bytes (límite 300000).`);
console.log(`Service Worker válido; ${urls.length} recursos precacheados, ${gzipBytes} bytes gzip.`);
