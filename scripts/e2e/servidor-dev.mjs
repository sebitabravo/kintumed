// Servidor de desarrollo para el E2E de Playwright. El CLI `astro dev` se independiza como daemon cuando no
// hay terminal y Playwright daría por caído el proceso. La API programática se queda en primer plano.
import { dev } from "astro";

const puerto = Number(process.env.E2E_PUERTO ?? 4331);
const raiz = new URL("../../", import.meta.url);

const servidor = await dev({
  root: raiz,
  server: { host: "127.0.0.1", port: puerto, strictPort: true },
});

const detener = async () => {
  await servidor.stop();
  process.exit(0);
};
process.on("SIGTERM", detener);
process.on("SIGINT", detener);
