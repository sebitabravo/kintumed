# Diagramas del sistema

Los SVG se editan a mano, con valores fijos de [DESIGN.md](../../DESIGN.md). Se pueden abrir en el navegador y el
texto es seleccionable al abrir el archivo. Las etiquetas, flechas y tipos de línea no dependen del color.

1. [Componentes](componentes.svg): navegador, consola, PWA, SSR, puertos de entrada, base, Auth, Realtime y cron.
   Fuentes: [astro.config.mjs](../../astro.config.mjs), [src/middleware.ts](../../src/middleware.ts),
   [src/pages/api/](../../src/pages/api/), [src/actions/](../../src/actions/), [vercel.json](../../vercel.json),
   [bandeja y suscripción](../../src/components/consola/bandeja/BandejaSolicitudes.tsx), [adaptador IndexedDB][idb]
   y [publicación Realtime][realtime]. Vercel es el destino previsto: pendiente de KIN-034.
2. [Estados](estados.svg): las nueve fases de la solicitud y las cuatro de la atención, con guardas y reprogramación.
   Fuentes: [src/db/enums.ts](../../src/db/enums.ts), [src/lib/estados.ts](../../src/lib/estados.ts),
   [completitud de cierre](../../src/lib/fat/cierre.ts) y [cierre SQL][cierre-sql] para el retorno suspendido y el sync.
3. [Modelo de datos](modelo.svg): tablas centrales, cardinalidades y catálogos resumidos. Distingue las claves
   foráneas de las referencias lógicas. Fuente: [src/db/schema.ts](../../src/db/schema.ts).
4. [Flujo de traslado](flujo-traslado.svg): siete pasos de consola a PWA, con desvío por cama y rutas de escritura.
   Fuentes: [vistas de solicitud](../../src/pages/consola/solicitudes/), [consola de cama][cama], [FAT][fat],
   [endpoints de solicitud](../../src/pages/api/solicitudes/), [API de cama][intentos], [API de sync][sync],
   [hitos con cola][hitos] y [cierre en la PWA][cierre]. La secuencia no es un mapa institucional validado (G2).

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
