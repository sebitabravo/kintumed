import { describe, expect, it } from "vitest";
import {
  FAT_DEMO_BASE,
  FOLIO_DEMO_BASE,
  ID_BASE_DEMO,
  generarLoteDemoReciente,
} from "./demo-reciente";

const ACTORES = {
  operadoraId: "00000000-0000-4000-8000-000000000011",
  gestorId: "00000000-0000-4000-8000-000000000022",
  tripulacionIds: [
    "00000000-0000-4000-8000-000000000033",
    "00000000-0000-4000-8000-000000000044",
  ] as const,
};

describe("generarLoteDemoReciente", () => {
  const lote = generarLoteDemoReciente({
    fechaBaseIso: "2026-12-08T18:00:00.000Z",
    actores: ACTORES,
  });

  it("crea una base DEMO vigente y móviles disponibles ATS/BAS/AVA sin tocar las bases D-31", () => {
    expect(lote.base).toEqual({
      id: ID_BASE_DEMO,
      codigo: "DEMO",
      nombre: "Base piloto sintética",
      vigente: true,
    });
    expect(lote.moviles).toHaveLength(5);
    expect(lote.moviles.every((m) => m.baseId === ID_BASE_DEMO && m.estado === "disponible")).toBe(true);
    expect(lote.moviles.every((m) => m.numero.length <= 10)).toBe(true);
  });

  it("usa solo códigos sintéticos PAC-2xxx y folios/FAT separados de KIN-006", () => {
    expect(lote.solicitudes).toHaveLength(46);
    expect(lote.pacientes.every((p) => p.esSintetico && /^PAC-2\d{3}$/.test(p.codigoSintetico))).toBe(true);
    expect(lote.solicitudes[0]?.folio).toBe(FOLIO_DEMO_BASE);
    expect(lote.atenciones[0]?.numeroFat).toBe(FAT_DEMO_BASE);
  });

  it("incluye casos recientes listos para operar y suficientes cerrados para KPIs sin supresión RNF-12", () => {
    const porEstado = new Map<string, number>();
    for (const s of lote.solicitudes) {
      porEstado.set(s.estado, (porEstado.get(s.estado) ?? 0) + 1);
    }
    expect(porEstado.get("registrada")).toBe(4);
    expect(porEstado.get("en_gestion_cama")).toBe(4);
    expect(porEstado.get("programada")).toBe(4);
    expect(porEstado.get("suspendida")).toBe(5);
    expect(porEstado.get("cerrada")).toBe(29);
    // Todas las programadas traen fecha futura vigente respecto de la fecha base.
    const baseMs = Date.parse("2026-12-08T18:00:00.000Z");
    expect(
      lote.solicitudes
        .filter((s) => s.estado === "programada")
        .every((s) => s.programadaPara !== null && Date.parse(s.programadaPara) > baseMs),
    ).toBe(true);
    // Todas las suspensiones llevan motivo legible y su ID de catálogo.
    const suspensiones = lote.eventos.filter((e) => e.tipo === "suspender");
    expect(suspensiones).toHaveLength(5);
    expect(suspensiones.every((e) => e.datos.motivo === "clínico" && e.datos.motivo_suspension_id === 9002)).toBe(true);
  });

  it("es determinista para una misma fecha base y actores", () => {
    const otro = generarLoteDemoReciente({
      fechaBaseIso: "2026-12-08T18:00:00.000Z",
      actores: ACTORES,
    });
    expect(otro).toEqual(lote);
  });
});
