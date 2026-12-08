import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { SesionUsuario } from "@/lib/auth";
import { COOKIE_RECUPERACION, crearSelloRecuperacion } from "@/lib/supabase/sello-recuperacion";
import CambiarClave from "./clave.astro";

const USUARIO_ID = "00000000-0000-4000-8000-00000000000b";
const CLAVE_SERVICIO = "clave-de-prueba-suficientemente-larga";
const sesion = (marca?: boolean) => ({
  id: USUARIO_ID,
  email: "operadora.sintetica@kintumed.test",
  rol: "operadora",
  user: { id: USUARIO_ID, app_metadata: marca === undefined ? { role: "operadora" } : { role: "operadora", debe_cambiar_clave: marca } },
}) as unknown as SesionUsuario;

const render = async (container: AstroContainer, ruta: string, usuario: SesionUsuario, sello?: string) =>
  container.renderToString(CambiarClave, {
    request: new Request(`http://localhost:4321${ruta}`, {
      headers: sello ? { Cookie: `${COOKIE_RECUPERACION}=${sello}` } : undefined,
    }),
    locals: { user: usuario } as unknown as App.Locals,
  });

describe("/cuenta/clave", () => {
  let container: AstroContainer;

  afterEach(() => vi.unstubAllEnvs());

  beforeAll(async () => {
    container = await AstroContainer.create();
  });

  it("envía el formulario al endpoint de cambio con tres campos de contraseña", async () => {
    const html = await render(container, "/cuenta/clave", sesion());

    expect(html).toContain('action="/api/cuenta/clave"');
    expect(html).toContain('name="claveActual"');
    expect(html).toContain('name="claveNueva"');
    expect(html).toContain('name="confirmacion"');
    expect(html).toContain('autocomplete="current-password"');
    expect(html).toContain('autocomplete="new-password"');
  });

  it("fija el mínimo de 12 caracteres en la contraseña nueva", async () => {
    const html = await render(container, "/cuenta/clave", sesion());

    expect(html).toMatch(/name="claveNueva"[^>]*minlength="12"/);
  });

  it("explica que la clave es temporal cuando la marca está activa", async () => {
    const html = await render(container, "/cuenta/clave", sesion(true));

    expect(html).toContain("Su contraseña es temporal");
  });

  it("no muestra la advertencia a una cuenta sin marca", async () => {
    const html = await render(container, "/cuenta/clave", sesion(false));

    expect(html).not.toContain("Su contraseña es temporal");
  });

  it("muestra el aviso de un código conocido de ?aviso=", async () => {
    const html = await render(container, "/cuenta/clave?aviso=clave_corta", sesion());

    expect(html).toContain("al menos 12 caracteres");
  });

  it("ignora un código desconocido en ?aviso= y no lo refleja en la página", async () => {
    const html = await render(container, "/cuenta/clave?aviso=zzz-codigo-inventado", sesion());

    expect(html).not.toContain("zzz-codigo-inventado");
    expect(html).not.toContain("No se pudo cambiar la contraseña");
  });

  it("ofrece cerrar sesión mientras la clave está vencida", async () => {
    const html = await render(container, "/cuenta/clave", sesion(true));

    expect(html).toContain('href="/logout"');
  });

  it("muestra un formulario dedicado al usar un sello firmado de recuperación", async () => {
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", CLAVE_SERVICIO);
    const sello = crearSelloRecuperacion(USUARIO_ID, Date.now() + 15 * 60_000, CLAVE_SERVICIO);

    const html = await render(container, "/cuenta/clave?recuperacion=1", sesion(), sello);

    expect(html).toContain("Restablecer contraseña");
    expect(html).toContain('action="/api/cuenta/recuperacion"');
    expect(html).not.toContain('name="claveActual"');
    expect(html).toContain('name="claveNueva"');
  });
});
