// Genera MANUAL_USUARIO.md desde el contenido canónico (odd/tasks/manual-usuario.md, T1/S7,S9).
// Determinista: sin reloj, sin azar; el test de sincronía exige igualdad exacta con la raíz.
// Uso: pnpm manual:generar

import { writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import {
  CONVENCIONES_MANUAL,
  ETIQUETA_ROL_MANUAL,
  GLOSARIO_MANUAL,
  BLOQUES_MANUAL,
  ID_GLOSARIO_MANUAL,
  PROPOSITO_MANUAL,
  SECCIONES_MANUAL,
  TITULO_MANUAL,
  type SeccionManual,
} from "../../src/manual/contenido.ts";

function lineaRoles(seccion: SeccionManual): string {
  return `Roles: ${seccion.roles.map((rol) => ETIQUETA_ROL_MANUAL[rol]).join(", ")}.`;
}

function bloqueSeccion(seccion: SeccionManual): string[] {
  const lineas: string[] = [
    `<a id="${seccion.id}"></a>`,
    "",
    `## ${seccion.titulo}`,
    "",
    lineaRoles(seccion),
    "",
    "### Para qué sirve",
    "",
    seccion.parrafo,
    "",
    "### Paso a paso",
    "",
  ];
  seccion.pasos.forEach((paso, indice) => {
    lineas.push(`${indice + 1}. ${paso}`);
  });
  lineas.push("");
  lineas.push("### Resultado esperado", "", seccion.resultado, "");
  if (seccion.offline !== undefined) {
    lineas.push("### ¿Qué hacer si se va el internet?", "", seccion.offline, "");
  }
  lineas.push("### Errores comunes", "");
  for (const error of seccion.errores) {
    lineas.push(`- **${error.situacion}**: ${error.salida}`);
  }
  lineas.push("");
  return lineas;
}

function bloqueGlosario(): string[] {
  const lineas: string[] = [`<a id="${ID_GLOSARIO_MANUAL}"></a>`, "", "## Glosario", ""];
  for (const entrada of GLOSARIO_MANUAL) {
    lineas.push(`- **${entrada.termino}**: ${entrada.definicion}`);
  }
  lineas.push("");
  return lineas;
}

/** Arma el Markdown completo del manual a partir del módulo canónico. */
export function generarMarkdown(): string {
  const lineas: string[] = [
    `# ${TITULO_MANUAL}`,
    "",
    PROPOSITO_MANUAL,
    "",
    CONVENCIONES_MANUAL,
    "",
    "## Índice",
    "",
  ];
  for (const bloque of BLOQUES_MANUAL) {
    lineas.push(`- [${bloque.titulo}](#${bloque.id})`);
  }
  lineas.push("");
  for (const seccion of SECCIONES_MANUAL) {
    lineas.push(...bloqueSeccion(seccion));
  }
  lineas.push(...bloqueGlosario());
  return lineas.join("\n").trimEnd();
}

const RUTA_SALIDA = new URL("../../MANUAL_USUARIO.md", import.meta.url);
const EJECUCION_DIRECTA =
  process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;

if (EJECUCION_DIRECTA) {
  writeFileSync(RUTA_SALIDA, `${generarMarkdown()}\n`, "utf8");
}
