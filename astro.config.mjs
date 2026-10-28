// @ts-check
import { readFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { defineConfig } from "astro/config";
import preact from "@astrojs/preact";
import vercel from "@astrojs/vercel";
import tailwindcss from "@tailwindcss/vite";
import AstroPWA from "@vite-pwa/astro";

const manifiestoPwa = JSON.parse(
  readFileSync(new URL("./public/manifest.webmanifest", import.meta.url), "utf8"),
);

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
      injectRegister: "inline",
      manifest: manifiestoPwa,
      includeManifestIcons: false,
      workbox: {
        globPatterns: ["_astro/**/*.{js,css,woff2}", "icons/**/*.{svg,png}"],
        globIgnores: [
          "**/source-sans-3-{cyrillic,cyrillic-ext,greek,greek-ext,vietnamese}*",
          "**/{BandejaSolicitudes,SuspensionSolicitud,SuspenderPorCupo,ReprogramarSolicitud}*",
          "**/{FormularioIntentoCama,FormularioAltaSolicitud,EvaluacionSolicitud,ClientRouter}*",
          "**/pii.*",
        ],
        // Sin fallback al home (/): la navegación offline a la FAT sirve desde caché sin caer al inicio.
        navigateFallback: null,
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        skipWaiting: true,
        runtimeCaching: [
          {
            urlPattern: ({ url, request, sameOrigin }) => {
              if (
                sameOrigin &&
                (url.pathname === "/login" ||
                  url.pathname === "/logout" ||
                  url.pathname === "/api/auth/logout")
              ) {
                const almacenamiento = /** @type {{ caches?: { delete: (k: string) => unknown } }} */ (
                  globalThis
                ).caches;
                void almacenamiento?.delete("kintumed-pwa-paginas-v1");
                return false;
              }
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
              cacheName: "kintumed-pwa-paginas-v1",
              networkTimeoutSeconds: 3,
              cacheableResponse: { statuses: [200] },
              expiration: { maxEntries: 30, maxAgeSeconds: 86400 },
              plugins: [
                {
                  cacheWillUpdate: async ({ response }) =>
                    response && response.status === 200 && !response.redirected
                      ? response
                      : null,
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
                },
              ],
            },
          },
          {
            urlPattern: ({ url, request, sameOrigin }) =>
              sameOrigin &&
              !url.pathname.startsWith("/api/") &&
              (["script", "style", "worker", "font", "image", "manifest"].includes(
                request.destination,
              ) ||
                url.pathname === "/manifest.webmanifest" ||
                /^\/(?:_astro|icons|@vite|@id|@fs|src|node_modules)\//.test(url.pathname)),
            handler: "NetworkFirst",
            options: {
              cacheName: "kintumed-pwa-shell-v1",
              cacheableResponse: { statuses: [200] },
              expiration: { maxEntries: 150, maxAgeSeconds: 604800 },
            },
          },
        ],
      },
      devOptions: {
        enabled: true,
        suppressWarnings: true,
        resolveTempFolder: () => path.join(os.tmpdir(), "kintumed-pwa-dev"),
      },
    }),
  ],
  vite: {
    plugins: [tailwindcss()],
    // ClientRouter (ConsolaLayout) carga estos módulos virtuales; sin pre-empaquetarlos, Vite los descubre
    // en la primera visita, reinicia el optimizador y aborta la navegación (504 Outdated Optimize Dep).
    optimizeDeps: {
      include: [
        "astro/virtual-modules/transitions-events.js",
        "astro/virtual-modules/transitions-router.js",
        "astro/virtual-modules/transitions-swap-functions.js",
        "astro/virtual-modules/transitions-types.js",
      ],
    },
  },
});
