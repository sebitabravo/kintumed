---
name: pwa-offline-sync
description: Úsala al tocar la PWA de la tripulación en kintumed: Service Worker, manifiesto, cola local en IndexedDB, POST /api/sync y estados de sincronización (KIN-016, 017, 018, 023, 044). Describe la especificación del Informe 2, no la API de las librerías.
metadata:
  author: kintumed
  version: "1.0.0"
  source: "Informe 2 (Tablas 1, 21, 33, 37 y 40; §2.1.2 y §2.1.6), ADR-0001, DESIGN.md (cola offline y sesión), issues KIN-016, 017, 018, 023 y 044."
---

# PWA offline-first y sincronización

**Estado en origin/develop (2026-10-24):** no existen `/api/sync`, `src/lib/sync*`, `@vite-pwa/astro`, `idb` ni pruebas con `setOffline`. `src/pages/pwa/index.astro` es un placeholder. KIN-016, 017, 018 y 023 siguen abiertas; KIN-044 requiere decisión humana. Esta skill fija la especificación antes de escribir código.

Las referencias «Informe 2» apuntan al documento del proyecto, que vive fuera del repo.

Antes de tocar código:
1. Lee el banner de cada issue. Si dice BLOQUEADA, verifica con `gh issue view <n> --repo sebitabravo/kintumed` que todas las dependencias estén cerradas. Si no lo están, detente y avisa.
2. Carga `zod` (esquemas en el borde), `supabase-auth-ssr` (sesión expirada, RLS) y `playwright-kintumed` (pruebas sin conexión).

## Decisiones fijas (no reabrir)
- Cliente: PWA en Android con Chrome. Sin app nativa ni React Native. iOS queda fuera del piloto (ADR-0001; Informe 2 §2.1.2).
- Offline-first: el dispositivo escribe primero; la red es una mejora, no una condición (Informe 2 §2.1.6).
- Eventos append-only con UUID generado en el dispositivo. No se editan ni se borran eventos (ADR-0004; RNF-13, RNF-14 y RNF-15).
- Librerías elegidas por el Informe 2: `@vite-pwa/astro` (Workbox) e `idb`. No están instaladas. Antes de instalarlas: issue (AGENTS.md) y verificación de compatibilidad con Astro 7.3.5. La documentación de `@vite-pwa` consultada no declara las versiones de Astro soportadas.

## Service Worker y manifiesto (KIN-016)
- Precachea el shell: layout, JS y CSS. Presupuesto de carga inicial: 300 kB comprimidos; después, caché (Informe 2 Tabla 21).
- KIN-016 exige que la ficha FAT `/pwa/atencion/<id>` abra sin red desde caché y que la navegación offline no caiga al home.
- Qué datos se cachean y por cuánto tiempo no está definido en el Informe 2 ni en los issues. Propuesta de diseño, pendiente de confirmación del dueño: en el piloto la ficha guarda solo datos sintéticos (ya obligatorio), no se cachean respuestas de `/api/*` y la cola de eventos vive en IndexedDB.
- Íconos propios: PNG de 192 y 512 px, con `purpose: 'any'` y `purpose: 'maskable'` por separado (documentación de `@vite-pwa`). Nada de data-URL provisionales.
- Si se usa el generador de assets de `@vite-pwa`, `virtual:pwa-assets/head` inyecta íconos y `theme-color` en el layout. Quita antes los `link rel="icon"` y `theme-color` existentes.

## Cola local (KIN-017)
- Cada evento se crea en el cliente con `id` UUID y hora del dispositivo. Solo inserciones.
- La cola siempre visible: contador de pendientes en la PWA. Textos exactos de DESIGN.md: `pendiente de sincronizar`, `sincronizado` (solo cuando el servidor acepta) y `en revisión` (mismo UUID con contenido distinto). Nunca descartes un evento en silencio.
- Capacidad: más de 8 h sin conexión (Informe 2 Tabla 40).
- Reintentos con espera exponencial. Disparadores: evento `online`, reabrir la app y un temporizador. Background Sync solo como mejora cuando el navegador lo soporta (Informe 2 Tabla 21).
- Archivos previstos por el issue: `src/lib/sync.ts` y `src/components/pwa/sync/`.

## Endpoint /api/sync (KIN-018)
- Lote de hasta 50 eventos (Informe 2 Tabla 21).
- Lote inválido: cero efectos parciales. Validación con Zod en el borde y una sola transacción.
- Idempotencia por UUID:
  - mismo UUID y mismo contenido: no duplica (responde «duplicado»);
  - mismo UUID y contenido distinto: va a revisión, no sobrescribe.
- Sesión expirada: el cliente retiene la cola y reintenta tras reautenticar.
- Endpoint delgado en `src/pages/api/sync.ts`; la lógica en `src/lib/sync.ts`. KIN-018 pide que la misma máquina de estados se invoque desde Astro Actions y desde el endpoint (guía §3.3, regla 4). Hoy no hay `defineAction` en `origin/develop`: decisión pendiente, ver `astro-framework`. No dupliques transiciones.
- Autorización: rol validado en el servidor con RLS y middleware (ADR-0005). Nunca confíes en el rol que envía el cliente.

## Logout con pendientes (KIN-044)
- La política final es una decisión humana pendiente. No la ejecutes ni la asumas.
- Política provisional, y solo esa: avisar cuántos eventos quedan sin sincronizar y exigir una acción explícita antes de cerrar sesión. Nunca borrar la cola en silencio.
- Cerrar sesión usa la confirmación de dos botones de DESIGN.md (D-27).

## Pruebas
- Casos mínimos (KIN-023): desconexión, commit con respuesta perdida, replay exacto, UUID divergente y eventos fuera de orden.
- Criterios: 0 duplicados; 100 % sincronizado en ≤ 60 s tras reconectar (KPI-S4, SLA-02).
- Informe 2 Tabla 33: CP-08 (sin conexión: 3 hitos, 2 controles y la entrega) y CP-09 (lote repetido: todo «duplicado», sin filas nuevas).
- Ojo: KIN-023 cita CP-06 y CP-07. En la Tabla 33 del Informe 2 esos IDs son transición de estados y rango de Glasgow. Aclarar con el dueño antes de cerrar la issue.
- Pruebas de navegador: `playwright-kintumed`. Carga sobre el endpoint con k6 cuando exista KIN-031.
- Solo datos sintéticos (AGENTS.md).

## Límites
- Piloto solo Android/Chrome.
- Sin integración con HIS, GPS ni firma electrónica (fuera de alcance de KIN-016).
