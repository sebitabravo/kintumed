# Modelo de datos

Resumen del modelo para referenciarlo desde los issues. Fuente: Informe 2 y prompt de montaje (§3). El detalle de las 29 tablas no se copia aquí: `src/db/schema.ts` es la única fuente de verdad del esquema y KIN-002 cubre las 29 tablas (ver `docs/decisiones.md`).

## Agregados: solicitud_traslado y atencion_traslado

- `solicitud_traslado`: la necesidad. Unos 9 estados, desde Registrada hasta Cerrada, con Suspendida y Rechazada. Las transiciones las decide una sola máquina de estados (`src/lib/estados.ts`).
- `atencion_traslado`: la ejecución (la FAT). Tiene 9 hitos: despacho, salida, recepción, traslado, llegada, entrega, regreso, en_base y disponible.
- Relación 1 a 0-1 entre solicitud y atención. La FAT referencia la solicitud y no copia sus campos (RF-39).
- Una reprogramación crea una solicitud nueva, vinculada por `solicitud_origen_id`. El historial no se borra.

## Historial de eventos (evento)

- `evento` admite lectura e inserción según rol. Un trigger de `00005` rechaza `UPDATE` y `DELETE`
  de cualquier rol y audita el intento. `00006` abre el camino de `authenticated` hasta ese trigger:
  el trigger es la única barrera para modificar eventos; desde `00009` solo llega quien tiene rol activo (D-18).
  `00007` rechaza `TRUNCATE` con `42501`, sin auditoría.
- La auditoría del trigger usa `auth.uid()` como `usuario_id`. Si el JWT trae un `sub` sin fila en `usuario`, la
  FK falla (23503) y la sentencia completa se rechaza: no se aplica la mutación ni queda auditoría.
- El UUID lo genera el dispositivo.
- Dos marcas de tiempo: `ocurrido_en` (dispositivo) y `recibido_en` (servidor).

## Catálogos

Administrables en base de datos, sin cambiar código: claves de traslado 4, 6, 15 y 16, recintos, tipos de móvil (ATS, BAS, AVA), motivos y requerimientos. El significado de las claves 8 y 11 está pendiente (KIN-042) y no se inventa.

Los carga `supabase/migrations/00010_catalogos_base.sql`: filas canónicas en una migración versionada e
idempotente, como `rol` en la `00001` pero con `ON CONFLICT (id) DO UPDATE` en vez de `DO NOTHING`, porque así
la carga además repara bases que ya tenían otras filas en esos ids. `scripts/seed/catalogos-base.ts` es la
fuente de verdad de esas mismas filas: el test unitario comprueba que la migración lleve sus literales sin
necesitar Docker, y `tests/integration/catalogos-base.test.ts` las compara fila a fila contra la base real. El
seed de demostración solo rellena un catálogo base que falte: nunca lo sobrescribe.

El contenido es sintético (D-11): el Excel de la unidad no está en el repo y sus filas no se versionan. Lo único
que no es sintético son los números de clave y los significados que el repo ya documenta: 4 = evaluación de
cama (fig. 17 del Informe 2, CU-05), 6 = registro de solicitud (CP-01) y 16 = suspensión (CU-09, RF-42). La clave
15 se carga con `vigente = false` porque su significado no está documentado en ninguna parte.

## Roles y políticas de acceso (RBAC + RLS)

- Supabase concede `TRUNCATE`, `REFERENCES` y `TRIGGER` a `anon` y `authenticated` por defecto. `00008` los revoca:
  TRUNCATE no pasa por RLS y vaciaría `auditoria_acceso`.

- Dos defensas de autorización: RBAC en el middleware y RLS en PostgreSQL. Se prueban por separado.
- Roles de aplicación: `operadora`, `gestor_cama`, `tripulacion`, `jefatura`, `admin` y `auditor`.
  `auditor` hereda los permisos de solo lectura de Jefatura, incluida `auditoria_acceso` (D-15).
- `rol_actual()` resuelve `usuario.rol_id → rol.codigo` para `auth.uid()` y solo devuelve el rol si la
  cuenta está activa. Es `SECURITY DEFINER` con `search_path` fijado para evitar recursión al consultar
  tablas protegidas por RLS.
- Las 29 tablas de `public` tienen RLS habilitado y forzado; `supabase/migrations/00001` a `00003`
  dejan 80 políticas. Estas filtran filas según rol y ámbito: tripulación ve y actualiza solo atenciones
  asignadas, y sus inserciones deben corresponder a esas atenciones.
- `rol` sigue la fila «usuario, rol» de la Tabla 20, no la de catálogos: Operadora, Gestor de cama y
  Tripulación leen solo su propio rol; Jefatura, admin y `auditor` leen todos; `admin` modifica.
- `usuario` no admite `DELETE` para ningún rol: la baja es lógica con `activo` (Tabla 59).
- Las cuentas de aplicación comparten el rol PostgreSQL `authenticated`; el rol de aplicación se
  obtiene de `usuario`, no de un rol PostgreSQL distinto por perfil. Los privilegios de tabla permiten
  llegar a RLS y las políticas implementan la matriz. Restricciones adicionales: `solicitud_traslado`
  solo admite `UPDATE` de `estado`; en `atencion_traslado` la tripulación solo actualiza `estado`,
  `observaciones_traslado` y `cerrada_en` (folio FAT, móvil y despachador se fijan al despachar); cliente no
  escribe en `auditoria_acceso`; y `evento` no admite `UPDATE` ni `DELETE`.
- En la Tabla 20, Operadora lee y crea solicitudes, actualiza su estado y crea despachos; Gestor de cama
  lee y registra intentos; Tripulación lee y actualiza atenciones asignadas, registra sus propios
  eventos y crea hitos en esas atenciones. Jefatura y `auditor` leen las tablas operativas y la
  auditoría, sin escrituras. `admin` lee y administra catálogos y usuarios, no escrituras operativas.
- Las seis tablas sin fila propia en la Tabla 20 reciben solo lectura derivada: `paciente` y
  `solicitud_requerimiento` siguen la visibilidad de la solicitud; `dispositivo` queda acotado al
  usuario propio para roles operativos y a supervisión/admin; `tripulante_atencion` y
  `documento_atencion` siguen el ámbito de atención; `exportacion_estadistica` queda para Jefatura,
  admin y auditor. No se les conceden escrituras.
- `pnpm test:integration` reúne la prueba de esquema en un contenedor PostgreSQL descartable y las
  pruebas RLS contra la base local de Supabase; requiere Docker y Supabase local. `pnpm test`
  selecciona solo el proyecto unitario (`src/**/*.test.ts`) y es el comando de CI. La separación no
  cambia el alcance de CI de KIN-013 (EC-08).

## Minimización de datos

El paciente existe solo como código sintético (`es_sintetico = true`). Nombre y RUT no existen en el esquema.

## Mapa del proceso

# TODO (gate G2)
Pendiente de incorporar el mapa del proceso validado con los participantes.
