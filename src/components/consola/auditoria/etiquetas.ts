import { RESULTADOS_AUDITORIA, type OpcionResultadoAuditoria } from "@/lib/auditoria/resultados";

// Vocabulario de la vista de auditoría (KIN-029): nunca se muestran identificadores internos como
// texto (skill kintumed-design). Las acciones y resultados futuros se humanizan como respaldo.
const ACCIONES: Record<string, string> = {
  login: "Inicio de sesión",
  login_bloqueado: "Inicio de sesión bloqueado",
  acceso_denegado: "Acceso denegado",
  lectura: "Lectura",
  catalogo_insert: "Alta en catálogo",
  catalogo_update: "Cambio en catálogo",
  catalogo_delete: "Baja en catálogo",
  evento_update: "Intento de modificar un evento",
  evento_delete: "Intento de borrar un evento",
  exportacion_insert: "Exportación estadística",
  usuario_crear: "Creación de cuenta",
  usuario_activo: "Cambio de estado de cuenta",
  usuario_rol: "Cambio de rol",
  usuario_clave_restablecida: "Restablecimiento de contraseña",
  usuario_clave_cambiada: "Cambio de contraseña",
  recuperacion_solicitada: "Solicitud de recuperación de contraseña",
  recuperacion_confirmada: "Confirmación de enlace de recuperación",
  consulta_historial: "Consulta de historial",
  cierre_mes: "Cierre mensual de indicadores",
  mfa_verificar: "Verificación en dos pasos",
  mfa_alta: "Alta de verificación en dos pasos",
  mfa_baja: "Baja de verificación en dos pasos",
};

function humanizar(valor: string): string {
  return valor.replaceAll("_", " ").replace(/^\p{L}/u, (letra) => letra.toUpperCase());
}

export interface EtiquetaRecurso {
  nombre: string;
  detalle: string | null;
}

// Recurso humano por segmento de ruta (KIN-029): en la tabla nunca se muestra un identificardor
// interno; el detalle técnico queda en el atributo title de la celda.
const RECURSOS_RUTA: Record<string, string> = {
  cama: "Cama",
  catalogos: "Catálogos",
  exportacion: "Exportación",
  historial: "Historial",
  indicadores: "Indicadores",
  solicitudes: "Solicitud",
  usuarios: "Usuarios",
};

const SECCIONES_RUTA: Record<string, string> = {
  admin: "Administración",
  api: "API",
  consola: "Consola",
};

// UUID, hexadecimal largo o número puro: es el identificador del recurso y sale del nombre visible.
const ES_IDENTIFICADOR =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$|^[0-9a-f]{20,}$|^\d+$/i;

export function etiquetaRecurso(recurso: string | null): EtiquetaRecurso {
  if (!recurso) return { nombre: "Sin recurso", detalle: null };
  if (recurso.startsWith("cuenta:")) return { nombre: "Cuenta de usuario", detalle: recurso };
  if (recurso.startsWith("/")) return etiquetaRuta(recurso);
  if (/\S{24,}/.test(recurso)) return { nombre: "Recurso registrado", detalle: recurso };
  return { nombre: humanizar(recurso), detalle: null };
}

function etiquetaRuta(recurso: string): EtiquetaRecurso {
  const segmentos = recurso.split("/").filter((segmento) => segmento !== "");
  const visibles = segmentos.filter((segmento) => !ES_IDENTIFICADOR.test(segmento));
  // Preferimos el nombre del recurso puntual; la sección (consola, admin, api) solo si no hay otro.
  const recursos = visibles.filter((segmento) => RECURSOS_RUTA[segmento] !== undefined).map((segmento) => RECURSOS_RUTA[segmento]);
  const secciones = visibles.filter((segmento) => SECCIONES_RUTA[segmento] !== undefined).map((segmento) => SECCIONES_RUTA[segmento]);
  const resto = visibles.filter((segmento) => !RECURSOS_RUTA[segmento] && !SECCIONES_RUTA[segmento]).map(humanizar);
  const nombres = recursos.length > 0 ? [...recursos, ...resto] : [...secciones, ...resto];
  return {
    nombre: nombres.length > 0 ? nombres.join(" · ") : "Ruta interna",
    detalle: visibles.length < segmentos.length ? recurso : null,
  };
}

export function etiquetaAccion(accion: string): string {
  return ACCIONES[accion] ?? humanizar(accion);
}

// El vocabulario vive en src/lib/auditoria/resultados.ts: aquí solo se consulta.
const OPCIONES_RESULTADO: readonly OpcionResultadoAuditoria[] = Object.values(RESULTADOS_AUDITORIA);

const opcionDeResultado = (resultado: string): OpcionResultadoAuditoria | undefined =>
  OPCIONES_RESULTADO.find((opcion) => opcion.valores.includes(resultado));

export function etiquetaResultado(resultado: string): string {
  return opcionDeResultado(resultado)?.etiqueta ?? humanizar(resultado);
}

export type GrupoResultado = OpcionResultadoAuditoria["grupo"] | "neutro";

export function grupoResultado(resultado: string): GrupoResultado {
  return opcionDeResultado(resultado)?.grupo ?? "neutro";
}
