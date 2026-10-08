# Despliegue

Pasos previstos por la guía de arquitectura (§4 y §6). Todavía no están verificados: KIN-034 los ejecuta, los corrige si hace falta y archiva la evidencia. Crear servicios externos es trabajo humano; este documento solo describe los pasos.

## Crear el proyecto en Vercel (región gru1)

1. Importar el repositorio en Vercel con el plan Hobby (uso no comercial, válido para el piloto académico).
2. Preset: Astro. El adaptador `@astrojs/vercel` y `output: "server"` ya están en `astro.config.mjs`.
3. Región de las funciones: `gru1` (São Paulo).
4. Dominio: el `*.vercel.app` asignado.

## Variables de entorno en la plataforma

Cargar en Vercel las variables listadas en `.env.example`, una por entorno (ver `docs/configuracion-entornos.md`): Production con los valores de `kintumed-prod` y Preview con los de `kintumed-staging`. Los valores no se escriben en el repositorio.

## Ramas y entornos (main → prod, previews → staging)

| Rama | Despliegue | Base de datos |
|---|---|---|
| `main` | Vercel Production | `kintumed-prod` |
| `develop` y ramas `feat/` o `fix/` con PR | Vercel Preview | `kintumed-staging` |

El CI (`typecheck`, `lint`, `test`, `build`) debe estar en verde para mergear. A `main` solo se llega cuando el docente valida la iteración.

## Monitoreo con UptimeRobot (/api/health cada 5 min)

1. Crear un monitor HTTP contra `/api/health` cada 5 minutos, con alerta por correo.
2. Sirve de alerta temprana y de keep-alive contra la pausa de Supabase Free.
3. El endpoint `/api/health` se implementa en KIN-030; hasta entonces el monitor no tiene destino.

## Respaldo y restauración

- Respaldo: `pg_dump` nocturno desde GitHub Actions (`backup.yml`, KIN-033).
- Restauración: se ensaya en un proyecto de staging desechable y se verifica con `scripts/verify-restore.sh` (CP-15: operativo en menos de 4 h y conteos coincidentes). Un respaldo que nunca se restauró no es evidencia.

## Checklist previa a demo (gate G6)

# TODO (KIN-034)
La checklist se define y se archiva al cerrar KIN-034. Debe incluir como mínimo: sin secretos en el repositorio, `service_role` fuera del cliente, aviso no clínico visible y datos solo sintéticos.
