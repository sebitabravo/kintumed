# Fe de erratas al Informe 2

**Proyecto:** Kintumed (TIHI84, Proyecto de Título). **Informe:** Desarrollo e implementación del proyecto de título,
entregado el 30 de septiembre de 2026. **Fecha de corte:** 7 de diciembre de 2026.

Las siguientes afirmaciones del Informe 2 no coinciden con el producto en su estado actual. Cada entrada indica la
ubicación en el informe (sección, tabla o fila), lo que dice, el estado real y la decisión o evidencia que lo respalda.
Las decisiones D-xx están en `docs/decisiones.md` y las rutas son relativas a la raíz del repositorio. Esta fe de
erratas se adjunta al informe; no reemplaza su texto.

## 1. Erratas

1. **Aviso no clínico (RF-21).**
   - Ubicación: §5.1.6, viñeta «Límites del prototipo».
   - Dice: «muestra un aviso permanente de “prototipo no clínico” (RF-21)».
   - Estado real: la aplicación no muestra el aviso. Se retiró por indicación de la comisión, comunicada por el dueño el
     16-dic-2026 (D-138, que revierte D-122). Los límites de uso siguen en `/manual`, sección «Límites del piloto y
     datos».
   - Evidencia: D-138; `src/layouts/BaseLayout.astro`; `src/pages/_login.page.test.ts`.

2. **Prioridad operativa (RF-03).**
   - Ubicación: Tabla 81, fila «Priorizada».
   - Dice: «la prioridad queda como atributo de la solicitud (RF-03)».
   - Estado real: la prioridad no se captura. La unidad no tiene lista de prioridades en su hoja de registro, y RF-03
     queda obsoleto.
   - Evidencia: D-46 (18-oct-2026).

3. **Diagnóstico resumen.**
   - Ubicación: Tabla 48 (solicitud_traslado), campo `diagnostico_resumen`.
   - Dice: «Resumen clínico sintético necesario para evaluar el móvil.»
   - Estado real: el campo se eliminó con la migración 0004 (DROP COLUMN), aplicada en la base local el 16-oct-2026. No
     figura en el esquema.
   - Evidencia: D-19; `src/db/schema.ts`.

4. **Número de tablas.**
   - Ubicación: §3.4 (modelo de datos): «El modelo tiene 29 tablas agrupadas en tres dominios». Anexo A: «El diccionario
     describe las 29 tablas del esquema».
   - Estado real: el esquema define 35 tablas. El Anexo A describe 29. Las seis restantes son `motivo_rechazo`,
     `preparacion_tipo`, `preparacion_atencion`, `cierre_periodo`, `sonda_estado` y `bloqueo_login`.
   - Evidencia: `src/db/schema.ts` (35 `pgTable`).

5. **Capa de comandos (Astro Actions).**
   - Ubicación: Tabla 19 (componentes), filas «Consola web de coordinación» («Requiere: páginas SSR y Astro Actions») y
     «Astro Actions» («Comandos de negocio de la consola»).
   - Estado real: no se usa Astro Actions. Los puertos de entrada son los módulos de `src/actions/`, y los endpoints Zod
     delgados están en `src/pages/api/`.
   - Evidencia: D-117; `src/actions/registrar-solicitud.ts`, `src/actions/registrar-intento-cama.ts`,
     `src/actions/sincronizar-eventos.ts`.

