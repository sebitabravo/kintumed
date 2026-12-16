# Trazabilidad de requisitos

Matriz de equivalencia y estado entre el Informe 1 (Inf. 1), el Informe 2 (Inf. 2) y el repositorio, para la defensa del
proyecto. Estado al 7-dic-2026.

La revalidación del candidato local `feat/defense-candidate`, cuya base es `origin/develop` (`2451c60`), está
registrada en [el acta G6](operacion/acta-g6-2026-12-06.md). La corrida E2E completa del 7-dic pasó 643/644 casos y
omitió CP-05 por falta de clave local; CP-05 pasó 1/1 por separado. Una corrida seleccionada anterior tuvo un error de
navegación que pasó aislado. La matriz no acredita despliegue, producción ni evaluación con participantes.

**Fuentes.** Inf. 1: RF-01 a RF-33 y RNF-01 a RNF-12 (Anexo A, Tablas 23 y 24); HU-01 a HU-10 (§3.2). Inf. 2: CU-01 a
CU-23 (Tabla 13), CP-01 a CP-17 (Tabla 33), HU-01 a HU-10 (Tabla 84), y RF-34 a RF-42 y RNF-13 a RNF-16 (Anexo C, Tabla
77). El Anexo C indica que se mantienen los RF-01 a RF-33 y RNF-01 a RNF-12 del Inf. 1, salvo el RF-33, que pasa a nueve
hitos. El Inf. 1 no define IDs de CU ni de CP.

**Etiqueta en repo.** `docs/requisitos.md` usa los mismos IDs que los informes. La columna «Etiqueta en repo» resume el
título con que aparece allí.

**Estados.**
- **Cumple:** implementación y prueba identificables para el alcance sintético indicado.
- **Parcial:** parte del criterio cubierto; la fila indica qué medición o verificación falta.
- **Obsoleto (D-xx):** el enunciado del informe fue sustituido por la decisión indicada en `docs/decisiones.md`.
- **No verificable:** el repositorio no permite comprobarlo (sin prueba ejecutable o sin ejecución posible en el
  piloto).

Las rutas son relativas a la raíz del repositorio. Los IDs de prueba de la columna «Prueba» se ejecutan según
`docs/requisitos.md`: `pnpm test:integration <ruta>` para `tests/integration/*.test.ts`, `pnpm test:e2e
tests/e2e/<archivo>` para `*.spec.ts`, y `pnpm test <ruta>` para las unitarias.

## Resumen

| Grupo | Total | Cumple | Parcial | Obsoleto | No verificable |
|---|---|---|---|---|---|
| RF | 42 | 36 | 4 | 2 | 0 |
| RNF | 16 | 12 | 3 | 0 | 1 |
| CU | 23 | 21 | 2 | 0 | 0 |
| HU | 10 | 10 | 0 | 0 | 0 |
| CP | 17 | 14 | 1 | 1 | 1 |

