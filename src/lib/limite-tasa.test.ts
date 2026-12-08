import { describe, expect, it } from "vitest";
import { claveIpHmac, esIpBucle, LimiteTasaMemoria } from "./limite-tasa";

describe("LimiteTasaMemoria", () => {
  it("permite hasta maxIntentos dentro de la ventana y luego bloquea con reintentarEnSegundos", () => {
    const limite = new LimiteTasaMemoria({ maxIntentos: 3, ventanaMs: 60_000 });
    expect(limite.consumir("ip:a", 1_000)).toEqual({ permitido: true });
    expect(limite.consumir("ip:a", 2_000)).toEqual({ permitido: true });
    expect(limite.consumir("ip:a", 3_000)).toEqual({ permitido: true });

    const bloqueado = limite.consumir("ip:a", 11_000);
    expect(bloqueado).toEqual({ permitido: false, reintentarEnSegundos: 50 });
  });

  it("reinicia el contador una vez transcurrida la ventana", () => {
    const limite = new LimiteTasaMemoria({ maxIntentos: 1, ventanaMs: 10_000 });
    expect(limite.consumir("ip:a", 1_000)).toEqual({ permitido: true });
    expect(limite.consumir("ip:a", 5_000).permitido).toBe(false);
    expect(limite.consumir("ip:a", 11_000)).toEqual({ permitido: true });
  });

  it("evicciona entradas expiradas y acota la memoria al llegar a maxClaves", () => {
    const limite = new LimiteTasaMemoria({ maxIntentos: 2, ventanaMs: 10_000, maxClaves: 2 });
    limite.consumir("ip:1", 1_000);
    limite.consumir("ip:2", 2_000);
    limite.consumir("ip:3", 3_000);
    expect(limite.tamano).toBe(2);
  });

  it("identifica IPs de bucle local y genera claves HMAC deterministas sin exponer la IP", () => {
    expect(esIpBucle("127.0.0.1")).toBe(true);
    expect(esIpBucle("::1")).toBe(true);
    expect(esIpBucle("::ffff:127.0.0.1")).toBe(true);
    expect(esIpBucle("203.0.113.10")).toBe(false);
    expect(esIpBucle(null)).toBe(false);

    const clave = claveIpHmac("203.0.113.10", "secreto-prueba");
    expect(clave).toMatch(/^ip:[0-9a-f]{32}$/);
    expect(clave).not.toContain("203.0.113.10");
    expect(claveIpHmac(" 203.0.113.10 ", "secreto-prueba")).toBe(clave);
  });
});
