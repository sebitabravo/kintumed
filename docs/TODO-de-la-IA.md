# TODO de la IA

Estado al 6-dic-2026. La lista de pendientes y bloqueos distingue los que requieren operación o decisión humana.
El historial de decisiones está en
[decisiones](decisiones.md); el de cada issue, en sus comentarios y PR.

## Registro sin issue asociado (4-dic-2026)

No se encontró un issue abierto para los hallazgos de la auditoría defensiva solicitada por el dueño; no se creó uno.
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

## Revisión de defensa (6-dic-2026)

- El PR #184 está integrado en `develop`. La rama local `feat/defense-candidate` incluye los cambios de cierre y
  evidencia listados en [`odd/tasks/defense-review.md`](../odd/tasks/defense-review.md); no hay PR para esa rama.
- En el candidato pasaron `pnpm check`, `pnpm lint`, `pnpm test` (2.515), `pnpm build` y 1.037 pruebas de integración.
  `pnpm test:e2e` pasó 641 de 642; CP-05 se omitió por falta de clave E2E local. Con la provisión sintética de CI y
  una clave efímera, CP-05 pasó aislada. Los 642 casos quedaron cubiertos; no hay staging.
- El acta [G6](operacion/acta-g6-2026-12-06.md) documenta los controles del repositorio. No acredita producción,
  uso con personas, compatibilidad física ni aprobación docente.
- No hay evidencia en el repositorio de que producción tenga aplicadas `00071` y `00072`, ni de TOTP o humo tras
  esos cambios. Los controles de producción se dejan al dueño, según `AGENTS.md`.
- Un GET de solo lectura a `/api/health` respondió `estado: ok`, `base: ok` y `auth: ok` el 6-dic-2026. Es una sonda
  puntual; no acredita login, despliegue de esta rama, migraciones, TOTP ni el humo posdespliegue.
- La comparación ASVS reconoce el mapeo oficial v4.0.3↔5.0.0 y anota la discrepancia de 127/128 L1 entre el
  CSV v4.0.3 y la guía de migración de OWASP.
- La fe de erratas 25–33 deja declarados los huecos de tendencia KPI, estrés de sync, registro diferido, diagramas,
  medición de capacidad y compatibilidad física. No se encontró un issue abierto para estos puntos; no se creó uno.
- El cruce del diagnóstico del 5-dic confirma que el candidato incluye el botón de reporte, la auditoría CU-10,
  borrador en `sessionStorage`, CP-01/06, CU-16, fecha/hora al abrir el alta y guía A4. `solicitante_cargo` y
  `dias_espera` se capturan como opcionales; `edad` y `prevision` siguen fuera del alta. La base fija la hora
  definitiva de recepción al guardar.
  El candidato aún no se integra a `develop`.
- La sección 5 de `docs/defensa.md` contiene evidencia de PRs y reconoce que no hay minutas semanales ni rotación
  formal acreditadas. No se reconstruyen minutas retrospectivas.

## Pendientes de terceros

| Pendiente | Dueño | Qué falta |
|---|---|---|
| SUS (KIN-035, KIN-036) | Docente; unidad del HHHA si aplica | Aprobar el protocolo y la convocatoria. |
| Gate G0 (KIN-043) | HHHA | Autorizar por escrito la evaluación con funcionarios. |
| Claves 8 y 11 (KIN-042) | Operadora de la unidad | Confirmar significado y reglas de la 8 y nombre de la 11. |
| RFC-001 (KIN-041) | Docente y contraparte | Resolver el alcance y registrar la decisión. |
| Operación clínica | HHHA y responsable de privacidad | Autorizar finalidad, base de licitud, retención y tratamiento. Definir el acceso por unidad y asignación, la identidad con MFA, la revocación y la evidencia de lectura de fichas. |
| PWA clínica y continuidad | HHHA y operación | Aprobar dispositivos gestionados, cifrado local y contingencia. Acordar RPO y RTO y acreditar restauración, TLS y cifrado con los proveedores aprobados. |
| Capacidad y CI | Dueño y operación | Restituir Actions y acordar destino aislado; D-124 descartó staging. |
| Producción | Dueño del repositorio | Confirmar `00071`/`00072`, TOTP y smoke posdespliegue. |
| Monitor SLA | Dueño del repositorio | Monitor de 5 min; disponibilidad, MTBF/MTRS y uso de capacidad bajo 70 %. |
| Compatibilidad física | Equipo | Instalar PWA en Android/Chrome; probar consola Edge con datos sintéticos. |
| Diagramas EC-10 | Equipo | Desglosar SP 1.3/2.2/3.1 desde los Informes y validar con HHHA (G2). |
| Demo KIN-047 | Equipo y docente | Ensayar el guion y aclarar el criterio tras D-124. |
| Gestión del equipo | Estudiantes | Reunir minutas reales y documentar rotación si ocurrió. |
| G2 y socialización | HHHA y docente | Validar el proceso y coordinar la entrega; G0 sigue pendiente. |
| PI INACAP | Estudiantes | Consultar a DTT si corresponde notificar (7-dic); guardar respuesta fuera del repo. |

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
- **KPI-P6 / SLA-03 (KIN-027).** El cálculo de días hábiles para la entrega del registro estadístico usa solo
  lunes–viernes en zona `America/Santiago`; no incluye feriados chilenos.
