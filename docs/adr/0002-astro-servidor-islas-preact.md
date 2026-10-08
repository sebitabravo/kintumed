# ADR-02: Astro en modo servidor con islas Preact

**Estado:** Aceptada

## Contexto

La consola y la PWA necesitan renderizado en servidor y poco JavaScript en el cliente.

## Decisión

Astro en modo servidor con islas Preact.

## Alternativas descartadas

Next.js, SvelteKit, Laravel.

## Consecuencia

Menos JavaScript en el cliente; exige disciplina para definir qué es isla.