Pendientes que condicionan «Cumple»: RF-18 y CU-11 (fuentes externas ausentes por D-108; las tendencias de KPIs
locales ya se comparan por período), RF-22 y CU-13 (D-61), RF-34 (Edge de escritorio), RF-39 (fuente externa para
KPI-P3; D-108), RNF-05 y RNF-06 (sesiones F6, G0), RNF-07 (sin WCAG integral), RNF-10 (Won't; no verificable),
CP-14 (D-123) y CP-15 (staging descartado).

## Requisitos funcionales (RF)

| RF (Inf. 1) | RF (Inf. 2) | Requisito (texto del informe) | Etiqueta en repo | Estado | Implementación | Prueba |
|---|---|---|---|---|---|---|
| RF-01 | RF-01 (CU-02) | Crear solicitud con código sintético | Crear solicitud con código sintético (folio) | Cumple | `src/actions/registrar-solicitud.ts`; `src/lib/solicitud/alta.ts`; `supabase/migrations/00021_registrar_solicitud.sql` | `tests/integration/registrar-solicitud.test.ts` |
| RF-02 | RF-02 (CU-02) | Registrar origen y destino logístico | Origen y destino logístico | Cumple | `src/lib/solicitud/alta.ts` | `tests/integration/registrar-solicitud.test.ts`; `src/lib/solicitud/alta.test.ts` |
| RF-03 | RF-03 | Asignar prioridad operativa acordada | Prioridad operativa | Obsoleto (D-46) | No se captura prioridad en el alta | Sin prueba: retirado por D-46 |
| RF-04 | RF-04 (CU-08) | Mostrar propietario actual | Propietario actual visible | Cumple | `src/lib/solicitud/bandeja.ts` (`propietarioActual`) | `src/lib/solicitud/bandeja-propietario.test.ts` |
| RF-05 | RF-05 (CU-08) | Mostrar próxima acción | Próxima acción visible | Cumple | `src/lib/solicitud/bandeja.ts` (`proximaAccionBandeja`) | `tests/integration/despacho-cola.test.ts` y `tests/integration/bandeja-realtime.test.ts` (usan `proximaAccionBandeja`); `tests/e2e/bandeja.spec.ts` |
| RF-06 | RF-06 (CU-03) | Gestionar estados del flujo | Transiciones de estado permitidas | Cumple | `src/lib/estados.ts`; `supabase/migrations/00010_transiciones_solicitud.sql` | `src/lib/estados.test.ts`; `tests/integration/transiciones-solicitud.test.ts`; `tests/integration/transiciones-figura-17.test.ts` |
| RF-07 | RF-07 (CU-10) | Registrar fecha/hora de cada evento | Marcas temporales de eventos | Cumple | `supabase/migrations/00038_marcas_de_tiempo_evento.sql` | `tests/integration/registrar-solicitud.test.ts`; `tests/integration/despacho-atomico.test.ts` |
| RF-08 | RF-08 (CU-17) | Separar despacho, llegada y entrega | Despacho, llegada y entrega como eventos separados | Cumple | `src/lib/fat/fat.ts`; `supabase/migrations/00039_fat_hitos_checklists.sql` | `tests/integration/fat-hitos.test.ts`; `src/lib/estados.test.ts` |
| RF-09 | RF-09 (CU-07) | Asignar recurso de traslado sintético | Asignación de recurso sintético en despacho | Cumple | `src/lib/despacho/despacho.ts`; `src/pages/api/solicitudes/despacho.ts`; `supabase/migrations/00035_despacho_atomico.sql`; `supabase/migrations/00050_despacho_tripulantes.sql` | `tests/integration/despacho-atomico.test.ts`; `tests/integration/despacho-concurrencia.test.ts` (CP-04); `tests/integration/despacho-tripulantes.test.ts` |
| RF-10 | RF-10 | Registrar preparación | Checklist de preparación | Cumple | `src/pages/api/atenciones/[id]/checklist.ts`; `supabase/migrations/00039_fat_hitos_checklists.sql` | `tests/integration/fat-checklist.test.ts`; `tests/integration/fat-catalogos.test.ts` |
| RF-11 | RF-11 (CU-04, CU-09) | Gestionar excepciones | Excepciones con motivo y responsable | Cumple | `src/lib/solicitud/suspension.ts`; `src/lib/solicitud/evaluacion.ts`; `supabase/migrations/00026_evaluar_programar_rechazar.sql` | `tests/integration/programar-rechazar.test.ts`; `tests/integration/suspension.test.ts`; `tests/e2e/suspension.spec.ts` |
| RF-12 | RF-12 (CU-09) | Replanificar sin borrar historial | Replanificar sin borrar historial | Cumple | `src/pages/api/solicitudes/reprogramacion.ts`; `supabase/migrations/00040_suspension_reprogramacion.sql` | `tests/integration/suspension.test.ts` (reprogramar crea una hija sin alterar el origen) |
| RF-13 | RF-13 (CU-04) | Cancelar con motivo | Rechazo con motivo (Cancelada, Tabla 81) | Cumple | `src/lib/solicitud/evaluacion.ts`; `src/pages/api/solicitudes/evaluacion.ts` | `tests/integration/programar-rechazar.test.ts`; `src/lib/solicitud/evaluacion.test.ts` |
| RF-14 | RF-14 (CU-08) | Buscar por código o estado; no permitir búsqueda por identidad | Buscar por código o estado | Cumple | `src/lib/supabase/bandeja.ts`; `src/components/consola/bandeja/BarraFiltrosBandeja.astro` | `tests/e2e/bandeja.spec.ts` |
| RF-15 | RF-15 (CU-08) | Filtrar por rol/propietario | Filtrar por rol y propietario | Cumple | `src/lib/solicitud/bandeja.ts` (`estadosDePropietario`); `supabase/migrations/00001_rls_por_roles.sql` | `src/lib/solicitud/bandeja-propietario.test.ts`; `tests/integration/rls.test.ts` |
| RF-16 | RF-16 (CU-10) | Consultar historial completo | Consultar historial completo | Cumple | `src/lib/solicitud/historial.ts`; `src/lib/supabase/historial.ts` | `tests/integration/historial.test.ts`; `tests/integration/historial-cronologia.test.ts` |
| RF-17 | RF-17 (CU-15) | Registrar auditoría de acciones: actor, tiempo y resultado | Consulta de auditoría (filtros de usuario, fecha y resultado) | Cumple (D-126) | `src/lib/supabase/auditoria.ts`; `src/pages/api/admin/auditoria.ts` | `src/lib/supabase/auditoria.test.ts` (filtros válidos); `tests/integration/auditoria-consulta.test.ts` |
| RF-18 | RF-18 (CU-11) | Ver indicadores agregados sin reidentificación | Indicadores agregados | Parcial | `src/lib/kpi/indicadores.ts`; `src/lib/supabase/kpi.ts`; `src/pages/api/indicadores.ts` | `tests/integration/kpi.test.ts`; `tests/e2e/indicadores-kin026.spec.ts`. Pendiente: KPI-P2, P3, S1, S2, S3 y S6 con fuente externa (D-108) |
| RF-19 | RF-19 (CU-12) | Exportar resultados sintéticos con formato controlado | Exportación estadística | Cumple | `src/lib/exportacion/agregar.ts`; `src/lib/exportacion/xlsx.ts`; `src/pages/api/exportacion.ts`; `supabase/migrations/00055_exportacion_estadistica.sql` | `tests/e2e/exportacion-kin027.spec.ts`; `src/lib/exportacion/xlsx.test.ts` |
| RF-20 | RF-20 | Cargar escenarios de prueba | Escenarios de prueba reproducibles (semilla fija) | Cumple | `scripts/seed/` (semilla fija) | `scripts/seed/generar-casos.test.ts`; `tests/integration/seed.test.ts` |
| RF-21 | RF-21 | Mostrar aviso no clínico | Aviso no clínico | Obsoleto (D-138) | Retirado por indicación de la comisión; los límites de uso siguen en `/manual` | `src/pages/_login.page.test.ts` (la franja no aparece); `src/manual/contenido.test.ts` |
| RF-22 | RF-22 (CU-01, CU-13) | Gestionar usuarios sintéticos: roles mínimos y revocación local | Usuarios sintéticos, roles y revocación | Parcial | `src/lib/admin/usuarios.ts`; `src/lib/supabase/admin-usuarios.ts`; `src/pages/api/admin/usuarios/[id]/revocar.ts`; `supabase/migrations/00031_admin_usuarios_transaccional.sql` | `tests/integration/admin-usuarios.test.ts`; `tests/integration/rol-jwt-sync.test.ts`; `tests/e2e/admin-kin028.spec.ts`. Pendiente: un token ya emitido sigue válido hasta 1 h (`jwt_expiry = 3600`; D-61) |
| RF-23 | RF-23 (CU-05) | Registrar destino externo a la red local | Destino fuera de la red local | Cumple | `src/lib/cama/intento.ts`; `supabase/migrations/00023_gestion_cama_clave_4.sql` | `tests/integration/gestion-cama.test.ts` (recinto tipo «clinica» como destino aceptado) |
| RF-24 | RF-24 (CU-20) | Registrar quién recibe la entrega | Quién recibe la entrega (receptor sintético, D-14) | Cumple | `src/lib/fat/entrega.ts`; `supabase/migrations/00046_entrega_sync.sql`; `supabase/migrations/00047_entrega_validar_rls.sql` | `tests/e2e/entrega.spec.ts`; `tests/integration/entrega-sync.test.ts` |
| RF-25 | RF-25 (CU-06) | Registrar fecha y hora programada del traslado | Fecha y hora programadas | Cumple | `src/lib/solicitud/programacion.ts`; `src/pages/api/solicitudes/programacion.ts`; `supabase/migrations/00051_programacion_clave_cama.sql` | `tests/integration/programacion-clave-cama.test.ts`; `src/lib/solicitud/programacion.test.ts` |
| RF-26 | RF-26 (CU-12) | Exportar datos agregados para el registro estadístico | Exportación agregada sin identificadores | Cumple | `src/lib/exportacion/agregar.ts`; `src/lib/exportacion/xlsx.ts` | `tests/integration/exportacion-estadistica.test.ts`; `src/lib/exportacion/exportacion.test.ts` |
| RF-27 | RF-27 (CU-05) | Registrar servicio, sala y cama asignados en destino | Servicio, sala y cama de destino | Cumple | `src/lib/cama/intento.ts`; `supabase/migrations/00024_intento_cama_rpc_unica_via.sql` | `tests/integration/gestion-cama.test.ts`; `src/lib/cama/intento.test.ts` |
| RF-28 | RF-28 (CU-05) | Registrar el rol que autoriza el traslado en destino | Rol que autoriza en destino | Cumple | `src/lib/cama/intento.ts`; `supabase/migrations/00049_cerrar_escrituras_directas.sql` (filtro de nombres en `receptor_cargo`) | `src/lib/cama/intento.test.ts` (detecta nombres); `tests/integration/gestion-cama.test.ts` («rejects a person's name as the authorizing role», RF-28). El criterio pide rol y no nombre; el cargo es texto, no catálogo (D-47) |
| RF-29 | RF-29 (CU-02) | Registrar el canal de ingreso de la solicitud | Canal de ingreso | Cumple | `supabase/migrations/00020_via_ingreso_catalogo.sql`; `src/lib/solicitud/alta.ts` | `tests/integration/registrar-solicitud.test.ts` (canal inválido no escribe) |
| RF-30 | RF-30 (CU-03, CU-07) | Registrar el tipo de móvil asignado (ATS, BAS o AVA) | Tipo de móvil compatible | Cumple | `src/lib/despacho/despacho.ts`; `supabase/migrations/00036_listar_moviles_compatibles.sql`; `src/pages/api/solicitudes/despacho/moviles.ts` | `tests/integration/despacho-moviles.test.ts`; `tests/integration/despacho-atomico.test.ts` |
| RF-31 | RF-31 (CU-03) | Registrar los requerimientos del traslado | Requerimientos del traslado | Cumple | `src/lib/solicitud/alta.ts`; `supabase/migrations/00053_alta_requerimientos.sql` | `tests/integration/alta-requerimientos.test.ts`; `tests/e2e/solicitud-alta-requerimientos.spec.ts` |
| RF-32 | RF-32 | Registrar el documento de salud que acompaña al paciente | Documento de salud que acompaña al paciente | Cumple | `src/pages/api/atenciones/[id]/checklist.ts`; `supabase/migrations/00039_fat_hitos_checklists.sql` | `tests/integration/fat-checklist.test.ts`; `tests/integration/fat-catalogos.test.ts` |
| RF-33 | RF-33 (CU-17; actualizado a nueve hitos) | Registrar los hitos horarios del traslado | Hitos horarios (nueve) | Cumple | `src/lib/fat/fat.ts`; `src/pages/api/atenciones/[id]/hitos.ts`; `supabase/migrations/00041_hitos_regreso_suspendida.sql` | `tests/integration/fat-hitos.test.ts`; `tests/integration/fat-paridad.test.ts`; `src/components/pwa/FatHitos.test.ts` |
| — | RF-34 | Operar la atención desde un dispositivo Android | PWA móvil | Parcial | `src/lib/pwa/`; `src/pages/pwa/` | E2E Chromium; [Android físico](requisitos.md#prueba-en-android-físico) | Falta Edge de escritorio |
| — | RF-35 (CU-22) | Registrar sin conexión y sincronizar después | Cola de la PWA sin conexión | Cumple | `src/lib/sync/cola.ts`; `src/lib/sync/sincronizador.ts`; `src/pages/api/sync.ts`; `supabase/migrations/00043_sincronizar_eventos.sql` | `tests/e2e/pwa-kin017.spec.ts`; `tests/e2e/sync-kin023.spec.ts` (CP-08) |
| — | RF-36 (CU-18) | Registrar controles de signos vitales en ruta | Control de signos con rangos | Cumple | `src/lib/fat/signos.ts`; `supabase/migrations/00044_control_signos_sync.sql` | `src/lib/fat/signos.test.ts` (CP-07, Glasgow); `tests/integration/control-signos-sync.test.ts`; `tests/e2e/registro-signos-incidente.spec.ts` |
| — | RF-37 (CU-19) | Registrar incidentes en ruta | Incidentes en ruta | Cumple (D-129) | `src/lib/fat/incidente.ts`; `supabase/migrations/00045_incidente_sync.sql`; `supabase/migrations/00071_suspension_solicitada.sql` | `tests/integration/incidente-sync.test.ts`; `src/lib/fat/incidente.test.ts`; `tests/integration/suspension-solicitada.test.ts` («impide continuar» pide la suspensión a la operadora) |
| — | RF-38 (CU-20, CU-21, CU-23) | Registrar receptor y cerrar la atención en destino | Receptor y cierre en destino | Cumple | `src/lib/fat/cierre.ts`; `src/pages/api/atenciones/[id]/cierre.ts`; `supabase/migrations/00048_cierre_atencion.sql` | `tests/e2e/cierre.spec.ts`; `tests/integration/cierre-atencion.test.ts` |
| — | RF-39 (CU-07, CU-16) | Autocompletar la FAT con los datos de la solicitud | FAT autocompletada | Parcial | `src/lib/supabase/fat.ts`; `src/lib/fat/fat.ts` | `tests/e2e/fat.spec.ts` (CP-05); `tests/integration/fat-esquema.test.ts`. Pendiente: KPI-P3 mide con fuente externa (D-108) |
| — | RF-40 (CU-02, CU-14) | Gestionar las claves de traslado como catálogo | Claves de traslado como catálogo | Cumple | `src/lib/admin/catalogos.ts`; `src/pages/api/admin/catalogos/index.ts`; `supabase/migrations/00032_admin_catalogos.sql` | `tests/integration/admin-catalogos.test.ts`; `tests/e2e/admin-kin028.spec.ts` |
| — | RF-41 (CU-05) | Registrar cada intento de solicitud de cama | Intentos de solicitud de cama | Cumple | `src/actions/registrar-intento-cama.ts`; `src/lib/cama/intento.ts`; `src/pages/api/intentos-cama.ts`; `supabase/migrations/00024_intento_cama_rpc_unica_via.sql` | `tests/e2e/gestion-cama.spec.ts` (CP-03); `tests/integration/gestion-cama.test.ts` |
| — | RF-42 (CU-09) | Exigir motivo de suspensión (clave 16) | Motivo obligatorio de suspensión | Cumple | `src/lib/solicitud/suspension.ts`; `src/pages/api/solicitudes/suspension.ts`; `supabase/migrations/00025_suspension_cupo_gestor.sql` | `tests/e2e/suspension.spec.ts` (CP-10); `tests/integration/suspension.test.ts` |

## Requisitos no funcionales (RNF)

| RNF (Inf. 1) | RNF (Inf. 2) | Requisito (texto del informe) | Etiqueta en repo | Estado | Implementación | Prueba |
|---|---|---|---|---|---|---|
| RNF-01 | RNF-01 (CU-01, CP-02) | No almacenar ni mostrar identificadores reales | No almacenar ni mostrar identificadores reales | Cumple | `src/lib/solicitud/pii.ts`; `supabase/migrations/00029_pii_texto_libre_solicitud.sql`; `supabase/migrations/00066_pii_evasiones.sql` | `src/lib/solicitud/pii.test.ts` (CP-02); `tests/integration/pii-evasiones.test.ts`; `tests/integration/registrar-solicitud.test.ts` |
| RNF-02 | RNF-02 (CP-11) | Validar transiciones y conservar eventos | Inmutabilidad de eventos | Cumple | `supabase/migrations/00005_evento_append_only.sql`; `supabase/migrations/00027_evento_sin_insert_cliente.sql`; `src/lib/estados.ts` | `tests/integration/evento-append-only.test.ts` (CP-11, D-20); `tests/integration/transiciones-solicitud.test.ts` |
| RNF-03 | RNF-03 (CU-15) | Cada acción tiene actor, fecha y resultado | Actor, tiempo y resultado | Cumple | `supabase/migrations/00006_evento_auditoria_intentos.sql`; `supabase/migrations/00016_evento_auditoria_sentencia.sql`; `src/lib/supabase/auditoria.ts` | `tests/integration/trazabilidad.test.ts`; `tests/integration/auditoria-consulta.test.ts` |
| RNF-04 | RNF-04 | Guía reproducible y respaldo del dataset sintético | Reproducibilidad (guía y semilla fija) | Cumple | `docs/despliegue.md`; `scripts/seed/` (EC-09) | `scripts/seed/persistencia.test.ts`; `tests/integration/seed.test.ts` |
| RNF-05 | RNF-05 | Escenario de caída y recuperación documentado | Continuidad (RB-01) | Parcial | `docs/operacion/runbooks.md` (RB-01) | Pendiente: CP-15 sin ejecutar; el ensayo local desechable no acredita la recuperación (staging descartado) |
| RNF-06 | RNF-06 | Tareas y métricas de tiempo/error definidas | Usabilidad (tareas y métricas) | Parcial | `docs/protocolo-evaluacion.md` | Pendiente: sesiones con participantes y resultados (KIN-035, KIN-036; G0) |
| RNF-07 | RNF-07 | Contraste mínimo 4,5:1, foco visible y navegación completa por teclado | Accesibilidad | Parcial | `src/styles/global.css` | `tests/e2e/accesibilidad-kin032.spec.ts`; `tests/e2e/axe-control.spec.ts`. Pendiente: axe en Chromium, sin WCAG integral |
| RNF-08 | RNF-08 (KPI-S2) | Listado y detalle responden en menos de 2 s con el dataset de prueba | Rendimiento (p95 < 2 s) | Cumple | `src/pages/api/bandeja.ts`; `src/lib/supabase/bandeja.ts` | Medición en producción con k6: `docs/rendimiento.md` (p95 995,5 ms y 920,0 ms); `scripts/k6/contrato.test.ts` |
| RNF-09 | RNF-09 | Código y datos separados; instrucciones claras | Mantenibilidad (dominio aislado) | Cumple | `src/lib/` (dominio sin framework) | `src/lib/dominio-imports.test.ts`; regla de imports en `eslint.config.js` |
| RNF-10 | RNF-10 | Puntos de extensión sin conexión real (Won't en esta etapa) | Puntos de extensión (Won't, ADR-06) | No verificable | `docs/adr/0006-sin-integracion-hhha.md` | Sin prueba ejecutable: no hay integración con el HHHA en esta etapa |
| RNF-11 | RNF-11 (CU-10, CP-17) | 100 % de los escenarios cargados se reconstruyen en orden cronológico con actor, marca temporal y resultado | Trazabilidad de los 200 casos sintéticos | Cumple | `src/lib/solicitud/historial.ts`; `src/lib/supabase/historial.ts` | `tests/integration/trazabilidad.test.ts` (CP-17) |
| RNF-12 | RNF-12 (CU-12) | Reportes agregados y revisión antes de publicar | Supresión de celdas de 1 a 4 casos | Cumple | `src/lib/kpi/indicadores.ts`; `src/lib/exportacion/agregar.ts` | `tests/integration/kpi.test.ts`; `tests/integration/exportacion-estadistica.test.ts` (CP-13) |
| — | RNF-13 | Autonomía sin conexión: ≥ 500 eventos en cola (≈ 8 h) | Cola local ordenada (500 eventos) | Cumple | `src/lib/sync/adaptadores/almacen-idb.ts`; `src/lib/sync/cola.ts` | `src/lib/sync/adaptadores/almacen-idb.test.ts`; `tests/e2e/sync-kin023.spec.ts` |
| — | RNF-14 (CU-22) | Latencia de sincronización: ≤ 60 s tras recuperar la conexión (KPI-S4) | Latencia de sincronización ≤ 60 s | Cumple | `src/lib/sync/sincronizador.ts` | `tests/e2e/sync-kin023.spec.ts` (CP-08, plazo de 60 s). D-108.4: KPI-S4 informativo en el tablero |
| — | RNF-15 (CP-09) | Idempotencia: reenviar un lote no crea filas (CP-09) | Reenvío idempotente (UUID del dispositivo) | Cumple | `src/lib/sync/protocolo.ts`; `supabase/migrations/00043_sincronizar_eventos.sql`; `supabase/migrations/00062_alta_idempotente.sql` | `tests/integration/sync-kin023.test.ts` (CP-09); `tests/integration/sync-rpc.test.ts` |
| — | RNF-16 | Uso táctil: objetivos ≥ 44 × 44 px; WCAG 2.2 AA | Objetivos táctiles ≥ 44 px | Cumple | `src/styles/global.css` (alto de 44 px en `select`, PR #167) | `tests/e2e/accesibilidad-kin032.spec.ts` (360 px). No certifica WCAG integral |

## Cambios de etiqueta respecto de la versión anterior

Las etiquetas de `docs/requisitos.md` cambiaron para alinearse con los informes. Esta tabla permite localizar las PR,
los comentarios y los issues que usen el texto anterior.

| ID | Etiqueta anterior en docs/requisitos.md | Etiqueta actual |
|---|---|---|
| RF-01 | Alta y folio | Crear solicitud con código sintético (folio) |
| RF-02 | Datos del alta y vía de ingreso | Origen y destino logístico |
| RF-04 | Bandeja de solicitudes | Propietario actual visible |
| RF-05 | Actualización en tiempo real | Próxima acción visible |
| RF-06 | Despacho (KIN-014) | Transiciones de estado permitidas |
| RF-08 | Exclusividad en el despacho | Despacho, llegada y entrega como eventos separados |
| RF-09 | Despacho (KIN-014) | Asignación de recurso sintético en despacho |
| RF-10 | Preparación en la FAT | Checklist de preparación |
| RF-11 | Excepciones (KIN-021) | Excepciones con motivo y responsable |
| RF-12 | Excepciones (KIN-021) | Replanificar sin borrar historial |
| RF-13 | Excepciones (KIN-021) | Cancelación o rechazo con motivo |
| RF-14 | Buscar por folio/código y filtrar por estado | Buscar por código o estado |
| RF-15 | Responsable y próxima acción | Filtrar por rol y propietario |
| RF-16 | Historial | Consultar historial completo |
| RF-18 | Indicadores | Indicadores agregados |
| RF-20 | Reconstrucción de los 200 casos | Escenarios de prueba reproducibles |
| RF-22 | Administración de usuarios | Usuarios sintéticos, roles y revocación |
| RF-23 | Gestión de cama | Destino externo a la red local |
| RF-24 | Entrega y receptor | Quién recibe la entrega |
| RF-25 | Fecha de programación | Fecha y hora programadas |
| RF-26 | CSV/XLSX sin identificadores | Exportación agregada sin identificadores |
| RF-27 | Servicio/sala/cama de destino | Servicio, sala y cama de destino |
| RF-28 | Cargo del receptor de un intento | Rol que autoriza en destino |
| RF-29 | Persistir el canal de ingreso | Canal de ingreso de la solicitud |
| RF-31 | Requerimientos del alta | Requerimientos del traslado |
| RF-32 | Checklist documental | Documento de salud que acompaña al paciente |
| RF-33 | Hitos de la FAT | Hitos horarios del traslado (nueve) |
| RF-34 | PWA instalable y táctil | Operar desde celular o tablet |
| RF-35 | Cola de la PWA sin conexión | Registrar sin conexión y sincronizar después |
| RF-36 | Control de signos | Control de signos con rangos |
| RF-37 | Incidente con descripción | Incidentes en ruta |
| RF-38 | Cierre y faltantes, incluso sin conexión | Receptor y cierre en destino |
| RF-39 | FAT sin copiar la solicitud | FAT autocompletada |
| RF-40 | Administración de catálogos | Claves de traslado como catálogo |
| RF-41 | Clave 4 condicionada a cama | Intentos de solicitud de cama |
| RF-42 | Motivo obligatorio en suspensión | Motivo obligatorio de suspensión |
| RNF-01 | Datos sintéticos en el alta | No almacenar ni mostrar identificadores reales |
| RNF-02 | Inmutabilidad de eventos | Validar transiciones y conservar eventos |
| RNF-03 | Actor, tiempo y resultado | Cada acción tiene actor, fecha y resultado |
| RNF-04 | Documentación final | Guía reproducible y respaldo del dataset sintético |
| RNF-05 | Evaluación en el piloto | Escenario de caída y recuperación documentado |
| RNF-06 | Evaluación en el piloto | Tareas y métricas de tiempo/error definidas |
| RNF-09 | Mantenibilidad: dominio aislado | Código y datos separados (dominio aislado) |
| RNF-10 | Alcance institucional | Puntos de extensión (Won't en esta etapa) |
| RNF-12 | Suprimir celdas de 1 a 4 casos | Privacidad de salida: supresión de celdas de 1 a 4 casos |
| RNF-13 | Cola ordenada | Autonomía sin conexión (≥ 500 eventos en cola) |
| RNF-14 | Historial inmutable (ADR-04) | Latencia de sincronización ≤ 60 s (KPI-S4) |
| RNF-15 | UUID y reenvío idempotente (ADR-04) | Idempotencia: reenvío sin filas nuevas |
| RNF-16 | Accesibilidad móvil | Uso táctil (objetivos ≥ 44 px) |

## Casos de uso (CU)

Inf. 1 no define CU. La referencia es el catálogo del Inf. 2, Tabla 13, con su especificación en la Tabla 14 a 18 y el
Anexo B (Tabla 76).

| CU | Caso de uso (Inf. 2, Tabla 13) | Estado | Implementación | Prueba |
|---|---|---|---|---|
| CU-01 | Iniciar sesión | Cumple | `src/lib/login.ts`; `src/pages/api/auth/login.ts`; `src/middleware.ts` | `tests/integration/bloqueo-login.test.ts`; `tests/integration/auditoria-login.test.ts`; `src/pages/_login.api.test.ts` |
| CU-02 | Registrar solicitud de traslado | Cumple | `src/actions/registrar-solicitud.ts`; `src/pages/api/solicitudes.ts`; `src/components/consola/FormularioAltaSolicitud.tsx` | `tests/integration/registrar-solicitud.test.ts`; `tests/e2e/solicitud-alta-requerimientos.spec.ts` (fecha y hora, borrador tras recarga y reintento que recupera el mismo folio); `src/components/consola/validacion-alta.test.ts`. Pasos 4b y 6 difieren del Informe 2 (ver erratas) |
| CU-03 | Evaluar factibilidad de la solicitud | Cumple | `src/lib/solicitud/evaluacion.ts`; `src/pages/api/solicitudes/evaluacion.ts` | `src/lib/solicitud/evaluacion.test.ts`; `tests/integration/programar-rechazar.test.ts` |
| CU-04 | Rechazar solicitud con motivo | Cumple | `src/lib/solicitud/evaluacion.ts` | `tests/integration/programar-rechazar.test.ts` |
| CU-05 | Gestionar solicitud de cama (clave 4) | Cumple | `src/actions/registrar-intento-cama.ts`; `src/lib/cama/intento.ts`; `src/pages/api/intentos-cama.ts`; `src/pages/api/suspensiones-cama.ts` | `tests/e2e/gestion-cama.spec.ts` (CP-03); `tests/integration/gestion-cama.test.ts` |
| CU-06 | Programar traslado | Cumple | `src/lib/solicitud/programacion.ts`; `src/pages/api/solicitudes/programacion.ts` | `tests/integration/programacion-clave-cama.test.ts`; `src/lib/solicitud/programacion.test.ts` |
| CU-07 | Asignar móvil y tripulación (despacho) | Cumple | `src/lib/despacho/despacho.ts`; `src/pages/api/solicitudes/despacho.ts`; `src/pages/api/solicitudes/despacho/tripulantes.ts` | `tests/integration/despacho-atomico.test.ts`; `tests/integration/despacho-concurrencia.test.ts` (CP-04); `tests/e2e/despacho-consola.spec.ts` |
| CU-08 | Consultar bandeja en tiempo real | Cumple | `src/lib/solicitud/bandeja.ts`; `src/lib/supabase/bandeja.ts`; `src/pages/api/bandeja.ts`; `supabase/migrations/00034_bandeja_realtime.sql` | `tests/integration/bandeja-realtime.test.ts`; `tests/e2e/bandeja.spec.ts` |
| CU-09 | Suspender traslado (clave 16) | Cumple | `src/lib/solicitud/suspension.ts`; `src/pages/api/solicitudes/suspension.ts`; `supabase/migrations/00040_suspension_reprogramacion.sql` | `tests/e2e/suspension.spec.ts` (CP-10); `tests/integration/suspension.test.ts` |
| CU-10 | Consultar historial de trazabilidad y registrar la consulta en auditoría | Cumple | `src/lib/solicitud/historial.ts`; `src/lib/supabase/historial.ts`; `src/pages/consola/historial/[id].astro` | `src/pages/_historial.page.test.ts` (postcondición de auditoría); `tests/integration/historial.test.ts`; `tests/integration/historial-cronologia.test.ts`; `tests/integration/trazabilidad.test.ts` |
| CU-11 | Consultar indicadores (KPI) | Parcial | `indicadores.ts`; `tendencias.ts`; `api/indicadores.ts`; `consola/indicadores.astro` | Integración KPI y E2E indicadores. Pendiente: fuentes externas (D-108) |
| CU-12 | Exportar registro estadístico agregado | Cumple | `src/lib/exportacion/agregar.ts`; `src/lib/exportacion/xlsx.ts`; `src/pages/api/exportacion.ts` | `tests/e2e/exportacion-kin027.spec.ts` (CP-13); `tests/integration/exportacion-estadistica.test.ts` |
| CU-13 | Administrar usuarios y roles | Parcial | `src/lib/admin/usuarios.ts`; `src/pages/admin/usuarios/nueva.astro`; `src/pages/api/admin/usuarios/[id]/cambiar.ts`; `src/pages/api/admin/usuarios/[id]/revocar.ts` | `tests/integration/admin-usuarios.test.ts`; `tests/integration/rol-jwt-sync.test.ts`. Pendiente: D-61 (token vigente hasta expirar) |
| CU-14 | Administrar catálogos | Cumple | `src/lib/admin/catalogos.ts`; `src/pages/api/admin/catalogos/index.ts` | `tests/integration/admin-catalogos.test.ts`; `tests/integration/auditoria-catalogos.test.ts` |
| CU-15 | Consultar bitácora de auditoría | Cumple (D-126) | `src/lib/supabase/auditoria.ts`; `src/pages/api/admin/auditoria.ts`; `src/pages/admin/auditoria.astro` | `src/lib/supabase/auditoria.test.ts` (filtros); `tests/integration/auditoria-consulta.test.ts`; `src/pages/_admin-auditoria.api.test.ts` |
| CU-16 | Consultar FAT asignada (autocompletada) | Cumple | `src/lib/supabase/fat.ts`; `src/lib/fat/fat.ts` | `tests/e2e/fat.spec.ts`; `tests/e2e/pwa-kin016.spec.ts` (Chromium sin red, navegación canónica servida por el Service Worker con folio y código sintético); `tests/integration/fat-lectura.test.ts` |
| CU-17 | Registrar hitos del traslado | Cumple | `src/lib/fat/fat.ts`; `src/pages/api/atenciones/[id]/hitos.ts`; `src/components/pwa/FatHitosCola.tsx` | `tests/integration/fat-hitos.test.ts`; `src/components/pwa/FatHitos.test.ts`; `src/lib/fat/fat.test.ts` |
| CU-18 | Registrar control de signos vitales | Cumple | `src/lib/fat/signos.ts`; `src/components/pwa/RegistroSignosIncidente.tsx`; `supabase/migrations/00044_control_signos_sync.sql` | `src/lib/fat/signos.test.ts`; `tests/integration/control-signos-sync.test.ts`; `tests/e2e/registro-signos-incidente.spec.ts` |
| CU-19 | Registrar incidente en ruta | Cumple (D-129) | `src/lib/fat/incidente.ts`; `supabase/migrations/00071_suspension_solicitada.sql`; `src/pages/consola/solicitudes/index.astro` (aviso a la operadora) | `tests/integration/incidente-sync.test.ts`; `tests/integration/suspension-solicitada.test.ts`; `tests/e2e/registro-signos-incidente.spec.ts` |
| CU-20 | Registrar entrega y receptor | Cumple | `src/lib/fat/entrega.ts`; `src/components/pwa/RegistroEntrega.tsx`; `supabase/migrations/00046_entrega_sync.sql` | `tests/e2e/entrega.spec.ts`; `tests/integration/entrega-sync.test.ts`; `src/lib/fat/registro-entrega.test.ts` |
| CU-21 | Cerrar atención de traslado | Cumple | `src/lib/fat/cierre.ts`; `src/pages/api/atenciones/[id]/cierre.ts`; `supabase/migrations/00048_cierre_atencion.sql` | `tests/e2e/cierre.spec.ts`; `tests/integration/cierre-atencion.test.ts`; `src/lib/fat/cierre-endpoint.test.ts` |
| CU-22 | Sincronizar registros sin conexión | Cumple | `src/pages/api/sync.ts`; `src/lib/sync/sincronizador.ts`; `supabase/migrations/00043_sincronizar_eventos.sql` | `tests/e2e/sync-kin023.spec.ts` (CP-08); `tests/integration/sync-kin023.test.ts` (CP-09) |
| CU-23 | Completar datos faltantes | Cumple | `src/lib/fat/cierre.ts`; `src/components/pwa/CierreAtencion.tsx` | `src/components/pwa/CierreAtencion.test.ts`; `tests/integration/cierre-atencion.test.ts`. Regla de D-106 |

## Historias de usuario (HU)

| HU (Inf. 1, §3.2) | Historia (resumen) | Casos de uso (Inf. 2, Tabla 84) | Estado | Implementación | Prueba |
|---|---|---|---|---|---|
| HU-01 | Crear solicitud sin exponer datos del paciente | CU-02 | Cumple | `src/actions/registrar-solicitud.ts`; `src/lib/solicitud/pii.ts` | `src/lib/solicitud/pii.test.ts`; `tests/integration/registrar-solicitud.test.ts` |
| HU-02 | Propietario y próxima acción visibles | CU-07, CU-08 | Cumple | `src/lib/solicitud/bandeja.ts` | `src/lib/solicitud/bandeja-propietario.test.ts`; `tests/integration/bandeja-realtime.test.ts` |
| HU-03 | Reconstruir la secuencia completa | CU-10 | Cumple | `src/lib/solicitud/historial.ts` | `tests/integration/trazabilidad.test.ts` (CP-17) |
| HU-04 | Aceptación de la entrega separada de la llegada | CU-17, CU-20 | Cumple | `src/lib/fat/entrega.ts`; `src/lib/fat/fat.ts` | `tests/e2e/entrega.spec.ts`; `tests/integration/entrega-sync.test.ts` |
| HU-05 | Excepciones sin borrar historia | CU-04, CU-09 | Cumple | `src/lib/solicitud/suspension.ts`; `src/lib/solicitud/evaluacion.ts` | `tests/integration/programar-rechazar.test.ts`; `tests/integration/suspension.test.ts` |
| HU-06 | Ver solo lo que corresponde al rol | CU-01, CU-13 | Cumple | `src/middleware.ts`; `supabase/migrations/00001_rls_por_roles.sql` | `tests/integration/rls.test.ts`; `tests/integration/fat-rls.test.ts`; `tests/e2e/matriz-roles.spec.ts` |
| HU-07 | Indicadores agregados sin identificar personas | CU-11 | Cumple | `src/lib/kpi/indicadores.ts` | `tests/integration/kpi.test.ts` |
| HU-08 | Auditoría de cambios y accesos | CU-15 | Cumple | `src/lib/supabase/auditoria.ts`; `src/middleware.ts` (D-49) | `tests/integration/auditoria-consulta.test.ts`; `tests/e2e/acceso-admin.spec.ts` |
| HU-09 | Registrar los hitos del traslado | CU-17 | Cumple | `src/lib/fat/fat.ts` | `tests/integration/fat-hitos.test.ts` |
| HU-10 | Exportar datos agregados sin redigitación | CU-12 | Cumple | `src/lib/exportacion/agregar.ts` | `tests/integration/exportacion-estadistica.test.ts`; `tests/e2e/exportacion-kin027.spec.ts` |

## Casos de prueba (CP)

Inf. 1 no define CP. La referencia es la Tabla 33 del Inf. 2.

| CP (Inf. 2, Tabla 33) | Tipo | Qué verifica (resumen) | CU / RF / RNF (Tabla 33) | Estado | Implementación | Prueba |
|---|---|---|---|---|---|---|
| CP-01 | E2E | Registrar solicitud clave 6: estado Registrada, folio y evento; visible en bandeja en ≤ 5 s | CU-02 / RF-01 | Cumple | `src/actions/registrar-solicitud.ts` | `tests/e2e/bandeja.spec.ts` mide desde el envío hasta comprobar folio y estado Registrada en una bandeja filtrada por el código sintético, y consulta el evento de alta en PostgreSQL |
| CP-02 | Unitaria | Valor con formato de RUT en observaciones: advertencia y no se guarda sin confirmación | CU-02 / RNF-01 | Obsoleto (D-42) | `src/lib/solicitud/pii.ts` | `src/lib/solicitud/pii.test.ts` («detecta un RUN con puntos y guion»). D-42: bloqueo 422 sin confirmación |
| CP-03 | E2E | Clave 4: dos intentos sin cama y uno aceptado; destino final = recinto que aceptó | CU-05 / RF-41 | Cumple | `src/lib/cama/intento.ts`; `supabase/migrations/00024_intento_cama_rpc_unica_via.sql` | `tests/e2e/gestion-cama.spec.ts` |
| CP-04 | Integración | Dos operadoras despachan el mismo móvil: una confirma y la otra falla | CU-07 / RF-09 | Cumple | `src/lib/despacho/despacho.ts`; `supabase/migrations/00035_despacho_atomico.sql` | `tests/integration/despacho-concurrencia.test.ts` |
| CP-05 | E2E | Despachar y abrir FAT en PWA sin digitar datos | CU-07 / RF-39 | Cumple (local) | `src/lib/supabase/fat.ts`; `src/lib/fat/fat.ts` | E2E FAT: 1/1 con cuenta sintética; omitido en la suite sin clave local |
| CP-06 | Integración | Registrar «entrega» antes de «llegada»: transición rechazada | CU-17 / RF-33 | Cumple | `supabase/migrations/00042_hitos_regreso_suspendida_guardas.sql` (`hito_fuera_de_orden`) | `tests/integration/fat-hitos.test.ts` registra hasta «transporte», comprueba que el rechazo conserva estados, hitos y eventos, y confirma que la entrega procede después de «llegada» |
| CP-07 | Unitaria | Glasgow 18 y SAT 120: ambos rechazados con mensaje de rango | CU-18 / RF-36 | Cumple | `src/lib/fat/signos.ts`; `supabase/migrations/00044_control_signos_sync.sql` | `src/lib/fat/signos.test.ts` (Glasgow 18); `tests/integration/control-signos-sync.test.ts` (SAT 120 en lote, piso SQL `dato_invalido`) |
| CP-08 | Sin conexión | Desconectar; registrar 3 hitos, 2 controles y la entrega; reconectar: todo sincronizado en ≤ 60 s | CU-22 / RNF-13 | Cumple | `src/lib/sync/sincronizador.ts`; `src/lib/sync/cola.ts` | `tests/e2e/sync-kin023.spec.ts` (`PLAZO_SINCRONIZACION_MS = 60_000`) |
| CP-09 | API | Enviar el mismo lote dos veces: segunda respuesta «duplicados», sin filas nuevas | CU-22 / RNF-15 | Cumple | `src/pages/api/sync.ts`; `supabase/migrations/00043_sincronizar_eventos.sql` | `tests/integration/sync-kin023.test.ts` |
| CP-10 | E2E | Suspender sin motivo: bloqueado; con motivo «móvil»: estado Suspendida y aviso | CU-09 / RF-42 | Cumple | `src/lib/solicitud/suspension.ts` | `tests/e2e/suspension.spec.ts` |
| CP-11 | Integración | UPDATE sobre `evento` como administrador: rechazado por trigger; intento auditado | RNF-02 | Cumple (D-20) | `supabase/migrations/00005_evento_append_only.sql`; `supabase/migrations/00016_evento_auditoria_sentencia.sql` | `tests/integration/evento-append-only.test.ts`. D-20: sin efecto y sin error (no-op silencioso) |
| CP-12 | Integración | Tripulante consulta atención no asignada: 0 filas | HU-06 / RLS | Cumple | `supabase/migrations/00001_rls_por_roles.sql`; `supabase/migrations/00009_rls_buenas_practicas.sql` | `tests/integration/fat-rls.test.ts` («crew cannot read milestones of an unassigned attention») |
| CP-13 | E2E | Exportar noviembre: sin columnas identificables; hash registrado; < 30 s | CU-12 / RNF-12 | Cumple | `src/lib/exportacion/agregar.ts`; `supabase/migrations/00061_registro_exportacion_servidor.sql` | `tests/e2e/exportacion-kin027.spec.ts` (SHA-256); `tests/integration/exportacion-estadistica.test.ts` |
| CP-14 | Carga | 50 usuarios virtuales durante 10 min en bandeja y detalle: p95 < 2 s; 0 % de errores | KPI-S2 | Parcial (D-123) | `scripts/k6/`; `src/pages/api/bandeja.ts` | Medición en producción: fallos de 0,0216 % y 0,0390 % (`docs/rendimiento.md`). No cumple el 0 % nominal (D-123); SLA operativo ≤ 0,05 % |
| CP-15 | Recuperación | Restaurar el respaldo de la noche anterior en staging: operativo en < 4 h; conteos coincidentes | SLA-01 | No verificable | `docs/operacion/runbooks.md` (RB-01) | Sin ejecutar: staging descartado (`docs/requisitos.md`). El ensayo local desechable no acredita la recuperación |
| CP-16 | Seguridad | Acceder a /admin con sesión de tripulación: redirección y registro en auditoría | CU-01 / ASVS | Cumple (D-49) | `src/middleware.ts` | `tests/e2e/acceso-admin.spec.ts`; `src/middleware.test.ts` |
| CP-17 | Aceptación | Reconstruir desde eventos las 200 solicitudes de la semilla, con actor y resultado | CU-10 / RNF-11 | Cumple | `src/lib/solicitud/historial.ts`; `scripts/seed/` | `tests/integration/trazabilidad.test.ts` |

Erratas del Inf. 2 que afectan a esta matriz: `docs/fe-de-erratas-informe-2.md`.
