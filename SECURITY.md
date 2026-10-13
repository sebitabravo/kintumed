# Security Policy

## Alcance

Kintumed es un piloto académico con datos 100 % sintéticos: no hay datos
reales de pacientes ni conexión con sistemas del hospital. Eso acota el
impacto, pero igual tomamos en serio cualquier reporte.

## Supported Versions

| Versión | Soportada |
| ------- | --------- |
| `develop` y `main` (pre-1.0, sin releases) | ✅ solo el último estado |
| Tags futuros (`v1.0.0` en KIN-040) | Se define al crear el release |
| Commits antiguos y ramas feature | ❌ |

No hay backports de seguridad hasta `v1.0.0`.

## Reporting a Vulnerability

El reporte privado de vulnerabilidades de GitHub no está disponible en el
plan actual, así que el canal es directo y privado:

1. Escríbele a @sebitabravo por un canal privado (no abras issue ni PR con
   el detalle de la vulnerabilidad).
2. Incluye: descripción, pasos de reproducción y alcance estimado. No adjuntes
   datos reales de personas (el proyecto solo usa sintéticos).
3. No publiques ni compartas el reporte hasta coordinar la corrección.

El fix sale por el flujo normal del repo: rama `fix/<nombre>` → PR a
`develop` con CI en verde. Somos un equipo de 2 en proyecto académico: no
prometemos tiempos, pero acusamos recibo y coordinamos la ventana de
corrección.

Fuera de alcance: sistemas del hospital (no existe conexión alguna desde este
proyecto, no hay nada que reportar ahí).
