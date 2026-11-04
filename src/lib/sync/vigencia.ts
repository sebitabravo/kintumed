export function usuarioVigente(usuarioStore: string, usuarioActual: string | null): boolean {
  return usuarioActual === usuarioStore;
}
