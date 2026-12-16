# Baseline de seguridad con OWASP ZAP

Para límites de negocio, superficies y riesgos del piloto, consulte el [modelo de amenazas](modelo-amenazas.md).

Prueba del plan del Informe 2. **No ejecutar contra producción**, servicios de terceros ni con datos reales.
Por defecto el script solo acepta una URL HTTP(S) de `127.0.0.1` o `localhost`, sin credenciales, consulta ni
fragmento. El baseline documentado es local y usa datos sintéticos. D-124 descartó staging.

## Cómo correrlo

1. Instala e inicia Docker. El runner devuelve un código distinto de cero si falta Docker o no hay acceso al daemon.
2. Arranca el servidor local con el procedimiento del [README](../README.md#entorno-local). Elige una ruta
   pública que responda HTTP 200 directamente; si `/` redirige a `/login`, indica `/login` como objetivo.
3. Desde la raíz del repo, ejecuta `pnpm test:zap` (equivale a `pnpm test:zap http://127.0.0.1:4321`).
   Puedes indicar otro puerto o ruta local, por ejemplo `pnpm test:zap http://127.0.0.1:4321/login`.
   Usa `pnpm test:zap --help` para ver el uso sin ejecutar Docker.

El runner consulta `docker info` para elegir la red antes del prechequeo:

- **Docker Engine nativo en Linux:** usa `--network host` y conserva la URL indicada.
- **Motores de escritorio (OrbStack, Docker Desktop, Rancher Desktop y Colima):** usa la red `bridge` y cambia
  solo el hostname a `host.docker.internal`. El daemon puede informar `OSType=linux` aunque corra en una VM;
  así no se depende de que el loopback del contenedor llegue al host. En macOS, `http://127.0.0.1:4340/login`
  se convierte en `http://host.docker.internal:4340/login`.

Astro permite ese hostname exacto solo con `astro dev` para que Vite no devuelva HTTP 403 al contenedor.
La excepción no se aplica a preview ni a producción. Si el contenedor no alcanza el servidor, inicia Astro con
`--host` en una interfaz alcanzable desde Docker y aislada de redes externas.

El prechequeo hace un GET con `curl` desde el contenedor, con la misma URL y red que usará ZAP. Exige HTTP 200
sin seguir redirecciones; si falla la conexión o devuelve otro estado (como 302 o 403), aborta antes del escaneo.

La imagen predeterminada es `zaproxy/zap-stable` (Docker Hub) para evitar la denegación de acceso anónimo en GHCR.
Docker la descarga si no está disponible localmente; no se instala con pnpm. Si ya tienes acceso autenticado
al registro de GitHub, puedes usar `ZAP_IMAGE=ghcr.io/zaproxy/zap-stable pnpm test:zap`.

## Escaneo remoto (sin destino autorizado)

D-124 descartó staging y el baseline remoto no se ejecutó. No ejecutes el modo remoto ni apuntes ZAP a producción.
El runner conserva esa capacidad solo para un destino aislado que se autorice mediante una nueva decisión escrita;
antes de usarla habrá que documentar el origen exacto, su aislamiento y el alcance de la corrida.

## Alcance y límites

- La araña recorre por tiempo limitado las rutas públicas a las que llega desde la URL indicada, sin enviar
  formularios. Las reglas pasivas inspeccionan solicitudes y respuestas observadas, por ejemplo cabeceras
  de seguridad ausentes, atributos de cookies o detalles expuestos en las respuestas.
- No ejecuta un escaneo activo ni inicia sesión. No acredita cobertura completa de rutas, API, flujos de negocio
  ni permisos por rol; tampoco verifica RLS ni sustituye una auditoría de seguridad o una revisión manual.
- El gate falla ante alertas de riesgo medio o alto, fallos de ejecución, reportes incompletos o si ZAP no
  observó ninguna URL del origen objetivo con HTTP 200. Un 200 del prechequeo no sustituye esta evidencia.
  Las alertas bajas e informativas se conservan en el reporte, pero por sí solas no hacen fallar la prueba.

## Cabeceras de la aplicación

La política se define en `astro.config.mjs` y se aplica tanto a SSR como a los archivos estáticos que sirven
Vite en desarrollo y Vercel en el despliegue. `connect-src` admite el origen HTTP(S) de `PUBLIC_SUPABASE_URL`
y su equivalente `ws:` o `wss:` para Supabase Realtime; no admite dominios comodín ni URLs de un entorno fijo.

`script-src` conserva `'unsafe-inline'` porque las islas de Astro arrancan con scripts inline y `ClientRouter`
vuelve a ejecutar scripts inline al navegar; quitarlo sin reemplazar estos mecanismos bloquea la hidratación o
los controles. `style-src` lo necesita para estilos inline de Astro/Vite y propiedades CSS en atributos `style`.
La política bloquea los manejadores HTML en atributos con `script-src-attr 'none'` y omite `'unsafe-eval'`.
Para retirar `'unsafe-inline'`, primero hay que migrar esos usos o
cubrirlos con hashes o nonces compatibles con la navegación y volver a verificar los flujos en el navegador.

**HSTS.** `astro.config.mjs` envía `Strict-Transport-Security: max-age=31536000; includeSubDomains` solo en el build de producción. En HTTP los navegadores ignoran la cabecera, y Vercel la envía por defecto, así que el valor efectivo se confirma con `curl -sI` en la URL de producción. No se usa `preload`.

## Mutaciones y CSRF

Las cookies de sesión usan `SameSite=Lax`, `HttpOnly` y `Secure` en producción. Las mutaciones JSON del cliente
se envían con `Content-Type: application/json`: un navegador debe hacer un preflight si el origen es distinto,
y la app no concede permisos CORS a esos orígenes. No se confía solo en el preflight: `security.checkOrigin`
de Astro rechaza envíos cross-origin con tipos de formulario (incluido `text/plain`) y los endpoints de
mutación de usuario comprueban el origen o referer cuando está presente. Los GET de usuario no mutan estado.

Los formularios HTML de login, logout y administración **ya** usan `application/x-www-form-urlencoded`, pero
sus destinos son rutas del mismo origen: no hay formularios que envíen mutaciones a otro origen. Además de la
verificación del servidor, `form-action 'self'` restringe el destino de los formularios de la app. Por esas
capas no se añade un token anti-CSRF a los flujos actuales; el aviso pasivo de ZAP por sí solo no comprueba
estas defensas. `SameSite` no sustituye la comprobación de origen ni protege por sí solo el inicio de sesión.

Si una mutación que hoy es JSON pasa a aceptar `application/x-www-form-urlencoded`, el navegador podrá enviar
el formulario sin preflight. Mantén el destino en el mismo origen y la validación en servidor; exige un token
anti-CSRF impredecible vinculado a la sesión y valídalo antes de mutar (una sesión previa para login). Prueba
que un envío legítimo funciona y que se rechazan los envíos cross-origin y los tokens faltantes o inválidos.

## Resultados del baseline local

Comparación de ZAP contra la aplicación local, antes y después de incorporar las cabeceras. Los totales PASS,
FAIL y WARN cuentan reglas; `×` indica las apariciones registradas para cada advertencia. El guion indica
que la advertencia no figura en el resultado de esa corrida.

| Resultado o advertencia | Antes | Después | Pruebas adversariales |
| --- | ---: | ---: | ---: |
| PASS | 61 | 63 | 63 |
| FAIL | 0 | 0 | 0 |
| WARN | 6 | 4 | 4 |
| WARN de riesgo medio o alto | No informado | 3 | 3 |
| `X-Content-Type-Options` | ×12 | ×1 | ×1 |
| `CSP Header Not Set` | ×1 | — | — |
| `CSP: Failure to Define Directive with No Fallback` | ×8 | — | — |
| `Permissions Policy Header Not Set` | ×11 | — | — |
| `Cross-Origin-Resource-Policy Missing` | ×9 | — | — |
| `Absence of Anti-CSRF Tokens` | ×2 | ×2 | ×2 |
| `CSP: script-src unsafe-inline` | — | ×8 | ×10 |
| `Cross-Origin-Embedder-Policy Missing` | — | ×7 | ×11 |

La columna «Pruebas adversariales» es la corrida del 4-dic-2026 (commit `114cecd`, `pnpm test:zap
http://127.0.0.1:4321/login`, servidor de desarrollo, código de salida 1). Las mismas cuatro advertencias aceptadas;
más apariciones porque la araña alcanzó más páginas públicas (`/manual`, `/estado`). Sin advertencias nuevas.

Las 3 advertencias de riesgo medio o alto impiden dar por aprobado el control, aunque ZAP registre 0 FAIL.
La aceptación documentada abajo no modifica el resultado del control automatizado.

## Advertencias aceptadas

- **`CSP: script-src unsafe-inline`:** Astro necesita scripts en línea para arrancar las islas y para la
  navegación con `ClientRouter`. No se habilita `unsafe-eval`; véase
  [Cabeceras de la aplicación](#cabeceras-de-la-aplicación).
- **`Absence of Anti-CSRF Tokens`:** las cookies de sesión usan `SameSite=Lax`; las mutaciones JSON desde
  otro origen requieren una solicitud previa (`preflight`) que no se autoriza por CORS. No hay formularios
  que envíen mutaciones a otro origen y el servidor comprueba el origen; véase
  [Mutaciones y CSRF](#mutaciones-y-csrf).
- **`Cross-Origin-Embedder-Policy Missing`:** habilitar esta cabecera rompería recursos de Supabase y no aporta
  beneficios a la aplicación sin un contexto aislado entre orígenes.
- **`X-Content-Type-Options`:** el caso restante sin `nosniff` corresponde a un recurso estático del servidor de
  desarrollo. La cabecera del CDN no se verificó en producción; no hay staging desde D-124.

## Pruebas adversariales

Antes de la defensa (diciembre de 2026) se atacó la aplicación como lo haría un examinador. Cada ataque es una
prueba automatizada que corre contra Postgres real (integración) o el navegador (E2E). Las marcadas como
**corregido** fallaron primero contra el código anterior y pasan con el arreglo; las **defendido** pasaban ya y
quedan como evidencia. Datos siempre sintéticos.

| ID | Ataque | Defensa | Estado | Prueba |
|---|---|---|---|---|
| HITO-FUTURO | Hito con `ocurridoEn` en 2099: congela la cadena de hitos (`hito_hora_incoherente` después) | Hora del dispositivo entre la recepción de la solicitud − 5 min y la hora del servidor + 5 min, en la base (`00064`) y en `/api/sync` y `/api/atenciones/{id}/hitos` | corregido | `tests/integration/ataques-tiempo.test.ts`, `src/pages/api/_sync.test.ts`, `src/lib/fat/fat-endpoints.test.ts` |
| S-01 | Hito con hora de 1970 | Misma cota, límite inferior | corregido | `tests/integration/ataques-tiempo.test.ts` |
| S-02 | `cerrar_atencion` con hora 1970 o 2099: `cerrada_en` arbitrario sesga los KPI | Misma cota (el cierre también escribe `evento`) | corregido | `tests/integration/ataques-tiempo.test.ts` |
| S-03 | RPC `sincronizar_eventos` llamada directo por PostgREST (sin Zod) con `'infinity'` | La cota vive en la base, con `isfinite` | corregido | `tests/integration/ataques-tiempo.test.ts` |
| SYNC-DEPTH | `datos` anidado 5.000 niveles: `RangeError` → 500 → la cola de la PWA lo reintenta para siempre | Error de validación atrapado → 400 `datos_invalidos`, rechazo definitivo | corregido | `src/pages/api/_sync.test.ts` |
| HITO-409 | `hito_hora_incoherente` por el endpoint HTTP devolvía 500 | Mapeado a 409 | corregido | `src/lib/fat/fat.test.ts` |
| DB-03 | Tripulación edita `observaciones_traslado` de una atención cerrada, con un RUN | Trigger: cerrada → `estado_invalido`; PII → `posible_pii` (`00065`) | corregido | `tests/integration/ataques-observaciones.test.ts` |
| DB-04 | `gestor_cama` lee signos vitales y receptor con `GET /rest/v1/evento` | `evento_select` le deja solo eventos de la solicitud (`00067`, D-121) | corregido | `tests/integration/ataques-rls.test.ts` |
| DB-05 | Operadora pasa la solicitud a `en_curso` o `entregada` con un PATCH, sin hito ni entrega | Solo los triggers del hito y la entrega (`00068`, D-121) | corregido | `tests/integration/ataques-rls.test.ts` |
| DB-06 | Operadora cambia `programada_para` o `clave_final_id` después de programar, sin evento | Solo RPC que registran evento (`00069`, D-121) | corregido | `tests/integration/ataques-rls.test.ts` |
| DB-07 | Admin se desactiva o degrada al último admin con un PATCH, sin auditoría | Sin política de UPDATE; solo RPC auditadas de `00031` (`00070`, D-121) | corregido | `tests/integration/ataques-rls.test.ts` |
| DB-08 | Cuenta con MFA verificado consulta PostgREST con JWT `aal1` | `rol_actual()` y `usuario_asignado_a_atencion()` exigen `aal2` cuando existe factor verificado (`00076`) | corregido | `tests/integration/ataques-rls.test.ts` |
| DB-09 | Admin inserta en `public.usuario` por POST directo sin auditoría | Se retira `usuario_insert`; todas las altas pasan por RPC auditada `admin_registrar_usuario` (`00076`) | corregido | `tests/integration/ataques-rls.test.ts` |
| DB-10 | Operadora inserta PII en `public.paciente.prevision` por INSERT directo (SP 1.1) | Trigger `paciente_bloquear_pii_prevision` bloquea RUN y nombres con `texto_con_pii` (`00076`) | corregido | `tests/integration/ataques-rls.test.ts` |
| DB-11 | Sobrecargas duplicadas de `registrar_solicitud` o `dias_espera < 0` en tabla | Única sobrecarga canónica de 15 parámetros (`00076`) y CHECK `dias_espera >= 0` (`0027`) | corregido | `tests/integration/ataques-rls.test.ts` |
| REC-CONF | Sesión emitida por `verifyOtp(recovery)` accede a consola/API/token o salta MFA | Confinamiento por claim JWT `amr=recovery` + sello HMAC; MFA `aal2` obligatorio antes de cambiar clave; límite de tasa y auditoría en `/api/auth/recuperar-clave` | corregido | `src/middleware-mfa.test.ts`, `src/pages/_recuperar-clave.api.test.ts`, `src/pages/api/cuenta/_recuperacion.test.ts` |
| SSR-TEST | Archivos `*.test.ts` sin `_` en `src/pages/api/` compilados como rutas SSR en producción | Renombrados con `_` y guarda automática en `src/repo-guardas.test.ts` | corregido | `src/repo-guardas.test.ts` |
| BODY-CAP | JSON de 4 MB a cualquier endpoint: se parseaba entero | Lector acotado `src/lib/cuerpo.ts` (64 KiB; login 16 KiB; sync 128 KB) → 413 `cuerpo_demasiado_grande` | corregido | `src/pages/_cuerpo-demasiado-grande.api.test.ts`, `src/lib/cuerpo.test.ts`, `src/lib/cuerpo-guarda.test.ts` |
| AVISOS-PROTO | `/admin/usuarios?aviso=constructor` mostraba un aviso vacío | `Object.hasOwn` sobre el mapa de avisos | corregido | `src/pages/admin/_admin-avisos.test.ts`, `tests/e2e/examinador.spec.ts` |
| S-05/S-06 | RUN con guion Unicode (U+2013, U+2212), dígitos de ancho completo o prefijo pegado (`RUN0000000-K`); nombre con estado clínico en medio («Juan Grave Pérez») o inicial acentuada | Normalización NFKC y de guiones antes de buscar, en TS y en SQL (`00066`) | corregido | `src/lib/solicitud/pii.test.ts`, `tests/integration/pii-evasiones.test.ts` |
| PATH-NORM | `/adm%69n/usuarios`, `/admin//usuarios`, `/ADMIN/usuarios` con otro rol | Astro decodifica la ruta antes del middleware; las mayúsculas no existen como ruta | defendido | `tests/e2e/examinador.spec.ts` |
| ORIGEN | POST cross-origin (con `Origin` o `Referer` externo) o formulario cross-site sin `Origin` | `security.checkOrigin` de Astro (rechaza formularios cross-origin), `validarOrigenPeticion` y cookies `SameSite=Lax` (no se envían en POST cross-site; JSON fuerza preflight sin CORS) | defendido | [Mutaciones y CSRF](#mutaciones-y-csrf) |
| URL de otro rol | Tripulación abre la consola, operadora abre la PWA | Middleware por ruta y RLS por separado | defendido | `tests/e2e/matriz-roles.spec.ts` |
| Atrás tras logout | Botón atrás después de cerrar sesión | `Cache-Control: private, no-store` y redirección a `/login` | defendido | `tests/e2e/examinador.spec.ts` |
| Doble envío | Doble clic en «Registrar solicitud» | Clave de idempotencia por operación | defendido | `tests/e2e/examinador.spec.ts` |
| Sesión vencida | Cookies borradas a mitad del formulario | El POST exige sesión; no se registra nada | defendido | `tests/e2e/examinador.spec.ts` |
| XSS reflejado | HTML en `?error=`, filtros de la bandeja | Escape de Astro; mapas cerrados de mensajes | defendido | `tests/e2e/examinador.spec.ts` |

También quedan defendidos y con prueba previa: XSS almacenado (el único `set:html` usa un mapa estático), clickjacking
(CSP y `X-Frame-Options`), redirección abierta (destinos constantes), inyección en CSV y XLSX
(`src/lib/exportacion/agregar.ts`), cron con `timingSafeEqual`, escalada por `user_metadata` (solo cuenta
`app_metadata`), usuario inactivo con JWT vigente, cruce entre tripulaciones, reenvío del mismo UUID, lote máximo
de 50 eventos, `service_role` solo en servidor, errores sin detalles internos y enumeración de cuentas en el login.

Las migraciones `00064` a `00070` están probadas en la base local; el dueño reportó haberlas aplicado en producción
el 5-dic-2026, pero no se inspeccionó la base para verificarlo. No hay confirmación de `00071` a `00075`. Hasta
verificar el historial en la base, el alcance efectivo en producción sigue sin acreditarse; no se infiere la
presencia de esas defensas solo por el código o por el reporte de aplicación.

## Riesgos residuales

| Riesgo | Por qué no se corrige ahora | Mitigación vigente |
|---|---|---|
| Reloj del dispositivo adelantado más de 5 minutos | La cota de `00064` rechaza esa hora; aceptarla reabre HITO-FUTURO | El evento queda «en revisión» en la cola de la PWA, visible para la tripulación; no se pierde ni bloquea la cola |
| Nombres en mayúsculas o minúsculas («JUAN PÉREZ», «juan perez») en texto libre | Sin diccionario de nombres no se distinguen de texto clínico en mayúsculas («PCR COVID NEGATIVO»); bloquearlos impediría escribir observaciones legítimas | Solo datos sintéticos; RUN y nombres capitalizados sí se bloquean |
| `receptor_nombre` del personal receptor (S-07) | Excepción escrita del dueño (D-14) | Dato sintético; no aplica a pacientes |
| Avalancha de auditoría por UPDATE vacío (DB-09) | La auditoría registra todo intento (D-20, D-21) | Rol autenticado y RLS |
| Bloqueo de una cuenta ajena por intentos fallidos | Política de bloqueo por cuenta (D-38) | Bloqueo temporal, no permanente |
| Crecimiento de `bloqueo_login` con correos aleatorios | La tabla no guarda cuándo fue el último intento; borrar filas con fallos parciales reiniciaría el contador de D-38 | Cada fila exige una petición; recurso de 80 caracteres como máximo |
| Login directo contra GoTrue (`/auth/v1/token`) sin el bloqueo de la app (DB-01) | Plataforma Supabase | Límites de tasa de Supabase Auth |
| JWT vigente hasta 3.600 s tras revocar (DB-08) | Plataforma Supabase | Revocación de sesiones y usuario inactivo bloqueado por RLS |
| `X-Forwarded-For` falsificable en la bitácora | Depende del proxy de la plataforma | La IP es solo dato de auditoría, no control de acceso |
| Sin límite de tasa global | Requiere un almacén externo (dependencia nueva) | Bloqueo por cuenta en el login; tope de lote y de cuerpo |
| Cola IndexedDB de la PWA en claro (S-10) | KIN-044 | Datos sintéticos; la cola se conserva al cerrar sesión para no perder eventos pendientes |
| `script-src 'unsafe-inline'` (S-13) | Lo exigen las islas de Astro | Ver [Advertencias aceptadas](#advertencias-aceptadas) |
| Cierre por inactividad solo en el cliente (consola, 30 min) | El temporizador vive en el navegador y el JWT sigue vigente hasta 3.600 s; OWASP pide aplicarlo también en el servidor | Cierre por `POST /api/auth/logout` con aviso de 60 s; la pestaña dormida se reevalúa al volver; `docs/buenas-practicas.md` §3 |

## Cierre de fase

Corre el baseline en el entorno local sintético del candidato y registra fecha, commit, rutas cubiertas, imagen
(digest si está disponible), código de salida y resultados. Cada corrida guarda `report.html`, `report.json` y
`http-status.txt` (códigos observados por ZAP) en `zap-report/`, ignorado por Git. No subas artefactos que puedan
contener cabeceras o datos sensibles.

Triagea las alertas bajas e informativas; corrige o justifica con evidencia las medias y altas y repite la prueba.
No des por cumplido el gate con un reporte fallido, faltante o sin páginas rastreadas. Un baseline aprobado
solo indica que no se observaron alertas medias ni altas en el tráfico cubierto; conserva las pruebas de
roles y RLS y la revisión manual como evidencia separada.

## Evidencia remota

No hay un baseline remoto: D-124 descartó staging y no se ejecutó un análisis contra producción. El baseline local
está descrito arriba y no acredita las cabeceras, rutas, roles ni RLS desplegados. Una nueva decisión y un destino
aislado autorizado son requisitos previos para cualquier evidencia remota; CP-15 sigue sin acreditarse.
