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
  it("cierra el registro público por correo y global", () => {
    expect(valor(seccion("auth"), "enable_signup")).toBe("false");
    expect(valor(seccion("auth.email"), "enable_signup")).toBe("false");
  });

  it("exige contraseñas de al menos 12 caracteres", () => {
    expect(Number(valor(seccion("auth"), "minimum_password_length"))).toBeGreaterThanOrEqual(12);
  });

  it("apunta site_url y las redirecciones al puerto de Astro (4321)", () => {
    expect(valor(seccion("auth"), "site_url")).toBe('"http://127.0.0.1:4321"');
    expect(valor(seccion("auth"), "additional_redirect_urls")).toBe('["http://127.0.0.1:4321"]');
  });
});
