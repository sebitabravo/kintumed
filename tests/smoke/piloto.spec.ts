import { expect, test } from "@playwright/test";

test("salud, inicio de sesión y bandeja del piloto", async ({ page, baseURL }) => {
  const { SMOKE_CORREO: email, SMOKE_CLAVE: password } = process.env;
  if (!baseURL || !email || !password) {
    throw new Error("Configure SMOKE_CORREO y SMOKE_CLAVE para la operadora sintética del entorno.");
  }

  await test.step("Salud de la base y Auth", async () => {
    const salud = await page.request.get("/api/health", { maxRedirects: 0 });
    expect(salud.status()).toBe(200);
    expect(await salud.json()).toMatchObject({ estado: "ok", componentes: { base: "ok", auth: "ok" } });
  });

  await test.step("Inicio de sesión de la operadora", async () => {
    const acceso = await page.request.post("/api/auth/login", {
      headers: { Origin: baseURL },
      data: { email, password },
      maxRedirects: 0,
    });
    expect(acceso.status()).toBe(200);
    const resultado = await acceso.json();
    expect(resultado.ok).toBe(true);
  });

  await test.step("Bandeja con sesión y lectura de solicitudes", async () => {
    const documento = await page.goto("/consola/solicitudes");
    expect(documento?.status()).toBe(200);
    await expect(page).toHaveURL(new URL("/consola/solicitudes", baseURL).href);
    await expect(page.getByRole("heading", { name: "Bandeja de solicitudes" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Solicitudes", exact: true })).toBeVisible();

    const bandeja = await page.request.get("/api/bandeja", { headers: { Origin: baseURL }, maxRedirects: 0 });
    expect(bandeja.status()).toBe(200);
    const datos = await bandeja.json();
    expect(Array.isArray(datos.filas)).toBe(true);
    expect(Number.isInteger(datos.total) && datos.total >= 0).toBe(true);
  });
});
