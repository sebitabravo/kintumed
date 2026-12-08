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

## Staging (descartado por D-124)

No hay staging activo ni destino remoto autorizado para esta prueba. No ejecutes `K6_ENV=staging` ni uses
producción como sustituto. KIN-031 cubre carga constante de 50 VUs durante 10 min sobre bandeja y detalle SSR;
no incluye rampa de estrés ni `POST /api/sync`. Una prueba remota futura requiere una nueva decisión escrita y un
destino aislado aprobado.

## Prueba de estrés de `/api/sync`

[`scripts/k6/sync.js`](../scripts/k6/sync.js) aumenta de 1 a 150 VUs y aborta tras detectar una respuesta HTTP o un
cuerpo inesperado. Reconoce como controlados solo HTTP 429/503 con JSON de error, mide esos rechazos por separado y
al terminar reenvía el mismo lote hasta obtener una respuesta completa. El replay debe devolver cada UUID una vez,
con estado `aceptado` o `duplicado`; `en_revision`, cualquier evento faltante o duplicado hace fallar la prueba. La
respuesta completa prueba que Auth/Postgres aceptó o ya tenía los UUID del fixture. El escenario estresa el replay
idempotente de un lote y no mide el caudal de escrituras con UUID únicos. Es una rampa con límite de
seguridad; si no llega a fallar, el reporte dice que no observó saturación hasta el tope de 150 VUs.

El runner admite solo eventos `hito_*` sin texto libre ni propiedades adicionales, de una cuenta por lote y entre 1
y 50 eventos. `K6_HITO_ORDEN` recibe el mapa JSON de `codigo` a `orden` obtenido del catálogo `tipo_hito` actual;
el preflight verifica que la fixture siga ese orden por atención. Use hitos de atenciones y una cuenta de tripulación
sintéticas. Cada primera aceptación puede registrar esos hitos en la base local; los reintentos repiten los mismos
UUID y ejercitan la idempotencia. El preflight no consulta el estado de la atención ni sus hitos previos. La RPC del
servidor valida el siguiente hito dentro de la transacción y rechaza el lote completo si no corresponde. Antes de
medir, elija una secuencia que continúe los hitos ya registrados; un rechazo invalida la corrida y no mide carga.
El runner no fija el orden del catálogo en código.
Nunca ejecute con filas reales, con un origen compartido ni con datos del HHHA. El primer intento del 7-dic en un
Supabase temporal aislado no envió tráfico: se aplazó mientras otra renderización local superaba 300 % de CPU y,
después, el SMTP del proyecto temporal no pudo enlazar `54324`, ocupado por el stack local original. Más tarde se
preparó una cuenta de tripulación sintética en la base local autorizada y se completó la corrida siguiente.

### Corrida local · 2026-12-08T02:32:26.716Z

- Ambiente: `local`; Astro de desarrollo en `http://127.0.0.1:4331`; Supabase local en `127.0.0.1:54322`.
- Commit: `e8f91e2`. Durante la ejecución existió un runner Playwright temporal sin seguimiento, retirado al terminar.
- Entorno generador: k6 `v2.4.0`, macOS `darwin/arm64`; sesión y datos solo sintéticos.
- Fixture: un `hito_transporte` válido después del hito 3 de una atención sintética en curso; 5.577 peticiones
  repitieron el mismo UUID para probar la idempotencia. La RPC aceptó el evento y el replay final recuperó el lote.
- Verificación posterior en la base: un evento y un hito `transporte` para la cuenta de prueba; la asignación se
  quitó y la cuenta quedó inactiva. El evento y la cuenta permanecen en la base local por la política append-only.
- Resultado: p95 HTTP `1.965,35 ms`; rechazos controlados `0 %`; respuestas inesperadas `0 %`; lote final recuperado
  `100 %`; fallos HTTP `0 %`.
- Saturación: no observada hasta el límite de 150 VUs. Esta corrida de desarrollo local no acredita rendimiento,
  capacidad ni SLA de producción; el escenario tampoco mide escrituras con UUID únicos.
- Ejecución: `pnpm exec playwright test tests/e2e/k6-sync-local.temp.spec.ts --project chromium`; el spec temporal
  automatizó el login y ejecutó `node scripts/k6/correr-sync.mjs`. No se guardaron cookies ni logs con credenciales.

Con Astro y Supabase local listos, recupere del DevTools una petición **POST `/api/sync` de una corrida sintética** y
copie únicamente su lote JSON de `eventos`; no exporte HAR. El validador rechazará controles, entregas u otros eventos
que puedan llevar texto libre.

```bash
read -r -s -p 'Cookie de tripulación sintética: ' K6_COOKIE
printf '\n'
read -r -p 'Mapa JSON vigente de codigo a orden en tipo_hito: ' K6_HITO_ORDEN
read -r -s -p 'Lote JSON sintético de eventos hito: ' K6_SYNC_FIXTURE
printf '\n'
export K6_COOKIE K6_HITO_ORDEN K6_SYNC_FIXTURE
pnpm test:k6:sync
unset K6_COOKIE K6_HITO_ORDEN K6_SYNC_FIXTURE
```

El runner usa loopback por defecto, no imprime la cookie ni el fixture y evita pasar credenciales ajenas al proceso
de k6. `K6_ENV=staging` se rechaza de acuerdo con D-124. El modo producción conserva el opt-in explícito y solo se
usa por decisión del dueño para una ventana acordada; la corrida anterior fue exclusivamente local.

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
   medido; los umbrales son los mismos que en local y en un eventual destino aislado autorizado.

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
2. Como alternativa, documentar un umbral de fallos HTTP de ≤ 0,05 % como SLA del piloto: el dueño aprobó ese SLA
   para el piloto en KIN-031 (D-123). Para producción clínica o plan Pro sigue recomendándose validar el 0 %.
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
volumen real o una medición autorizada que justifique reevaluarlo.

## Plantilla de reporte

Al finalizar, k6 imprime un bloque Markdown con fecha UTC, ambiente, semilla, commit (de
`git rev-parse --short HEAD`, si está disponible) y métricas, incluso si incumple umbrales. En modo
`produccion` también imprime el origen medido. Copia solo ese bloque bajo esta sección y añade el contexto
de la corrida. No se sobrescribe este archivo ni se guardan cookies.

### Corrida KIN-031 · AAAA-MM-DDTHH:mm:ss.sssZ

- Ambiente: `<local, produccion autorizada o destino aislado autorizado>`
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
node --check scripts/k6/sync.js
node --check scripts/k6/sync-contrato.mjs
node --check scripts/k6/sync-fixture.mjs
node --check scripts/k6/correr-sync.mjs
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

No hay evidencia de staging: D-124 descartó ese entorno. No uses esta sección como registro de una corrida.
Si una nueva decisión autoriza un destino aislado, archiva fuera de Git los reportes depurados, fecha UTC, commit,
origen, entorno y código de salida; nunca guardes cookies ni datos reales.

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

Registra un eventual baseline remoto y las verificaciones de roles y RLS en [seguridad](seguridad.md#evidencia-remota),
por separado. Los presupuestos de Lighthouse y el KPI-S2 no sustituyen las mediciones operativas de los SLA.
