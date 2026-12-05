// Cambio de contraseña del propio usuario (CU-13 extendido). El puerto aísla Supabase: ver src/lib/supabase/cambio-clave.ts.
import type { ResultadoAcceso } from "@/lib/login";

export interface PuertoCambioClave {
  // Mismo contador por cuenta que el login: es la misma credencial y comparte el bloqueo.
  reservarIntento(correo: string): Promise<boolean>;
  confirmarIntento(correo: string): Promise<void>;
  verificarClaveActual(correo: string, claveActual: string): Promise<boolean>;
  fijarClavePropia(usuarioId: string, claveNueva: string): Promise<{ ok: true } | { ok: false; codigo: string }>;
  registrarAuditoria(usuarioId: string, resultado: ResultadoAcceso): Promise<void>;
}

export type ResultadoCambioClave = { ok: true; valor: undefined } | { ok: false; estado: number; codigo: string };

const ESTADO_POR_CODIGO: Record<string, number> = {
  clave_actual_incorrecta: 422,
  clave_bloqueada: 429,
  clave_debil: 422,
  clave_igual_anterior: 422,
};

const fallo = (codigo: string): ResultadoCambioClave => ({
  ok: false,
  estado: ESTADO_POR_CODIGO[codigo] ?? 500,
  codigo,
});

// Un fallo de infraestructura se propaga: el llamador responde error_interno y nunca informa un cambio no aplicado.
export async function cambiarClavePropia(
  puerto: PuertoCambioClave,
  usuario: { id: string; correo: string },
  entrada: { claveActual: string; claveNueva: string },
): Promise<ResultadoCambioClave> {
  if (!(await puerto.reservarIntento(usuario.correo))) {
    await puerto.registrarAuditoria(usuario.id, "rechazo");
    return fallo("clave_bloqueada");
  }
  if (!(await puerto.verificarClaveActual(usuario.correo, entrada.claveActual))) {
    await puerto.registrarAuditoria(usuario.id, "rechazo");
    return fallo("clave_actual_incorrecta");
  }
  await puerto.confirmarIntento(usuario.correo);

  const fijada = await puerto.fijarClavePropia(usuario.id, entrada.claveNueva);
  if (!fijada.ok) {
    await puerto.registrarAuditoria(usuario.id, "rechazo");
    return fallo(fijada.codigo);
  }

  await puerto.registrarAuditoria(usuario.id, "exito");
  return { ok: true, valor: undefined };
}
