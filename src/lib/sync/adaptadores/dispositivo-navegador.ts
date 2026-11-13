// UUID de la instalación de la PWA (Anexo A, tabla `dispositivo`). Se genera la primera vez y se conserva en el
// navegador. Va por usuario: un dispositivo pertenece a una sola cuenta en la base.
export interface AlmacenClaves {
  getItem(clave: string): string | null;
  setItem(clave: string, valor: string): void;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function obtenerDispositivoId(
  usuarioId: string,
  opciones: { almacen?: AlmacenClaves | null; generarUuid?: () => string } = {},
): string | null {
  const almacen = opciones.almacen === undefined ? leerLocalStorage() : opciones.almacen;
  if (!almacen) return null;
  const clave = `kintumed.dispositivo.${usuarioId}`;
  try {
    const existente = almacen.getItem(clave);
    if (existente && UUID.test(existente)) return existente;
    const nuevo = (opciones.generarUuid ?? (() => globalThis.crypto.randomUUID()))();
    almacen.setItem(clave, nuevo);
    return nuevo;
  } catch {
    // Almacenamiento bloqueado (modo privado): el sync sigue sin dispositivo, que es opcional.
    return null;
  }
}

function leerLocalStorage(): AlmacenClaves | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}
