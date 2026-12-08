import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createSecurityHeaders } from "../astro.config.mjs";

const URL_SUPABASE = "https://proyecto.example.test";

describe("Cabeceras de seguridad y políticas HTTP", () => {
  it("no envía HSTS ni upgrade-insecure-requests sin la opción hsts", () => {
    const cabeceras = createSecurityHeaders(URL_SUPABASE);
    expect(cabeceras).not.toHaveProperty("Strict-Transport-Security");
    expect(cabeceras["Content-Security-Policy"]).not.toContain("upgrade-insecure-requests");
  });

  it("con hsts fija un año, incluye subdominios y agrega upgrade-insecure-requests sin preload", () => {
    const cabeceras = createSecurityHeaders(URL_SUPABASE, { hsts: true });
    expect(cabeceras["Strict-Transport-Security"]).toBe("max-age=31536000; includeSubDomains");
    expect(cabeceras["Strict-Transport-Security"]).not.toContain("preload");
    expect(cabeceras["Content-Security-Policy"]).toContain("upgrade-insecure-requests");
  });

  it("define directivas CSP sin duplicados, incluyendo worker-src y manifest-src", () => {
    const cabeceras = createSecurityHeaders(URL_SUPABASE, { hsts: true });
    const csp = cabeceras["Content-Security-Policy"];
    const nombres = csp.split("; ").map((parte) => parte.split(" ")[0]);
    expect(new Set(nombres).size).toBe(nombres.length);
    expect(csp).toContain("worker-src 'self'");
    expect(csp).toContain("manifest-src 'self'");
    expect(cabeceras["X-Robots-Tag"]).toBe("noindex, nofollow, noarchive");
    expect(cabeceras["Permissions-Policy"]).toContain("usb=()");
    expect(cabeceras["Permissions-Policy"]).toContain("browsing-topics=()");
  });

  it("publica robots.txt de piloto privado y security.txt (RFC 9116) con fecha vigente", () => {
    const robotsPath = new URL("../public/robots.txt", import.meta.url);
    const securityPath = new URL("../public/.well-known/security.txt", import.meta.url);
    expect(existsSync(robotsPath)).toBe(true);
    expect(existsSync(securityPath)).toBe(true);

    const robots = readFileSync(robotsPath, "utf8");
    expect(robots).toContain("User-agent: *");
    expect(robots).toContain("Disallow: /");

    const security = readFileSync(securityPath, "utf8");
    expect(security).toContain("Contact:");
    expect(security).toContain("Preferred-Languages: es");
    const expiresMatch = security.match(/^Expires:\s*(.+)$/m);
    expect(expiresMatch?.[1]).toBeTruthy();
    const expiresMs = Date.parse(expiresMatch![1]!.trim());
    expect(Number.isFinite(expiresMs)).toBe(true);
    expect(expiresMs).toBeGreaterThan(Date.now());
  });
});
