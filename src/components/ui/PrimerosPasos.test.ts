import { readFileSync } from "node:fs";
import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { beforeAll, describe, expect, it } from "vitest";
import type { UserRole } from "@/db/enums";
import PrimerosPasos from "./PrimerosPasos.astro";

const leerFuente = (ruta: string) => readFileSync(new URL(ruta, import.meta.url), "utf8");

describe("PrimerosPasos", () => {
  let container: AstroContainer;

  beforeAll(async () => {
    container = await AstroContainer.create();
  });

  const render = (props: { rol: UserRole; usuarioId?: string }, ruta: string) =>
    container.renderToString(PrimerosPasos, { props, request: new Request(`http://localhost:4321${ruta}`) });

  it("se muestra en la vista inicial de su rol con sus pasos y enlaces a cada sección del manual", async () => {
    const html = await render({ rol: "operadora", usuarioId: "usuario-a" }, "/consola/solicitudes");

    expect(html).toContain("Primeros pasos");
    expect(html).toContain('href="/manual#bandeja-solicitudes"');
    expect(html).toContain('href="/manual#historial-solicitud"');
    expect((html.match(/<li[\s>]/g) ?? []).length).toBe(4);
  });

  it("aparece en la vista de inicio del auditor, que es la consola", async () => {
    const html = await render({ rol: "auditor", usuarioId: "usuario-a" }, "/consola");

    expect(html).toContain("data-primeros-pasos");
  });

  it("acepta una ruta con barra final, como la que genera Astro en las carpetas", async () => {
    const html = await render({ rol: "gestor_cama", usuarioId: "usuario-a" }, "/consola/cama/");

    expect(html).toContain("data-primeros-pasos");
  });

  it("no aparece a un rol que llega a la misma pantalla por la navegación", async () => {
    const html = await render({ rol: "admin", usuarioId: "usuario-a" }, "/consola/solicitudes");

    expect(html).not.toContain("data-primeros-pasos");
    expect(html).not.toContain("Primeros pasos");
  });

  it("no aparece sin identificador de usuario, para no escribir una clave compartida", async () => {
    const html = await render({ rol: "operadora", usuarioId: "" }, "/consola/solicitudes");

    expect(html).not.toContain("data-primeros-pasos");
    expect(html).not.toContain("Primeros pasos");
  });

  it("nace visible con el botón de reabrir oculto, sin depender de JavaScript para mostrar el contenido", async () => {
    const html = await render({ rol: "gestor_cama", usuarioId: "usuario-a" }, "/consola/cama");

    expect(html).not.toMatch(/<section[^>]*\shidden[\s>]/);
    expect(html).toMatch(/<button[^>]*data-primeros-pasos-reabrir[^>]*\shidden[\s>]/);
  });

  it("no incluye formularios, envíos ni contenido con entrada animada", async () => {
    const html = await render({ rol: "tripulacion", usuarioId: "usuario-a" }, "/pwa/atenciones");

    expect(html).not.toMatch(/<form|\bmethod=|\baction=/);
    expect(html).not.toContain("data-entrar");
  });

  it("el script previo al primer paint lee la clave del DOM y no lleva el id del usuario", async () => {
    const html = await render({ rol: "operadora", usuarioId: "usuario-a" }, "/consola/solicitudes");
    const scripts = [...html.matchAll(/<script(?![^>]*src=)[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1] ?? "");
    const preparint = scripts.find((contenido) => contenido.includes("localStorage"));

    expect(preparint, "script pre-paint presente").toBeDefined();
    expect(preparint).toContain("dataset.clave");
    expect(preparint).toContain('"oculto"');
    expect(preparint).not.toContain("usuario-a");
  });

  it("no hace llamadas de red ni toca datos del servidor en su marcado ni en su lógica", () => {
    const fuentes = [
      leerFuente("./PrimerosPasos.astro"),
      leerFuente("../../lib/vistas/primeros-pasos-estado.ts"),
      leerFuente("../../lib/vistas/primeros-pasos.ts"),
    ];

    for (const fuente of fuentes) {
      expect(fuente).not.toMatch(/fetch\(|XMLHttpRequest|sendBeacon|@supabase|\/api\//);
    }
  });
});
