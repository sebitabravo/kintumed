// @ts-check
import { defineConfig } from "astro/config";
import preact from "@astrojs/preact";
import vercel from "@astrojs/vercel";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  output: "server",
  adapter: vercel(),
  security: { checkOrigin: true },
  integrations: [preact()],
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
