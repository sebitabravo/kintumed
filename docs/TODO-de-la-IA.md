# TODO de la IA

Pendientes y observaciones del montaje del repositorio. No son issues del tablero.

## Handle de Luis Huiriqueo

`.github/CODEOWNERS` usa el placeholder `@LUIS_HANDLE_PLACEHOLDER`. Reemplazarlo por el handle real de GitHub, y luego invitarlo como colaborador y asignarle sus issues. Mientras sea un placeholder, GitHub marca la línea como propietario desconocido.

## Licencia

El repo no incluye LICENSE. La decisión queda en el issue KIN-000, a definir con el docente según las normas INACAP.

## Protección de ramas

Se activó una protección mínima en `main` con `gh api` (sin forzar push ni borrar la rama). No exige PR ni CI porque, en esta etapa inicial, el equipo trabaja directo sobre `main`.

TODO (KIN-001): cuando exista el CI y se empiece a trabajar con ramas, exigir PR a `develop`/`main` y los checks de typecheck, tests unitarios y build, según la sección 4 del prompt.

## Tablero (GitHub Projects)

Tablero: https://github.com/users/sebitabravo/projects/4 (columnas Backlog, Ready, En curso, En revisión, Hecho; los 50 issues cargados; solo KIN-001 en Ready).

TODO manual: las automatizaciones del tablero no se pueden configurar con la API de GitHub. Activarlas en Project → Workflows: "Item added to project" → Backlog; "Pull request merged" → Hecho. El resto de la secuencia del prompt (asignado → En curso, PR abierto → En revisión) hay que moverlo a mano o con una Action propia. El límite de 2 issues en "En curso" tampoco lo aplica GitHub.
