# Guía de incorporación al proyecto

Esta guía ayuda a empezar con Kintumed sin confundir lo diseñado con lo construido. El software
es el desarrollo final del proyecto; la primera puesta en marcha es un piloto académico con datos
sintéticos. No es una aplicación clínica ni está conectada al HHHA. El aviso no clínico RF-21 se
muestra en la interfaz y su texto no se cambia.

## Qué es Kintumed

El problema de negocio es coordinar y dejar trazabilidad de solicitudes de traslado de pacientes.
El modelo documentado distingue dos conceptos:

- **Solicitud de traslado:** representa la necesidad de coordinar un traslado y sus decisiones.
- **FAT (Ficha de Atención de Traslado):** representa la ejecución operativa de un traslado y sus
  hitos. En el modelo es una atención asociada a la solicitud; no es una segunda solicitud ni una
  copia de sus datos.

El diseño documenta una solicitud relacionada con cero o una atención. Una reprogramación crea una
nueva solicitud vinculada a su origen y conserva el historial. Los eventos se plantean como un
registro append-only: se agregan hechos, no se reescribe la historia. El diseño genera el UUID del
evento en el dispositivo y distingue cuándo ocurrió de cuándo lo recibió el servidor. Los nueve
hitos de la FAT y los estados descritos en `docs/modelo.md` son requisitos de diseño, no
comportamiento disponible hoy.

### Ejemplo sintético

Una solicitud de ejemplo podría usar el código ficticio `PAC-0001`; no se debe añadir nombre, RUT
ni otro dato real. En el flujo propuesto, la solicitud registra la necesidad; si el proceso la
lleva a una ejecución, la FAT reúne sus hitos; cada acción deja un evento que permite reconstruir
la historia. Este ejemplo explica el modelo, no describe una pantalla o flujo ya implementado.

## Estado real: scaffold frente a producto

Hoy existe la base técnica Astro/Preact/TypeScript, estilos, pruebas, CI y el aviso no clínico. La
página inicial (`src/pages/index.astro`) es una pantalla de bienvenida. También existen layouts
para consola y PWA y una fuente única del aviso en `src/lib/aviso.ts`.

Todavía no están implementados la máquina de estados, el esquema de datos, autenticación, roles,
solicitudes, FAT, sincronización ni exportación. `src/db/schema.ts` está vacío salvo por su
exportación; `src/lib/estados.ts` todavía no existe; las carpetas de acciones, API y pantallas de
producto son placeholders. Por tanto, un build correcto no prueba el flujo de negocio ni aptitud
clínica.

Los requisitos funcionales y no funcionales completos están en el Informe 2, no transcritos en
`docs/requisitos.md`. Ese documento es un mapa parcial de trazabilidad a issues; no completes sus
TODOs inventando texto o identificadores.

## Personas, responsabilidades y decisiones abiertas

El modelo enumera Operadora, Gestor de cama, Tripulación, Jefatura y Administrador, además del
evaluador académico cuando corresponda. La matriz de permisos por rol y tabla se referencia en
el Informe 2 y se implementa en KIN-004; no está definida aquí. No deduzcas permisos ni asignes
responsabilidades clínicas a partir del nombre de un rol.

Varias decisiones siguen siendo humanas: el alcance de las 29 tablas y el procedimiento local de
migraciones de KIN-002; la validación de la licencia Apache-2.0 (KIN-000, D-16); el alcance
RFC-001 (KIN-041); el significado de las claves 8 y 11 (KIN-042); la autorización institucional G0
(KIN-043); y la política final de logout offline (KIN-044). Para KIN-044, Sebastián coordina la
decisión del equipo. La política provisional exige informar cuántos eventos no se han sincronizado y
pedir una acción explícita antes del logout; nunca se descarta la cola en silencio. La política final
sigue pendiente.

El mapa de proceso de G2 todavía es un TODO en `docs/modelo.md`; no está validado. Los seis ADR
registran decisiones de arquitectura, no validan por sí mismos el proceso hospitalario. Tampoco
existe autorización para conectarse a sistemas del hospital o usar datos reales.

