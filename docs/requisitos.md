# Requisitos

El texto normativo de los requisitos vive en el Informe 2 (42 RF, 16 RNF, 23 CU, 10 HU y 17 CP) y no se vuelve a digitar aquí. Este documento es el mapa de trazabilidad: cada promesa del proyecto tiene al menos un issue dueño. Los identificadores son los del Informe 2; no se inventan otros.

## Requisitos funcionales (RF)

El texto normativo vive en el Informe 2. Identificadores sin issue dueño: RF-07, RF-28, RF-34 y RF-42. RF-06 y RF-09 los cubre KIN-014 (#20).

## Requisitos no funcionales (RNF)

El texto normativo vive en el Informe 2. Identificadores sin issue dueño: RNF-02, RNF-03, RNF-05, RNF-06, RNF-09,
RNF-13, RNF-14 y RNF-15.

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
| CP-06 | Unitaria | Registrar «entrega» antes de «llegada»: transición rechazada por la máquina de estados | KIN-015 |
| CP-07 | Unitaria | Glasgow 18 y SAT 120: ambos rechazados con mensaje de rango | KIN-019 |
| CP-08 | Sin conexión | Desconectar, registrar 3 hitos + 2 controles + entrega, reconectar: todo sincronizado ≤ 60 s | KIN-023 |
| CP-09 | API | Enviar el mismo lote dos veces: segunda respuesta «duplicados», sin filas nuevas | KIN-018 |
| CP-10 | E2E | Suspender sin motivo: bloqueado; con motivo «móvil»: estado Suspendida y aviso | KIN-021 |
| CP-11 | Integración | UPDATE sobre `evento` como administrador: rechazado por trigger, intento auditado | KIN-005 |
| CP-12 | Integración | Tripulante consulta atención no asignada: 0 filas | KIN-013 |
| CP-13 | E2E | Exportar noviembre: sin columnas identificables, hash registrado, < 30 s | KIN-027 |
| CP-14 | Carga | 50 usuarios virtuales 10 min en bandeja y detalle: p95 < 2 s, 0 % errores | KIN-031 |
| CP-15 | Recuperación | Restaurar respaldo de la noche anterior en staging: operativo < 4 h, conteos coincidentes | KIN-033 |
| CP-16 | Seguridad | Acceder a /admin con sesión de tripulación: redirección y registro en auditoría | KIN-003 (D-49) |
| CP-17 | Aceptación | Reconstruir desde eventos las 200 solicitudes de la semilla: 100 % en orden, con actor y resultado | KIN-039 |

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
| EC-10 | Diagramas (BPMN, UML, ER) | `docs/diagramas/` como código generador | KIN-038 |
| EC-11 | Runbooks, guía rápida y manual | `docs/operacion/` | KIN-031 |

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
  La sección «Mapa del proceso» de `docs/modelo.md` sigue como TODO: el mapa validado aún no existe.
- **G4:** los entregables son los seis ADR existentes: [0001](adr/0001-pwa-offline-first.md),
  [0002](adr/0002-astro-servidor-islas-preact.md), [0003](adr/0003-postgresql-supabase-vercel.md),
  [0004](adr/0004-historial-eventos-inmutable.md), [0005](adr/0005-autorizacion-doble-rbac-rls.md)
  y [0006](adr/0006-sin-integracion-hhha.md). El mapa de diseño puede ampliarse con ADR para
  documentar nuevas decisiones.
