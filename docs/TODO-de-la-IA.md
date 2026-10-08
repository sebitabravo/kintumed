# TODO de la IA

Pendientes y observaciones del montaje del repositorio. No son issues del tablero.

## Handle de Luis Huiriqueo

`.github/CODEOWNERS` usa el placeholder `@LUIS_HANDLE_PLACEHOLDER`. Reemplazarlo por el handle real de GitHub, y luego invitarlo como colaborador y asignarle sus issues. Mientras sea un placeholder, GitHub marca la línea como propietario desconocido.

## Licencia

El repo no incluye LICENSE. La decisión queda en el issue KIN-000, a definir con el docente según las normas INACAP.

## Protección de ramas

Ramas según la sección 4 del prompt: `main` (producción) y `develop` (integración, rama por defecto). El trabajo va en `feat/<nombre>` o `fix/<nombre>` con PR hacia `develop`.

- `main`: exige PR, sin force-push ni borrado, también para administradores (sin push directo).
- `develop`: exige PR, sin force-push ni borrado.
- Solo se permite merge con squash y se borra la rama tras el merge.
- Ninguna de las dos exige aprobaciones de revisión todavía (equipo de 2, y quien abre el PR no puede aprobarlo).

`develop` exige los checks `typecheck`, `lint`, `test` y `build` del workflow `.github/workflows/ci.yml` (sin exigir rama al día con `develop`).

TODO manual: `main` todavía no exige esos checks. La guía §4 pide CI verde para mergear a `main`. Agregarlos en Settings → Branches → `main` → "Require status checks to pass" (`typecheck`, `lint`, `test`, `build`), sin tocar el resto de la regla (incluye administradores, sin force-push ni borrado). TODO: al sumar a Luis, evaluar exigir 1 aprobación. Cuando existan las pruebas E2E (KIN-022) y de RLS (KIN-013), agregar sus checks.

## Tablero (GitHub Projects)

Tablero: https://github.com/users/sebitabravo/projects/4 (columnas Backlog, Ready, En curso, En revisión, Hecho; los 50 issues cargados; solo KIN-001 en Ready).

TODO manual: las automatizaciones del tablero no se pueden configurar con la API de GitHub. Activarlas en Project → Workflows: "Item added to project" → Backlog; "Pull request merged" → Hecho. El resto de la secuencia del prompt (asignado → En curso, PR abierto → En revisión) hay que moverlo a mano o con una Action propia. El límite de 2 issues en "En curso" tampoco lo aplica GitHub.

## Reparto de trabajo entre dos personas

El tablero tiene dos campos extra para repartir issues sin pisarse: **Carril** y **Ola**.

- **Carril A · Datos, seguridad y sync:** BD, RLS, eventos, despacho, sync y KPI (18 issues).
- **Carril B · Dominio, pantallas y PWA:** auth, estados, bandeja, FAT, PWA y offline (17 issues).
- **Carril Humano · Decisiones y cierre:** decisiones, evaluación y documentación final (10 issues). Ninguna IA debe ejecutarlas.
- **Ola:** orden de ejecución. Una issue solo se empieza cuando todas sus dependencias ("blocked by" nativo de GitHub) están cerradas.

Para elegir trabajo: filtrar el tablero por tu carril, tomar la issue de menor Ola cuyo banner diga "SIN BLOQUEOS" o cuyas dependencias estén cerradas. Puntos de choque: `src/db/schema.ts` lo toca una persona a la vez, y `scripts/seed/` (KIN-006 y KIN-008) lo tiene una sola.
