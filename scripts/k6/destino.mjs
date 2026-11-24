const LOOPBACK = new Set(["localhost", "127.0.0.1", "[::1]"]);

/** @param {Record<string, string | undefined>} env */
export function resolveOrigin(env) {
  const mode = env.K6_ENV ?? "local";
  if (mode !== "local" && mode !== "staging") throw new Error("K6_ENV debe ser local o staging.");
  if (mode === "staging" && env.K6_BASE_URL) {
    throw new Error("En staging usa K6_STAGING_ORIGIN, no K6_BASE_URL.");
  }

  const value = mode === "local" ? env.K6_BASE_URL ?? "http://localhost:4321" : env.K6_STAGING_ORIGIN;
  let url;
  try {
    url = new URL(value ?? "");
  } catch {
    throw new Error("Configura un origen válido en K6_BASE_URL (local) o K6_STAGING_ORIGIN (staging).");
  }
  if (url.username || url.password || url.pathname !== "/" || url.search || url.hash) {
    throw new Error("Indica solo el origen, sin credenciales, ruta, query ni fragmento.");
  }
  if (mode === "local" && (!LOOPBACK.has(url.hostname) || !["http:", "https:"].includes(url.protocol))) {
    throw new Error("En modo local solo se permiten orígenes HTTP(S) de loopback.");
  }
  if (mode === "staging" && (url.protocol !== "https:" || LOOPBACK.has(url.hostname))) {
    throw new Error("K6_STAGING_ORIGIN requiere el origen HTTPS dedicado a staging, no loopback.");
  }
  return url.origin;
}
