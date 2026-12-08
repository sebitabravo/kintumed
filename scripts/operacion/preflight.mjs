// Prechequeo de solo lectura antes de una demostración o defensa en vivo.
// Uso: pnpm preflight [https://kintumed.vercel.app | http://127.0.0.1:4321] [--realtime]

import { execFileSync } from "node:child_process";
import { createClient } from "@supabase/supabase-js";

const cliArgs = process.argv.slice(2);
const probarRealtime = cliArgs.includes("--realtime");
const urlArg = cliArgs.find((a) => !a.startsWith("--"));
const baseUrl = (urlArg || "http://127.0.0.1:4321").replace(/\/+$/, "");
const TIMEOUT_MS = 6000;
let fallos = 0;

function registrar(ok, titulo, detalle = "") {
  console.log(`${ok ? "[OK]  " : "[FAIL]"} ${titulo}${detalle ? ` — ${detalle}` : ""}`);
  if (!ok) fallos += 1;
}

async function consultar(ruta) {
  const respuesta = await fetch(`${baseUrl}${ruta}`, {
    redirect: "manual",
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const texto = await respuesta.text();
  return { respuesta, texto };
}

console.log(`Preflight de solo lectura contra ${baseUrl}\n`);

try {
  // 1. Liveness
  const live = await consultar("/api/health?probe=liveness");
  const liveJson = JSON.parse(live.texto);
  registrar(
    live.respuesta.status === 200 && liveJson.estado === "ok",
    "GET /api/health?probe=liveness",
    `HTTP ${live.respuesta.status}`,
  );

  // 2. Readiness (BD + Auth)
  const ready = await consultar("/api/health");
  const readyJson = JSON.parse(ready.texto);
  registrar(
    ready.respuesta.status === 200 &&
      readyJson.estado === "ok" &&
      readyJson.componentes?.base === "ok" &&
      readyJson.componentes?.auth === "ok",
    "GET /api/health (readiness BD + Auth)",
    `HTTP ${ready.respuesta.status} estado=${readyJson.estado} base=${readyJson.componentes?.base} auth=${readyJson.componentes?.auth}`,
  );

  // 3. Cabeceras de seguridad en /login
  const login = await consultar("/login");
  registrar(login.respuesta.status === 200, "GET /login", `HTTP ${login.respuesta.status}`);
  const obligatorias = [
    "content-security-policy",
    "x-content-type-options",
    "x-frame-options",
    "x-robots-tag",
    "cross-origin-opener-policy",
    "cross-origin-resource-policy",
    "referrer-policy",
    "permissions-policy",
    "x-request-id",
  ];
  const ausentes = obligatorias.filter((h) => !login.respuesta.headers.get(h));
  registrar(ausentes.length === 0, "Cabeceras de seguridad en /login", ausentes.length ? `faltan: ${ausentes.join(", ")}` : "todas presentes");

  // 4. Estáticos críticos
  const robots = await consultar("/robots.txt");
  registrar(
    robots.respuesta.status === 200 && robots.texto.includes("Disallow: /"),
    "GET /robots.txt",
    `HTTP ${robots.respuesta.status}`,
  );

  const security = await consultar("/.well-known/security.txt");
  registrar(
    security.respuesta.status === 200 && security.texto.includes("Contact:"),
    "GET /.well-known/security.txt",
    `HTTP ${security.respuesta.status}`,
  );

  const manifest = await consultar("/manifest.webmanifest");
  const manifestJson = JSON.parse(manifest.texto);
  registrar(
    manifest.respuesta.status === 200 && manifestJson.short_name === "Kintumed",
    "GET /manifest.webmanifest",
    `HTTP ${manifest.respuesta.status}`,
  );

  const favicon = await consultar("/favicon.ico");
  registrar(favicon.respuesta.status === 200, "GET /favicon.ico", `HTTP ${favicon.respuesta.status}`);

  // 5. Protección sin sesión en /api/bandeja
  const apiPrivada = await consultar("/api/bandeja");
  registrar(
    apiPrivada.respuesta.status === 401 && (apiPrivada.respuesta.headers.get("cache-control") ?? "").includes("no-store"),
    "GET /api/bandeja sin sesión",
    `HTTP ${apiPrivada.respuesta.status} Cache-Control=${apiPrivada.respuesta.headers.get("cache-control")}`,
  );

  // 6. Sonda opcional de Realtime WebSocket (--realtime)
  if (probarRealtime) {
    let sbUrl = process.env.PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL || "";
    let sbAnon = process.env.PUBLIC_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY || "";
    if (!sbUrl || !sbAnon) {
      const status = JSON.parse(execFileSync("pnpm", ["exec", "supabase", "status", "-o", "json"], { encoding: "utf8" }));
      sbUrl = status.API_URL;
      sbAnon = status.ANON_KEY;
    }
    const cliente = createClient(sbUrl, sbAnon, { auth: { persistSession: false } });
    const estadoRt = await new Promise((resolve) => {
      const timer = setTimeout(() => resolve("TIMEOUT"), 8000);
      const canal = cliente
        .channel("preflight-sonda")
        .on("postgres_changes", { event: "INSERT", schema: "public", table: "solicitud_traslado" }, () => {})
        .subscribe((st) => {
          if (st === "SUBSCRIBED" || st === "CHANNEL_ERROR" || st === "TIMED_OUT") {
            clearTimeout(timer);
            void cliente.removeChannel(canal).finally(() => resolve(st));
          }
        });
    });
    registrar(estadoRt === "SUBSCRIBED", "Supabase Realtime handshake", String(estadoRt));
  }
} catch (error) {
  registrar(false, "Conexión al servidor", error instanceof Error ? error.message : String(error));
}

if (fallos > 0) {
  console.error(`\nPreflight falló con ${fallos} problema(s).`);
  process.exit(1);
}
console.log("\nPreflight completado: servicio listo para demostración.");
