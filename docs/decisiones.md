# Decisiones

Fuente de las decisiones de arquitectura: guía `kintumed_arquitectura_mvp.md` (8-oct-2026) y los ADR de `docs/adr/`.

## Registro de decisiones

| ID | Decisión | Motivo | Fuente |
|---|---|---|---|
| D-01 | Un solo repositorio `kintumed` (consola y PWA juntas). | Comparten esquemas Zod, cliente de Supabase, máquina de estados y esquema Drizzle; separar duplicaría lógica. | Guía §3.1 |
| D-02 | Gestor de paquetes: pnpm. | La guía prevé `pnpm-lock.yaml`; no se mezcla con npm. | Guía §3.2 |
| D-03 | Patrón: Hexagonal pragmático. Atomic Design solo en `src/components/ui/`. Clean, FSD y Micro-frontends descartados. | Dos personas y nueve semanas; el dominio se prueba sin navegador ni base. | Guía §3.4, ADR-02 |
| D-04 | Ruta única de migraciones: `src/db/schema.ts` → `drizzle/`; RLS, triggers y vistas en `supabase/migrations/`; producción aplica `drizzle/` primero. Nada se crea a mano en el dashboard. | Evita que el esquema se desincronice del código. | Guía §3.3, regla 1 |
| D-05 | Ramas: `main` (producción), `develop` (integración, rama por defecto), `feat/<nombre>` y `fix/<nombre>` con PR hacia `develop`. Solo merge con squash. | Mapea los tres entornos de la Tabla 22 del Informe 2. | Guía §4 |
| D-06 | El cliente `service_role` solo se importa desde código de servidor; las islas usan `anon` + RLS. | Defensa en profundidad de ADR-05. | Guía §3.3, regla 6 |
| D-07 | ESLint protege recursivamente el dominio con excepciones explícitas. | Evita que módulos anidados eludan la regla. | KIN-001 |
| D-08 | Checks obligatorios de `develop`: `typecheck`, `lint`, `test`, `build`. | Cubre el criterio de KIN-001; E2E y RLS se suman con sus issues. | KIN-001 |
| D-09 | Lenguaje del repositorio: el software es el desarrollo final del proyecto y su primera puesta en marcha es un piloto con datos sintéticos, sin datos identificables. La etapa siguiente es la implementación institucional, con condiciones legales. El aviso no clínico (RF-21) mantiene su texto exacto. | Los informes declaran "prototipo" y "piloto académico" para el régimen de datos, y la guía ES3 pide software funcionando. El repositorio muestra las dos etapas sin afirmar más de lo construido. | Informe 1 §1; Informe 2 §2.1.4 y §6; guía ES3; revisión del 8-oct-2026 |
| D-10 | Por la guía ES3 se agregan KIN-045 (sustentabilidad), KIN-046 (innovación) y KIN-047 (guion de demo), que son los issues #55 a #57. KIN-027 exige XLSX obligatorio con paridad de formato con el Excel de la unidad. La regla "issue #N = KIN-(N−6)" rige solo hasta KIN-044. | La rúbrica EA5 califica sustentabilidad, innovación y demo, y el docente pidió «el Excel final». Ningún issue anterior lo producía. | Guía ES3; decisión escrita del usuario, 8-oct-2026 |
| D-11 | Ningún dato real entra al repositorio: ni el Excel de la unidad, ni filas, ni agregados. El Excel se usa como especificación (columnas, catálogos, fórmulas). Cargar agregados reales exige excepción escrita del usuario y acuerdo del HHHA, y hoy no está autorizada. `.gitignore` bloquea planillas y un test falla si hay alguna versionada. | Restricción "solo datos sintéticos" y gate G0 pendiente. La Ley 21.719 trata los datos de salud como sensibles. | AGENTS.md; guía ES3 §5 |
| D-12 | Usar `doc` como único label de documentación. | Evitar filtros duplicados. | Plan de cierre, 8-oct-2026 |
| D-13 | La recepción del paciente registra `receptor_nombre` + `receptor_cargo` según el Informe 2 (personal de recepción, no paciente). Los identificadores reales de pacientes (nombre, RUT) nunca entran: el paciente existe solo como código sintético. | Proceso P2 del Informe 2 + regla de datos sintéticos. Se evaluó código `REC-n` y se descartó por perder el quién operativo. | KIN-002 |
| D-14 | Excepción explícita del usuario: se autoriza `receptor_nombre` y `receptor_cargo` del personal receptor según el Informe 2 (P2), con dato sintético. La prohibición sigue intacta para pacientes. | Texto literal del usuario, 14-oct-2026: «Excepción explícita: autorizo receptor_nombre + receptor_cargo según Informe 2 P2 (personal receptor, dato sintético). La prohibición sigue intacta para pacientes.» AGENTS.md exige aprobación escrita del usuario para cualquier excepción a sus restricciones inquebrantables. Complementa D-13. | KIN-002 |
| D-15 | `auditor` hereda la columna de Jefatura: solo lectura en todas las tablas, incluida la auditoría. | Se cubren los seis roles definidos sin inventar una columna de permisos. | Decisión escrita de Sebastián Bravo, 14-oct-2026 |
| D-16 | Licencia del repositorio: Apache-2.0, con `LICENSE` canónico y `NOTICE` de autoría. Conformidad de Luis Huiriqueo por escrito (WhatsApp, 15-oct-2026) y confirmación de los profesores de que el proyecto es de los estudiantes; validación del académico guía confirmada por el dueño (20-oct-2026); KIN-000 cerrada. | Los titulares son los estudiantes autores (Política de Propiedad Intelectual INACAP, §5.2; Reglamento Académico General 2026, art. 82). Es permisiva, concede licencia de patentes y excluye garantías; el HHHA puede adoptarla sin contrato y cubre la licencia a INACAP de §5.5. Detalle en «Licencia del repositorio (KIN-000)». | Encargo escrito de Sebastián Bravo, 14-oct-2026 |
| D-17 | Columnas de texto: tipo `text` con `CHECK (char_length(col) <= n)` según los largos `varchar(n)` del diccionario del Informe 2 (47 columnas, `drizzle/0001`). Excepción: `auditoria_acceso.recurso` sin límite. | PostgreSQL no distingue rendimiento entre `text` y `varchar(n)` y recomienda `text`; su wiki desaconseja `varchar(n)` por defecto y sugiere CHECK para limitar. `recurso` guarda `cuenta:` + HMAC-SHA256 (71 caracteres; D-22), más que los 60 del diccionario. | [PostgreSQL, tipos de caracteres](https://www.postgresql.org/docs/current/datatype-character.html); [wiki «Don't Do This»](https://wiki.postgresql.org/wiki/Don't_Do_This); aprobado por Sebastián Bravo, 15-oct-2026 |
| D-18 | La BD cumple `supabase db advisors` sin advertencias: las políticas RLS evalúan `auth.uid()` y `rol_actual()` una vez por consulta (`(SELECT ...)`, `00009`), las políticas de intento sobre `evento` exigen rol activo en vez de `USING (true)`, toda función de `public` fija `search_path`, y cada FK tiene un índice que la encabeza (`drizzle/0003`). | Reglas `security-rls-performance` y `schema-foreign-key-indexes` de la skill `supabase-postgres-best-practices`; el linter oficial las marcaba (10 políticas, 2 políticas siempre verdaderas, 1 función, 36 FK). `tests/integration/buenas-practicas-bd.test.ts` lo vigila. | [Supabase, RLS performance](https://supabase.com/docs/guides/database/postgres/row-level-security); auditoría de deuda, 15-oct-2026 |
| D-19 | Se elimina `solicitud_traslado.diagnostico_resumen`. La Tabla 48 del Informe 2 sí lista este campo; su eliminación es un desvío consciente de esa tabla, basado en el Anexo E del Informe 1 y el Excel de la unidad, que se toman como fuente para excluirlo por sensibilidad. Migración 0004 (DROP COLUMN). Aplicada en la base local el 16-oct-2026, con confirmación del dueño y respaldo previo del esquema y de los datos. | — | Decisión del dueño del proyecto |
| D-20 | KIN-005: UPDATE y DELETE sobre `evento` son no-op silenciosos: no modifican filas ni dan error. Una auditoría por sentencia registra cada intento, incluso si RLS oculta las filas; el recurso es `evento`, sin id de fila (`00016`). | Un `RAISE` revertiría la auditoría de la misma sentencia. El trigger por fila conserva el no-op para filas visibles (`00005`); el trigger por sentencia registra intentos visibles y ocultos (`00016`). | Decisión del equipo, 15-oct-2026; migraciones `00005`, `00016`; pendiente de confirmar por el dueño |
| D-21 | KIN-004: la Tabla 20 pide bloquear UPDATE y DELETE sobre `evento` «por política y por trigger». Las políticas dejan pasar UPDATE y DELETE a los roles con acceso a la fila; el bloqueo real es el trigger. | Así el intento llega al trigger por fila (`00006`) y el trigger por sentencia audita incluso filas ocultas (`00016`). `TRUNCATE` se rechaza aparte (`00007`) y no se audita porque el `RAISE` revierte la sentencia. Desvío consciente, autorizado el 15-oct-2026. | Tabla 20 del Informe 2; `00005`–`00007`, `00016` |
| D-22 | KIN-003: la bitácora de login identifica la cuenta con HMAC-SHA256 con una clave del servidor (`AUDIT_HMAC_KEY`, solo servidor), no con SHA-256 plano. | Un SHA-256 sin sal de un correo se revierte por diccionario, así que sigue siendo dato personal. Con clave de servidor el hash no se revierte sin la clave. | Implementado en `/api/auth/login`; sin clave no consulta ni autentica. |
| D-23 | Estados: `suspendida` es terminal, según la máquina de estados de la figura 17 del Informe 2. El cierre administrativo de la figura 10 aplica a atenciones completas, no a solicitudes suspendidas. | La figura 17 es la especificación formal de transiciones. Las figuras 10 y 12 cierran la suspensión con clave final: hay contradicción entre diagramas. | Confirmada por el dueño, 16-oct-2026 |
| D-24 | KIN-002: el teléfono del solicitante sí se modela; el teléfono familiar no. El límite de 20 caracteres es técnico. La base que ejecuta el traslado sigue siendo la del móvil (`movil.base_id`); la formulación del owner «base por atención» queda pendiente. | El Informe 1, «Solicitud de Traslado de Paciente», incluye teléfono entre los antecedentes; la figura 19 del Informe 2 no lo incluye. La figura 22 usa la base del móvil. | Informe 1, Solicitud de Traslado de Paciente; Informe 2, figuras 19 y 22; decisión del dueño, 16-oct-2026 |
| D-25 | Historia canónica y reejecución segura de la semilla. | No mezclar versiones. | PR #82 (`ddacdf1`) |
| D-26 | **Revertida por D-122 (5-dic-2026).** Retiro total del aviso no clínico (RF-21): se elimina el banner de todas las vistas (`BaseLayout`, `BannerNoClinico.astro`, `src/lib/aviso.ts`), su línea en `NOTICE` y su exigencia en `AGENTS.md` y la plantilla de PR. Sustituye el último enunciado de D-09. El usuario asume la responsabilidad RF-21/legal. | Excepción escrita del usuario, 16-oct-2026: «doy excepción escrita a la restricción del aviso no-clínico y asumo la responsabilidad RF-21/legal». Alcance ampliado el mismo día: «Retiro total» + «Quitar regla». Sin esta excepción el retiro estaba bloqueado por AGENTS.md. Riesgo residual: RF-21 es requisito Must del Informe y el aviso protegía legalmente al piloto. | Excepción escrita del usuario, 16-oct-2026 |
| D-27 | Logout opción (b): mostrar un aviso genérico y exigir confirmación explícita antes de cerrar sesión; usar `signOut` con `scope: 'local'`. No se informa un contador de eventos pendientes: queda para KIN-017 (cola PWA). La revocación global está fuera de alcance. | La confirmación evita cerrar por accidente; el alcance local no cierra la sesión de otros dispositivos. El contador depende de la cola PWA de KIN-017. | Decisión del dueño, 16-oct-2026 |
| D-28 | Se conserva `validarOrigenPeticion` y se aplica también a `/api/auth/logout` (POST JSON no queda cubierto por el `checkOrigin` de Astro, que solo mira cabeceras de formulario). Se fija `security.checkOrigin: true` en `astro.config.mjs`. | POST JSON no queda cubierto por el `checkOrigin` de Astro, que solo mira cabeceras de formulario. | Decisión del orquestador con delegación del owner, 16-oct-2026 |
| D-29 | Se conserva el job `windows` (Luis usa Windows 11). Sin cambio. | Sin cambio. | Decisión del orquestador con delegación del owner, 16-oct-2026 |
| D-30 | Superada por D-41. El job `integration` era manual (`workflow_dispatch`), no requerido. No corre en cada PR por costo. Verificable solo al correrlo en GitHub. | No corre en cada PR por costo. | Decisión del orquestador con delegación del owner, 16-oct-2026 |
| D-31 | Los catálogos siguen el Informe 2 y las decisiones de la unidad. Claves vigentes: 4 «Traslado a otro centro hospitalario» (destino, requiere cama), 6 «Traslado a domicilio» y 15 «Otros trámites» (destinos sin cama), 16 «Traslado suspendido» (resultado sin cama). Móviles: ATS (Transporte simple), BAS (Básico), AVA (Avanzado); dotación mínima 2 en ATS, BAS y AVA (Tango y Charly, SP 2.1), con «otros funcionarios» en AVA sin número definido. Bases Excel 3, 9, 13, 15, 18, 20 y ASA quedan inactivas. Recintos: HHHA / Hospital Dr. Hernán Henríquez Aravena / `hospital_red`; HCUM / Hospital Clínico Universidad Mayor / `clinica`; CAT / «Sin nombre en Informe 2 (sigla CAT)» / `otro`; CONAC / Corporación Nacional del Cáncer / `otro`; DIALISIS / Centros de diálisis / `dialisis`; DOMICILIO / Domicilio / `domicilio`; comuna nula. No se cargan las claves Excel 3, 5, 7/1 y 8 hasta KIN-042; `7/1` no se mapea a 7 porque la Tabla 63 define `id` como `smallint`. Clave 11: «Domicilio a control hospital o procedimiento hospital», destino sin cama, significado verbal del dueño (16-oct-2026); se carga inactiva hasta que el owner la active (decisión del dueño, 17-oct-2026; PR #95). Clave 15 queda como «Otros trámites» vigente; la contradicción con Luis quedó resuelta en PR #95. Los requerimientos provienen de la sección «Requerimientos» de la Solicitud de Traslado, la Hoja de Registro de la operadora y la FAT; Tabla 71: dispositivo, posicion, condicion; se usan siglas como código. No se cargan «No indicados», «Otros» ni «S. T» (sin significado confirmado). La clasificación por categoría es del orquestador; el owner puede ajustarla con una migración nueva. | Evita asignar semántica no respaldada por el Informe 2. Las bases sin nombre definido usan su código técnico y siguen inactivas. AEROMÉDICO: código `AEM` propuesto, sin confirmar y no cargado. | Informe 2, Tablas 63, 64, 66, 67 y 79; Informe 2, Tablas 67 y 71, SP 2.1; Informe 1, Anexo E (Tabla 28); formularios de la unidad (plantillas en blanco); decisión del owner, 17-oct-2026 |
| D-32 | Se implementan las escrituras mínimas necesarias para CU-02, CU-05, CU-06, CU-09 y SP 1.1/1.3/2.1: la operadora inserta requerimientos de sus solicitudes y asignaciones de atenciones despachadas, y actualiza estado, programación, motivo de suspensión y clave final; el gestor de cama actualiza destino/servicio/sala/cama y solo puede cambiar `en_gestion_cama` a `programada` o `suspendida`. Ningún rol inserta eventos directamente; los genera el trigger. | La Tabla 20 asigna al gestor de cama «Leer» solicitudes; CU-05 establece «Destino final confirmado; estado Programada» y SP 1.3 le asigna gestionar los intentos y el destino aceptado. Se registra explícitamente el desvío acotado de la matriz. | Informe 2, Tabla 20, CU-02, CU-05, CU-06, CU-09 y SP 1.1, 1.3, 2.1; migración `00012`; confirmada por el dueño, 16-oct-2026 |
| D-33 | La exportación estadística de CU-12 contiene conteos agregados por mes, clave, tipo de móvil, base y recinto, no filas por traslado. El XLSX conserva hojas mensuales y encabezados de categorías no identificables del Excel; excluye F (nombres), G (apellidos), H (RUT), I (edad), B (operador de turno) y R (texto libre). Se registra la exportación con hash. | CU-12 dice «generar CSV o XLSX agregado»; SP 3.2 y RF-26 describen resultados agregados sin identificadores. | Informe 2, SP 3.2, RF-26, CU-12 y Tabla 75; decisión del owner, 16-oct-2026 |
| D-34 | Auth del stack local: registro público desactivado (`enable_signup = false` en `[auth]` y `[auth.email]`), contraseña mínima de 12 caracteres, y `site_url` y redirecciones en el puerto de Astro (4321). Los valores de `staging` y `prod` se cargan en el panel como paso humano (`docs/configuracion-supabase.md`). | Las cuentas del piloto las crea el administrador; con el registro abierto cualquiera creaba una cuenta. Los 12 caracteres son elección técnica, no vienen de un informe. | Decisión del orquestador con delegación del owner, 16-oct-2026 |
| D-35 | Cabeceras de seguridad en las respuestas del middleware: `Content-Security-Policy: frame-ancestors 'none'`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff` y `Referrer-Policy: strict-origin-when-cross-origin`. No se añade una CSP completa: rompería los scripts de Astro sin prueba de navegador. | Cubre clickjacking y MIME sniffing sin tocar scripts. La CSP completa queda para una prueba de navegador. | Decisión del orquestador con delegación del owner, 16-oct-2026 |
| D-36 | El guard de inmutabilidad de la semilla compara todas las filas de `evento` y `hito_atencion` bajo las solicitudes y atenciones sembradas, no solo los ids generados. Una fila extra aborta antes de escribir. Una base vacía o parcial se acepta, porque la semilla la completa con upsert. | Antes, una fila extra bajo un agregado sembrado pasaba sin verse (B5). | Decisión del orquestador con delegación del owner, 16-oct-2026 |
| D-37 | C2: la cookie de sesión sigue `httpOnly`. Las islas que necesiten JWT (Realtime en KIN-011 y PWA en KIN-017) piden el access token de sesión a un endpoint interno (`GET /api/auth/token`, con sesión válida y origen validado, respuesta sin caché). El access token de sesión se mantiene en memoria JS, tiene vida 1 h y se renueva 60 s antes (D-37); nunca se guarda en `localStorage`. La isla de la bandeja (KIN-011) ya usa este patrón. Implementación verificada en KIN-011: `supabase/config.toml` fija `jwt_expiry = 3600` s (1 h); la renovación del access token se programa 60 s antes de expirar (`expiraEn - Date.now() - 60_000`). **Residual aceptado (revisión de PR #107)**: el `access_token` de Supabase dura hasta 3600 s (`supabase/config.toml`); un XSS en la isla podría leerlo de memoria y reutilizarlo hasta su expiración. No se expone el `refresh_token`; la cookie sigue `HttpOnly`, el endpoint valida el origen y responde `no-store`, y el cliente no persiste la sesión. La CSP completa sigue diferida (D-35) y no se baja `jwt_expiry` global porque afecta todas las sesiones sin eliminar el riesgo; una TTL específica para Realtime queda como endurecimiento futuro. | Sin `httpOnly`, el `refresh_token` quedaría legible por JS y expuesto a XSS. El patrón BFF limita el JWT a la vida de la isla. | Decisión del dueño, 17-oct-2026, opción (a) de la propuesta del lote 7; AGENTS.md (islas con anon + RLS); `supabase/config.toml`; `src/components/consola/bandeja/BandejaSolicitudes.tsx` |
| D-38 | CU-01: 5 fallos consecutivos por cuenta bloquean 15 minutos desde el quinto; un éxito o el vencimiento reinician el contador. El contador vive en `bloqueo_login` y decide antes de Supabase Auth en una sola sentencia atómica. Se rechaza la ventana móvil sobre `auditoria_acceso` (bloqueo de 0 a 15 minutos desde el primer fallo y lectura previa sin lock). | La fila por cuenta serializa intentos paralelos; el conteo optimista reserva el intento antes de consultar Supabase Auth. | CU-01 y Tabla 76 del Informe 2; duración confirmada por el dueño, 16-oct-2026; reinicio y conteo optimista, decisión técnica del orquestador con delegación del dueño |
| D-39 | La persistencia de la semilla deriva las columnas SQL del esquema Drizzle con `getTableColumns`. Las exclusiones del generador son explícitas por tabla; `solicitud_traslado.solicitante_telefono` se omite porque la semilla no tiene valor para esa columna y no debe sobrescribir valores existentes con `NULL`. Las columnas de actualización de cada `ON CONFLICT` también quedan explícitas. | Evita duplicar a mano las columnas del esquema y conserva las sentencias, parámetros y políticas de conflicto previas, verificadas por la caracterización sin reset. | Decisión técnica, lote 7; `scripts/seed/persistencia.caracterizacion.test.ts` |
| D-40 | H1: merge a `develop` exige al menos 1 aprobación de un revisor distinto del autor, y las aprobaciones obsoletas se descartan al subir commits nuevos. Sin merges propios (AGENTS.md). La regla se configura en GitHub como paso humano (`docs/despliegue.md`). Revisores: pendiente de nombrar por el dueño. | 32 de 34 PRs se mergearon sin revisión (auditoría H1, 16-oct-2026), lo que deja un único punto de falla en calidad y seguridad. | Decisión del dueño, 17-oct-2026 |
| D-41 | El job `integration` (Postgres local con Supabase CLI y Docker) corre en cada PR a `develop` y `main`, en cada push a esas ramas y en `workflow_dispatch`. Es obligatorio en branch protection (paso humano). Reemplaza D-30. Aplica primero las migraciones de Drizzle y luego las de Supabase, como exige AGENTS.md; no usa `supabase db reset`. | RLS, append-only y esquema solo se verifican con la integración: sin ella, un cambio de política puede pasar sin detección. Costo asumido: 2–3 h de configuración inicial y minutos extra por build. | Decisión del dueño, 17-oct-2026; reemplaza D-30 |
| D-42 | El alta de solicitud bloquea estrictamente texto con apariencia de identificadores: si un campo parece RUN/RUT o nombre de persona, el endpoint responde 422 `posible_pii` y la isla pide corregir; nada se guarda, ni con confirmación del usuario. `src/lib/solicitud/pii.ts` detecta ambos casos y corre en cliente y servidor. | Restricción inquebrantable «solo datos sintéticos» de AGENTS.md y CP-02. Se evaluó pedir confirmación y guardar si el usuario insiste (opción B) y se descartó; la única excepción vigente es la de D-14 (personal receptor), que no cubre pacientes. | Decisión escrita del usuario, 17-oct-2026 (opción A); AGENTS.md; CP-02; D-14 |
| D-43 | El folio de `solicitud_traslado` lo genera la base con `GENERATED BY DEFAULT AS IDENTITY` desde 10001 (`drizzle/0009`). Los rangos 4xxx (fixtures de integración) y 6xxx–7xxx (semilla) quedan reservados a inserción explícita; `BY DEFAULT` la respeta. | Único y correlativo sin carreras entre altas concurrentes, sin calcular el máximo desde la aplicación. | Decisión técnica del orquestador con delegación del owner, 17-oct-2026 |
| D-44 | El alta (RF-01/RF-02/RF-03/RF-29, CU-02) entra por `public.registrar_solicitud` (`supabase/migrations/00021`), función `SECURITY DEFINER` que revalida `rol_actual() = 'operadora'` (42501 `rol_no_autorizado`), clave vigente (`P0001`) y código `^PAC-[0-9]+$` (`P0001`), resuelve o crea el paciente sintético e inserta la solicitud y su evento `registrar` en la misma transacción; el endpoint `POST /api/solicitudes` la llama con la sesión del usuario. `via_ingreso` pasa a catálogo base en `00020` (KIN-008 lo había diferido); `servicio` sigue siendo dato de la semilla. El alta por trigger se descartó: la semilla inserta sus eventos por separado y el trigger los duplicaría. | Dos llamadas PostgREST no son atómicas entre sí; la función da el «sin efectos parciales» del CP y vuelve a validar sin confiar en el cliente (doble autorización). | Decisión técnica del orquestador con delegación del owner, 17-oct-2026; RF-01/RF-02/RF-03/RF-29 y CU-02 del Informe 2 |
| D-45 | Actualiza la regla de aprobación de D-40. Los PR a `develop` y `main` requieren al menos 1 aprobación de alguien distinto del autor; el dueño puede mergear su propio PR como administrador. Se requieren los checks `typecheck`, `lint`, `test`, `build` e `integration`; se descartan aprobaciones obsoletas y la rama debe estar al día. La aplicación a administradores está desactivada y CODEOWNERS no es requisito. | Un PR se mergeó con cero aprobaciones el 18-oct-2026 por una persona colaboradora; el dueño fijó la regla para evitar merges sin revisión, con excepción administrativa propia. | Decisión escrita del dueño, 18-oct-2026; auditoría de branch protection |
| D-46 | RF-03 (prioridad operativa del catálogo) no aplica a esta unidad: recibe la solicitud de traslado del paciente y después asigna la unidad de transporte; el alta no captura prioridad. El criterio de prioridad de issue 13 queda cerrado como no aplicable. El Informe 1, Tabla 23 (RF-03 Could, «Catálogo definido por el dueño») y el Informe 2, Tabla 81 («Priorizada») permanecen como referencias. La aclaración del dueño, 18-oct-2026, es la fuente de esta decisión porque los informes delegan el catálogo al dueño. | No hay una lista de prioridades en la hoja de registro de la unidad ni en la planilla de digitación. | Dueño, 18-oct-2026 |
| D-47 | Gestión de cama (KIN-009, CU-05, RF-23/27/28/41): el intento de cama se escribe solo con `registrar_intento_cama` (`00023` y `00024`). La función inserta el intento y su evento `intento_cama` en una transacción; si el resultado es `aceptada`, fija destino final, servicio/sala/cama y pasa a `programada`. La guarda `solicitud_exigir_cama_confirmada` impide `en_gestion_cama → programada` sin un intento `aceptada` en el recinto del destino final, por cualquier ruta. Un intento con respuesta exige `receptor_cargo` (RF-28, autorizador por rol); `sin_respuesta` no lo tiene. Hay a lo sumo una `aceptada` por solicitud. `consultado_en` lo fija el servidor. El INSERT directo sobre `intento_cama` queda revocado para `authenticated`, como #99 (`00022`). | La clave 4 transiciona solo con cama confirmada. La RLS de `00012` y `00014` permitía el UPDATE directo a `programada`: la guarda lo cierra para todo rol. Un solo escritor del evento (patrón de D-44): dos escritores duplicaban la historia del seed. Decisión técnica del orquestador; el dueño puede revertir la revocación del INSERT directo. | Informe 2, CU-05, RF-41, SP 1.3, P1 y Figura 17; Informe 1, Tabla 23 (RF-23, RF-27, RF-28); D-32; D-44 |
| D-48 | Suspensión por cupo (KIN-009, SP 1.3, CU-05): el gestor suspende una solicitud de clave 4 desde `en_gestion_cama` con motivo «cupo», solo después de al menos un intento de cama. Se hace con `suspender_solicitud_por_cupo` (`00025`). `motivo_suspension_id` solo puede fijarlo el gestor en esa suspensión (`validar_campos_solicitud_por_rol`). El evento `suspender` guarda `motivo_suspension_id` y `motivo`. Otros motivos quedan en la operadora (SP 3.1, KIN-021). El Excel `DIGITACION 2026` (12 hojas mensuales) no contiene el bloque «Solicitud Cama»: sus campos se rigen por el Informe. | El Informe se contradice: SP 1.3 dice que el gestor deriva a suspensión y SP 3.1 dice que la operadora elige el motivo. D-32, confirmada por el dueño, permite al gestor pasar `en_gestion_cama` a `suspendida`. Se toma D-32 y se acota el motivo a «cupo», el único que SP 1.3 atribuye al gestor. Decisión técnica; el dueño puede revertirla. | Informe 2: SP 1.3, P1, SP 3.1, Tabla 20; D-32; `scripts/seed/catalogos-base.ts` (motivo «cupo») |
| D-49 | Cierre de CP-16 (KIN-003): el middleware registra en `auditoria_acceso` cada denegación RBAC a una sesión autenticada, con `accion = 'acceso_denegado'`, `resultado = 'rechazo'`, `recurso` = ruta normalizada, IP y navegador como en el login. Aplica a páginas (redirección a la vista del rol) y a `/api` (403 JSON). Las visitas sin sesión no se auditan porque no tienen `usuario_id`. Si la inserción falla, la denegación no cambia y el error queda en consola (`[middleware]`): a diferencia del login, que responde 503 si no audita un éxito, aquí la denegación no depende de la auditoría. `direccionCliente` pasa de `login.ts` a `src/lib/supabase/auditoria.ts`. | Informe 2, CP-16 («redirección y registro en auditoría») y Tabla 62 (bitácora de accesos). Trade-off: si la base no responde, el intento queda solo en los logs del hosting. Cierre pedido por el dueño, 18-oct-2026. | `src/middleware.ts`; `src/middleware.test.ts`; `src/lib/supabase/auditoria.test.ts`; `tests/e2e/acceso-admin.spec.ts` |
| D-50 | Eventos append-only (KIN-004, D-32) y lectura (KIN-012). Ningún rol inserta `evento` directamente: la función SECURITY DEFINER o el trigger de cada acción lo escribe en la misma transacción. `00027` revoca INSERT a `anon` y `authenticated`. La lectura RLS conserva la política `evento_select` de `00009`: operadora, gestor de cama, jefatura, admin y auditor leen eventos; tripulación lee los propios. Auditor mantiene solo lectura en todas las tablas (D-15). KIN-012 muestra la cronología de la solicitud y su atención a los cinco roles de consola, y la página no reemplaza la autorización RLS. | La inserción del cliente permitiría falsificar la historia y pondría en riesgo CP-17. Se mantiene la matriz RLS existente; filtrar la página a una solicitud evita consultar agregados ajenos al historial sin reducir los permisos de la operadora ni de auditoría. | Informe 2, Tabla 20; D-15, D-32; `supabase/migrations/00009_rls_buenas_practicas.sql`, `00027_evento_sin_insert_cliente.sql`; `tests/integration/rls.test.ts`, `tests/integration/historial.test.ts`; ADR-05 |
| D-51 | Auditoría de catálogos (KIN-008, EC-04). Cada INSERT, UPDATE o DELETE sobre los 14 catálogos (`rol`, `tipo_movil`, `tipo_hito`, `clave_traslado`, `base`, `recinto`, `via_ingreso`, `motivo_suspension`, `requerimiento`, `documento_tipo`, `tipo_incidente`, `servicio`, `movil`, `motivo_rechazo`) escribe una fila en `auditoria_acceso` con `accion` = `catalogo_insert`, `catalogo_update` o `catalogo_delete`, `recurso` = `tabla:id`, `usuario_id` = `auth.uid()` y `resultado` = `exito`. Lo hace un trigger AFTER ROW con función SECURITY DEFINER. La carga inicial es la semilla versionada (`00018` y `scripts/seed`) y no deja fila. Un intento que RLS no admite no cambia la fila y no deja fila. | EC-04 pide «semilla versionada + tabla con auditoría»; la Tabla 62 incluye «cambios de catálogo» entre las acciones sensibles. | Informe 2, EC-04 y Tabla 62; `supabase/migrations/00028_auditoria_cambios_catalogo.sql`; `tests/integration/auditoria-catalogos.test.ts` |
| D-52 | Clave de evaluación de cama desde el catálogo. El dominio (`src/lib/estados.ts`) deja de fijar el id 4: la guarda de `evaluar` exige `claveRequiereCama === true` y la de `programar` exige `=== false`. El valor sale de `clave_traslado.requiere_cama`, que ya usan las guardas SQL (`00011`, `00019`). El seed toma el flag de su propio catálogo. | AGENTS.md («catálogos en BD, no fijos en código») y el criterio de #14 («La app no los hard-codea»). | AGENTS.md; issue #14; `src/lib/estados.ts`; `scripts/seed/generar-casos.ts` |
| D-53 | Sin límite de intentos por IP en `POST /api/auth/login`. El control es por cuenta: 5 fallos bloquean 15 minutos (CU-01, D-38). La unidad sale a internet por el NAT del HHHA (Tabla 21, figura 23), así que un límite por IP bloquearía a todos los usuarios de la unidad a la vez. El límite de Supabase Auth (`supabase/config.toml`, `[auth.rate_limit] sign_in_sign_ups = 30` por 5 min) cuenta la IP que llama a Auth, es decir, la del servidor, no la del usuario. | Decisión de diseño con evidencia del Informe. Se revisa si el dueño pide otro control. | Informe 2, Tabla 21 y figura 23; D-38; `supabase/config.toml` |
| D-54 | Escrituras de cliente sobre tablas derivadas (KIN-004). Permitidas por política: `solicitud_requerimiento` y `tripulante_atencion` (operadora, como dice D-32) y `paciente` (operadora, solo sintéticos, al registrar la solicitud). Sin política de escritura: `documento_atencion` y `dispositivo`, hasta que su caso de uso defina cómo escriben. | D-32 nombra las escrituras de la operadora; sin fila en la Tabla 20 no hay permiso por defecto. | Informe 2, Tabla 20 y SP 1.1; D-32; `supabase/migrations/00012_permisos_cu_solicitud.sql`, `00013_paciente_insert_operadora.sql`; `tests/integration/rls.test.ts` |
| D-55 | Evaluación de la solicitud registrada (KIN-010, CU-03, CU-04, CU-06): las tres acciones salen de un solo endpoint `POST /api/solicitudes/evaluacion` y de una sola función `public.evaluar_solicitud(p_solicitud_id, p_accion, p_programada_para, p_motivo)` (`00026`), que revalida `rol_actual() = 'operadora'` (42501), el estado `registrada` (P0001 `estado_invalido`), la clave y los datos, y hace un solo `UPDATE`; el evento lo sigue escribiendo `validar_transicion_solicitud`, de modo que hay un solo escritor (D-32, D-44, D-47). El motivo del rechazo es un catálogo propio, `motivo_rechazo`, con los valores oficiales de la unidad para cancelación de traslado: «Falta de cama», «Falta de móvil», «Rechazo de traslado» y «Por indicaciones del médico». La RPC deja el id en el GUC de transacción `kin.motivo_rechazo_id` y la observación (máximo 200; obligatoria para «Rechazo de traslado» y «Por indicaciones del médico», opcional en el resto) en `kin.observacion_rechazo`; el trigger los lee con `current_setting` y el evento guarda `datos.motivo_rechazo_id` y `datos.observacion`. Programar exige una `programada_para` finita y solo claves sin cama; `evaluar` exige una clave con `requiere_cama = true` (no el literal 4). El dominio usa `claveRequiereCama` (D-52) y la RPC lee el mismo flag del catálogo; no hay id fijo. **Rechazar sin motivo queda bloqueado también por la vía directa**: el trigger rechaza `estado = 'rechazada'` sin id en el GUC con `motivo_requerido`, así que el `UPDATE` directo que `00012` concede a la operadora ya no rechaza sin motivo. **El PII de la observación se revisa en la RPC** con `detectar_pii_motivo` (RUN y marcador de persona seguido de nombre, mismos patrones que `pii.ts`, código `observacion_con_pii`); el detector completo, con nombres sin marcador, sigue en el endpoint y en la isla. Las guardas de clave (`evaluar`) y de fecha (`programar`) están también en el trigger. La observación se acota a 200 caracteres dentro de la función (D-17); el catálogo se valida en la RPC (`motivo_rechazo_invalido`). La fecha pasada no bloquea: la interfaz avisa sin impedir el envío (CU-06). Opciones de PII evaluadas: (a) floor SQL en la RPC, elegida: es la frontera que ve cualquier ruta hacia `evento`, y la regex sola no cubre texto libre, así que el floor cubre estructura (RUN, marcador + nombre) y la aplicación cubre el resto; (b) aceptar el hueco por escrito, descartada: exige excepción escrita del usuario (AGENTS.md, datos sintéticos); (c) revocar `EXECUTE` a `authenticated` y llamar por servidor, descartada: cambia el modelo anon+RLS y obliga a `service_role` en el endpoint. Desviación del Informe 2: `motivo_rechazo` no figura en las Figuras 18–22; se incorpora como catálogo oficial de la unidad (confirmado por el usuario, 20-oct-2026) y los tests de contrato pasan a 31 tablas, 31 claves primarias y 21 claves únicas. Confirmar con el owner. Residual: un nombre sin marcador enviado directo a la RPC pasa; `registrar_solicitud` y `registrar_intento_cama` no tienen floor SQL (TODO-de-la-IA, punto 6). Allow list de estado clínico y logística (`Estable`, `Crítico`, `Traslado`, etc.): «Paciente Estable» no marca nombre. La lista vive en `pii.ts` y en `detectar_pii_motivo`; ambos devuelven el mismo resultado en los casos revisados. | El Informe 2 solo define catálogo de motivos para la suspensión (RF-42): agregar `motivo_rechazo` sería inventar DDL, y el evento append-only ya es el registro de auditoría con su `actor_id`. La decisión de rechazo sin motivo sigue el Informe 2, CU-04: «Sin motivo: bloqueado». Informe 2, CU-03, CU-04, CU-06, RF-42, figura 17, Tabla 20; D-25, D-32, D-42, D-44, D-47; AGENTS.md («Solo datos sintéticos»); `00026`; `tests/integration/programar-rechazar.test.ts` y `transiciones-figura-17.test.ts`; decisión técnica del orquestador, 20-oct-2026, con mandato del usuario para elegir la opción de PII tras investigación (Supabase: funciones SECURITY DEFINER con EXECUTE explícito; PostgreSQL: CHECK y triggers aplican sin importar el origen de la escritura). |
| D-56 | Texto libre de `solicitud_traslado` con floor PII en SQL (D-42, B3): `observaciones`, `sala_cama_origen` y `servicio_sala_cama_destino` se revisan en un trigger BEFORE INSERT/UPDATE con `detectar_pii_motivo` (D-55: RUN y marcador de persona seguido de nombre). Un texto con datos personales falla con `texto_con_pii` aunque la escritura no pase por la aplicación; cubre `registrar_solicitud` (00021) y cualquier UPDATE directo. `registrar_intento_cama` no se filtra en SQL: `receptor_cargo` es dato sintético del personal receptor (D-14). Residual declarado: un nombre sin marcador pasa en SQL; el detector completo sigue en la aplicación (D-42). | D-42 bloquea en cliente y servidor, pero la regla inquebrantable (AGENTS.md) exige que el dato personal no entre por ninguna vía. Se reutiliza el detector de D-55 para no duplicarlo. Cerrar el residual sin excepción exige NER (dependencia nueva) o no permitir texto libre: ambas son decisión del owner. | `supabase/migrations/00029_pii_texto_libre_solicitud.sql`; `tests/integration/registrar-solicitud.test.ts`; D-14; D-42; D-55; AGENTS.md |
| D-57 | Nombres sin marcador en las observaciones (KIN-007, KIN-010, B3): un par de palabras capitalizadas se marca como nombre en el alta, en la evaluación y en el trigger SQL `solicitud_rechazar_pii_texto` (`detectar_pii_motivo(texto, TRUE)`, `00030`), salvo que ambas palabras sean cargo (`VOCABULARIO_CARGO`) o alguna sea estado clínico o logística (`PALABRAS_CLINICAS_O_LOGISTICAS`). Criterio conservador: «Hospital Regional» en observaciones se marca y la operadora lo reescribe. La sala y el servicio de cama no usan esta regla. Residual aceptado por excepción escrita del usuario (20-oct-2026, con instrucción operativa a la unidad: usar solo códigos sintéticos en texto libre): un nombre de una sola palabra sin marcador («Juan») pasa. Motivo: NER exige dependencia nueva y el filtro SQL no puede usarlo; retirar el texto libre contradice el Informe 2. Paridad verificada: 20 de 20 casos iguales entre SQL y `pii.ts`. | Cerrar el par de palabras con NER exige una dependencia nueva (AGENTS.md, sin issue). Retirar el texto libre contradice el Informe 2 (observaciones del alta y del rechazo). El criterio conservador prefiere el falso positivo al dato personal, según la regla de datos sintéticos. | AGENTS.md («Solo datos sintéticos»); D-42; D-55; D-56; `supabase/migrations/00030_pii_nombres_sin_marcador.sql`; `src/lib/solicitud/pii.ts` |
| D-60 | CU-14 (KIN-028): catálogos administrables = claves, recintos, móviles, bases y requerimientos. Desactivar = `vigente = false`; nunca DELETE: `REVOKE DELETE` y sin políticas DELETE en los 13 catálogos y en `usuario` (`supabase/migrations/00032`). `vigente` nuevo en `recinto`, `movil` y `requerimiento` (`drizzle/0012`, default `true`), con el mismo nombre que `clave_traslado.vigente` (Tabla 63). Un elemento inactivo no entra en registros nuevos: triggers `exigir_catalogo_vigente` en `solicitud_requerimiento`, `intento_cama`, destinos de `solicitud_traslado`, `atencion_traslado.movil_id` y `entrega_paciente`. El histórico no cambia. «Catálogo versionado y auditado» = cada cambio queda en `auditoria_acceso` con el actor (`kin.actor_id` fijado por las funciones `admin_*`; antes el trigger solo leía `auth.uid()`, nulo con service_role). | Informe 2, CU-14 y Tabla 63. Desvío: el Informe no define columna de baja en `recinto`, `movil` ni `requerimiento`; se usa `vigente` por coherencia con `clave_traslado`. Revisar con el dueño. | Mandato del dueño (20-oct-2026: «modifica lo que tengas que modificar») Evidencia: `supabase/migrations/00032_admin_catalogos.sql`, `00033_serializar_id_catalogo.sql`, `drizzle/0012_lyrical_johnny_blaze.sql`; `tests/integration/admin-catalogos.test.ts` (incluye la concurrencia de ids), `tests/integration/rls.test.ts` (DELETE denegado) y `tests/integration/auditoria-catalogos.test.ts`; PR #106. |
| D-61 | CU-13 (KIN-028): desactivar una cuenta corta sus sesiones en la misma transacción (`auth.sessions`). `auth.admin.signOut` recibe el JWT, no el uid, así que la revocación va por `admin_revocar_sesiones`. Un access token ya emitido sigue válido hasta que expire; la pantalla lo informa. | Informe 2, CU-13 («crear, desactivar o cambiar el rol; revocar sesiones»); Tabla 59 («la baja es lógica») | Verificado en `node_modules/@supabase/auth-js` 2.117.3 (`GoTrueAdminApi.d.ts:61`) Evidencia: `supabase/migrations/00031_admin_usuarios_transaccional.sql`; `tests/integration/admin-usuarios.test.ts`, `src/lib/admin/servicio-usuarios.test.ts` y `tests/e2e/admin-kin028.spec.ts` (alta de cuenta con 303); PR #106. |
| D-62 | Vista inicial por rol (CU-01): el middleware no cambia (`obtenerRutaInicioPorRol` sigue igual). Páginas índice resuelven el rol: `/consola` redirige operadora a `/consola/solicitudes` (bandeja KIN-011, PR #107) y gestor de cama a `/consola/cama`; jefatura y auditor ven un placeholder con su issue (KIN-012, KIN-026; KIN-029, KIN-012). `/admin` es una home con dos tarjetas: Usuarios (`/admin/usuarios`) y Catálogos (`/admin/catalogos`). `/pwa` es un placeholder para tripulación (KIN-016 · #22). Así las URLs escritas a mano dejan de dar 404. Implementado en KIN-011 (PR #107). | CU-01 (Informe 2): «redirige a la vista del rol»; el Informe no fija cada pantalla. | Decisión UX del dueño (2026-10-21), propuesta revisada; actualizada al implementarse KIN-011 (PR #107) |
| D-63 | Excepción al alcance de KIN-028: `"/api/admin": ["admin"]` en `REGLAS_RUTAS_ROLES` (`src/middleware.ts`, base de KIN-003 en PR #69). Sin esa línea todo `/api/admin/*` devuelve 403 y el panel no funciona. Las RPC de administración revalidan al admin en BD (`admin_verificar_actor`): defensa en profundidad. Tests en `src/middleware.test.ts`. | CU-13 y CU-14 son del rol Administrador (Informe 2). | Autorizado por el dueño (2026-10-21). |
| D-64 | Dependencia de desarrollo `axe-core@4.14.0` (fijada, sin rango) para pruebas de accesibilidad WCAG 2.2 AA en `tests/e2e/admin-kin028.spec.ts`. Publicada el 2026-10-05 (pasa el cooldown de 3 días). Verificado que axe reporta una violación conocida (`image-alt`) antes de confiar en el verde. Mantenedores de Deque. | DESIGN.md (contraste AA, objetivos de 44 px, foco visible). KIN-032 (#38) tratará el resto de páginas. | Autorizado por el dueño (2026-10-21), en esta PR Evidencia: `tests/e2e/axe-control.spec.ts` (control persistido: axe reporta `image-alt`) y `tests/e2e/admin-kin028.spec.ts` (5 pruebas axe); PR #106. |
| D-65 | Rediseño visual de la consola, la PWA y el admin (dirección A, «Consola de coordinación»; ver `odd/direcciones-visuales.md`). Dependencia de runtime `motion@14.3.0` (fijada, sin rango; publicada el 2026-10-15, pasa el cooldown de 3 días; `motion@14.5.0`, publicada el 2026-10-21, queda fuera). Uso: animación DOM en islas o scripts cliente, sin SSR. Animación CSS/Tailwind primero; solo `transform` y `opacity`; duraciones ≤ 300 ms; sin bucles infinitos decorativos; `prefers-reduced-motion` quita el desplazamiento y conserva color y opacidad. Sin gradientes, sombras decorativas ni logos institucionales. SVG propios y datos solo sintéticos. | DESIGN.md (tokens y movimiento); AGENTS.md («Diseño visual» y «Dependencias»); KIN-032 (#38) trata el resto de páginas. | Autorizado por el dueño (2026-10-21) en el chat, tras revisar la propuesta de Codex. Rama `feat/visual-redesign` sin issue propio: el PR cita esta fila en lugar de un issue. |
| D-66 | Bandeja (KIN-011, #17): filtro «móvil» de CU-08 = tipo de móvil requerido (`tipo_movil_req_id`, catálogo ATS/BAS/AVA); el móvil asignado queda para KIN-014 (CU-07). RF-14 «buscar por código o estado»: la caja de búsqueda acepta folio o `PAC-####` y el estado se filtra con su control; no hay búsqueda por identidad. Refresco de respaldo sin Realtime = 30 s (CU-08). Terminales `cerrada` y `rechazada` muestran «No aplica» y «Sin acción pendiente». Índice compuesto para el orden global sin filtro: diferido a KIN-031 (#37); el índice previsto por el Informe 2 `solicitud_traslado (estado, recibida_en)` ya existe (`drizzle/0002`). Parche de seguridad de dependencias: `zod` 4.6.6 y override transitivo; `undici` 8.12.3 por override (ambos pasan el cooldown). | Informe 2 (CU-08, HU-02, KPI-S3, CP-01); Informe 1 (RF-04, RF-05, RF-14, RF-15); Figura 17 (máquina de estados), que coincide con `src/lib/estados.ts`. | Aprobado por el dueño (2026-10-24) como defaults propuestos en la revisión de la PR #107. |
| D-67 | Despacho solo por RPC: `despachar_solicitud` (`00035`) es la única vía que escribe atención, tripulación, hito y pasa la solicitud a `despachada`. Se retiran las políticas y el `GRANT` de INSERT directo de la operadora sobre `atencion_traslado` y `tripulante_atencion`. El trigger `solicitud_exigir_despacho_rpc` bloquea `programada → despachada` si no viene de la RPC (GUC `kin.despacho`). | Un INSERT directo deja una atención sin hito, tripulación ni evento: efectos parciales, prohibidos por CU-07 6a y el criterio 3 de #20. Supera la parte de D-32 y D-54 que concedía esas escrituras. | CU-07 pasos 6 y 6a; confirmado por el dueño (24-oct-2026) |
| D-68 | Exclusividad de móvil: la RPC bloquea la fila con `UPDATE movil ... WHERE estado = 'disponible' AND vigente` y, con el bloqueo tomado, rechaza si hay una atención que ocupe ese móvil (`NOT EXISTS`). Una atención ocupa el móvil mientras no esté cerrada **y** no tenga el hito `disponible` (D-106, Fig. 9: el móvil se libera antes del cierre). Conflicto: `movil_no_disponible` (HTTP 409). No hay índice único parcial sobre `movil_id`: la semilla local deja de 6 a 14 atenciones abiertas en cada móvil (9001 a 9006) y el índice fallaría en `db:migrate`. | Dos sesiones que despachan el mismo móvil: la segunda espera el bloqueo y falla sin efectos (CP-04, `despacho-concurrencia.test.ts`). | CU-07 6a; CP-04 de Informe 2. Pendiente: si la semilla debe cerrar atenciones históricas, el índice vuelve a ser viable |
| D-69 | Orden de capacidad ATS < BAS < AVA en la columna `tipo_movil.nivel` (1, 2 y 3; `drizzle/0014` y `00037`), que lee `nivel_tipo_movil`. Un tipo sin nivel se rechaza como `tipo_movil_desconocido`. Dotación mínima = `tipo_movil.dotacion_minima` (semilla: `"2"`) y al menos un `tango` y un `charly` en la tripulación. Pendiente del dueño: dotación por tipo; una revisión externa propone AVA = 3 con enfermero o médico, y eso no está en los informes. | RF-30 deja el catálogo logístico al dueño; sin orden no hay «igual o superior» que validar (CU-07, precondiciones). AGENTS: catálogos en BD, no fijos en código. | RF-30 (Informe 1); CU-07 pasos 4 y 4a; actores del Informe 2 (TENS = Tango, conductor = Charly). Orden confirmado por el dueño (24-oct-2026) |
| D-70 | `atencion_traslado.numero_fat` con identidad `GENERATED BY DEFAULT` desde 10001 (`drizzle/0013`), asignada al despachar. | Mismo criterio que el folio (D-43). `solicitud_traslado` no tiene columna para una FAT reservada al registrar. | D-43; CU-07 paso 6; SP 1.1 («reserva el número de FAT») no se implementa en el alta. Confirmado por el dueño (24-oct-2026) |
| D-71 | El listado de móviles compatibles (CU-07 paso 2, `listar_moviles_compatibles`, `00036`) entra en #20 por decisión del dueño. Solo muestra móviles que `despachar_solicitud` aceptaría: sin atención que ocupe el móvil (D-68, vigente en `atencion_ocupa_movil` de `00048`), con base vigente (D-31) y de tipo suficiente (D-69). | Mismo criterio de D-68 para que el listado no ofrezca un móvil que la RPC rechazaría. | CU-07 paso 2; D-31; confirmado por el dueño (24-oct-2026) |
| D-72 | En el historial KIN-012, la línea de tiempo muestra siempre el `evento.actor_id` persistido como identificador del actor; si viene vacío o nulo, muestra `—`. No se consultan nombres en `usuario`: `usuario_select` (00009) no deja a operadora ni a gestor de cama leer filas ajenas. | Misma vista para todos los roles y sin depender de RLS de usuarios. El informe pide «con actor» (HU-03, RF-16, CP-17), no un formato de nombre. | Decisión del dueño en el chat, 2026-10-25; PR #110; `src/lib/solicitud/historial.ts`, `src/lib/supabase/historial.ts`, `tests/integration/seed.test.ts` |
| D-58 | Criterio «README ejecutable en 3 comandos» de #7 reformulado por el dueño (20-oct-2026). El README tiene cinco pasos: `pnpm install`, `pnpm db:start`, migraciones (`pnpm db:migrate` y `supabase migration up`), `.env` y `pnpm dev`. `pnpm db:start` no migra la base. Completar `.env` exige valores de `supabase status` y `AUDIT_HMAC_KEY`, un secreto que AGENTS.md prohíbe generar o leer. Nuevo criterio: el README documenta esa secuencia y es ejecutable por una persona con esos valores. | Forzar tres comandos obligaría a generar secretos o a versionar credenciales por defecto (AGENTS.md, Secretos). | AGENTS.md («Sin secretos en el repo»); README «Entorno local»; issue #7 |

### Registro FAT (KIN-015)

Los estados siguientes son los indicados por el dueño para T10 y prevalecen sobre
las etiquetas históricas del plan. Implementar una propuesta no equivale a
confirmarla: las filas `Pendiente de confirmar por el dueño` siguen sin confirmación del dueño.

| ID | Estado | Decisión o propuesta |
|---|---|---|
| D-73 | Confirmado por el dueño | Lectura de hitos de atenciones propias. |
| D-74 | Confirmado por el dueño | Secuencia estricta de hitos. |
| D-75 | Confirmado por el dueño | Hitos en atenciones abiertas, incluso entregadas. |
| D-76 | Confirmado por el dueño | Efectos de salida y entrega sobre estados. `disponible` libera el móvil y, en la ruta suspendida, cierra la atención (D-106). |
| D-77 | Confirmado por el dueño | Tablas propias para la preparación RF-10. |
| D-78 | Confirmado por el dueño | Once ítems de aseo y seguridad. |
| D-79 | Confirmado por el dueño | Catálogo RF-32 de dieciséis documentos. |
| D-80 | Confirmado por el dueño | La tripulación marca y desmarca checklists. |
| D-81 | Confirmado por el dueño | Minimización de datos visibles en la FAT. |
| D-82 | Confirmado por el dueño | API de atenciones y landing de tripulación. |
| D-83 | Confirmado por el dueño | Escritura de hitos mediante trigger, no RPC. |
| D-84 | Implementado | Hora programada separada de la marca del hito. |
| D-86 | Confirmado por el dueño | Excepción acotada para la carga histórica de hitos. |
| D-87 | Confirmado por el dueño | Triggers condicionados a identidad de aplicación. |
| D-88 | Confirmado por el dueño | Aislamiento de pruebas HTTP positivas. |
| D-89 | Confirmado por el dueño | Pruebas sin limpieza destructiva de eventos. |
| D-90 | Confirmado por el dueño | CI aprovisiona la cuenta de tripulación de CP-05 con clave efímera, solo en el job e2e; la provisión local sigue manual. |
| D-91 | Confirmado por el dueño | Suspensión de operadora con motivo y observación opcional. |
| D-92 | Confirmado por el dueño | Reprogramación como solicitud nueva vinculada. |
| D-93 | Confirmado por el dueño | Aviso de suspensión de solo lectura y regreso acotado. |
| D-94 | Confirmado por el dueño | KPI-P4 como invariante prospectivo y excepción histórica de semilla. |
| D-95 | Confirmado por el dueño | PWA: fallback estático, TTL 1 h, start_url /pwa/atenciones, caché versionado. |
| D-96 | Confirmado por el dueño | Dependencias de desarrollo aprobadas por escrito para KIN-016: `vercel@65.4.0` y `@lhci/cli@0.15.1`, versiones fijadas y publicadas hace más de 3 días. No se agregan al repo mientras no exista un runtime de producción local (ver D-100). |
| D-97 | Confirmado por el dueño | PWA sin red: al vencer la sesión, la FAT en caché se purga y se quita del DOM; se muestra el aviso «Sesión vencida» con la acción «Volver a ingresar». No se mantiene hasta el TTL. Solo sin red: con red no oculta la FAT y el servidor decide en la próxima navegación (redirige a `/login`). Cubre la carga, la navegación cliente, la pérdida de red y la pestaña abierta, con un timer en el `<head>` (independiente del módulo) y otro en el módulo; ambos leen el sello vigente al disparar. Al volver la red, la página oculta se recarga y decide el servidor. Al reanudar la pestaña (`visibilitychange`) se recalcula, por si el timer no disparó mientras el dispositivo dormía. Sin módulo cargado, el head aplica el mismo comportamiento: oculta, quita el contenido del DOM, purga y recarga al volver la red. La purga borra todas las versiones del caché de páginas, no solo la actual. Límites aceptados: el guard vive en el navegador, depende del reloj del dispositivo (alterable) y de `navigator.onLine` (indica interfaz de red, no alcance del servidor); no reemplaza la autorización de servidor ni RLS. Pérdida aceptada: al quitar el contenido se descartan las entradas no enviadas de la FAT visible; la cola offline de envío es KIN-017. Compromiso aceptado: el sello es el del render, así que si la sesión se renovó después, sin red el aviso puede aparecer antes (ocultar de más, nunca mostrar de más). |
| D-98 | Límite aceptado por el dueño | Lighthouse CI con rendimiento ≥ 0,85 y LCP < 2,5 s (Informe 2) no se implementa en este PR: requiere un runtime de producción local (ver D-100). |
| D-99 | Propuesta registrada | PWA: `autoUpdate` se conserva hasta KIN-017; se mantiene `@vite-pwa/astro`; el check "PWA instalable" de Lighthouse se reemplaza por checks de manifest, SW e íconos en E2E; el aviso de copia en caché no se implementa (opcional en la revisión). |
| D-100 | Límite aceptado por el dueño | E2E contra build de producción no corre localmente: `astro preview` sirve solo `dist/` y sale antes de quedar listo; el SW parcheado vive en `.vercel/output/static/sw.js`; `vercel dev` es el dev server sin modo prebuilt. Cobertura en CI: E2E contra dev y contrato del artefacto de Vercel (`test:sw-build`). Residual: el E2E de producción y la medición de Lighthouse quedan pendientes hasta un preview de Vercel. |
| D-101 | Propuesta pendiente de confirmación por el dueño | Cola offline multiusuario en base única `kintumed-sync` con índice `usuarioId`: las operaciones se aíslan por cuenta; los eventos de otras cuentas en el mismo dispositivo se mantienen en cuarentena sin purga destructiva. | KIN-017 / Revisión PR #117 (B1) |
| D-102 | Propuesta pendiente de confirmación por el dueño | Encolado transaccional y Compare-And-Set (CAS) con `revision`: UUID repetido con contenido idéntico es replay idempotente; UUID repetido con contenido distinto entra a `en_revision` con divergencias registradas. | KIN-017 / Revisión PR #117 (B3) |
| D-103 | Confirmada por el dueño, 12-nov-2026 | Clasificación de fallos y contención de lotes: 408/429/5xx aplican backoff reintentable; 401 sesión vencida; 400/403/404/409/413/422 permanente con bisección de lote para aislar el evento culpable a `en_revision` y liquidar los restantes aceptados. | KIN-017 / Revisión PR #117 (B5) |
| D-104 | Confirmada por el dueño, 13-nov-2026 (KIN-019, #25); P-4 queda reemplazada por D-107 (RF-37). P-1: `control_signos` solo con atención en `despachada` o `en_curso`, fuera de eso `estado_invalido`. P-2: claves camelCase sin alias snake_case en `datos` de sync. P-3: rangos de los CHECK de la BD (glasgow 3–15, sat 50–100, fc 20–250); el resto solo tope smallint (0–32767) y temperatura 0–99,9, sin rangos clínicos inventados. P-4: `incidente.descripcion` pasa a opcional (drizzle `0016`) y el sync no acepta texto libre: el incidente entra con tipo de catálogo, hora e `impideContinuar`. Decidido por el dueño, 12-nov-2026. | P-1 se amplía en D-106: el control de signos también se admite con la atención `entregada`, hasta el cierre. Migraciones `00044_control_signos_sync.sql` y `00045_incidente_sync.sql`; `drizzle/0016_busy_salo.sql`; `src/lib/fat/signos.ts`; `src/lib/fat/incidente.ts`. Tabla 20 e Informe 2 no definen la ventana de estados para controles; las propuestas P-1 y P-2 son del equipo | KIN-019 / #25 |
| D-105 | Decidido por el dueño, 12-nov-2026 (KIN-020, #26). P-1: el receptor entra al sync solo en el evento `entrega`; el cargo pasa el filtro PII completo y el nombre solo el filtro de RUN (D-14). P-2: el recinto se prellena con el destino de la solicitud y es editable solo entre recintos vigentes. P-3: se quita el botón «Entrega» de `FatHitos`; la entrega se registra desde el formulario de KIN-020. La entrega son dos eventos en orden: `hito_entrega` y luego `entrega`. | Plan `odd/tasks/kin-020-entrega.md`; migración `00046`; `src/lib/fat/entrega.ts`. `cerrar` → `cerrada` lo implementa KIN-025 (D-106). CU-23 queda asignado a KIN-020 y KIN-025 en `docs/requisitos.md` | KIN-020 / #26 |
| D-106 | Decidido por el dueño, 12-nov-2026 (KIN-025, #31). 1) La clave final de un traslado completado es la clave de la solicitud (`clave_final_id = clave_id`); la clave 16 queda solo para las suspendidas. 2) La completitud del cierre exige los 9 hitos, `entrega_paciente` y al menos un `control_signos`. 3) CU-23 se implementa en KIN-025: el cierre rechazado lista lo que falta y la tripulación reintenta; el control de signos faltante se admite con la atención `entregada` (amplía D-104 P-1; confirmado por el dueño el 13-nov-2026). 4) Ruta suspendida (D-93): al registrar `disponible`, la atención pasa a `cerrada` y el móvil queda libre; la solicitud sigue `suspendida`, así que D-23 no cambia. 5) Ningún rol cliente escribe `cerrada` ni `cerrada_en` por UPDATE directo: solo `sincronizar_eventos` y el hito `disponible` de la ruta suspendida. 6) El móvil se libera al registrar `disponible` (Fig. 9), antes del cierre; relaja D-68. | Informe 2: Fig. 9 y 10 (P3), Fig. 15 y 17, Tabla 13 y Anexo B (CU-21, CU-23), RF-38, CU-17, Anexo A (`clave_final_id`, `cerrada_en`). Migración `00048_cierre_atencion.sql`; `src/lib/fat/cierre.ts`; `src/components/pwa/CierreAtencion.tsx`. El cierre se encola como `cerrar_atencion` y lo valida `sincronizar_eventos`; la completitud se calcula en la base (`atencion_faltantes_cierre`). Plan `odd/tasks/kin-025-cierre.md` | KIN-025 / #31 |
| D-107 | Decidido por el dueño, 13-nov-2026 («cumplir lo de los informes; lo que no esté, investigarlo en estándares de Chile y luego del mundo»), KIN-025 y auditoría de deuda. 1) Despacho desde la consola con tripulantes listados por RPC (CU-07, Tabla 15). 2) La fecha de programación es obligatoria para despachar; una clave con cama la fija la operadora después de `cama_confirmada` (RF-25, CU-06). 3) Espera de la cola de 5 s, 15 s, 45 s… hasta 5 min (CU-22 2a). 4) «No conforme» exige observación con filtro PII (CU-20 3a). 5) El incidente lleva descripción de hasta 200 caracteres con filtro anti-RUN y anti-nombre (RF-37, Tabla 56; reemplaza D-104 P-4). 6) Rangos de plausibilidad de signos: presión sistólica 30–270 mmHg, diastólica 10–245 y no mayor que la sistólica, FR 0–150 por minuto, HGT 20–600 mg/dL, temperatura 25–45 °C; son rangos de medición de monitores multiparamétricos y glucómetros, no umbrales clínicos, y un valor fuera es error de captura. 7) Las 45 claves foráneas usan `ON DELETE RESTRICT` (Informe 2, §3.4) y `evento.origen` solo admite `web`, `pwa` o `sistema` (Tabla 20). 8) Cada sync lleva el UUID de la instalación de la PWA y la base lo registra en `dispositivo` y en los eventos (Anexo A). 9) El alta registra requerimientos y condiciones del catálogo (SP 1.1); el teléfono del solicitante no se captura porque es dato personal y el piloto es sintético. 10) Los eventos en revisión se pueden descartar del dispositivo con confirmación; el cierre sin cola local se envía directo. 11) La bandeja la leen operadora, gestor de cama, jefatura, administrador (Tabla 20) y auditor (solo lectura, como jefatura). 12) La entrega directa del cliente exige la atención entregada, como el sync. 13) Sin jitter ni corrección de reloj: el Informe fija la curva y la hora del hecho es la del dispositivo. 14) PK, UK y FK adicionales de `restricciones-informe.test.ts` quedan confirmadas. | Informe 2: CU-02, CU-07, CU-20, CU-22, RF-25, RF-37, SP 1.1, Tabla 20, Tabla 56, Anexo A, §3.4. Rangos: especificaciones de monitores de signos vitales y glucómetros (rango de medición típico 20–600 mg/dL; presión 30–270 mmHg; FR 0–150) y NEWS2 como referencia de parámetros fisiológicos. Migraciones `00050` a `00054`, `drizzle/0017`; `src/lib/despacho/`, `src/lib/solicitud/programacion.ts`. | KIN-025 / #31 y auditoría |
| D-108 | Decidido por el dueño, 16-nov-2026 (KIN-026, #32, PR #139). 1) KPI-P2, P3, S1, S2, S3 y S6 permanecen como Fuente externa conforme a `docs/requisitos.md` (sus mediciones viven fuera de `evento`). 2) Rol `auditor` mantiene bloqueo 403 en `/consola/indicadores` y `/api/indicadores` (D-15 regula lectura de tablas RLS, no esta vista de Jefatura según issue #32 y D-62). 3) Supresión RNF-12 (umbral = 5) cubre todas las celdas e indicadores medidos (P1, P4, P5 incluyendo meses de línea base y muestra total si hay desglose suprimido, P6 y S4) y omite los conteos auxiliares que dejarían una celda menor al umbral: en P1 y P4 el par «X de N» solo se muestra si X y N−X son 0 o ≥ 5 (si no, solo el total), y en S4 los duplicados entre 1 y 4 se muestran como «< 5 dup.». 4) KPI-S4 en tablero es informativo (`estado: informativo`, `cumpleMeta = null`): informa p95 (`recibido_en` - `ocurrido_en`) y duplicados sobre eventos PWA persistidos en BD, sin veredicto de meta; el veredicto de los ≤ 60 s tras reconectar y el cociente sincronizados/generados corresponden a CP-08 (KIN-023). 5) `contarDiasHabiles` de KPI-P6 cuenta lunes a viernes en calendario `America/Santiago`; un catálogo oficial de feriados queda fuera de alcance de KIN-026. 6) Doble autorización de `/consola/indicadores` y `/api/indicadores`: middleware por ruta, guarda `puedeVerIndicadores` (solo `jefatura`) en la página y en el endpoint, y RLS por rol en las tablas que lee `cargarDatosKpi`; el loader no repite el chequeo de rol. | Tablero e indicadores KPI (KIN-026): `docs/requisitos.md`, RNF-12, CP-08 (KIN-023), D-15 y D-62. | KIN-026 / #32 |
| D-109 | Decidido por el dueño, 16-nov-2026 (PR #139, KIN-026). Excepción acotada del cooldown de 3 días: `minimumReleaseAgeExclude: [postcss@8.5.33]` en `pnpm-workspace.yaml`. Motivo: `postcss@8.5.33` (publicado el 13-nov-2026 22:46 UTC) entró al lockfile con Astro 7.4.7 (#141, ya en `develop`) y `pnpm install --frozen-lockfile` falla con `ERR_PNPM_MINIMUM_RELEASE_AGE_VIOLATION` hasta el 16-nov-2026 22:46 UTC. Alcance: solo esa versión; la entrada se retiró el 17-nov-2026, ya vencido el cooldown (`pnpm install --frozen-lockfile` pasa sin ella). Además, override `@emnapi/runtime@>=2.0.0-0 <2.0.0: 1.11.3`: el peer de `@napi-rs/wasm-runtime` admite prereleases y #141 resolvió `2.0.0-beta.2`, que hace fallar `astro check` (`this.bridge.deleteEnv is not a function`) junto a `@emnapi/core 1.11.3`; `1.11.3` ya estaba en el lockfile. Quitar el override cuando `@emnapi/runtime` 2.x salga de beta. |
| D-110 | Decidido por el dueño, 17-nov-2026. El XLSX agregado de CU-12 se genera en `src/lib/exportacion/xlsx.ts` con OOXML (ZIP con deflate crudo y CRC-32 verificado, `node:zlib`), sin paquete npm; las pruebas lo leen con un lector ZIP independiente. Incluye estilos fijos de encabezado, filtros y fórmulas `SUM` (fila TOTAL y hoja RESUMEN); gráficos, formato condicional, imágenes o leer archivos `.xlsx` exigen issue y aprobación escrita. | Evaluadas el 17-nov-2026: `exceljs` 4.4.0 (última estable oct-2023, mantenimiento inactivo, 9 dependencias directas con `archiver`, `unzipper` y `jszip`); `xlsx` (SheetJS) 0.18.5 en npm, con CVE-2023-30533 (lectura de archivos) y corrección solo por tarball de CDN, fuera del registro; `write-excel-file` 4.1.1, mantenida y con una dependencia (`fflate`), no descartada: es la salida si el alcance crece. Razón de fondo: el hash SHA-256 exige bytes reproducibles (D-33, SLA-03), probado en `xlsx.test.ts`, y el programa solo escribe XLSX: no lee archivos no confiables. Verificación: lector independiente (`zlib.crc32`) y `openpyxl`; falta abrirlo una vez en Excel. | KIN-027 / #33 |
| D-111 | Decidido por el dueño, 17-nov-2026. El puerto de la API de Supabase local pasa de 54321 a 54331 en `supabase/config.toml`. Motivo: en macOS el `HealthMonitor` de CleanMyMac escucha en `127.0.0.1:54321` y `pnpm db:start` falla con `HealthCheckTimeoutError` porque el health check responde otro proceso. Nada más depende del puerto: `.env`, CI y docs toman `API_URL` de `pnpm exec supabase status`; quien tenga un `.env` local debe regenerar `PUBLIC_SUPABASE_URL` con ese valor. | Fallo reproducido al verificar KIN-027 (`lsof -iTCP:54321`). | KIN-027 / #33 |
| D-112 | Autorizado por el dueño (2026-11-20, en el chat). Se levantan las limitaciones ESTÉTICAS del diseño: gradientes, sombras decorativas, superficies de cristal (glasmorphismo), acciones tipo píldora, bucles decorativos y el tope duro de 300 ms. Supera las prohibiciones visuales de D-65 y las viñetas de «Diseño visual» de AGENTS.md y de la skill `kintumed-design` que las implementaban; duraciones y propiedades animadas, forma de los controles, paleta, tipografías, modo oscuro, animaciones celebratorias y gráficos nuevos pasan a decisión del diseñador. Cambio tocado en `AGENTS.md`, `.agents/skills/kintumed-design/SKILL.md`, `DESIGN.md` y `src/components/ui/estado.test.ts` (se elimina el assert de `rounded-full`). | Las restricciones estéticas no protegían a nadie y frenaban el diseño. Siguen vigentes: accesibilidad (contraste 4.5:1 en texto y 3:1 en bordes y foco, 44 px, foco visible y `prefers-reduced-motion`), las restricciones inquebrantables y la prohibición de logos institucionales y fotos de pacientes o personal. | Autorizado por el dueño (2026-11-20) en el chat; plan `odd/tasks/rediseno-visual-consola.md`, T10 (S3, S5); supera parcialmente D-65. |
| D-113 | Port visual Hanami: el dueño eligió la dirección Hanami entre las seis de `design/` y pidió portarla al producto adoptando lo mejor de las otras. Se adopta de `rejilla-viva` los filetes verticales entre columnas y las cifras tabulares; de `silencio`, la respiración de los bloques de detalle; de `quiet-glass` y `aurora`, nada. Se descarta el punto decorativo y los brillos por contraste. La celebración de hitos (`src/components/ui/Celebracion`) es decisión de diseño con duraciones reales: entrada 1,1 s, recorrido del traslado 1,4 s y autocierre a los 5 s, con `prefers-reduced-motion` que quita el desplazamiento y conserva opacidad. Convive con D-65 y D-112: D-112 sigue vigente para lo estético y D-65 para dependencias y movimiento en islas. | Los usuarios de prueba percibieron la versión anterior sosa, desordenada y sin animación; los descartes se justifican por contraste AA y por las reglas de movimiento vigentes. | Autorizado por el dueño (2026-11-23, en el chat); plan `odd/tasks/hanami-visual-port.md` (S3, S7, T11). |
| D-114 | Superada por D-140 en lo que toca al CI; el respaldo sigue deshabilitado. El CI pasa a modo manual mientras la cuenta no tenga minutos de GitHub Actions: `.github/workflows/ci.yml` queda solo con el disparo `workflow_dispatch` (se retiran los de `push` y `pull_request`, conservando los siete jobs y sus pasos intactos para reactivarlos sin reescribirlos) y un comentario inicial con la causa y los pasos exactos para volver atrás. La verificación válida pasa a ser local: `pnpm check`, `pnpm lint`, `pnpm test`, `pnpm build` y las suites e2e. La reactivación exige revisar «Billing & plans» (pagos o subir el límite de gasto) y restituir los disparos automáticos (el comentario del archivo lo detalla); el bloque `concurrency` con `cancel-in-progress` se conserva para no quemar minutos en pushes seguidos cuando se reactive. Consecuencias: los required status checks de `develop` (`typecheck`, `lint`, `test`, `build` e `integration`) dejan de reportarse y el merge va por administrador hasta reactivar el CI (D-45); el job `windows` (`windows-latest`, el doble de minutos) por ahora tampoco corre. | Cada job moría al segundo sin ejecutar pasos; la evidencia oficial es la anotación del check-run: «The job was not started because recent account payments have failed or your spending limit needs to be increased». Con el disparo automático cada PR quedaba de rojo sin causa real en el código; mientras tanto el gate es local. | Autorización del dueño (2026-11-24, en el chat); pendiente humano n.º 1 en `docs/TODO-de-la-IA.md`. Queda pendiente retirar el reintento del flake de `playwright.config.ts` solo después de varias corridas verdes del CI reactivado.
| D-115 | Decidida con la implementación de KIN-029 (24-nov-2026, rama `develop`). La auditoría de accesos es consultable solo por jefatura y administrador: el middleware restringe `/admin/auditoria` y `/api/admin/auditoria`, el endpoint revalida el rol con `puedeVerAuditoria` y la navegación muestra el enlace solo a esos dos roles. La RLS de `auditoria_acceso` ya permitía lectura al auditor (D-15) y no cambia: el recorte de la consulta vive en la capa de aplicación (middleware, API y navegación). | D-15 concede al auditor la lectura RLS de la tabla, pero la vista de consulta paginada se acota a los roles con potestad de supervisión; recortar en aplicación no altera las políticas de la base ni el acceso directo de solo lectura existente. | KIN-029 / #35 |
| D-116 | KPI-S4 informativo, sin veredicto. | Falta el evento de reconexión. | [Informe 2 y D-108.4](#d-116) |
| D-117 | `src/actions/` son los puertos de entrada. | Evita una API experimental. | [Informe 2](#d-117) |
| D-118 | RLS forzada en el corte mensual. | El cron inserta; jefatura y admin leen. | [KIN-030](#d-118) |
| D-119 | `lighthouse` + `chrome-launcher` (dev). | RNF-08 e Informe 2. | [Dueño, 2026-11-24](#d-119) |
| D-120 | Clave 11 vigente; 3, 5 y 8 inactivas. | Ajuste parcial de D-31. | [Digitación de la unidad](#d-120) |
| D-121 | Cuatro escrituras y lecturas directas por PostgREST pasan solo por RPC o quedan fuera del rol. | Pruebas adversariales previas a la defensa. | [Dueño, 2026-12-04](#d-121) |
| D-122 | **Revertida por D-138 (16-dic-2026).** Vuelve el aviso no clínico (RF-21) en toda vista; revierte D-26. | RF-21 es Must y sostiene el argumento ético. | [Dueño, 2026-12-05](#d-122) |
| D-123 | CP-14 se informa como no cumplido frente al 0 % nominal; el SLA operativo es ≤ 0,05 %. | Ráfagas `EOF` de la plataforma, sin errores de aplicación. | [Dueño, 2026-12-05](#d-123) |
| D-124 | El piloto opera solo con producción; no hay staging. | Una sola base gratuita; staging duplicaba el mantenimiento. | [Dueño, 2026-12-05](#d-124) |
| D-125 | «Primeros pasos» por rol en la vista inicial, solo presentacional. | Incorporar usuarios nuevos sin un entorno demo aparte. | [Dueño, 2026-12-05](#d-125) |
| D-126 | Filtros de la auditoría (CU-15): usuario, rango de fechas y resultado. | Cierra la brecha de RF-17 frente al Anexo B. | [Dueño, 2026-12-05](#d-126) |
| D-127 | Lista de verificación OWASP ASVS 4.0.3 nivel 1; Ley 21.719 rige desde el 15-oct-2027. | Cumplir lo prometido en la Tabla 32 y la Ley 21.855. | [Dueño, 2026-12-05](#d-127) |
| D-128 | El tipo de móvil AEM (aeromédico) se mantiene provisorio hasta KIN-042. | Lo exige la planilla de digitación; el Informe 2 solo lista ATS, BAS y AVA. | [Planilla de digitación](digitacion-unidad.md) |
| D-129 | Un incidente que impide continuar pide la suspensión a la operadora (CU-19). | Flujo alterno del Anexo B del Informe 2. | [Dueño, 2026-12-05](#d-129) |
| D-130 | Verificación en dos pasos (TOTP) obligatoria para administración y opcional para los demás roles. | ASVS V4.3.1; el TOTP de Supabase es gratis en todos los planes. | [Dueño, 2026-12-05](#d-130) |
| D-131 | Contraseñas sin correo: temporal generada por el servidor, restablecimiento por administración y cambio obligatorio. | El SMTP por defecto de Supabase solo llega al equipo del proyecto. | [Dueño, 2026-12-05](#d-131) |
| D-132 | HSTS en la app, código de soporte `X-Request-Id` y Dependabot con 3 días de espera. | ASVS V14.4.5, V7.4.1 y V14.2.1. | [Dueño, 2026-12-05](#d-132) |
| D-133 | La consola cierra la sesión tras 30 minutos sin actividad, con aviso de 60 segundos. | Estaciones compartidas del hospital. | [Dueño, 2026-12-05](#d-133) |
| D-134 | Historial y FAT imprimibles con `@media print`, sin librerías ni ruta nueva. | Respaldo en papel del traslado. | [Dueño, 2026-12-05](#d-134) |
| D-135 | Alta opcional de edad y previsión sintéticas. | Anexo E; sin datos reales. | [Dueño, 2026-12-06](#d-135) |
| D-136 | Recuperación por correo. | SMTP prod lo configura el dueño. | [Dueño, 2026-12-06](#d-136) |
| D-137 | Marca origen papel; conserva hora de digitalización. | Informe 2, RB-01/04. | [Dueño, 2026-12-06](#d-137) |
| D-138 | Se retira la franja del aviso no clínico (RF-21) de toda vista y de la impresión; revierte D-122. | La comisión pidió quitarla para que la aplicación se vea lo más real posible. | [Dueño, 2026-12-16](#d-138) |
| D-139 | Lenguaje simple en pantalla, marcas de la FAT sin espera, barra móvil uniforme e ingreso directo a la vista del rol. | Uso por personal sin formación informática y menos esperas en el teléfono. | [Dueño, 2026-12-16](#d-139) |
| D-140 | El CI vuelve a correr en cada PR y push a `develop` y `main`; reemplaza a D-114 salvo en el respaldo. | Los runners arrancan otra vez, y sin CI automático hubo fallas en `develop` que nadie vio. | [Dueño, 2026-12-21](#d-140) |

D-85 no es una decisión vigente: el dueño retiró la precondición propuesta para
el test RLS. `seedPolicyFixtures` ya inserta su hito previo; no se agrega otra
precondición ni se asigna a D-85 un estado de confirmación.

Alcance, motivos y evidencia de las decisiones:

- **D-73:** `hito_atencion_select` de `00039` permite a tripulación leer hitos
  solo si `usuario_asignado_a_atencion(atencion_id)`. No amplía la lectura de
  `control_signos`, `incidente` ni `entrega_paciente`. Fuente: Tabla 20, CP-05 y
  el contraste RLS del plan. Confirmado por el dueño, 26-oct-2026.
- **D-74:** se usa `tipo_hito.orden = max(orden registrado) + 1`, sin duplicados.
  La API traduce fuera de orden y duplicado a 409. Fuente: CU-17, CP-06 y
  Tabla 73; implementado en `hito_atencion_registrar`. Confirmado por el dueño,
  26-oct-2026. La excepción acotada de regreso para solicitudes suspendidas está
  documentada en D-93.
- **D-75:** se admiten hitos en `despachada`, `en_curso` y `entregada`; `cerrada`
  devuelve `estado_invalido` (409). Resuelve CU-17 frente a P3/CU-21.
- **D-76:** `salida` cambia atención y solicitud de `despachada` a `en_curso`;
  `entrega`, de `en_curso` a `entregada`. Los demás hitos no cambian estado y
  `disponible` libera el móvil y, en la ruta suspendida, cierra la atención (D-68, D-106). El trigger de transiciones de
  solicitud (`00026`) es el único que escribe su evento; no se duplica desde el
  trigger de hito. Fuente: Figura 17, `src/lib/estados.ts` y `00039`.
- **D-77 / D-78:** RF-10 incorpora `preparacion_tipo` (con `vigente`) y
  `preparacion_atencion`, ampliando el modelo lógico original de 29 tablas (hoy `src/db/schema.ts` define 33).
  Sus once ítems provienen de «Aseo y Seguridad» del formulario físico; Camilla
  y Sentado siguen siendo requerimientos de la solicitud, no preparación.
  Fuente: RF-10, formulario y `drizzle/0015` / `00039`. El contraste con el Excel
  queda a cargo humano, aunque estas dos decisiones están confirmadas.
- **D-79:** `00039` carga por migración los dieciséis ítems de «Documentos de
  Salida», sin «Otros» ni texto libre. `documento_tipo` no tiene `vigente` y no
  se le agrega esa columna. La carga usa `ON CONFLICT (id) DO NOTHING`, sin
  ampliar la semilla de demostración. Fuente: Tabla 72 y formulario físico.
- **D-80:** tripulación asignada hace INSERT y DELETE en `documento_atencion`
  y `preparacion_atencion`; UPDATE sigue denegado. RLS delimita la asignación y
  `registrar_checklist_evento` rechaza atenciones cerradas, duplicados e ítems
  de preparación no vigentes; genera `checklist_marcado` / `checklist_desmarcado`.
  No comprueba `vigente` en documentos porque esa columna no existe. Fuente:
  RF-32, D-32 y `00039`; la tripulación es quien marca ambos checklists.
- **D-81:** la FAT implementada expone solo el código sintético del paciente,
  sin datos clínicos, observaciones libres, receptor ni nombres de compañeros
  u operadora. El plan propone además función de tripulante y marca «tú»;
  `src/lib/supabase/fat.ts` todavía no expone esos campos. La propuesta completa
  sigue pendiente; los nombres ajenos requerirían ampliar la RLS de `usuario`.
  Fuente: Tabla 20, D-14, D-19 y alcance de KIN-020.
- **D-82:** el middleware agrega `/api/atenciones` solo para `tripulacion` y
  `vistaInicial("tripulacion")` devuelve `/pwa/atenciones`. Fuente: D-62/D-63,
  `src/middleware.ts` y `src/lib/vistas/landing.ts`. Confirmado por el dueño, 26-oct-2026.
- **D-83:** INSERT directo con RLS y trigger `BEFORE INSERT`, no una RPC nueva.
  El dispositivo genera `hito_atencion.id` y `ocurrido_en`; el trigger asigna
  `evento_id` y genera el UUID del evento en el servidor. Repetir atención/tipo
  produce `hito_duplicado` antes de comprobar la PK; la API devuelve 409. El
  despacho de operadora conserva `despachar_solicitud` (D-67), con sus eventos;
  el insert directo de despacho por tripulación no queda exento. Fuente: D-32,
  Tabla 20 y `00039`. Es una excepción al contrato original de UUID de evento
  generado por el dispositivo.
- **D-84:** la FAT muestra `solicitud_traslado.programada_para` como «Programada»,
  por FK y separada de `hito_atencion.ocurrido_en`, sin copiarla a la atención.
  Fuente: RF-25 y RF-39; implementado sin cambio de esquema.
- **D-86:** `scripts/seed/persistencia.ts` desactiva `hito_atencion_registrar`
  únicamente alrededor de la carga de `hito_atencion` y lo reactiva en `finally`.
  El `BEFORE INSERT` corre antes de `ON CONFLICT`; la carga histórica incluye
  atenciones cerradas. No es permiso para desactivar triggers append-only.
- **D-87:** ambos triggers pasan sin validar ni generar evento cuando
  `auth.uid() IS NULL`; las cargas privilegiadas de hitos aportan su propio
  `evento_id`. Con identidad de aplicación, revalidan rol y asignación antes
  de las reglas de negocio. El hito de despacho de operadora tiene su exención
  acotada antes de autorizar tripulación. No se usa `current_user`, que dentro
  de `SECURITY DEFINER` es el dueño de la función. Fuente: `00039`.
- **D-88:** rechazos 401/403/400/404/409 sin escritura se prueban por HTTP;
  respuestas positivas 201 de hito y 200 de checklist, como unitarios del handler
  con `locals.supabase` falso. Una escritura HTTP confirmada deja eventos
  append-only que bloquean teardown; no se cambia PostgREST para evitarlos.
  El CP-05 final es de solo lectura: no constituye cobertura HTTP positiva de
  escritura. Fuente: aislamiento de T7 y decisión final sobre CP-05.
- **D-89:** `evento` permanece append-only por AGENTS.md; no se borran eventos
  ni se desactivan sus triggers para limpiar fixtures. Las fixtures SQL usan
  `BEGIN` / `ROLLBACK`; las lecturas HTTP/SSR usan cliente falso en unitarios.
  CP-05 usa el usuario seed y sus asignaciones existentes, con Auth provisionado
  manualmente por el dueño en local (en CI, por D-90): no usa Auth Admin, `service_role` ni DML en el test.
  Solo inicia sesión por UI y lee una atención asignada determinista. No se
  borran sus residuos; la auditoría de login de la aplicación se conserva.
  Esta restricción vigente es la base del registro D-89, confirmado por el dueño,
  26-oct-2026.
- **D-90:** el job `e2e` de CI aprovisiona la cuenta Auth de tripulación de CP-05 antes de
  `pnpm test:e2e`, con clave aleatoria por corrida, enmascarada y solo en el stack local
  efímero. Es una excepción acotada a la provisión manual, solo en CI; la local sigue manual.
  `fat.spec.ts` no cambia y no llama Auth Admin ni `service_role`. Fuente:
  `.github/workflows/ci.yml` (paso «Cuenta Auth de tripulación para CP-05») y
  `docs/configuracion-supabase.md`, sección «Cuenta E2E de tripulación (local)».

- **D-91:** `suspender_solicitud` (`00040`) autoriza solo a operadora, bloquea la
  solicitud y exige uno de los cinco motivos de `motivo_suspension`. Acepta
  observación opcional de hasta 300 caracteres; el trigger registra su texto si
  existe junto con el id y nombre del motivo. La guarda de D-48 sigue exigiendo
  un intento para `cupo` desde `en_gestion_cama`, también para operadora.
  Confirmado por el dueño, 26-oct-2026.
- **D-92:** `reprogramar_solicitud` (`00040`) crea una solicitud registrada
  vinculada a un origen suspendido, copia sus datos y requerimientos, y escribe
  como primer evento `reprogramar` con `solicitudOrigenId`. No modifica el origen
  ni crea una segunda hija. Se mantienen las guardas de catálogos vigentes.
  Confirmado por el dueño, 26-oct-2026.
- **D-93:** la FAT de la tripulación asignada muestra un aviso de solo lectura
  con el nombre del motivo de la solicitud suspendida, sin la observación. Solo
  cuando la solicitud está `suspendida` y la atención en `despachada` o `en_curso`,
  la tripulación puede registrar `regreso` si no hay ningún hito de retorno previo,
  `en_base` después de `regreso` y `disponible` después de `en_base`. `salida`,
  `entrega` y los demás hitos siguen bloqueados. Para solicitudes no suspendidas
  se conserva el orden estricto de D-74. Confirmado por el dueño, 26-oct-2026.
- **D-94:** el KPI-P4 no tiene tablero todavía; el invariante exige motivo en
  solicitudes suspendidas y en eventos `rechazar` y `suspender` nuevos de la
  aplicación desde `00040`. Los diez eventos sintéticos `rechazar` históricos
  de la semilla conservan el texto `No factible` sin `motivo_rechazo_id`: son una
  excepción histórica documentada, no se modifican por D-89 y alinear la semilla
  queda fuera de KIN-021. Confirmado por el dueño, 26-oct-2026.
- **D-95 (actualización del PR #115):** KIN-016 (#22) conserva
  `@vite-pwa/astro@1.2.0` fijada. Se mantiene en
  `pnpm-workspace.yaml` la excepción peer `@vite-pwa/astro>astro: 7.3.5` porque
  el paquete declara compatibilidad peer solo hasta Astro 5; se retira cuando
  publique una versión cuyo peer admita Astro 7.

  `scripts/pwa/generar-iconos.mjs` genera el manifiesto y los cuatro PNG desde
  el SVG maestro y los tokens de `DESIGN.md`; `start_url` es `/pwa/atenciones`.
  El manifiesto conserva `scope: "/"` para que `/login` y `/logout` sigan dentro
  de la aplicación instalada; Workbox limita por separado su caché runtime a
  documentos `/pwa/*`. La ruta `/pwa/atencion/<id>` se normaliza a
  `/pwa/atenciones/<id>`.

  Workbox usa `NetworkFirst` para HTML PWA con espera de 3 s, máximo 30 entradas,
  TTL de 3600 s —por el máximo de una hora para revocar sesión ante pérdida o
  robo del dispositivo— y respuestas guardables solo con estado 200 sin redirección.
  No cachea `/api/*` y no mantiene caché runtime para el shell: los activos quedan
  en precache. El nombre `kintumed-pwa-paginas-<commit>` usa el SHA de Vercel o
  GitHub, o el commit local; al activar se eliminan versiones anteriores y el
  caché legacy `kintumed-pwa-shell-v1`. Un redirect de `/pwa/*` a `/login` borra
  las versiones de ese caché. El logout y `/login` llaman a
  `purgarPaginasPwa()`; el cambio de usuario o un fallo de `localStorage` también
  invalida las fichas.

  El fallback `/pwa/sin-conexion` es una página prerenderizada sin layout de
  sesión, incluida en precache y servida por `PrecacheFallbackPlugin`; no hay
  `navigateFallback` al home. El aviso de copia está en el HTML cacheado para
  que se ejecute offline; Workbox aplica la vigencia de una hora y el fallback
  muestra la frase aprobada para una ruta sin copia. En desarrollo el worker
  solo precachea el punto de entrada; `test:sw-build` verifica el fallback
  precacheado del artefacto de producción y E2E cubre lista y detalle cacheados.
  Ambas frases están en `DESIGN.md`; el aviso no bloquea la ficha.
  `injectRegister: null` evita el registro inline de la integración. La importación
  manual `registerSW` vive en `BaseLayout.astro` con `immediate: true`,
  `onRegisterError` y `onNeedRefresh`. KIN-017 cambia `registerType` a
  `prompt` y muestra el aviso con la acción explícita «Actualizar».
  `devOptions.enabled` se activa solo al definir `E2E_PUERTO`.

- **D-101 (B1):** una sola base `kintumed-sync` (versión 2) con índice `usuarioId`
  sobre el almacén `eventos`. Cada operación del motor y del store se filtra por
  el usuario activo. Los eventos pendientes de otras cuentas no se borran al cerrar
  sesión ni al abrir con otro usuario; quedan retenidos en cuarentena para ser
  enviados cuando se vuelva a ingresar con su respectiva cuenta.
- **D-102 (B3):** la operación `encolar` es transaccional y atómica en el adaptador.
  Si el UUID ya existe con contenido idéntico, se trata como replay idempotente.
  Si el UUID coincide pero los datos difieren, el evento se marca en `en_revision`
  con sus divergencias registradas. `liquidar` y `marcarReintento` aplican
  Compare-And-Set (CAS) con el campo `revision` para evitar que un proceso lento
  sobrescriba escrituras concurrentes.
- **D-103 (B5):** clasificación estricta de errores de sincronización:
  408, 429 y 5xx son fallos temporales que reprograman backoff exponencial;
  401 indica sesión vencida y retiene la cola sin reprogramar;
  400, 403, 404, 409, 413 y 422 son rechazos permanentes. Ante estos últimos,
  el sincronizador realiza bisección recursiva del lote para aislar el evento
  específico culpable hacia `en_revision`, liquidando con éxito los restantes.

  El precache completo sin exclusiones midió 323186 bytes gzip, sobre el límite
  de 300000; se conserva la lista de exclusiones. El build con ella midió
  158969 bytes gzip en 26 recursos. Confirmado por el dueño, 28-oct-2026.

  Fuentes oficiales: [Workbox plugins](https://developer.chrome.com/docs/workbox/using-plugins),
  [fallback de precache](https://developer.chrome.com/docs/workbox/migration/migrate-from-v5/),
  [vite-pwa en Astro](https://vite-pwa-org.netlify.app/frameworks/astro),
  [Service Worker en desarrollo](https://vite-pwa-org.netlify.app/guide/development),
  [registro del Service Worker](https://vite-pwa-org.netlify.app/guide/register-service-worker),
  [prerender de Astro](https://docs.astro.build/en/guides/on-demand-rendering/) y
  [SHA del commit en Vercel](https://vercel.com/docs/environment-variables/system-environment-variables).

Ampliación de D-25 — La semilla emite la historia de estados con `transicionar`. Una reejecución con un generador distinto
aborta y pide reset local. Antes de escribir compara todas las columnas de los eventos e hitos con ids ya
existentes; las tablas mutables conservan upsert. Reprogramar crea una hija registrada desde un origen suspendido,
sin cambiar el origen. El rechazo registra su motivo como texto («No factible»): el Informe 2 solo define catálogo
para la suspensión (RF-42). Corrección de la semilla KIN-006; PR #82 (`ddacdf1`).

Ampliación de D-11 — `.gitignore` excluye `datos-reales/` en cualquier nivel y las extensiones de planillas.
La guarda Vitest inspecciona `git ls-files` y rechaza rutas versionadas en ese directorio y
planillas, también si se incorporaron con `git add -f`; un CSV sintético fuera de esa ruta se permite.

D-07: además de bloquear imports de paquetes de framework e infraestructura, ESLint bloquea
referencias locales directas a `src/lib/supabase/**` y `src/lib/auth.ts` desde el dominio, mediante
rutas relativas o el alias `@/` definido en `tsconfig.json`. Cubre imports, reexports, tipos
`import(...)`, imports dinámicos literales y `require` literal, con `.ts` o `.js`.

La regla no analiza el grafo transitivo ni rutas calculadas, alias distintos de `@/` o adaptadores
nuevos fuera de esas rutas; esos casos requieren actualizar la regla. Los tests, `src/lib/auth.ts`
y `src/lib/supabase/**` mantienen sus exenciones.

D-12 labels canónicos: `epic`, `p0`, `p1`, `p2`, `blocked-decision`, `synthetic-only`,
`security`, `migration`, `offline`, `test`, `doc` y `evaluacion`. No se mantiene el alias
`documentation` en paralelo con `doc`; los demás labels con significado distinto se conservan.

### D-116

El Informe 2 fija una meta de sincronización de ≤ 60 s tras reconectar. El sistema mide el tiempo de captura
al servidor (`recibido_en − ocurrido_en`), que incluye la espera sin conexión y no es comparable con esa meta.
Hasta que exista un evento de reconexión, KPI-S4 muestra el p95 y los duplicados sin emitir un veredicto ni
acreditar el cumplimiento de esa meta.

### D-117

Los casos de uso de `src/actions/` cumplen el rol de puerto de entrada que el diagrama del Informe 2
llama «Astro Actions», sin usar esa primitiva ni depender de una API experimental. Los endpoints validan con Zod
y delegan el alta de solicitudes, el registro de intentos de cama y la sincronización de eventos. La sincronización
es también un puerto de entrada: el cierre de atención sigue procesándose dentro del mismo lote.

### D-118

`cierre_periodo` es una tabla del repositorio para el corte mensual de KIN-030, fuera del Informe 2.
La migración `00056_cierre_periodo_rls.sql` habilita y fuerza RLS. Solo jefatura y administrador pueden
leer el corte como usuarios de la aplicación; se excluye al auditor. El cron usa `service_role`, con
permisos de lectura e inserción: un reintento no sobrescribe el corte existente.

### D-119

El dueño aprobó en el chat del 2026-11-24 agregar las devDependencies exactas `lighthouse@13.6.0` y
`chrome-launcher@1.2.3` para RNF-08 y el plan de pruebas del Informe 2. Ese día pnpm 12.5.1 resolvió e instaló
ambas con `minimumReleaseAge: 4320` (3 días); no bloqueó ninguna versión solicitada ni se añadieron exenciones.
Lighthouse reutiliza Chromium de Playwright mediante `CHROME_PATH`; el script no descarga un navegador.
Se incorpora el runner local, no Lighthouse CI ni una medición válida de producción (D-98, D-100).

OWASP ZAP se ejecuta como contenedor `ghcr.io/zaproxy/zap-stable`: el baseline viene en la imagen de Docker
junto con su runtime, por lo que no requiere una dependencia npm. Ver [rendimiento](rendimiento.md#lighthouse-rnf-08)
y [seguridad](seguridad.md).

### D-120

La planilla de digitación de la unidad registra el uso de la clave 11. Se toma solo como evidencia de catálogo,
sin copiar registros ni agregados. La migración `00058_catalogos_digitacion.sql` activa la fila existente de la 11
sin cambiar su descripción. Esta decisión supera la inactivación de D-31; el nombre sigue pendiente de KIN-042.
Su uso puntual no requiere incluirla en los 200 casos sintéticos. El generador fija las claves del sorteo en
4, 6, 15 y 16; solo las de destino se asignan a solicitudes. Así se preserva la historia de la semilla
(1.060 eventos y 75 intentos de cama), caracterizada por pruebas y hashes.

Se reservan 3, 5 y 8 con descripción provisoria e inactivas, para que no puedan seleccionarse sin conocer su
significado ni su regla de cama. Los atributos obligatorios no definen un flujo operativo para esas claves.
`7/1` queda fuera del catálogo: el id es `smallint` y no se interpreta como `7`. La 16 se conserva como resultado
«Traslado suspendido», no como clave de solicitud observada.

No se agregan tipos de móvil ni motivos. Las equivalencias documentales y las preguntas para la unidad quedan
registradas en [Digitación de la unidad](digitacion-unidad.md#vocabulario-de-la-planilla-y-catálogos).

### D-121

Las pruebas adversariales previas a la defensa ([seguridad](seguridad.md#pruebas-adversariales)) mostraron cuatro
caminos directos por PostgREST que la matriz de la Tabla 20 o la máquina de estados no permiten. Dos pruebas los
daban por buenos. El dueño autorizó cerrarlos y cambiar esas pruebas (2026-12-04, en el chat).

| Hallazgo | Antes | Después | Migración |
|---|---|---|---|
| DB-04 | `gestor_cama` leía todo `evento`, incluidos signos vitales y receptor copiados en `datos`. | Lee solo los eventos de la solicitud. | `00067` |
| DB-05 | La operadora pasaba la solicitud a `en_curso` o `entregada` con un UPDATE, sin hito ni entrega. | Solo los triggers del hito y de la entrega (`avance_solo_por_tripulacion`). | `00068` |
| DB-06 | La operadora cambiaba `programada_para` y `clave_final_id` en cualquier estado, sin evento. | Pasada la programación, solo las RPC que registran evento (`solicitud_solo_por_rpc`). | `00069` |
| DB-07 | El admin editaba `usuario` con un UPDATE, sin las guardas ni la auditoría de `00031`. | Sin política de UPDATE: el cambio va por las RPC auditadas. | `00070` |

Pruebas que cambian: en `rls.test.ts`, el UPDATE directo del admin sobre `usuario` ahora afecta 0 filas. En
`transiciones-figura-17.test.ts`, `hito_salida` y `registrar_entrega` se validan con el dueño de la tabla, igual que
`cerrar` (D-106). El rechazo al rol cliente queda cubierto en `tests/integration/ataques-rls.test.ts`. La consola
ya usaba solo RPC para estas escrituras, así que el cambio no altera ningún flujo de la aplicación. El historial del
gestor de cama deja de mostrar los hitos de la atención, que la Tabla 20 ya le negaba en `hito_atencion`, y
conserva las transiciones de la solicitud.

### D-122

D-26 retiró el aviso «prototipo no clínico» de todas las vistas por excepción escrita del dueño (16-oct-2026). El
Informe 1 lo define como requisito Must (RF-21, «banner permanente en prototipo») y el Informe 2 (§5.1.6) afirma que
la PWA lo muestra. Sin el aviso, quien vea la aplicación puede tomarla por un sistema clínico, y eso debilita el
argumento ético de la defensa (criterio 3.1.3). El dueño autorizó revertir las decisiones pasadas que entorpezcan el
objetivo del producto (2026-12-05, en el chat).

El aviso vive en `src/components/ui/AvisoNoClinico.astro` (texto único en `src/lib/aviso.ts`), lo incluye
`BaseLayout` y por eso aparece en la consola, la PWA, el login y el manual. Es una nota (`role="note"`) sin
botón de cierre, con texto `{colors.ink}` sobre el fondo neutro `{colors.fuji.background}` (12,8:1). `NOTICE` no cambia.

### D-123

CP-14 pide «0 % de errores» con 50 usuarios virtuales durante 10 minutos. En producción se midió p95 de 920 a 996 ms
(cumple el límite de 2.000 ms) con 0,0216 % y 0,0390 % de fallos (`docs/rendimiento.md`). Los fallos fueron `EOF` en
ráfagas sobre `GET /api/bandeja`, sin errores de aplicación en los logs. Frente al criterio nominal, CP-14 **no se
cumple** y así se informa. Como objetivo operativo del piloto, el dueño adopta un SLA de fallos ≤ 0,05 %, ya citado
en `docs/requisitos.md` (RNF-08) al cerrar KIN-031. Esta decisión no cambia el criterio de aceptación del informe:
deja por escrito la diferencia.

### D-124

`docs/requisitos.md` ya decía «se descartó staging» sin una decisión que lo respaldara. El piloto opera solo con
`kintumed-prod` y la base local en Docker. Un segundo proyecto en el plan gratuito duplicaba el mantenimiento de
migraciones, variables y cron, y se pausa por inactividad igual que producción. Consecuencias: CP-15 (restauración
en staging) y la línea base de ZAP en staging quedan sin acreditar; la restauración se ensaya contra la base local
(`docs/operacion/runbooks.md`), lo que no acredita RPO ni RTO de producción. Las migraciones nuevas se prueban en
local y se aplican a producción una por una, con respaldo previo (`docs/TODO-de-la-IA.md`). Esta decisión deja sin
efecto para el piloto la referencia a staging de D-34.

### D-125

Para que las cuentas nuevas entiendan la aplicación sin un entorno de demostración aparte (el dueño descartó separar
un entorno de capacitación), la vista inicial de cada rol muestra un panel «Primeros pasos» con 3 a 5 pasos de su
flujo, cada uno enlazado a su sección del [manual](../src/pages/manual.astro). Vistas: operadora en la bandeja,
gestor de cama en cama, jefatura en indicadores, administración en `/admin`, auditoría en `/consola` y
tripulación en `/pwa/atenciones`. Se muestra solo al rol dueño de la vista.

El panel es solo presentacional: se renderiza en el servidor, no consulta ni escribe datos, no agrega rutas ni
permisos. Ocultarlo se recuerda en el navegador (`localStorage`, clave `kintumed.primerosPasos.<id de usuario>`)
y el botón «Ver primeros pasos» lo vuelve a mostrar. Código: `src/lib/vistas/primeros-pasos.ts` y
`src/components/ui/PrimerosPasos.astro`.

### D-126

CU-15 (Informe 2, Anexo B) pide filtrar la auditoría por usuario, fecha y resultado; la consulta solo paginaba.
`/admin/auditoria` y `/api/admin/auditoria` aceptan `usuario` (UUID), `desde` y `hasta` (días calendario de
America/Santiago, rango `[inicio, fin)`, tope de 366 días cuando llegan ambos) y `resultado` (`exito` o `rechazo`).
Cada opción de resultado abarca las variantes que escriben triggers y RPC (`ok`, `correcto`, `rechazado`). Los
parámetros inválidos responden 400 con el error junto al campo. El acceso no cambia (jefatura y administración,
D-115). No hay migración: los índices existentes cubren usuario y rango. El filtro por acción queda pendiente porque
el dominio de acciones no tiene catálogo.

### D-127

El Informe 2 (Tabla 32) prometía una lista OWASP ASVS nivel 1 «completa y archivada»; no existía.
[`docs/asvs-l1.md`](asvs-l1.md) evalúa los 127 requisitos L1 de ASVS 4.0.3, tomados del CSV oficial: 55 cumplen,
34 parciales, 11 no cumplen y 27 no aplican, con evidencia. Los incumplimientos son riesgos residuales conocidos
(`docs/seguridad.md`). La Ley 21.855 (publicada el 23-nov-2026) posterga la vigencia de la Ley 21.719 al
15-oct-2027; el Informe 2 decía 1-dic-2026. La fecha y el texto se cotejaron con la
[Ley 21.855 en BCN](https://www.bcn.cl/leychile/navegar?idNorma=1230520) y el
[Diario Oficial del 23-nov-2026][diario-oficial-ley-21855].

[diario-oficial-ley-21855]: https://www.diariooficial.interior.gob.cl/publicaciones/2026/11/23/44606/01/2907953.pdf

### D-129

El Anexo B del Informe 2 define para CU-19: «Impide continuar: se solicita la suspensión (CU-09)», y la descripción
de P2 dice que ese incidente «deriva a la suspensión en P3». Antes, el incidente se guardaba con
`impide_continuar = true`, pero nadie le pedía nada a la operadora.

Ahora el trigger `incidente_solicitar_suspension` (migración `00071`) deja, en la misma transacción, un evento
append-only `suspension_solicitada` en la solicitud, con la tripulación como actor y origen `pwa`. El id del evento
se deriva del id del incidente, así que un reenvío del sync no lo duplica. La solicitud **no cambia de estado**: la
suspensión la decide la operadora por CU-09, con motivo obligatorio (RF-42). Se considera pendiente mientras la
solicitud siga `despachada` o `en_curso`.

La operadora lo ve en tres lugares: un aviso arriba de la bandeja, con cualquier filtro (su vista por defecto no
lista los traslados en ruta, que pertenecen a la tripulación, KIN-025); la próxima acción «Suspender: incidente
impide continuar» en la fila; y una alerta en el detalle de la solicitud. La PWA le dice a la tripulación que se
pidió la suspensión, o que se pedirá al sincronizar si está sin conexión. `evento_select` niega estos eventos a
`gestor_cama`, porque incluyen el tipo de incidente (Tabla 20, D-121).

### D-130

ASVS V4.3.1 exige un segundo factor para las interfaces de administración. Los documentos decían que el TOTP de
Supabase requería el plan Pro; es falso: la API MFA TOTP es gratuita y está habilitada en todos los proyectos
([Supabase, TOTP](https://supabase.com/docs/guides/auth/auth-mfa/totp)). Lo de pago es el MFA por teléfono.

El rol `admin` debe tener sesión `aal2` para `/admin/**` y `/api/admin/**`. Sin factor, se le redirige a
`/cuenta/mfa` para enrolarlo; las API responden 403 `mfa_requerido`. Los demás roles pueden enrolarlo y, si lo
hacen, el login les pide el código (`/login/mfa`). La compuerta está en el middleware y lee el `aal` del token
validado; RLS no verifica `aal`. El segundo paso tiene su propio bloqueo (5 intentos, 15 minutos) y se audita
(`mfa_verificar`, `mfa_alta`, `mfa_baja`). Un admin no puede quitar su último factor. Si pierde el teléfono, otra
cuenta con acceso al panel de Supabase borra el factor (`DELETE /auth/v1/admin/users/{id}/factors/{factor}`).

### D-131

El servidor de correo por defecto de Supabase solo entrega a los miembros del equipo del proyecto y tiene un tope de
2 correos por hora, así que no hay recuperación por correo sin una cuenta SMTP externa (trabajo humano). En su
lugar: al crear una cuenta, el servidor genera una contraseña temporal y la muestra una sola vez; «Restablecer
contraseña» (administración) genera otra, cierra las sesiones y lo audita (`usuario_clave_restablecida`). Ambas
marcan la cuenta con `debe_cambiar_clave` en `app_metadata`. Con la marca, toda vista redirige a
`/cuenta/clave` y las API responden 403 `cambio_clave_requerido`, salvo el cambio de clave, el cierre de sesión y
`/api/sync`. El sync queda exento para no dejar «en revisión» lo que la tripulación ya registró sin conexión. El
cambio propio pide la contraseña actual y se audita (`usuario_clave_cambiada`). Ese paso usa el mismo contador por
cuenta que el inicio de sesión (CU-01): tras 5 claves actuales incorrectas se bloquea por 15 minutos, así una sesión
robada no puede probar contraseñas sin límite. Tras el cambio se cierran todas las sesiones de la cuenta; si ese
cierre falla, se cierra la local y el login lo avisa. Los tokens ya emitidos siguen válidos hasta expirar (D-61).

### D-132

`astro.config.mjs` envía `Strict-Transport-Security` en producción (el borde de Vercel ya lo enviaba). El middleware
asigna a cada petición un identificador corto, lo devuelve en `X-Request-Id` y lo incluye en los registros de error,
para diagnosticar una falla sin exponer detalles internos. `.github/dependabot.yml` revisa npm y GitHub Actions cada
semana con `cooldown` de 3 días, igual que `minimumReleaseAge`. Los avisos de seguridad no esperan ese plazo.

### D-133

En estaciones compartidas, una sesión abierta queda expuesta. La consola muestra el aviso «Sesión por cerrarse» tras 30
minutos sin actividad y cierra la sesión 60 segundos después si nadie responde. La actividad en otra pestaña cuenta.
La PWA queda fuera porque la tripulación trabaja en ruta y sin conexión. Es un control del navegador: el límite de
inactividad de Supabase Auth no corta la sesión de inmediato y su disponibilidad en el plan gratuito no está
confirmada. OWASP sugiere plazos menores para sistemas de alto valor; 30 minutos equilibra el
uso real de la unidad con el riesgo, y es fácil de ajustar en `src/lib/sesion/inactividad.ts`.

### D-134

El historial de una solicitud y la FAT tienen «Imprimir registro» (`window.print()`) y estilos `@media print`: se
ocultan el menú, los formularios y los botones, y el papel muestra el folio o el número de FAT, la fecha de impresión
y, hasta D-138, el aviso no clínico. No hay ruta nueva: el historial ya muestra solo lo que cada rol puede leer
según la Tabla 20.

### D-135

El dueño autorizó en chat el 6-dic-2026 agregar al alta piloto los campos opcionales `paciente.edad` y
`paciente.prevision`, que ya existían en el esquema pero no se capturaban. Solo admiten valores inventados para casos
sintéticos. La aplicación rechaza RUN y nombres en previsión tanto en el navegador, el endpoint como la RPC; nunca
admite nombres, apellidos, RUN/RUT ni filas de la planilla. Si el código sintético ya tiene edad o previsión, una
alta posterior puede completarlos si están vacíos, pero no reemplazarlos por valores distintos. La previsión se toma
del Informe 2, no de una columna de la planilla. Esta decisión no habilita uso clínico ni datos reales (G0).

### D-136

El dueño pidió en chat el 6-dic-2026 resolver las brechas pendientes de los informes, incluida la recuperación por
correo y el aviso `password_changed`. Kintumed ofrece solicitud con respuesta genérica para evitar enumerar cuentas,
enlace de un solo uso verificado por `token_hash`; el GET solo presenta una confirmación y el POST explícito verifica
el OTP para evitar que un prefetch de correo lo consuma. Luego usa un sello HMAC de 15 minutos ligado al usuario,
cambio de clave, auditoría y cierre de sesiones. El SMTP por defecto de Supabase no es suficiente: el dueño configura
un proveedor, la plantilla y el remitente en el proyecto remoto, y verifica el envío de recuperación y de cambio de
clave antes de dar esta función por disponible en producción. No guardar claves SMTP en el repositorio ni enviarlas
al agente.
La decisión D-131 sigue vigente para creación de cuentas, contraseñas temporales y restablecimiento administrativo;
esta decisión añade el autoservicio por correo cuando el SMTP esté listo.

### D-137

El dueño autorizó en chat el 6-dic-2026 completar el flujo de «registro diferido» que el Informe 2 nombra en la
Tabla 40, RB-01 y RB-04. El formulario de alta permite marcar `solicitud_traslado.registro_diferido` solo cuando se
digitaliza una solicitud recibida en papel durante una contingencia; el detalle muestra esa marca y el evento de alta
la conserva para auditoría e idempotencia. `recibida_en` y `creada_en` siguen usando la hora del servidor al
digitalizar: no se pide ni se inventa una hora de papel, no se reconstruyen eventos previos y no se reutiliza
`via_ingreso` como indicador. El flujo sigue limitado a casos sintéticos y no habilita uso clínico ni datos reales
(G0 pendiente).

### D-138

La comisión pidió quitar la franja «Piloto académico con datos sintéticos: no reemplaza los sistemas del hospital ni
toma decisiones clínicas.», para que la aplicación se vea lo más real posible. El dueño lo comunicó en el chat el
16-dic-2026. Se elimina de la consola, la PWA, el login, el manual y los registros impresos.

RF-21 es Must en el Informe 1 y el Informe 2 (§5.1.6) afirma que el aviso es permanente: queda obsoleto por esta
decisión y anotado en la fe de erratas. Cambia la presentación, no el alcance: siguen vigentes los datos solo
sintéticos, la prohibición de uso clínico y la falta de conexión al hospital (G0 pendiente). Los límites de uso se
mantienen en `/manual`, y los formularios conservan su ayuda de no ingresar datos reales.

### D-139

El dueño pidió el 16-dic-2026 que la aplicación se entienda sin ser informático y autorizó actualizar los tests que
fijaban los textos y las rutas anteriores.

- **Textos:** las pantallas no muestran códigos internos (RNF, KIN), nombres de tablas ni rutas de API. «Suprimido
  (RNF-12)» pasa a «Oculto por privacidad»; el umbral y la regla RNF-12 no cambian. Sin nada por enviar, la PWA dice
  «Todo está guardado y enviado.», y calla si la cola no se pudo leer.
- **Listas de la FAT:** cada marca se ve al instante y se envía por separado, porque cada una es un evento de auditoría
  con actor y hora (RF-10, RF-32). Se pueden marcar varias seguidas. Si el servidor rechaza una, esa casilla vuelve a su
  valor con un aviso. Siguen necesitando conexión.
- **Barra móvil:** cápsula flotante. Con hasta cuatro vistas, todos los accesos, incluido «Salir», se reparten el ancho.
  La vista tocada se marca antes de que responda el servidor.
- **Ingreso:** el login y el segundo factor llevan directo a la vista inicial del rol (amplía D-62), y «Volver al inicio»
  del manual vuelve a esa vista. Al abrir el login se consulta `/api/health` para despertar el servicio.
- **Documentos impresos:** carta con membrete, fecha y «Página N de M»; secciones sin recuadros que queden abiertos
  entre hojas; tablas completas y sin botones. Indicadores y auditoría van en horizontal (amplía D-134).
- **Fluidez:** al tocar un enlace la pantalla cambia de inmediato a una silueta con el título de destino; sin título
  conocido espera 100 ms. Sigue la guía de Chrome para transiciones de una PWA
  (<https://web.dev/pwa-page-transitions>). El contenido llega con una sola transición de 220 ms. La silueta no acorta
  la espera real, y la evidencia sobre su efecto es mixta (<https://www.viget.com/articles/a-bone-to-pick-with-skeleton-screens>).

### D-140

El dueño autorizó el 21-dic-2026, en el chat, restituir los disparos automáticos de `.github/workflows/ci.yml`.

- **Evidencia:** ese día los siete jobs corrieron completos y en verde
  ([run 50942576503](https://github.com/sebitabravo/kintumed/actions/runs/50942576503)). Los runners ya no se detienen
  por la anotación de pagos que motivó D-114.
- **Motivo:** con el CI manual, `develop` acumuló un pin de Node que Astro ya no acepta, un aviso crítico de `vite` y
  un fallo de la barra móvil, corregidos en [#218](https://github.com/sebitabravo/kintumed/pull/218).
- **Alcance:** `workflow_dispatch` se conserva para elegir la suite `critical`. Los checks requeridos no cambian (D-45).
- **Pendiente:** el respaldo automático sigue deshabilitado; requiere las variables descritas en
  [despliegue](despliegue.md). Si los jobs vuelven a morir sin arrancar, revisar «Billing & plans».

## Aclaraciones por resolver

Diferencias detectadas entre la guía, el prompt de montaje y los issues. No se resolvieron por decisión propia: las decide el equipo al ejecutar el issue indicado.

1. **Regla de imports de `src/lib/` (KIN-001, KIN-003). Resuelta (D-07).** La guía prohíbe que `src/lib/` importe `@supabase/*`, pero su propio árbol pone `src/lib/supabase/` y `src/lib/auth.ts` dentro de `src/lib/`. Se aplica la regla ESLint solo al dominio y se exentan los adaptadores.
2. **Esquema lógico (KIN-002). Resuelta.** `schema.ts` define el modelo lógico del Informe 2 e incluye tablas técnicas como `bloqueo_login`, que queda fuera de ese modelo. Fuente: instrucción del usuario de cubrir lo que dice el Informe 2. Los criterios del issue nombran un subconjunto; el DDL completo cubre el informe.
3. **Orden de migraciones (KIN-002, KIN-004). Resuelta (opción b; D-04 intacto).** En local, aplicar primero
   el DDL con `pnpm db:migrate` y después `supabase migration up --local` en `supabase/migrations/`.
   En producción, aplicar `drizzle/` primero y después `supabase db push`. RLS, triggers y vistas
   permanecen en `supabase/migrations/`; no se cambia D-04 ni se aplica el esquema desde el dashboard.
   Hallazgo (KIN-005, 15-oct-2026): `supabase start` aplicaba `supabase/migrations/` antes del DDL de drizzle y 00001
   fallaba en un volumen vacío. Se corrigió en `pnpm db:start` con `SUPABASE_DB_MIGRATIONS_ENABLED=false`, solo para
   ese comando. No se cambió `supabase/config.toml`: con `[db.migrations] enabled = false`, `supabase db push` de
   producción omite las migraciones (verificado con `--dry-run`).
4. **Conjunto de checks del CI (KIN-001). Resuelta (D-08).** La guía pide Vitest + Playwright + `astro check`; el issue pide typecheck + tests unitarios + build. KIN-001 fija `typecheck`, `lint`, `test` y `build`; Playwright se suma cuando existan las pruebas E2E.
5. **Bandeja con Realtime en la I1 (KIN-011). Resuelta** (2026-10-24): KIN-011 (#17) cerró con Realtime y respaldo sin Realtime cada 30 s (D-66, aprobada por el dueño el 2026-10-24). La guía la describe sin Realtime en la I1; el issue la exige con Realtime (≤ 5 s).
6. **Prueba de concepto de sincronización (KIN-017, KIN-018).** La guía pide empezar la I2 con ella; el orden actual de los issues la deja después de KIN-014 a KIN-016. Estado (24-nov-2026): resuelta — el sync se implementó en KIN-016 a KIN-018 y KIN-023 (cola IndexedDB y `/api/sync` idempotente), cerrados con pruebas de dominio, RLS y E2E.
7. **Intentos sobre `evento` (KIN-005, CP-11). Resuelta.** CP-11 del Informe 2 pide rechazo por trigger y registro en auditoría. `00006` deja que UPDATE/DELETE lleguen al trigger por fila; `00016` añade auditoría por sentencia para intentos sobre filas visibles u ocultas, con `recurso = 'evento'` porque el trigger de sentencia no conoce ids. El cambio no modifica filas de `evento`. `TRUNCATE` es distinto: `00007` lo rechaza con `42501` y no lo audita porque el `RAISE` revierte la sentencia. Revertir el registro de intentos requiere una migración nueva que quite los triggers de `00016`.
8. **Divergencias entre el Informe 2 y el repositorio (KIN-002, KIN-005). Resuelta (D-17).** La Figura 18 (modelo lógico de seguridad y trazabilidad) omite `evento.origen`, y `auditoria_acceso.ip` y `user_agent`. Los tres están en el diccionario de datos (Tabla 62 para `auditoria_acceso`) y en `schema.ts`: el repositorio sigue el diccionario y la figura se corrige en el Informe. Los largos `varchar(n)` del diccionario se aplican como CHECK sobre `text` (D-17, `drizzle/0001`).
9. **Privilegios de TRUNCATE, REFERENCES y TRIGGER para anon y authenticated (KIN-005). Resuelta con `00008`.** Supabase los concede por defecto en cada tabla de `public`; `00001` dejó a `authenticated` con SELECT, INSERT, UPDATE y DELETE, y quitó todo a `anon` en las tablas existentes. TRUNCATE no pasa por RLS: `authenticated` podía vaciar `auditoria_acceso`, comprobado en la BD local con `SET ROLE` dentro de una transacción revertida. `00008` revoca los tres privilegios en tablas existentes y en `ALTER DEFAULT PRIVILEGES`. Probado en `tests/integration/privilegios-authenticated.test.ts`. PostgREST no expone TRUNCATE, así que el riesgo principal es de defensa en profundidad.
10. **CU-05 y Tabla 20 (KIN-004). Resuelta por el dueño, 16-oct-2026 (D-32).** La Tabla 20 presenta al gestor de cama como lector de `solicitud_traslado`, mientras CU-05 y SP 1.3 requieren registrar intentos y confirmar el destino que acepta. Se mantiene el permiso acotado implementado en `00012` y se documenta el desvío de la matriz.
11. **AVIÓN y AEROTAC en `tipo_movil` (KIN-008).** La digitación usa ambos términos, pero el Informe 2, Tabla 67,
    solo define ATS, BAS y AVA. KIN-042 debe confirmar los códigos y equivalencias antes de cargarlos (D-120).
12. **Claves, bases y catálogos de la unidad (KIN-042; KIN-008 / PR #95).** D-120 activa la 11 sin cambiar su
    descripción, carga 3, 5 y 8 inactivas y deja `7/1` fuera sin reinterpretarla. Quedan por confirmar con la
    unidad el nombre de la 11, el significado y las reglas de 3, 5 y 8, y el significado de `7/1`. El Informe 2
    tampoco define los nombres de las bases. Siguen pendientes el significado de «S. T» y la expansión de CAT.
13. **Exportación por fila o agregada (KIN-027).** El Excel tiene estructura de hoja de registro, pero SP 3.2, RF-26 y CU-12 describen estadística agregada. D-33 conserva la interpretación agregada; confirmar con el owner si subsiste una necesidad distinta sin incluir datos identificables. Estado (24-nov-2026): abierta — la exportación agregada (CSV/XLSX, PR #142) ya existe; falta confirmar con el dueño la parte por fila, sin datos identificables.

### Aclaraciones FAT (KIN-015)

Se conservan los estados reales del plan: resolver un punto no cierra los demás
ni confirma las decisiones que el dueño dejó pendientes en el registro anterior.

| Tema | Estado | Nota |
|---|---|---|
| Hitos tras entrega: CU-17 frente a P3/CU-21 | Resuelta por el dueño | D-75. |
| RF-10 sin tabla en el modelo de 29 tablas | Resuelta por el dueño | D-77. |
| Tabla 20: escritura de hitos frente a solo RPC | Resuelta por el dueño | D-83: triggers. |
| RF-32 marcable frente a lectura derivada RLS | Resuelta por el dueño | D-80: marca tripulación. |
| Hito `traslado` frente a `transporte` | Corregida en T10 | Tabla 73 y `MILESTONE_TYPES`. |
| Dotación ATS del catálogo frente al reglamento citado | Abierta | KIN-014; sin cambios en KIN-015. |
| Nombres AEB/AEA y BAS/AVA frente a ATS/BAS/AVA | Abierta | Mapeo pendiente. |
| «Ingreso a CONAC» y «Hora a control» como documentos | Abierta | D-79; posible reclasificación. |
| Identidad `numero_fat` frente al folio del papel | Abierta | D-70; continuidad pendiente. |
| Nombres de tripulación y RLS de `usuario` | Abierta | D-81; requeriría otra policy. |
| Expansión de CONAC | Contrastada con fuentes del plan | Semilla y hoja de operadora; sin cambio. |

El contraste de dotación no se resuelve aquí: D-31/D-69 fijan dos personas para
ATS; el plan señala diferencias con el artículo 16 del reglamento de traslado
que cita, incluido el caso con camilla y las exigencias de personal para Básico.
La validación corresponde al dueño en KIN-014; tampoco se adopta una equivalencia
entre las siglas del reglamento y las del Informe. La numeración impresa y la
identidad técnica de FAT siguen siendo asuntos distintos, sin continuidad
asumida. CONAC conserva «Corporación Nacional del Cáncer», como consta en
`scripts/seed/catalogos-base.ts`; la coincidencia con la hoja se toma del plan,
no de una nueva validación externa.

**KIN-021, D-93 / D-74:** decisión confirmada por el dueño, 26-oct-2026. La
excepción de regreso aplica solo a solicitudes suspendidas con atención
`despachada` o `en_curso`; la secuencia `regreso`, `en_base`, `disponible` no
altera el orden estricto de solicitudes no suspendidas.

## Decisiones pendientes (blocked-decision)

| Issue | Decisión | Responsable |
|---|---|---|
| KIN-035 | Protocolo de evaluación y consentimiento | Docente / unidad |
| KIN-041 | Ampliación de alcance RFC-001 | Docente y contraparte |
| KIN-042 | Claves 3, 5, 8, 11 y `7/1`; bases y equivalencias de tipos aéreos | Operadora |
| KIN-043 | Autorización G0 del HHHA | HHHA |

## Licencia del repositorio (KIN-000)

Estado: Apache-2.0 adoptada en el repositorio (D-16). KIN-000 quedó registrada el 15-oct-2026 y se cerró el 20-oct-2026 con lo registrado en
«Cierre de KIN-000». El repositorio es privado: hoy la licencia alcanza solo a quien
tiene acceso, y publicarlo es una decisión aparte.

### Normas aplicables (consultadas el 14-oct-2026)

| Norma | Qué dice | Efecto en Kintumed |
|---|---|---|
| Política de Propiedad Intelectual INACAP v1.0 (mayo 2018), §4 j y §5.2 | Incluye los programas computacionales. El titular de los derechos de autor de lo que crean los Estudiantes son los Estudiantes autores. | Sebastián Bravo y Luis Huiriqueo eligen la licencia; INACAP no es titular. |
| Misma política, §5.2, casos especiales | Los derechos patrimoniales pasan a INACAP o a un tercero si hubo contratación expresa, un régimen convenido o un convenio de INACAP con un tercero que lo regule. | El académico guía confirma que ninguno aplica. En la búsqueda no apareció un convenio público de INACAP con el HHHA ni con el Servicio de Salud Araucanía Sur. |
| Misma política, §5.4 y §5.5 | Los Estudiantes comunican la creación a la Dirección de Transferencia Tecnológica dentro de 60 días corridos. Si usaron recursos de INACAP en forma sustantiva, le otorgan una licencia indefinida, gratuita y no exclusiva para uso interno, académico y de investigación. | Los Informes declaran equipos, conectividad y planes propios o gratuitos; la Dirección decide si el uso fue sustantivo. Apache-2.0 ya concede esa licencia a cualquier persona, INACAP incluida. Plazo conservador: 7-dic-2026, contado desde el primer commit (8-oct-2026). |
| Reglamento Académico General 2026 de la UTC INACAP y del IP INACAP, art. 82 | Repite la titularidad de los Estudiantes autores, reconoce sus derechos morales y permite que INACAP difunda memorias o tesis con fines bibliográficos. | Compatible con una licencia abierta. |
| Ley 17.336, arts. 3 N° 16, 5 b y 23 | Protege los programas computacionales y su documentación. En una obra en colaboración, las facultades patrimoniales corresponden al conjunto de los coautores. | La licencia necesita la conformidad escrita de ambos coautores. |
| Ley 17.336, art. 8, incisos 2 y 3 | Los programas hechos por dependientes en sus funciones laborales, o por encargo de un tercero, son del empleador o del tercero, salvo estipulación escrita en contrario. | No hay encargo ni contrato con el HHHA: el Informe 1 declara que el proyecto no le representa «costo ni compromiso contractual». Conviene dejarlo por escrito al tramitar G0 (KIN-043). |

### Opciones evaluadas

| Opción | A favor | En contra | Resultado |
|---|---|---|---|
| Apache-2.0 | Permisiva. Concede licencia de patentes (§3) y no concede uso de marcas (§6). Exige conservar los avisos y `NOTICE` (§4), lo que preserva la autoría. Las contribuciones entran con la misma licencia (§5). Excluye garantías y responsabilidad (§7 y §8). Es la licencia de TypeScript, Drizzle y Playwright (Informe 2, Tabla 9). | Texto largo. Quien modifique archivos debe indicarlo (§4 b). | Elegida |
| MIT | La más breve y conocida, también permisiva. | Sin licencia de patentes explícita, sin cláusula de marcas y sin `NOTICE`. | Alternativa si el académico guía prefiere simplicidad |
| AGPL-3.0 | Obliga a ofrecer el código de las versiones modificadas a quienes las usan en red (§13). | Agrega obligaciones de cumplimiento a un hospital público o a su proveedor. La Política INACAP (§5.1) orienta la transferencia a privilegiar la utilización. | Descartada |
| Sin licencia (todos los derechos reservados) | Máxima reserva. | Ni el HHHA ni terceros pueden usar el código sin un permiso aparte. Contradice el paquete «Cierre y transferencia» (F7, Informe 1, Tabla 10) y el escenario en que el HHHA adopta la solución (Informe 2). | Descartada |

### Decisión y consecuencias

- Todo el repositorio queda bajo Apache-2.0, salvo `.agents/skills/` (espejo en `.claude/skills/`), que
  conserva la autoría y la licencia de origen del material de terceros.
- `LICENSE` es el texto de apache.org sin cambios. `NOTICE` registra la autoría, el contexto académico y
  que ni INACAP ni el HHHA respaldan el software (el aviso no clínico se retiró con la excepción D-26).
  `package.json` declara `Apache-2.0`.
- `src/repo-guardas.test.ts` falla si cambia el texto de la licencia, el identificador SPDX o la autoría de
  `NOTICE` (el aviso se retiró con la excepción D-26). Cambiar la licencia exige una decisión nueva en
  este registro.
- Una licencia abierta ya concedida no se revoca para las copias entregadas. Antes de publicar el
  repositorio hay que cerrar los pendientes y repetir la revisión de datos reales (D-11).
- La licencia cubre el código y la documentación del repositorio. No cubre los Informes, el Excel ni los
  formularios de la unidad, que no están versionados.
- La licencia no autoriza uso clínico ni datos reales: siguen rigiendo G0 (KIN-043) y la Ley 21.719
  (el aviso no clínico se retiró con la excepción D-26).

### Cierre de KIN-000

Registrado el 15-oct-2026 según lo informado por Sebastián Bravo:

1. Conformidad de Luis Huiriqueo como coautor (Ley 17.336, art. 23): la dio por escrito por WhatsApp, sin objeción.
2. Profesores: indicaron que el proyecto pertenece a los estudiantes y que INACAP no se queda con derechos
   (Política, §5.2). No pidieron otra licencia.
3. Comunicación a la Dirección de Transferencia Tecnológica de INACAP (§5.4): no se hizo. Antes de publicar o
   transferir el repositorio, conviene confirmar por escrito si corresponde.
4. Si en el futuro se pide otra licencia, se reemplazan `LICENSE`, `NOTICE`, `package.json` y la guarda, y se
   registra una decisión nueva.

Fuentes: [Política de Propiedad Intelectual INACAP](https://digital.inacap.cl/documentos/politica-de-propiedad-intelectual-INACAP.pdf),
[Reglamento Académico General UTC INACAP 2026](https://portal.inacap.cl/documents/47032/3309715/Reglamento+Acade%CC%81mico+General+UTC+INACAP+2026.pdf),
[Ley 17.336 en la BCN](https://www.bcn.cl/leychile/navegar?idNorma=28933) y
[Apache License 2.0](https://www.apache.org/licenses/LICENSE-2.0).
