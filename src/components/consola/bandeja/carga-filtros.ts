// Carga visible al filtrar (KIN-011): la región de la bandeja se anuncia ocupada y la barra fina
// del shell (`.barra-carga`) muestra el avance. Sin spinners que tapen contenido ni bloqueos.
export function marcarRegionCargando(documento: Document): void {
  const region = documento.getElementById("bandeja-solicitudes");
  if (!region) return;
  region.setAttribute("aria-busy", "true");
  const barra = documento.querySelector<HTMLElement>("[data-barra-carga]");
  if (barra) barra.dataset.estado = "cargando";
}
