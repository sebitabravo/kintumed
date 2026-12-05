// Casos de evasión del filtro de datos personales (CP-02). Los consumen el test unitario de `detectarPii`
// y el de integración del espejo SQL `detectar_pii_motivo`: ambos deben decidir igual sobre cada fila.
// Los guiones y dígitos Unicode van como escapes para que cada caso se lea sin ambigüedad.
export type CasoPii = {
  nombre: string;
  texto: string;
  // true: también se revisan nombres sin marcador (observaciones, descripción, cargo).
  sinMarcador: boolean;
  bloquea: boolean;
};

export const CASOS_PII: readonly CasoPii[] = [
  {
    nombre: "RUN con guion en dash (U+2013)",
    texto: "Folio 00.000.000\u{2013}0 del cuaderno",
    sinMarcador: false,
    bloquea: true,
  },
  {
    nombre: "RUN con guion em dash (U+2014)",
    texto: "Folio 0000000\u{2014}K anotado",
    sinMarcador: false,
    bloquea: true,
  },
  {
    nombre: "RUN con signo menos (U+2212)",
    texto: "Folio 0000000\u{2212}K anotado",
    sinMarcador: false,
    bloquea: true,
  },
  {
    nombre: "RUN con guion no separable (U+2011)",
    texto: "Folio 00.000.000\u{2011}0 del cuaderno",
    sinMarcador: false,
    bloquea: true,
  },
  {
    nombre: "RUN con dígitos y guion de ancho completo",
    texto: "Folio \u{FF10}\u{FF10}\u{FF10}\u{FF10}\u{FF10}\u{FF10}\u{FF10}\u{FF0D}\u{FF2B} anotado",
    sinMarcador: false,
    bloquea: true,
  },
  {
    nombre: "RUN pegado a un prefijo con puntos",
    texto: "RUN00.000.000-0",
    sinMarcador: false,
    bloquea: true,
  },
  {
    nombre: "RUN pegado a un prefijo sin puntos",
    texto: "RUN0000000-K",
    sinMarcador: false,
    bloquea: true,
  },
  {
    nombre: "residual: nombre en mayúsculas tras marcador no se detecta",
    texto: "Paciente JUAN PÉREZ",
    sinMarcador: false,
    bloquea: false,
  },
  {
    nombre: "residual: marcador abreviado con nombre en mayúsculas no se detecta",
    texto: "SRA. MARÍA SOTO",
    sinMarcador: false,
    bloquea: false,
  },
  {
    nombre: "marcador con acrónimo clínico no es nombre",
    texto: "PACIENTE EPOC",
    sinMarcador: true,
    bloquea: false,
  },
  {
    nombre: "marcador con estado clínico en mayúsculas no es nombre",
    texto: "PACIENTE ESTABLE",
    sinMarcador: true,
    bloquea: false,
  },
  {
    nombre: "código sintético tras marcador no es nombre",
    texto: "Paciente PAC-0002 estable",
    sinMarcador: true,
    bloquea: false,
  },
  {
    nombre: "residual: nombre en mayúsculas sin marcador no se detecta",
    texto: "JUAN PÉREZ",
    sinMarcador: true,
    bloquea: false,
  },
  {
    nombre: "nombre con estado clínico en medio",
    texto: "Juan Grave Pérez",
    sinMarcador: true,
    bloquea: true,
  },
  {
    nombre: "nombre con inicial acentuada",
    texto: "Ángela Soto",
    sinMarcador: true,
    bloquea: true,
  },
  {
    nombre: "nombre con tilde combinada (NFD)",
    texto: "Juan Pe\u{0301}rez",
    sinMarcador: true,
    bloquea: true,
  },
  {
    nombre: "observación clínica en mayúsculas no es nombre",
    texto: "PCR COVID NEGATIVO, ALERGIA PENICILINA",
    sinMarcador: true,
    bloquea: false,
  },
  {
    nombre: "marcador seguido de texto clínico en mayúsculas no es nombre",
    texto: "PACIENTE CON EPOC",
    sinMarcador: true,
    bloquea: false,
  },
  {
    nombre: "cargo con acrónimo no es nombre",
    texto: "Enfermera UCI",
    sinMarcador: true,
    bloquea: false,
  },
  {
    nombre: "estado logístico en mayúsculas no es nombre",
    texto: "TRASLADO URGENTE",
    sinMarcador: true,
    bloquea: false,
  },
  {
    nombre: "residual: nombre en minúscula tras marcador no se detecta",
    texto: "paciente juan perez",
    sinMarcador: true,
    bloquea: false,
  },
  {
    nombre: "residual: nombre en minúscula sin marcador no se detecta",
    texto: "juan perez",
    sinMarcador: true,
    bloquea: false,
  },
  {
    nombre: "residual: nombre con estilo mixto no se detecta",
    texto: "JUAN Pérez",
    sinMarcador: true,
    bloquea: false,
  },
];
