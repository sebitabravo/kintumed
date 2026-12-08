# Estrategia de pruebas del piloto sintético

## Contrato de negocio

La solicitud admite estas transiciones, definidas en `src/lib/estados.ts` y validadas también en PostgreSQL.

| Estado de origen | Destino y condición |
|---|---|
| Alta | `registrada` |
| `registrada` | `en_gestion_cama` si la clave requiere cama; `programada` si no la requiere; `rechazada` con motivo |
| `en_gestion_cama` | `programada` con cama aceptada; `suspendida` con motivo |
| `programada` | `despachada` al asignar un móvil compatible y tripulación; `suspendida` con motivo |
| `despachada` | `en_curso` con el hito de salida; `suspendida` con motivo |
| `en_curso` | `entregada` con entrega registrada; `suspendida` con motivo |
| `entregada` | `cerrada` cuando el servidor verifica el cierre completo |
| `suspendida` | La reprogramación crea una nueva solicitud `registrada`, vinculada a la original |
| `cerrada`, `rechazada` | Estados terminales |

La solicitud y la atención tienen ciclos distintos. La atención comienza en `despachada` y registra su avance en los
nueve hitos de la FAT. Las acciones fuera de la máquina y las que incumplen una guarda se rechazan. La clave define
el flujo y los requisitos operativos. El alta no captura una prioridad por decisión D-46. La disponibilidad que se
verifica es la del móvil vigente y compatible en una base vigente. El piloto no modela disponibilidad por piso o turno.

| Rol | Acciones que se ejercitan |
|---|---|
| Operadora | Alta, evaluación, programación, despacho y gestión de excepciones |
| Gestor de cama | Intentos, confirmación o suspensión por cupo |
| Tripulación | FAT asignadas y envío de hitos, controles, entrega y cierre de su atención |
| Jefatura | Consulta, indicadores, auditoría y generación de exportaciones |
| Administrador | Usuarios, catálogos y consulta autorizada |
| Auditor | Consulta de bandeja, historial y registro de exportaciones |

La matriz de rutas y métodos está en `src/middleware.ts`; el alcance por fila se verifica por separado contra RLS.
`evento` conserva el actor, la hora del hecho y la de recepción en la bitácora operativa. `auditoria_acceso` cubre
autenticación y accesos denegados. El paciente del piloto se identifica con un código `PAC-` sintético. Las pruebas
validan el rechazo de identificadores personales en las entradas del piloto.

## Evidencia ejecutable

| Capa | Contrato | Pruebas |
|---|---|---|
| Unitaria | Estados legales, guardas y validación de entradas | `estados.test.ts`, `estados-cierre.test.ts`, `pii.test.ts`, `alta.test.ts` |
| Integración | Un solo despacho concurrente del mismo móvil, disponibilidad y publicación en vivo por rol | `despacho-concurrencia.test.ts`, `despacho-moviles.test.ts`, `bandeja-realtime.test.ts` |
| Integración | RLS real, AAL2 y bitácora que rechaza modificaciones | `rls-todas-las-tablas.test.ts`, `ataques-rls.test.ts`, `escrituras-directas.test.ts`, `evento-append-only.test.ts` |
| Navegador | Alta hasta FAT cerrada, protección de vistas sin sesión, reconexión sin duplicados y actualización en vivo | `pnpm test:e2e:critical` |

La suite corta tiene cuatro pruebas (`@critical`). Usa una instancia local aislada de Supabase con Realtime,
migraciones en orden Drizzle → Supabase, semilla sintética y Chromium. Ejecuta las pruebas de escritura en serie. La
sesión vencida y la revocación tienen pruebas adicionales en `pwa-kin016.spec.ts`, y el cierre por inactividad en
consola se cubre en `inactividad-consola.spec.ts` (`ControlInactividad.astro`).

## Pipeline

El CI manual permite elegir `critical` o `full` para el job E2E. `full` es el valor por defecto y conserva la matriz
completa. Las pruebas unitarias y de integración siguen siendo jobs independientes. D-114 mantiene el disparo manual
mientras falte cuota de Actions; mientras tanto, `pnpm verify` ejecuta el gate completo en local sin omitir etapas.
El piloto utiliza el entorno público y un stack local aislado para las pruebas de escritura. El proyecto de staging se
descartó. Para medir el objetivo de ocho minutos, se debe cronometrar la ejecución completa en el runner, incluido
arranque de Docker, instalación de Chromium y migraciones.
