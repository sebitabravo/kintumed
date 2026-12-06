# Buenas prácticas: referencias, estado en Kintumed y hoja de ruta

Revisión del 6-dic-2026, rama local `feat/defense-candidate`. Documento de trabajo para la defensa. No es una
certificación ni una auditoría.
Cada estado cita evidencia del repositorio. Lo que no se pudo verificar se marca como **No verificado**.

**Estados** (los mismos de `docs/asvs-l1.md`): **Cumple**, **Integrado, verificación pendiente**, **Parcial**,
**No cumple** y **No aplica**. El estado integrado indica que el código llegó a `develop` en el PR #184, pero falta
verificar el flujo completo o producción. Cada brecha lleva una decisión: *antes de la defensa*, *post-defensa*
(con su motivo) o *fuera de alcance*.

**Motivos de post-defensa.**
- **Cuenta externa:** requiere un servicio fuera del repositorio (SMTP propio, Redis o Upstash, Turnstile). AGENTS.md prohíbe crear servicios externos sin aprobación.
- **Plan Pro:** requiere cambiar el plan de Supabase o de Vercel (costo, Informe 2, tabla 6).
- **Fuera de alcance:** el piloto usa datos sintéticos, o depende de la conexión con el hospital (gate G0 pendiente).

## 1. Versiones de referencia

