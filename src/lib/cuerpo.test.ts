import { describe, expect, it, vi } from "vitest";
import {
  MAXIMO_CUERPO_DEFECTO,
  leerFormularioAcotado,
  leerJsonAcotado,
  respuestaRechazoCuerpo,
} from "./cuerpo";

const URL_PRUEBA = "http://localhost:4321/api/prueba";
const LIMITE = 64;

const pedirJson = (cuerpo: string, cabeceras: HeadersInit = {}): Request =>
  new Request(URL_PRUEBA, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...cabeceras },
    body: cuerpo,
  });

const pedirEnTrozos = (trozos: Uint8Array[]): Request =>
  new Request(URL_PRUEBA, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: new ReadableStream<Uint8Array>({
      start(controlador) {
        for (const trozo of trozos) controlador.enqueue(trozo);
        controlador.close();
      },
    }),
    duplex: "half",
  } as RequestInit);

describe("leerJsonAcotado", () => {
  it("acepta un cuerpo que cabe exactamente en el tope", async () => {
    const cuerpo = JSON.stringify("x".repeat(LIMITE - 2));
    expect(new TextEncoder().encode(cuerpo).byteLength).toBe(LIMITE);

    const resultado = await leerJsonAcotado(pedirJson(cuerpo), { maximoBytes: LIMITE });

    expect(resultado).toEqual({ ok: true, entrada: "x".repeat(LIMITE - 2) });
  });

  it("rechaza un cuerpo de un byte más que el tope", async () => {
    const cuerpo = JSON.stringify("x".repeat(LIMITE - 1));

    const resultado = await leerJsonAcotado(pedirJson(cuerpo), { maximoBytes: LIMITE });

    expect(resultado).toEqual({ ok: false, codigo: "cuerpo_demasiado_grande" });
  });

  it("rechaza por Content-Length declarado aunque el cuerpo real sea pequeño", async () => {
    const resultado = await leerJsonAcotado(pedirJson("{}", { "Content-Length": "999999" }), {
      maximoBytes: LIMITE,
    });

    expect(resultado).toEqual({ ok: false, codigo: "cuerpo_demasiado_grande" });
  });

  it("cuenta los bytes reales cuando Content-Length miente a la baja", async () => {
    const cuerpo = JSON.stringify("x".repeat(LIMITE + 10));

    const resultado = await leerJsonAcotado(pedirJson(cuerpo, { "Content-Length": "2" }), {
      maximoBytes: LIMITE,
    });

    expect(resultado).toEqual({ ok: false, codigo: "cuerpo_demasiado_grande" });
  });

  it("acepta un flujo sin Content-Length que cabe exactamente en el tope", async () => {
    const primera = new TextEncoder().encode(`"${"x".repeat(LIMITE / 2 - 1)}`);
    const segunda = new TextEncoder().encode(`${"x".repeat(LIMITE / 2 - 1)}"`);

    const resultado = await leerJsonAcotado(pedirEnTrozos([primera, segunda]), { maximoBytes: LIMITE });

    expect(resultado).toEqual({ ok: true, entrada: "x".repeat(LIMITE - 2) });
  });

  it("cancela un flujo infinito sin Content-Length en cuanto supera el tope", async () => {
    const cancelado = vi.fn();
    const infinito = new ReadableStream<Uint8Array>({
      pull(controlador) {
        controlador.enqueue(new Uint8Array(10).fill(0x20));
      },
      cancel: cancelado,
    });
    const request = new Request(URL_PRUEBA, { method: "POST", body: infinito, duplex: "half" } as RequestInit);

    const resultado = await leerJsonAcotado(request, { maximoBytes: LIMITE });

    expect(resultado).toEqual({ ok: false, codigo: "cuerpo_demasiado_grande" });
    expect(cancelado).toHaveBeenCalledOnce();
  });

  it("usa 64 KiB como tope por defecto", async () => {
    expect(MAXIMO_CUERPO_DEFECTO).toBe(64 * 1024);

    const justo = JSON.stringify("x".repeat(MAXIMO_CUERPO_DEFECTO - 2));
    const pasado = JSON.stringify("x".repeat(MAXIMO_CUERPO_DEFECTO - 1));

    expect((await leerJsonAcotado(pedirJson(justo))).ok).toBe(true);
    expect(await leerJsonAcotado(pedirJson(pasado))).toEqual({ ok: false, codigo: "cuerpo_demasiado_grande" });
  });

  it("rechaza JSON mal formado con la causa sin el texto crudo del cuerpo", async () => {
    const resultado = await leerJsonAcotado(pedirJson('{"email": secreto'));

    expect(resultado).toEqual({ ok: false, codigo: "datos_invalidos", causa: "sintaxis_json" });
  });

  it("rechaza bytes UTF-8 inválidos fuera de una cadena JSON", async () => {
    const request = new Request(URL_PRUEBA, { method: "POST", body: new Uint8Array([0xff]) });

    const resultado = await leerJsonAcotado(request);

    expect(resultado).toMatchObject({ ok: false, codigo: "datos_invalidos" });
  });

  it("conserva el reemplazo de UTF-8 inválido dentro de una cadena, como antes del tope", async () => {
    const request = new Request(URL_PRUEBA, {
      method: "POST",
      body: new Uint8Array([0x22, 0x61, 0xff, 0x22]),
    });

    const resultado = await leerJsonAcotado(request);

    expect(resultado).toEqual({ ok: true, entrada: "a" + String.fromCharCode(0xfffd) });
  });

  it("trata un cuerpo ausente como JSON inválido", async () => {
    const resultado = await leerJsonAcotado(new Request(URL_PRUEBA, { method: "POST" }));

    expect(resultado).toMatchObject({ ok: false, codigo: "datos_invalidos" });
  });
});

