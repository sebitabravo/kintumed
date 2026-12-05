// Casos de uso de administración de cuentas (CU-13). Recibe un puerto: el adaptador Supabase vive en src/lib/supabase/.
import type { UserRole } from "@/db/enums";
import { generarClaveTemporal } from "@/lib/clave/temporal";
import type { CambioCuenta } from "./usuarios";

export interface FilaUsuario {
  id: string;
  rol: UserRole;
  activo: boolean;
}

export interface UsuarioListado {
  id: string;
  nombreVisible: string;
  correo: string | null;
  rol: UserRole;
  activo: boolean;
}

export interface PaginaUsuarios {
  filas: UsuarioListado[];
  total: number;
  tamanoPagina: number;
}

export type AccionAdmin =
  | "usuario_crear"
  | "usuario_rol"
  | "usuario_activo"
  | "sesiones_revocar"
  | "catalogo_agregar"
  | "catalogo_vigencia"
  | "usuario_clave_restablecida";

type ResultadoPuerto = { ok: true } | { ok: false; codigo: string };

export interface PuertoAdminUsuarios {
  leerUsuario(id: string): Promise<FilaUsuario | null>;
  crearCuentaAuth(correo: string, contrasena: string): Promise<{ id: string } | { error: "correo_duplicado" | "fallo_auth" }>;
  eliminarCuentaAuth(id: string): Promise<boolean>;
  fijarClaveTemporal(objetivoId: string, contrasena: string): Promise<ResultadoPuerto>;
  registrarOperacion(actorId: string, accion: "usuario_clave_restablecida", recurso: string): Promise<void>;
  registrarUsuario(actorId: string, fila: { id: string; rol: UserRole; nombreVisible: string }): Promise<ResultadoPuerto>;
  cambiarUsuario(actorId: string, objetivoId: string, cambio: CambioCuenta): Promise<ResultadoPuerto>;
  revocarSesiones(actorId: string, objetivoId: string): Promise<ResultadoPuerto>;
  registrarRechazo(actorId: string, accion: AccionAdmin, recurso: string): Promise<void>;
  listarUsuarios(pagina: number): Promise<PaginaUsuarios>;
}

export type Resultado<T = void> = { ok: true; valor: T } | { ok: false; estado: number; codigo: string };

const ESTADO_POR_CODIGO: Record<string, number> = {
  rol_no_autorizado: 403,
  usuario_no_encontrado: 404,
  autodesactivacion: 409,
  ultimo_admin_activo: 409,
  correo_duplicado: 409,
  rol_invalido: 422,
  elemento_no_encontrado: 404,
  elemento_duplicado: 409,
  datos_invalidos: 422,
  referencia_invalida: 422,
  catalogo_inactivo: 409,
  autorestablecimiento: 409,
};

const fallo = (codigo: string): { ok: false; estado: number; codigo: string } => ({
  ok: false,
  estado: ESTADO_POR_CODIGO[codigo] ?? 500,
  codigo,
});

