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

export type HallazgoPiiPublico = Pick<HallazgoPii, "campo" | "tipo">;

export function resumirHallazgosPii(hallazgos: readonly HallazgoPii[]): HallazgoPiiPublico[] {
  return hallazgos.map(({ campo, tipo }) => ({ campo, tipo }));
}

// Mismos formatos del guard de la semilla (KIN-006): con puntos y con guion. Los lookaround en vez de \b
// dejan pasar un prefijo pegado («RUN12345678-5»), porque \b no ve frontera entre letra y dígito.
const PATRONES_RUN: readonly RegExp[] = [
  /(?<![0-9])\d{1,2}\.\d{3}\.\d{3}-[\dkK](?![0-9])/g,
  /(?<![0-9])\d{7,8}-[\dkK](?![0-9])/g,
];

// Sin diccionario de nombres, una seguidilla de palabras capitalizadas marcaría recintos y servicios.
// Solo se advierte cuando un marcador de persona precede al nombre.
const MARCADORES_NOMBRE = "nombre|paciente|se[ñn]or(?:a)?|srta?\\.?|sra?\\.?|don|do[ñn]a|madre|padre|hij[oa]";
const PALABRA_CAPITALIZADA = "[A-ZÁÉÍÓÚÑ][a-záéíóúñ]{2,}";
// Límites por lookaround: \b no reconoce como palabra a una inicial acentuada («Ángela»).
const LIMITE_IZQ = "(?<![A-Za-z0-9ÁÉÍÓÚÑáéíóúñ])";
const LIMITE_DER = "(?![A-Za-z0-9ÁÉÍÓÚÑáéíóúñ])";
// El marcador se busca sin distinguir mayúsculas; el nombre conserva la exigencia de inicial mayúscula
// para no marcar palabras comunes como «Paciente estable». El límite es (?=\s|:|$) y no \b porque
// «Sra.» termina en punto y no hay transición de palabra.
const PATRON_MARCADOR = new RegExp(`\\b(?:${MARCADORES_NOMBRE})(?=\\s|:|$)`, "gi");
// Los nombres en mayúsculas o minúsculas no se buscan: sin diccionario, «PCR COVID NEGATIVO» o
// «ALERGIA PENICILINA» son indistinguibles de un nombre y bloquearían observaciones clínicas legítimas.
const PATRON_NOMBRE_DESPUES = new RegExp(
  `^[\\s:]+(${PALABRA_CAPITALIZADA}(?:\\s+${PALABRA_CAPITALIZADA})?)`,
);
// Se busca la secuencia entera de palabras capitalizadas: partirla en pares dejaba escapar «Juan Grave Pérez»,
// porque el estado clínico cortaba la pareja.
const PATRON_SECUENCIA_SIN_MARCADOR = new RegExp(
  `${LIMITE_IZQ}(${PALABRA_CAPITALIZADA}(?:\\s+${PALABRA_CAPITALIZADA})+)${LIMITE_DER}`,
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

// Una secuencia es nombre si, sin sus palabras de estado clínico o logística (D-57), quedan dos o más
// y no todas son cargo. Quitar el estado clínico evita que «Juan Grave Pérez» se esconda tras «Grave».
// Las palabras de marcador («Paciente», «Sra.») no son candidatas: «Paciente Diabético» no es un nombre.
const PALABRA_MARCADOR = new RegExp(`^(?:${MARCADORES_NOMBRE})$`, "i");

function esNombreSinMarcador(secuencia: string): boolean {
  const palabras = secuencia
    .split(/\s+/)
    .filter((palabra) => !PALABRA_MARCADOR.test(palabra))
    .map(normalizarPalabra)
    .filter((palabra) => !PALABRAS_CLINICAS_O_LOGISTICAS.has(palabra));
  return palabras.length >= 2 && !palabras.every((palabra) => VOCABULARIO_CARGO.has(palabra));
}

// NFKC pasa los dígitos de ancho completo y el guion U+FF0D a ASCII. Los guiones Unicode que NFKC no
// cambia (U+2010 a U+2015 y U+2212) se unifican aquí, para que un RUN escrito con otro guion no escape.
const GUIONES_UNICODE = /[\u{2010}-\u{2015}\u{2212}]/gu;

function normalizarTexto(valor: string): string {
  return valor.normalize("NFKC").replace(GUIONES_UNICODE, "-");
}

/** Devuelve un hallazgo por cada coincidencia; `[]` si el texto es limpio. */
export function detectarPii(
  campos: Record<string, string | null | undefined>,
  opciones: OpcionesDeteccionPii = {},
): HallazgoPii[] {
  const hallazgos: HallazgoPii[] = [];

  for (const [campo, valor] of Object.entries(campos)) {
    if (!valor) continue;
    const texto = normalizarTexto(valor);

    for (const patron of PATRONES_RUN) {
      for (const coincidencia of texto.matchAll(patron)) {
        hallazgos.push({ campo, tipo: "run", fragmento: coincidencia[0] });
      }
    }

    const nombresMarcados = new Set<string>();
    for (const marcador of texto.matchAll(PATRON_MARCADOR)) {
      const resto = texto.slice((marcador.index ?? 0) + marcador[0].length);
      const nombre = PATRON_NOMBRE_DESPUES.exec(resto)?.[1];
      if (nombre && !PALABRAS_CLINICAS_O_LOGISTICAS.has(normalizarPalabra(nombre.split(/\s+/)[0]))) {
        nombresMarcados.add(nombre);
        hallazgos.push({ campo, tipo: "nombre", fragmento: nombre });
      }
    }

    if (opciones.nombresSinMarcadorEn?.includes(campo)) {
      for (const coincidencia of texto.matchAll(PATRON_SECUENCIA_SIN_MARCADOR)) {
        const secuencia = coincidencia[1];
        const yaInformado = [...nombresMarcados].some((nombre) => secuencia?.includes(nombre));
        if (secuencia && !yaInformado && esNombreSinMarcador(secuencia)) {
          hallazgos.push({ campo, tipo: "nombre", fragmento: secuencia });
        }
      }
    }
  }

  return hallazgos;
}
