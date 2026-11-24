import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { beforeAll, expect, it, vi } from "vitest";
import EstadoPage from "./estado.astro";
import LoginPage from "./login.astro";

const { cargarEstado } = vi.hoisted(() => ({ cargarEstado: vi.fn() }));
vi.mock("./api/estado/_servidor", () => ({ cargarEstado }));

let container: AstroContainer;
const ahora = Date.parse("2026-10-31T12:00:00Z");

beforeAll(async () => {
  container = await AstroContainer.create();
});

it("muestra dos componentes, 30 días por fila, latencia, interrupción y última verificación", async () => {
  cargarEstado.mockResolvedValue({
    ahora, historialDisponible: true,
    muestras: [
      { componente: "base", ok: true, latenciaMs: 25, medidoEn: ahora },
      { componente: "auth", ok: false, latenciaMs: 83, medidoEn: ahora - 60_000 },
      { componente: "auth", ok: false, latenciaMs: 62, medidoEn: ahora },
    ],
  });
  const response = await container.renderToResponse(EstadoPage);
  const html = await response.text();
  expect(response.status).toBe(200);
  expect(response.headers.get("Cache-Control")).toBe("no-store");
  expect(html).toContain("Interrupción del servicio");
  expect(html).toContain("Base de datos");
  expect(html).toContain("Autenticación");
  expect(html).toContain("25 ms");
  expect(html).toContain("83 ms");
  expect(html.match(/data-dia-estado=/g)).toHaveLength(60);
  expect(html).toContain("31 oct 2026: 100 % de muestras exitosas (1 de 1). Operativo");
  expect(html).toContain("Sin mediciones");
  expect(html).toContain("En curso");
  expect(html).toContain("Última verificación");
  expect(html).toContain('datetime="2026-10-31T12:00:00.000Z"');
});

it("no declara que el servicio esté operativo si falta el historial", async () => {
  cargarEstado.mockResolvedValue({ ahora, historialDisponible: false, muestras: [] });
  const html = await container.renderToString(EstadoPage);
  expect(html).toContain("No se pudo consultar el historial");
  expect(html).toContain("Aún no hay una verificación disponible");
  expect(html).not.toContain("No se registraron interrupciones");
});

it("ofrece un enlace público al estado desde el inicio de sesión", async () => {
  const html = await container.renderToString(LoginPage, { request: new Request("http://localhost/login") });
  expect(html).toMatch(/<footer[^>]*>[\s\S]*?<a[^>]+href="\/estado"[^>]*>\s*Estado del servicio/);
});
