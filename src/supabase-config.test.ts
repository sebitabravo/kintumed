import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const config = readFileSync(new URL("../supabase/config.toml", import.meta.url), "utf8");

function seccion(nombre: string): string {
  const cabecera = `[${nombre}]\n`;
  const inicio = config.indexOf(cabecera);
  if (inicio === -1) throw new Error(`Falta la sección [${nombre}] en supabase/config.toml`);
  const cuerpo = config.slice(inicio + cabecera.length);
  const siguiente = cuerpo.search(/^\[/m);
  return siguiente === -1 ? cuerpo : cuerpo.slice(0, siguiente);
}

function valor(bloque: string, clave: string): string | undefined {
  return new RegExp(`^${clave} = (.+)$`, "m").exec(bloque)?.[1]?.trim();
}

describe("supabase/config.toml (Auth del stack local)", () => {
  it("cierra el registro público global y deja activo el proveedor de correo para el login", () => {
    // `[auth] enable_signup` es el registro público (D-34). `[auth.email] enable_signup` activa el proveedor de
    // correo: sin él, `signInWithPassword` responde email_provider_disabled y el login por contraseña no funciona.
    expect(valor(seccion("auth"), "enable_signup")).toBe("false");
    expect(valor(seccion("auth.email"), "enable_signup")).toBe("true");
  });

  it("exige contraseñas de al menos 12 caracteres", () => {
    expect(Number(valor(seccion("auth"), "minimum_password_length"))).toBeGreaterThanOrEqual(12);
  });

  it("activa el factor TOTP (enroll y verify) para el segundo factor de Auth", () => {
    // Supabase lo incluye en todos los planes (docs de Auth MFA). Sin estas dos banderas el alta y la verificación fallan.
    expect(valor(seccion("auth.mfa.totp"), "enroll_enabled")).toBe("true");
    expect(valor(seccion("auth.mfa.totp"), "verify_enabled")).toBe("true");
  });

  it("apunta site_url y las redirecciones al puerto de Astro (4321)", () => {
    expect(valor(seccion("auth"), "site_url")).toBe('"http://127.0.0.1:4321"');
    expect(valor(seccion("auth"), "additional_redirect_urls")).toBe('["http://127.0.0.1:4321"]');
  });

  it("activa avisos de cambio de contraseña y de alta o baja de MFA con plantillas del repositorio", () => {
    for (const tipo of ["password_changed", "mfa_factor_enrolled", "mfa_factor_unenrolled"]) {
      const bloque = seccion(`auth.email.notification.${tipo}`);
      expect(valor(bloque, "enabled")).toBe("true");
      const ruta = valor(bloque, "content_path")?.replaceAll('"', "");
      expect(ruta).toMatch(/^\.\/supabase\/templates\/[a-z0-9_]+\.html$/u);
      expect(readFileSync(new URL(`../${ruta}`, import.meta.url), "utf8")).toContain("contacte al administrador");
    }
  });

  it("usa el token hash de recuperación y no incluye claves en la notificación", () => {
    const recuperacion = seccion("auth.email.template.recovery");
    const template = readFileSync(new URL("../supabase/templates/recovery.html", import.meta.url), "utf8");
    const notificacion = readFileSync(
      new URL("../supabase/templates/password_changed_notification.html", import.meta.url),
      "utf8",
    );

    expect(valor(recuperacion, "content_path")).toBe('"./supabase/templates/recovery.html"');
    expect(template).toContain("{{ .TokenHash }}");
    expect(template).toContain("type=recovery");
    expect(notificacion).not.toContain("{{ .Password }}");
    expect(notificacion).toContain("se cambió");
  });

  it("limita la frecuencia de reenvío de correos de Auth a al menos 60 segundos", () => {
    const frecuencia = valor(seccion("auth.email"), "max_frequency")?.replaceAll('"', "");
    expect(frecuencia).toMatch(/^(\d+)s$/u);
    const segundos = Number(frecuencia?.slice(0, -1));
    expect(segundos).toBeGreaterThanOrEqual(60);
  });
});
