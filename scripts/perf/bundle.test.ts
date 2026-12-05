import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { expect, test } from "vitest";

test("mide los chunks JS del cliente y su tamaño gzip sin contar otros activos", () => {
  const directorio = mkdtempSync(join(tmpdir(), "kintumed-bundle-"));
  try {
    const chunkA = "console.log('demo');\n";
    const chunkB = "export const demo = true;\n".repeat(8);
    writeFileSync(join(directorio, "a.js"), chunkA);
    mkdirSync(join(directorio, "pwa"));
    writeFileSync(join(directorio, "pwa", "b.js"), chunkB);
    writeFileSync(join(directorio, "estilo.css"), "body {}");

    const salida = execFileSync(process.execPath, ["scripts/perf/bundle.mjs", directorio], { encoding: "utf8" });
    expect(JSON.parse(salida)).toEqual({
      archivos: 2,
      bytes: Buffer.byteLength(chunkA) + Buffer.byteLength(chunkB),
      gzipBytes: gzipSync(chunkA, { level: 9 }).byteLength + gzipSync(chunkB, { level: 9 }).byteLength,
      mayor: {
        archivo: "pwa/b.js",
        bytes: Buffer.byteLength(chunkB),
        gzipBytes: gzipSync(chunkB, { level: 9 }).byteLength,
      },
    });
  } finally {
    rmSync(directorio, { recursive: true, force: true });
  }
});
