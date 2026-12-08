---
name: docs-alignment
description: Mantiene docs/ y AGENTS.md alineados con el código y el Informe 2 sin inventar identificadores ni fechas. Úsala cuando cambie la arquitectura, stack, restricciones o plan de fases.
---

# Skill: kintumed-docs-alignment

## Propósito
Mantener docs en sincronía con el código. Fuente de verdad = Informe 2;
en el repo vive en `AGENTS.md` + `docs/`. Nunca inventar RF/RNF/CU/CP/HU,
KPI, SLA, EC ni fechas: si detectas un vacío, anótalo, no lo rellenes.

## Cuándo usarlo
Cuando un cambio afecta arquitectura, stack, restricciones o plan de fases.

## Fuentes de verdad (qué vive dónde)

| Doc | Contenido |
|---|---|
| `AGENTS.md` | Stack, restricciones inquebrantables, convenciones, estructura, comandos |
| `docs/modelo.md` | Flujo, schema DB, mapa de proceso |
| `docs/requisitos.md` | Trazabilidad a issues (mapa parcial, no inventar identificadores) |
| `docs/decisiones.md` + `docs/adr/` | Decisiones técnicas y puntos abiertos |
| `docs/incorporacion.md` | Guía de incorporación y primer issue |
| `docs/despliegue.md` | Despliegue y operación |
| `README.md` | Pitch corto + setup rápido |

## Regla change → doc

| Cambio | Doc a actualizar |
|---|---|
| Cambio de stack (librería, runtime) | `AGENTS.md` (stack) + ADR en `docs/adr/` |
| Restricción inquebrantable nueva o modificada | `AGENTS.md` (restricciones) |
| Decisión técnica significativa | `docs/decisiones.md` + ADR en `docs/adr/` |
| Cambio de schema DB | ruta única: `src/db/schema.ts` → generate → `drizzle/` + `supabase/migrations/` y `docs/modelo.md` |
| Nuevo endpoint / flujo | `docs/modelo.md` (diagrama/flujo) |
| Fase completada | tablero (Carril/Ola), no `AGENTS.md` |
| Convención de código nueva | `AGENTS.md` (convenciones) + skill |
| Workflow GitHub nuevo | `AGENTS.md` (Git y PR) + skill |

## ADR (Architecture Decision Record)

Cada decisión significativa (¿por qué Drizzle + Supabase? ¿por qué Astro
en modo servidor?) se documenta en `docs/adr/` y se registra en
`docs/decisiones.md`:

- **Contexto**: problema.
- **Opciones**: alternativas consideradas.
- **Decisión**: qué y por qué.
- **Consecuencias**: trade-offs.

## Reglas críticas

- NUNCA inventar arquitectura ni requisitos. Si no está en el Informe 2 o en
  `docs/`, **preguntar** antes de asumir (ver `docs/decisiones.md`,
  "Aclaraciones por resolver").
- Si algo no está definido → opción más simple + documentarla en ADR. Si es
  `blocked-decision`, se detiene y decide el humano responsable.
- Un PR que cambia arquitectura pero no toca docs = **REQUEST_CHANGES**.
- Los comentarios en código explican el PORQUÉ local. La doc explica el PORQUÉ global.
- Solo datos sintéticos: jamás nombre, RUT ni filas reales en docs o fixtures.

## Anti-patrones

- Cambiar RLS en una migración pero dejar `docs/modelo.md` hablando de otra matriz.
- Agregar endpoint sin validar con los mismos esquemas Zod de cliente y servidor.
- Documentar una decisión solo en el PR (se pierde). → copiar a `docs/adr/`.
- Drift entre `AGENTS.md` (dice X) y `docs/decisiones.md` (dice Y). → reconciliar.

## Cookbook

| Si... | Entonces... |
|---|---|
| Agregás tabla a la DB | migración por ruta única + actualizar `docs/modelo.md` |
| Cambiás la máquina de estados | ADR con motivo + `src/lib/estados.ts` como única fuente |
| Nueva feature o cambio de arquitectura | `AGENTS.md` + ADR |
| Restricción nueva (ej: datos sintéticos) | `AGENTS.md` restricciones inquebrantables |
