import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { aplicarMigraciones, assertSetupReady, pool } from "./_bootstrap";

// Cuentas de prueba explícitas: son recursos de bitácora, no credenciales.
const CUENTAS = [
  "cuenta:prueba-bloqueo-01",
  "cuenta:prueba-bloqueo-02",
  "cuenta:prueba-bloqueo-03",
  "cuenta:prueba-bloqueo-04",
  "cuenta:prueba-bloqueo-05",
];
const MAX_INTENTOS = 5;
const MINUTOS_BLOQUEO = 15;

// Tiempo inyectado: la prueba no lee el reloj real.
const INICIO = new Date("2026-01-01T12:00:00.000Z");
const enMinutos = (minutos: number): Date => new Date(INICIO.getTime() + minutos * 60_000);

let setupError: unknown;

async function reservar(recurso: string, ahora: Date): Promise<boolean> {
  const { rows } = await pool.query<{ permitido: boolean }>(
    "SELECT public.reservar_intento_login($1, $2, $3, $4) AS permitido",
    [recurso, ahora.toISOString(), MAX_INTENTOS, MINUTOS_BLOQUEO],
  );
  return rows[0]?.permitido === true;
}

async function reservarEnMinutos(recurso: string, minutos: number[]): Promise<boolean[]> {
  const resultados: boolean[] = [];
  for (const minuto of minutos) {
    resultados.push(await reservar(recurso, enMinutos(minuto)));
  }
  return resultados;
}

async function confirmarExito(recurso: string): Promise<void> {
  await pool.query("SELECT public.confirmar_intento_login($1, $2)", [recurso, true]);
}

beforeAll(async () => {
  try {
    await aplicarMigraciones();
    await pool.query("DELETE FROM public.bloqueo_login WHERE recurso = ANY($1::text[])", [CUENTAS]);
  } catch (error) {
    setupError = error;
  }
});

afterAll(async () => {
  await pool.query("DELETE FROM public.bloqueo_login WHERE recurso = ANY($1::text[])", [CUENTAS]);
});

describe("bloqueo de login en la base (CU-01, D-38)", () => {
  it("permite 5 intentos y bloquea el sexto", async () => {
    assertSetupReady(setupError);
    const resultados = await reservarEnMinutos(CUENTAS[0], [0, 1, 2, 3, 4, 5]);
    expect(resultados).toEqual([true, true, true, true, true, false]);
  });

  it("dura 15 minutos desde el quinto intento, no desde el primero", async () => {
    assertSetupReady(setupError);
    const cuenta = CUENTAS[1];
    expect(await reservarEnMinutos(cuenta, [0, 1, 2, 3, 4])).toEqual([true, true, true, true, true]);

    // El primer intento venció a los 15 min; con el bloqueo desde el quinto (min 4) sigue activo.
    expect(await reservar(cuenta, enMinutos(18))).toBe(false);
    expect(await reservar(cuenta, enMinutos(19))).toBe(true);
  });

  it("un éxito confirmado reinicia el contador", async () => {
    assertSetupReady(setupError);
    const cuenta = CUENTAS[2];
    expect(await reservarEnMinutos(cuenta, [0, 1, 2, 3])).toEqual([true, true, true, true]);
    await confirmarExito(cuenta);

    expect(await reservarEnMinutos(cuenta, [4, 5, 6, 7, 8])).toEqual([true, true, true, true, true]);
    expect(await reservar(cuenta, enMinutos(9))).toBe(false);
  });

  it("al vencer el bloqueo la cuenta empieza de cero", async () => {
    assertSetupReady(setupError);
    const cuenta = CUENTAS[3];
    expect(await reservarEnMinutos(cuenta, [0, 1, 2, 3, 4])).toEqual([true, true, true, true, true]);

    // Bloqueo vencido en el min 19: el contador vuelve a 0 y el quinto fallo nuevo bloquea hasta el min 38.
    expect(await reservarEnMinutos(cuenta, [19, 20, 21, 22, 23])).toEqual([true, true, true, true, true]);
    expect(await reservar(cuenta, enMinutos(24))).toBe(false);
  });

  it("doce intentos simultáneos permiten exactamente 5", async () => {
    assertSetupReady(setupError);
    const cuenta = CUENTAS[4];
    const resultados = await Promise.all(
      Array.from({ length: 12 }, () => reservar(cuenta, enMinutos(0))),
    );
    expect(resultados.filter(Boolean)).toHaveLength(MAX_INTENTOS);
  });

  it("bloqueo_login no es legible ni ejecutable desde authenticated", async () => {
    assertSetupReady(setupError);
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query("SET LOCAL ROLE authenticated");
      await client.query("SAVEPOINT test_table_permission");
      await expect(client.query("SELECT recurso FROM public.bloqueo_login")).rejects.toThrow(/permission denied/);
      await client.query("ROLLBACK TO SAVEPOINT test_table_permission");
      await client.query("SAVEPOINT test_function_permission");
      await expect(
        client.query("SELECT public.reservar_intento_login($1, $2, $3, $4)", [
          CUENTAS[0],
          INICIO.toISOString(),
          MAX_INTENTOS,
          MINUTOS_BLOQUEO,
        ]),
      ).rejects.toThrow(/permission denied/);
      await client.query("ROLLBACK TO SAVEPOINT test_function_permission");
    } finally {
      await client.query("ROLLBACK");
      client.release();
    }
  });
});
