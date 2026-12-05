import { experimental_AstroContainer as AstroContainer } from "astro/container";
import preactRenderer from "@astrojs/preact/server.js";
import { beforeAll, describe, expect, it, vi } from "vitest";
import CuentaMfaPage from "./cuenta/mfa.astro";

const ADMIN = "11111111-1111-4111-8111-111111111111";
const FACTOR = "22222222-2222-4222-8222-222222222222";

const sesion = (rol: string) => ({ id: ADMIN, email: "usuario@kintumed.local", rol, user: {} });

const supabaseCon = (verificados: string[]) => ({
  auth: {
    mfa: {
      listFactors: vi.fn().mockResolvedValue({
        data: {
          totp: verificados.map((id) => ({ id, status: "verified", friendly_name: "Kintumed" })),
          phone: [],
          all: [],
        },
        error: null,
      }),
    },
  },
});

describe("cuenta/mfa.astro (verificación en dos pasos de la cuenta)", () => {
  let container: AstroContainer;

  beforeAll(async () => {
    container = await AstroContainer.create();
    container.addServerRenderer({ renderer: preactRenderer });
  });

  const renderizar = (opciones: { rol?: string; factores?: string[]; query?: string }) =>
    container.renderToString(CuentaMfaPage, {
      request: new Request(`http://localhost:4321/cuenta/mfa${opciones.query ?? ""}`),
      locals: {
        user: sesion(opciones.rol ?? "operadora"),
        supabase: supabaseCon(opciones.factores ?? []),
        mfa: { aal: "aal2", factorVerificado: (opciones.factores ?? []).length > 0 },
      },
    } as never);

  it("explica al administrador por qué debe activar la verificación cuando llega con motivo", async () => {
    const html = await renderizar({ rol: "admin", query: "?motivo=mfa_requerido" });

    expect(html).toContain("Para administrar Kintumed debe activar la verificación en dos pasos");
  });

  it("no muestra el aviso de administración a otros roles aunque traigan el motivo", async () => {
    const html = await renderizar({ rol: "operadora", query: "?motivo=mfa_requerido" });

    expect(html).not.toContain("Para administrar Kintumed");
  });

  it("ofrece quitar cada factor verificado con su identificador", async () => {
    const html = await renderizar({ factores: [FACTOR] });

    expect(html).toContain('action="/api/auth/mfa/baja"');
    expect(html).toContain(`value="${FACTOR}"`);
  });

  it("no ofrece quitar la única verificación de un administrador", async () => {
    const html = await renderizar({ rol: "admin", factores: [FACTOR] });

    expect(html).not.toContain('action="/api/auth/mfa/baja"');
    expect(html).toContain("única verificación");
  });

  it("indica que la cuenta no tiene verificación activa cuando no hay factores", async () => {
    const html = await renderizar({ factores: [] });

    expect(html).toContain("no tiene una verificación en dos pasos activa");
  });

  it("ofrece generar el QR y confirmar el alta con un código de seis dígitos", async () => {
    const html = await renderizar({});

    expect(html).toContain('data-testid="mfa-generar"');
    expect(html).toContain('action="/api/auth/mfa/confirmar-alta"');
    expect(html).toMatch(/<input[^>]*name="codigo"/);
    expect(html).toMatch(/<input[^>]*inputmode="numeric"/);
    expect(html).toMatch(/<input[^>]*autocomplete="one-time-code"/);
  });

  it("reserva un lugar para el secreto de ingreso manual", async () => {
    const html = await renderizar({});

    expect(html).toContain('data-testid="mfa-secreto"');
  });

  it("no inserta el QR como HTML: solo lo asigna como imagen", async () => {
    const html = await renderizar({});

    expect(html).not.toContain("innerHTML");
  });

  it("confirma el resultado de un alta o una baja anterior", async () => {
    const html = await renderizar({ query: "?estado=activada" });

    expect(html).toContain("Verificación en dos pasos activada");
  });

  it("muestra el código incorrecto en una alerta accesible", async () => {
    const html = await renderizar({ query: "?error=codigo_invalido" });

    expect(html).toContain('role="alert"');
    expect(html).toContain("no es válido");
  });
});