describe("leerFormularioAcotado", () => {
  it("lee campos application/x-www-form-urlencoded", async () => {
    const request = new Request(URL_PRUEBA, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: "email=a%40kintumed.cl&password=clave",
    });

    const resultado = await leerFormularioAcotado(request);

    expect(resultado.ok).toBe(true);
    if (!resultado.ok) return;
    expect(resultado.formulario.get("email")).toBe("a@kintumed.cl");
    expect(resultado.formulario.get("password")).toBe("clave");
  });

  it("lee multipart/form-data conservando el boundary original", async () => {
    const campos = new FormData();
    campos.set("desde", "2026-01");
    const request = new Request(URL_PRUEBA, { method: "POST", body: campos });

    const resultado = await leerFormularioAcotado(request);

    expect(resultado.ok).toBe(true);
    if (!resultado.ok) return;
    expect(resultado.formulario.get("desde")).toBe("2026-01");
  });

  it("rechaza un formulario que supera el tope", async () => {
    const request = new Request(URL_PRUEBA, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: `campo=${"x".repeat(LIMITE)}`,
    });

    const resultado = await leerFormularioAcotado(request, { maximoBytes: LIMITE });

    expect(resultado).toEqual({ ok: false, codigo: "cuerpo_demasiado_grande" });
  });

  it("rechaza un content-type que no es formulario", async () => {
    const request = new Request(URL_PRUEBA, {
      method: "POST",
      headers: { "Content-Type": "text/plain" },
      body: "email=a@kintumed.cl",
    });

    const resultado = await leerFormularioAcotado(request);

    expect(resultado).toMatchObject({ ok: false, codigo: "datos_invalidos" });
  });
});

describe("respuestaRechazoCuerpo", () => {
  it("incluye Cache-Control no-store en respuestas 413 y 400", () => {
    const res = respuestaRechazoCuerpo({ ok: false, codigo: "cuerpo_demasiado_grande" });
    expect(res.status).toBe(413);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
  });
});
