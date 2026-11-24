const PROBE_TIMEOUT_MS = 1500;

type Probe = (signal: AbortSignal) => Promise<boolean>;
type HealthStatus = "ok" | "degradado";

async function probeStatus(probe: Probe): Promise<HealthStatus> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  // Además de cancelar la petición, acota la espera si el cliente no respeta la señal.
  const timeout = new Promise<false>((resolve) => {
    timer = setTimeout(() => {
      resolve(false);
      controller.abort();
    }, PROBE_TIMEOUT_MS);
  });
  try {
    return (await Promise.race([probe(controller.signal), timeout])) ? "ok" : "degradado";
  } catch {
    return "degradado";
  } finally {
    clearTimeout(timer);
  }
}

export async function checkHealth(probes: { base: Probe; auth: Probe }) {
  const [base, auth] = await Promise.all([probeStatus(probes.base), probeStatus(probes.auth)]);
  const estado: HealthStatus = base === "ok" && auth === "ok" ? "ok" : "degradado";
  return { estado, componentes: { base, auth } };
}
