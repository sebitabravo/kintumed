import { afterEach, describe, expect, it, vi } from "vitest";
import {
  conContextoPeticion,
  formatearEventoJson,
  obtenerIdPeticionActual,
  registrarEvento,
  registrarPeticionHttp,
  sanitizarIdPeticionEntrante,
} from "./registro";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe("registro estructurado y correlación por petición", () => {
  it("acepta solo identificadores entrantes seguros y rechaza CRLF o cadenas arbitrarias", () => {
    expect(sanitizarIdPeticionEntrante("req-2026_abc.1")).toBe("req-2026_abc.1");
    expect(sanitizarIdPeticionEntrante("ab")).toBeNull();
    expect(sanitizarIdPeticionEntrante("bad\r\nid")).toBeNull();
    expect(sanitizarIdPeticionEntrante("x".repeat(65))).toBeNull();
    expect(sanitizarIdPeticionEntrante(null)).toBeNull();
  });

  it("propaga idPeticion a través de operaciones asíncronas y redacta claves sensibles", async () => {
    const fecha = new Date("2026-12-08T12:00:00.000Z");
    const linea = await conContextoPeticion(
      { idPeticion: "abc123def456", ruta: "/api/bandeja", metodo: "GET" },
      async () => {
        await Promise.resolve();
        expect(obtenerIdPeticionActual()).toBe("abc123def456");
        return formatearEventoJson(
          "warn",
          "prueba_seguridad",
          {
            duracionMs: 14.2,
            password: "no-debe-salir",
            accessToken: "jwt-secreto",
            email: "persona@example.invalid",
            anidado: { token: "secreto-anidado", detalle: "visible" },
            causa: new TypeError("detalle interno"),
          },
          fecha,
        );
      },
    );

    const parsed = JSON.parse(linea) as Record<string, unknown>;
    expect(parsed).toEqual({
      ts: "2026-12-08T12:00:00.000Z",
      nivel: "warn",
      evento: "prueba_seguridad",
      idPeticion: "abc123def456",
      metodo: "GET",
      ruta: "/api/bandeja",
      duracionMs: 14.2,
      password: "[REDACTADO]",
      accessToken: "[REDACTADO]",
      email: "[REDACTADO]",
      anidado: { token: "[REDACTADO]", detalle: "visible" },
      causa: "TypeError",
    });
  });

  it("emite telemetría http_request solo cuando LOG_HTTP=1", () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const error = vi.spyOn(console, "error").mockImplementation(() => {});

    registrarPeticionHttp({ estado: 200, duracionMs: 5.123, ruta: "/api/health", metodo: "GET" });
    expect(info).not.toHaveBeenCalled();

    vi.stubEnv("LOG_HTTP", "1");
    conContextoPeticion({ idPeticion: "req-1234", ruta: "/api/health", metodo: "GET" }, () => {
      registrarPeticionHttp({ estado: 200, duracionMs: 5.123, ruta: "/api/health", metodo: "GET" });
      registrarPeticionHttp({ estado: 429, duracionMs: 2.5, ruta: "/api/auth/login", metodo: "POST" });
      registrarPeticionHttp({ estado: 503, duracionMs: 1500, ruta: "/api/health", metodo: "GET" });
    });

    expect(info).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(error).toHaveBeenCalledTimes(1);
    expect(JSON.parse(String(info.mock.calls[0]?.[0]))).toMatchObject({
      nivel: "info",
      evento: "http_request",
      idPeticion: "req-1234",
      estado: 200,
      duracionMs: 5.12,
    });
  });

  it("enruta registrarEvento al canal de consola correspondiente", () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    registrarEvento("info", "a");
    registrarEvento("warn", "b");
    registrarEvento("error", "c");
    expect(info).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(err).toHaveBeenCalledTimes(1);
  });
});
