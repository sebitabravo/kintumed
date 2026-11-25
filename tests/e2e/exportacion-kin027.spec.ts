import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import pg from "pg";
import { expect, test } from "@playwright/test";
import { extraerTextoXlsx, leerEncabezadosDesdeXlsx } from "@/lib/exportacion/xlsx";
import {
  COLUMNAS_EXCLUIDAS_DIGITACION,
  ENCABEZADOS_HOJA_EXPORTACION,
} from "@/lib/exportacion/especificacion";
import { asegurarUsuarioSintetico, iniciarSesion } from "./_sesion";

let db: pg.Client;
let correoJefatura = "";
let claveJefatura = "";
let correoOperadora = "";
let claveOperadora = "";

test.beforeAll(async () => {
  const dbUrl = process.env.DATABASE_URL;
  if (!dbUrl) throw new Error("Falta DATABASE_URL para E2E KIN-027.");
  db = new pg.Client({ connectionString: dbUrl });
  await db.connect();

  const j = await asegurarUsuarioSintetico(db, {
    correo: "jefatura.export.e2e@kintumed.local",
    rol: "jefatura",
    nombre: "Jefatura Export E2E",
    cargo: "Jefatura",
  });
  correoJefatura = j.correo;
  claveJefatura = j.clave;

  const op = await asegurarUsuarioSintetico(db, {
    correo: "operadora.export.e2e@kintumed.local",
    rol: "operadora",
    nombre: "Operadora Export E2E",
    cargo: "Operadora",
  });
  correoOperadora = op.correo;
  claveOperadora = op.clave;
});

test.afterAll(async () => {
  await db.end();
});

test("CP-13: exportar noviembre XLSX sin columnas identificables y con hash en < 30 s", async ({ page }) => {
  await iniciarSesion(page, correoJefatura, claveJefatura);
  await page.goto("/consola/exportacion");
  await expect(page.getByRole("heading", { name: /Exportación estadística/i })).toBeVisible();

  await page.locator('input[name="desde"]').fill("2026-11-01");
  await page.locator('input[name="hasta"]').fill("2026-11-30");
  // El port Hanami (T10/S2, D-112) reemplazó el <select name="formato"> por tarjetas de opción con el
  // mismo valor; se marca la tarjeta y se verifica que la opción quedó seleccionada.
  await page.getByText("XLSX agregado").click();
  await expect(page.locator('input[name="formato"][value="xlsx"]')).toBeChecked();

  const inicio = Date.now();
  const descargaPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Descargar exportación" }).click();
  const descarga = await descargaPromise;
  expect(Date.now() - inicio).toBeLessThan(30_000);

  const ruta = await descarga.path();
  expect(ruta).toBeTruthy();
  const bytes = new Uint8Array(readFileSync(ruta!));
  const encabezados = leerEncabezadosDesdeXlsx(bytes)[0] ?? [];
  expect(encabezados).toEqual([...ENCABEZADOS_HOJA_EXPORTACION]);
  const texto = extraerTextoXlsx(bytes);
  for (const prohibida of COLUMNAS_EXCLUIDAS_DIGITACION) {
    expect(texto).not.toContain(prohibida);
  }
  expect(texto).not.toMatch(/\bPAC-[0-9]+\b/i);

  const hashEsperado = createHash("sha256").update(bytes).digest("hex");
  await page.goto("/consola/exportacion");
  await expect(page.getByText(hashEsperado, { exact: false }).first()).toBeVisible({ timeout: 15_000 });
});

test("operadora no descarga desde la API de exportación", async ({ page, request }) => {
  await iniciarSesion(page, correoOperadora, claveOperadora);
  const cookies = await page.context().cookies();
  const cookieHeader = cookies.map((c) => `${c.name}=${c.value}`).join("; ");
  const respuesta = await request.post(
    "/api/exportacion",
    { headers: { Cookie: cookieHeader }, form: { desde: "2026-11-01", hasta: "2026-11-30", formato: "csv" } },
  );
  expect(respuesta.status()).toBe(403);
});