6. **Vigencia de la Ley 21.719.**
   - Ubicación: Tabla 36 (instrumentos jurídicos y éticos), filas de la Ley N.º 19.628 («a partir del 1 de diciembre de
     2026») y de la Ley N.º 21.719 («vigente desde el 1 de diciembre de 2026»).
   - Estado real: la Ley N.º 21.855 posterga la entrada en vigencia al 15 de octubre de 2027 y amplía de tres a cinco
     integrantes el Consejo Directivo. Texto y publicación del 23 de noviembre de 2026 cotejados con la
     [BCN](https://www.bcn.cl/leychile/navegar?idNorma=1230520) y el
     [Diario Oficial](https://www.diariooficial.interior.gob.cl/publicaciones/2026/11/23/44606/01/2907953.pdf).
   - Evidencia: `docs/decisiones.md` (D-127), `docs/despliegue.md` y `docs/sustentabilidad.md`.

7. **CI y respaldo automáticos.**
   - Ubicación: Tabla 6, fila «Repositorio, CI/CD y respaldos»; Tabla 19, fila «Repositorio y GitHub Actions» («respaldo
     nocturno»); Tabla 21, fila «GitHub Actions → PostgreSQL» («Volcado nocturno»); §5.1.6, viñeta «Resultados sin
     maquillaje» («quedan registradas en el pipeline de CI/CD»).
   - Estado real: el CI corre en cada PR y push a `develop` y `main` desde D-140; entre el 24-nov-2026 y esa
     decisión solo tuvo disparo manual (D-114). El respaldo nocturno tiene un workflow cifrado con age, pendiente de
     habilitación. Se verificó localmente el cifrado y la restauración de las 35 tablas del esquema `public`. Las
     pruebas también se ejecutan localmente con `pnpm check`, `pnpm lint`, `pnpm test`, `pnpm build` y las suites de integración y E2E.
   - Evidencia: D-114; D-140; `.github/workflows/ci.yml`; `.github/workflows/backup.yml`.

8. **Resultado esperado de CP-11.**
   - Ubicación: Tabla 33, CP-11, «Resultado esperado».
   - Dice: «Rechazado por *trigger*; intento registrado en la auditoría.»
   - Estado real: UPDATE y DELETE sobre `evento` no modifican filas ni devuelven error (no-op silencioso). La auditoría
     por sentencia registra cada intento, incluso si RLS oculta las filas.
   - Evidencia: D-20; `supabase/migrations/00005_evento_append_only.sql`, `00016_evento_auditoria_sentencia.sql`;
     `tests/integration/evento-append-only.test.ts`.

9. **Tasa de errores de CP-14.**
   - Ubicación: Tabla 33, CP-14, «Resultado esperado».
   - Dice: «p95 < 2 s; 0 % de errores.»
   - Estado real: el p95 cumple (995,5 ms y 920,0 ms). Las dos corridas en producción (50 VUs, 10 min) registraron
     0,0216 % y 0,0390 % de fallos. El 0 % nominal no se cumple: se informa como no cumplido, y el SLA operativo es ≤
     0,05 %.
   - Evidencia: `docs/rendimiento.md`; D-123.

10. **Staging y CP-15.**
    - Ubicación: Tabla 22 (entornos de ejecución), fila «Preview» («Proyecto kintumed-staging»); Tabla 33, CP-15
      («Restaurar el respaldo de la noche anterior en *staging*»).
    - Estado real: el proyecto opera solo con producción; staging se descartó por decisión del dueño. CP-15 no se
      ejecutó. El ensayo local desechable no acredita la recuperación operativa.
    - Evidencia: `docs/requisitos.md`; `docs/operacion/runbooks.md` (ensayo con destino PostgreSQL local desechable).

11. **Roles de la matriz RLS.**
    - Ubicación: Tabla 20, matriz de políticas por rol, con cinco columnas («Operadora», «Gestor de cama»,
      «Tripulación», «Jefatura», «Administrador»).
    - Estado real: son seis roles. El auditor es el sexto, con acceso de solo lectura, y hereda la columna de Jefatura.
      La matriz registra además el desvío acotado de escrituras mínimas (D-32).
    - Evidencia: D-15; D-32; `supabase/migrations/00001_rls_por_roles.sql` (roles 1 a 6).

12. **Paso 4b de CU-02.**
    - Ubicación: Tabla 14 (especificación de CU-02), flujo alternativo 4b.
    - Dice: «se advierte y se exige confirmar o corregir».
    - Estado real: el alta bloquea el texto con apariencia de RUN, RUT o nombre de persona. El endpoint responde 422
      `posible_pii`; nada se guarda, ni siquiera con confirmación del usuario.
    - Evidencia: D-42 (17-oct-2026); `src/lib/solicitud/pii.ts`.

13. **Reserva del número de FAT en el alta (CU-02, paso 6).**
    - Ubicación: Tabla 14 (especificación de CU-02), flujo básico, paso 6.
    - Dice: «asigna folio, reserva número de FAT y registra el evento solicitud_registrada».
    - Estado real: el alta asigna el folio. El número de FAT se asigna al despachar (`atencion_traslado.numero_fat`).
    - Evidencia: D-70 (24-oct-2026); `drizzle/0013_aberrant_captain_midlands.sql`.

14. **Resultado esperado de CP-02.**
    - Ubicación: Tabla 33, CP-02, «Resultado esperado».
    - Dice: «Advertencia de posible RUT; no se guarda sin confirmación.»
    - Estado real: el alta bloquea el texto y no ofrece confirmación (ver la errata 12).
    - Evidencia: D-42; `src/lib/solicitud/pii.test.ts` («detecta un RUN con puntos y guion»).

15. **Tipos de móvil (AEM).**
   - Ubicación: Anexo A, Tabla 67 (`tipo_movil`): «ATS: transporte simple; BAS: básico; AVA: avanzado».
   - Estado real: pendiente de confirmación del dueño. El catálogo incluye además AEM («Aeromédico», id 9004, nivel 4)
     desde la migración 00059, con el mapeo de AVIÓN y AEROTAC de la planilla de digitación. D-31 registra AEM como no
     cargado, y la planilla pide que KIN-042 confirme los códigos antes de cargarlos.
   - Evidencia: `supabase/migrations/00059_tipo_movil_aeromedico.sql`; `docs/digitacion-unidad.md` (punto 11); D-31.

16. **Teléfono del solicitante.**
   - Ubicación: Anexo A, Tabla 48 (`solicitud_traslado`): no lista `solicitante_telefono`.
   - Estado real: el campo está modelado como columna opcional (D-24). Según D-107, punto 9, el teléfono del solicitante
     no se captura por tratarse de un dato personal; el alta de la aplicación no lo referencia y la semilla lo omite
     (D-39).
   - Evidencia: `src/db/schema.ts`; D-24; D-39; D-107 (punto 9).

17. **Observación de la entrega.**
    - Ubicación: Anexo A, Tabla 57 (`entrega_paciente`): no lista `observacion`.
    - Estado real: el campo existe, con un máximo de 200 caracteres. Es obligatorio cuando el receptor no firma
      conformidad (CU-20, alternativo 3a) y opcional con conformidad. La RPC también rechaza datos con apariencia de
      identificadores.
    - Evidencia: `supabase/migrations/00052_entrega_incidente_signos.sql` (líneas de la RPC de entrega);
      `src/db/schema.ts` (`entregaPaciente`).

18. **Fuente de los KPI.**
    - Ubicación: Tablas 26 y 27 (KPI-P2, P3, S1, S2, S3 y S6), columna «Fuente». Por ejemplo, KPI-P3: «Fuente:
      inventario del Anexo E del Informe 1 y pruebas de aceptación»; KPI-S1: «Fuente: monitor cada 5 min».
    - Estado real: esos KPI se miden fuera de la tabla `evento` (monitor, k6, sesiones con participantes o inventario).
      El tablero no los calcula.
    - Evidencia: D-108 (16-nov-2026).

19. **KPI-S4 en el tablero.**
    - Ubicación: Tabla 27, KPI-S4, meta: «100 % sincronizados, 0 duplicados y ≤ 60 s tras recuperar la conexión».
    - Estado real: el tablero muestra KPI-S4 como informativo, sin veredicto de meta. El veredicto de ≤ 60 s corresponde
      a CP-08.
    - Evidencia: D-108, punto 4; D-116; `tests/e2e/sync-kin023.spec.ts`.

20. **Evaluación con usuarios (F6).**
    - Ubicación: Tabla 32, fila «Beta y aceptación» («Validación con 3 a 5 funcionarios autorizados en tareas reales
      simuladas», «F6 (semanas 15 y 16)»); Tabla 34, fila «F6 Evaluación» («15–16 (18 nov–1 dic)»).
    - Estado real: F6 no se ejecutó. Requiere la autorización escrita del HHHA (gate G0, KIN-043) y el protocolo
      aprobado (KIN-035).
    - Evidencia: `docs/requisitos.md` (puntos de control G0 y G6); `docs/protocolo-evaluacion.md`.

21. **Incidente que impide continuar.**
    - Ubicación: Anexo A, Tabla 56 (`incidente`): «si impide continuar, dispara la suspensión (clave 16)».
    - Estado real: conforme al flujo alterno de CU-19, el incidente con ese indicador solicita la suspensión a
      la operadora. La operadora verifica la situación y ejecuta la suspensión en consola (D-129).
    - Evidencia: `supabase/migrations/00071_suspension_solicitada.sql`;
      `tests/integration/suspension-solicitada.test.ts`; RF-37 en `docs/trazabilidad.md`.

22. **Revisión cruzada de PR.**
    - Ubicación: §5.1.6, regla de revisión por el otro integrante.
    - Estado real: D-45 exige aprobación de otra persona, aunque permite al dueño hacer el merge administrativo. GitHub
      registra #109, #119 y #184 creados y mergeados por Sebastián sin revisión formal; #144 fue creado por Luis y
      mergeado por Sebastián, también sin revisión formal. #110 y #118 sí tienen aprobación de Sebastián después de
      solicitar cambios; #139 solo tiene un comentario, no una aprobación. La revisión cruzada se acredita en parte,
      no en todos los PR mencionados en la sección.
    - Evidencia: D-45; [PR #109](https://github.com/sebitabravo/kintumed/pull/109), [#110](https://github.com/sebitabravo/kintumed/pull/110),
      [#118](https://github.com/sebitabravo/kintumed/pull/118), [#119](https://github.com/sebitabravo/kintumed/pull/119),
      [#139](https://github.com/sebitabravo/kintumed/pull/139), [#144](https://github.com/sebitabravo/kintumed/pull/144) y
      [#184](https://github.com/sebitabravo/kintumed/pull/184).

23. **Ruta de exportación.**
    - Ubicación: §5.1.1 y Tablas 19 y 31.
    - Dice: `/api/export`.
    - Estado real: el endpoint de exportación agregada es `/api/exportacion`.
    - Evidencia: `src/pages/api/exportacion.ts`.

24. **Líneas base.**
    - Ubicación: §6.3.1 y Tabla 42.
    - Dice: líneas base `v0.1.0`, `v0.2.0`, `v0.3.0` y `v1.0.0`.
    - Estado real: el repositorio remoto publica `v1.0.0`. Las tres líneas anteriores requieren identificar
      el commit aprobado de cada hito antes de etiquetarlo.
    - Evidencia: referencias del repositorio, verificadas con `git ls-remote --tags origin`, e historial en
      `CHANGELOG.md`.

25. **Tendencia de los indicadores (CU-11).**
    - Ubicación: Tabla 76; descripción de la vista de indicadores.
    - Dice: cada KPI se muestra «con su meta y su tendencia».
    - Estado real: el candidato compara el período seleccionado con el período inmediatamente anterior de igual
      duración y muestra la dirección de cambio para métricas con datos locales. KPI externos indican que no hay
      serie local. Las tasas con menos de cinco observaciones comparables se suprimen para respetar RNF-12.
    - Evidencia: `src/lib/kpi/tendencias.ts`; `src/pages/consola/indicadores.astro`.

26. **Prueba de estrés de sincronización.**
    - Ubicación: Tabla 9 (k6) y Tabla 32 (rampa hasta falla para `POST /api/sync`).
    - Estado real: el candidato agrega una rampa k6 a `/api/sync`, acepta solo hitos del catálogo sin texto libre,
      valida su orden con `K6_HITO_ORDEN` y exige replay completo del mismo lote; aborta ante respuestas inesperadas.
      Es una rampa limitada a 150 VUs. La corrida local de `2026-12-08T02:32:26.716Z` hizo 5.577 peticiones con
      un único hito sintético y replay idempotente: p95 1.965,35 ms, cero fallos o respuestas inesperadas, replay
      final 100 % y saturación no observada hasta 150 VUs. La cuenta de prueba quedó inactiva y sin asignación; el
      evento append-only permanece solo en la base local. Esto no acredita capacidad ni SLA de producción.
    - Evidencia: `scripts/k6/sync.js`, `scripts/k6/sync-fixture.mjs`, `scripts/k6/sync-contrato.mjs` y
      `docs/rendimiento.md` (reporte y límites de la medición).

27. **Registro diferido y respaldo nocturno.**
    - Ubicación: Tabla 40, RB-01 y RB-04.
    - Estado real en el candidato local `feat/defense-candidate` (no integrado): el alta permite marcar y auditar la
      digitalización desde papel con `registro_diferido`; conserva la hora de digitalización y no inventa la hora ni
      los eventos originales (D-137). El script y el workflow de respaldo cifran con age y se restauraron localmente,
      pero el cron y destino externo no están habilitados.
    - Evidencia: `src/components/consola/FormularioAltaSolicitud.tsx`,
      `supabase/migrations/00075_registro_diferido.sql`,
      `scripts/db/backup.sh`, `.github/workflows/backup.yml`, `docs/despliegue.md` (D-114).

28. **Humo después de cada despliegue.**
    - Ubicación: Tabla 32 y Tabla 40, RB-02.
    - Estado real en el candidato local `feat/defense-candidate` (no integrado): existe `pnpm test:smoke` y el
      workflow `.github/workflows/smoke.yml`. La corrida local anterior pasó 1/1; la repetición final se detuvo antes
      del login por faltar `SMOKE_CORREO` y `SMOKE_CLAVE`. No hay evidencia de una corrida posdespliegue en producción.
    - Evidencia: `docs/operacion/runbooks.md`, sección «Humo posdespliegue».

29. **Diagramas BPMN y complementarios (EC-10).**
    - Ubicación: §6.3.1, §6.3.2 y Tabla 42.
    - Estado real en el candidato local `feat/defense-candidate` (no integrado): `docs/diagramas/` incluye síntesis
      BPMN de P1–P3, tres diagramas de casos de uso y una vista UML de despliegue. Los BPMN no expanden SP 1.3,
      SP 2.2 ni SP 3.1; ninguna vista fue validada por la contraparte institucional (G2). El Informe 2 dice que se
      generarían desde scripts; estos SVG se mantienen a mano conforme a la convención vigente del repositorio.
    - Evidencia: `docs/diagramas/README.md`, fuentes de cada figura y documentación enlazada en cada SVG.

30. **Monitoreo, capacidad y reversión.**
    - Ubicación: Tablas 6, 9, 21 y 38.
    - Estado real: no hay evidencia de monitor externo cada 5 min, serie mensual para MTBF/MTRS, uso bajo 70 % de
      capacidad ni ensayo de rollback en Vercel. La página propia se actualiza por visitas y cron.
    - Evidencia: `docs/despliegue.md`, `docs/operacion/runbooks.md` y el estado actual de `/estado`.

31. **Compatibilidad física del piloto.**
    - Ubicación: Tabla 32 y RF-34.
    - Estado real: RNF-16 se probó en un simulador Safari iOS y, el 16-dic-2026, con la PWA instalada en un Android
      físico con Chrome. No hay evidencia de prueba de consola en Edge de escritorio.
    - Evidencia: `docs/requisitos.md`, secciones «Prueba móvil en producción» y «Prueba en Android físico».

32. **Campos del Anexo E en el alta.**
    - Ubicación: Anexo E, Tabla 28; Informe 2, Tablas 47–48.
    - Estado real: el candidato captura opcionalmente edad y previsión sintéticas, las valida y guarda en las columnas
      existentes. `solicitante_cargo` y `dias_espera` siguen opcionales. Nombres, apellidos, RUN/RUT y filas reales
      permanecen excluidos.
    - Evidencia: D-135; `src/components/consola/FormularioAltaSolicitud.tsx`; migración `00073`.

33. **Fecha y hora al abrir el alta (CU-02, paso 2).**
    - Dice: la fecha y hora actuales se precargan en el formulario.
    - Estado real: el candidato muestra fecha y hora actuales de Chile al abrir el alta, solo lectura. La base fija
      `recibida_en` y `creada_en` al guardar; esa hora es la definitiva.
    - Evidencia: `tests/e2e/solicitud-alta-requerimientos.spec.ts`; `src/pages/consola/solicitudes/nueva.astro`.

34. **Recuperación y avisos de seguridad por correo.**
    - Ubicación: Tabla 35 (OWASP ASVS), V2.2.3 y V2.5.5; V2.5.6 trata el mecanismo de recuperación.
    - Estado real en el candidato local `feat/defense-candidate` (no integrado): agrega solicitud neutral, enlace de
      un solo uso, cambio de contraseña, auditoría, invalidación de sesiones y avisos Auth por cambio de contraseña
      y de MFA. El GET del enlace solo muestra una confirmación; el OTP se verifica al enviar el formulario, para
      evitar que el prefetch del correo lo consuma. Las plantillas locales están en el repositorio; SMTP, allowlist
      de redirección y prueba de entrega en producción siguen pendientes del dueño.
      V2.5.6 se marca Parcial hasta acreditar el mecanismo en el entorno real.
    - Evidencia: D-136; `docs/configuracion-supabase.md`; `src/pages/api/auth/recuperar-clave.ts`;
      `src/pages/auth/recuperacion.ts`; `supabase/config.toml`.

35. **Diferencias específicas respecto de los diagramas incrustados del Informe 2 (Figs. 1–25).**
    - Ubicación: Figuras 1, 2, 5, 10, 12, 16, 17, 19, 23, 24 y 25 del Informe 2.
    - Estado real verificado frente al código del candidato:
      - **Acceso a datos (Figs. 1, 2 y 23):** los diagramas muestran acceso en ejecución vía Supavisor (puerto 6543)
        y Drizzle sobre un esquema `kintumed`. En ejecución, Astro accede a PostgreSQL en el esquema `public` mediante
        PostgREST y RPC con el JWT de usuario bajo RLS; Drizzle define el esquema y las migraciones DDL (`drizzle/`).
      - **Realtime y avisos a la PWA (Figs. 2, 5, 19 y 23):** los diagramas BPMN muestran tareas de envío y una flecha
        WebSocket hacia la PWA. En la implementación, Supabase Realtime (`INSERT`/`UPDATE`) actualiza la consola
        (`BandejaSolicitudes.tsx`, con respaldo HTTP cada 30 s); la PWA consulta asignaciones por HTTP y sincroniza por
        lotes vía `POST /api/sync` al volver la señal (ADR-05).
      - **Estado `suspendida` (Fig. 10 vs Fig. 17):** la Fig. 10 omite la transición desde `en_curso`; la máquina de
        estados vigente sigue la Fig. 17 y permite suspender antes de `entregada` (`src/lib/estados.ts`), además del
        flujo alterno de aviso por incidente en ruta (`00071`).
      - **Despacho y programación (Figs. 12 y 16):** el hito `despacho` lo inserta el servidor de forma atómica al
        despachar (`despachar_solicitud`), evitando doble registro; `FijarProgramacion` fija fecha/hora de traslado sin
        cambiar el tipo de móvil ya requerido en el alta; `solicitud_requerimiento.detalle` existe en esquema pero no se
        expone como texto libre en el alta para reducir la superficie de PII.
      - **Respaldo, retención y cron (Figs. 24 y 25):** el cifrado de respaldos usa `age` en lugar de GPG
        (`scripts/db/backup.sh`), la retención de artefactos de respaldo en workflow es de 90 días (igual que en el
        texto), y el keep-alive / cierre mensual corren en `/api/cron/keep-alive` y `/api/cron/cierre-mes` además del
        health check público `/api/health`.
    - Evidencia: `docs/diagramas/componentes.svg`, `src/lib/estados.ts`, `src/components/consola/bandeja/BandejaSolicitudes.tsx`,
      `scripts/db/backup.sh`, `supabase/migrations/00076_endurecer_mfa_pii_y_rpc.sql`.

## 2. Contenido del Informe 1 que el Informe 2 no repite

El Informe 2 no reproduce los siguientes contenidos del Informe 1, que se mantienen en ese documento:

- **Organización:** §2.1.1, «Descripción de la organización» (antecedentes, organigrama, misión y visión, diagnóstico de
  la situación actual, cadena de valor, cuadro de mando integral, estándares y arquitectura tecnológica).
- **Justificación:** §2.2, «Justificación del problema» (§2.2.1 Relevancia del problema y §2.2.2 Complejidad del
  problema).
- **Marco teórico:** §4, «Marco teórico» (§4.1 Investigación bibliográfica y §4.2 Fundamentos conceptuales).
- **Registro de interesados:** §5.2.2.
- **Guion de entrevista y consentimiento verbal:** Anexo D, §11.4 (guion de entrevista para la unidad de transporte, con
  el consentimiento informado verbal que rige para las sesiones).
