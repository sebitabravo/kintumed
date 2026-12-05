import { describe, expect, it } from "vitest";
import { adjuntarIdPeticion, generarIdPeticion } from "./peticion";

const ID = "0123456789ab";
const fuenteFija = (bytes: Uint8Array<ArrayBuffer>) => bytes.fill(0xab);

describe("generarIdPeticion", () => {
  it("produce doce caracteres hexadecimales en minúscula", () => {
    expect(generarIdPeticion()).toMatch(/^[0-9a-f]{12}$/);
  });

  it("usa la fuente de bytes inyectada, así que los tests son reproducibles", () => {
    expect(generarIdPeticion(fuenteFija)).toBe("abababababab");
  });
});

describe("adjuntarIdPeticion", () => {
  it("añade X-Request-Id sin tocar una respuesta correcta", async () => {
    const original = Response.json({ ok: true }, { status: 200 });
    const respuesta = await adjuntarIdPeticion(original, ID);
    expect(respuesta.status).toBe(200);
    expect(respuesta.headers.get("X-Request-Id")).toBe(ID);
    expect(await respuesta.json()).toEqual({ ok: true });
  });

  it("incluye el identificador en un 5xx JSON y conserva sus cabeceras", async () => {
    const original = Response.json({ error: "error_interno" }, {
      status: 500,
      headers: { "Cache-Control": "no-store" },
    });
    const respuesta = await adjuntarIdPeticion(original, ID);
    expect(respuesta.status).toBe(500);
    expect(respuesta.headers.get("Cache-Control")).toBe("no-store");
    expect(respuesta.headers.get("X-Request-Id")).toBe(ID);
    expect(await respuesta.json()).toEqual({ error: "error_interno", idPeticion: ID });
  });

  it("quita content-length de un 5xx reescrito, porque el largo original ya no vale", async () => {
    const original = new Response(JSON.stringify({ error: "error_interno" }), {
      status: 500,
      headers: { "Content-Type": "application/json", "Content-Length": "999" },
    });
    const respuesta = await adjuntarIdPeticion(original, ID);
    expect(respuesta.headers.get("Content-Length")).toBeNull();
  });

  it("no añade el identificador a un 4xx: el contrato de error del cliente no cambia", async () => {
    const original = Response.json({ error: "datos_invalidos" }, { status: 400 });
    const respuesta = await adjuntarIdPeticion(original, ID);
    expect(respuesta.headers.get("X-Request-Id")).toBe(ID);
    expect(await respuesta.json()).toEqual({ error: "datos_invalidos" });
  });

  it("deja intacto el cuerpo de un 5xx que no es JSON", async () => {
    const original = new Response("<h1>Error</h1>", { status: 500, headers: { "Content-Type": "text/html" } });
    const respuesta = await adjuntarIdPeticion(original, ID);
    expect(respuesta.headers.get("X-Request-Id")).toBe(ID);
    expect(await respuesta.text()).toBe("<h1>Error</h1>");
  });

  it("no falla con un 5xx JSON malformado y devuelve el cuerpo original", async () => {
    const original = new Response("{no es json", {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
    const respuesta = await adjuntarIdPeticion(original, ID);
    expect(respuesta.status).toBe(500);
    expect(await respuesta.text()).toBe("{no es json");
  });
});
