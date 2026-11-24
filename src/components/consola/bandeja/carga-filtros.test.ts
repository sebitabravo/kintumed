import { describe, expect, it, vi } from "vitest";
import { marcarRegionCargando } from "./carga-filtros";

// Carga visible al filtrar: la región de la bandeja se anuncia ocupada y la barra fina del shell
// muestra el progreso; sin spinners ni bloqueos. El destino vive en la isla (bandeja-solicitudes)
// y la barra en el shell (data-barra-carga).
const regionFalsa = () => ({
  setAttribute: vi.fn(),
});

describe("marcarRegionCargando", () => {
  it("marca aria-busy en la región de la bandeja y activa la barra de carga", () => {
    const region = regionFalsa();
    const barra = { dataset: {} as DOMStringMap };
    const documento = {
      getElementById: (id: string) => (id === "bandeja-solicitudes" ? region : null),
      querySelector: () => barra,
    } as unknown as Document;

    marcarRegionCargando(documento);

    expect(region.setAttribute).toHaveBeenCalledWith("aria-busy", "true");
    expect(barra.dataset.estado).toBe("cargando");
  });

  it("no toca la barra cuando la región no está presente (ej. filtros inválidos)", () => {
    const barra = { dataset: {} as DOMStringMap };
    const documento = {
      getElementById: () => null,
      querySelector: () => barra,
    } as unknown as Document;

    marcarRegionCargando(documento);

    expect(barra.dataset.estado).toBeUndefined();
  });
});
