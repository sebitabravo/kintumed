import { spawnSync } from "node:child_process";
import { prepararEntornoK6, resolveOrigin } from "./destino.mjs";
import { validarFixtureSync } from "./sync-fixture.mjs";

function parsearOrdenCatalogo(raw) {
  if (!raw || Buffer.byteLength(raw, "utf8") > 16 * 1024) {
    throw new Error("Define K6_HITO_ORDEN con el mapeo JSON de codigo y orden de tipo_hito.");
  }
  try {
    return JSON.parse(raw);
  } catch (error) {
    if (error instanceof SyntaxError) {
      throw new Error("K6_HITO_ORDEN no contiene JSON válido.", { cause: error });
    }
    throw error;
  }
}

function parsearFixture(raw, ordenCatalogo) {
  if (!raw || Buffer.byteLength(raw, "utf8") > 64 * 1024) {
    throw new Error("Define K6_SYNC_FIXTURE con un lote JSON de hasta 64 KiB.");
  }
  try {
    return validarFixtureSync(JSON.parse(raw), ordenCatalogo);
  } catch (error) {
    if (error instanceof SyntaxError) {
      throw new Error("K6_SYNC_FIXTURE no contiene JSON válido.", { cause: error });
    }
    throw error;
  }
}

function run() {
  const origin = resolveOrigin(process.env);
  const cookie = process.env.K6_COOKIE?.trim();
  if (!cookie || /[\r\n]/u.test(cookie)) {
    throw new Error("Define K6_COOKIE con la cabecera Cookie de la cuenta sintética de tripulación.");
  }
  const ordenCatalogo = parsearOrdenCatalogo(process.env.K6_HITO_ORDEN ?? "");
  const fixture = parsearFixture(process.env.K6_SYNC_FIXTURE ?? "", ordenCatalogo);
  const git = spawnSync("git", ["rev-parse", "--short", "HEAD"], { encoding: "utf8" });
  const commit = git.status === 0 ? git.stdout.trim() : "no disponible";
  const environment = prepararEntornoK6(process.env);
  const result = spawnSync("k6", ["run", "--quiet", "scripts/k6/sync.js"], {
    stdio: "inherit",
    env: {
      ...environment,
      K6_ENV: process.env.K6_ENV ?? "local",
      K6_BASE_URL: origin,
      K6_COOKIE: cookie,
      K6_HITO_ORDEN: JSON.stringify(ordenCatalogo),
      K6_SYNC_FIXTURE: JSON.stringify({ eventos: fixture.eventos }),
      K6_COMMIT: commit,
    },
  });
  if (result.error?.code === "ENOENT") throw new Error("k6 no está en PATH; consulte docs/rendimiento.md.");
  if (result.error) throw new Error("No se pudo iniciar k6.");
  return result.status ?? 1;
}

try {
  process.exitCode = run();
} catch (error) {
  console.error(error instanceof Error ? error.message : "No se pudo preparar la prueba de /api/sync.");
  process.exitCode = 1;
}
