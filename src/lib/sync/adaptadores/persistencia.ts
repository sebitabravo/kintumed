export async function solicitarPersistencia(nav: Navigator = globalThis.navigator): Promise<boolean> {
  try {
    return (await nav?.storage?.persist?.()) ?? false;
  } catch {
    return false;
  }
}
