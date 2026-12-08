const LOOPBACK = new Set(["localhost", "127.0.0.1", "[::1]"]);
const VARIABLES_PROCESO_K6 = ["PATH", "TMPDIR", "LANG", "LC_ALL"];

/** @param {Record<string, string | undefined>} env */
export function prepararEntornoK6(env) {
  return Object.fromEntries(
    VARIABLES_PROCESO_K6.flatMap((key) => env[key] ? [[key, env[key]]] : []),
  );
}

/** @param {Record<string, string | undefined>} env */
export function resolveOrigin(env) {
  const mode = env.K6_ENV ?? "local";
  if (mode !== "local" && mode !== "produccion") {
    throw new Error("K6_ENV debe ser local o produccion; D-124 descartó staging.");
  }
  if (mode === "produccion" && env.K6_PERMITIR_PRODUCCION !== "si") {
    throw new Error(
      "Define K6_PERMITIR_PRODUCCION=si: la carga real sobre datos sintéticos " +
      "puede agotar las cuotas del plan gratuito.",
    );
  }

  const value = mode === "local" ? env.K6_BASE_URL ?? "http://localhost:4321" : env.K6_PRODUCCION_ORIGIN;
  let url;
  try {
    url = new URL(value ?? "");
  } catch {
    throw new Error(mode === "produccion"
      ? "Configura un origen válido en K6_PRODUCCION_ORIGIN."
      : "Configura un origen válido en K6_BASE_URL (local).");
  }
  if (url.username || url.password || url.pathname !== "/" || url.search || url.hash) {
    throw new Error("Indica solo el origen, sin credenciales, ruta, query ni fragmento.");
  }
  if (mode === "local" && (!LOOPBACK.has(url.hostname) || !["http:", "https:"].includes(url.protocol))) {
    throw new Error("En modo local solo se permiten orígenes HTTP(S) de loopback.");
  }
  if (mode === "produccion" && url.protocol !== "https:") {
    throw new Error("K6_PRODUCCION_ORIGIN requiere un origen HTTPS.");
  }
  return url.origin;
}
