import { describe, expect, it } from "vitest";
import { generarClaveTemporal, LARGO_CLAVE_TEMPORAL } from "./temporal";

// Entropía determinista (mulberry32): la prueba no depende de la fuente criptográfica real.
function entropiaFija(semilla: number): (maximo: number) => number {
  let estado = semilla >>> 0;
  return (maximo) => {
    estado = (estado + 0x6d2b79f5) >>> 0;
    let t = estado;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return Math.floor((((t ^ (t >>> 14)) >>> 0) / 4294967296) * maximo);
  };
}

const ALFABETO = /^[ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!#%&*+?@]+$/;

describe("generarClaveTemporal", () => {
  it("genera una clave del largo fijo LARGO_CLAVE_TEMPORAL", () => {
    expect(generarClaveTemporal(entropiaFija(1))).toHaveLength(LARGO_CLAVE_TEMPORAL);
  });

  it("incluye mayúscula, minúscula, dígito y símbolo en cada muestra", () => {
    for (let semilla = 1; semilla <= 50; semilla += 1) {
      const clave = generarClaveTemporal(entropiaFija(semilla));
      expect(clave).toMatch(/[A-Z]/);
      expect(clave).toMatch(/[a-z]/);
      expect(clave).toMatch(/[2-9]/);
      expect(clave).toMatch(/[!#%&*+?@]/);
    }
  });

  it("usa solo caracteres sin ambigüedad visual ni caracteres que compliquen copiarla", () => {
    for (let semilla = 1; semilla <= 50; semilla += 1) {
      expect(generarClaveTemporal(entropiaFija(semilla))).toMatch(ALFABETO);
    }
  });

  it("conserva las cuatro clases aunque la entropía sea degenerada", () => {
    const clave = generarClaveTemporal(() => 0);
    expect(clave).toMatch(/[A-Z]/);
    expect(clave).toMatch(/[a-z]/);
    expect(clave).toMatch(/[2-9]/);
    expect(clave).toMatch(/[!#%&*+?@]/);
  });

  it("produce claves distintas para entropías distintas", () => {
    expect(generarClaveTemporal(entropiaFija(1))).not.toBe(generarClaveTemporal(entropiaFija(2)));
  });

  it("cumple el largo mínimo de supabase/config.toml (minimum_password_length = 12)", () => {
    expect(LARGO_CLAVE_TEMPORAL).toBeGreaterThanOrEqual(12);
  });
});
