import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { describe, expect, it } from "vitest";
import RecuperarClavePage from "./recuperar-clave.astro";

describe("/recuperar-clave", () => {
  it("ofrece un formulario accesible y presenta una respuesta neutral", async () => {
    const container = await AstroContainer.create();
    const html = await container.renderToString(RecuperarClavePage, {
      request: new Request("http://localhost:4321/recuperar-clave?aviso=solicitud_enviada"),
    });

    expect(html).toContain('action="/api/auth/recuperar-clave"');
    expect(html).toContain('name="email"');
    expect(html).toContain('type="email"');
    expect(html).toContain("Si el correo corresponde a una cuenta, recibirá un enlace.");
  });

  it("muestra una confirmación manual sin verificar el token durante el GET", async () => {
    const container = await AstroContainer.create();
    const respuesta = await container.renderToResponse(RecuperarClavePage, {
      request: new Request(
        "http://localhost:4321/recuperar-clave?token_hash=token-opaco&type=recovery",
      ),
    });
    const html = await respuesta.text();

    expect(respuesta.headers.get("Cache-Control")).toBe("no-store");
    expect(respuesta.headers.get("Referrer-Policy")).toBe("no-referrer");
    expect(html).toContain('action="/api/auth/recuperar-clave"');
    expect(html).toContain('method="post"');
    expect(html).toContain('name="accion"');
    expect(html).toContain('value="confirmar"');
    expect(html).toContain('name="token_hash"');
    expect(html).toContain('value="token-opaco"');
    expect(html).not.toContain('name="email"');
    expect(html).toContain("Verificar enlace");
  });
});
