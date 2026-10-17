import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { beforeAll, describe, expect, it, vi } from "vitest";
import LogoutPage from "./logout.astro";
import { AVISO_CIERRE_SESION } from "@/lib/auth";

const auditoria = vi.hoisted(() => ({
  registrarAcceso: vi.fn(),
  resultadosRecientesLogin: vi.fn(),
}));

vi.mock("@/lib/supabase/admin", () => ({ crearClienteAdmin: vi.fn(() => ({})) }));
vi.mock("@/lib/supabase/auditoria", () => auditoria);

describe("logout.astro (confirmación de cierre de sesión)", () => {
  let container: AstroContainer;

  beforeAll(async () => {
    container = await AstroContainer.create();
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
    expect(html).toContain('href="/"');
  });
});
