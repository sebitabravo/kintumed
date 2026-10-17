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
| D-16 | Licencia del repositorio: Apache-2.0, con `LICENSE` canónico y `NOTICE` de autoría. Conformidad de Luis Huiriqueo por escrito (WhatsApp, 15-oct-2026) y confirmación de los profesores de que el proyecto es de los estudiantes; KIN-000 cerrada. | Los titulares son los estudiantes autores (Política de Propiedad Intelectual INACAP, §5.2; Reglamento Académico General 2026, art. 82). Es permisiva, concede licencia de patentes y excluye garantías; el HHHA puede adoptarla sin contrato y cubre la licencia a INACAP de §5.5. Detalle en «Licencia del repositorio (KIN-000)». | Encargo escrito de Sebastián Bravo, 14-oct-2026 |
| D-17 | Columnas de texto: tipo `text` con `CHECK (char_length(col) <= n)` según los largos `varchar(n)` del diccionario del Informe 2 (47 columnas, `drizzle/0001`). Excepción: `auditoria_acceso.recurso` sin límite. | PostgreSQL no distingue rendimiento entre `text` y `varchar(n)` y recomienda `text`; su wiki desaconseja `varchar(n)` por defecto y sugiere CHECK para limitar. `recurso` guarda `cuenta:` + HMAC-SHA256 (71 caracteres; D-22), más que los 60 del diccionario. | [PostgreSQL, tipos de caracteres](https://www.postgresql.org/docs/current/datatype-character.html); [wiki «Don't Do This»](https://wiki.postgresql.org/wiki/Don't_Do_This); aprobado por Sebastián Bravo, 15-oct-2026 |
| D-18 | La BD cumple `supabase db advisors` sin advertencias: las políticas RLS evalúan `auth.uid()` y `rol_actual()` una vez por consulta (`(SELECT ...)`, `00009`), las políticas de intento sobre `evento` exigen rol activo en vez de `USING (true)`, toda función de `public` fija `search_path`, y cada FK tiene un índice que la encabeza (`drizzle/0003`). | Reglas `security-rls-performance` y `schema-foreign-key-indexes` de la skill `supabase-postgres-best-practices`; el linter oficial las marcaba (10 políticas, 2 políticas siempre verdaderas, 1 función, 36 FK). `tests/integration/buenas-practicas-bd.test.ts` lo vigila. | [Supabase, RLS performance](https://supabase.com/docs/guides/database/postgres/row-level-security); auditoría de deuda, 15-oct-2026 |
| D-19 | Se elimina `solicitud_traslado.diagnostico_resumen`. La Tabla 48 del Informe 2 sí lista este campo; su eliminación es un desvío consciente de esa tabla, basado en el Anexo E del Informe 1 y el Excel de la unidad, que se toman como fuente para excluirlo por sensibilidad. Migración 0004 (DROP COLUMN). Aplicada en la base local el 16-oct-2026, con confirmación del dueño y respaldo previo del esquema y de los datos. | — | Decisión del dueño del proyecto |
| D-20 | KIN-005: UPDATE y DELETE sobre `evento` son no-op silenciosos: no modifican filas ni dan error. Una auditoría por sentencia registra cada intento, incluso si RLS oculta las filas; el recurso es `evento`, sin id de fila (`00016`). | Un `RAISE` revertiría la auditoría de la misma sentencia. El trigger por fila conserva el no-op para filas visibles (`00005`); el trigger por sentencia registra intentos visibles y ocultos (`00016`). | Decisión del equipo, 15-oct-2026; migraciones `00005`, `00016`; pendiente de confirmar por el dueño |
| D-21 | KIN-004: la Tabla 20 pide bloquear UPDATE y DELETE sobre `evento` «por política y por trigger». Las políticas dejan pasar UPDATE y DELETE a los roles con acceso a la fila; el bloqueo real es el trigger. | Así el intento llega al trigger por fila (`00006`) y el trigger por sentencia audita incluso filas ocultas (`00016`). `TRUNCATE` se rechaza aparte (`00007`) y no se audita porque el `RAISE` revierte la sentencia. Desvío consciente, autorizado el 15-oct-2026. | Tabla 20 del Informe 2; `00005`–`00007`, `00016` |
| D-22 | KIN-003: la bitácora de login identifica la cuenta con HMAC-SHA256 con una clave del servidor (`AUDIT_HMAC_KEY`, solo servidor), no con SHA-256 plano. | Un SHA-256 sin sal de un correo se revierte por diccionario, así que sigue siendo dato personal. Con clave de servidor el hash no se revierte sin la clave. | Implementado en `/api/auth/login`; sin clave no consulta ni autentica. |
| D-23 | Estados: `suspendida` es terminal, según la máquina de estados de la figura 17 del Informe 2. El cierre administrativo de la figura 10 aplica a atenciones completas, no a solicitudes suspendidas. | La figura 17 es la especificación formal de transiciones. Las figuras 10 y 12 cierran la suspensión con clave final: hay contradicción entre diagramas. | Confirmada por el dueño, 16-oct-2026 |
| D-24 | KIN-002: el teléfono del solicitante sí se modela; el teléfono familiar no. El límite de 20 caracteres es técnico. La base que ejecuta el traslado sigue siendo la del móvil (`movil.base_id`); la formulación del owner «base por atención» queda pendiente. | El Informe 1, «Solicitud de Traslado de Paciente», incluye teléfono entre los antecedentes; la figura 19 del Informe 2 no lo incluye. La figura 22 usa la base del móvil. | Informe 1, Solicitud de Traslado de Paciente; Informe 2, figuras 19 y 22; decisión del dueño, 16-oct-2026 |
| D-25 | Historia canónica y reejecución segura de la semilla. | No mezclar versiones. | PR #82 (`ddacdf1`) |
| D-26 | Retiro total del aviso no clínico (RF-21): se elimina el banner de todas las vistas (`BaseLayout`, `BannerNoClinico.astro`, `src/lib/aviso.ts`), su línea en `NOTICE` y su exigencia en `AGENTS.md` y la plantilla de PR. Sustituye el último enunciado de D-09. El usuario asume la responsabilidad RF-21/legal. | Excepción escrita del usuario, 16-oct-2026: «doy excepción escrita a la restricción del aviso no-clínico y asumo la responsabilidad RF-21/legal». Alcance ampliado el mismo día: «Retiro total» + «Quitar regla». Sin esta excepción el retiro estaba bloqueado por AGENTS.md. Riesgo residual: RF-21 es requisito Must del Informe y el aviso protegía legalmente al piloto. | Excepción escrita del usuario, 16-oct-2026 |
| D-27 | Logout opción (b): mostrar un aviso genérico y exigir confirmación explícita antes de cerrar sesión; usar `signOut` con `scope: 'local'`. No se informa un contador de eventos pendientes: queda para KIN-017 (cola PWA). La revocación global está fuera de alcance. | La confirmación evita cerrar por accidente; el alcance local no cierra la sesión de otros dispositivos. El contador depende de la cola PWA de KIN-017. | Decisión del dueño, 16-oct-2026 |
| D-28 | Se conserva `validarOrigenPeticion` y se aplica también a `/api/auth/logout` (POST JSON no queda cubierto por el `checkOrigin` de Astro, que solo mira cabeceras de formulario). Se fija `security.checkOrigin: true` en `astro.config.mjs`. | POST JSON no queda cubierto por el `checkOrigin` de Astro, que solo mira cabeceras de formulario. | Decisión del orquestador con delegación del owner, 16-oct-2026 |
| D-29 | Se conserva el job `windows` (Luis usa Windows 11). Sin cambio. | Sin cambio. | Decisión del orquestador con delegación del owner, 16-oct-2026 |
| D-30 | Superada por D-41. El job `integration` era manual (`workflow_dispatch`), no requerido. No corre en cada PR por costo. Verificable solo al correrlo en GitHub. | No corre en cada PR por costo. | Decisión del orquestador con delegación del owner, 16-oct-2026 |
| D-31 | Los catálogos siguen el Informe 2 y las decisiones de la unidad. Claves vigentes: 4 «Traslado a otro centro hospitalario» (destino, requiere cama), 6 «Traslado a domicilio» y 15 «Otros trámites» (destinos sin cama), 16 «Traslado suspendido» (resultado sin cama). Móviles: ATS (Transporte simple), BAS (Básico), AVA (Avanzado). Bases Excel 3, 9, 13, 15, 18, 20 y ASA quedan inactivas. Recintos: HHHA / Hospital Dr. Hernán Henríquez Aravena / `hospital_red`; HCUM / Hospital Clínico Universidad Mayor / `clinica`; CAT / «Sin nombre en Informe 2 (sigla CAT; pendiente KIN-008)» / `otro`; CONAC / Corporación Nacional del Cáncer / `otro`; DIALISIS / Centros de diálisis / `dialisis`; DOMICILIO / Domicilio / `domicilio`; comuna nula. No se cargan las claves Excel 3, 5, 7/1 y 8 hasta KIN-042; `7/1` no se mapea a 7 porque la Tabla 63 define `id` como `smallint`. Clave 11: «Domicilio a control hospital o procedimiento hospital», destino sin cama, significado verbal del dueño (16-oct-2026); se carga inactiva hasta que el owner la active (decisión del dueño, 17-oct-2026; PR #95). Clave 15 queda como «Otros trámites» vigente; la contradicción con Luis quedó resuelta en PR #95. | Evita asignar semántica no respaldada por el Informe 2. Las bases sin nombre definido usan su código técnico y siguen inactivas. AEROMÉDICO: código `AEM` propuesto, sin confirmar y no cargado. | Informe 2, Tablas 63, 64, 66, 67 y 79; decisiones del owner, 16 y 17-oct-2026 |
| D-32 | Se implementan las escrituras mínimas necesarias para CU-02, CU-05, CU-06, CU-09 y SP 1.1/1.3/2.1: la operadora inserta requerimientos de sus solicitudes y asignaciones de atenciones despachadas, y actualiza estado, programación, motivo de suspensión y clave final; el gestor de cama actualiza destino/servicio/sala/cama y solo puede cambiar `en_gestion_cama` a `programada` o `suspendida`. Ningún rol inserta eventos directamente; los genera el trigger. | La Tabla 20 asigna al gestor de cama «Leer» solicitudes; CU-05 establece «Destino final confirmado; estado Programada» y SP 1.3 le asigna gestionar los intentos y el destino aceptado. Se registra explícitamente el desvío acotado de la matriz. | Informe 2, Tabla 20, CU-02, CU-05, CU-06, CU-09 y SP 1.1, 1.3, 2.1; migración `00012`; confirmada por el dueño, 16-oct-2026 |
| D-33 | La exportación estadística de CU-12 contiene conteos agregados por mes, clave, tipo de móvil, base y recinto, no filas por traslado. El XLSX conserva hojas mensuales y encabezados de categorías no identificables del Excel; excluye F (nombres), G (apellidos), H (RUT), I (edad), B (operador de turno) y R (texto libre). Se registra la exportación con hash. | CU-12 dice «generar CSV o XLSX agregado»; SP 3.2 y RF-26 describen resultados agregados sin identificadores. | Informe 2, SP 3.2, RF-26, CU-12 y Tabla 75; decisión del owner, 16-oct-2026 |
| D-34 | Auth del stack local: registro público desactivado (`enable_signup = false` en `[auth]` y `[auth.email]`), contraseña mínima de 12 caracteres, y `site_url` y redirecciones en el puerto de Astro (4321). Los valores de `staging` y `prod` se cargan en el panel como paso humano (`docs/configuracion-supabase.md`). | Las cuentas del piloto las crea el administrador; con el registro abierto cualquiera creaba una cuenta. Los 12 caracteres son elección técnica, no vienen de un informe. | Decisión del orquestador con delegación del owner, 16-oct-2026 |
| D-35 | Cabeceras de seguridad en las respuestas del middleware: `Content-Security-Policy: frame-ancestors 'none'`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff` y `Referrer-Policy: strict-origin-when-cross-origin`. No se añade una CSP completa: rompería los scripts de Astro sin prueba de navegador. | Cubre clickjacking y MIME sniffing sin tocar scripts. La CSP completa queda para una prueba de navegador. | Decisión del orquestador con delegación del owner, 16-oct-2026 |
| D-36 | El guard de inmutabilidad de la semilla compara todas las filas de `evento` y `hito_atencion` bajo las solicitudes y atenciones sembradas, no solo los ids generados. Una fila extra aborta antes de escribir. Una base vacía o parcial se acepta, porque la semilla la completa con upsert. | Antes, una fila extra bajo un agregado sembrado pasaba sin verse (B5). | Decisión del orquestador con delegación del owner, 16-oct-2026 |
| D-37 | C2: la cookie de sesión sigue `httpOnly`. Las islas que necesiten JWT (Realtime en KIN-011 y PWA en KIN-017) piden un token efímero a un endpoint interno (`GET /api/auth/token`, con sesión válida y origen validado, respuesta sin caché). El token vive solo en memoria JS, nunca en `localStorage`, y se renueva antes de expirar. Hoy no hay islas con sesión: la implementación entra con KIN-011. | Sin `httpOnly`, el `refresh_token` quedaría legible por JS y expuesto a XSS. El patrón BFF limita el JWT a la vida de la isla. | Decisión del dueño, 17-oct-2026, opción (a) de la propuesta del lote 7; AGENTS.md (islas con anon + RLS) |
| D-38 | CU-01: 5 fallos consecutivos por cuenta bloquean 15 minutos desde el quinto; un éxito o el vencimiento reinician el contador. El contador vive en `bloqueo_login` y decide antes de Supabase Auth en una sola sentencia atómica. Se rechaza la ventana móvil sobre `auditoria_acceso` (bloqueo de 0 a 15 minutos desde el primer fallo y lectura previa sin lock). | La fila por cuenta serializa intentos paralelos; el conteo optimista reserva el intento antes de consultar Supabase Auth. | CU-01 y Tabla 76 del Informe 2; duración confirmada por el dueño, 16-oct-2026; reinicio y conteo optimista, decisión técnica del orquestador con delegación del dueño |
| D-39 | La persistencia de la semilla deriva las columnas SQL del esquema Drizzle con `getTableColumns`. Las exclusiones del generador son explícitas por tabla; `solicitud_traslado.solicitante_telefono` se omite porque la semilla no tiene valor para esa columna y no debe sobrescribir valores existentes con `NULL`. Las columnas de actualización de cada `ON CONFLICT` también quedan explícitas. | Evita duplicar a mano las columnas del esquema y conserva las sentencias, parámetros y políticas de conflicto previas, verificadas por la caracterización sin reset. | Decisión técnica, lote 7; `scripts/seed/persistencia.caracterizacion.test.ts` |
| D-40 | H1: merge a `develop` exige al menos 1 aprobación de un revisor distinto del autor, y las aprobaciones obsoletas se descartan al subir commits nuevos. Sin merges propios (AGENTS.md). La regla se configura en GitHub como paso humano (`docs/despliegue.md`). Revisores: pendiente de nombrar por el dueño. | 32 de 34 PRs se mergearon sin revisión (auditoría H1, 16-oct-2026), lo que deja un único punto de falla en calidad y seguridad. | Decisión del dueño, 17-oct-2026 |
| D-41 | El job `integration` (Postgres local con Supabase CLI y Docker) corre en cada PR a `develop` y `main`, en cada push a esas ramas y en `workflow_dispatch`. Es obligatorio en branch protection (paso humano). Reemplaza D-30. Aplica primero las migraciones de Drizzle y luego las de Supabase, como exige AGENTS.md; no usa `supabase db reset`. | RLS, append-only y esquema solo se verifican con la integración: sin ella, un cambio de política puede pasar sin detección. Costo asumido: 2–3 h de configuración inicial y minutos extra por build. | Decisión del dueño, 17-oct-2026; reemplaza D-30 |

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
5. **Bandeja con Realtime en la I1 (KIN-011).** La guía la describe sin Realtime en la I1; el issue la exige con Realtime (≤ 5 s).
6. **Prueba de concepto de sincronización (KIN-017, KIN-018).** La guía pide empezar la I2 con ella; el orden actual de los issues la deja después de KIN-014 a KIN-016.
7. **Intentos sobre `evento` (KIN-005, CP-11). Resuelta.** CP-11 del Informe 2 pide rechazo por trigger y registro en auditoría. `00006` deja que UPDATE/DELETE lleguen al trigger por fila; `00016` añade auditoría por sentencia para intentos sobre filas visibles u ocultas, con `recurso = 'evento'` porque el trigger de sentencia no conoce ids. El cambio no modifica filas de `evento`. `TRUNCATE` es distinto: `00007` lo rechaza con `42501` y no lo audita porque el `RAISE` revierte la sentencia. Revertir el registro de intentos requiere una migración nueva que quite los triggers de `00016`.
8. **Divergencias entre el Informe 2 y el repositorio (KIN-002, KIN-005). Resuelta (D-17).** La Figura 18 (modelo lógico de seguridad y trazabilidad) omite `evento.origen`, y `auditoria_acceso.ip` y `user_agent`. Los tres están en el diccionario de datos (Tabla 62 para `auditoria_acceso`) y en `schema.ts`: el repositorio sigue el diccionario y la figura se corrige en el Informe. Los largos `varchar(n)` del diccionario se aplican como CHECK sobre `text` (D-17, `drizzle/0001`).
9. **Privilegios de TRUNCATE, REFERENCES y TRIGGER para anon y authenticated (KIN-005). Resuelta con `00008`.** Supabase los concede por defecto en cada tabla de `public`; `00001` dejó a `authenticated` con SELECT, INSERT, UPDATE y DELETE, y quitó todo a `anon` en las tablas existentes. TRUNCATE no pasa por RLS: `authenticated` podía vaciar `auditoria_acceso`, comprobado en la BD local con `SET ROLE` dentro de una transacción revertida. `00008` revoca los tres privilegios en tablas existentes y en `ALTER DEFAULT PRIVILEGES`. Probado en `tests/integration/privilegios-authenticated.test.ts`. PostgREST no expone TRUNCATE, así que el riesgo principal es de defensa en profundidad.
10. **CU-05 y Tabla 20 (KIN-004). Resuelta por el dueño, 16-oct-2026 (D-32).** La Tabla 20 presenta al gestor de cama como lector de `solicitud_traslado`, mientras CU-05 y SP 1.3 requieren registrar intentos y confirmar el destino que acepta. Se mantiene el permiso acotado implementado en `00012` y se documenta el desvío de la matriz.
11. **AEROMÉDICO en `tipo_movil` (KIN-008).** El Excel lo lista, pero el Informe 2, Tabla 67, solo define ATS, BAS y AVA. No se carga AEROMÉDICO hasta conocer su código y equivalencia; no se inventa un mapeo.
12. **Claves y bases de la unidad (KIN-042; KIN-008 / PR #95).** Las claves Excel 3, 5, 7/1 y 8 no tienen significado definido en el Informe 2 y no se cargan hasta KIN-042. La Tabla 63 define `id smallint`, por lo que `7/1` es una anomalía no numérica y no se reduce a 7. La clave 11 tiene el significado verbal «Domicilio a control hospital o procedimiento hospital», destino sin cama, confirmado por el dueño el 16-oct-2026; se carga en KIN-008 inactiva hasta que el owner la active (decisión del dueño, 17-oct-2026). Las bases del Excel tampoco se definen en el Informe 2.
13. **Exportación por fila o agregada (KIN-027).** El Excel tiene estructura de hoja de registro, pero SP 3.2, RF-26 y CU-12 describen estadística agregada. D-33 conserva la interpretación agregada; confirmar con el owner si subsiste una necesidad distinta sin incluir datos identificables.

## Decisiones pendientes (blocked-decision)

| Issue | Decisión | Responsable |
|---|---|---|
| KIN-035 | Protocolo de evaluación y consentimiento | Docente / unidad |
| KIN-041 | Ampliación de alcance RFC-001 | Docente y contraparte |
| KIN-042 | Significado de las claves 3, 5, 7/1 y 8, y bases del Excel | Operadora |
| KIN-043 | Autorización G0 del HHHA | HHHA |

## Licencia del repositorio (KIN-000)

Estado: Apache-2.0 adoptada en el repositorio (D-16). KIN-000 se cerró el 15-oct-2026 con lo registrado en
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
