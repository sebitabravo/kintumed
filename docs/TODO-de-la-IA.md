# TODO de la IA

Pendientes y observaciones del montaje del repositorio. No son issues del tablero.

## Handle de Luis Huiriqueo

`.github/CODEOWNERS` usa el placeholder `@LUIS_HANDLE_PLACEHOLDER`. Reemplazarlo por el handle real de GitHub, y luego invitarlo como colaborador y asignarle sus issues. Mientras sea un placeholder, GitHub marca la línea como propietario desconocido.

## Licencia

El repo no incluye LICENSE. La decisión queda en el issue KIN-000, a definir con el docente según las normas INACAP.

## Protección de ramas

Se activó una protección mínima en `main` con `gh api` (sin forzar push ni borrar la rama). No exige PR ni CI porque, en esta etapa inicial, el equipo trabaja directo sobre `main`.

TODO (KIN-001): cuando exista el CI y se empiece a trabajar con ramas, exigir PR a `develop`/`main` y los checks de typecheck, tests unitarios y build, según la sección 4 del prompt.
