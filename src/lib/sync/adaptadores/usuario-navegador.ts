import { CLAVE_USUARIO_PWA } from "@/lib/pwa/cliente";

export function leerUsuarioPwa(): string | null {
  try {
    return globalThis.localStorage.getItem(CLAVE_USUARIO_PWA);
  } catch {
    return null;
  }
}

export function escucharCambioUsuarioPwa(oyente: (usuario: string | null) => void): () => void {
  const escuchar = (evento: StorageEvent): void => {
    if (evento.key === CLAVE_USUARIO_PWA) oyente(evento.newValue);
  };

  globalThis.window.addEventListener("storage", escuchar);
  return () => globalThis.window.removeEventListener("storage", escuchar);
}
