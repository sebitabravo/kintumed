# KIN-045 — Sustentabilidad de Kintumed

Evaluación del proyecto de título TIHI84 (INACAP Temuco). El piloto usa solo datos sintéticos, sin identificadores
reales y sin uso clínico. Quedan fuera la planilla original de la unidad, la integración con el HIS o la ficha
clínica, el GPS, la firma electrónica y las decisiones clínicas (#55; `README.md:5-11`, `README.md:23-27`).

**Trazabilidad:** [KIN-045 (#55)][issue-55] pide las cinco evaluaciones de la ES3 (EA5 3.1.2.5) y las vincula con
RNF-04 (documentación), EA5 3.1.1.1 y G7 (informe final y transferencia; `docs/requisitos.md:122-133`). Esto es
un insumo para G7, no una aprobación. **Pendiente de validación con la unidad / el docente:** el docente debe
revisar las cinco evaluaciones y dejar constancia de la revisión y su fecha.

**Índice**

1. [Técnica](#1-técnica)
2. [Operativa](#2-operativa)
3. [Económica](#3-económica)
4. [Legal](#4-legal)
5. [Ambiental](#5-ambiental)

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
  Supabase CLI en Docker, DDL de Drizzle antes de las
  migraciones de Supabase y una semilla fija de 200 casos sintéticos (`docs/configuracion-supabase.md:48-67`).

**Pendiente de validación con la unidad / el docente:** el equipo técnico debe aportar evidencia de despliegue y
pruebas en staging con datos sintéticos (KIN-034 y KIN-031). El docente debe revisar esa evidencia; el protocolo de
carga existente no acredita resultados en staging (`docs/despliegue.md:3`, `docs/rendimiento.md:46-58`).

## 2. Operativa

**Argumento.** El piloto permite ensayar la coordinación de un traslado de punta a punta sin que Kintumed reemplace
el proceso del hospital. La evaluación con personal y la continuidad operativa se deben validar por separado.

**Evidencia.** El mapa del Informe 2 asigna el despacho y la consulta de bandeja a CU-07 y CU-08; la FAT asignada,
el registro de hitos y la sincronización corresponden a CU-16, CU-17 y CU-22 (`docs/requisitos.md:20-35`). La demo
con datos sintéticos muestra alta, despacho, captura sin conexión y sincronización (`README.md:14-21`). El ADR-06
excluye la integración con el HHHA (`docs/adr/0006-sin-integracion-hhha.md:5-19`); el mapa de proceso validado por
la unidad todavía figura pendiente (`docs/requisitos.md:135-137`, `docs/modelo.md:304-306`). El monitoreo y la
restauración tienen procedimientos y metas, no resultados acreditados en este documento (`docs/despliegue.md:24-48`).
Los SLA-01 a SLA-03 son propuestas, no compromisos de la unidad (`docs/requisitos.md:97-105`).

**Pendiente de validación con la unidad / el docente:** la contraparte de la unidad debe confirmar el flujo y quién
asumiría soporte, alertas y recuperación. El docente y la unidad deben validar el protocolo de evaluación (KIN-035)
y el equipo aportar los resultados de usabilidad (KIN-036); el ensayo de recuperación en staging requiere evidencia
del equipo técnico (`docs/decisiones.md:396-405`, `docs/requisitos.md:89-94`, `docs/despliegue.md:123-124`).

## 3. Económica

**Argumento.** Conviene separar el costo presupuestado de los servicios del costo total de operación. Elegir
infraestructura gestionada reduce las tareas de administración directa, pero no demuestra por sí solo menor costo.

**Evidencia.**

- **Piloto sintético: $0** de planes de infraestructura, según el criterio de #55 para el Informe 2, Tabla 6.
  Vercel Hobby y Supabase Free son los planes previstos (`docs/despliegue.md:5-10`,
  `docs/configuracion-supabase.md:5-16`). El monto no es una medición ni valora trabajo, equipos o conectividad.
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
licitud (`docs/requisitos.md:122-126`, `docs/despliegue.md:146-158`; ADR-06,
`docs/adr/0006-sin-integracion-hhha.md:5-19`).

**Evidencia y asuntos que requieren revisión jurídica.**

- **Ley N.º 21.719**, «Regula la protección y el tratamiento de los datos personales y crea la Agencia de Protección
  de Datos Personales»: el **artículo primero transitorio** es la referencia para la entrada en vigencia originalmente
  fijada al **1 de diciembre de 2026** (`docs/despliegue.md:152-158`; [LeyChile][ley-21719], [ficha BCN][datos-21719]).
  El repositorio registra que el **Boletín 18.623-07** propuso postergar esa fecha al **1 de diciembre de 2027**. En la
  consulta del **24 de noviembre de 2026**, el [Senado][boletin-18623] lo listaba como **Publicado**, vinculado a la
  Ley N.º 21.855, y la [ficha BCN de esa ley][datos-21855] registra publicación el **23 de noviembre de 2026**.
  Eso actualiza el estado del boletín respecto de `docs/despliegue.md:153-155`, pero no basta para confirmar que
  la fecha propuesta quedó en el texto publicado. No se presenta el 1 de diciembre de 2026 como vigencia efectiva
  confirmada después de esa modificación.
- **Art. 16 bis, inciso 2, letra c), y art. 16 quinquies.** Son las disposiciones del régimen de la Ley N.º 21.719 que
  #55 pide transcribir para examinar el uso de datos de salud para fines históricos, estadísticos o científicos.
  El 24 de noviembre de 2026, LeyChile respondió HTTP 401 para el texto; la ficha de la BCN recuperada solo acredita
  metadatos. **No se reproduce una cita literal sin cotejo.** La revisión debe verificar la redacción de ambos
  artículos, las condiciones de seguridad del tratamiento, cuándo se exige anonimización y qué se puede publicar o
  difundir sin identificar a los titulares. Usar un código en vez de un nombre no acredita por sí solo anonimización.
  RBAC y RLS son controles del prototipo, no prueba de cumplimiento legal
  (`docs/adr/0005-autorizacion-doble-rbac-rls.md:9-17`).
- **Ley N.º 20.584**, «Regula los derechos y deberes que tienen las personas en relación con acciones vinculadas a su
  atención en salud»: revisar arts. 12 y 13 sobre ficha clínica, custodia, confidencialidad y acceso
  ([LeyChile][ley-20584]). La FAT sintética no sustituye una ficha institucional; corresponde al asesor jurídico
  evaluar su aplicación a futuro (`docs/modelo.md:5-10`, `docs/adr/0006-sin-integracion-hhha.md:5-19`).
- **Proyecto de título INACAP.** D-16 documenta la Política de Propiedad Intelectual de INACAP v1.0
  (§§ 5.2, 5.4 y 5.5), el Reglamento Académico General 2026 de la UTC INACAP y del IP INACAP (art. 82) y la Ley
  N.º 17.336 (art. 23, obra en colaboración). Esas normas orientan la titularidad y la transferencia, no autorizan
  uso clínico. D-16 registra Apache-2.0 y deja pendiente la comunicación a la Dirección de Transferencia
  Tecnológica. El registro enlaza las fuentes oficiales (`docs/decisiones.md:407-419`, `docs/decisiones.md:434-462`).

**Pendiente de validación con la unidad / el docente:** el docente o un asesor jurídico debe aportar y cotejar el
texto literal de la BCN de ambos artículos y el texto de la Ley N.º 21.855 para confirmar la vigencia efectiva.
Antes de considerar un alcance real, se debe registrar la revisión de la base de licitud, anonimización, seguridad
 y retención. El HHHA debe aportar la autorización escrita G0. El docente y la Dirección de Transferencia
Tecnológica deben confirmar los requisitos académicos y de transferencia pendientes.

## 5. Ambiental

**Argumento.** Hay decisiones que permiten limitar recursos o evitar pasos en papel, pero no hay una medición para
comparar la huella del piloto, la operación en papel y la alternativa de VPS.

**Evidencia y alternativas de eficiencia.**

- **Infraestructura gestionada.** El ADR-03 elige Vercel y Supabase gestionado en São Paulo, no un VPS del equipo
  (`docs/adr/0003-postgresql-supabase-vercel.md:5-19`). En local, `db:start` omite servicios y activa Realtime solo
  cuando se solicita; `db:stop` detiene el stack al terminar y conserva el volumen (`scripts/db/start-command.ts:4-16`,
  `scripts/db/start-command.ts:28-32`, `docs/configuracion-supabase.md:79`). Usar el perfil reducido cuando no se
  prueba Realtime es una opción de eficiencia. Los 4 GB que menciona la guía se refieren a memoria del entorno, no a
  consumo eléctrico medido (`docs/configuracion-supabase.md:48-57`). Las fuentes citadas no incluyen mediciones de
  energía, utilización o emisiones del alojamiento ni del entorno local.
- **Papel.** La relación entre solicitud y FAT evita copiar campos en el sistema (`docs/modelo.md:5-10`). La
  exportación agregada permite ensayar un reporte sin imprimirlo, en XLSX o CSV
  (`docs/especificacion-exportacion.md:61-89`). Es una posibilidad de reducir impresión o transcripción, no un ahorro
  observado ni un permiso para eliminar registros de papel. El KPI-P2 compara tiempos de reconstrucción, no cantidad
  de hojas (`docs/requisitos.md:81-88`).
- **Peso de la PWA.** El Informe 2, Tabla 21, fija **300 kB comprimidos** para la carga inicial, según la referencia
  versionada (`.agents/skills/pwa-offline-sync/SKILL.md:26-28`). El build tiene un control que suma el gzip de los
  recursos precargados y exige **hasta 300.000 bytes** (`scripts/pwa/verificar-sw.mjs:43-53`); el Service Worker excluye
  recursos de consola y grupos de fuentes del precache (`astro.config.mjs:62-74`). Mantener ese límite y medir la
  transferencia inicial y las visitas con caché permitiría evaluar la eficiencia. El límite de precache no mide por
  sí solo el total transferido en un dispositivo ni su energía consumida.

**Pendiente de validación con la unidad / el docente:** la unidad debe aportar una línea base de impresiones por
flujo, fuera del repositorio y sin compartir registros reales. El equipo técnico debe medir el tráfico de la PWA y el
consumo local, y solicitar al proveedor datos atribuibles al alojamiento. El docente debe validar el método y la
comparabilidad antes de declarar ahorros o estimar emisiones.

[issue-55]: https://github.com/sebitabravo/kintumed/issues/55
[ley-21719]: https://www.bcn.cl/leychile/navegar?idNorma=1209272
[datos-21719]: https://datos.bcn.cl/recurso/cl/ley/21719
[boletin-18623]: https://www.senado.cl/appsenado/templates/tramitacion/index.php?boletin_ini=18623-07
[datos-21855]: https://datos.bcn.cl/recurso/cl/ley/21855
[ley-20584]: https://www.bcn.cl/leychile/navegar?idNorma=1039348
