import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { aplicarMigraciones, assertSetupReady, pool } from "./_bootstrap";

// Los validadores SQL del sync devuelven false ante datos mal tipados; nunca lanzan 22P02 (que la API traduciría a 500).
let setupError: unknown;

beforeAll(async () => {
  try {
    await aplicarMigraciones();
  } catch (error) {
    setupError = error;
  }
});

afterAll(async () => {
  await pool.end();
});

const evaluar = async (funcion: string, datos: unknown): Promise<boolean> => {
  assertSetupReady(setupError);
  const { rows } = await pool.query<{ valido: boolean }>(`SELECT public.${funcion}($1::jsonb) AS valido`, [
    JSON.stringify(datos),
  ]);
  return rows[0]!.valido;
};

const ENTREGA = { recintoId: 3, receptorNombre: "Ana Sintética", receptorCargo: "Enfermera sintética", conforme: true };

describe("entrega_datos_validos (CU-20)", () => {
  it("acepta la entrega conforme y la no conforme con observación", async () => {
    expect(await evaluar("entrega_datos_validos", ENTREGA)).toBe(true);
    expect(
      await evaluar("entrega_datos_validos", { ...ENTREGA, conforme: false, observacion: "Receptor no firma" }),
    ).toBe(true);
  });

  it.each([
    ["recintoId texto", { ...ENTREGA, recintoId: "3" }],
    ["recintoId decimal", { ...ENTREGA, recintoId: 3.5 }],
    ["conforme texto", { ...ENTREGA, conforme: "si" }],
    ["no conforme sin observación", { ...ENTREGA, conforme: false }],
    ["observación vacía", { ...ENTREGA, conforme: false, observacion: "  " }],
    ["observación con RUN", { ...ENTREGA, conforme: false, observacion: "Habló con 12.345.678-5" }],
    ["observación de más de 200", { ...ENTREGA, conforme: true, observacion: "a".repeat(201) }],
    ["clave desconocida", { ...ENTREGA, notas: "x" }],
  ])("devuelve false, sin lanzar, con %s", async (_caso, datos) => {
    expect(await evaluar("entrega_datos_validos", datos)).toBe(false);
  });
});

describe("incidente_datos_validos (RF-37)", () => {
  const INCIDENTE = { tipoIncidenteId: 3, impideContinuar: false, descripcion: "Vía cortada sintética" };

  it("acepta un incidente con descripción sintética", async () => {
    expect(await evaluar("incidente_datos_validos", INCIDENTE)).toBe(true);
  });

  it.each([
    ["sin descripción", { tipoIncidenteId: 3, impideContinuar: false }],
    ["descripción vacía", { ...INCIDENTE, descripcion: " " }],
    ["descripción numérica", { ...INCIDENTE, descripcion: 5 }],
    ["descripción con RUN", { ...INCIDENTE, descripcion: "Paciente 12.345.678-5" }],
    ["descripción con nombre", { ...INCIDENTE, descripcion: "Avisó Juan Perez" }],
    ["tipo texto", { ...INCIDENTE, tipoIncidenteId: "3" }],
    ["impideContinuar texto", { ...INCIDENTE, impideContinuar: "si" }],
  ])("devuelve false con %s", async (_caso, datos) => {
    expect(await evaluar("incidente_datos_validos", datos)).toBe(false);
  });
});

describe("control_signos_datos_validos (Informe 2, rangos de plausibilidad)", () => {
  it.each([
    [{ paSistolica: 120, paDiastolica: 80 }, true],
    [{ paSistolica: 120, paDiastolica: 120 }, true],
    [{ paSistolica: 80, paDiastolica: 120 }, false],
    [{ paSistolica: 29 }, false],
    [{ paSistolica: 271 }, false],
    [{ paDiastolica: 9 }, false],
    [{ fr: 151 }, false],
    [{ hgt: 19 }, false],
    [{ hgt: 601 }, false],
    [{ temperatura: 24.9 }, false],
    [{ temperatura: 45.1 }, false],
    [{ temperatura: 36.6, hgt: 110, fr: 16 }, true],
  ])("%j es válido: %s", async (datos, valido) => {
    expect(await evaluar("control_signos_datos_validos", datos)).toBe(valido);
  });
});
