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

D-11 — `.gitignore` excluye `datos-reales/` en cualquier nivel y las extensiones de planillas.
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
2. **Esquema de 29 tablas (KIN-002). Resuelta.** `schema.ts` define las 29 tablas del modelo lógico. Fuente: instrucción del usuario de cubrir lo que dice el Informe 2. Los criterios del issue nombran un subconjunto; el DDL completo cubre el informe.
3. **Orden de migraciones (KIN-002, KIN-004). Resuelta (opción b; D-04 intacto).** En local, aplicar primero
   el DDL con `pnpm db:migrate` y después `supabase migration up --local` en `supabase/migrations/`.
   En producción, aplicar `drizzle/` primero y después `supabase db push`. RLS, triggers y vistas
   permanecen en `supabase/migrations/`; no se cambia D-04 ni se aplica el esquema desde el dashboard.
4. **Conjunto de checks del CI (KIN-001). Resuelta (D-08).** La guía pide Vitest + Playwright + `astro check`; el issue pide typecheck + tests unitarios + build. KIN-001 fija `typecheck`, `lint`, `test` y `build`; Playwright se suma cuando existan las pruebas E2E.
5. **Bandeja con Realtime en la I1 (KIN-011).** La guía la describe sin Realtime en la I1; el issue la exige con Realtime (≤ 5 s).
6. **Prueba de concepto de sincronización (KIN-017, KIN-018).** La guía pide empezar la I2 con ella; el orden actual de los issues la deja después de KIN-014 a KIN-016.

## Decisiones pendientes (blocked-decision)

| Issue | Decisión | Responsable |
|---|---|---|
| KIN-000 | Licencia del repositorio | Docente (normas INACAP) |
| KIN-035 | Protocolo de evaluación y consentimiento | Docente / unidad |
| KIN-041 | Ampliación de alcance RFC-001 | Docente y contraparte |
| KIN-042 | Significado de las claves 8 y 11 | Operadora |
| KIN-043 | Autorización G0 del HHHA | HHHA |
| KIN-044 | Política final de logout offline | Sebastián (jefe de proyecto); decisión pendiente |

La política de logout es una decisión de producto del equipo; no requiere pronunciamiento del docente
ni del hospital. La decisión final sigue pendiente y Sebastián (jefe de proyecto) es responsable de
coordinar su registro.

Política provisional de KIN-044: avisar que hay N eventos sin sincronizar y exigir una acción
explícita antes de cerrar sesión; nunca borrar la cola en silencio. Esta protección no decide ni
cierra la política final.

## Licencia del repositorio (KIN-000)

# TODO (sprint I1)
