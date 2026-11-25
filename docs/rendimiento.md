# Rendimiento de bandeja y detalle — KIN-031 (#37)

CP-14 / KPI-S2 (RNF-04, RNF-08). **No ejecutes k6 con datos reales.** Usa el modo `produccion` solo con
la autorización expresa del dueño. Una corrida local comprueba el escenario, no el rendimiento del despliegue.

## Preparar el entorno local

1. Instala el binario de [k6](https://grafana.com/docs/k6/latest/set-up/install-k6/) en tu `PATH` y comprueba
   `k6 version`. Por ejemplo, en macOS: `brew install k6`. No se instala con pnpm.
2. Usa un stack local aislado. Sigue los pasos del [README](../README.md#entorno-local) para iniciar Supabase,
   aplicar las migraciones, ejecutar `pnpm db:seed` y arrancar Astro con `pnpm dev`. Para esta prueba deben verse
   exactamente las 200 solicitudes de KIN-006: usa una base sin solicitudes de otras pruebas ni de la demo.
   `pnpm db:seed` emplea la semilla fija `20260302`. No borres filas ni resetees una base compartida.
3. Inicia sesión en `http://localhost:4321/login` como **operadora sintética activa**. Si falta la cuenta, el
   responsable del entorno debe aprovisionarla en Auth y vincularla a su fila `usuario`, según la
   [configuración de Auth](configuracion-supabase.md#configuración-de-auth-kin-003). El seed de casos no crea
   credenciales de login. Solo `operadora` puede ver los datos del detalle usado en la prueba.
4. Abre la consola y, en DevTools → **Red**, recarga y elige una petición autenticada al mismo origen (por ejemplo,
   `GET /consola`). Copia solo el **valor** de la cabecera de solicitud `Cookie`, sin el prefijo `Cookie:` y con
   todos los fragmentos de la cookie de sesión tal como se enviaron. No copies `Set-Cookie`, exportes HAR ni pegues
   el valor en el repo, en logs o en el historial de comandos. Usa una sesión recién iniciada; los 50 VUs comparten
   esa sesión y la prueba no mide login ni renovación de JWT.

En Bash, desde la raíz del repositorio:

```bash
read -r -s -p 'Cookie de sesión: ' K6_COOKIE
printf '\n'
export K6_COOKIE
pnpm test:k6
unset K6_COOKIE
```

Cierra la sesión al terminar. Para un puerto local distinto, configura `K6_BASE_URL` con el origen de loopback
correspondiente. El predeterminado es `http://localhost:4321`.

## Qué mide la corrida

- 50 VUs constantes durante 10 min. Cada iteración consulta `GET /api/bandeja?propietario=todas&pagina=N` y luego
  `GET /consola/solicitudes/:id`, la vista SSR real (no hay GET de detalle en `/api/solicitudes/:id`). Hay una pausa
  de 1 s al final de cada iteración. No se mide renderizado en navegador, tráfico Realtime ni escritura.
- Se recorren los casos en el orden de la bandeja. El runner obtiene UUID y folio del mismo generador que usa el
  seed. El escenario coteja el total, la página y sus filas; si la página no coincide, no pide el detalle.
  En el detalle comprueba el folio y detecta el aviso de error SSR aunque llegue un HTTP 200.
- Umbrales globales en k6: `http_req_duration: p(95)<2000` (ms) y `http_req_failed: rate==0`. No se siguen
  redirecciones y solo 200 cuenta como éxito HTTP. También se exige 100 % de checks válidos y al menos
  200 iteraciones completas para cubrir el fixture. Un umbral incumplido hace fallar `pnpm test:k6`.
- Una sesión vencida, un rol distinto o un fixture incompleto invalidan la corrida. Los casos de rechazo se
  verifican por separado, no dentro de la carga que exige cero fallos. No hay rollback de escrituras que medir.

## Staging (pendiente de KIN-034)

1. Usa el [despliegue de `develop`](configuracion-staging.md) con su origen HTTPS exclusivo y una base
   aislada. Vercel debe servir el SSR compilado con `pnpm build`, no el servidor de desarrollo. Verifica que
   el checkout del runner coincida con el commit desplegado. **No apuntes el modo `staging` a producción.**
2. Requiere los 200 casos de KIN-006 (semilla `20260302`) y una cuenta `operadora` sintética activa. La carga
   remota del fixture está pendiente: `pnpm db:seed` solo acepta Supabase local. No cambies esa protección.
3. Inicia sesión en `/login` del origen de staging. Copia el valor completo de la cabecera de solicitud `Cookie`
   de una petición autenticada en ese origen, como en la preparación local. Usa la misma cookie de esa sesión
   fresca para los 50 VUs; no reutilices la cookie de dev ni la guardes en el reporte.
4. En Bash, desde la raíz del repo, sustituye el origen de ejemplo por el de staging aprobado y ejecuta:

   ```bash
   read -r -s -p 'Cookie de staging: ' K6_COOKIE
   printf '\n'
   export K6_COOKIE
   unset K6_BASE_URL
   K6_ENV=staging K6_STAGING_ORIGIN=https://staging.example.invalid pnpm test:k6
   unset K6_COOKIE
   ```

5. Conserva el escenario de 50 VUs durante 10 min y todos los umbrales descritos arriba, incluido `p(95)<2000` ms.
   Cierra la sesión y registra el reporte, el código de salida, el commit, la semilla, el origen y el entorno
   sin secretos. El runner no puede certificar que el origen HTTPS sea de staging: compruébalo antes de correr.

## Producción (solo con autorización del dueño)

**Pide autorización expresa del dueño antes de cada corrida.** Los 50 VUs durante 10 min generan carga real
sobre el despliegue, aunque los datos sean sintéticos. Pueden afectar la disponibilidad y agotar las cuotas
del plan gratuito. Acuerda una ventana con el dueño y detén la corrida si afecta al servicio.

1. Verifica que el origen sea el despliegue autorizado, que solo contenga los 200 casos sintéticos de KIN-006
   y que puedas iniciar sesión como `operadora` sintética activa. Verifica el commit desplegado. No uses el seed
   local contra producción ni reutilices una cookie de otro entorno.
2. Inicia sesión en el origen autorizado y copia el valor de `Cookie` como en la preparación local. Desde la raíz
   del repo, en Bash, ejecuta:

   ```bash
   read -r -s -p 'Cookie de producción: ' K6_COOKIE
   printf '\n'
   export K6_COOKIE
   K6_ENV=produccion K6_PRODUCCION_ORIGIN=https://kintumed.vercel.app K6_PERMITIR_PRODUCCION=si pnpm test:k6
   printf 'Código de salida: %s\n' "$?"
   unset K6_COOKIE
   ```

3. `K6_PRODUCCION_ORIGIN` debe contener solo el origen HTTPS, sin credenciales, ruta, query ni fragmento.
   Además, el permiso debe ser exactamente `K6_PERMITIR_PRODUCCION=si`. Cierra la sesión al terminar. Guarda
   el resumen sin secretos y el código de salida de k6. El resumen incluye `Ambiente: produccion` y el origen
   medido; los umbrales son los mismos que en local y staging.

## Resultados en producción

- Origen: <https://kintumed.vercel.app>, plan gratuito.
- Escenario del Informe 2 (KIN-031): 50 VUs constantes durante 10 min por corrida; API de bandeja y detalle SSR.
- Commit medido: sin confirmar para ambas corridas; el commit local de k6 no acredita el commit desplegado.
- Comando, con la sesión preparada según el procedimiento de producción anterior:

  ```bash
  K6_ENV=produccion K6_PRODUCCION_ORIGIN=https://kintumed.vercel.app K6_PERMITIR_PRODUCCION=si pnpm test:k6
  ```

| Corrida | p95 | Fallos HTTP | Checks válidos | Peticiones | Iteraciones |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1 (2026-11-25 04:15 UTC) | **995,5 ms** | 0,0216 % | 99,978 % | 23.145 | 11.575 |
| 2 | **920,0 ms** | 0,0390 % | 99,961 % | 23.095 | 11.552 |

### Veredicto por umbral

- **Latencia p95: cumple** en ambas corridas (920–996 ms frente al límite de 2.000 ms).
- **Tasa de fallos HTTP: no cumple** (0,02–0,04 % frente a 0 %).
- **Checks: no cumple** (99,978 % y 99,961 % frente a 100 %), por los mismos cortes de conexión.

La prueba de carga no acredita todos los umbrales. [Lighthouse](#lighthouse-rnf-08) sí quedó 100 % acreditado.

### Análisis de los fallos

Todos los fallos fueron `EOF` en ráfagas sobre `GET /api/bandeja`: 5 de 23.145 peticiones en la primera corrida
y 9 de 23.095 en la segunda. Los logs del edge no mostraron errores de aplicación y el p95 se mantuvo holgadamente
por debajo del umbral. Los cortes son compatibles con reciclaje de instancias o cortes del pooler; no se confirmó
cuál de los dos ocurrió. La evidencia apunta a la plataforma, no a una regresión del código.

El 0 % es exigible a la plataforma de extremo a extremo, pero con 50 VUs en el plan gratuito no se ha demostrado
que sea alcanzable de forma sostenida.

### Recomendaciones

1. Repetir el mismo escenario en el plan Pro para descartar que el límite de concurrencia del plan gratuito
   explique las ráfagas.
2. Como alternativa, documentar un umbral de fallos HTTP de ≤ 0,05 % como SLA del piloto, sujeto a decisión
   del dueño. Hasta que lo apruebe, sigue vigente el 0 %.
3. Si se busca un 0 % de fallos percibidos, usar reintentos acotados en el cliente ante cortes transitorios,
   solo para lecturas GET idempotentes. Esto no elimina los fallos de plataforma ni cambia la medición sin reintentos.

### Contraste con desarrollo

En la medición previa de desarrollo, el p95 fue de 2.239,8 ms y el LCP de Lighthouse fue de 12,6 s.
El p95 de producción fue unas **2,3 veces menor** que el de desarrollo.

#### Diagnóstico previo del plan de ejecución

```sql
EXPLAIN (ANALYZE, BUFFERS)
SELECT id, folio FROM solicitud_traslado ORDER BY recibida_en, id LIMIT 20;
```

El plan usó `Seq Scan` y un ordenamiento `top-N heapsort` sobre 200 filas, con 22 buffers y un tiempo de ejecución
(`Execution Time`) de **0,158 ms**. A este volumen, la consulta de orden global en Postgres no explica la latencia.
El diagnóstico apunta al SSR de desarrollo, que incluye compilación y transformaciones bajo demanda; el plan no
mide el resto de las consultas ni el SSR por separado. El índice compuesto de D-66 sigue diferido hasta contar con
volumen real o una medición en staging que justifique reevaluarlo.

## Plantilla de reporte

Al finalizar, k6 imprime un bloque Markdown con fecha UTC, ambiente, semilla, commit (de
`git rev-parse --short HEAD`, si está disponible) y métricas, incluso si incumple umbrales. En modo
`produccion` también imprime el origen medido. Copia solo ese bloque bajo esta sección y añade el contexto
de la corrida. No se sobrescribe este archivo ni se guardan cookies.

### Corrida KIN-031 · AAAA-MM-DDTHH:mm:ss.sssZ

- Ambiente: `<local, staging o produccion>`
- Semilla KIN-006: `20260302` (200 solicitudes)
- Commit: `<hash corto; anotar si el árbol tenía cambios>`
- Escenario: 50 VUs constantes, 10 min; bandeja y detalle SSR.
- Comando y origen sin secretos: `<comando y destino>`
- Tipo de verificación: `<corrida HTTP real / validación estática o con mocks>`
- Entorno: `<versión k6, PostgreSQL/Supabase, máquina generadora y región si corresponde>`
- Evidencia sin secretos: `<ubicación de logs y código de salida>`

| Métrica | Umbral | Resultado | Evaluación |
| --- | --- | ---: | --- |
| Duración HTTP p95 | < 2000 ms | — | No medido |
| Fallos HTTP | = 0 % | — | No medido |
| Checks válidos | = 100 % | — | No medido |
| Peticiones HTTP | > 0 | — | No medido |
| Iteraciones completas | ≥ 200 | — | No medido |

### Validación sin k6

```bash
node --check scripts/k6/bandeja.js
node --check scripts/k6/contrato.js
node --check scripts/k6/correr.mjs
node --check scripts/k6/destino.mjs
pnpm check
pnpm lint
pnpm test
```

`node --check` parsea los módulos ESM pero no resuelve `k6/*` ni conecta con el servidor. Las pruebas unitarias
cubren el destino, las comprobaciones de respuesta y el resumen; no producen métricas del KPI.

## Lighthouse (RNF-08)

Lighthouse mide la página navegada en Chrome headless, con el perfil móvil predeterminado y sin sesión previa.
No reemplaza la prueba de carga k6 ni una verificación manual de accesibilidad. Mide una URL por corrida;
comprueba en el reporte que la URL final sea la página esperada y no una redirección o pantalla de error.

1. Mide una ruta pública sin incluir secretos en la URL. Para medir en local, arranca el servidor según el
   [README](../README.md#entorno-local), con datos sintéticos. Indica en el reporte el entorno y si usaste el
   servidor de desarrollo o un build de producción.
2. Usa el Chromium ya instalado por Playwright. Si aún no lo tienes, instálalo con
   `pnpm exec playwright install chromium`. El runner usa la ruta de Playwright mediante `CHROME_PATH`,
   respeta un `CHROME_PATH` válido si ya lo definiste y no descarga un navegador al ejecutarse.
3. Desde la raíz del repo, ejecuta `pnpm test:lighthouse` (`http://127.0.0.1:4321`) o pasa una URL explícita, por
   ejemplo `pnpm test:lighthouse http://127.0.0.1:4321/login`. Usa `pnpm test:lighthouse --help` para ver el uso.

| Métrica | Presupuesto |
| --- | ---: |
| Rendimiento (`performance`) | ≥ 0,85 |
| Accesibilidad (`accessibility`) | ≥ 0,95 |
| Buenas prácticas (`best-practices`) | ≥ 0,90 |
| LCP (Largest Contentful Paint) | ≤ 2500 ms |
| CLS (Cumulative Layout Shift) | ≤ 0,1 |
| TBT (Total Blocking Time) | ≤ 300 ms |

La tabla de salida muestra cada valor y su umbral. Los puntajes van de 0 a 1 y se comparan sin redondear.
El código 0 requiere que las seis métricas estén disponibles y cumplan; un umbral incumplido o un error de
medición devuelve un código distinto de cero. Si se generaron reportes, abre el HTML para revisar las auditorías
que explican el resultado; el JSON conserva el valor numérico. Ambos quedan en un subdirectorio por corrida
de `lighthouse-report/` (ignorado por Git). Registra fecha, commit, URL sin secretos y entorno al comparar mediciones.

### Resultados en desarrollo

Dos corridas de Lighthouse contra `/login` en el servidor de desarrollo, no contra un build de producción.

| Métrica | Umbral | Resultado de las dos corridas | Evaluación en desarrollo |
| --- | ---: | ---: | --- |
| Rendimiento (`performance`) | ≥ 0,85 | 0,75 | No cumple |
| Accesibilidad (`accessibility`) | ≥ 0,95 | 1,0 | Cumple |
| Buenas prácticas (`best-practices`) | ≥ 0,90 | 1,0 | Cumple |
| CLS | ≤ 0,1 | 0 | Cumple |
| TBT | ≤ 300 ms | 56–60 ms | Cumple |
| LCP | ≤ 2,5 s | 12,6–12,7 s | No cumple |

El LCP alto apunta al coste del SSR de desarrollo, la compilación bajo demanda y la recarga en caliente (HMR),
no a la base de datos. Lighthouse mide la navegación completa: estas corridas no aíslan el coste de cada capa.

Estas corridas se conservan como referencia del entorno local. La medición en producción las superó en
rendimiento y LCP y es la que acredita los presupuestos de Lighthouse para `/login`.

### Resultados en producción

- Fecha: 2026-11-25.
- URL: <https://kintumed.vercel.app/login>.
- Lighthouse: Chromium, perfil predeterminado.

| Métrica | Umbral | Resultado | Evaluación |
| --- | ---: | ---: | --- |
| Rendimiento (`performance`) | ≥ 0,85 | 1,00 | Cumple |
| Accesibilidad (`accessibility`) | ≥ 0,95 | 1,00 | Cumple |
| Buenas prácticas (`best-practices`) | ≥ 0,90 | 0,92 | Cumple |
| LCP | ≤ 2.500 ms | 1.608,5 ms | Cumple |
| CLS | ≤ 0,1 | 0 | Cumple |
| TBT | ≤ 300 ms | 0 ms | Cumple |

**Los seis presupuestos de Lighthouse están acreditados en producción para `/login`.** El incumplimiento de
rendimiento y LCP se observó en el servidor de desarrollo, no en el despliegue de producción.

Para reproducir la medición desde la raíz del repositorio:

```bash
pnpm test:lighthouse https://kintumed.vercel.app/login
```

## Archivo de evidencia de staging

Conserva los archivos depurados en el espacio privado del equipo. Agrega aquí el resumen, el veredicto y el
vínculo a los archivos; incluye fecha UTC, commit desplegado, origen sin parámetros, entorno y código de salida.

- **k6 (CP-14 / KPI-S2):** guarda el resumen Markdown de k6 (semilla, escenario, p95, errores, checks e
  iteraciones) y la salida depurada. Exige `p(95)<2000` ms, cero errores HTTP y el resto de los umbrales.
- **Lighthouse (RNF-08):** guarda `report.html` y `report.json` de ambas corridas en `lighthouse-report/` y
  archívalos fuera de Git. Registra las seis métricas, sus presupuestos, la URL final y la versión de Chromium.
- **SLA-01:** conserva el reporte mensual del monitor de 5 min (≥ 99,0 %), las marcas de tiempo del ensayo de
  frescura de bandeja (≤ 5 s) y el registro CP-15 de restauración (< 4 h, checksum y conteos coincidentes).
- **SLA-02:** conserva el ensayo sin conexión y reconexión (CP-08/CP-09): eventos generados, sincronizados y
  duplicados, y tiempos desde la reconexión. Exige 100 % sincronizado, cero duplicados y ≤ 60 s.
- **SLA-03:** conserva el período, fecha de cierre, `exportacion_estadistica.generado_en`, cálculo de días
  hábiles y evidencia de la exportación agregada, sin datos identificables. Exige ≤ 1 día hábil.

Registra el baseline pasivo y las verificaciones de roles y RLS en [seguridad](seguridad.md#evidencia-de-staging),
por separado. Los presupuestos de Lighthouse y el KPI-S2 no sustituyen las mediciones operativas de los SLA.
