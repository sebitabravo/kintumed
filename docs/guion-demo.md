# KIN-047: guion de la demo de 8 minutos y dataset sintético

Piloto académico con datos exclusivamente sintéticos, sin uso clínico ni conexión al hospital. Issue #57;
las dependencias #31, #32 y #33 están cerradas. El guion está verificado contra el repositorio, no ensayado
ni grabado. D-124 descartó staging; la duración de abajo es el presupuesto, no una medición.

## Índice

1. [Guion cronometrado](#guion-cronometrado)
2. [Rutas verificadas](#rutas-verificadas)
3. [Dataset y preparación](#dataset-y-preparación)
4. [Reposición del entorno](#reposición-del-entorno)
5. [Plan B](#plan-b)
6. [Evidencia y pendientes](#evidencia-y-pendientes)

## Guion cronometrado

El equipo confirma quién presenta y en qué dispositivo. Reparto propuesto: operadora, gestor de cama y jefatura
usan perfiles de navegador separados en el equipo de proyección; la tripulación usa Chrome en un Android
físico, probado el 16-dic-2026 ([evidencia](requisitos.md#prueba-en-android-físico)). Para la práctica local se puede
usar un perfil Chrome separado con modo sin conexión. Una persona controla el reloj y comparte la ventana activa.
Gestor, tripulación y jefatura entran antes de empezar; la operadora deja abierto el login. Cortar cada bloque en su
marca, incluso si se activa el plan B.

### 00:00–01:00 · Login, bandeja y alta

- **Muestra (operadora, proyección):** inicia sesión, abre la bandeja y señala el filtro por folio o código sintético.
  En «Nueva solicitud» carga el caso vivo de la ficha de datos, registra y anota el folio que devuelve la aplicación.
- **Dice:** «Es un piloto académico. La operadora registra la solicitud con un código sintético, no con el nombre
  de un paciente. El folio permite seguir esta solicitud en la bandeja.»

### 01:00–02:00 · Evaluación y cama

- **Muestra (operadora y gestor, proyección):** abre «Evaluar la solicitud», elige «Evaluar factibilidad» y confirma.
  El gestor recarga su lista, abre el mismo folio y registra un intento «Aceptada» con cargo y servicio, sala y cama.
  Señala «Programada». No repetir en vivo los intentos rechazados del caso de prueba CP-03.
- **Dice:** «Esta clave requiere gestionar cama. El gestor registra la respuesta; la aceptación fija el destino
  y deja la solicitud programada.»

### 02:00–03:00 · Fecha y despacho

- **Muestra (operadora, proyección):** recarga el detalle del mismo folio, carga fecha y hora y pulsa «Fijar fecha».
  Selecciona el móvil de demo y asigna Tango y Charly. Pulsa «Confirmar despacho» y señala «Despachada».
- **Dice:** «La operadora fija la hora y asigna un móvil compatible y la dotación. El despacho crea la atención
  que verá la tripulación.»

### 03:00–04:00 · FAT e hitos sin señal

- **Muestra (tripulación, PWA):** recarga «Atenciones asignadas», abre la FAT nueva y verifica que tiene el caso
  correcto y que el Service Worker controla la página. Con red registra Salida y Recepción y espera que ambos
  hitos queden aceptados. Corta solo la conexión de la PWA, registra Transporte y Llegada en ese orden y señala
  el contador de pendientes.
- **Dice:** «Esta es la Ficha de Atención de Traslado. Sin señal, los hitos quedan en este dispositivo. Pendiente
  no significa que el servidor los haya recibido.»

### 04:00–05:00 · Reconexión, control y entrega

- **Muestra (tripulación, PWA):** vuelve a conectar, espera el acuse y comprueba que no quedan pendientes ni registros
  en revisión. Recarga la FAT en línea para habilitar «Control de signos» y «Entrega y receptor» si la ficha
  todavía muestra «Despachada». Registra un control con Glasgow sintético y la entrega con recinto, nombre y cargo
  sintéticos y recepción conforme. Espera que la cola quede sin pendientes ni eventos en revisión, recarga la FAT
  y comprueba «Entregada» antes de seguir.
- **Dice:** «Al volver la red vemos cuáles hitos fueron aceptados. Se registra el control de prueba y se documenta
  la entrega. No es una firma electrónica ni una validación clínica.»

### 05:00–06:00 · Regreso y cierre

- **Muestra (tripulación, PWA; operadora, proyección):** registra Regreso, En base y Disponible. Con el resumen
  completo, pulsa «Cerrar atención» y confirma. Espera «La atención está cerrada» y abre el historial desde la
  bandeja para mostrar el cierre y la liberación del móvil si están confirmados.
- **Dice:** «La entrega no cierra la atención. El móvil queda disponible con el hito correspondiente y el cierre
  se confirma cuando están los registros requeridos.»

### 06:00–07:00 · Tablero e indicadores

- **Muestra (jefatura, proyección):** abre el tablero de indicadores con el período de la semilla. Señala los grupos
  de KPI y el desglose de despacho por clave (KPI-P5); si el desglose está suprimido, muestra esa indicación.
- **Dice:** «Jefatura ve indicadores agregados. Una celda suprimida no equivale a cero. Los números salen de un
  período sintético, no miden los resultados de la unidad ni acreditan un SLA.»

### 07:00–08:00 · XLSX y auditoría de accesos

- **Muestra (jefatura, proyección):** en «Exportación», carga el período de la semilla, selecciona «XLSX agregado»
  (por defecto está marcado CSV) y pulsa «Descargar exportación». Abre `RESUMEN` y una hoja mensual en el visor.
  Si hay tiempo, recarga «Exportación» y señala el hash del nuevo registro. Abre el enlace «Auditoría» y muestra
  un inicio de sesión sintético en «Auditoría de accesos», sin desplegar detalles técnicos.
- **Dice:** «El Excel cuenta solicitudes por mes, clave, tipo de móvil, base y recinto; no enumera pacientes.
  La auditoría registra accesos. El historial del folio, en cambio, reconstruye lo que ocurrió en el traslado.»

**Total: 8 bloques de 60 segundos = 480 segundos = 8:00.**

## Rutas verificadas

Rutas contrastadas con `src/pages/` y roles con `src/middleware.ts` y las páginas. `[id]` se reemplaza por el UUID
real de la solicitud o atención, no por su folio ni por el número FAT.

| Uso | Ruta | Archivo bajo `src/pages/` |
| --- | --- | --- |
| Login | `/login` | `login.astro` |
| Bandeja | `/consola/solicitudes` | `consola/solicitudes/index.astro` |
| Alta | `/consola/solicitudes/nueva` | `consola/solicitudes/nueva.astro` |
| Evaluación, programación y despacho | `/consola/solicitudes/[id]` | `consola/solicitudes/[id].astro` |
| Lista de cama | `/consola/cama` | `consola/cama/index.astro` |
| Intentos de cama | `/consola/cama/[id]` | `consola/cama/[id].astro` |
| Atenciones de tripulación | `/pwa/atenciones` | `pwa/atenciones/index.astro` |
| FAT, hitos, entrega y cierre | `/pwa/atenciones/[id]` | `pwa/atenciones/[id].astro` |
| Otra entrada a la misma FAT | `/pwa/atencion/[id]` | `pwa/atencion/[id].astro` |
| Pantalla sin conexión cuando no hay copia | `/pwa/sin-conexion` | `pwa/sin-conexion.astro` |
| Sincronización (POST, no es una pantalla) | `/api/sync` | `api/sync.ts` |
| Resumen de cierre (GET de la FAT) | `/api/atenciones/[id]/cierre` | `api/atenciones/[id]/cierre.ts` |
| Historial del traslado | `/consola/historial/[id]` | `consola/historial/[id].astro` |
| Tablero de indicadores | `/consola/indicadores` | `consola/indicadores.astro` |
| Formulario y registro de exportación | `/consola/exportacion` | `consola/exportacion.astro` |
| Descarga XLSX (GET con `desde`, `hasta` y `formato=xlsx`) | `/api/exportacion` | `api/exportacion.ts` |
| Auditoría de accesos | `/admin/auditoria` | `admin/auditoria.astro` |
| Preparación de cuentas | `/admin/usuarios` | `admin/usuarios.astro` |
| Preparación de base y móvil | `/admin/catalogos` | `admin/catalogos.astro` |

## Dataset y preparación

`pnpm db:seed` alcanza para catálogos y casos históricos, **no para una demo de punta a punta**. La CLI solo acepta
Supabase local. No crea cuentas en Auth, no carga auditoría de accesos ni exportaciones y sus móviles están en una
base no vigente. Algunos móviles sembrados además tienen atenciones abiertas: no reusar uno para el cierre vivo.

- **Histórico:** semilla fija `20260302`, fecha base `2026-03-02T12:00:00.000Z`, 150 pacientes `PAC-1001` a `PAC-1150`,
  200 solicitudes de folio `6001` a `6200`, 80 atenciones y nueve perfiles. Incluye eventos, hitos, intentos de cama,
  controles y entregas. Las solicitudes se recibieron del `2026-01-31` al `2026-03-02`; usar ambas fechas en KPI y
  XLSX, sin filtro por clave, para no depender de la fecha de la presentación. El caso vivo tiene su propio período.
- **Forma y volumen:** `especificacion-exportacion.md` documenta la referencia de estructura y encabezados. El XLSX
  conserva la estructura mensual y los encabezados no identificables, con conteos agregados y exclusiones explícitas.
  Los 200 casos son el volumen fijo del generador; no se ha contrastado su equivalencia con el volumen de la unidad.
  No usar ni adjuntar el Excel original, datos del hospital, nombres o RUT de pacientes ni credenciales.
- **Ficha del caso vivo:** `PAC-1001`, clave `4` («Traslado a otro centro hospitalario»), vía `teléfono`, origen
  `Servicio A sintético KIN-006`, destino del catálogo `HCUM` (Hospital Clínico Universidad Mayor), ATS
  («Transporte simple»). Dejar texto opcional del alta vacío. En cama usar el mismo recinto, cargo `Jefa de turno`
  y `Medicina interna, sala 3, cama 12` (texto de `gestion-cama.spec.ts`). Al despachar, usar la fecha y hora
  local acordada para el ensayo. En la FAT cargar Glasgow `15` y, para la entrega en ese recinto, `Ana Sintética` /
  `Enfermera sintética` y marcar conforme (datos tomados de los E2E de cierre y sincronización).

### Preparar el entorno local

1. Usar solo el proyecto local `kintumed` desechable de demo. Verificar las versiones de Node.js y pnpm
   según [Entorno local](../README.md#entorno-local). Si falla `docker info`, detenerse.
   Instalar las dependencias con `pnpm install --frozen-lockfile` y verificar `pnpm exec supabase status`.
   Si el entorno está apagado, usar `KIN_INCLUDE_REALTIME=1 pnpm db:start`.
2. Consultar `pnpm exec supabase status -o json` en privado. Confirmar `DB_URL` local (PostgreSQL en
   `127.0.0.1:54322`), exportarla como `DATABASE_URL` en la terminal y correr, en orden:

   ```bash
   pnpm db:migrate
   pnpm exec supabase migration up --db-url "$DATABASE_URL"
   pnpm db:seed
   ```

   Esperar el mensaje de carga con `solicitudes: 200` y `atenciones: 80`. No guardar ni mostrar las claves.
3. Para que el servidor y el login funcionen, configurar solo en la sesión local `PUBLIC_SUPABASE_URL` con `API_URL`,
   `PUBLIC_SUPABASE_ANON_KEY` con `ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` con `SERVICE_ROLE_KEY` y un secreto propio
   `AUDIT_HMAC_KEY`, según el README. Ejecutar `E2E_PUERTO=4331 node scripts/e2e/servidor-dev.mjs` y abrir
   `http://127.0.0.1:4331` en Chrome. Es el servidor del E2E: `pnpm dev` sin esa variable no activa el Service Worker.
4. El dueño provisiona Auth según «Cuenta E2E de tripulación (local)» de `configuracion-supabase.md`: para cada
   perfil utilizado, leer primero su UUID y rol desde `public.usuario` y `public.rol`. Si no existe en Auth, crear
   con ese UUID, correo sintético confirmado y el mismo rol en `app_metadata.role`, según el procedimiento documentado.
   Usar los perfiles `Usuario sintético KIN-006` terminados en `operadora`, `gestor_cama`, `jefatura`, `admin` y
   `tripulacion`. No duplicar perfiles ni tocar las asignaciones sembradas. Para Charly seleccionar el perfil activo
   `Usuario sintético KIN-006 tripulacion 2`; no necesita iniciar sesión salvo que también opere la PWA. Tango es
   el perfil `tripulacion` aprovisionado. Probar cada login y comprobar la auditoría con jefatura.
5. Como admin, en «Catálogos», agregar en «Bases» código `KIN047`, nombre `Base sintética KIN-047`; luego en «Móviles»
   agregar número `KIN047-01`, tipo ATS, base `KIN047` y estado inicial «Disponible». Son insumos nuevos de demo,
   no filas de la semilla. Confirmar que base y móvil están vigentes. Reservar ese móvil solo para el caso vivo.
6. Antes de grabar, abrir los perfiles y rutas con red. En la PWA abrir la lista y una FAT asignada de solo lectura
   para verificar control del Service Worker y que la copia se abre en modo sin conexión. Reconectar. La FAT nueva
   se abre con red en su bloque antes de cortar la señal. Probar el visor XLSX, el rango y el respaldo sin red.

### Ensayo remoto (no disponible)

D-124 descartó staging. No hay un ensayo remoto aprobado ni se ha acreditado KIN-047; no apuntes este guion a
producción ni cargues allí el dataset. La práctica local puede preparar la presentación, pero no sustituye la
revisión de la demo que requiera el docente. Una nueva prueba remota requiere una decisión escrita, un destino
aislado autorizado y una carga sintética aprobada.

## Reposición del entorno

1. Volver a conectar la PWA, confirmar con la misma cuenta que no quedan eventos pendientes ni en revisión y cerrar
   sesión. Antes de reiniciar, guardar solo la evidencia sintética autorizada fuera del repo (sin claves ni red
   personal) y cerrar el servidor. No borrar la cola para ocultar pendientes ni editar eventos para volver atrás.
2. `pnpm db:stop` conserva el volumen; `pnpm db:seed` repone el histórico en una base compatible, pero no elimina el
   folio vivo, sus eventos, los accesos ni la exportación. No es un reinicio. Si la semilla detecta cambios en
   eventos o hitos inmutables, aborta; no ejecutar `supabase db reset` directo.
3. Para quedar en la misma línea base local, solo el dueño y con confirmación explícita del destino desechable
   `127.0.0.1:54322`: `pnpm exec supabase stop --no-backup` borra sus volúmenes. Repetir los pasos 1 a 6: migraciones,
   semilla, Auth, base/móvil y perfiles listos. Usar perfiles de navegador de demo limpios para la práctica local,
   nunca limpiar perfiles con cola pendiente. No apuntar este comando a producción ni a destinos compartidos.

## Plan B

Desde el inicio, tener el MP4 actualizado [KIN-024 v4](media/kin-024-v4-final.mp4) (115 s, con narración, subtítulos
[SRT](media/kin-024-v4.srt) y [póster](media/kin-024-v4-poster.jpg)), que cubre el flujo actual P1–P3 completo con datos
sintéticos (anti-PII, recepción, gestión de cama, despacho en consola, PWA sin red, sincronización, historial, KPIs
RNF-12, exportación XLSX y auditoría MFA). Como evidencia histórica se conserva [KIN-024 v3](media/kin-024-v3-final.mp4),
de 80 segundos, y su [póster](media/kin-024-v3-poster.jpg) (alta, despacho por API, PWA, sincronización y cierre; no
acredita el flujo actual de cama, pantalla de despacho, KPI ni XLSX). Los MP4 v1 y v2 son versiones previas.
Para los tramos no cubiertos, preparar en el ensayo capturas o clips sintéticos por bloque y el XLSX de prueba
fuera del repo. Etiquetar siempre «respaldo grabado»; si falta respaldo, explicar el paso y marcar «no demostrado».
No sumar los 80 s al guion: reproducir solo el tramo que quepa en el bloque y seguir el reloj.

- **Login, bandeja y alta.** Sin red o servicio de Auth: clip de alta. Sin filas: quitar filtros y buscar por
  código/folio; si faltan catálogos, no enviar y mostrar el clip. Sesión vencida: entrar con la operadora en
  `/login`, comprobar si el folio ya se creó antes de reintentar y usar el clip si no se recupera a tiempo.
- **Cama.** Sin red: no registrar otro intento, mostrar la captura de aceptación. Si falta el folio, recargar como
  gestor, confirmar que la operadora lo dejó en gestión de cama; si no, mostrar una captura del ensayo. Sesión
  vencida: entrar como gestor, reabrir el folio y comprobar si la aceptación ya se registró.
- **Despacho.** Sin red: mostrar clip del despacho por consola. Sin móviles o tripulantes: comprobar fecha,
  compatibilidad, vigencia, disponibilidad y dotación; si no se resuelve, mostrar el clip. Sesión vencida: volver
  con la operadora y verificar si ya quedó despachada antes de confirmar otra vez.
- **FAT e hitos sin red.** Si aparece `/pwa/sin-conexion` en vez de la FAT, reconectar y abrir la ficha con red;
  sin ficha asignada, recargar la lista y comprobar la cuenta Tango y el despacho. Si vence la sesión, recuperar
  la red y reingresar con la misma cuenta, en el mismo perfil. Si no hay copia válida, mostrar el clip sin
  afirmar que la FAT nueva quedó guardada.
- **Sincronización y entrega.** Si la red no vuelve o falla el servicio, dejar intacta la cola y mostrar el clip.
  Si hay señal, usar «Reintentar ahora» cuando se ofrezca; si faltan registros o hay eventos en revisión, no
  repetir hitos a ciegas ni anunciar que sincronizó. Con sesión vencida, reingresar con la misma cuenta;
  no cerrar sesión ni limpiar almacenamiento para forzar el envío.
- **Cierre.** Si no hay red o confirmación, mostrar el resumen y dejar claro que no se acreditó el cierre en
  servidor; usar el clip. Si faltan datos, leer «Resumen para el cierre» y no forzar el botón. Sesión vencida:
  reingresar en el mismo perfil de tripulación para comprobar el estado antes de volver a actuar.
- **Indicadores, XLSX y auditoría.** Sin red, usar capturas y XLSX ya descargado. Si no hay datos, verificar rango
  histórico y filtros; no convertir «Sin medición» ni «Suprimido» en cero. Si no hay accesos, comprobar un login
  sintético. Si vence la sesión, reingresar como jefatura; no bajar otro archivo sin revisar el registro previo.

## Evidencia y pendientes

- Fuentes del recorrido: `tests/e2e/gestion-cama.spec.ts`, `despacho-consola.spec.ts`, `pwa-kin016.spec.ts`,
  `sync-kin023.spec.ts`, `cierre.spec.ts`, `indicadores-kin026.spec.ts` y `exportacion-kin027.spec.ts`.
- Fuentes de datos: `scripts/seed/semilla.ts`, `generar-casos.ts`, `catalogos.ts`, `catalogos-base.ts`,
  `persistencia.ts` y `entorno.ts`; especificación del Excel: `docs/especificacion-exportacion.md`.
- Pendiente del equipo: contrastar el volumen con la especificación de la unidad sin pedir sus filas y cotejar
  los escenarios del plan de respaldo del Informe 1. No se verificó ese plan en el repositorio.
- Pendiente de ensayo y revisión docente: registrar fecha, commit, origen autorizado, dispositivo y navegador,
  responsables, folio/FAT, tiempos por bloque, resultado real de sincronización y cierre, XLSX y ubicación de la
  grabación. D-124 descartó staging; no sustituirlo por producción. No usar el video histórico como ensayo de
  KIN-047 ni dar por medido el tiempo de respuesta.