- **OWASP ASVS.** La lista de verificación usa **4.0.3 nivel 1** (`docs/asvs-l1.md`). El Informe 2 cita **5.0**.
  ASVS 5.0.0 se publicó el 30 de mayo de 2025. Tiene 345 requisitos y 70 de nivel 1; OWASP publica mapeos
  bidireccionales con 4.0.3, aún no aplicados en esta revisión. La guía oficial cita 128 requisitos L1 para 4.0.3,
  mientras el CSV etiquetado `v4.0.3` contiene 127 IDs L1; `docs/asvs-l1.md` deja constancia de la diferencia.
  No se afirma cumplimiento de ASVS 5.0.0. Fuentes: <https://asvs.owasp.org/> y
  <https://github.com/OWASP/ASVS/blob/master/5.0/mappings/README.md>.
  Capítulos: [V6 Authentication](https://github.com/OWASP/ASVS/blob/v5.0.0/5.0/en/0x15-V6-Authentication.md) y
  [V7 Session Management](https://github.com/OWASP/ASVS/blob/v5.0.0/5.0/en/0x16-V7-Session-Management.md).
- **OWASP Top 10:2025.** Fuente: <https://owasp.org/Top10/2025/>.
- **WCAG 2.2.** Recomendación del W3C del 5 de octubre de 2023: <https://www.w3.org/TR/2023/REC-WCAG22-20231005/>. El nivel de referencia es AA (RNF-07).

## 2. OWASP Top 10:2025

| Categoría | Estado | Evidencia en el repositorio | Decisión |
|---|---|---|---|
| A01 Control de acceso roto | Cumple | Doble autorización: `REGLAS_RUTAS_ROLES` en `src/middleware.ts` y RLS (`supabase/migrations/00001_rls_por_roles.sql`). Pruebas en `tests/integration/rls.test.ts` y `tests/e2e/matriz-roles.spec.ts`. | Mantener. |
| A02 Configuración de seguridad incorrecta | Parcial | Cabeceras en `astro.config.mjs`. `script-src` admite `'unsafe-inline'` (`docs/seguridad.md`). Baseline de ZAP en staging pendiente. | Post-defensa: quitar `'unsafe-inline'` con hashes o nonces, porque obliga a revisar el arranque de las islas. |
| A03 Fallos en la cadena de suministro | Parcial | `pnpm audit --audit-level moderate` en CI. `minimumReleaseAge: 4320` en `pnpm-workspace.yaml`. Dependabot con cooldown de 3 días (`.github/dependabot.yml`). Ver §5 sobre el lockfile. | Revisar el lockfile después de la defensa. |
| A04 Fallos criptográficos | Parcial | TLS lo proveen Vercel y Supabase. HMAC para la bitácora de login (`AUDIT_HMAC_KEY`). La cola IndexedDB queda en claro en el teléfono (riesgo S-10 en `docs/defensa.md`). | Post-defensa: cifrar la cola exige gestión de claves y un modelo de amenaza del dispositivo. Los datos del piloto son sintéticos. |
| A05 Inyección | Cumple | Drizzle y RPC parametrizados. Validación Zod en los bordes. `tests/integration/buenas-practicas-bd.test.ts`. | Mantener. |
| A06 Diseño inseguro | Parcial | Riesgos residuales en `docs/seguridad.md` y matriz de roles. No hay un modelo de amenazas formal por flujo. | Post-defensa. |
| A07 Fallos de autenticación | Parcial | Bloqueo por cuenta (D-38) y 429 en `src/pages/api/auth/login.ts`. Sin límite global ni recuperación de contraseña. MFA TOTP y cambio de contraseña: implementados en esta rama (ver §3). | Ver §3. |
| A08 Fallos de integridad de software y datos | Parcial | Lockfile versionado. Sin recursos externos, así que no hay SRI que aplicar (V14.2.3). | Mantener. |
| A09 Fallos de registro y alertas | Parcial | Bitácora `auditoria_acceso` con HMAC (`src/lib/supabase/auditoria.ts`). Sin alertas automáticas: el monitor externo solo vigila `/api/health` (KIN-030). El identificador de petición ya está en el middleware (§9). | Post-defensa: alertas requieren una regla de negocio o un servicio externo. |
| A10 Manejo de condiciones excepcionales | Parcial | Cuerpos acotados (`src/lib/cuerpo.ts`, 413 y 400). Errores 500 genéricos con `error_interno`. No hay página de error propia; se usa la de Astro. | Ver §9. |

## 3. Sesiones y autenticación

Fuentes: OWASP Session Management Cheat Sheet (<https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html>)
y OWASP Authentication Cheat Sheet (<https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html>).

| Práctica | Estado | Evidencia | Decisión |
|---|---|---|---|
| Cierre por inactividad | Parcial | Consola: 30 min de inactividad y aviso de 60 s en el cliente (`src/lib/sesion/inactividad.ts`, `src/components/consola/ControlInactividad.astro`). PWA: no aplica (la tripulación trabaja sin conexión). El servidor no aplica la inactividad. | El cheat sheet sugiere de 2 a 5 min para aplicaciones de alto valor y de 15 a 30 min para bajo riesgo. Los 30 min son el límite superior para bajo riesgo. **Decisión del dueño.** Bajar a 15 min, o aplicarlo en el servidor, es post-defensa. |
| Cierre de sesión invalida la sesión | Parcial | `signOut({ scope: "local" })` en `src/pages/api/auth/logout.ts`. El JWT de acceso sigue válido hasta vencer (V3.3.1). | Post-defensa: revisar el comportamiento del refresh token. |
| Cookies de sesión | Cumple | `httpOnly`, `secure` en producción y `sameSite: lax` (V3.2.3 y V3.4.1). | Mantener. |
| Longitud mínima de contraseña | Parcial | `minimum_password_length = 12` en `supabase/config.toml`, solo para el CLI local. El cheat sheet pide 15 caracteres sin MFA y 8 con MFA. | Post-defensa: subir el mínimo a 15 en el panel de producción. Es trabajo humano, sin cuenta nueva. |
| Longitud máxima de 64 caracteres | No verificado | Sin configuración en el repositorio. | Verificar en el panel de producción. |
| MFA admin | Integrado, verificación pendiente | TOTP local; middleware exige AAL2. Sin E2E o prod. | V4.3.1 |
| MFA por teléfono | No aplica | Supabase lo cobra como complemento Advanced MFA Phone (`https://supabase.com/docs/guides/platform/manage-your-usage/advanced-mfa-phone`). | No contratar. TOTP cubre el requisito sin costo. |
| Límite de intentos de inicio de sesión | Parcial | Por defecto, Supabase permite 30 solicitudes de inicio de sesión cada 5 min por IP (<https://supabase.com/docs/guides/auth/rate-limits>). La app suma bloqueo por cuenta (D-38). | Post-defensa: límite global, que requiere cuenta externa. |
| Cambio de clave | Integrado, verificación pendiente | Sin E2E/prod.; exige clave actual. | V2.1.5–6 |
| Recuperación de contraseña | No aplica hoy | La aplicación no la ofrece. | Si se agrega, el SMTP integrado de Supabase admite 2 correos por hora y no es para producción (<https://supabase.com/docs/guides/auth/auth-smtp>). Requiere SMTP propio: cuenta externa. |
| Clave inicial | Integrado, verificación pendiente | `randomInt`, 16 caracteres; entrega no verificada. | V2.3.1 |

## 4. Almacenamiento de contraseñas

La aplicación no guarda contraseñas: Supabase Auth las gestiona. El algoritmo de hash **No verificado** en esta revisión.
Estado en el repositorio: **No aplica**.

## 5. Supabase: checklist de producción

Fuentes: <https://supabase.com/docs/guides/security/production-checklist> y <https://supabase.com/docs/guides/deployment/going-into-prod>.

| Práctica | Estado | Evidencia | Decisión |
|---|---|---|---|
| RLS en las tablas expuestas | Parcial | Migraciones con RLS (`supabase/migrations/`) y pruebas en `tests/integration/rls.test.ts`. En producción, las migraciones 00064 a 00070 están pendientes según `docs/seguridad.md`. | Antes de la defensa: aplicar y verificar en producción, según el procedimiento de `docs/despliegue.md`. |
| `service_role` solo en el servidor | Cumple | `src/lib/supabase/admin.ts`. Las islas usan `anon` con RLS (AGENTS.md). | Mantener. |
| Realtime y eventos DELETE | No aplica hoy | No hay suscripciones `postgres_changes` en `src/` (búsqueda literal). La documentación de Supabase indica que RLS no filtra los eventos DELETE de esas suscripciones (<https://supabase.com/docs/guides/security/production-checklist>). | Si la bandeja usa `postgres_changes` en el futuro, el filtro debe hacerse en otro canal. |
| Restricciones de red y SSL | No verificado | `network_restrictions` deshabilitado en `supabase/config.toml`. La configuración de producción está en el panel. | Trabajo humano en el panel. |
| SMTP propio | No aplica hoy | La app no envía correos: las cuentas se crean con `email_confirm`. | Ver §3 si se agrega recuperación. |
| Límites de tasa de Auth | Parcial | Valores por defecto (ver §3). No revisados en producción. | Revisar en el panel. |
| Respaldos | Parcial | El plan Free no tiene respaldos automáticos (<https://supabase.com/kb/faqs/platform/free-plan-backups>). El workflow `backup.yml` está deshabilitado por D-114 (`KIN_BACKUP_ENABLED`). Hoy el respaldo es manual con `scripts/db/backup.sh`. No hay una restauración probada. | Antes de la defensa: ejecutar `scripts/db/verify-restore.sh` contra una base local aislada y dejar constancia. No se ejecutó en esta revisión. |
| Recuperación a un punto en el tiempo (PITR) | No contratado | Complemento de pago (<https://supabase.com/docs/guides/platform/backups>). | Plan Pro, decisión de costo (Informe 2, tabla 6). |
| Pausa por inactividad (plan Free) | Parcial | Un proyecto Free se pausa tras una semana de baja actividad (<https://supabase.com/docs/guides/platform/free-project-pausing>). Mitigación: monitor sobre `/api/health` (KIN-030, trabajo humano). | Mantener el monitor. |

Nota sobre `docs/configuracion-supabase.md`: su frase «pg_dump nocturno desde GitHub Actions (KIN-033)» no corresponde al
estado actual, porque el workflow está deshabilitado (D-114). Corregirla queda pendiente fuera de este documento.

## 6. Vercel: HTTPS y cabeceras

- **HSTS.** Vercel la envía por defecto. Según su documentación, el valor por defecto es `max-age=63072000` (<https://vercel.com/docs/headers/response-headers>). En `*.vercel.app` añade `includeSubDomains` y `preload` (<https://vercel.com/docs/headers/security-headers>).
- **Kintumed.** `astro.config.mjs` envía `max-age=31536000; includeSubDomains` solo en build de producción (`mode === "production"`). No pide `preload`, porque la inclusión en las listas de navegadores es difícil de revertir. Como Vercel también la envía, **el valor efectivo debe verse en la URL de producción** con `curl -sI`. No se verificó en esta revisión.
- **Otras cabeceras.** CSP, `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy` y `Permissions-Policy` se definen en `astro.config.mjs` y se escriben en las rutas de `.vercel/output/config.json`. Estado: Cumple en el repositorio; verificar en producción.

## 7. Astro

- **`security.checkOrigin: true`** en `astro.config.mjs`. Según la documentación, la comprobación aplica a páginas renderizadas bajo demanda y a métodos no seguros sin tipo de contenido o con tipos de formulario o texto (<https://docs.astro.build/en/reference/configuration-reference/>). No cubre un POST con `application/json`. Por eso la API también valida el origen con `validarOrigenPeticion` (`src/lib/origen.ts`). Estado: **Cumple**, con doble validación.
- **Variables.** Solo `PUBLIC_SUPABASE_URL` y `PUBLIC_SUPABASE_ANON_KEY` llegan a las islas (`src/env.d.ts`). Estado: **Cumple**.

## 8. PWA: datos sin conexión en reposo

- Fuentes: OWASP HTML5 Security Cheat Sheet (<https://cheatsheetseries.owasp.org/cheatsheets/HTML5_Security_Cheat_Sheet.html>) recomienda no guardar datos sensibles en almacenamiento local, y cifrarlos con gestión de claves si deben persistir. OWASP Mobile Application Security (<https://cheatsheetseries.owasp.org/cheatsheets/Mobile_Application_Security_Cheat_Sheet.html>) recomienda claves en el almacén de la plataforma.
- **Kintumed.** La cola de eventos está en IndexedDB sin cifrar (`src/lib/sync/`). Contiene códigos sintéticos, no nombres (AGENTS.md). Estado: **Parcial**. Decisión: post-defensa, con modelo de amenaza y gestión de claves.
- **Sesión vencida sin conexión.** La FAT vencida se oculta y el caché se purga (`src/layouts/BaseLayout.astro`). Estado: **Cumple**, con pruebas E2E en `tests/e2e/pwa-kin016.spec.ts` (no ejecutadas en esta revisión).

## 9. Errores e identificador de petición

- **Identificador de petición.** Integrado en `src/middleware.ts`: cabecera `X-Request-Id` en las respuestas que pasan por el middleware, y campo `idPeticion` en los 5xx JSON. El registro de errores no controlados del middleware incluye el identificador. Lo generan `src/lib/peticion.ts` (12 caracteres hexadecimales, `crypto.getRandomValues`) y su prueba. La interfaz no lo muestra al usuario. Los `console.error` de los endpoints (`src/pages/api/sync.ts`, `src/pages/api/auth/login.ts`) no incluyen el identificador: queda pendiente.
- **Página de error.** No existe `src/pages/500.astro`. Astro muestra su página por defecto.
- **Mapeo a V7.4.1.** Sigue en **Parcial** hasta que el identificador llegue al usuario o a soporte.

## 10. Accesibilidad (WCAG 2.2 AA)

Fuente: <https://www.w3.org/TR/2023/REC-WCAG22-20231005/> y <https://www.w3.org/WAI/standards-guidelines/wcag/new-in-22/>.

- **2.5.8 Tamaño mínimo del objetivo (AA, 24 px).** Los botones usan `min-h-11` (44 px) en `src/components/ui/clases.ts`. Estado: **Cumple**.
- **2.4.7 Foco visible.** Anillo `focus-visible:ring-focus` en `src/components/ui/clases.ts`. Estado: **Cumple**.
- **2.4.11 Foco no oculto (AA).** **No verificado** en esta revisión.
- **3.3.7 Entrada redundante (A).** **No verificado** en esta revisión.
- **Diálogo de inactividad.** `role="alertdialog"` con nombre y descripción; el foco inicial va a «Seguir conectado»; Esc equivale a seguir conectado; no tiene animaciones, así que `prefers-reduced-motion` no aplica. Cubierto por `tests/e2e/inactividad-consola.spec.ts` (no ejecutado en esta revisión).
- **Verificación automática.** axe en Chromium (RNF-07, `docs/defensa.md`). axe no cubre todo WCAG: no sustituye la revisión manual.
- **4.1.1 Análisis.** Quitado en WCAG 2.2; no se evalúa.

## 11. Hoja de ruta funcional

Propuesta del revisor, ordenada por prioridad. Ninguna iniciativa se implementa sin un issue y una decisión registrada en `docs/decisiones.md`.

| Prioridad | Iniciativa | Por qué | Bloqueo | Siguiente paso |
|---|---|---|---|---|
| 1 | Alertas de plazo (traslados que se pasan del plazo acordado) | Hace visible el riesgo operativo sin depender de que alguien mire la bandeja. | Requiere que los plazos por tipo estén aprobados. | Issue con los plazos del Informe 2. |
| 2 | Auditoría de lecturas (quién consultó qué) | Hoy se registran denegaciones; las lecturas exitosas no. | Volumen de `auditoria_acceso` y política de retención. | Decisión en `docs/decisiones.md`. |
| 3 | Mensajería por solicitud | Coordinación sin salir del sistema. | Usa Realtime y RLS; revisar el canal y sus filtros (ver §5). | Issue y prueba de RLS sobre el canal. |
| 4 | Móviles en aseo y mantención | Estados fuera del traslado. No existen en el modelo actual. | Catálogo y reglas en la máquina de estados (`src/lib/estados.ts`). | Issue. Sin issue, no se implementa. |
| 5 | Límite de tasa global | Cierra V2.2.1 y V11.1.4. | Cuenta externa (Redis o Upstash, o un WAF). | Decisión del dueño sobre la cuenta. |
| 6 | Cifrado de la cola IndexedDB | Cierra el riesgo S-10 en el teléfono. | Gestión de claves y modelo de amenaza del dispositivo. | Diseño antes de implementar. |
| 7 | Web Push | Avisos fuera de la aplicación. | Fuera del Stack de AGENTS.md. Requiere servicio de push, claves VAPID y aprobación. | Issue y decisión del dueño. |
| 8 | FHIR cl-core y DEIS | Integración con registros institucionales. | Bloqueado por el gate G0 (sin conexión al hospital). | No antes de G0. |

## 12. Qué no se midió

- No hay mediciones de rendimiento. No se ejecutó ninguna prueba de integración, E2E ni de restauración en esta revisión.
- No se verificaron producción ni staging. Los valores de Supabase y Vercel vienen de su documentación pública.
- Los estados de MFA, cambio de contraseña e identificador de petición reflejan el estado de la rama en la fecha de revisión.
