import { experimental_AstroContainer as AstroContainer } from "astro/container";
import preactRenderer from "@astrojs/preact/server.js";
import { beforeAll, describe, expect, it, vi } from "vitest";
import LogoutPage from "./logout.astro";
import { AVISO_CIERRE_SESION } from "@/lib/auth";

const auditoria = vi.hoisted(() => ({
  registrarAcceso: vi.fn(),
}));

vi.mock("@/lib/supabase/admin", () => ({ crearClienteAdmin: vi.fn(() => ({})) }));
vi.mock("@/lib/supabase/auditoria", () => auditoria);

describe("logout.astro (confirmación de cierre de sesión)", () => {
  let container: AstroContainer;

  beforeAll(async () => {
    container = await AstroContainer.create();
    container.addServerRenderer({ renderer: preactRenderer });
    container.addClientRenderer({ name: "@astrojs/preact", entrypoint: "@astrojs/preact/client.js" });
  });

  it("muestra el aviso de registros sin sincronizar", async () => {
    const html = await container.renderToString(LogoutPage);

    expect(html).not.toContain("Prototipo académico");
    expect(html).toContain(AVISO_CIERRE_SESION);
  });

  it("exige una acción explícita: formulario POST con confirmar=si y opción de volver", async () => {
    const html = await container.renderToString(LogoutPage);

    expect(html).toMatch(/<form[^>]*action="\/api\/auth\/logout"[^>]*method="POST"/);
    expect(html).toMatch(/<input[^>]*type="hidden"[^>]*name="confirmar"[^>]*value="si"/);
    expect(html).toContain("Cerrar sesión");
    expect(html).toContain('action="/"');
    expect(html).toContain("Cancelar");
    expect(html.indexOf('data-testid="logout-confirmar"')).toBeLessThan(html.indexOf("Cancelar"));
  });

  it("aplica tokens de diseño, foco visible y objetivos táctiles", async () => {
    const html = await container.renderToString(LogoutPage);

    expect(html).toContain("min-h-screen");
    expect(html).toContain("text-base");
    expect(html).toContain("min-h-11");
    expect(html).toContain("border-input-border");
    expect(html).toContain("focus-visible:ring-2");
    expect(html).toContain("focus-visible:ring-focus");
  });

  it("permite que la tarjeta se reduzca al ancho disponible", async () => {
    const html = await container.renderToString(LogoutPage);

    expect(html).toMatch(/<div[^>]*class="(?=[^"]*max-w-md)(?=[^"]*min-w-0)[^"]*"/);
  });

  it("porta la tarjeta Hanami con título revelado y sin asanoha (T2/S2, D-112)", async () => {
    const html = await container.renderToString(LogoutPage);

    // Entrada escalonada y sombra de tarjeta del sistema Hanami; el asanoha decorativo es solo del login.
    expect(html).toContain("bloque bloque-1");
    expect(html).toContain("sombra-suave");
    expect(html).toContain("titulo-revela");
    expect(html).toContain("data-revelar");
    expect(html).not.toContain("data-asanoha");
  });
});