// La auditoría de un rechazo no cambia la respuesta: si falla se registra, sin ocultar el código real.
async function auditarRechazo(
  puerto: PuertoAdminUsuarios,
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

// Revalidación previa a la lectura o escritura. La función SQL vuelve a validar dentro de su transacción.
export async function verificarAdminVigente(
  puerto: Pick<PuertoAdminUsuarios, "leerUsuario">,
  actorId: string,
): Promise<Resultado> {
  const actor = await puerto.leerUsuario(actorId);
  if (!actor || !actor.activo || actor.rol !== "admin") return fallo("rol_no_autorizado");
  return { ok: true, valor: undefined };
}

export async function listarCuentas(
  puerto: PuertoAdminUsuarios,
  actorId: string,
  pagina: number,
): Promise<Resultado<PaginaUsuarios>> {
  const acceso = await verificarAdminVigente(puerto, actorId);
  if (!acceso.ok) return acceso;
  return { ok: true, valor: await puerto.listarUsuarios(pagina) };
}

export async function crearCuenta(
  puerto: PuertoAdminUsuarios,
  actorId: string,
  entrada: { correo: string; rol: UserRole; nombreVisible: string },
  generar: () => string = () => generarClaveTemporal(),
): Promise<Resultado<{ id: string; claveTemporal: string }>> {
  const acceso = await verificarAdminVigente(puerto, actorId);
  if (!acceso.ok) return acceso;

  const claveTemporal = generar();
  const cuenta = await puerto.crearCuentaAuth(entrada.correo, claveTemporal);
  if ("error" in cuenta) {
    await auditarRechazo(puerto, actorId, "usuario_crear", "usuario:nueva");
    return cuenta.error === "correo_duplicado" ? fallo("correo_duplicado") : fallo("error_interno");
  }

  const registrado = await puerto.registrarUsuario(actorId, {
    id: cuenta.id,
    rol: entrada.rol,
    nombreVisible: entrada.nombreVisible,
  });
  if (!registrado.ok) {
    // Compensación (D4): Auth no participa de la transacción de BD; sin fila de usuario la cuenta no debe quedar.
    const limpiada = await puerto.eliminarCuentaAuth(cuenta.id);
    await auditarRechazo(puerto, actorId, "usuario_crear", "usuario:nueva");
    return limpiada ? fallo(registrado.codigo) : fallo("limpieza_pendiente");
  }
  return { ok: true, valor: { id: cuenta.id, claveTemporal } };
}

// La clave temporal se fija antes de revocar: las sesiones anteriores caen con la clave vieja, no entre medias.
// Si la auditoría de éxito falla, la excepción sube y la clave no llega a mostrarse (cierre fallido).
export async function restablecerClaveCuenta(
  puerto: PuertoAdminUsuarios,
  actorId: string,
  objetivoId: string,
  generar: () => string = () => generarClaveTemporal(),
): Promise<Resultado<{ claveTemporal: string }>> {
  const recurso = `usuario:${objetivoId}`;
  const acceso = await verificarAdminVigente(puerto, actorId);
  if (!acceso.ok) return acceso;

  if (actorId === objetivoId) {
    await auditarRechazo(puerto, actorId, "usuario_clave_restablecida", recurso);
    return fallo("autorestablecimiento");
  }
  if (!(await puerto.leerUsuario(objetivoId))) {
    await auditarRechazo(puerto, actorId, "usuario_clave_restablecida", recurso);
    return fallo("usuario_no_encontrado");
  }

  const claveTemporal = generar();
  const fijada = await puerto.fijarClaveTemporal(objetivoId, claveTemporal);
  if (!fijada.ok) {
    await auditarRechazo(puerto, actorId, "usuario_clave_restablecida", recurso);
    return fallo(fijada.codigo);
  }

  const revocadas = await puerto.revocarSesiones(actorId, objetivoId);
  if (!revocadas.ok) {
    await auditarRechazo(puerto, actorId, "usuario_clave_restablecida", recurso);
    return fallo(revocadas.codigo);
  }

  await puerto.registrarOperacion(actorId, "usuario_clave_restablecida", recurso);
  return { ok: true, valor: { claveTemporal } };
}

export async function cambiarCuenta(
  puerto: PuertoAdminUsuarios,
  actorId: string,
  objetivoId: string,
  cambio: CambioCuenta,
): Promise<Resultado> {
  const acceso = await verificarAdminVigente(puerto, actorId);
  if (!acceso.ok) return acceso;

  const resultado = await puerto.cambiarUsuario(actorId, objetivoId, cambio);
  if (!resultado.ok) {
    const accion: AccionAdmin = cambio.rol !== undefined ? "usuario_rol" : "usuario_activo";
    await auditarRechazo(puerto, actorId, accion, `usuario:${objetivoId}`);
    return fallo(resultado.codigo);
  }
  return { ok: true, valor: undefined };
}

export async function revocarSesionesCuenta(
  puerto: PuertoAdminUsuarios,
  actorId: string,
  objetivoId: string,
): Promise<Resultado> {
  const acceso = await verificarAdminVigente(puerto, actorId);
  if (!acceso.ok) return acceso;

  const resultado = await puerto.revocarSesiones(actorId, objetivoId);
  if (!resultado.ok) {
    await auditarRechazo(puerto, actorId, "sesiones_revocar", `usuario:${objetivoId}`);
    return fallo(resultado.codigo);
  }
  return { ok: true, valor: undefined };
}
