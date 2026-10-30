// `expiraEpochSegundos` es el instante absoluto de vencimiento (epoch en segundos), no una duración.
export function sesionVencida(expiraEpochSegundos: number | undefined, ahoraMs: number): boolean {
  return expiraEpochSegundos !== undefined && ahoraMs / 1000 >= expiraEpochSegundos;
}
