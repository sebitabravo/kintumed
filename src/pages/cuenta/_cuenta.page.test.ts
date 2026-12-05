import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { beforeAll, describe, expect, it } from "vitest";
import type { SesionUsuario } from "@/lib/auth";
import Cuenta from "./index.astro";

const sesion = {
  id: "00000000-0000-4000-8000-00000000000c",
  email: "jefatura.sintetica@kintumed.test",
  rol: "jefatura",
  user: { id: "00000000-0000-4000-8000-00000000000c", app_metadata: { role: "jefatura" } },
} as unknown as SesionUsuario;

describe("/cuenta", () => {
  let container: AstroContainer;

  beforeAll(async () => {
    container = await AstroContainer.create();
  });

  it("lleva al cambio de contraseña y a la verificación en dos pasos", async () => {
    const html = await container.renderToString(Cuenta, {
      request: new Request("http://localhost:4321/cuenta"),
      locals: { user: sesion } as unknown as App.Locals,
    });

    expect(html).toContain("Mi cuenta");
    expect(html).toContain('href="/cuenta/clave"');
    expect(html).toContain("Cambiar contraseña");
    expect(html).toContain('href="/cuenta/mfa"');
    expect(html).toContain("Verificación en dos pasos");
  });
});
