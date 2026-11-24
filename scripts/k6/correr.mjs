import { spawnSync } from "node:child_process";
import { generarCasos } from "../seed/generar-casos.ts";
import { SEMILLA } from "../seed/semilla.ts";
import { TAMANO_PAGINA } from "../../src/lib/solicitud/bandeja.ts";
import { TOTAL } from "./contrato.js";
import { resolveOrigin } from "./destino.mjs";

function run() {
  const origin = resolveOrigin(process.env);
  const cookie = process.env.K6_COOKIE?.trim();
  if (!cookie || /[\r\n]/u.test(cookie)) {
    throw new Error("Define K6_COOKIE con la cabecera Cookie de la operadora sintética (una sola línea).");
  }

  const { solicitudes } = generarCasos();
  // La API ordena por recibida_en ascendente y luego por id: ver cargarBandeja.
  const fixture = solicitudes
    .sort((a, b) => a.recibidaEn.localeCompare(b.recibidaEn) || a.id.localeCompare(b.id))
    .map(({ id, folio }) => ({ id, folio }));
  if (fixture.length !== TOTAL) throw new Error(`KIN-006 debe generar exactamente ${TOTAL} solicitudes.`);

  const git = spawnSync("git", ["rev-parse", "--short", "HEAD"], { encoding: "utf8" });
  const commit = git.status === 0 ? git.stdout.trim() : "no disponible";
  // No heredar opciones de k6 que puedan cambiar la carga, desactivar umbrales o imprimir cookies.
  const environment = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^K6_/i.test(key)));
  const result = spawnSync("k6", ["run", "--quiet", "scripts/k6/bandeja.js"], {
    stdio: "inherit",
    env: {
      ...environment,
      K6_ENV: process.env.K6_ENV ?? "local",
      K6_BASE_URL: origin,
      K6_COOKIE: cookie,
      K6_FIXTURE: JSON.stringify(fixture),
      K6_PAGE_SIZE: String(TAMANO_PAGINA),
      K6_SEED: String(SEMILLA),
      K6_COMMIT: commit,
    },
  });
  if (result.error?.code === "ENOENT") throw new Error("k6 no está en PATH; consulta docs/rendimiento.md.");
  if (result.error) throw new Error("No se pudo iniciar k6.");
  return result.status ?? 1;
}

try {
  process.exitCode = run();
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
