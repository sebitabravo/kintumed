type Oyente = (estado: string) => void;

const vigentes = new Map<string, string>();
const oyentes = new Map<string, Set<Oyente>>();

// Las islas de la ficha no comparten props: la de hitos publica el estado efectivo y las demás lo escuchan.
export function publicarEstadoFicha(atencionId: string, estado: string): void {
  const anterior = vigentes.get(atencionId);
  vigentes.set(atencionId, estado);
  if (anterior === estado) return;
  for (const oyente of oyentes.get(atencionId) ?? []) oyente(estado);
}

export function suscribirEstadoFicha(atencionId: string, oyente: Oyente): () => void {
  const conjunto = oyentes.get(atencionId) ?? new Set();
  conjunto.add(oyente);
  oyentes.set(atencionId, conjunto);
  const vigente = vigentes.get(atencionId);
  if (vigente !== undefined) oyente(vigente);
  return () => {
    conjunto.delete(oyente);
    if (conjunto.size === 0) oyentes.delete(atencionId);
  };
}

export function reiniciarEstadosFicha(): void {
  vigentes.clear();
  oyentes.clear();
}
