---
name: playwright-kintumed
description: Úsala al escribir o revisar pruebas E2E, de accesibilidad con axe o de modo sin conexión con Playwright en kintumed (tests/e2e/, playwright.config.ts, job e2e de CI). Incluye helpers de sesión, control de axe y criterios del Informe 2.
metadata:
  author: kintumed
  version: "1.0.0"
  source: "origin/develop: tests/e2e/, playwright.config.ts, .github/workflows/ci.yml; Informe 2 Tablas 32 y 33; issues KIN-022, KIN-023 y KIN-032; D-41 y D-64."
---

# Playwright en kintumed

**Estado en origin/develop (2026-10-24):** Playwright 1.64.1 y un solo proyecto `chromium` (Desktop Chrome). Specs en `tests/e2e/`: `acceso-admin`, `admin-kin028`, `animacion-svg`, `axe-control`, `bandeja`, `gestion-cama` y `zoom`, más los helpers `_sesion.ts` y `_accesibilidad.ts`. En la copia local faltan `_accesibilidad.ts`, `animacion-svg.spec.ts`, `bandeja.spec.ts` y `zoom.spec.ts` hasta hacer pull. Lee `playwright.config.ts` y los helpers antes de escribir una prueba.

## Configuración
- El servidor de prueba es `scripts/e2e/servidor-dev.mjs`, en el puerto 4331, con `reuseExistingServer: false`. No reutilices el 4321 de `pnpm dev`: no es esta app.
- Las credenciales salen de `supabase status -o json` y se inyectan al proceso en memoria. Nada se escribe en disco ni en la salida.
- `workers: 1`, `fullyParallel: false`, `retries: 0`. Las pruebas escriben en la base local: no subas el paralelismo sin revisar los datos compartidos.
- Las capturas van fuera del repo (`tmpdir()`, como en `bandeja.spec.ts`).

## Helpers existentes
- `asegurarUsuarioSintetico(db, { correo, rol, nombre, cargo })` (`_sesion.ts`): crea la cuenta por la API admin y fija el rol en `usuario`. El trigger `usuario_sincronizar_rol_jwt` lo copia a `app_metadata`.
- `iniciarSesion(page, correo, clave)`: usa `#email`, `#password` y `getByTestId("login-submit-button")`. No uses selectores de clase para el login.
- `expectSinViolacionesAxe(page)` (`_accesibilidad.ts`): termina las animaciones, espera a que `[data-entrar]` quede visible, corre axe con `wcag2a`, `wcag2aa`, `wcag21aa` y `wcag22aa`, y exige cero violaciones.
- `SUPABASE_SERVICE_ROLE_KEY` solo en código de prueba que corre en Node. Nunca en una página ni en una isla servida al navegador.

## Accesibilidad (KIN-032, D-64)
- Antes de confiar en un verde de axe, `axe-control.spec.ts` debe fallar ante una violación conocida (`image-alt`). Si el control falla, las pruebas de accesibilidad no son confiables.
- Criterio del Informe 2 (Tabla 32): 0 violaciones críticas WCAG 2.2 AA. `expectSinViolacionesAxe` exige cero violaciones de cualquier impacto, más estricto que la tabla. No lo relajes a solo críticas sin decisión. KIN-032 pide además contraste ≥ 4,5:1, foco visible, teclado y objetivos ≥ 44 px.
- Hay tres anchos distintos en el repo y en los documentos. Hasta que el dueño decida:
  - `zoom.spec.ts` usa 640 CSS px con texto al 200 %;
  - KIN-032 pide 360 px sin scroll horizontal;
  - DESIGN.md y WCAG 1.4.10 usan 320 px.
  No cambies el ancho de una prueba existente sin decisión.

## Datos de prueba
- Solo datos sintéticos: códigos `PAC-0001`, sin RUT ni nombres reales (AGENTS.md).
- Aísla cada prueba con una marca propia y una fecha futura, como en `bandeja.spec.ts`.
- Determinismo (AGENTS.md): no uses `Math.random()` ni dependas del reloj real. Hoy `bandeja.spec.ts` usa `randomInt` para códigos y `_sesion.ts` usa `randomUUID` para correos y claves. Son identificadores únicos, no resultados esperados. Si el dueño acepta esa excepción, documéntala en la prueba.

## Modo sin conexión (KIN-023)
- Corta la red con `context.setOffline(true)` y vuelve con `setOffline(false)`.
- Criterio KPI-S4: 100 % sincronizado, 0 duplicados, ≤ 60 s tras reconectar (Informe 2 Tabla 32; CP-08 en la Tabla 33).
- Sin la cola y el endpoint, estas pruebas no tienen sentido: ver `pwa-offline-sync`.

## Roles y emulación móvil (KIN-022)
- KIN-022: una prueba por rol para cada vista permitida y cada vista negada (HU-06).
- Emulación móvil: `playwright.config.ts` solo tiene Desktop Chrome. Para KIN-022 agrega un proyecto propio con `devices` (por ejemplo, Pixel 5). No mezcles `setViewportSize` con el proyecto de escritorio.

## CI
- Job `e2e` (`.github/workflows/ci.yml`): `pnpm db:start`, luego `pnpm db:migrate` (Drizzle) y `supabase migration up`, después `pnpm db:seed`, `playwright install --with-deps chromium` y la suite. Mantén ese orden (D-41).
- El Informe 2 (Tabla 32) pide E2E en Preview por pull request; hoy el CI usa el stack local. Decisión pendiente del dueño.
- Lighthouse CI y ZAP están en el informe, pero no en el CI. No agregues suites para ellos sin issue.

## Antes de dar algo por verificado
- Corre la prueba y lee la salida, incluido el control de axe. Un verde sin control no prueba nada.
- Reporta los fallos con su salida. No relajes asserts ni subas timeouts para pasar (AGENTS.md).

Las referencias «Informe 2» apuntan al documento del proyecto, que vive fuera del repo.
