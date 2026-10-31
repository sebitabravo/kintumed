// @ts-check
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { defineConfig } from "astro/config";
import preact from "@astrojs/preact";
import vercel from "@astrojs/vercel";
import tailwindcss from "@tailwindcss/vite";
import AstroPWA from "@vite-pwa/astro";
import { getPwaBuildId } from "./scripts/pwa/build-id.mjs";
import { finalizeServiceWorker } from "./scripts/pwa/finalizar-sw.mjs";
import { crearNombreCachePaginasPwa } from "./src/lib/pwa/cache-name.mjs";

const requireFromConfig = createRequire(import.meta.url);
const requireFromPwa = createRequire(requireFromConfig.resolve("@vite-pwa/astro"));
const rutaWorkboxWindow = path.resolve(
  path.dirname(requireFromPwa.resolve("workbox-window")),
  "workbox-window.prod.es5.mjs",
);

const manifiestoPwa = JSON.parse(
  readFileSync(new URL("./public/manifest.webmanifest", import.meta.url), "utf8"),
);
const pwaBuildId = getPwaBuildId();
const nombreCachePaginasPwa = crearNombreCachePaginasPwa(pwaBuildId);
// El adaptador de Vercel escribe .vercel/output en su propio astro:build:done. Un hook directo de esta
// integración corre antes y falla con ENOENT sobre .vercel/output/static/sw.js. Por eso se registra desde
// astro:config:setup, que la añade después del adaptador.
/** @type {import("astro").AstroIntegration} */
const finalizarServiceWorkerDespuesDeVercel = {
  name: "kintumed-pwa-finalize-service-worker",
  hooks: {
    "astro:config:setup": ({ updateConfig }) => {
      updateConfig({
        integrations: [
          {
            name: "kintumed-pwa-finalize-vercel-output",
            hooks: { "astro:build:done": finalizeServiceWorker },
          },
        ],
      });
    },
  },
};

export default defineConfig({
  output: "server",
  adapter: vercel(),
  security: { checkOrigin: true },
  // La barra de desarrollo flota sobre la esquina inferior y en 320 px intercepta los enlaces de la
  // bandeja; el servidor E2E usa su propio puerto y no la necesita.
  devToolbar: { enabled: process.env.E2E_PUERTO === undefined },
  integrations: [
    preact(),
    AstroPWA({
      registerType: "autoUpdate",
      injectRegister: null,
      manifest: manifiestoPwa,
      includeManifestIcons: false,
      workbox: {
        globPatterns: [
          "_astro/**/*.{js,css,woff2}",
          "icons/**/*.{svg,png}",
          "pwa/sin-conexion/index.html",
        ],
        // Sin exclusiones: 323186 bytes gzip. Esta lista mantiene el precache por debajo de 300000 bytes.
        globIgnores: [
          "**/source-sans-3-{cyrillic,cyrillic-ext,greek,greek-ext,vietnamese}*",
          "**/{BandejaSolicitudes,SuspensionSolicitud,SuspenderPorCupo,ReprogramarSolicitud}*",
          "**/{FormularioIntentoCama,FormularioAltaSolicitud,EvaluacionSolicitud,ClientRouter}*",
          "**/pii.*",
        ],
        // Sin fallback al home (/): la navegación offline a la FAT sirve desde caché sin caer al inicio.
        navigateFallback: null,
        cleanupOutdatedCaches: true,
        runtimeCaching: [
          {
            urlPattern: ({ url, request, sameOrigin }) => {
              return (
                sameOrigin &&
                !url.pathname.startsWith("/api/") &&
                (url.pathname === "/pwa" || url.pathname.startsWith("/pwa/")) &&
                (request.mode === "navigate" ||
                  request.destination === "document" ||
                  (request.headers.get("accept") ?? "").includes("text/html"))
              );
            },
            handler: "NetworkFirst",
            options: {
              cacheName: nombreCachePaginasPwa,
              networkTimeoutSeconds: 3,
              cacheableResponse: { statuses: [200] },
              expiration: { maxEntries: 30, maxAgeSeconds: 3600 },
              precacheFallback: { fallbackURL: "/pwa/sin-conexion" },
              plugins: [
                {
                  cacheWillUpdate: async ({ response }) =>
                    (response.redirected ? null : response),
                  cacheKeyWillBeUsed: async ({ request }) => {
                    const url = new URL(request.url);
                    const sinBarra =
                      url.pathname.length > 1 && url.pathname.endsWith("/")
                        ? url.pathname.slice(0, -1)
                        : url.pathname;
                    const singular = sinBarra.match(/^\/pwa\/atencion\/([^/]+)$/);
                    url.pathname =
                      singular && singular[1] ? `/pwa/atenciones/${singular[1]}` : sinBarra;
                    url.search = "";
                    return url.toString();
                  },
                  // Este callback se serializa dentro del SW: no puede usar constantes de este módulo.
                  // El prefijo va literal y debe coincidir con PREFIJO_CACHE_PAGINAS_PWA.
                  fetchDidSucceed: async ({ response }) => {
                    if (response.redirected && new URL(response.url).pathname === "/login") {
                      await Promise.all(
                        (await globalThis.caches.keys())
                          .filter((nombre) => nombre.startsWith("kintumed-pwa-paginas-"))
                          .map((nombre) => globalThis.caches.delete(nombre)),
                      );
                    }
                    return response;
                  },
                },
              ],
            },
          },
        ],
      },
      devOptions: {
        // El Service Worker de desarrollo solo se activa en E2E.
        enabled: process.env.E2E_PUERTO !== undefined,
        suppressWarnings: true,
        resolveTempFolder: () => path.join(os.tmpdir(), "kintumed-pwa-dev"),
      },
    }),
    finalizarServiceWorkerDespuesDeVercel,
  ],
  vite: {
    define: { __PWA_BUILD_ID__: JSON.stringify(pwaBuildId) },
    // La importación virtual del plugin necesita resolver su peer desde el paquete anidado por pnpm.
    resolve: { alias: { "workbox-window": rutaWorkboxWindow } },
    plugins: [tailwindcss()],
    // ClientRouter (ConsolaLayout) carga estos módulos virtuales; sin pre-empaquetarlos, Vite los descubre
    // en la primera visita, reinicia el optimizador y aborta la navegación (504 Outdated Optimize Dep).
    optimizeDeps: {
      include: [
        "astro/virtual-modules/transitions-events.js",
        "astro/virtual-modules/transitions-router.js",
        "astro/virtual-modules/transitions-swap-functions.js",
        "astro/virtual-modules/transitions-types.js",
        "workbox-window",
      ],
    },
  },
});
