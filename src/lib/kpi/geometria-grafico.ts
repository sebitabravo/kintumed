// Geometría de escala para gráficos SVG de indicadores (dominio puro sin DOM).
// Calcula marcas legibles entre 0 y el máximo publicado sin alterar el divisor de barras.
const MULTIPLICADORES_BASE_1 = [1, 2, 5, 10] as const;
const MULTIPLICADORES_DECENA = [1, 2, 2.5, 5, 10] as const;

function pasoAgradable(objetivo: number): number {
  const exponente = Math.floor(Math.log10(objetivo));
  const base = 10 ** exponente;
  const fraccion = objetivo / base;
  const tabla = base >= 10 ? MULTIPLICADORES_DECENA : MULTIPLICADORES_BASE_1;
  const mult = tabla.find((m) => fraccion <= m) ?? 10;
  return Math.max(1, Math.round(mult * base));
}

export function calcularMarcasEscala(maximo: number, intervalosObjetivo = 4): number[] {
  if (!Number.isFinite(maximo) || maximo <= 0) return [0];
  const tope = Math.ceil(maximo);
  if (tope <= intervalosObjetivo) {
    return Array.from({ length: tope + 1 }, (_, i) => i);
  }
  const paso = pasoAgradable(tope / Math.max(1, intervalosObjetivo));
  const marcas: number[] = [];
  for (let valor = 0; valor <= tope; valor += paso) {
    marcas.push(valor);
  }
  const ultima = marcas.at(-1) ?? 0;
  // Si falta un tramo apreciable hasta el máximo, añade la marca final para cerrar la escala.
  if (ultima < tope && (tope - ultima) / tope >= 0.12) {
    marcas.push(tope);
  }
  return marcas;
}
