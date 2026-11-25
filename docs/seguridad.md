# Baseline de seguridad con OWASP ZAP

Prueba del plan del Informe 2. **No ejecutar contra producción**, servicios de terceros ni con datos reales.
Por defecto el script solo acepta una URL HTTP(S) de `127.0.0.1` o `localhost`, sin credenciales, consulta ni
fragmento. Usa un contexto de Docker local y datos sintéticos, incluso para el baseline de staging.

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

## Baseline contra staging

Verifica en Vercel el dominio dedicado a staging, el commit de `develop` y que `/login` responda HTTP 200
sin redirigir. Confirma que el origen, sus rutas públicas y sus redirecciones no apunten a producción.

```bash
ZAP_HOSTS_PERMITIDOS=staging.example.invalid \
  pnpm test:zap --permitir-remoto https://staging.example.invalid/login
```

Puedes usar `ZAP_ALLOW_REMOTE=1` en vez de `--permitir-remoto`. En ambos casos se exige HTTPS y un hostname
exacto de `ZAP_HOSTS_PERMITIDOS` (lista separada por comas, sin protocolos, puertos ni comodines). No pongas
producción en esa lista. Aun si aparecen en ella, se rechazan `kintumed.vercel.app`, nombres con etiqueta
`prod` o `production`, y nombres con `kintumed` fuera de `.vercel.app`. Las URLs remotas tampoco admiten
credenciales, consultas ni fragmentos. No uses tokens de bypass. El prechequeo sigue exigiendo HTTP 200.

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

| Resultado o advertencia | Antes | Después |
| --- | ---: | ---: |
| PASS | 61 | 63 |
| FAIL | 0 | 0 |
| WARN | 6 | 4 |
| WARN de riesgo medio o alto | No informado | 3 |
| `X-Content-Type-Options` | ×12 | ×1 |
| `CSP Header Not Set` | ×1 | — |
| `CSP: Failure to Define Directive with No Fallback` | ×8 | — |
| `Permissions Policy Header Not Set` | ×11 | — |
| `Cross-Origin-Resource-Policy Missing` | ×9 | — |
| `Absence of Anti-CSRF Tokens` | ×2 | ×2 |
| `CSP: script-src unsafe-inline` | — | ×8 |
| `Cross-Origin-Embedder-Policy Missing` | — | ×7 |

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
- **`X-Content-Type-Options`:** el único caso restante sin `nosniff` corresponde a un recurso estático del
  servidor de desarrollo. En la plataforma lo agrega el CDN; queda pendiente verificar la cabecera en staging.

## Cierre de fase

Corre el baseline en el entorno local sintético del candidato y registra fecha, commit, rutas cubiertas, imagen
(digest si está disponible), código de salida y resultados. Cada corrida guarda `report.html`, `report.json` y
`http-status.txt` (códigos observados por ZAP) en `zap-report/`, ignorado por Git. No subas artefactos que puedan
contener cabeceras o datos sensibles.

Triagea las alertas bajas e informativas; corrige o justifica con evidencia las medias y altas y repite la prueba.
No des por cumplido el gate con un reporte fallido, faltante o sin páginas rastreadas. Un baseline aprobado
solo indica que no se observaron alertas medias ni altas en el tráfico cubierto; conserva las pruebas de
roles y RLS y la revisión manual como evidencia separada.

## Evidencia de staging

**Baseline de staging pendiente.** Ejecuta el [baseline remoto](#baseline-contra-staging) solo contra el origen
aprobado de staging. No uses un reporte local como evidencia de staging. Consulta la
[guía de staging](configuracion-staging.md#ejecutar-las-pruebas-de-staging).

Registra aquí fecha UTC, commit, origen, rutas públicas cubiertas, imagen y digest, código de salida, conteo de
alertas por riesgo y su revisión. Archiva `report.html`, `report.json` y los estados en `http-status.txt` en
el espacio privado del equipo, depurados de secretos. Agrega el enlace y el veredicto, no los archivos, a este
registro. Exige cobertura HTTP 200 en el origen aprobado y cero alertas medias o altas para declarar el gate.

Para respaldar la evidencia operativa de los SLA, conserva también el resultado de CP-16, las pruebas de roles
/RLS (incluida la asignación de tripulación para SLA-02) y la revisión de que la exportación agregada de SLA-03
no identifique a nadie. Registra la autorización de acceso al artefacto y el resultado del checksum del ensayo
CP-15 para SLA-01, sin adjuntar dumps ni claves. Vincula los resúmenes de
[rendimiento y continuidad](rendimiento.md#archivo-de-evidencia-de-staging).
