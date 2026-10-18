// Detección de datos personales en texto libre (CP-02, RF-29): bloqueo estricto. Un texto con
// apariencia de RUN/RUT o de nombre marcado no se guarda jamás; la isla avisa y exige corregirlo
// (decisión del dueño, 17-oct-2026; AGENTS.md, «Solo datos sintéticos»). Dominio puro: sin
// framework ni base de datos.

export type TipoHallazgoPii = "run" | "nombre";

export type HallazgoPii = {
  campo: string;
  tipo: TipoHallazgoPii;
  fragmento: string;
};

// Mismos formatos del guard de la semilla (KIN-006): con puntos y con guion.
const PATRONES_RUN: readonly RegExp[] = [
  /\b\d{1,2}\.\d{3}\.\d{3}-[\dkK]\b/g,
  /\b\d{7,8}-[\dkK]\b/g,
];

// Sin diccionario de nombres, una seguidilla de palabras capitalizadas marcaría recintos y servicios.
// Solo se advierte cuando un marcador de persona precede al nombre.
const MARCADORES_NOMBRE = "nombre|paciente|se[ñn]or(?:a)?|srta?\\.?|sra?\\.?|don|do[ñn]a|madre|padre|hij[oa]";
const PALABRA_CAPITALIZADA = "[A-ZÁÉÍÓÚÑ][a-záéíóúñ]{2,}";
const PATRON_NOMBRE = new RegExp(
  `\\b(?:${MARCADORES_NOMBRE})\\b[\\s:]+(${PALABRA_CAPITALIZADA}(?:\\s+${PALABRA_CAPITALIZADA})?)`,
  "g",
);

/** Devuelve un hallazgo por cada coincidencia; `[]` si el texto es limpio. */
export function detectarPii(campos: Record<string, string | null | undefined>): HallazgoPii[] {
  const hallazgos: HallazgoPii[] = [];

  for (const [campo, valor] of Object.entries(campos)) {
    if (!valor) continue;

    for (const patron of PATRONES_RUN) {
      for (const coincidencia of valor.matchAll(patron)) {
        hallazgos.push({ campo, tipo: "run", fragmento: coincidencia[0] });
      }
    }

    for (const coincidencia of valor.matchAll(PATRON_NOMBRE)) {
      const nombre = coincidencia[1];
      if (nombre) {
        hallazgos.push({ campo, tipo: "nombre", fragmento: nombre });
      }
    }
  }

  return hallazgos;
}
