# OWASP ASVS 4.0.3, nivel 1: lista de verificación de Kintumed

Revisión del 6-dic-2026. Documento de trabajo para la defensa (EA5 3.1.2, razonabilidad por normas y buenas
prácticas) y para el gate G5. Antes de presentarlo como evidencia, el docente debe revisarlo.

**Fuente.** Lista oficial del tag `v4.0.3` de OWASP/ASVS: `4.0/docs_en/OWASP Application Security Verification Standard
4.0.3-en.csv`
(<https://github.com/OWASP/ASVS/blob/v4.0.3/4.0/docs_en/OWASP%20Application%20Security%20Verification%20Standard%204.0.3-en.csv>).
El CSV contiene 286 filas y 127 identificadores marcados como nivel 1. Los 127 identificadores de este documento se
compararon con ese CSV: ninguno falta, ninguno sobra y ninguno está repetido. V1 no tiene requisitos de nivel 1 en
4.0.3.

**Discrepancia de conteo.** La guía de migración de OWASP para ASVS 5.0.0 cifra 278 requisitos y 128 de nivel 1
para 4.0.3; el CSV oficial del tag `v4.0.3` marca 127 IDs de nivel 1. Esta lista conserva los IDs del CSV como
criterio reproducible y no resuelve la diferencia de un requisito.

**Versión.** El Informe 2 (Tabla 32 y la tabla de estándares) cita **OWASP ASVS 5.0** nivel 1. Este documento usa 4.0.3,
que es la versión usada para esta revisión. ASVS 5.0.0 se publicó el 30 de mayo de 2025 y reorganizó los capítulos y
los identificadores. OWASP sí publica mapeos bidireccionales entre 4.0.3 y 5.0.0, pero Kintumed aún no los ha
aplicado. En 5.0.0, V6 es Authentication y V7 es Session Management; MFA es obligatorio desde nivel 2. Esta lista
no afirma cumplimiento de ASVS 5.0.0. La defensa debe identificar la versión usada.

**Alcance.** Solo nivel 1. Los niveles 2 y 3 no se evaluaron en esta revisión. La lista no reemplaza
la verificación en staging: el baseline de ZAP en staging sigue pendiente (`docs/seguridad.md`, «Evidencia de staging»).

## Estados

- **Cumple:** el repositorio tiene código, configuración o prueba que lo implementa, sin depender de una verificación
  de plataforma que no está documentada.
- **Integrado, verificación pendiente:** el código y sus pruebas ingresaron a `develop` en el PR #184. Queda por verificar el control en el flujo completo o en producción.
- **Parcial:** implementado en parte; delegado a Supabase o a Vercel sin evidencia en el repositorio; o aplicado solo en
  la
  base local (migraciones `00064` a `00070`, no aplicadas en producción según `docs/seguridad.md`).
- **No cumple:** requisito aplicable que el repositorio no implementa. No se marca como cumplido por compensación
  parcial; la compensación se describe en la evidencia.
- **No aplica:** la aplicación no tiene la funcionalidad que el requisito regula. Cada caso dice por qué.

**Resumen (57 Cumple · 5 Integrado, verificación pendiente · 33 Parcial · 6 No cumple · 26 No aplica).**

## Qué se verificó y qué no

- El 6-dic-2026 pasaron `pnpm test` (238 archivos, 2.515 pruebas), `pnpm test:integration` (67 archivos,
  1.037 pruebas), `pnpm lint`, `pnpm check` (0 errores, 0 advertencias y 2 sugerencias) y `pnpm build`. Tres
  archivos E2E dirigidos pasaron 30 de 30 pruebas en Chromium. No se ejecutó la suite E2E completa ni se verificó
  staging o producción.
- `supabase/config.toml` es la configuración del CLI local. La de producción vive en el panel de Supabase, y
  `docs/configuracion-supabase.md` dice que los pasos de creación «todavía no están verificados» (KIN-034). Por eso un
  valor
  de Auth en el archivo prueba solo el entorno local, y los requisitos que dependen de producción quedan en Parcial.
- Los controles de cabeceras se leyeron en `astro.config.mjs` (`createSecurityHeaders`) y en `src/middleware.ts`.
  El 5-dic-2026 se comprobó HSTS en producción: `/` y `/api/health` (200), `/admin/auditoria` sin sesión
  (302) y una ruta inexistente (404) devolvieron `max-age=31536000; includeSubDomains`.

## Pendientes que cambiarían el estado

Trabajo o decisión del equipo, ordenado por impacto en la defensa:

- **Cuentas administrativas sin MFA (V4.3.1).** TOTP va incluido en todos los planes de Supabase (<https://supabase.com/docs/guides/auth/auth-mfa/totp>), así que no hace falta el plan Pro. El PR #184 incorporó la implementación: el middleware exige el segundo factor antes del RBAC y el rol `admin` debe enrolar un factor (ver V4.3.1). El MFA por teléfono sí es un complemento de pago y no se usa (<https://supabase.com/docs/guides/platform/manage-your-usage/advanced-mfa-phone>).
- **Content-Disposition en respuestas JSON (V14.4.2).** Riesgo bajo: `nosniff` y `Content-Type` JSON están presentes.
- **Riesgos residuales de `docs/seguridad.md` que aparecen aquí:** token anti-CSRF (V4.2.2), `'unsafe-inline'` en
  `script-src` (V5.3.3, V14.4.3), JWT vigente hasta 3.600 s tras revocar (V3.3.1), sin límite de tasa global (V2.2.1,
  V11.1.4), cola IndexedDB en claro (V8.2.2) y aplicación de las migraciones `00064` a `00070` en producción (V4.2.1,
  V5.1.2, V11.1.1, V11.1.2).

## Tabla de requisitos


### V2 · Autenticación (27 de nivel 1)

Estados: Cumple 7 · Integrado, verificación pendiente 3 · Parcial 8 · No cumple 4 · No aplica 5.

| ID | Requisito (resumen) | Estado | Evidencia en el repositorio |
|---|---|---|---|
| V2.1.1 | Contraseña de al menos 12 caracteres | Parcial | `supabase/config.toml` `minimum_password_length = 12` (solo CLI local); producción no documentada en el repositorio. |
| V2.1.2 | Admite 64 o más caracteres y rechaza más de 128 | Parcial | Sin configuración en el repositorio; depende de Supabase Auth. Sin prueba. |
| V2.1.3 | Sin truncado de contraseñas | Parcial | Delegado a Supabase Auth; sin prueba en el repositorio. |
| V2.1.4 | Admite cualquier carácter Unicode | Parcial | Sin restricción de caracteres en `src/pages/login.astro`; delegado a Supabase Auth; sin prueba. |
| V2.1.5 | El usuario puede cambiar su contraseña | Integrado, verificación pendiente | `src/pages/cuenta/clave.astro` y `src/pages/api/cuenta/clave.ts`, con el servicio en `src/lib/clave/servicio-cambio.ts`. Pruebas: `src/pages/api/cuenta/clave.test.ts` y `src/lib/clave/servicio-cambio.test.ts`. Sin E2E en esta revisión. |
| V2.1.6 | El cambio exige la contraseña actual y la nueva | Integrado, verificación pendiente | `src/lib/supabase/cambio-clave.ts` verifica la clave actual con `signInWithPassword` antes de `updateUserById`. El rechazo es `clave_actual_incorrecta`. |
| V2.1.7 | Comprobación contra contraseñas filtradas | No cumple | Sin HIBP en `supabase/config.toml` ni comprobación en `src/`. |
| V2.1.8 | Medidor de fortaleza de contraseña | No cumple | Sin medidor en `src/pages/login.astro` ni en `src/`. |
| V2.1.9 | Sin reglas de composición de caracteres | Cumple | `password_requirements = ""` en `supabase/config.toml`; ningún código valida composición. |
| V2.1.10 | Sin rotación periódica ni historial | Cumple | No hay caducidad ni historial de contraseñas en el repositorio. |
| V2.1.11 | Permite pegar y usar gestores de contraseñas | Cumple | `src/pages/login.astro` no bloquea pegado (sin `onpaste`). |
| V2.1.12 | Permite ver la contraseña enmascarada | Cumple | Botón «Mostrar contraseña» (`data-testid="password-toggle-button"`) en `src/pages/login.astro`. |
| V2.2.1 | Anti-automatización frente a fuerza bruta | Parcial | Bloqueo por cuenta: `reservar_intento_login` (`supabase/migrations/00017_bloqueo_login.sql`, D-38) y 429 en `src/pages/api/auth/login.ts`; límite por IP de Supabase en `supabase/config.toml`. Sin límite global (riesgo residual en `docs/seguridad.md`). |
| V2.2.2 | Correo y SMS solo como verificación secundaria | Cumple | Solo correo y contraseña; SMS deshabilitado (`[auth.sms.twilio] enabled = false`). |
| V2.2.3 | Aviso al usuario tras cambios de autenticación | No cumple | `password_changed` comentado en `supabase/config.toml`; sin código de notificación. |
| V2.3.1 | Contraseña inicial generada aleatoriamente | Integrado, verificación pendiente | `src/lib/clave/temporal.ts` genera la clave en el servidor con `randomInt` de `node:crypto` (16 caracteres, con las cuatro clases). `src/lib/admin/servicio-usuarios.ts` la usa por defecto y se muestra en la pantalla de alta. La cuenta queda marcada con `debe_cambiar_clave` (`src/lib/clave/exigencia.ts`). El procedimiento de entrega fuera de la aplicación sigue en V2.5.1 (Parcial). |
| V2.5.1 | El secreto inicial no viaja en texto claro | Parcial | La contraseña inicial la comunica el administrador fuera de la aplicación; el procedimiento no está documentado. |
| V2.5.2 | Sin preguntas secretas ni pistas | Cumple | No hay preguntas secretas en el repositorio. |
| V2.5.3 | La recuperación no revela la contraseña actual | No aplica | La aplicación no tiene flujo de recuperación de contraseña. |
| V2.5.4 | Sin cuentas compartidas ni por defecto | Parcial | Cuentas sintéticas de prueba y semilla (`docs/configuracion-supabase.md`); no verificable en producción desde el repositorio. |
| V2.5.5 | Aviso al usuario por cambio de factor de autenticación | No cumple | Igual que V2.2.3: sin notificación configurada ni implementada. |
| V2.5.6 | Recuperación con mecanismo seguro | No aplica | Sin flujo de recuperación en la aplicación. |
| V2.7.1 | Sin SMS ni PSTN por defecto | Cumple | SMS deshabilitado en `supabase/config.toml`. |
| V2.7.2 | Caducidad de 10 minutos en autenticador fuera de banda | No aplica | No hay autenticadores fuera de banda activos. |
| V2.7.3 | Código fuera de banda de un solo uso | No aplica | No hay autenticadores fuera de banda activos. |
| V2.7.4 | Canal independiente y seguro fuera de banda | No aplica | No hay autenticadores fuera de banda activos. |
| V2.8.1 | Vida definida para OTP basados en tiempo | Parcial | TOTP activo en la configuración local. Falta medir la ventana de aceptación del proveedor en producción. |

### V3 · Gestión de sesión (11 de nivel 1)

Estados: Cumple 9 · Parcial 1 · No cumple 1.

| ID | Requisito (resumen) | Estado | Evidencia en el repositorio |
|---|---|---|---|
| V3.1.1 | Sin tokens de sesión en la URL | Cumple | La sesión viaja en cookies `HttpOnly` (`src/lib/supabase/server.ts`); `src/pages/api/auth/token.ts` responde en el cuerpo. |
| V3.2.1 | Token de sesión nuevo al autenticarse | Cumple | `src/pages/api/auth/login.ts` inicia sesión con Supabase Auth, que emite una sesión nueva (delegado; sin prueba propia). |
| V3.2.2 | Al menos 64 bits de entropía en el token | Cumple | Tokens generados por Supabase Auth (delegado; el repositorio no los genera). |
| V3.2.3 | Tokens guardados en cookies seguras | Cumple | `src/lib/supabase/server.ts` (`httpOnly`, `secure` en producción, `sameSite: lax`); el token de Realtime es efímero (D-37). |
| V3.3.1 | Logout y expiración invalidan la sesión | Parcial | `src/pages/api/auth/logout.ts` usa `signOut({ scope: "local" })`; el JWT de acceso sigue válido hasta 3.600 s tras revocar (DB-08, `docs/seguridad.md`). |
| V3.4.1 | Cookie de sesión con atributo Secure | Cumple | `secure: esProduccion()` en `src/lib/supabase/server.ts`; en desarrollo local no se marca (HTTP). |
| V3.4.2 | Cookie de sesión con atributo HttpOnly | Cumple | `httpOnly: true` en `src/lib/supabase/server.ts`. |
| V3.4.3 | Cookie de sesión con SameSite | Cumple | `sameSite: "lax"` en `src/lib/supabase/server.ts`. |
| V3.4.4 | Prefijo `__Host-` en la cookie de sesión | No cumple | Se usan los nombres por defecto de `@supabase/ssr`; no hay prefijo `__Host-`. |
| V3.4.5 | Cookies no expuestas a otras aplicaciones del dominio | Cumple | `src/lib/supabase/server.ts` no fija `Domain`: la cookie solo vale para el host que la emite. |
| V3.7.1 | Operaciones sensibles con sesión válida o reautenticación | Cumple | El middleware exige sesión (`src/middleware.ts`) y RLS valida cada operación; no hay reautenticación para acciones sensibles. |

### V4 · Control de acceso (8 de nivel 1)

Estados: Cumple 5 · Integrado, verificación pendiente 1 · Parcial 2.

| ID | Requisito (resumen) | Estado | Evidencia en el repositorio |
|---|---|---|---|
| V4.1.1 | Control de acceso en una capa de servicio confiable | Cumple | `REGLAS_RUTAS_ROLES` en `src/middleware.ts` y RLS en `supabase/migrations/00001_rls_por_roles.sql`. |
| V4.1.2 | Atributos de autorización no manipulables por el usuario | Cumple | El rol sale de `app_metadata.role`, sincronizado por el trigger `usuario_sincronizar_rol_jwt`; `user_metadata` nunca es fuente (`docs/configuracion-supabase.md`). |
| V4.1.3 | Mínimo privilegio | Cumple | `REGLAS_RUTAS_ROLES` y `REGLAS_METODOS_RUTAS_ROLES` en `src/middleware.ts`; `tests/integration/privilegios-authenticated.test.ts`. |
| V4.1.5 | El control de acceso falla de forma segura | Cumple | Sin sesión: redirección a `/login` o 401 en `/api/` (`src/middleware.ts`); el login responde 503 si no puede registrar la auditoría (`src/pages/api/auth/login.ts`). |
| V4.2.1 | Protección contra referencias directas inseguras (IDOR) | Parcial | RLS por fila y pruebas `tests/integration/ataques-rls.test.ts` (DB-04 a DB-07 dependen de `00067` a `00070`, aplicadas solo en local) y `tests/integration/rls-reassignment.test.ts`. |
| V4.2.2 | Mecanismo anti-CSRF robusto | Parcial | Validación de origen (`src/lib/origen.ts`, `security.checkOrigin`) y `SameSite=Lax`; sin token anti-CSRF (advertencia aceptada en `docs/seguridad.md`). |
| V4.3.1 | Interfaces administrativas con MFA | Integrado, verificación pendiente | TOTP activo en `supabase/config.toml`. `src/middleware.ts` exige el segundo factor (AAL2) antes del RBAC y redirige a `/login/mfa`. El rol `admin` debe enrolar un factor (`src/lib/mfa/aal.ts`). Pruebas: `src/lib/mfa/aal.test.ts` y `src/lib/mfa/codigo.test.ts`. El E2E de `tests/e2e/_sesion.ts` no se ejecutó en esta revisión. |
| V4.3.2 | Sin listado de directorios | Cumple | Astro sirve las rutas definidas y los archivos de `public/`; no hay listado de directorios. |

### V5 · Validación, sanitización y codificación (27 de nivel 1)

Estados: Cumple 15 · Parcial 4 · No aplica 8.

| ID | Requisito (resumen) | Estado | Evidencia en el repositorio |
|---|---|---|---|
| V5.1.1 | Defensa contra contaminación de parámetros HTTP | Parcial | `src/pages/api/bandeja.ts` e `src/pages/api/indicadores.ts` reducen los parámetros con `Object.fromEntries`; sin prueba específica. |
| V5.1.2 | Protección contra asignación masiva | Parcial | Escrituras solo por RPC y triggers (`00069`, `00070`, aplicadas solo en local); sin políticas UPDATE directas en el código de RLS revisado (`tests/integration/ataques-rls.test.ts`). |
| V5.1.3 | Validación positiva de toda entrada | Parcial | Escrituras con Zod (`src/pages/api/solicitudes.ts`, `src/pages/api/atenciones/[id]/checklist.ts`); consultas con `validarConsultaIndicadores` (`src/lib/kpi/filtros.ts`, `safeParse`). 13 de 32 archivos de `src/pages/api/` no importan Zod ni `esquema` directamente y no se verificó cada uno. |
| V5.1.4 | Datos estructurados tipados y validados contra un esquema | Cumple | Esquemas Zod en `/api/sync` (`tests/integration/validadores-sync.test.ts`) y en endpoints de escritura. |
| V5.1.5 | Redirecciones solo a destinos permitidos | Cumple | Destinos constantes y mapa cerrado de errores en `src/pages/login.astro`; redirección abierta defendida en `docs/seguridad.md`. |
| V5.2.1 | Sanitización de HTML de editores WYSIWYG | No aplica | No hay editores de HTML en la aplicación. |
| V5.2.2 | Sanitización de datos no estructurados | Parcial | Texto libre con normalización NFKC y bloqueo de RUN y nombres (`src/lib/solicitud/pii.ts`, `00065`, `00066`); sin lista blanca de caracteres para el texto libre. |
| V5.2.3 | Sanitización antes de enviar a correo (SMTP/IMAP) | No aplica | La aplicación no construye correos con entrada del usuario. |
| V5.2.4 | Sin eval ni ejecución dinámica de código | Cumple | Sin `eval(` ni `new Function(` en `src/`. |
| V5.2.5 | Protección contra inyección de plantillas | Cumple | Plantillas Astro con escape automático; no hay motor de plantillas con entrada del usuario. |
| V5.2.6 | Protección contra SSRF | Cumple | El servidor solo llama a `PUBLIC_SUPABASE_URL` y a rutas fijas (`src/pages/api/estado/_sondas.ts`). |
| V5.2.7 | SVG enviados por el usuario | No aplica | No se aceptan SVG del usuario; los íconos son estáticos (`src/components/ui/Icono.astro`). |
| V5.2.8 | Contenido con lenguaje de plantillas o expresiones del usuario | No aplica | No se acepta Markdown, CSS ni plantillas del usuario. |
| V5.3.1 | Codificación de salida según el contexto | Cumple | Escape automático de Astro; `set:html` solo en `src/components/ui/Icono.astro`, con mapa estático. |
| V5.3.2 | Codificación que preserva Unicode | Cumple | UTF-8 y normalización NFKC antes de buscar RUN (`src/lib/solicitud/pii.ts`). |
| V5.3.3 | Protección contra XSS reflejado, almacenado y DOM | Cumple | Pruebas XSS defendidas en `docs/seguridad.md`; la CSP con `unsafe-inline` reduce el efecto (ver V14.4.3). |
| V5.3.4 | Consultas parametrizadas | Cumple | Drizzle, PostgREST y RPC; `tests/integration/buenas-practicas-bd.test.ts`. |
| V5.3.5 | Codificación específica cuando no hay parámetros | Cumple | No hay SQL concatenado con entrada; `sql.raw` en `src/db/schema.ts` (`inValues`) solo recibe listas constantes de restricciones CHECK. |
| V5.3.6 | Protección contra inyección y evaluación de JSON | Cumple | `JSON.parse` seguido de Zod (`src/pages/api/sync.ts`); sin `eval`. |
| V5.3.7 | Inyección LDAP | No aplica | No hay directorio LDAP. |
| V5.3.8 | Inyección de comandos del sistema operativo | Cumple | La aplicación no invoca shell (sin `child_process` en `src/`); los scripts de desarrollo están fuera de la aplicación. |
| V5.3.9 | Inclusión de archivos locales o remotos | Cumple | No hay inclusión dinámica de archivos a partir de entrada. |
| V5.3.10 | Inyección XPath o XML | No aplica | No se procesa XML. |
| V5.5.1 | Integridad de objetos serializados | No aplica | No se deserializan objetos; la cola IndexedDB guarda JSON propio (`src/lib/sync/adaptadores/almacen-idb.ts`). |
| V5.5.2 | Analizador XML restringido | No aplica | No se procesa XML. |
| V5.5.3 | Sin deserialización de datos no confiables | Cumple | Solo `JSON.parse` seguido de validación Zod (`src/pages/api/sync.ts`, `src/lib/cuerpo.ts`). |
| V5.5.4 | Uso de JSON.parse para analizar JSON | Cumple | `src/pages/api/sync.ts` usa `JSON.parse`; no hay `eval` para JSON. |

### V6 · Criptografía almacenada (1 de nivel 1)

Estados: Cumple 1.

| ID | Requisito (resumen) | Estado | Evidencia en el repositorio |
|---|---|---|---|
| V6.2.1 | Módulos criptográficos fallan de forma segura | Cumple | No hay cifrado propio: las contraseñas y los JWT los gestiona Supabase Auth; el HMAC de auditoría falla cerrado si falta `AUDIT_HMAC_KEY` (`src/pages/api/auth/login.ts`). |

### V7 · Manejo de errores y registro (3 de nivel 1)

Estados: Cumple 2 · Parcial 1.

| ID | Requisito (resumen) | Estado | Evidencia en el repositorio |
|---|---|---|---|
| V7.1.1 | Sin credenciales ni tokens de sesión en logs | Cumple | `console.error` solo registra mensajes genéricos (`src/pages/api/auth/login.ts`, `src/middleware.ts`). |
| V7.1.2 | Sin otros datos sensibles en logs | Cumple | La causa de un cuerpo ilegible se registra sin el mensaje crudo (`src/lib/cuerpo.ts`); la auditoría usa clave HMAC (`AUDIT_HMAC_KEY`). |
| V7.4.1 | Mensaje genérico con identificador de error para soporte | Parcial | Mensajes genéricos y mapas cerrados de errores. `src/middleware.ts` añade `X-Request-Id` a las respuestas y `idPeticion` a los 5xx JSON; el registro de errores no controlados del middleware incluye el identificador. La interfaz no lo muestra al usuario, y la página de error es la de Astro. |

### V8 · Protección de datos (7 de nivel 1)

Estados: Cumple 2 · Parcial 3 · No aplica 2.

| ID | Requisito (resumen) | Estado | Evidencia en el repositorio |
|---|---|---|---|
| V8.2.1 | Cabeceras anticaché para datos sensibles | Cumple | `Cache-Control: private, no-store` en respuestas con usuario (`src/middleware.ts`) y en `src/pages/api/auth/token.ts`. |
| V8.2.2 | Sin datos sensibles en almacenamiento del navegador | Parcial | La cola IndexedDB de la PWA guarda eventos en claro (S-10, `docs/seguridad.md`); `localStorage` solo guarda `kintumed_pwa_uid` (`src/layouts/BaseLayout.astro`); datos sintéticos. |
| V8.2.3 | Borrado de datos del cliente al terminar la sesión | Parcial | `src/layouts/BaseLayout.astro` borra `kintumed_pwa_uid`; el borrado de la cola IndexedDB al cerrar sesión no se verificó en esta revisión. |
| V8.3.1 | Datos sensibles fuera de la URL | Cumple | Formularios y JSON por POST; no se encontró RUN en los filtros de `src/pages/api/bandeja.ts`. |
| V8.3.2 | Eliminación o exportación de datos por el usuario | No aplica | Piloto con datos sintéticos; requiere diseño antes de datos reales (Ley 21.719, `docs/sustentabilidad.md`). |
| V8.3.3 | Aviso y consentimiento sobre datos personales | No aplica | Piloto sin datos personales reales; el consentimiento de la evaluación está en `docs/protocolo-evaluacion.md`. |
| V8.3.4 | Inventario y política de datos sensibles | Parcial | Inventario de campos (Anexo E del Informe 1) y modelo en `docs/modelo.md`; falta política de retención y tratamiento para datos reales. |

### V9 · Comunicaciones (3 de nivel 1)

Estados: Parcial 3.

| ID | Requisito (resumen) | Estado | Evidencia en el repositorio |
|---|---|---|---|
| V9.1.1 | TLS en toda conexión del cliente | Parcial | HTTPS lo proveen Vercel y Supabase; cookies `Secure` en producción; sin HSTS en el repositorio y sin verificación en staging. |
| V9.1.2 | Solo suites de cifrado fuertes | Parcial | Delegado a la plataforma; el repositorio no configura TLS; sin prueba. |
| V9.1.3 | Solo versiones recientes de TLS | Parcial | Delegado a la plataforma; el repositorio no configura TLS; sin prueba. |

### V10 · Código malicioso (3 de nivel 1)

Estados: Cumple 1 · No aplica 2.

| ID | Requisito (resumen) | Estado | Evidencia en el repositorio |
|---|---|---|---|
| V10.3.1 | Actualizaciones firmadas | No aplica | La aplicación no tiene actualización automática. |
| V10.3.2 | Integridad de recursos (SRI o firma de código) | Cumple | No se cargan scripts ni estilos externos; `script-src` y `connect-src` se limitan a `'self'` y Supabase (`astro.config.mjs`). |
| V10.3.3 | Protección contra toma de subdominios | No aplica | El piloto usa el dominio de Vercel y no mantiene registros DNS propios. |

### V11 · Lógica de negocio (5 de nivel 1)

Estados: Cumple 1 · Parcial 4.

| ID | Requisito (resumen) | Estado | Evidencia en el repositorio |
|---|---|---|---|
| V11.1.1 | Pasos de negocio en orden secuencial | Parcial | Máquina de estados única (`src/lib/estados.ts`) y pruebas `tests/integration/transiciones-solicitud.test.ts` y `tests/integration/fat-hitos.test.ts`; los triggers de `00068` y `00069` solo están aplicados en local. |
| V11.1.2 | Pasos en tiempo humano realista | Parcial | Cota de hora del dispositivo (`00064`, caso HITO-FUTURO en `docs/seguridad.md`); sin tiempos mínimos por paso. |
| V11.1.3 | Límites por usuario en acciones de negocio | Parcial | Topes de 50 eventos por lote y 128 KiB de cuerpo, y bloqueo por cuenta en el login; sin límite de acciones de negocio por usuario. |
| V11.1.4 | Anti-automatización frente a llamadas masivas | Parcial | Sin límite de tasa global (riesgo residual en `docs/seguridad.md`); límites de Supabase Auth y bloqueo por cuenta. |
| V11.1.5 | Límites de negocio según modelo de amenazas | Cumple | [Modelo de amenazas](modelo-amenazas.md), TM-002, TM-003, TM-005 y TM-006. Los casos de reintento, concurrencia, transiciones, filtro de texto y supresión se verifican en los enlaces de evidencia del modelo. |

### V12 · Archivos y recursos (11 de nivel 1)

Estados: Cumple 2 · Parcial 1 · No aplica 8.

| ID | Requisito (resumen) | Estado | Evidencia en el repositorio |
|---|---|---|---|
| V12.1.1 | Rechazo de archivos grandes | Cumple | No hay carga de archivos; los cuerpos se acotan en `src/lib/cuerpo.ts` (64 KiB; login 16 KiB; sync 128 KB). |
| V12.3.1 | Nombres de archivo enviados por el usuario | No aplica | No se aceptan nombres de archivo del usuario. |
| V12.3.2 | Nombres de archivo y LFI | No aplica | No se aceptan nombres de archivo del usuario. |
| V12.3.3 | Nombres de archivo y RFI | No aplica | No se aceptan nombres de archivo del usuario. |
| V12.3.4 | Descarga reflejada (RFD) | No aplica | El nombre de exportación lo genera el servidor con fechas validadas (`src/pages/api/exportacion.ts`). |
| V12.3.5 | Metadatos de archivo en llamadas al sistema | No aplica | No se usan metadatos de archivos del usuario. |
| V12.4.1 | Archivos no confiables fuera de la raíz web | No aplica | No se almacenan archivos de origen no confiable. |
| V12.4.2 | Antivirus sobre archivos no confiables | No aplica | No se almacenan archivos de origen no confiable. |
| V12.5.1 | Servidor web que sirve solo extensiones permitidas | Parcial | Solo se sirve lo que genera el build y `public/`; la configuración de la plataforma no está verificada. |
| V12.5.2 | Archivos subidos que no se ejecutan | No aplica | No hay archivos subidos por usuarios. |
| V12.6.1 | Lista de destinos permitidos para salidas del servidor | Cumple | Salidas fijas a `PUBLIC_SUPABASE_URL` (`src/pages/api/estado/_sondas.ts`). |

### V13 · API y servicios web (6 de nivel 1)

Estados: Cumple 3 · Parcial 2 · No aplica 1.

| ID | Requisito (resumen) | Estado | Evidencia en el repositorio |
|---|---|---|---|
| V13.1.1 | Mismos codificadores y analizadores en todos los componentes | Parcial | Astro, Vercel y Supabase procesan la entrada; no hay prueba de coherencia entre ellos. |
| V13.1.3 | URLs de la API sin datos sensibles | Cumple | Rutas sin tokens ni claves; el token de Realtime va en el cuerpo (`src/pages/api/auth/token.ts`). |
| V13.2.1 | Métodos HTTP válidos según rol y acción | Cumple | `REGLAS_METODOS_RUTAS_ROLES` en `src/middleware.ts`; `GET /api/auth/logout` responde 405 con `Allow: POST`. |
| V13.2.2 | Validación de esquema JSON antes de aceptar entrada | Parcial | Zod en escrituras y en `validarConsultaIndicadores`; no se verificó cada endpoint sin importación directa (ver V5.1.3). |
| V13.2.3 | Protección CSRF en la API con cookies | Cumple | Validación de origen en las mutaciones (`src/lib/origen.ts`) y `SameSite=Lax`; ver «Mutaciones y CSRF» en `docs/seguridad.md`. |
| V13.3.1 | Validación XSD (SOAP) | No aplica | No hay servicios SOAP. |

### V14 · Configuración (15 de nivel 1)

Estados: Cumple 9 · Integrado, verificación pendiente 1 · Parcial 4 · No cumple 1.

| ID | Requisito (resumen) | Estado | Evidencia en el repositorio |
|---|---|---|---|
| V14.2.1 | Componentes actualizados | Integrado, verificación pendiente | `.github/dependabot.yml` (actualizaciones semanales de npm y GitHub Actions, cooldown de 3 días igual a `minimumReleaseAge`) y `pnpm audit --audit-level moderate` en `.github/workflows/ci.yml`. Caveat: el lockfile de pnpm tiene dos documentos YAML, y GitHub indica que en ese caso las alertas de seguridad de esas dependencias pueden no aparecer (`docs/buenas-practicas.md` §5). |
| V14.2.2 | Funciones innecesarias eliminadas | Parcial | No auditado en esta revisión; hay rutas de diagnóstico (`/estado`, `/api/health`). |
| V14.2.3 | Recursos externos con integridad | Cumple | La aplicación no carga recursos externos; la CSP limita las fuentes a `'self'`. |
| V14.3.2 | Modo de depuración desactivado en producción | Cumple | El job `build` de `.github/workflows/ci.yml` compila el build de producción de Astro. |
| V14.3.3 | Sin divulgación de versiones | Parcial | La aplicación no añade cabeceras de versión; el encabezado `Server` depende de Vercel y no se verificó. |
| V14.4.1 | Content-Type en todas las respuestas | Cumple | JSON con `Content-Type` explícito; páginas HTML generadas por Astro. |
| V14.4.2 | Content-Disposition attachment en respuestas de API | No cumple | Solo `src/pages/api/exportacion.ts` la envía; las respuestas JSON no la llevan. Riesgo bajo: `nosniff` y `Content-Type` JSON. |
| V14.4.3 | CSP que mitiga XSS | Parcial | CSP en `createSecurityHeaders` (`astro.config.mjs`): `default-src 'self'`, `object-src 'none'`, `frame-ancestors 'none'`; `script-src` incluye `'unsafe-inline'` (advertencia aceptada en `docs/seguridad.md`). |
| V14.4.4 | X-Content-Type-Options: nosniff | Cumple | Cabecera en `astro.config.mjs` y en `withSecurityHeaders` (`src/middleware.ts`); residual en el servidor de desarrollo (`docs/seguridad.md`). |
| V14.4.5 | Strict-Transport-Security en todas las respuestas | Cumple | `createSecurityHeaders` en `astro.config.mjs` (`max-age=31536000; includeSubDomains`, solo en build de producción; sin `preload`), probado en `src/cabeceras-hsts.test.ts`. Cabecera confirmada en producción en respuestas 200, 302 y 404 el 5-dic-2026. |
| V14.4.6 | Referrer-Policy adecuada | Cumple | `strict-origin-when-cross-origin` en `createSecurityHeaders`. |
| V14.4.7 | Sin incrustación en sitios de terceros | Cumple | `frame-ancestors 'none'` y `X-Frame-Options: DENY` en `createSecurityHeaders`. |
| V14.5.1 | Métodos permitidos y registro de métodos rechazados | Parcial | Solo `logout` rechaza explícitamente otros métodos; no hay registro de métodos rechazados; `OPTIONS` no verificado. |
| V14.5.2 | Origin no es factor de autenticación | Cumple | `Origin` solo sirve de control CSRF adicional; la identidad está en la sesión y en RLS. |
| V14.5.3 | CORS con lista estricta de orígenes | Cumple | La aplicación no emite `Access-Control-Allow-Origin`. |

---

La tabla se generó desde una sola fuente y los totales se calcularon sobre esa misma lista. Las rutas y pruebas
citadas son relativas a la raíz del repositorio.
