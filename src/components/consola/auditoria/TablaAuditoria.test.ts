import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { beforeAll, describe, expect, it } from "vitest";
import type { FilaAuditoria } from "@/lib/supabase/auditoria";
import TablaAuditoria from "./TablaAuditoria.astro";

// KIN-029: la tabla de auditoría presenta los recursos con nombre humano y nunca muestra
// identificadores crudos como texto principal; la región con scroll horizontal es enfocable.
const HEX = "a6c3a529721a7186075aa0c1669cb77e774b3bc0f3d4ab759c082348a614856a";
const UUID = "550e8400-e29b-41d4-a716-44665544000a";

const filas: readonly FilaAuditoria[] = [
  {
    id: 1,
    accion: "login",
    recurso: `cuenta:${HEX}`,
    resultado: "exito",
    ocurridoEn: "2026-01-01T12:00:00.000Z",
    actor: { nombreVisible: "Operadora demo" },
  },
  {
    id: 2,
    accion: "acceso_denegado",
    recurso: `/consola/cama/${UUID}`,
    resultado: "rechazo",
    ocurridoEn: "2026-01-01T11:59:00.000Z",
    actor: null,
  },
];

describe("tabla de auditoría (KIN-029)", () => {
  let container: AstroContainer;

  beforeAll(async () => {
    container = await AstroContainer.create();
  });

  it("presenta los recursos con nombre humano y no como texto visible", async () => {
    const html = await container.renderToString(TablaAuditoria, { props: { filas } });
    const visible = html.replaceAll(/<[^>]+>/g, " ");

    expect(html).toContain("Cuenta de usuario");
    expect(html).toContain("Cama");
    // El detalle técnico queda en el atributo title, nunca como texto principal.
    expect(html).toContain(`title="cuenta:${HEX}"`);
    expect(html).toContain(`title="/consola/cama/${UUID}"`);
    expect(visible).not.toContain(`cuenta:${HEX}`);
    expect(visible).not.toContain(`/consola/cama/${UUID}`);
  });

  it("hace cortables las celdas de recurso para no desbordar a 360 px", async () => {
    const html = await container.renderToString(TablaAuditoria, { props: { filas } });
    const celdas = html.match(/<td class="[^"]*break-all[^"]*"/g) ?? [];
    const moviles = html.match(/<dd class="[^"]*break-all[^"]*"/g) ?? [];

    expect(celdas.length).toBe(2);
    expect(moviles.length).toBe(2);
  });

  it.each([
    ["resultado", "finalizado", "Correcto"],
    ["resultado", "alerta", "Rechazado"],
    ["accion", "neutro", "Inicio de sesión"],
    ["accion", "neutro", "Acceso denegado"],
  ])("muestra la insignia de %s (%s) con el texto %s en ambas vistas", async (_columna, grupo, texto) => {
    const html = await container.renderToString(TablaAuditoria, { props: { filas } });
    const insignia = new RegExp(`<span[^>]*class="[^"]*insignia--${grupo}\\b[^"]*"[^>]*>\\s*${texto}\\s*</span>`, "g");
    expect(html.match(insignia)).toHaveLength(2);
  });

  it("marca ambas vistas con la fecha legible para máquinas y cifras tabulares", async () => {
    const html = await container.renderToString(TablaAuditoria, { props: { filas } });

    for (const fila of filas) {
      const fechas = html.match(/<time\b[^>]*>[^<]+<\/time>/g) ?? [];
      const coincidencias = fechas.filter((fecha) => fecha.includes(`datetime="${fila.ocurridoEn}"`));
      expect(coincidencias).toHaveLength(2);
      expect(coincidencias.every((fecha) => fecha.includes("tabular-nums"))).toBe(true);
    }
  });

  it("alinea a la derecha el encabezado y las celdas de la fecha en la tabla", async () => {
    const html = await container.renderToString(TablaAuditoria, { props: { filas } });

    expect(html).toMatch(/<th[^>]*class="[^"]*\btext-right\b[^"]*"[^>]*>Fecha<\/th>/);
    const celdas = html.match(/<td[^>]*class="[^"]*\btext-right\b[^"]*"[^>]*>\s*<time\b/g);
    expect(celdas).toHaveLength(filas.length);
  });

  it("pinta ok como finalizado y rechazado como alerta, igual que exito y rechazo", async () => {
    const variantes: FilaAuditoria[] = [
      { ...filas[0]!, id: 3, resultado: "ok" },
      { ...filas[1]!, id: 4, resultado: "rechazado" },
    ];
    const html = await container.renderToString(TablaAuditoria, { props: { filas: variantes } });

    // Cada fila se pinta dos veces: tabla de escritorio y tarjeta móvil.
    expect(html.match(/insignia--finalizado\b/g)).toHaveLength(2);
    expect(html.match(/insignia--alerta\b/g)).toHaveLength(2);
  });

  it("convierte la región con scroll horizontal en enfocable y con nombre accesible", async () => {
    const html = await container.renderToString(TablaAuditoria, { props: { filas } });
    const escritorio = html.match(/<div data-vista-adaptable="escritorio"([\s\S]*?)>/)?.[1] ?? "";

    expect(escritorio).toContain('role="region"');
    expect(escritorio).toContain('tabindex="0"');
    expect(escritorio).toContain('aria-label="Registros de auditoría de accesos"');
  });
});
