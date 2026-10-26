import { describe, expect, it } from "vitest";
import { transicionar } from "../estados.ts";
import {
  esquemaReprogramacion,
  esquemaSuspension,
  revisarPiiSuspension,
} from "./suspension.ts";

const ID = "00000000-0021-4000-8000-000000000101";

describe("esquemaSuspension", () => {
  it("acepta motivo y normaliza observación opcional", () => {
    expect(esquemaSuspension.safeParse({ solicitudId: ID, motivoSuspensionId: 9005, observacion: "  Móvil  " }))
      .toMatchObject({ success: true, data: { solicitudId: ID, motivoSuspensionId: 9005, observacion: "Móvil" } });
    expect(esquemaSuspension.safeParse({ solicitudId: ID, motivoSuspensionId: 9005, observacion: "  " }))
      .toMatchObject({ success: true, data: { observacion: null } });
    expect(esquemaSuspension.safeParse({ solicitudId: ID, motivoSuspensionId: 9005 }))
      .toMatchObject({ success: true, data: { observacion: null } });
  });

  it.each([undefined, null, 0, -1, 1.5, 32768, "9005"])("rechaza motivo inválido %s", (motivoSuspensionId) => {
    expect(esquemaSuspension.safeParse({ solicitudId: ID, motivoSuspensionId }).success).toBe(false);
  });

  it("rechaza identificador inválido, campos ajenos y observación de más de 300 caracteres", () => {
    expect(esquemaSuspension.safeParse({ solicitudId: "incorrecto", motivoSuspensionId: 9005 }).success).toBe(false);
    expect(esquemaSuspension.safeParse({ solicitudId: ID, motivoSuspensionId: 9005, estado: "cerrada" }).success)
      .toBe(false);
    expect(esquemaSuspension.safeParse({
      solicitudId: ID, motivoSuspensionId: 9005, observacion: "a".repeat(300),
    }).success)
      .toBe(true);
    expect(esquemaSuspension.safeParse({
      solicitudId: ID, motivoSuspensionId: 9005, observacion: "a".repeat(301),
    }).success)
      .toBe(false);
  });
});

describe("esquemaReprogramacion", () => {
  it("exige UUID y normaliza una observación opcional", () => {
    expect(esquemaReprogramacion.safeParse({ origenId: ID, observacion: "  Nuevo horario  " }))
      .toMatchObject({ success: true, data: { origenId: ID, observacion: "Nuevo horario" } });
    expect(esquemaReprogramacion.safeParse({ origenId: ID }))
      .toMatchObject({ success: true, data: { observacion: null } });
    expect(esquemaReprogramacion.safeParse({ origenId: ID, observacion: "  " }))
      .toMatchObject({ success: true, data: { observacion: null } });
    expect(esquemaReprogramacion.safeParse({ origenId: "incorrecto" }).success).toBe(false);
    expect(esquemaReprogramacion.safeParse({ origenId: ID, estado: "registrada" }).success).toBe(false);
  });

  it("usa el límite de observaciones de una solicitud nueva", () => {
    expect(esquemaReprogramacion.safeParse({ origenId: ID, observacion: "a".repeat(2000) }).success).toBe(true);
    expect(esquemaReprogramacion.safeParse({ origenId: ID, observacion: "a".repeat(2001) }).success).toBe(false);
  });
});

describe("PII y máquina de estados", () => {
  it("bloquea PII en el texto libre y permite texto operacional", () => {
    expect(revisarPiiSuspension({ observacion: "nombre Persona" }).length).toBeGreaterThan(0);
    expect(revisarPiiSuspension({ observacion: "Cambio de móvil" })).toEqual([]);
    expect(revisarPiiSuspension({ observacion: null })).toEqual([]);
  });

  it.each(["en_gestion_cama", "programada", "despachada", "en_curso"] as const)(
    "admite suspensión desde %s solo con motivo", (estado) => {
      expect(transicionar(estado, "suspender", { motivo: "móvil" }).ok).toBe(true);
      expect(transicionar(estado, "suspender", { motivo: "" }).ok).toBe(false);
    },
  );

  it("admite reprogramar desde suspendida solo con origen", () => {
    expect(transicionar("suspendida", "reprogramar", { solicitudOrigenId: ID }).ok).toBe(true);
    expect(transicionar("suspendida", "reprogramar", { solicitudOrigenId: "" }).ok).toBe(false);
    expect(transicionar("despachada", "reprogramar", { solicitudOrigenId: ID }).ok).toBe(false);
  });
});