## Dónde trabajar

| Área | Ubicación | Estado/propósito |
|---|---|---|
| Páginas | `src/pages/` | Astro; hoy solo está la página inicial y un placeholder de API. |
| Dominio | `src/lib/` | Reglas puras previstas; evita imports de frameworks/adaptadores según D-07. |
| UI | `src/components/` | Consola, PWA y componentes comunes; el aviso vive en `ui/`. |
| Acciones | `src/actions/` | Puerto de entrada previsto; placeholder actualmente. |
| Persistencia | `src/db/schema.ts` | Fuente prevista del esquema; todavía vacía. |
| Migraciones | `drizzle/`, `supabase/migrations/` | Vacías; no ejecutes comandos de BD para este scaffold. |
| Requisitos y modelo | `docs/requisitos.md`, `docs/modelo.md` | Mapa parcial; diseño pendiente de implementar. |
| Decisiones | `docs/decisiones.md`, `docs/adr/` | Decisiones, límites y pendientes humanos. |

## Preparar el entorno y elegir un primer issue

1. Usa Node dentro del rango declarado en `package.json` (`>=22.22.3 <23`) y pnpm fijado allí
   (`12.5.1`). El lockfile es `pnpm-lock.yaml`; no cambies de gestor ni versiones por conveniencia.
2. Instala dependencias y ejecuta la página local:

   ```bash
   pnpm install
   pnpm dev
   ```

   La dirección local es `http://localhost:4321`. Espera la página de bienvenida con el aviso
   no clínico, no una consola funcional. El scaffold no requiere iniciar Supabase o Docker. No
   copies secretos ni inventes valores de `.env`; consulta el issue antes de necesitar variables.
3. Antes de elegir trabajo, lee `AGENTS.md` y el issue completo. Toma el issue de menor ola cuyo
   banner indique `SIN BLOQUEOS` y cuyas dependencias estén cerradas. Si requiere decisión humana,
   detente y consulta al responsable; no desbloquees el issue por interpretación propia.
4. Trabaja una issue por rama `feat/<nombre>` o `fix/<nombre>` creada desde `develop`. Mantén el
   alcance del issue, usa fixtures exclusivamente sintéticos y no añadas servicios ni credenciales.
5. Antes de entregar, corre los cuatro checks locales:

   ```bash
   pnpm lint
   pnpm test
   pnpm check
   pnpm build
   ```

   Revisa también `git diff --check` y que no haya secretos ni datos reales en el cambio. Usa
   Conventional Commits en inglés y abre un PR hacia `develop` con la plantilla del repositorio.
   No hagas push directo a ramas protegidas ni merge de tu propio PR.

## Nota sobre migraciones

El flujo de migraciones aún debe resolverse y verificarse en KIN-002/KIN-004. `out: "./drizzle"`
configura la carpeta de salida de Drizzle; por sí solo no aplica ni coordina otra carpeta o historial.
Drizzle documenta que `generate` crea migraciones desde el esquema y que
`migrate` las aplica y registra en su propio historial. Supabase documenta su flujo local a partir
de `supabase/migrations/`. Como el proyecto mantiene ambas rutas, hace falta acordar y probar el
orden y un único procedimiento reproducible antes de ejecutar migraciones; no improvises un orden,
no uses la base remota y no cambies D-04 desde esta guía.

Fuentes oficiales consultadas:

- [Drizzle Kit `generate`](https://orm.drizzle.team/docs/drizzle-kit-generate)
- [Drizzle Kit `migrate`](https://orm.drizzle.team/docs/drizzle-kit-migrate)
- [Flujo de desarrollo local de Supabase](https://supabase.com/docs/guides/local-development/cli-workflows)

## Referencias del repositorio

- [Modelo de datos y mapa G2](modelo.md)
- [Requisitos y trazabilidad](requisitos.md)
- [Decisiones y aclaraciones pendientes](decisiones.md)
- [Despliegue (pasos previstos, no verificados)](despliegue.md)
- [AGENTS.md](../AGENTS.md)
