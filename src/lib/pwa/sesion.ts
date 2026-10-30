export function sesionVencida(expiraEnSegundos: number | undefined, ahoraMs: number): boolean {
  return expiraEnSegundos !== undefined && ahoraMs / 1000 >= expiraEnSegundos;
}
