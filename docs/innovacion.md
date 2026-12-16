# KIN-046 — Argumento de innovación y diferenciación frente a soluciones existentes

## Índice

1. [Resultado observable](#resultado-observable)
2. [Origen y trazabilidad](#origen-y-trazabilidad)
3. [Alcance y fuera de alcance](#alcance-y-fuera-de-alcance)
4. [Dependencias y responsable de decisión](#dependencias-y-responsable-de-decisión)
5. [Criterios de aceptación](#criterios-de-aceptación)
   - [Antecedentes revisados](#antecedentes-revisados)
   - [Comparación con las alternativas](#comparación-con-las-alternativas)
   - [Innovación demostrada en el prototipo](#innovación-demostrada-en-el-prototipo)
   - [Potencial declarado sin evidencia](#potencial-declarado-sin-evidencia)
6. [Verificación](#verificación)
7. [Riesgos y reversión](#riesgos-y-reversión)

## Resultado observable

Para EA5 3.1.2.4, el argumento de innovación es la combinación de tres decisiones en un mismo flujo de traslado:
la tripulación registra sin red en acciones cubiertas por la cola, los reenvíos no duplican un mismo evento y el
historial resultante se conserva con acceso por rol. Las evidencias se detallan abajo. Esto demuestra un diseño
implementado en el prototipo, no novedad de mercado ni superioridad frente a la operación actual o a un HIS.

## Origen y trazabilidad

- Fuente: [issue #56 (KIN-046)](https://github.com/sebitabravo/kintumed/issues/56), Epic 4, Evaluación y entrega.
- Origen: guía ES3 y decisión escrita del usuario del 8 de octubre de 2026 (fila D-10 de `docs/decisiones.md`).
- Indicador EA5 3.1.2.4 y gate G7 ([puntos de control](requisitos.md#puntos-de-control-gates-g0-a-g7)). El issue no
  asigna CU, CP, HU, KPI, SLA, EC ni ADR.

## Alcance y fuera de alcance

La comparación se limita a coordinación y trazabilidad de traslados en un prototipo con datos sintéticos, sin
identificadores reales y sin uso clínico (`README.md#restricciones-del-proyecto`). No entra el Excel original ni ningún
dato real, ni
siquiera agregado, al repositorio, a `scripts/seed/`, a `docs/`, a un issue ni a una captura (fila D-11 de
`docs/decisiones.md`).
Quedan fuera, salvo aprobación separada, la integración con el HIS o la ficha clínica, el GPS, la firma electrónica
y las decisiones clínicas. La decisión vigente de no integrar sistemas del hospital consta en
`docs/adr/0006-sin-integracion-hhha.md:5-11`.

## Dependencias y responsable de decisión

El issue no tiene dependencias técnicas. La unidad debe aportar evidencia anonimizada de las entrevistas y confirmar
que la descripción del flujo la representa. El docente debe validar el alcance y las fuentes de la comparación,
revisar el argumento para EA5 y dejar constancia del resultado y la fecha. Ninguna de esas revisiones se da por hecha.

## Criterios de aceptación

### Antecedentes revisados

Búsqueda en internet del 16-dic-2026. Solo se citan textos que se pudieron leer en su fuente. Es una revisión acotada,
no sistemática: no permite afirmar que no exista otro sistema igual.

| Antecedente | Qué informa la fuente | Relación con Kintumed |
|---|---|---|
| Plataforma de la UGCC, Minsal ([BioBioChile, 18-ene-2026][bbcl]) | Coordina traslados de pacientes estabilizados con un software en uso desde 2010. Los traslados efectivos promedian 11 % en la última década. La Contraloría observó en 2022 que un módulo funciona solo como bitácora. El reemplazo iniciado en 2020 se detuvo en 2022. | Cada acción es un evento con actor y hora que no se puede editar. Kintumed no ve camas reales ni está conectado a la UGCC. |
| Gestión de camas SIGICAM, Chile ([Medwave, 2022][medwave]) | Implementado en tres hospitales, con solicitud, asignación, traslado y egreso. La adopción se reportó como positiva. No presenta cifras de impacto. | Alcance distinto: camas dentro del hospital. Kintumed sigue el viaje. Comparten la brecha de medir el impacto. |
| Fichas electrónicas en ambulancias, EE. UU. y Canadá ([Landman y otros, 2012][landman]) | Entrevistas a 23 líderes de 20 agencias. Problemas: costo, mala interfaz, cobertura móvil e integración con hospitales. La mayoría imprimía copias para el traspaso. | Cola sin conexión para hitos, signos, entrega e incidentes; FAT autocompletada e imprimible (D-134). La integración queda fuera de alcance (ADR-06). |
| Traslados entre hospitales, EE. UU. ([Henry y otros, 2024][henry]) | Encuesta a 141 médicos y 17 entrevistas. Coordinar exige muchas llamadas y no hay información previa de camas. Los centros de traslado redujeron el trabajo administrativo. | Registra cada intento de cupo en el historial de la solicitud. La consulta del cupo ocurre fuera del sistema. |

Límites de estas fuentes: el 11 % proviene de la Subsecretaría de Redes Asistenciales según el reportaje, que no define
cómo se calcula. Los estudios extranjeros describen otros sistemas de salud. Ninguno evaluó a Kintumed.

[bbcl]: https://www.biobiochile.cl/especial/bbcl-investiga/noticias/articulos/2026/01/18/el-prevenible-costo-de-la-ley-de-urgencia-las-fallas-por-las-que-fonasa-paga-millones-a-privados.shtml
[medwave]: https://www.medwave.cl/enfoques/comunicacionesbreves/2618.html
[landman]: https://pmc.ncbi.nlm.nih.gov/articles/PMC3293855/
[henry]: https://pmc.ncbi.nlm.nih.gov/articles/PMC11418862/

### Comparación con las alternativas

**Papel más Excel de la unidad.** El issue identifica esta combinación como referencia. El repositorio cita las
plantillas en blanco de operadora y FAT (`docs/modelo.md:54-56`) y documenta la estructura mensual de la planilla
(`docs/especificacion-exportacion.md:3-12`). No documenta quién transcribe, cuándo ni cómo se corrige una discrepancia.
El contraste verificable es que Kintumed registra eventos durante el traslado además de producir una salida agregada
con hojas mensuales y encabezados no identificables (`docs/especificacion-exportacion.md:7-12,19-24,58-62`). No se
atribuye a la planilla local ausencia de permisos, historial o manejo de duplicados.

**Módulos de coordinación de HIS comerciales.** El issue pide este contraste, pero no identifica módulo, versión ni
configuración. La diferencia de alcance verificable es que Kintumed ensaya el flujo de traslados sin depender de una
integración con sistemas hospitalarios (`docs/adr/0006-sin-integracion-hhha.md:5-11`); no se ofrece como sustituto del
HIS. Sin manual oficial o demostración trazable de un módulo seleccionado, no se le atribuyen ni se le niegan
funciones de coordinación, operación sin red o auditoría.

Para comparar sin cambiar de criterio entre alternativas, usar el mismo caso sintético y observar tres tareas:

- **Registrar durante un corte y reconciliar al volver la red.** Contrastar cómo se anotan y consolidan los cambios
  en papel y planilla, y probar en el módulo HIS qué puede registrarse sin conexión y cómo trata un reenvío idéntico.
- **Reconstruir un traslado y revisar quién puede ver qué.** Contrastar qué documentos o registros permiten ordenar
  los hitos, identificar al actor y recuperar una corrección. Verificar permisos por perfil en ambos comparadores.
- **Entregar un resumen mensual y revisar el rastro de acceso.** Contrastar la salida agregada ante conteos pequeños
  y qué accesos o denegaciones se pueden consultar. Distinguir lo observado de lo no documentado.

### Innovación demostrada en el prototipo

Las referencias muestran implementación y cobertura de pruebas existente. Esta entrega documental no vuelve a
correr las pruebas funcionales ni presenta resultados de operación real. La demo sintética de KIN-024 documentada
en `README.md#demo` muestra el flujo general. Los mecanismos y sus límites son:

1. **Cola sin conexión y sincronización idempotente.** La PWA asigna un UUID y persiste eventos en IndexedDB para
   reenviarlos al reconectar (`src/lib/sync/cola.ts:103`, `src/lib/sync/adaptadores/almacen-idb.ts:64-69,250-255`,
   `src/lib/sync/store-cola.ts:178`). El servidor reconoce el mismo UUID con igual actor y carga como duplicado,
   sin insertar otro evento; con contenido distinto lo deja en revisión
   (`supabase/migrations/00054_dispositivo_en_sync.sql:240-259`). Hay casos para reconexión y respuesta perdida
   (`tests/e2e/sync-kin023.spec.ts:112`, `tests/integration/sync-kin023.test.ts:325`). No implica que toda la aplicación
   funcione sin red.
2. **Historial de eventos inmutable en el flujo de aplicación.** Cada evento conserva actor, origen y fecha de
   ocurrencia (`src/db/schema.ts:452-457`). El cliente no puede insertar directamente en `evento`; los disparadores
   de base rechazan `UPDATE`, `DELETE` y `TRUNCATE`
   (`supabase/migrations/00027_evento_sin_insert_cliente.sql:1-8`,
   `supabase/migrations/00005_evento_append_only.sql:24-30` y
   `supabase/migrations/00007_evento_rechazar_truncate.sql:18-20`).
   La evidencia cubre esa tabla, no inmutabilidad de todo el sistema ni garantías criptográficas.
3. **Trazabilidad con seguridad por fila (RLS) según rol.** Las políticas separan lectura de atenciones y de eventos:
   tripulación ve las atenciones asignadas y, en `evento`, los registros cuyo actor es el propio usuario
   (`supabase/migrations/00001_rls_por_roles.sql:308-312,330-334`). CP-12 comprueba la diferencia entre atención
   asignada y ajena (`tests/integration/rls.test.ts:796-812`). El permiso no depende solo de ocultar pantallas.
4. **Supresión de datos pequeños (RNF-12).** En indicadores, una celda con uno a cuatro casos oculta tanto el
   conteo como el valor; cero se presenta como «sin datos» (`src/lib/kpi/filtros.ts:5,97-105`). Se evitan además
   pares «parte de total» que revelen un conteo pequeño por diferencia (`src/lib/kpi/indicadores.ts:106-109`).
   Esto reduce la exposición en esos resultados, no prueba anonimato ni se presume aplicable a toda salida.
5. **Accesibilidad auditada con criterios WCAG 2.2 AA.** KIN-032 documenta auditorías automatizadas con axe y
   comprobaciones de foco, teclado y objetivos táctiles en las rutas inventariadas
   (`tests/e2e/_accesibilidad.ts:7,53-60`, `tests/e2e/accesibilidad-kin032.spec.ts:49-54,334-351`). Su alcance es el
   de las reglas y estados cubiertos; no equivale a una certificación completa ni a una prueba con usuarios.
6. **Datos sintéticos por diseño.** La tabla de pacientes exige un código `PAC-` seguido de dígitos y el marcador
   sintético verdadero (`src/db/schema.ts:199-208`). El generador crea esos códigos y marca los casos
   (`scripts/seed/generar-casos.ts:313-314`); su prueba comprueba que los textos del conjunto estén en la lista
   permitida y que no haya RUT (`scripts/seed/generar-casos.test.ts:134-148`). No es una garantía general contra
   el ingreso de datos reales.
7. **Auditoría de accesos separada del historial del traslado.** Se registran inicios de sesión exitosos,
   rechazados o bloqueados, y denegaciones por rol a sesiones autenticadas
   (`src/pages/api/auth/login.ts:113-141`, `src/middleware.ts:164`, `src/lib/supabase/auditoria.ts:19-27`). La consulta
   en la aplicación se restringe a jefatura y administración (`src/lib/supabase/auditoria.ts:46-49`,
   `src/pages/api/admin/auditoria.ts:27-29`); no equivale a registrar todas las lecturas ni todas las visitas.

### Potencial declarado sin evidencia

**Pendiente de validación con el docente / la unidad:**

- **Ajuste al trabajo actual.** Aportar una síntesis anonimizada y autorizada de las entrevistas: fecha, perfil
  no identificable, método y hallazgos sobre uso de papel y planilla, correcciones, roles y manejo de cortes.
  Confirmarla con la unidad sin adjuntar registros reales, extractos identificables ni la planilla original.
- **Menor esfuerzo y menos duplicados operativos.** Medir la reconstrucción del mismo traslado sintético en ambos
  flujos con el mismo guion. Registrar tiempos, errores y discrepancias por sesión. KPI-P2 es una meta de evaluación,
  no un resultado (`docs/requisitos.md#indicadores-kpi`). La idempotencia de un UUID no mide errores de digitación ni
  duplicados
  del flujo completo.
- **Diferenciación frente a módulos HIS.** Acordar con el docente una muestra y documentar la versión y configuración
  de cada módulo con manual oficial o demo verificable. Ejecutar las tres tareas de comparación con datos sintéticos
  o declarar explícitamente cada capacidad no comprobada. No extrapolar un módulo a todos los HIS.
- **Accesibilidad completa y adopción.** Completar revisión manual de criterios no automatizables, con tecnologías de
  asistencia, y una prueba de tareas en entorno sintético con participantes autorizados. No hay base para afirmar
  adopción, impacto clínico, ahorros ni mejoras de tiempos en operación real.

## Verificación

- Entregable: `docs/innovacion.md`. Fuentes de esta versión: issue #56 y referencias de archivo y línea del repositorio.
- Comparación: documentada con alcance y brechas explícitos. No se acredita evidencia de entrevistas ni de módulos
  comerciales concretos en esta entrega.
- Revisión del docente: pendiente. Para G7, registrar fecha, resultado, fuentes aceptadas y observaciones pendientes.

## Riesgos y reversión

- Una comparación sin respaldo, una afirmación de cumplimiento legal o una promesa clínica pueden inducir a error.
  Si una fuente no alcanza, retirar la afirmación o marcarla como pendiente antes de presentar el documento.
- Si un insumo contiene datos reales, excluirlo de inmediato y no publicarlo. Si ya se expuso, avisar al responsable
  sin reproducirlo y coordinar su retiro. Ningún anexo requiere el Excel original ni una captura de operación real.
