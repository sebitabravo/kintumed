// Impresión del historial y de la FAT. El papel conserva el encabezado de impresión; la navegación, los controles
// y los estados de red no se imprimen. Datos sintéticos (PAC-900033).
import pg from "pg";
import { expect, test, type Page } from "@playwright/test";
import { asegurarUsuarioSintetico, iniciarSesion, type UsuarioSintetico } from "./_sesion";

const PACIENTE_CODIGO = "PAC-900033";
const FECHA_RECIBIDA = "2026-11-20T12:00:00.000Z";
// Con 1280 px la barra lateral se ve en pantalla; con 800 px se ve la cabecera móvil. Ambas deben desaparecer.
const ANCHOS_PANTALLA = [1280, 800] as const;
const FORMATO_FECHA_IMPRESION = /^\d{2}-\d{2}-\d{4}, \d{2}:\d{2}$/;
const BOTON_IMPRIMIR = "Imprimir registro";

let db: pg.Client;
let operadora: UsuarioSintetico;
let solicitudId = "";
let tripulacion: UsuarioSintetico;
let atencion: { id: string; numero_fat: number };

const abrirEnImpresion = async (page: Page, ancho: number): Promise<void> => {
  await page.setViewportSize({ width: ancho, height: 900 });
};

test.beforeAll(async () => {
  db = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();

  operadora = await asegurarUsuarioSintetico(db, {
    correo: "operadora.impresion.e2e@kintumed.local",
    rol: "operadora",
    nombre: "Operadora sintética impresión",
    cargo: "Prueba sintética impresión",
  });

  const paciente = await db.query<{ id: string }>(
    `INSERT INTO public.paciente (codigo_sintetico, es_sintetico, prevision, edad)
     VALUES ($1, TRUE, 'sintética', 42)
     ON CONFLICT (codigo_sintetico) DO UPDATE SET es_sintetico = TRUE
     RETURNING id`,
    [PACIENTE_CODIGO],
  );
  const solicitud = await db.query<{ id: string }>(
    `INSERT INTO public.solicitud_traslado
       (recibida_en, via_ingreso_id, operadora_id, clave_id, servicio_origen_id, paciente_id,
        destino_solicitado_id, tipo_movil_req_id, estado, programada_para, observaciones, creada_en)
     VALUES ($1,
             (SELECT id FROM public.via_ingreso ORDER BY id LIMIT 1),
             $2,
             (SELECT id FROM public.clave_traslado WHERE vigente AND requiere_cama ORDER BY id LIMIT 1),
             (SELECT id FROM public.servicio ORDER BY id LIMIT 1),
             $3,
             (SELECT id FROM public.recinto WHERE vigente ORDER BY id LIMIT 1),
             (SELECT id FROM public.tipo_movil
               WHERE dotacion_minima::integer <= 2 AND public.nivel_tipo_movil(codigo) IS NOT NULL
               ORDER BY public.nivel_tipo_movil(codigo), id LIMIT 1),
             'registrada',
             NULL,
             'Solicitud sintética impresión',
             $1)
     RETURNING id`,
    [FECHA_RECIBIDA, operadora.id, paciente.rows[0]?.id ?? ""],
  );
  solicitudId = solicitud.rows[0]?.id ?? "";

  // Cuenta de tripulación propia del spec: no depende de la cuenta Auth de la semilla (E2E_TRIPULACION_CLAVE).
  tripulacion = await asegurarUsuarioSintetico(db, {
    correo: "tripulacion.impresion.e2e@kintumed.local",
    rol: "tripulacion",
    nombre: "Tripulación sintética impresión",
    cargo: "Prueba sintética impresión",
  });
  const enRuta = await db.query<{ id: string; numero_fat: number }>(
    `SELECT id, numero_fat FROM public.atencion_traslado
     WHERE estado IN ('despachada', 'en_curso') ORDER BY numero_fat, id LIMIT 1`,
  );
  const primera = enRuta.rows[0];
  if (!primera) throw new Error("Falta una atención en ruta sintética; ejecute pnpm db:seed.");
  await db.query(
    `INSERT INTO public.tripulante_atencion (atencion_id, usuario_id, funcion)
     VALUES ($1, $2, 'tango') ON CONFLICT (atencion_id, usuario_id) DO NOTHING`,
    [primera.id, tripulacion.id],
  );
  atencion = primera;
});

test.afterAll(async () => {
  if (atencion && tripulacion) {
    await db.query("DELETE FROM public.tripulante_atencion WHERE atencion_id = $1 AND usuario_id = $2", [
      atencion.id,
      tripulacion.id,
    ]);
  }
  await db.end();
});

