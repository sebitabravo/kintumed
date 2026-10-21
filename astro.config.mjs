// @ts-check
import { defineConfig } from "astro/config";
import preact from "@astrojs/preact";
import vercel from "@astrojs/vercel";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  output: "server",
  adapter: vercel(),
  security: { checkOrigin: true },
  // La barra de desarrollo flota sobre la esquina inferior y en 320 px intercepta los enlaces de la
  // bandeja; el servidor E2E usa su propio puerto y no la necesita.
  devToolbar: { enabled: process.env.E2E_PUERTO === undefined },
  integrations: [preact()],
  vite: {
    plugins: [tailwindcss()],
  },
});
