// Lógica pura de los filtros de /manual (texto + rol) con resaltado.
// Sin DOM ni framework: se prueba en node y la página la consume desde un <script> empaquetado.

export interface RangoResaltado {
  inicio: number;
  fin: number;
}

/** Minúsculas sin diacríticos para comparar; el resaltado siempre usa el texto original. */
export function normalizarBusqueda(texto: string): string {
  return texto.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

function mapaNormalizado(minuscula: string): { normalizado: string; mapa: number[] } {
  let normalizado = "";
  const mapa: number[] = [];
  for (let i = 0; i < minuscula.length; i += 1) {
    const parte = (minuscula[i] ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    for (let j = 0; j < parte.length; j += 1) {
      normalizado += parte[j];
      mapa.push(i);
    }
  }
  return { normalizado, mapa };
}

/**
 * Rangos en el texto original de cada ocurrencia no solapada de la consulta ya normalizada.
 * Vacío si la consulta está vacía o no coincide: la consulta nunca se convierte en markup
 * porque el resaltado solo recorta fragmentos del texto original.
 */
export function rangosEnTexto(original: string, consultaNormalizada: string): RangoResaltado[] {
  if (consultaNormalizada === "") return [];
  const { normalizado, mapa } = mapaNormalizado(original.toLowerCase());
  const rangos: RangoResaltado[] = [];
  let desde = 0;
  while (desde <= normalizado.length - consultaNormalizada.length) {
    const inicio = normalizado.indexOf(consultaNormalizada, desde);
    if (inicio < 0) break;
    const finNormalizado = inicio + consultaNormalizada.length;
    rangos.push({ inicio: mapa[inicio] ?? 0, fin: (mapa[finNormalizado - 1] ?? 0) + 1 });
    desde = finNormalizado;
  }
  return rangos;
}

/** Una sección queda visible solo si coincide el rol elegido y el texto buscado a la vez. */
export function seccionVisible(
  roles: readonly string[],
  rolElegido: string,
  textoSeccion: string,
  consultaNormalizada: string,
): boolean {
  const coincideRol = rolElegido === "" || roles.includes(rolElegido);
  const coincideTexto =
    consultaNormalizada === "" || normalizarBusqueda(textoSeccion).includes(consultaNormalizada);
  return coincideRol && coincideTexto;
}

/** Mensaje del contador (lo anuncia role=status): total sin filtros o resultado combinado. */
export function textoAvisoConteo(total: number, visibles: number, hayFiltro: boolean): string {
  if (!hayFiltro) return `${total} secciones en total.`;
  if (visibles === 0) return "Ninguna sección coincide con la búsqueda.";
  if (visibles === 1) return "1 sección coincide.";
  return `${visibles} secciones coinciden.`;
}
