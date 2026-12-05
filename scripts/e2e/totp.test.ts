import { describe, expect, it } from "vitest";
import {
  codificarBase32,
  decodificarBase32,
  generarCodigoTotp,
  segundosHastaProximoPaso,
} from "./totp";

// RFC 4648, sección 10: vectores de base32.
describe("base32 (RFC 4648)", () => {
  it.each([
    ["", ""],
    ["f", "MY"],
    ["fo", "MZXQ"],
    ["foo", "MZXW6"],
    ["foob", "MZXW6YQ"],
    ["fooba", "MZXW6YTB"],
    ["foobar", "MZXW6YTBOI"],
  ])("codifica %j como %j", (texto, esperado) => {
    expect(codificarBase32(Buffer.from(texto, "ascii"))).toBe(esperado);
  });

  it("decodifica sin distinguir mayúsculas, espacios ni relleno", () => {
    expect(decodificarBase32("mzxw6ytboi").toString("ascii")).toBe("foobar");
    expect(decodificarBase32("MZXW 6YTB OI==").toString("ascii")).toBe("foobar");
  });

  it("rechaza caracteres fuera del alfabeto", () => {
    expect(() => decodificarBase32("MZXW1")).toThrow();
  });
});

// RFC 6238, apéndice B (SHA-1). El secreto es la cadena ASCII "12345678901234567890".
const SECRETO_RFC = codificarBase32(Buffer.from("12345678901234567890", "ascii"));

describe("generarCodigoTotp (RFC 6238, apéndice B, SHA-1)", () => {
  it.each([
    [59, "94287082"],
    [1111111109, "07081804"],
    [1111111111, "14050471"],
    [1234567890, "89005924"],
    [2000000000, "69279037"],
    [20000000000, "65353130"],
  ])("con 8 dígitos reproduce el vector del instante %i s", (segundos, esperado) => {
    expect(generarCodigoTotp({ secreto: SECRETO_RFC, tiempoMs: segundos * 1000, digitos: 8 })).toBe(esperado);
  });

  it("por defecto genera 6 dígitos: los últimos 6 del vector de 8", () => {
    expect(generarCodigoTotp({ secreto: SECRETO_RFC, tiempoMs: 59_000 })).toBe("287082");
    expect(generarCodigoTotp({ secreto: SECRETO_RFC, tiempoMs: 1111111111_000 })).toBe("050471");
  });

  it("mantiene el mismo código durante todo el paso de 30 s y cambia en el siguiente", () => {
    const inicio = generarCodigoTotp({ secreto: SECRETO_RFC, tiempoMs: 60_000 });
    expect(generarCodigoTotp({ secreto: SECRETO_RFC, tiempoMs: 89_999 })).toBe(inicio);
    expect(generarCodigoTotp({ secreto: SECRETO_RFC, tiempoMs: 90_000 })).not.toBe(inicio);
  });
});

describe("segundosHastaProximoPaso", () => {
  it("devuelve 30 exactamente al inicio de un paso", () => {
    expect(segundosHastaProximoPaso(60_000)).toBe(30);
  });

  it("devuelve 1 cuando falta menos de un segundo para el cambio de paso", () => {
    expect(segundosHastaProximoPaso(89_000)).toBe(1);
    expect(segundosHastaProximoPaso(89_999)).toBe(1);
  });
});
