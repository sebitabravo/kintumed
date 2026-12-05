import { readdir, readFile } from "node:fs/promises";
import { join, relative, sep } from "node:path";
import { gzipSync } from "node:zlib";

const directorio = process.argv[2] ?? ".vercel/output/static/_astro";

try {
  const entradas = await readdir(directorio, { recursive: true, withFileTypes: true });
  const rutas = entradas
    .filter((entrada) => entrada.isFile() && entrada.name.endsWith(".js"))
    .map((entrada) => join(entrada.parentPath, entrada.name))
    .sort();

  const resumen = { archivos: rutas.length, bytes: 0, gzipBytes: 0, mayor: null };
  for (const ruta of rutas) {
    const contenido = await readFile(ruta);
    const bytes = contenido.byteLength;
    const gzipBytes = gzipSync(contenido, { level: 9 }).byteLength;
    resumen.bytes += bytes;
    resumen.gzipBytes += gzipBytes;
    if (!resumen.mayor || bytes > resumen.mayor.bytes) {
      resumen.mayor = { archivo: relative(directorio, ruta).split(sep).join("/"), bytes, gzipBytes };
    }
  }

  console.log(JSON.stringify(resumen, null, 2));
} catch (error) {
  console.error(`No se pudo medir el JavaScript en ${directorio}. Genere el build con pnpm build.`, error.message);
  process.exitCode = 1;
}
