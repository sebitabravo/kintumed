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
  },
});
