// Vocabulario de la vista de auditoría (KIN-029): nunca se muestran identificadores internos como
// texto (skill kintumed-design). Las acciones y resultados futuros se humanizan como respaldo.
const ACCIONES: Record<string, string> = {
  login: "Inicio de sesión",
  login_bloqueado: "Inicio de sesión bloqueado",
  acceso_denegado: "Acceso denegado",
  lectura: "Lectura",
};

const RESULTADOS: Record<string, string> = {
  exito: "Correcto",
  correcto: "Correcto",
  rechazo: "Rechazado",
};

function humanizar(valor: string): string {
  return valor.replaceAll("_", " ").replace(/^\p{L}/u, (letra) => letra.toUpperCase());
}

export function etiquetaAccion(accion: string): string {
  return ACCIONES[accion] ?? humanizar(accion);
}

export function etiquetaResultado(resultado: string): string {
  return RESULTADOS[resultado] ?? humanizar(resultado);
}
