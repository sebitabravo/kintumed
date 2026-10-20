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
// El marcador se busca sin distinguir mayúsculas; el nombre conserva la exigencia de inicial mayúscula
// para no marcar palabras comunes como «Paciente estable». El límite es (?=\s|:|$) y no \b porque
// «Sra.» termina en punto y no hay transición de palabra.
const PATRON_MARCADOR = new RegExp(`\\b(?:${MARCADORES_NOMBRE})(?=\\s|:|$)`, "gi");
const PATRON_NOMBRE_DESPUES = new RegExp(
  `^[\\s:]+(${PALABRA_CAPITALIZADA}(?:\\s+${PALABRA_CAPITALIZADA})?)`,
);
const PATRON_NOMBRE_SIN_MARCADOR = new RegExp(
  `\\b(${PALABRA_CAPITALIZADA}\\s+${PALABRA_CAPITALIZADA})\\b`,
  "g",
);

function normalizarPalabra(valor: string): string {
  return valor.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("es");
}

// Estado cl\u00ednico y log\u00edstica que suelen seguir a \u00abPaciente\u00bb con may\u00fascula inicial. Son t\u00e9rminos
// del motivo, no nombres; sin esta lista el detector marcar\u00eda \u00abPaciente Estable\u00bb (allow list).
const PALABRAS_CLINICAS_O_LOGISTICAS = new Set(
  [
    "estable",
    "inestable",
    "grave",
    "critico",
    "critica",
    "reservado",
    "reservada",
    "urgente",
    "traslado",
    "trasladado",
    "trasladada",
  ].map(normalizarPalabra),
);

// Evita falsos positivos en cargos de dos palabras al optar por buscar nombres en receptorCargo.
const VOCABULARIO_CARGO = new Set(
  [
    "jefe",
    "jefa",
    "jefatura",
    "médico",
    "médica",
    "enfermero",
    "enfermera",
    "coordinador",
    "coordinadora",
    "técnico",
    "técnica",
    "auxiliar",
    "tens",
    "matrona",
    "matrón",
    "residente",
    "supervisor",
    "supervisora",
    "encargado",
    "encargada",
    "director",
    "directora",
    "gestor",
    "gestora",
    "turno",
    "camas",
    "cama",
    "urgencias",
    "unidad",
    "traslado",
    "administrativo",
    "administrativa",
  ].map(normalizarPalabra),
);

type OpcionesDeteccionPii = {
  nombresSinMarcadorEn?: readonly string[];
};

// Un par de palabras no es un nombre si ambas son cargo o si alguna es estado clínico/logística (D-57).
function esNoNombre(candidato: string): boolean {
  const palabras = candidato.split(/\s+/).map(normalizarPalabra);
  return (
    palabras.every((palabra) => VOCABULARIO_CARGO.has(palabra)) ||
    palabras.some((palabra) => PALABRAS_CLINICAS_O_LOGISTICAS.has(palabra))
  );
}

/** Devuelve un hallazgo por cada coincidencia; `[]` si el texto es limpio. */
export function detectarPii(
  campos: Record<string, string | null | undefined>,
  opciones: OpcionesDeteccionPii = {},
): HallazgoPii[] {
  const hallazgos: HallazgoPii[] = [];

  for (const [campo, valor] of Object.entries(campos)) {
    if (!valor) continue;

    for (const patron of PATRONES_RUN) {
      for (const coincidencia of valor.matchAll(patron)) {
        hallazgos.push({ campo, tipo: "run", fragmento: coincidencia[0] });
      }
    }

    const nombresMarcados = new Set<string>();
    for (const marcador of valor.matchAll(PATRON_MARCADOR)) {
      const resto = valor.slice((marcador.index ?? 0) + marcador[0].length);
      const nombre = PATRON_NOMBRE_DESPUES.exec(resto)?.[1];
      if (nombre && !PALABRAS_CLINICAS_O_LOGISTICAS.has(normalizarPalabra(nombre.split(/\s+/)[0]))) {
        nombresMarcados.add(nombre);
        hallazgos.push({ campo, tipo: "nombre", fragmento: nombre });
      }
    }

    if (opciones.nombresSinMarcadorEn?.includes(campo)) {
      for (const coincidencia of valor.matchAll(PATRON_NOMBRE_SIN_MARCADOR)) {
        const nombre = coincidencia[1];
        if (nombre && !nombresMarcados.has(nombre) && !esNoNombre(nombre)) {
          hallazgos.push({ campo, tipo: "nombre", fragmento: nombre });
        }
      }
    }
  }

  return hallazgos;
}
