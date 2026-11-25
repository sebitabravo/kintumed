import { describe, expect, it } from "vitest";
import { esquemaIncidenteSync } from "./incidente";

describe("esquemaIncidenteSync (KIN-019, CU-19)", () => {
  const descripcion = "Vía cortada sintética";

  it("acepta tipo de incidente, impideContinuar booleano y descripción sintética (RF-37)", () => {
    expect(
      esquemaIncidenteSync.safeParse({ tipoIncidenteId: 3, impideContinuar: true, descripcion }).success,
    ).toBe(true);
  });

  it("exige impideContinuar y descripción", () => {
    expect(esquemaIncidenteSync.safeParse({ tipoIncidenteId: 3, descripcion }).success).toBe(false);
    expect(esquemaIncidenteSync.safeParse({ tipoIncidenteId: 3, impideContinuar: true }).success).toBe(false);
    expect(
      esquemaIncidenteSync.safeParse({ tipoIncidenteId: 3, impideContinuar: true, descripcion: "  " }).success,
    ).toBe(false);
  });

  it("admite Unicode de operación y rechaza texto vacío o excesivo", () => {
    const datos = { tipoIncidenteId: 3, impideContinuar: false };
    const unicode = "Señal débil · ruta Nº 3 ⚠️";
    expect(esquemaIncidenteSync.parse({ ...datos, descripcion: unicode }).descripcion).toBe(unicode);
    for (const descripcion of ["   ", "🚑".repeat(2_000)]) {
      expect(esquemaIncidenteSync.safeParse({ ...datos, descripcion }).success).toBe(false);
    }
  });

  it("rechaza un RUN o un nombre de persona en la descripción (Tabla 56)", () => {
    for (const texto of ["Paciente 12.345.678-5 con fiebre", "Se avisó a Juan Perez del servicio"]) {
      const resultado = esquemaIncidenteSync.safeParse({ tipoIncidenteId: 3, impideContinuar: false, descripcion: texto });
      expect(resultado.success, texto).toBe(false);
    }
  });

  it("rechaza más de 200 caracteres y claves desconocidas", () => {
    expect(
      esquemaIncidenteSync.safeParse({ tipoIncidenteId: 3, impideContinuar: false, descripcion: "a".repeat(201) })
        .success,
    ).toBe(false);
    expect(
      esquemaIncidenteSync.safeParse({ tipoIncidenteId: 3, impideContinuar: false, descripcion, notas: "x" }).success,
    ).toBe(false);
  });

  it("rechaza tipoIncidenteId no entero o fuera de smallint positivo", () => {
    expect(esquemaIncidenteSync.safeParse({ tipoIncidenteId: 0, impideContinuar: false, descripcion }).success).toBe(
      false,
    );
    expect(esquemaIncidenteSync.safeParse({ tipoIncidenteId: 2.5, impideContinuar: false, descripcion }).success).toBe(
      false,
    );
  });
});
