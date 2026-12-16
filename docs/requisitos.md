# Requisitos

El texto normativo vive en los informes: RF-01 a RF-33 y RNF-01 a RNF-12 en el Informe 1 (Anexo A), con RF-33
actualizado a nueve hitos y RF-34 a RF-42 y RNF-13 a RNF-16 en el Informe 2 (Anexo C); CU y CP en el Informe 2 (Tablas
13 y 33). Los IDs de esta página coinciden con los informes, y la equivalencia completa con su estado está en
[trazabilidad](trazabilidad.md). La tabla resume el alcance que se
puede rastrear a issues, decisiones y pruebas del repositorio; no sustituye la matriz normativa externa.

- **Cumple:** implementación y prueba identificable para el alcance sintético indicado.
- **Parcial:** hay evidencia para parte del requisito, pero queda una medición o verificación pendiente.
- **Obsoleto (D-xx):** el enunciado fue sustituido por una decisión registrada en `docs/decisiones.md`.
- **No verificable:** el repositorio no permite comprobarlo (sin prueba ejecutable o sin ejecución posible en el
  piloto).

Las suites listadas son reproducibles; citarlas no afirma que se hayan reejecutado al actualizar la tabla.
Para `*.test.ts` de `tests/integration/`, usa `pnpm test:integration <ruta>`; para `*.spec.ts`, usa
`pnpm test:e2e tests/e2e/<archivo>`. Una prueba unitaria usa `pnpm test <ruta>`; puede usar mocks y no acredita
un resultado de navegador ni de base real. Los prerrequisitos están en el [README](../README.md#pruebas-y-verificación).

**Producción verificada el 25-nov-2026:** versión v1.0.0 en <https://kintumed.vercel.app> con Supabase `kintumed-prod`.
`/api/health` en `ok`, inicio de sesión real con HTTP 200 y acceso a `/consola`, y bandeja con sesión (HTTP 200).
Por decisión del dueño, el proyecto usa solo producción: se descartó staging.

## Requisitos funcionales (RF)

| Requisito (resumen, no normativo) | Estado | Evidencia ejecutable o brecha |
|---|---|---|
| RF-01 · Crear solicitud con código sintético (folio) | Cumple | `registrar-solicitud.test.ts` (integración) |
| RF-02 · Origen y destino logístico | Cumple | `registrar-solicitud.test.ts` (integración) |
| RF-03 · Prioridad operativa | Obsoleto (D-46) | Retirado por decisión D-46; no se captura prioridad. |
| RF-04 · Propietario actual visible | Cumple | `bandeja-propietario.test.ts` (unitaria) |
| RF-05 · Próxima acción visible | Cumple | `despacho-cola.test.ts` y `bandeja-realtime.test.ts` (integración, usan `proximaAccionBandeja`); `bandeja.spec.ts` |
| RF-06 · Transiciones de estado permitidas | Cumple | `estados.test.ts` (unitaria); `transiciones-solicitud.test.ts` (integración) |
| RF-07 · Marcas temporales de eventos | Cumple | `registrar-solicitud.test.ts`; `despacho-atomico.test.ts` (integración) |
| RF-08 · Despacho, llegada y entrega como eventos separados | Cumple | `fat-hitos.test.ts` (integración); `estados.test.ts` |
| RF-09 · Asignación de recurso sintético en despacho | Cumple | `despacho-atomico.test.ts` y `despacho-tripulantes.test.ts` (integración); `despacho-concurrencia.test.ts` (integración, CP-04) |
| RF-10 · Checklist de preparación | Cumple | `fat-catalogos.test.ts`; `fat-checklist.test.ts` (integración) |
| RF-11 · Excepciones con motivo y responsable | Cumple | `suspension.spec.ts`; `suspension.test.ts` y `programar-rechazar.test.ts` (integración) |
| RF-12 · Replanificar sin borrar historial | Cumple | `suspension.test.ts` (integración, reprogramar crea una hija) |
| RF-13 · Cancelación o rechazo con motivo | Cumple | `programar-rechazar.test.ts` (integración) |
| RF-14 · Buscar por código o estado | Cumple | `bandeja.spec.ts` |
| RF-15 · Filtrar por rol y propietario | Cumple | `bandeja-propietario.test.ts` (unitaria); `rls.test.ts` (integración) |
| RF-16 · Consultar historial completo | Cumple | `historial.test.ts`; `historial-cronologia.test.ts` (integración) |
| RF-17 · Consulta de auditoría | Cumple (tras feat/defense-readiness) | `auditoria.test.ts` (unitaria, filtros de usuario, fecha y resultado); `auditoria-consulta.test.ts` (integración) |
| RF-18 · Indicadores agregados | Parcial | `indicadores-kin026.spec.ts`; `kpi.test.ts` (integración). Brecha: KPI-P2, P3, S1, S2, S3 y S6 con fuente externa (D-108) |
| RF-19 · Exportación estadística | Cumple | `exportacion-kin027.spec.ts` |
| RF-20 · Escenarios de prueba reproducibles | Cumple | `scripts/seed/generar-casos.test.ts`; `seed.test.ts` (integración) |
| RF-21 · Aviso no clínico | Obsoleto (D-138) | Franja retirada por indicación de la comisión. Los límites de uso siguen en `/manual` |
| RF-22 · Usuarios sintéticos, roles y revocación | Parcial | `admin-usuarios.test.ts` (integración); `admin-kin028.spec.ts`. Brecha: un token ya emitido sigue válido hasta 1 h (D-61) |
| RF-23 · Destino externo a la red local | Cumple | `gestion-cama.test.ts` (integración, recinto tipo «clinica» como destino) |
| RF-24 · Quién recibe la entrega | Cumple | `entrega.spec.ts`; `entrega-sync.test.ts` (integración). Receptor sintético (D-14) |
| RF-25 · Fecha y hora programadas | Cumple | `despacho-consola.spec.ts`; `programacion-clave-cama.test.ts` (integración) |
| RF-26 · Exportación agregada sin identificadores | Cumple | `exportacion-estadistica.test.ts` (integración, datos agregados) |
| RF-27 · Servicio, sala y cama de destino | Cumple | `gestion-cama.test.ts` (integración) |
| RF-28 · Rol que autoriza en destino | Cumple | `intento.test.ts`; `gestion-cama.test.ts` (integración: un nombre como cargo se rechaza con `posible_pii`). El cargo es texto, no catálogo (D-47) |
| RF-29 · Canal de ingreso de la solicitud | Cumple | `registrar-solicitud.test.ts` (integración, incluye canal inválido) |
| RF-30 · Tipo de móvil compatible | Cumple | `despacho-moviles.test.ts`; `despacho-atomico.test.ts` (integración) |
| RF-31 · Requerimientos del traslado | Cumple | `solicitud-alta-requerimientos.spec.ts`; `alta-requerimientos.test.ts` |
| RF-32 · Documento de salud que acompaña al paciente | Cumple | `fat-catalogos.test.ts`; `fat-checklist.test.ts` (integración) |
| RF-33 · Hitos horarios del traslado (nueve) | Cumple | `fat-hitos.test.ts`; `fat-paridad.test.ts` (integración) |
| RF-34 · Operar desde celular o tablet | Parcial | [Instalada y probada en un Android físico][prueba-android]. Brecha: consola en Edge de escritorio |
| RF-35 · Registrar sin conexión y sincronizar después | Cumple | `pwa-kin017.spec.ts`; `sync-kin023.spec.ts` (E2E) |
| RF-36 · Control de signos con rangos | Cumple | `registro-signos-incidente.spec.ts`; `control-signos-sync.test.ts` |
| RF-37 · Incidentes en ruta | Cumple | `registro-signos-incidente.spec.ts`; `incidente-sync.test.ts`; `suspension-solicitada.test.ts` (integración: «impide continuar» pide la suspensión, D-129) |
| RF-38 · Receptor y cierre en destino | Cumple | `cierre.spec.ts`; `cierre-atencion.test.ts` (integración) |
| RF-39 · FAT autocompletada | Parcial | `fat.spec.ts` (CP-05); `fat-esquema.test.ts` (integración). Brecha: KPI-P3 mide con fuente externa (D-108) |
| RF-40 · Claves de traslado como catálogo | Cumple | `admin-catalogos.test.ts` (integración); `admin-kin028.spec.ts` |
| RF-41 · Intentos de solicitud de cama | Cumple | `gestion-cama.spec.ts` (CP-03); `gestion-cama.test.ts` (integración) |
| RF-42 · Motivo obligatorio de suspensión | Cumple | `suspension.spec.ts`; `suspension.test.ts` (integración) |

## Requisitos no funcionales (RNF)

| Requisito (resumen, no normativo) | Estado | Evidencia ejecutable o brecha |
|---|---|---|
| RNF-01 · No almacenar ni mostrar identificadores reales | Cumple | `registrar-solicitud.test.ts` (integración, filtro de PII); `pii.test.ts` (unitaria, CP-02) |
| RNF-02 · Validar transiciones y conservar eventos | Cumple | `evento-append-only.test.ts` (integración, CP-11); `transiciones-solicitud.test.ts` (integración) |
| RNF-03 · Cada acción tiene actor, fecha y resultado | Cumple | `trazabilidad.test.ts`; `auditoria-consulta.test.ts` (integración) |
| RNF-04 · Guía reproducible y respaldo del dataset sintético | Cumple | [Despliegue](despliegue.md); semilla fija en `scripts/seed/` (EC-09), `persistencia.test.ts` (unitaria) |
| RNF-05 · Escenario de caída y recuperación documentado | Parcial | [RB-01](operacion/runbooks.md) documentado. Brecha: CP-15 sin ejecutar; el [ensayo local](operacion/runbooks.md#ensayo-con-destino-postgresql-local-desechable) no acredita la recuperación |
| RNF-06 · Tareas y métricas de tiempo/error definidas | Parcial | [Protocolo](protocolo-evaluacion.md) con guion, tareas e instrumentos. Brecha: sin sesiones con participantes (KIN-035, KIN-036) |
| RNF-07 · Accesibilidad | Parcial | `accesibilidad-kin032.spec.ts` (axe en Chromium; no certifica WCAG integral) |
| RNF-08 · Rendimiento | Cumple | Producción: p95 920–996 ms; Lighthouse 1,00, LCP 1.608 ms. SLA de fallos ≤ 0,05 % (D-123) |
| RNF-09 · Código y datos separados (dominio aislado) | Cumple | `src/lib/dominio-imports.test.ts` (unitaria) |
| RNF-10 · Puntos de extensión (Won't en esta etapa) | No verificable | [ADR-06](adr/0006-sin-integracion-hhha.md): sin integración con el HHHA en esta etapa. Sin prueba ejecutable |
| RNF-11 · Trazabilidad de todos los casos sintéticos | Cumple | `trazabilidad.test.ts` (integración, CP-17) |
| RNF-12 · Privacidad de salida: supresión de celdas de 1 a 4 casos | Cumple | `kpi.test.ts` (integración); `indicadores-kin026.spec.ts` |
| RNF-13 · Autonomía sin conexión (≥ 500 eventos en cola) | Cumple | `almacen-idb.test.ts` (unitaria, 500 eventos); `sync-kin023.spec.ts` (E2E) |
| RNF-14 · Latencia de sincronización ≤ 60 s (KPI-S4) | Cumple | `sync-kin023.spec.ts` (E2E, CP-08: plazo de 60 s). KPI-S4 informativo en el tablero (D-108.4) |
| RNF-15 · Idempotencia: reenvío sin filas nuevas | Cumple | `sync-kin023.test.ts` (integración, CP-09) |
| RNF-16 · Uso táctil (objetivos ≥ 44 px) | Cumple | Reflujo y objetivos de 44 px verificados en [iOS simulado][prueba-móvil] y [Android físico][prueba-android]. |

**Revisión RF y RNF (16-dic-2026):** RF: 36 Cumple · 4 Parcial · 2 Obsoleto. RNF: 12 Cumple · 3 Parcial · 1 No
verificable. Detalle por requisito en [trazabilidad](trazabilidad.md).

### Alcance de la evidencia atribuida

- **RF-07:** el alta comprueba las marcas de ocurrencia y recepción; el despacho comprueba el orden por ocurrencia.
  La migración `00038_marcas_de_tiempo_evento.sql` usa `clock_timestamp()`; no es una prueba.
- **RF-34:** `pwa-kin016.spec.ts` y `fat.spec.ts` cubren el manifiesto, los íconos, el service worker y la FAT a 360 px.
  La [prueba en Android físico][prueba-android] cubre la instalación, el uso y la operación sin conexión con Chrome.
  Sigue Parcial: falta probar la consola en Edge de escritorio.
- **RNF-03:** `trazabilidad.test.ts` coteja actor, marcas y resultado del historial con la semilla de 200 casos.
  `auditoria-consulta.test.ts` comprueba el actor y el orden temporal de la consulta, no su resultado exacto.
- **RNF-04:** la guía de despliegue está en [despliegue](despliegue.md) y la semilla fija de `scripts/seed/` regenera el
  dataset sintético. La verificación en producción consta al inicio de este documento.
- **RNF-05:** el [ensayo local](operacion/runbooks.md#ensayo-con-destino-postgresql-local-desechable) no acredita la
  recuperación. La restauración en un destino aislado (CP-15) sigue pendiente; ni el despliegue ni el monitor la
  sustituyen.
- **RNF-06:** faltan sesiones con participantes y resultados. El [protocolo](protocolo-evaluacion.md) define las tareas
  y métricas, pero no reemplaza las sesiones.
  El docente debe aprobar el [protocolo y consentimiento](protocolo-evaluacion.md)
  (KIN-035), también la unidad si participan funcionarios, previa autorización escrita del HHHA (G0, KIN-043).
  Sin G0, el docente puede habilitar la alternativa con estudiantes una vez resuelto el alcance con la contraparte
  (KIN-041). El equipo ejecuta las sesiones y documenta SUS, finalización y tiempos frente al papel (KIN-036).
- **RNF-08:** dos corridas de k6 en producción, 50 VUs durante 10 min cada una: p95 de 995,5 ms y 920,0 ms
  (umbral de 2.000 ms), con 0,0216 % y 0,0390 % de fallos, respectivamente. El dueño adoptó un SLA de fallos
  ≤ 0,05 % en lugar del 0 % nominal por ráfagas `EOF` de la plataforma y cerró KIN-031 con esa decisión.
  Lighthouse en producción: rendimiento 1,00, accesibilidad 1,00, buenas prácticas 0,92, LCP 1.608 ms, CLS 0 y TBT 0.
  El [informe de rendimiento](rendimiento.md#resultados-en-producción) documenta las corridas y el criterio nominal.
- **RNF-09:** se comprueba que ESLint rechaza imports de frameworks y adaptadores en el dominio.
- **RNF-16:** `accesibilidad-kin032.spec.ts` cubre reflujo y objetivos táctiles a 360 px. Las pruebas en Safari iOS
  simulado y en un Android físico respaldan el cumplimiento para el alcance móvil sintético; no certifican WCAG
  integral.

### Prueba móvil en producción

[prueba-móvil]: #prueba-móvil-en-producción

En <https://kintumed.vercel.app> la app se renderizó correctamente en Safari del simulador oficial de iPhone 15 Pro
(iOS 27.2) y en WebKit con el perfil exacto de ese modelo. En WebKit se inició sesión con la operadora demo y se llegó
a `/consola/solicitudes`.

- `/consola`, `/consola/solicitudes`, `/consola/cama`, `/pwa/atenciones` y `/estado` respondieron HTTP 200 sin desborde
  horizontal y con el service worker controlando la página en cada ruta.
- El único control medido por debajo de 44 px fue «Saltar al contenido» (1 px), enlace que aparece al recibir foco.
- Safari ignoraba `min-height` en los `<select>` nativos, que medían 27 px en WebKit. El PR #167 fijó en 44 px el alto
  de `select:not([multiple])`; la corrección se verificó en producción.
- La consola solo mostró errores del widget de feedback de Vercel, bloqueado por la CSP y ajeno a la aplicación.

El simulador iOS no acredita el piloto definido para Android con Chrome; lo cubre la prueba siguiente.

### Prueba en Android físico

[prueba-android]: #prueba-en-android-físico

El 16-dic-2026 se instaló la PWA en producción (versión `3c0d0c6`) en un Samsung Galaxy A73 5G (SM-A736B) con Android 16
y Chrome 137, con la cuenta demo de tripulación y datos sintéticos.

- **Instalación:** se instaló desde <https://kintumed.vercel.app> y desde <https://kintumed.sbravo.app>. Abre sin barra
  del navegador (`display-mode: standalone`) y con el service worker activo.
- **Pantallas:** nueve vistas en el primer dominio y cuatro en el segundo, a 384 px de ancho. Ninguna tuvo desborde
  horizontal, controles por debajo de 44 px ni errores de consola.
- **Sin conexión (FAT N.º 7079, en `kintumed.sbravo.app`):** con la red de Chrome cortada se registraron los hitos Salida
  y Recepción, que quedaron como «Pendiente de sincronizar» y siguieron visibles tras recargar sin red. Al volver la
  red, la cola quedó vacía y el servidor confirmó ambos hitos.

Límites de esta prueba:

- Es un solo teléfono. La red se cortó para la aplicación Chrome mediante `adb`, no por pérdida real de señal.
- No cubre el cierre forzado de la aplicación ni un turno completo
  ([pruebas de conectividad](operacion/pruebas-conectividad-pwa.md)).
- El teléfono no tiene los servicios de Google Play. Cada carga completa tardó unos 3 s en Chrome, también en sitios
  ajenos como `example.com`; los cambios de pestaña dentro de la aplicación tardaron entre 0,25 y 1,2 s.
- Sigue pendiente probar la consola en Edge de escritorio.

### Cómo localizar los casos de rechazo y reversión

- `registrar-solicitud.test.ts`: rol ajeno recibe 42501; canal inválido no escribe; fallo intermedio revierte el alta.
- `programar-rechazar.test.ts`: no se programa sin fecha ni se rechaza sin motivo; no se escribe un evento inválido.
- `despacho-atomico.test.ts` y `despacho-concurrencia.test.ts`: el despacho rechazado no deja efectos parciales.
- `evento-append-only.test.ts`: la base rechaza la mutación del evento y comprueba la auditoría donde corresponde.

## Casos de uso (CU)

| CU | Caso de uso | Issue |
|---|---|---|
| CU-01 | Iniciar sesión | KIN-003 |
| CU-02 | Registrar solicitud de traslado | KIN-007 |
| CU-03 | Evaluar factibilidad de la solicitud | KIN-010 |
| CU-04 | Rechazar solicitud con motivo | KIN-010 |
| CU-05 | Gestionar solicitud de cama (clave 4) | KIN-009 |
| CU-06 | Programar traslado | KIN-010 |
| CU-07 | Asignar móvil y tripulación (despacho) | KIN-014 |
| CU-08 | Consultar bandeja en tiempo real | KIN-011 |
| CU-09 | Suspender traslado (clave 16) | KIN-021 |
| CU-10 | Consultar historial de trazabilidad | KIN-012 |
| CU-11 | Consultar indicadores (KPI) | KIN-026 |
| CU-12 | Exportar registro estadístico agregado | KIN-027 |
| CU-13 | Administrar usuarios y roles | KIN-028 |
| CU-14 | Administrar catálogos | KIN-028 |
| CU-15 | Consultar bitácora de auditoría | KIN-029 |
| CU-16 | Consultar FAT asignada (autocompletada) | KIN-015 |
| CU-17 | Registrar hitos del traslado | KIN-015 |
| CU-18 | Registrar control de signos vitales | KIN-019 |
| CU-19 | Registrar incidente en ruta | KIN-019 |
| CU-20 | Registrar entrega y receptor | KIN-020 |
| CU-21 | Cerrar atención de traslado | KIN-025 |
| CU-22 | Sincronizar registros sin conexión | KIN-018 |
| CU-23 | Completar datos faltantes | KIN-020, KIN-025 |

## Casos de prueba (CP)

| CP | Tipo | Qué verifica | Issue |
|---|---|---|---|
| CP-01 | E2E | Registrar solicitud clave 6: estado Registrada, folio, evento, visible en bandeja ≤ 5 s | KIN-007, KIN-011 |
| CP-02 | Unitaria | Ingresar un valor con formato de RUT en observaciones: advertencia de posible RUT, no se guarda sin confirmación | KIN-007 |
| CP-03 | E2E | Clave 4: dos intentos sin cama y uno aceptado; destino final = recinto que aceptó | KIN-009 |
| CP-04 | Integración | Dos operadoras despachan el mismo móvil: una transacción confirma, la otra falla | KIN-014 |
| CP-05 | E2E | Despachar y abrir FAT en la PWA: muestra datos sin digitarlos | KIN-015 |
| CP-06 | Integración | Rechazar «entrega» antes de «llegada» | KIN-015 |
| CP-07 | Unitaria | Glasgow 18 y SAT 120: ambos rechazados con mensaje de rango | KIN-019 |
| CP-08 | Sin conexión | Desconectar, registrar 3 hitos + 2 controles + entrega, reconectar: todo sincronizado ≤ 60 s | KIN-023 |
| CP-09 | API | Enviar el mismo lote dos veces: segunda respuesta «duplicados», sin filas nuevas | KIN-018 |
| CP-10 | E2E | Suspender sin motivo: bloqueado; con motivo «móvil»: estado Suspendida y aviso | KIN-021 |
| CP-11 | Integración | UPDATE sobre `evento` como administrador: rechazado por trigger, intento auditado | KIN-005 |
| CP-12 | Integración | Tripulante consulta atención no asignada: 0 filas | KIN-013 |
| CP-13 | E2E | Exportar noviembre: sin columnas identificables, hash registrado, < 30 s | KIN-027 |
| CP-14 | Carga | Bandeja y detalle: 50 VUs, 10 min, p95 < 2 s; 0 % nominal (no cumplido, D-123); SLA operativo ≤ 0,05 % en RNF-08. | KIN-031 |
| CP-15 | Recuperación | Restaurar la copia de la noche anterior: operativo < 4 h, conteos coincidentes. | KIN-033 |
| CP-16 | Seguridad | Acceder a /admin con sesión de tripulación: redirección y registro en auditoría | KIN-003 (D-49) |
| CP-17 | Aceptación | Reconstruir desde eventos las 200 solicitudes de la semilla: 100 % en orden, con actor y resultado | KIN-039 |

**CP-15:** se descartó staging. El [ensayo local](operacion/runbooks.md#ensayo-con-destino-postgresql-local-desechable)
no acredita la recuperación operativa; falta validar el procedimiento de restauración en un destino aislado.

## Historias de usuario (HU)

| HU | Issue |
|---|---|
| HU-01 (crear solicitud sin exponer datos del paciente) | KIN-007 |
| HU-02 (propietario y próxima acción visibles) | KIN-011 |
| HU-03 (reconstruir estados y eventos) | KIN-012 |
| HU-04 (entrega separada de la llegada) | KIN-020 |
| HU-05 (excepciones sin borrar historia) | KIN-021 |
| HU-06 (cada rol ve solo lo suyo) | KIN-022 |
| HU-07 (indicadores agregados sin identificar personas) | KIN-026 |
| HU-08 (auditoría de quién ejecutó cada acción) | KIN-029 |
| HU-09 (registrar hitos del traslado) | KIN-015 |
| HU-10 (exportar agregados sin transcribir) | KIN-027 |

## Indicadores (KPI)

| KPI | Meta | Fuente / fórmula | Issue |
|---|---|---|---|
| KPI-P1 Trazabilidad completa | ≥ 95 % de los escenarios de evaluación | Atenciones cerradas con 9 hitos y receptor ÷ atenciones cerradas × 100 | KIN-025, KIN-039 |
| KPI-P2 Tiempo de reconstrucción | ≤ 2 min con Kintumed; reducción ≥ 50 % vs. papel | Mediana por participante en sesión de F6 | KIN-036 |
| KPI-P3 Redigitación por traslado | 0 campos redigitados | Campos compartidos no autocompletados entre solicitud, FAT y exportación | KIN-015 |
| KPI-P4 Suspensiones explicadas | 100 % con motivo | Solicitudes rechazadas/suspendidas con motivo ÷ total × 100 | KIN-021 |
| KPI-P5 Tiempo de respuesta de despacho | Medición del 100 %; reducción ≥ 15 % del P90 vs. línea base del primer mes | P50 y P90 de (hito despacho − recibida_en) por clave | KIN-026 |
| KPI-P6 Entrega del registro estadístico | ≤ 1 día hábil desde el cierre del período | Días hábiles entre fin de período y exportacion_estadistica.generado_en | KIN-027 |
| KPI-S1 Disponibilidad del servicio | ≥ 99,0 % mensual en piloto gratuito; ≥ 99,5 % con planes Pro | (minutos del mes − no disponibles) ÷ minutos del mes × 100; monitor cada 5 min | KIN-030 |
| KPI-S2 Tiempo de respuesta | p95 < 2 s (RNF-08) | Percentil 95 con conjunto de 200 solicitudes; k6 y logs | KIN-031 |
| KPI-S3 Frescura de la bandeja | ≤ 5 s con Realtime; nunca más de 60 s | p95 de (visualización − recibido_en) | KIN-011 |
| KPI-S4 Sincronización sin pérdida | 100 % sincronizados, 0 duplicados, ≤ 60 s tras reconectar | Eventos sincronizados ÷ generados; p95 (recibido_en − ocurrido_en) | KIN-023 |
| KPI-S5 Usabilidad percibida | SUS ≥ 68 por participante; tarea completada ≥ 80 % | SUS (Brooke) + observación estructurada; n = 3 a 5, sin afirmar tendencias | KIN-036 |
| KPI-S6 Calidad del código | 0 defectos S1 abiertos; cobertura de dominio ≥ 80 % | Defectos críticos al cierre de iteración; cobertura Vitest | KIN-013 |

## Acuerdos de nivel de servicio (SLA)

| SLA | Servicio | Compromiso clave | Issue |
|---|---|---|---|
| SLA-01 | Coordinación de solicitudes y despacho (consola web) | Disponibilidad ≥ 99,0 % (planes gratuitos); frescura de bandeja ≤ 5 s; recuperación < 4 h | KIN-030, KIN-011, KIN-033 |
| SLA-02 | Registro móvil de la atención (PWA) | 100 % de eventos sincronizados sin pérdida; ≤ 60 s tras reconectar | KIN-023 |
| SLA-03 | Reportabilidad y exportación estadística | Entrega del registro ≤ 1 día hábil desde el cierre del período | KIN-027 |

Los tres SLA son propuestas del equipo sujetas a la firma institucional del gate G0 (KIN-043); se documentan en `docs/` y sus metas corresponden a la operación en planes gratuitos.

## Elementos de configuración (EC)

| EC | Elemento | Dónde vive | Issue |
|---|---|---|---|
| EC-01 | Código fuente (Astro, Preact, dominio) | GitHub, rama main, tags SemVer | KIN-001 |
| EC-02 | Esquema y migraciones de BD | `drizzle/` y `supabase/migrations/`, numeradas | KIN-002 |
| EC-03 | Políticas RLS y triggers | Migraciones SQL versionadas | KIN-004, KIN-005 |
| EC-04 | Catálogos (claves, recintos, móviles) | Semilla versionada + tabla con auditoría | KIN-008 |
| EC-05 | Manifiesto PWA y Service Worker | Repositorio; versión de caché ligada al release | KIN-016 |
| EC-06 | Configuración de Vercel y variables de entorno | `.env.example` versionado; valores en Vercel | KIN-034 |
| EC-07 | Configuración de Supabase (Auth, región, plan) | Documento en `docs/` | KIN-034 |
| EC-08 | Workflows de GitHub Actions | `.github/workflows/` | KIN-001, KIN-013 |
| EC-09 | Generador y semilla de datos sintéticos | `scripts/seed/` con semilla fija | KIN-006 |
| EC-10 | Diagramas del sistema | [SVG editables](diagramas/README.md), derivados del código | KIN-038 |
| EC-11 | Operación | Runbooks, guía PWA A4 y manual de usuario | KIN-031 |

## Puntos de control (gates G0 a G7)

| Gate | Fase | Qué evidencia | Dónde queda |
|---|---|---|---|
| G0 | F0 Gobernanza y autorizaciones | Autorización escrita del HHHA y decisión de alcance | KIN-043, KIN-041 |
| G1 | F1 Marco teórico | Fuentes y marco teórico | Informe académico externo; no issue de software |
| G2 | F2 Descubrimiento | Mapa validado | `docs/modelo.md`; responsable y estado se detallan abajo |
| G3 | F3 Requisitos | Backlog aprobado (RFC-001 resuelto) | KIN-041, issues del tablero |
| G4 | F4 Diseño/arquitectura | ADRs trazables a requisitos | Seis ADR en `docs/adr/`; archivos enlazados abajo |
| G5 | F5 Implementación y pruebas | Prototipo reproducible y CI en verde | KIN-034, KIN-013 |
| G6 | F6 Evaluación de usabilidad | Resultados, SUS y checklist previa a demo archivada | KIN-036, KIN-035 |
| G7 | F7 Análisis, informe y cierre | Informe final, tag v1.0.0 y transferencia | KIN-038, KIN-040 |

- **G2:** responsable: Sebastián, con la unidad, en las reuniones previstas para KIN-041/KIN-043.
  El [flujo del código](modelo.md#mapa-del-proceso) no sustituye el mapa institucional: aún no está validado.
- **G4:** los entregables son los seis ADR existentes: [0001](adr/0001-pwa-offline-first.md),
  [0002](adr/0002-astro-servidor-islas-preact.md), [0003](adr/0003-postgresql-supabase-vercel.md),
  [0004](adr/0004-historial-eventos-inmutable.md), [0005](adr/0005-autorizacion-doble-rbac-rls.md)
  y [0006](adr/0006-sin-integracion-hhha.md). El mapa de diseño puede ampliarse con ADR para
  documentar nuevas decisiones.
