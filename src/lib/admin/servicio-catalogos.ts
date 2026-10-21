// Casos de uso de catálogos (KIN-028, CU-14). Mismo patrón que servicio-usuarios: revalida al actor y audita rechazos.
import { type CatalogoAdministrable, convertirCampos, definicionCatalogo } from "./catalogos";
import { type AccionAdmin, type PuertoAdminUsuarios, type Resultado, verificarAdminVigente } from "./servicio-usuarios";

export interface ElementoCatalogo {
  id: number;
  [columna: string]: string | number | boolean | null;
}

export interface PaginaCatalogo {
  filas: ElementoCatalogo[];
  total: number;
  tamanoPagina: number;
}

export interface OpcionReferencia {
  id: number;
  etiqueta: string;
}

type ResultadoPuerto = { ok: true } | { ok: false; codigo: string };

export interface PuertoAdminCatalogos extends Pick<PuertoAdminUsuarios, "leerUsuario" | "registrarRechazo"> {
  listarElementos(catalogo: CatalogoAdministrable, pagina: number): Promise<PaginaCatalogo>;
  listarOpciones(tabla: "tipo_movil" | "base"): Promise<OpcionReferencia[]>;
  agregarElemento(
    actorId: string,
    catalogo: CatalogoAdministrable,
    datos: Record<string, string | number | boolean | undefined>,
  ): Promise<{ ok: true; id: number } | { ok: false; codigo: string }>;
  cambiarVigencia(
    actorId: string,
    catalogo: CatalogoAdministrable,
    id: number,
    vigente: boolean,
  ): Promise<ResultadoPuerto>;
}

const ESTADO_POR_CODIGO: Record<string, number> = {
  rol_no_autorizado: 403,
  elemento_no_encontrado: 404,
  elemento_duplicado: 409,
  datos_invalidos: 422,
  referencia_invalida: 422,
  catalogo_inactivo: 409,
};

const fallo = (codigo: string): { ok: false; estado: number; codigo: string } => ({
  ok: false,
  estado: ESTADO_POR_CODIGO[codigo] ?? 500,
  codigo,
});

async function auditarRechazo(
  puerto: PuertoAdminCatalogos,
  actorId: string,
  accion: AccionAdmin,
  recurso: string,
): Promise<void> {
  try {
    await puerto.registrarRechazo(actorId, accion, recurso);
  } catch (error) {
    console.error("auditoria_rechazo_fallida", accion, error);
  }
}

export async function listarCatalogo(
  puerto: PuertoAdminCatalogos,
  actorId: string,
  catalogo: CatalogoAdministrable,
  pagina: number,
): Promise<Resultado<PaginaCatalogo>> {
  const acceso = await verificarAdminVigente(puerto, actorId);
  if (!acceso.ok) return acceso;
  return { ok: true, valor: await puerto.listarElementos(catalogo, pagina) };
}

export async function opcionesDeReferencia(
  puerto: PuertoAdminCatalogos,
  actorId: string,
  tabla: "tipo_movil" | "base",
): Promise<Resultado<OpcionReferencia[]>> {
  const acceso = await verificarAdminVigente(puerto, actorId);
  if (!acceso.ok) return acceso;
  return { ok: true, valor: await puerto.listarOpciones(tabla) };
}

export async function agregarElementoCatalogo(
  puerto: PuertoAdminCatalogos,
  actorId: string,
  catalogo: CatalogoAdministrable,
  crudo: Record<string, string>,
): Promise<Resultado<{ id: number }>> {
  const acceso = await verificarAdminVigente(puerto, actorId);
  if (!acceso.ok) return acceso;

  const validado = definicionCatalogo(catalogo).esquema.safeParse(convertirCampos(catalogo, crudo));
  if (!validado.success) {
    await auditarRechazo(puerto, actorId, "catalogo_agregar", `catalogo:${catalogo}`);
    return fallo("datos_invalidos");
  }

  const resultado = await puerto.agregarElemento(actorId, catalogo, validado.data);
  if (!resultado.ok) {
    await auditarRechazo(puerto, actorId, "catalogo_agregar", `catalogo:${catalogo}`);
    return fallo(resultado.codigo);
  }
  return { ok: true, valor: { id: resultado.id } };
}

export async function cambiarVigenciaElemento(
  puerto: PuertoAdminCatalogos,
  actorId: string,
  catalogo: CatalogoAdministrable,
  id: number,
  vigente: boolean,
): Promise<Resultado> {
  const acceso = await verificarAdminVigente(puerto, actorId);
  if (!acceso.ok) return acceso;

  const resultado = await puerto.cambiarVigencia(actorId, catalogo, id, vigente);
  if (!resultado.ok) {
    await auditarRechazo(puerto, actorId, "catalogo_vigencia", `${catalogo}:${id}`);
    return fallo(resultado.codigo);
  }
  return { ok: true, valor: undefined };
}
