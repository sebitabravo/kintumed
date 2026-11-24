# Rendimiento de bandeja y detalle — KIN-031 (#37)

CP-14 / KPI-S2 (RNF-04, RNF-08). **No ejecutar contra producción ni con datos reales.**
Una corrida en el equipo local comprueba el escenario; no permite extrapolar el rendimiento de staging.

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

Antes de correr: aprovisionar un origen HTTPS exclusivo y una base de staging aislada, cargar los mismos 200 casos
con un procedimiento aprobado para ese ambiente y habilitar una cuenta `operadora` sintética. `pnpm db:seed` solo
acepta el Supabase local; no cambies esa protección ni lo apuntes a una base remota.

Verifica que el origen y su base sean de staging, que el checkout coincida con el commit desplegado y que ningún
tráfico vaya a producción. Con `K6_COOKIE` de esa sesión, ejecuta:

```bash
K6_ENV=staging K6_STAGING_ORIGIN=https://staging.example.invalid pnpm test:k6
```

Sustituye el origen de ejemplo por el aprobado. `K6_BASE_URL` es solo para local; el script no puede certificar
que un origen HTTPS indicado por el operador sea staging. Registra las condiciones del entorno y el resultado
sin usar una corrida local como evidencia del KPI en staging.

## Plantilla de reporte

Al finalizar, k6 imprime un bloque Markdown con fecha UTC, ambiente, semilla, commit (de
`git rev-parse --short HEAD`, si está disponible) y métricas, incluso si incumple umbrales. Copia solo ese bloque
bajo esta sección y añade el contexto de la corrida. No se sobrescribe este archivo ni se guardan cookies.

### Corrida KIN-031 · AAAA-MM-DDTHH:mm:ss.sssZ

- Ambiente: `<local o staging>`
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
