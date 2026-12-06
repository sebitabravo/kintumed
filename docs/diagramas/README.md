# Diagramas del sistema

Los SVG se editan a mano, con valores fijos de [DESIGN.md](../../DESIGN.md). Se pueden abrir en el navegador y el
texto es seleccionable al abrir el archivo. Las etiquetas, flechas y tipos de línea no dependen del color.

1. [Componentes](componentes.svg): navegador, consola, PWA, SSR, puertos de entrada, base, Auth, Realtime y cron.
   Fuentes: [astro.config.mjs](../../astro.config.mjs), [src/middleware.ts](../../src/middleware.ts),
   [src/pages/api/](../../src/pages/api/), [src/actions/](../../src/actions/), [vercel.json](../../vercel.json),
   [bandeja y suscripción](../../src/components/consola/bandeja/BandejaSolicitudes.tsx), [adaptador IndexedDB][idb]
   y [publicación Realtime][realtime]. El despliegue vigente está en [docs/despliegue.md](../despliegue.md).
2. [Estados](estados.svg): las nueve fases de la solicitud y las cuatro de la atención, con guardas y reprogramación.
   Fuentes: [src/db/enums.ts](../../src/db/enums.ts), [src/lib/estados.ts](../../src/lib/estados.ts),
   [completitud de cierre](../../src/lib/fat/cierre.ts) y [cierre SQL][cierre-sql] para el retorno suspendido y el sync.
3. [Modelo de datos](modelo.svg): tablas centrales, cardinalidades y catálogos resumidos. Distingue las claves
   foráneas de las referencias lógicas. Fuente: [src/db/schema.ts](../../src/db/schema.ts).
4. [Flujo de traslado](flujo-traslado.svg): siete pasos de consola a PWA, con desvío por cama y rutas de escritura.
   Fuentes: [vistas de solicitud](../../src/pages/consola/solicitudes/), [consola de cama][cama], [FAT][fat],
   [endpoints de solicitud](../../src/pages/api/solicitudes/), [API de cama][intentos], [API de sync][sync],
   [hitos con cola][hitos] y [cierre en la PWA][cierre]. La secuencia no es un mapa institucional validado (G2).
5. Procesos BPMN: [P1, recepción y evaluación](p1-recepcion.svg), [P2, despacho y traslado](p2-despacho-traslado.svg)
   y [P3, cierre y suspensión](p3-cierre-suspension.svg). Fuentes: Informe 2, Tabla 10 y descripción de P1–P3;
   `src/lib/estados.ts`, [`cierre`](../../src/lib/fat/cierre.ts), [`sync`](../../src/pages/api/sync.ts) y
   [hitos con cola][hitos]. Son síntesis de los procesos principales; los diagramas detallados de SP 1.3, SP 2.2 y
   SP 3.1 y la validación institucional siguen pendientes.
6. Casos de uso: [coordinación](casos-uso-coordinacion.svg),
   [supervisión y administración](casos-uso-supervision.svg)
   y [PWA](casos-uso-pwa.svg). Los IDs y nombres siguen la Tabla 13 del Informe 2; los roles se contrastaron con
   [rutas protegidas](../../src/middleware.ts) y [D-15](../decisiones.md). Los casos no son una matriz de cobertura;
   las diferencias de implementación se mantienen en [la fe de erratas](../fe-de-erratas-informe-2.md).
7. [Infraestructura y despliegue](despliegue.svg): topología documentada del entorno local, GitHub, Vercel y Supabase.
   Fuentes: [despliegue](../despliegue.md), [workflow de respaldo][backup] y [vercel.json](../../vercel.json).
   No hay staging ni monitor externo configurado; el respaldo automático está deshabilitado por D-114. No se
   inspeccionaron dashboards ni credenciales.

Para actualizar un diagrama, revisa las fuentes de su entrada, conserva el `viewBox`, el texto y los títulos
accesibles, y abre el archivo en un navegador. Para revisar que sea XML bien formado, ejecuta desde la raíz:

```bash
xmllint --noout docs/diagramas/*.svg
```

[idb]: ../../src/lib/sync/adaptadores/almacen-idb.ts
[realtime]: ../../supabase/migrations/00034_bandeja_realtime.sql
[cierre-sql]: ../../supabase/migrations/00048_cierre_atencion.sql
[cama]: ../../src/pages/consola/cama/
[fat]: ../../src/pages/pwa/atenciones/%5Bid%5D.astro
[intentos]: ../../src/pages/api/intentos-cama.ts
[sync]: ../../src/pages/api/sync.ts
[hitos]: ../../src/components/pwa/FatHitosCola.tsx
[cierre]: ../../src/components/pwa/CierreAtencion.tsx
[backup]: ../../.github/workflows/backup.yml
