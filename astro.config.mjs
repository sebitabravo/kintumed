// @ts-check
import { readFileSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { defineConfig } from "astro/config";
import preact from "@astrojs/preact";
import vercel from "@astrojs/vercel";
import tailwindcss from "@tailwindcss/vite";
import AstroPWA from "@vite-pwa/astro";
import { getPwaBuildId } from "./scripts/pwa/build-id.mjs";
import { finalizeServiceWorker } from "./scripts/pwa/finalizar-sw.mjs";
import { crearNombreCachePaginasPwa } from "./src/lib/pwa/cache-name.mjs";

const requireFromConfig = createRequire(import.meta.url);
const requireFromAstro = createRequire(requireFromConfig.resolve("astro/config"));
const viteEntry = pathToFileURL(requireFromAstro.resolve("vite")).href;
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
/**
 * @param {string | undefined} url
 * @param {{ hsts?: boolean }} [opciones]
 */
export function createSecurityHeaders(url, opciones = {}) {
  const supabase = url ? new URL(url) : undefined;
  if (supabase && !["http:", "https:"].includes(supabase.protocol)) {
    throw new Error("PUBLIC_SUPABASE_URL debe ser una URL HTTP(S)");
  }
  const socketScheme = supabase?.protocol === "https:" ? "wss" : "ws";
  const connect = supabase ? ` ${supabase.origin} ${socketScheme}://${supabase.host}` : "";
  return {
    "Content-Security-Policy": [
      "default-src 'self'",
      // Astro emite el arranque inline de las islas y ClientRouter vuelve a ejecutar scripts inline al navegar.
      "script-src 'self' 'unsafe-inline'",
      "script-src-attr 'none'",
      // Astro/Vite inyectan hojas inline y las vistas definen propiedades CSS mediante atributos style.
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data:",
      "font-src 'self'",
      "worker-src 'self'",
      "manifest-src 'self'",
      `connect-src 'self'${connect}`,
      "frame-ancestors 'none'",
      "base-uri 'self'",
      "object-src 'none'",
      "form-action 'self'",
      ...(opciones.hsts ? ["upgrade-insecure-requests"] : []),
    ].join("; "),
    "Permissions-Policy":
      "camera=(), microphone=(), geolocation=(), payment=(), usb=(), " +
      "accelerometer=(), gyroscope=(), magnetometer=(), browsing-topics=()",
    "Cross-Origin-Opener-Policy": "same-origin",
    "Cross-Origin-Resource-Policy": "same-origin",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "X-Robots-Tag": "noindex, nofollow, noarchive",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    // Solo en build de producción: el navegador ignora HSTS sobre HTTP y fijarlo en localhost estorba.
    ...(opciones.hsts ? { "Strict-Transport-Security": "max-age=31536000; includeSubDomains" } : {}),
  };
}

/** @type {import("astro").AstroIntegration} */
const securityAndVercelOutput = {
  name: "kintumed-security-and-vercel-output",
  hooks: {
    "astro:config:setup": ({ config, updateConfig }) => {
      const root = fileURLToPath(config.root);
      let headers = createSecurityHeaders(undefined);
      updateConfig({
        vite: {
          plugins: [{
            name: "kintumed-security-headers",
            async config({ envDir }, { mode }) {
              const { loadEnv } = await import(viteEntry);
              const url = envDir === false ? process.env.PUBLIC_SUPABASE_URL
                : loadEnv(mode, path.resolve(root, envDir ?? "."), "PUBLIC_SUPABASE_URL").PUBLIC_SUPABASE_URL;
              headers = createSecurityHeaders(url, { hsts: mode === "production" });
              return { define: { __SECURITY_HEADERS__: JSON.stringify(headers) } };
            },
            configureServer(server) {
              // Vite entrega archivos públicos, módulos y errores sin pasar por el middleware de Astro.
              server.middlewares.use((_req, res, next) => {
                for (const [name, value] of Object.entries(headers)) res.setHeader(name, value);
                next();
              });
            },
          }],
        },
        // Se registra aquí para correr después de que el adaptador escriba .vercel/output.
        integrations: [{
          name: "kintumed-finalize-vercel-output",
          hooks: {
            "astro:build:done": async () => {
              finalizeServiceWorker();
              const configFile = new URL(".vercel/output/config.json", config.root);
              const output = JSON.parse(await readFile(configFile, "utf8"));
              // Vercel sirve estáticos antes de SSR; no interrumpir el enrutamiento del adaptador.
              const outputHeaders = Object.fromEntries(
                Object.entries(headers).map(([name, value]) => [name.toLowerCase(), value]),
              );
              output.routes.unshift(
                { src: "/.*", headers: outputHeaders, continue: true },
                // Garantiza que el Service Worker y el manifiesto se revaliden al actualizar el piloto.
                {
                  src: "^/(sw\\.js|manifest\\.webmanifest)$",
                  headers: { "cache-control": "public, max-age=0, must-revalidate" },
                  continue: true,
                },
              );
              await writeFile(configFile, `${JSON.stringify(output, null, 2)}\n`);
            },
          },
        }],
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
    {
      name: "kintumed-zap-dev-host",
      hooks: {
        "astro:config:setup": ({ command, updateConfig }) => {
          if (command !== "dev") return;
          // Docker Desktop llega a Astro con este Host; sin la excepción, Vite responde 403 al prechequeo de ZAP.
          updateConfig({ server: { allowedHosts: ["host.docker.internal"] } });
        },
      },
    },
    preact(),
    AstroPWA({
      registerType: "prompt",
      injectRegister: null,
      manifest: manifiestoPwa,
      includeManifestIcons: false,
      workbox: {
        globPatterns: [
          "_astro/**/*.{js,css,woff2}",
          "icons/**/*.{svg,png}",
          "manual/index.html",
          "pwa/sin-conexion/index.html",
        ],
        // Sin exclusiones: 323186 bytes gzip. Excluir subconjuntos de fuentes no usados (el español vive en latin)
        // e islas exclusivas de consola mantiene el precache holgadamente bajo el tope de 300000 bytes.
        globIgnores: [
          "**/source-sans-3-{cyrillic,cyrillic-ext,greek,greek-ext,latin-ext,vietnamese}*",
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
              // 8 s absorbe cold starts de SSR + BD en producción; sin red fetch falla al instante y sirve caché/fallback.
              networkTimeoutSeconds: 8,
              cacheableResponse: { statuses: [200] },
              expiration: { maxEntries: 30, maxAgeSeconds: 3600 },
              precacheFallback: { fallbackURL: "/pwa/sin-conexion" },
              plugins: [
                {
                  requestWillFetch: async ({ request }) =>
                    new Request(request, { signal: AbortSignal.timeout(8000) }),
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
    securityAndVercelOutput,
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