test.describe("impresión del historial de la solicitud", () => {
  for (const ancho of ANCHOS_PANTALLA) {
    test(`imprime sin navegación y conserva el encabezado a ${ancho} px`, async ({ page }) => {
      await abrirEnImpresion(page, ancho);
      await iniciarSesion(page, operadora.correo, operadora.clave);
      await page.goto(`/consola/historial/${solicitudId}`);
      await expect(page.getByRole("heading", { name: "Historial de la solicitud" })).toBeVisible();

      await expect(page.getByRole("button", { name: BOTON_IMPRIMIR })).toBeVisible();
      await expect(page.locator(".solo-imprimir").first()).toBeHidden();

      await page.emulateMedia({ media: "print" });

      await expect(page.locator("[data-barra-lateral]")).toBeHidden();
      await expect(page.locator(".consola-shell > div > header")).toBeHidden();
      await expect(page.getByRole("button", { name: BOTON_IMPRIMIR })).toBeHidden();
      await expect(page.getByRole("link", { name: "Saltar al contenido" })).toBeHidden();
      await expect(page.locator(".solo-imprimir").first()).toBeVisible();
      await expect(page.locator(".solo-imprimir").getByText("Kintumed", { exact: true })).toBeVisible();
      await expect(page.locator("[data-fecha-impresion]")).toHaveText(FORMATO_FECHA_IMPRESION);
      await expect(page.getByText("Piloto académico")).toHaveCount(0);
      await expect(page.getByRole("heading", { name: "Historial de la solicitud" })).toBeVisible();
    });
  }

  test("el botón Imprimir registro llama a la impresión del navegador", async ({ page }) => {
    await iniciarSesion(page, operadora.correo, operadora.clave);
    await page.goto(`/consola/historial/${solicitudId}`);
    await page.evaluate(() => {
      const contador = window as unknown as { impresiones: number };
      contador.impresiones = 0;
      window.print = () => {
        contador.impresiones += 1;
      };
    });

    await page.getByRole("button", { name: BOTON_IMPRIMIR }).click();

    const impresiones = await page.evaluate(() => (window as unknown as { impresiones: number }).impresiones);
    expect(impresiones).toBe(1);
  });
});

test.describe("impresión de la ficha de atención", () => {
  test("la FAT impresa conserva encabezado e hitos y oculta formularios y navegación", async ({ page }) => {
    await iniciarSesion(page, tripulacion.correo, tripulacion.clave);
    await page.goto(`/pwa/atenciones/${atencion.id}`);
    await expect(page.getByRole("heading", { name: `FAT N.º ${atencion.numero_fat}` })).toBeVisible();

    await page.emulateMedia({ media: "print" });

    await expect(page.getByRole("link", { name: "Volver a las atenciones" })).toBeHidden();
    await expect(page.getByRole("button", { name: BOTON_IMPRIMIR })).toBeHidden();
    const formularios = page.locator(".bloque-5.no-imprimir");
    await expect(formularios).toHaveCount(3);
    for (const formulario of await formularios.all()) {
      await expect(formulario).toBeHidden();
    }
    await expect(page.locator(".solo-imprimir").getByText(`FAT N.º ${atencion.numero_fat}`)).toBeVisible();
    await expect(page.locator("[data-fecha-impresion]")).toHaveText(FORMATO_FECHA_IMPRESION);
    await expect(page.getByText("Piloto académico")).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "Hitos" })).toBeVisible();

    for (const lista of ["Documentos de salida", "Aseo y seguridad"]) {
      // En papel las casillas están ocultas: getByRole las excluye salvo con includeHidden.
      const casillas = page.getByRole("list", { name: lista }).getByRole("checkbox", { includeHidden: true });
      await expect(casillas.first()).toBeAttached();
      const total = await casillas.count();
      expect(total).toBeGreaterThan(0);
      for (let indice = 0; indice < total; indice += 1) {
        const casilla = casillas.nth(indice);
        const nombre = ((await casilla.locator("span").first().textContent()) ?? "").trim();
        const estado = (await casilla.getAttribute("aria-checked")) === "true" ? "Marcado" : "Sin marcar";
        await expect(page.getByText(`${nombre}: ${estado}`, { exact: true })).toBeVisible();
        await expect(casilla).toBeHidden();
      }
    }
  });
});

test.describe("informes en papel", () => {
  let jefatura: UsuarioSintetico;

  test.beforeAll(async () => {
    jefatura = await asegurarUsuarioSintetico(db, {
      correo: "jefatura.impresion.e2e@kintumed.local",
      rol: "jefatura",
      nombre: "Jefatura sintética impresión",
      cargo: "Prueba sintética impresión",
    });
  });

  for (const ruta of ["/consola/indicadores?desde=2026-01-31&hasta=2026-03-02", "/admin/auditoria"]) {
    test(`${ruta.split("?")[0]} imprime tablas completas, sin controles ni hojas vacías`, async ({ page }) => {
      await iniciarSesion(page, jefatura.correo, jefatura.clave);
      await page.goto(ruta);
      await expect(page.locator("main table").first()).toBeVisible();
      // Ancho útil de una carta horizontal: 279 mm menos los márgenes de 14 mm.
      await page.setViewportSize({ width: 950, height: 700 });
      await page.emulateMedia({ media: "print" });

      const medidas = await page.evaluate(() => {
        const visible = (elemento: Element) => elemento.checkVisibility();
        const tablas = Array.from(document.querySelectorAll("main table")).filter(visible);
        const celdas = tablas.flatMap((tabla) => Array.from(tabla.querySelectorAll("th, td")));
        const fondo = Math.max(...Array.from(document.querySelectorAll("main :is(p, tr, svg, li)"))
          .filter(visible).map((elemento) => elemento.getBoundingClientRect().bottom + scrollY));
        return {
          tablas: tablas.length,
          fueraDeHoja: celdas.filter((celda) => celda.getBoundingClientRect().right > innerWidth + 1).length,
          cortadas: celdas.filter((celda) => celda.scrollWidth > celda.clientWidth + 1).length,
          sobrante: Math.round(document.querySelector("main")!.getBoundingClientRect().bottom + scrollY - fondo),
        };
      });
      expect(medidas.tablas).toBeGreaterThan(0);
      expect(medidas).toMatchObject({ fueraDeHoja: 0, cortadas: 0 });
      expect(medidas.sobrante).toBeLessThan(40);
      await expect(page.getByRole("navigation", { name: "Paginación" })).toHaveCount(0);
    });
  }
});
