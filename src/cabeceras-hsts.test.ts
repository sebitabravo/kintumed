import { describe, expect, it } from "vitest";
import { createSecurityHeaders } from "../astro.config.mjs";

const URL_SUPABASE = "https://proyecto.example.test";

describe("Strict-Transport-Security", () => {
  it("no se envía sin la opción hsts, así que desarrollo y HTTP no la reciben", () => {
    expect(createSecurityHeaders(URL_SUPABASE)).not.toHaveProperty("Strict-Transport-Security");
  });

  it("con hsts fija un año e incluye subdominios", () => {
    const cabeceras = createSecurityHeaders(URL_SUPABASE, { hsts: true });
    expect(cabeceras["Strict-Transport-Security"]).toBe("max-age=31536000; includeSubDomains");
  });

  it("no pide preload: la inclusión en listas de navegadores tarda meses en revertirse", () => {
    const cabeceras = createSecurityHeaders(undefined, { hsts: true });
    expect(cabeceras["Strict-Transport-Security"]).not.toContain("preload");
  });
});
