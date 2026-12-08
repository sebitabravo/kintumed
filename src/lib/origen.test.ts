import { describe, expect, it } from "vitest";
import { validarOrigenPeticion } from "./origen";

describe("validarOrigenPeticion", () => {
  it("accepts same-origin requests and rejects cross-origin or malformed origins", () => {
    const targetUrl = new URL("http://localhost:4321/api/auth/login");

    const sameOriginReq = new Request(targetUrl, {
      headers: { Origin: "http://localhost:4321" },
    });
    expect(validarOrigenPeticion(sameOriginReq, targetUrl)).toBe(true);

    const crossOriginReq = new Request(targetUrl, {
      headers: { Origin: "https://otro-dominio.com" },
    });
    expect(validarOrigenPeticion(crossOriginReq, targetUrl)).toBe(false);

    const crossSchemeReq = new Request(targetUrl, {
      headers: { Origin: "https://localhost:4321" },
    });
    expect(validarOrigenPeticion(crossSchemeReq, targetUrl)).toBe(false);

    const refererCrossSchemeReq = new Request(targetUrl, {
      headers: { Referer: "https://localhost:4321/login" },
    });
    expect(validarOrigenPeticion(refererCrossSchemeReq, targetUrl)).toBe(false);

    const malformedReq = new Request(targetUrl, {
      headers: { Origin: "not-a-valid-url" },
    });
    expect(validarOrigenPeticion(malformedReq, targetUrl)).toBe(false);
  });
});
