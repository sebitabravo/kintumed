# KIN-045 — Sustentabilidad de Kintumed

Evaluación del proyecto de título TIHI84 (INACAP Temuco). El piloto usa solo datos sintéticos, sin identificadores
reales y sin uso clínico. Quedan fuera la planilla original de la unidad, la integración con el HIS o la ficha
clínica, el GPS, la firma electrónica y las decisiones clínicas (#55; README, introducción y «Restricciones del
proyecto»).

**Trazabilidad:** [KIN-045 (#55)][issue-55] pide las cinco evaluaciones de la ES3 (EA5 3.1.2.5) y las vincula con
RNF-04 (documentación), EA5 3.1.1.1 y G7 (informe final y transferencia;
[RNF](requisitos.md#requisitos-no-funcionales-rnf) y [gates](requisitos.md#puntos-de-control-gates-g0-a-g7)). Esto es
un insumo para G7, no una aprobación. **Pendiente de validación con la unidad / el docente:** el docente debe
revisar las cinco evaluaciones y dejar constancia de la revisión y su fecha.

**Índice**

1. [Técnica](#1-técnica)
2. [Operativa](#2-operativa)
3. [Económica](#3-económica)
4. [Legal](#4-legal)
5. [Evaluación ambiental](#5-evaluación-ambiental)

## 1. Técnica

**Argumento.** La arquitectura se puede reproducir en desarrollo sin depender de servicios del hospital. La PWA
separa la captura del envío para los escenarios sintéticos sin señal y el acceso se controla en dos capas.

**Evidencia.**

- **Modelo y trazabilidad.** El modelo separa la solicitud de la atención (Ficha de Atención de Traslado, FAT): la
  atención referencia a una única solicitud sin volver a copiar sus campos (`docs/modelo.md:5-10`,
  `src/db/schema.ts:364-374`). `paciente` exige un código sintético y `es_sintetico = true`, sin columnas de nombre,
  apellidos ni RUT (`src/db/schema.ts:195-209`). El historial usa eventos con UUID asignado por el cliente y
  bloquea su actualización y borrado mediante triggers (ADR-04, `docs/adr/0004-historial-eventos-inmutable.md:5-19`;
  `src/db/schema.ts:442-456`, `supabase/migrations/00005_evento_append_only.sql:24-30`).
- **Cola sin conexión.** El ADR-01 define la PWA offline-first (`docs/adr/0001-pwa-offline-first.md:5-13`). La
  implementación guarda eventos en IndexedDB y los indexa por cuenta (`src/lib/sync/adaptadores/almacen-idb.ts:64-69`).
  El sincronizador selecciona y envía lotes (`src/lib/sync/sincronizador.ts:139-162`); `POST /api/sync` llama a la
  función de base que reconoce reenvíos por UUID (`src/pages/api/sync.ts:15-35`,
  `supabase/migrations/00043_sincronizar_eventos.sql:436-457`). El repositorio incluye un escenario de reconexión;
  su existencia no demuestra el desempeño en campo (`tests/e2e/sync-kin023.spec.ts:111-128`).
- **Autorización.** El servidor aplica roles por ruta (RBAC); PostgreSQL aplica seguridad por fila (RLS), incluida la
  visibilidad de solicitudes según la asignación de tripulación (ADR-05,
  `docs/adr/0005-autorizacion-doble-rbac-rls.md:9-17`; `src/middleware.ts:195-203`,
  `supabase/migrations/00001_rls_por_roles.sql:46-58`,
  `supabase/migrations/00001_rls_por_roles.sql:74-88`, `supabase/migrations/00001_rls_por_roles.sql:105-118`).
- **Entornos.** Astro se configura en modo servidor con adaptador Vercel (`astro.config.mjs:47-55`). Vercel y Supabase
  gestionado son el destino previsto, no un despliegue acreditado (ADR-03,
  `docs/adr/0003-postgresql-supabase-vercel.md:5-19`; `docs/despliegue.md:3-17`). Para desarrollo se describe
  Supabase CLI en Docker, DDL de Drizzle antes de las migraciones de Supabase y una semilla fija de 200 casos
  sintéticos ([configuración de Supabase](configuracion-supabase.md)).

**Pendiente de validación con la unidad / el docente:** KIN-034 está cerrada; D-124 descartó staging.
KIN-031 acredita solo la carga descrita en `docs/rendimiento.md`; no hay validación en un entorno aislado ni prueba de
estrés de `/api/sync`. El docente debe revisar la evidencia disponible antes de atribuir resultados al piloto.

## 2. Operativa

**Argumento.** El piloto permite ensayar la coordinación de un traslado de punta a punta sin que Kintumed reemplace
el proceso del hospital. La evaluación con personal y la continuidad operativa se deben validar por separado.

**Evidencia.** El mapa del Informe 2 asigna el despacho y la consulta de bandeja a CU-07 y CU-08; la FAT asignada,
el registro de hitos y la sincronización corresponden a CU-16, CU-17 y CU-22 (`docs/requisitos.md#casos-de-uso-cu`). La
demo
con datos sintéticos muestra alta, despacho, captura sin conexión y sincronización (`README.md#demo`). El ADR-06
excluye la integración con el HHHA (`docs/adr/0006-sin-integracion-hhha.md:5-19`); el mapa de proceso validado por
la unidad todavía figura pendiente (`docs/requisitos.md#puntos-de-control-gates-g0-a-g7`, `docs/modelo.md:304-306`). El
monitoreo y la
restauración tienen procedimientos y metas, no resultados acreditados en este documento (`docs/despliegue.md:24-48`).
Los SLA-01 a SLA-03 son propuestas, no compromisos de la unidad
(`docs/requisitos.md#acuerdos-de-nivel-de-servicio-sla`).

**Pendiente de validación con la unidad / el docente:** la contraparte de la unidad debe confirmar el flujo y quién
asumiría soporte, alertas y recuperación. El docente y la unidad deben validar el protocolo de evaluación (KIN-035)
y el equipo aportar los resultados de usabilidad (KIN-036); CP-15 y la recuperación remota siguen sin acreditar
porque D-124 descartó staging (`docs/decisiones.md:396-405`, `docs/requisitos.md#alcance-de-la-evidencia-atribuida`,
`docs/despliegue.md:123-124`).

## 3. Económica

**Argumento.** Conviene separar el costo presupuestado de los servicios del costo total de operación. Elegir
infraestructura gestionada reduce las tareas de administración directa, pero no demuestra por sí solo menor costo.

**Evidencia.**

- **Piloto sintético: $0** de planes de infraestructura, según el criterio de #55 para el Informe 2, Tabla 6.
  Vercel Hobby y Supabase Free son los planes previstos (`docs/despliegue.md:5-10`,
  [configuración de Supabase](configuracion-supabase.md)). El monto no es una medición ni valora trabajo, equipos o
  conectividad.
- **Implementación institucional: ~$50.006/mes** como estimación del Informe 2, Tabla 6, para Vercel Pro y Supabase
  Pro (#55; `docs/despliegue.md:161-163`). No es una factura, una cotización vigente ni un presupuesto aprobado.
- **Frente a un VPS autoadministrado:** el ADR-03 descartó esa opción para minimizar la operación en un equipo de dos
  (`docs/adr/0003-postgresql-supabase-vercel.md:5-19`). Para comparar el mismo alcance, al arriendo del VPS habría que
  añadir administración, actualizaciones, monitoreo, respaldo y restauración; estos últimos también requieren
  procedimientos y responsables en la opción gestionada (`docs/despliegue.md:33-56`). No se documenta un precio de
  VPS comprobable ni se declara un ahorro monetario.

**Pendiente de validación con la unidad / el docente:** el docente debe aportar o confirmar el desglose de la Tabla 6;
la contraparte técnica o de compras debe aportar una cotización comparable del VPS y confirmar si hay recursos para
soporte, almacenamiento de respaldos y operación. No se asignan montos a esos rubros ni se presume financiamiento.

## 4. Legal

**Argumento.** El piloto sintético no habilita el tratamiento de datos de salud reales. Una eventual excepción legal
para fines históricos, estadísticos o científicos **no reemplaza la autorización escrita del Hospital Dr. Hernán
Henríquez Aravena (HHHA), gate G0 (KIN-043)**. G0 no consta como aprobado; tampoco equivale por sí solo a una base de
licitud (`docs/requisitos.md#puntos-de-control-gates-g0-a-g7`, `docs/despliegue.md:146-149`; ADR-06,
`docs/adr/0006-sin-integracion-hhha.md:5-19`).

**Evidencia y asuntos que requieren revisión jurídica.**

- **Vigencia de la Ley N.º 21.719.** La **Ley N.º 21.855** ([Boletín 18.623-07][boletin-18623]), publicada en el
  Diario Oficial el **23 de noviembre de 2026** ([ficha BCN][datos-21855]), posterga la entrada en vigencia de la
  Ley N.º 21.719 al **15 de octubre de 2027**. El texto completo se cotejó con [BCN][ley-21855] y el
  [Diario Oficial][do-21855]. El artículo único reemplaza la fecha del artículo primero transitorio y amplía de tres
  a cinco integrantes el Consejo Directivo de la Agencia, además de ajustar la primera designación. Los cambios
  revisados se limitan a esa composición, la vigencia y el procedimiento de designación; no modifican las reglas de
  tratamiento de datos, derechos, deberes ni multas. El Informe 2 (§2.1.6) decía que entraba en vigor el «1 de
  diciembre de 2026» y citaba un proyecto pendiente; la corrección corresponde a la fe de erratas del Informe 2.
- **Ley N.º 19.628**, «sobre protección de la vida privada» ([BCN][ley-19628]): es el régimen vigente a la fecha de
  este documento. La Ley N.º 21.719 la modifica desde el 15 de octubre de 2027, según la modificación publicada en la
  Ley N.º 21.855. La revisión del alcance futuro debe usar el texto oficial consolidado y considerar las normas,
  instrucciones y reglamentos que estén vigentes cuando se evalúe G0; este documento no determina una base de licitud.
- **Transferencia internacional (solo si se tratan datos personales).** La región configurada para Supabase es São
  Paulo (`sa-east-1`, `docs/configuracion-supabase.md`). Antes de un alcance real se debe confirmar el flujo efectivo,
  incluidos alojamiento, respaldos, soporte y subencargados, y aplicar el análisis de los artículos 27 a 29 de la Ley
  N.º 21.719: decisión de adecuación, garantías adecuadas o, cuando corresponda, alguna hipótesis específica de
  transferencia ocasional. La región por sí sola no demuestra cumplimiento ni incumplimiento. El piloto actual usa
  datos sintéticos y no habilita datos reales.
- **Datos de salud y perfil biológico (artículo 16 bis de la Ley N.º 21.719).** El tratamiento debe respetar el
  artículo 16 y los fines de las leyes sanitarias especiales. La letra c) contempla, bajo sus condiciones, estudios
  o investigaciones sin consentimiento «con fines históricos, estadísticos o científicos» que atiendan interés
  público o beneficien la salud humana; los resultados que se publiquen deben anonimizarse previamente. Esto no
  constituye una autorización automática para Kintumed ni reemplaza G0. Fuente: [texto oficial de la Ley N.º
  21.719][ley-21719] y [Diario Oficial][do-21719], edición 44.023 del 13 de diciembre de 2024, CVE 2583630.
- **Fines históricos, estadísticos o científicos (artículos 16 bis y 16 quinquies).**
  El artículo 16 quinquies exige
  adoptar y poder acreditar «medidas de calidad y seguridad necesarias» para el uso exclusivo con esos fines; si hay
  datos sensibles, exige identificar riesgos e implementar medidas para reducirlos o mitigarlos. Para datos de salud,
  la hipótesis de la letra c) del artículo 16 bis tiene además sus propios requisitos. La publicación de resultados
  debe anonimizarse previamente. Un código en vez de un nombre no acredita por sí solo anonimización. RBAC y RLS son
  controles del prototipo, no prueba de cumplimiento legal (`docs/adr/0005-autorizacion-doble-rbac-rls.md:9-17`).
- **Evaluación de impacto (artículo 15 ter).** Antes de iniciar un tratamiento real, se debe determinar y dejar
  evidencia de si puede generar alto riesgo. La evaluación es obligatoria cuando el tratamiento probablemente genere
  alto riesgo y, en todo caso, en las hipótesis enumeradas por la ley: decisiones automatizadas con efectos
  significativos, tratamiento masivo o a gran escala, y monitoreo sistemático de zonas de acceso público. El carácter
  sensible de los datos debe considerarse al evaluar el riesgo, pero no aparece como una cuarta hipótesis automática
  en la enumeración del artículo 15 ter. No se afirma que toda puesta en marcha requiera automáticamente una EIPD;
  corresponde evaluar el flujo y el fundamento legal concretos.
- **Registro interno de tratamientos.** Antes de G0, preparar un inventario que identifique responsables y encargados,
  fines, categorías de datos y titulares, base de licitud, destinatarios, ubicación, plazo de conservación, derechos,
  medidas de seguridad y flujos de transferencia. Se propone como evidencia de gobernanza del proyecto, sin afirmar
  que la ley imponga un RAT con ese formato a toda organización.
- **Ley N.º 20.584**, «Regula los derechos y deberes que tienen las personas en relación con acciones vinculadas a su
  atención en salud»: revisar arts. 12 y 13 sobre ficha clínica, custodia, confidencialidad y acceso
  ([LeyChile][ley-20584]). La FAT sintética no sustituye una ficha institucional; corresponde al asesor jurídico
  evaluar su aplicación a futuro (`docs/modelo.md:5-10`, `docs/adr/0006-sin-integracion-hhha.md:5-19`).
- **Proyecto de título INACAP.** D-16 documenta la Política de Propiedad Intelectual de INACAP v1.0
  (§§ 5.2, 5.4 y 5.5), el Reglamento Académico General 2026 de la UTC INACAP y del IP INACAP (art. 82) y la Ley
  N.º 17.336 (art. 23, obra en colaboración). Esas normas orientan la titularidad y la transferencia, no autorizan
  uso clínico. D-16 registra Apache-2.0 y deja pendiente la comunicación a la Dirección de Transferencia
  Tecnológica. El registro enlaza las fuentes oficiales (`docs/decisiones.md:407-419`, `docs/decisiones.md:434-462`).

**Pendiente de validación con la unidad / el docente:** el docente o un asesor jurídico debe revisar la eventual
excepción y, antes de considerar un alcance real, se debe registrar la revisión de la base de licitud,
anonimización, seguridad y retención. El HHHA debe aportar la autorización escrita G0. El docente y la Dirección
de Transferencia Tecnológica deben confirmar los requisitos académicos y de transferencia pendientes.

## 5. Evaluación ambiental

**Argumento.** La solución reduce el papel y la transcripción de un flujo que hoy depende de formularios manuscritos. No
hay medición de energía, emisiones, tráfico ni consumo del piloto. El argumento es cualitativo; las cifras son
estimaciones
y se identifican como tales.

**Línea base del papel.** El Informe 1 (§2.2.1) estima del orden de **30 solicitudes por día hábil**, con unas 15
concretadas.
Es una estimación verbal de la contraparte y una hipótesis dimensional que el HHHA debe confirmar. Cada solicitud se
sostiene en **dos formularios manuscritos** (Solicitud de Traslado de Paciente y Hoja de Registro, Anexo E del Informe
1)
que además se fotografían y se envían por mensajería.

- *Estimación derivada, no medida:* hasta **60 formularios por día hábil** y unos **15.000 al año** (30 × 2 × 250 días
  hábiles). Es un tope: el Informe 1 no dice si la Hoja se completa para todas las solicitudes o solo para las
  concretadas.
- No hay conteo de hojas, peso de papel ni consumo de impresión. No se convierte a kilos ni a emisiones, porque el
  proyecto no
  cita factores de emisión.

**Efecto del diseño.**

- Un registro por solicitud, sin copiar sus campos a la FAT (`docs/modelo.md`), y exportación agregada sin transcripción
  (`docs/especificacion-exportacion.md`). Es una reducción posible de impresión y de re-digitación; no hay un ahorro
  observado.
- Tiempo: el Informe 2 (§2.1.6) estima unos **45 minutos diarios** de transcripción liberados (15 traslados × 3
  minutos).
  Es una estimación que el KPI-P3 debe confirmar (`docs/requisitos.md#indicadores-kpi`).

**Energía.** La partida «Energía eléctrica de los equipos» (Informe 1, Tabla 18; Informe 2, Tabla 7) es **25,92 kWh**
durante
18 semanas, valorizados a $225/kWh (≈ $5.832, presentados como $5.800). Corresponde a los dos computadores del equipo
para el
desarrollo, no a la energía del sistema en operación. Ningún informe documenta cómo se obtuvo el consumo (potencia y
horas).

**Infraestructura compartida o propia.** Vercel y Supabase gestionados son infraestructura compartida
entre clientes (Supabase está en `sa-east-1`, `docs/configuracion-supabase.md`); con los datos disponibles no se puede
atribuir al proyecto su consumo de energía. La alternativa de VPS
(Informe 2, Tabla 6) tampoco tiene estimación de energía. Por eso el repositorio no afirma que una opción consuma menos
que la otra.
En desarrollo, `pnpm db:start` levanta solo los servicios necesarios y `pnpm db:stop` detiene el stack
(`scripts/db/start-command.ts`, `docs/configuracion-supabase.md`). Es eficiencia de uso, no una medición.

**Peso de la PWA.** El presupuesto de carga inicial es de **300 kB comprimidos** (Informe 2, Tabla 21; referencia en
`.agents/skills/pwa-offline-sync/SKILL.md`). `scripts/pwa/verificar-sw.mjs` falla el build si el precache supera 300.000
bytes
en gzip. Es un límite de build: no mide lo que transfiere un dispositivo ni su consumo, y el repositorio no registra una
medición de transferencia.

**Dispositivos.** El presupuesto no incluye compra de equipos: los computadores son los del equipo y se valorizan en la
Tabla 18.
El Informe 2 exige «al menos un dispositivo Android por móvil durante el piloto» (factibilidad implementativa). Ningún
informe
dice si esos equipos son de la unidad o personales. Si son personales, la cola IndexedDB en claro (S-10,
`docs/seguridad.md`)
pasa a ser un punto ético (ver `docs/defensa.md`, 3.1.3).

**Residuos electrónicos.** No hay estimación. Como el presupuesto no compra hardware, el proyecto no agrega equipos
nuevos; el
ciclo de vida de los teléfonos de la unidad queda fuera del alcance.

**Límites.**

- No hay medición de energía, emisiones, tráfico ni consumo del piloto.
- La línea base del papel es una estimación verbal: el Informe 1 reconoce que no existe registro digital previo.
- Los kWh de la Tabla 18 no tienen método documentado.

**Pendiente de validación con la unidad / el docente:** la unidad debe aportar una línea base de impresiones por flujo,
fuera
del repositorio y sin compartir registros reales. El equipo técnico debe medir el tráfico de la PWA y el consumo local,
y
solicitar al proveedor datos atribuibles al alojamiento. El docente debe validar el método y la comparabilidad antes de
declarar ahorros o estimar emisiones.

**Nota de alcance.** Este documento es una lectura documental de fuentes oficiales, **no un dictamen jurídico**,
y requiere validación del docente o asesor legal.

[issue-55]: https://github.com/sebitabravo/kintumed/issues/55
[do-21719]: https://www.diariooficial.interior.gob.cl/publicaciones/2024/12/13/44023/01/2583630.pdf
[boletin-18623]: https://www.senado.cl/appsenado/templates/tramitacion/index.php?boletin_ini=18623-07
[datos-21855]: https://datos.bcn.cl/recurso/cl/ley/21855
[ley-21855]: https://www.bcn.cl/leychile/navegar?idNorma=1230520
[do-21855]: https://www.diariooficial.interior.gob.cl/publicaciones/2026/11/23/44606/01/2907953.pdf
[ley-20584]: https://www.bcn.cl/leychile/navegar?idNorma=1039348
[ley-19628]: https://www.bcn.cl/leychile/navegar?idNorma=141599
[ley-21719]: https://www.bcn.cl/leychile/navegar?idNorma=1209272&idParte=10527466
