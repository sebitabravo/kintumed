import { CLAVE_USUARIO_PWA } from "@/lib/pwa/cliente";

let almacenamientoBloqueado = false;

export function asegurarUsuarioPwa(usuarioId: string): boolean {
  try {
    const storage = globalThis.localStorage;
    if (storage.getItem(CLAVE_USUARIO_PWA) === null) {
      storage.setItem(CLAVE_USUARIO_PWA, usuarioId);
    }
    almacenamientoBloqueado = false;
    return true;
  } catch {
    almacenamientoBloqueado = true;
    return false;
  }
}

export function leerUsuarioPwa(respaldoCuandoNoDisponible?: string): string | null {
  try {
    const valor = globalThis.localStorage.getItem(CLAVE_USUARIO_PWA);
    if (valor !== null) {
      almacenamientoBloqueado = false;
      return valor;
    }
    return almacenamientoBloqueado ? (respaldoCuandoNoDisponible ?? null) : null;
  } catch {
    return respaldoCuandoNoDisponible ?? null;
  }
}

export function escucharCambioUsuarioPwa(oyente: (usuario: string | null) => void): () => void {
  const escuchar = (evento: StorageEvent): void => {
    if (evento.key === CLAVE_USUARIO_PWA) oyente(evento.newValue);
  };

  globalThis.window.addEventListener("storage", escuchar);
  return () => globalThis.window.removeEventListener("storage", escuchar);
}
