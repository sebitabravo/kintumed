# TODO de la IA

Estado al 8-dic-2026. La lista de pendientes y bloqueos distingue los que requieren operación o decisión humana.
El historial de decisiones está en
[decisiones](decisiones.md); el de cada issue, en sus comentarios y PR.

## Registro sin issue asociado (4-dic-2026)

No se encontró un issue abierto para los hallazgos de esta auditoría defensiva. No se creó uno.
Se limitó a 16 KiB el cuerpo del endpoint de login y se fijaron versiones corregidas de dependencias transitivas
vulnerables. `pnpm audit`, las 2.016 pruebas unitarias, Semgrep, Gitleaks, `pnpm check`, `pnpm lint` y `pnpm build`
pasaron. No se verificaron Postgres/RLS ni E2E porque Docker/OrbStack no estaba disponible; tampoco se probó ni
desplegó producción.

Con OrbStack disponible se completaron las pruebas adversariales en la base local
([seguridad](seguridad.md#pruebas-adversariales)). Se corrigieron los hallazgos y se dejaron como riesgo residual
los que no se corrigen, con su motivo. El dueño reportó aplicar `00064` a `00070` en producción el 5-dic-2026,
una por una y con respaldo previo. El historial de `supabase_migrations` solo registra desde `00061`, así que no
se usa `supabase migration up` contra producción porque reintentaría las anteriores.

El 5-dic-2026 producción estaba caída: Supabase había pausado el proyecto por 7 días sin actividad. El cron
`/api/cron/keep-alive` respondía 401 porque Vercel no tenía `CRON_SECRET`. El dueño agregó la variable en
Production y redesplegó.

## Registro sin issue asociado (8-dic-2026)

No había issue abierto para el fallo del aplicador de esquema; no se creó uno. `psql --command` enviaba
`:'mig_version'` y `:'mig_name'` literalmente, por lo que la primera consulta de historial fallaba antes de ejecutar
migraciones Supabase. Se corrigió el uso de variables psql por entrada `--file=-` y se añadió una regresión al
verificador local. En el intento de despliegue de esquema, Drizzle `0025`–`0027` sí se aplicó; ningún archivo de
`supabase/migrations/` se ejecutó antes de la detención.

Al reanudar el despliegue, el historial remoto comenzaba en `00061`, aunque el catálogo ya contenía las políticas,
funciones y RLS de la línea base anterior. Reejecutar `00001` chocaría con políticas existentes. El aplicador ahora
falla si detecta ese prefijo incompleto y solo permite adoptar `00001`–`00060` como historial aplicado cuando la
secuencia `00061` en adelante es continua, los nombres coinciden con los archivos y se verifican las señales del
esquema. Esa adopción registra metadatos y no vuelve a ejecutar el SQL histórico. En la primera reanudación,
`00072` quedó aplicada, pero el cliente PostgreSQL consumió la entrada del bucle y dejó `00073`–`00076` pendientes.
El aplicador ahora aísla stdin y recorre una lista ordenada en memoria para que una migración no interrumpa las
siguientes. El 8-dic se reanudó con el aplicador: Drizzle `0025`–`0027` y Supabase `00073`–`00076` quedaron
aplicadas en `kintumed-prod`. No se volvió a cargar la semilla. La comprobación final confirmó 35 tablas y
las tablas requeridas; RLS quedó habilitada y forzada en todas las tablas de `public`.
No se recibió el destinatario público age y no se generó un respaldo cifrado antes de esta aplicación. El despliegue
no acredita un punto de restauración previo ni CP-15; sigue pendiente preparar y verificar respaldo/restauración según
el runbook.

El commit `d4e1e9b` se desplegó a Production con Vercel CLI; el alias sirve esa versión. `/api/health`
respondió `ok` en tres consultas directas y `/estado` mostró base y Auth operativas. En el navegador integrado se
probaron las diez cuentas demo proporcionadas: nueve llegaron a sus paneles por rol; la cuenta `admin` llegó al
requisito de MFA y quedó bloqueada hasta enrolar TOTP. Como tripulación, el acceso a `/admin/usuarios` volvió a la
PWA. La validación del formulario rechazó los campos obligatorios vacíos. Cerré la última sesión con la
cola vacía. No se crearon ni cambiaron solicitudes, FATs o hitos de viaje. Es una prueba manual, no el smoke
automatizado `pnpm test:smoke`.

En la revisión de Settings de Supabase se observó SSL entrante habilitado y acceso de base permitido desde cualquier
IP. No se cambió el firewall. Sigue pendiente que el dueño evalúe una lista de IP segura para el despliegue. Las
credenciales compartidas en el chat requieren rotación coordinada fuera del repositorio y actualización en Vercel.

## Revisión de defensa (6–7-dic-2026)

Este apartado conserva el corte histórico del 6–7-dic. Los PR #194–#196 integraron cambios posteriores a `develop`;
la verificación de Production vigente queda registrada arriba.

- El PR #184 está integrado en `develop`. La rama local `feat/defense-candidate` contiene cambios adicionales de
  cierre documentados en [defensa](defensa.md), [acta G6](operacion/acta-g6-2026-12-06.md) y
  [fe de erratas](fe-de-erratas-informe-2.md); aún no tiene PR.
- La rama se basa en `origin/develop` (`2451c60`). Al cierre documental previo acumulaba 35 commits; el registro de
  la corrida local de estrés se agregó después. Se conserva como candidata local; no hay PR. Los snapshots
  `drizzle/meta/0025_snapshot.json` y `0026_snapshot.json` agregan 3.558 y 3.565 líneas; las migraciones Supabase
  `00073` y `00074` suman 460 y no se separan sin romper la transición. La cadena a `develop` requiere cortes pequeños
  y una excepción explícita `size:exception` para esas unidades.
  Cualquier PR debe citar el issue o decisión aplicable según `AGENTS.md`; no se creó un issue nuevo.
- En una segunda revisión de seguridad se fijó el callback de recuperación a los orígenes autorizados, se reforzó
  la comparación de origen con esquema y puerto, y se corrigió el estado parcial del cambio de clave para borrar
  el sello y solicitar revocación global aun si falla metadatos o auditoría. Se añadieron regresiones.
- El smoke de Vercel ahora exige el SHA completo del despliegue para checkout; se verificó con `actionlint`. El
  procedimiento manual de respaldo ahora cifra con age, usa el checksum `.dump.age.sha256` y respeta el prechequeo
  local de Docker. La fe de erratas y la matriz de compatibilidad se actualizaron al 7-dic.
- En el cierre final, `pnpm check` terminó con 0 errores, 0 advertencias y 2 hints; `pnpm lint`, `pnpm build` y
  `pnpm test` pasaron. La suite unitaria final pasó 250 archivos y 2.586 pruebas.
- `pnpm test:integration` pasó 67 archivos y 1.039 pruebas en el volumen local `127.0.0.1:54322`, reconstruido el
  7-dic con autorización del dueño según `docs/configuracion-supabase.md`. Se aplicaron Drizzle `0025`–`0026` y
  Supabase `00001`–`00075`; no se tocó producción. La corrida previa en el Supabase aislado (`127.0.0.1:55322`)
  también pasó. Se conservaron cuatro capturas sintéticas CP-05 en la carpeta local ignorada
  `odd/evidence/kin-015/cp05-2026-12-07/`.
- La corrida E2E completa de cierre del 7-dic pasó 643 pruebas y omitió una (CP-05, por faltar
  `E2E_TRIPULACION_CLAVE`); no hubo fallos en 31,7 min. CP-05 pasó 1/1 por separado con una cuenta sintética local.
  En una revalidación seleccionada anterior, `bandeja`, `cierre` y matriz de roles pasaron 461/462; el `page.goto`
  fallido de cierre pasó al repetirlo aislado (1/1). No se alteraron timeouts ni asserts. La ruta de recuperación
  pasó 2/2 checks E2E de accesibilidad (Chromium y 360 px).
- `pnpm test:smoke` pasó 1/1 en una corrida local anterior. Al repetirlo en el cierre final, Playwright se detuvo
  antes del login porque el entorno no tenía `SMOKE_CORREO` ni `SMOKE_CLAVE`; no se leyeron archivos `.env`. La cuenta
  sintética dedicada debe provisionarla el dueño según `docs/operacion/runbooks.md`. Ninguna corrida acredita el humo
  posdespliegue de producción.
- Una corrida E2E histórica registró además 639 aprobadas, 1 omitida, 1 falla por Auth 504 y 3 no ejecutadas; el caso
  de Auth pasó aislado. La integración histórica pasó 65 de 67 archivos y tuvo tres timeouts; luego los casos
  afectados pasaron aislados. Estos resultados se mantienen separados de la integración posterior de 1.039 pruebas
  y de la corrida E2E completa descrita arriba.
- `pnpm test:coverage` se repitió el 7-dic: 2.586 pruebas y `src/lib` con 97,71 % de líneas. La cobertura global fue
  96,75 % de líneas. `pnpm test:pwa-icons`
  pasó 7/7 el 6-dic. `pnpm test:sw-build` generó 49 recursos precacheados (248.724 bytes gzip) el 6-dic.
- El acta [G6](operacion/acta-g6-2026-12-06.md) separa la revisión de `da1244e`, las corridas históricas y la
  revalidación del candidato. El commit local final deja el worktree limpio; la rama sigue sin PR ni integración a
  `develop` y no acredita producción, uso con personas, compatibilidad física ni aprobación docente.
- Al corte del 7-dic faltaba evidencia de `00071`–`00075`, TOTP y humo en producción. El registro del 8-dic de arriba
  actualiza las migraciones y la prueba manual;
  la cuenta admin aún requiere enrolar TOTP y el smoke automatizado sigue pendiente.
- Un GET de solo lectura a `/api/health` respondió `estado: ok`, `base: ok` y `auth: ok` el 6-dic-2026. Es una sonda
  puntual; no acredita login, despliegue de esta rama, migraciones, TOTP ni el humo posdespliegue.
- La comparación ASVS reconoce el mapeo oficial v4.0.3↔5.0.0 y anota la discrepancia de 127/128 L1 entre el
  CSV v4.0.3 y la guía de migración de OWASP.
- La tendencia KPI ya se calcula comparando períodos. Hay runner k6 para estrés de `/api/sync`, con fixture limitada a
  hitos sin texto libre, replay idempotente y abort ante respuestas inesperadas. `en_revision` invalida el lote; el
  runner mide repetición del mismo UUID y no caudal de escrituras con UUID únicos. El preflight valida el orden
  entregado por `tipo_hito` para cada agregado, pero no consulta la atención ni su último hito; la RPC valida el
  siguiente hito contra la base en la transacción. Su regresión pasó en `pnpm test`. El primer intento de estrés
  del 7-dic no envió tráfico: un proceso local externo de renderización superaba 300 % de CPU y el SMTP del proyecto
  temporal no pudo enlazar `54324`. La corrida posterior en Supabase local terminó el 8-dic UTC: 5.577 peticiones,
  p95 1.965,35 ms, cero fallos HTTP y replay final 100 %; no observó saturación hasta 150 VUs. Ver el reporte y sus
  límites en `docs/rendimiento.md`.
  El humo local pasó en una corrida anterior; el humo automatizado de producción sigue sin ejecutarse. La prueba
  manual de acceso tras el despliegue consta en el registro del 8-dic. `K6_ENV=staging` se rechaza por D-124.
- `scripts/perf/bundle.mjs` midió el build local de `7a9577b`: 46 archivos JavaScript, 580.836 bytes en bruto y
  182.373 bytes gzip. No representa la descarga por pantalla ni producción; `docs/defensa.md` conserva la medición.
- La fe de erratas #27 y #30–31 deja pendientes el respaldo externo, monitor, métricas mensuales, capacidad, rollback
  en Vercel y prueba en Edge (Android se probó el 16-dic-2026). También siguen pendientes G0/G2, evaluación, minutas,
  socialización y consulta de PI, que requieren al equipo, docente, HHHA o dueño. No se creó un issue nuevo.
- D-137 implementa el registro diferido como marca de origen en papel en solicitud y evento. Conserva la hora de
  digitalización y no permite reconstruir horas o eventos anteriores. Drizzle `0026` y Supabase `00075` se aplicaron
  al stack local; la transacción revertida verificó la marca, auditoría e idempotencia. También se comprobó el
  conflicto al cambiar la marca y la hora del servidor. `registrar-solicitud.test.ts` pasó tanto en el proyecto
  aislado como en la corrida completa actual, después de reconstruir el volumen local porque la semilla anterior
  tenía eventos e hitos inmutables distintos del generador.
- El cruce del diagnóstico del 5-dic confirma que el candidato incluye el botón de reporte, la auditoría CU-10,
  borrador en `sessionStorage`, CP-01/06, CU-16, fecha/hora al abrir el alta y guía A4. `solicitante_cargo` y
  `dias_espera`, `edad` y `prevision` se capturan como opcionales; edad y previsión son solo valores sintéticos
  (D-135). `00073`–`00075` y `drizzle/0025`–`0026` están en el candidato; falta integrar el candidato y aplicar los
  cambios a producción por el procedimiento de despliegue. La base fija la hora definitiva al guardar.
  El candidato aún no se integra a `develop`.
- D-136 agrega recuperación por correo y notificaciones de cambio de contraseña/MFA, con plantillas locales y pruebas.
  La configuración SMTP, la allowlist del callback y la evidencia de entrega de producción pertenecen al dueño y no
  se han realizado. La suite unitaria completa y la integración tras la reconstrucción local pasaron; la ruta pasó
  la revisión E2E de accesibilidad en Chromium y 360 px y se inspeccionó visualmente a 390 × 844. La configuración
  SMTP de producción no se modificó.
- La sección 5 de `docs/defensa.md` contiene evidencia de PRs y reconoce que no hay minutas semanales ni rotación
  formal acreditadas. No se reconstruyen minutas retrospectivas.

## Pendientes de terceros

`KIN-038` (#44) sigue cerrado. El 7-dic se marcaron sus seis criterios y se completaron las secciones de verificación
y riesgos con evidencia de `docs/despliegue.md`, `README.md`, diagramas, matriz y pruebas. El desglose BPMN de SP 1.3,
SP 2.2 y SP 3.1 sigue sujeto a G2 (fila EC-10).

| Pendiente | Dueño | Qué falta |
|---|---|---|
| SUS (KIN-035, KIN-036) | Docente; unidad del HHHA si aplica | Aprobar el protocolo y la convocatoria. |
| Gate G0 (KIN-043) | HHHA | Autorizar por escrito la evaluación con funcionarios. |
| Claves 8 y 11 (KIN-042) | Operadora de la unidad | Confirmar significado y reglas de la 8 y nombre de la 11. |
| RFC-001 (KIN-041) | Docente y contraparte | Resolver el alcance y registrar la decisión. |
| Privacidad | HHHA/privacidad | Acordar finalidad, licitud, retención, RLS por unidad/asignación, MFA y auditoría. |
| Continuidad | HHHA/operación | Aprobar equipos, cifrado local, contingencia, RPO/RTO, TLS y restauración. |
| Capacidad y CI | Dueño y operación | Restituir Actions y acordar destino aislado; D-124 descartó staging. |
| Producción | Dueño | TOTP admin, smoke automático, allowlist Vercel y rotación de secretos compartidos. |
| Monitor SLA | Dueño del repositorio | Monitor de 5 min; disponibilidad, MTBF/MTRS y uso de capacidad bajo 70 %. |
| Recuperación por correo | Dueño | Configurar SMTP/callbacks y probar los mensajes con una cuenta sintética. |
| Compatibilidad física | Equipo | Probar consola Edge con datos sintéticos. PWA en Android/Chrome probada el 16-dic-2026 ([evidencia](requisitos.md#prueba-en-android-físico)). |
| EC-10 | Equipo | Completar SP 1.3/2.2/3.1 cuando estén los DOCX; validar con HHHA (G2). |
| Demo KIN-047 | Equipo y docente | Ensayar el guion y aclarar el criterio tras D-124. |
| Gestión del equipo | Estudiantes | Reunir minutas reales y documentar rotación si ocurrió. |
| G2 y socialización | HHHA y docente | Validar el proceso y coordinar la entrega; G0 sigue pendiente. |
| PI INACAP | Estudiantes | Vence hoy; consultar a DTT y guardar el comprobante fuera del repo. |
| Líneas base | Equipo/dueño | Elegir commits aprobados para `v0.1.0`–`v0.3.0` antes de crear tags. |

El equipo aún no ejecutó las sesiones ni midió SUS. Antes de convocar, aplicar el
[protocolo y consentimiento](protocolo-evaluacion.md) al escenario aprobado. Sin G0 no se convoca a funcionarios
ni hay uso clínico o conexión al hospital. El docente puede aprobar la alternativa con estudiantes tras el RFC-001.

La clave 8 está inactiva. La 11 está activa por D-120 sin cambio de descripción; queda pendiente confirmar su nombre.

## Resuelto con el despliegue (25-nov-2026)

- **Variables de entorno:** configuradas en Vercel Production para Supabase `kintumed-prod`.
- **Cuenta de operadora:** cuenta sintética habilitada; inicio de sesión y acceso a la bandeja verificados.
- **Monitoreo:** sonda `/api/health` operativa y [página de estado propia](https://kintumed.vercel.app/estado).
- **Respaldo:** ensayo de respaldo y restauración en PostgreSQL local desechable; no acredita CP-15 ni un RPO de 24 h.

Ver [Despliegue](despliegue.md) para el estado de producción y el procedimiento operativo.

## Cerrado en la auditoría de deuda (13-nov-2026)

Se auditaron KIN-000 a KIN-025, KIN-028, KIN-039, #124 y #125 contra los Informes 1 y 2, `docs/` y el código, y se
corrigió todo lo que tenía base en los Informes o en un estándar. Lo que los Informes no definían se resolvió con
estándares (D-107): rangos de medición de monitores multiparamétricos y glucómetros para los signos vitales, y
`ON DELETE RESTRICT` literal de la sección 3.4.

- Cierre de la atención (CU-21, CU-23, RF-38), con completitud calculada en la base (D-106), fecha de programación
  (RF-25, CU-06) y pantalla de despacho en la consola (CU-07, Tabla 15).
- Cola de sync: espera de 5 s, 15 s, 45 s… hasta 5 min (CU-22 2a), orden por atención mientras un evento espera su
  reintento, descarte de eventos en revisión y UUID de dispositivo en cada envío (Anexo A).
- Entrega: observación obligatoria si el receptor no firma conformidad (CU-20 3a). Incidente: descripción con filtro
  anti-RUN y anti-nombre (RF-37, Tabla 56). Signos: rangos de plausibilidad para presión, FR, HGT y temperatura.
- Alta: requerimientos y condiciones del paciente (CU-02 paso 3, SP 1.1).
- Base de datos: el cliente no escribe `atencion_traslado.estado` ni `cerrada_en`; control, incidente y entrega directos
  respetan la ventana de estados del sync; RLS forzado en las 33 tablas; las 45 claves foráneas usan `ON DELETE
  RESTRICT`; `evento.origen` solo admite `web`, `pwa` o `sistema` (Tabla 20).
- Bandeja: el filtro de propietario sale del mismo mapa que la etiqueta. Historial: etiquetas y orden causal de los
  eventos de KIN-024/025, y estado reconstruido solo desde eventos de la solicitud.
- PWA: reintento tras volver la red con sonda al servidor (#124) y página sin conexión que vuelve sola (#125).
- Pruebas: CP-17 contra la base y no contra la función probada, paginación de cuentas determinista, regresiones para
  cada defecto corregido.

## Limitaciones aceptadas, con su motivo

- **Sin jitter en la espera de reintento ni corrección del reloj del dispositivo.** El Informe 2 fija la curva
  (5 s, 15 s, 45 s… 5 min) y la hora del hecho es la del dispositivo (CU-20 4a). El piloto tiene una decena de
  dispositivos: no hay estampida de reconexión que justifique desviarse de la especificación.
- **Caché de páginas PWA no se aísla por usuario.** La caché se purga al cerrar sesión y al vencer la sesión sin red
  (D-97); en un dispositivo compartido la cuenta siguiente parte con la caché vacía.
- **Registros IndexedDB v1 sin `usuarioId`.** Quedan en el almacén sin enviarse ni contarse (el índice es por usuario);
  la v1 nunca salió del entorno de desarrollo, así que no hay datos de campo que adoptar.
- **Pruebas que exigen dos builds o dos pestañas reales:** IndexedDB con una conexión retenida durante una actualización
  de esquema y actualización del Service Worker (`waiting` → `activated`) con eventos pendientes. El código de
  `blocked`, `blocking` y `terminated` existe y el build verifica el precache (`pnpm test:sw-build`); la prueba E2E
  completa requiere desplegar dos versiones.
- **Fallback `/pwa/sin-conexion` sin red en E2E.** El Service Worker de desarrollo no precachea la página; el build sí
  (`scripts/pwa/verificar-sw.mjs`) y el reintento tiene prueba de contrato.
- **Tripulación sin cola local.** Si IndexedDB no abre, los hitos usan el endpoint en línea y el cierre se envía directo
  a `/api/sync`; ambos necesitan señal.
- **Nombre del receptor.** Solo pasa el filtro de RUN, por diseño de D-14; un nombre de persona sin marcador no se
  detecta (residual D-57, igual que en el cargo y las observaciones).
- **Control de signos con la atención entregada** (D-106, amplía D-104 P-1): confirmado por el dueño el 13-nov-2026.

## Notas técnicas vigentes

- Las migraciones `00061` y `00062` cambian los permisos y las firmas de exportación y alta. Coordinar la
  aplicación de ambas con la activación de la versión web en el entorno sintético. Las versiones anteriores
  de la aplicación llaman firmas que quedan revocadas. Verificar el registro de una exportación y el alta
  antes de dar por cerrada la publicación.
- Las respuestas HTTP autenticadas se marcan `private, no-store`. La copia sintética del Service Worker se
  rige por su política de caducidad y purga. Antes de permitir uso clínico sin conexión se requiere otra
  política de almacenamiento en dispositivos gestionados.

- **Semilla.** `pnpm db:seed` carga catálogos y 200 casos sintéticos con semilla fija. Las filas de `evento` y
  `hito_atencion` son permanentes (append-only): para limpiar hay que reconstruir la base local; `supabase db reset`
  directo no sirve porque aplica las migraciones antes que Drizzle. Los ids de catálogo del dataset usan 9001+.
- **Orden de verificación local.** `pnpm check`, `pnpm lint`, `pnpm test:coverage`, `pnpm test:pwa-icons`,
  `pnpm test:sw-build`, `pnpm build`, después `pnpm test:integration` y por último `pnpm test:e2e` (los E2E escriben
  sobre filas sembradas, pero desde `62059ab` cada spec aísla sus datos de lo acumulado en la base local y ya no
  falla por corridas previas; el selector muerto de la hamburguesa en `matriz-roles.spec.ts` se corrigió en esta
  misma ronda (24-nov-2026) hacia la franja móvil del rediseño, con la verificación y el umbral de 44 px intactos).
- **Regla de imports del dominio.** El guard local no emite diagnóstico propio para `import x = require(...)` hacia un
  adaptador; el ESLint predeterminado ya rechaza `require`, así que no es un escape real.
- **KPI-P6 / SLA-03 (KIN-027).** El cálculo de días hábiles para la entrega del registro estadístico usa
  lunes–viernes en zona `America/Santiago` y descuenta los feriados nacionales de fecha fija
  (`FERIADOS_FIJOS_CHILE`); no incluye los de fecha variable, como Viernes Santo.
