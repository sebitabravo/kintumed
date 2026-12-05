// Glue HTTP de las páginas POST de alta y restablecimiento: la clave temporal viaja solo en la respuesta de esa
// petición (sin URL, cookie, auditoría ni log). Cualquier fallo devuelve un aviso sin clave.
import { z } from "zod";
import { leerFormulario } from "./respuesta";
import { esquemaCrearCuenta } from "./usuarios";
import { crearCuenta, restablecerClaveCuenta, type PuertoAdminUsuarios } from "./servicio-usuarios";

export type ResultadoClaveAdmin =
  | { tipo: "clave"; claveTemporal: string; correo?: string }
  | { tipo: "aviso"; codigo: string };

// Sin generador, el caso de uso usa generarClaveTemporal: solo los tests inyectan uno.
type Generador = () => string;

const CONFIRMACION_RESTABLECIMIENTO = "restablecer";

function etiquetaDeFallo(error: unknown): string {
  return error instanceof Error ? error.name : "desconocido";
}

export async function procesarAltaCuenta(entrada: {
  request: Request;
  actorId: string;
  // Fábrica: el cliente de Auth/BD se crea solo después de validar la entrada.
  obtenerPuerto: () => PuertoAdminUsuarios;
  generar?: Generador;
}): Promise<ResultadoClaveAdmin> {
  const lectura = await leerFormulario(entrada.request);
  if (!lectura.ok) return { tipo: "aviso", codigo: lectura.codigo };
  const validado = esquemaCrearCuenta.safeParse(lectura.datos);
  if (!validado.success) return { tipo: "aviso", codigo: "datos_invalidos" };

  try {
    const resultado = await crearCuenta(
      entrada.obtenerPuerto(),
      entrada.actorId,
      validado.data,
      entrada.generar,
    );
    if (!resultado.ok) return { tipo: "aviso", codigo: resultado.codigo };
    return { tipo: "clave", claveTemporal: resultado.valor.claveTemporal, correo: validado.data.correo };
  } catch (error) {
    console.error("admin_alta_cuenta_fallo", etiquetaDeFallo(error));
    return { tipo: "aviso", codigo: "error_interno" };
  }
}

export async function procesarRestablecimiento(entrada: {
  request: Request;
  actorId: string;
  objetivoId: string;
  // Fábrica: el cliente de Auth/BD se crea solo después de validar la entrada.
  obtenerPuerto: () => PuertoAdminUsuarios;
  generar?: Generador;
}): Promise<ResultadoClaveAdmin> {
  const lectura = await leerFormulario(entrada.request);
  if (!lectura.ok) return { tipo: "aviso", codigo: lectura.codigo };
  if (lectura.datos.confirmar !== CONFIRMACION_RESTABLECIMIENTO) {
    return { tipo: "aviso", codigo: "confirmacion_requerida" };
  }
  const idValido = z.uuid().safeParse(entrada.objetivoId);
  if (!idValido.success) return { tipo: "aviso", codigo: "datos_invalidos" };

  try {
    const resultado = await restablecerClaveCuenta(
      entrada.obtenerPuerto(),
      entrada.actorId,
      idValido.data,
      entrada.generar,
    );
    if (!resultado.ok) return { tipo: "aviso", codigo: resultado.codigo };
    return { tipo: "clave", claveTemporal: resultado.valor.claveTemporal };
  } catch (error) {
    console.error("admin_restablecer_clave_fallo", etiquetaDeFallo(error));
    return { tipo: "aviso", codigo: "error_interno" };
  }
}
