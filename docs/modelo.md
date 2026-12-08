# Modelo de datos

Resumen del modelo para referenciarlo desde los issues. Fuente: Informe 2 y prompt de montaje (§3). El detalle del modelo lógico no se copia aquí: `src/db/schema.ts` es la única fuente de verdad e incluye tablas técnicas como `bloqueo_login`, fuera del modelo lógico cubierto por KIN-002 (ver `docs/decisiones.md`).

## Diagramas derivados del código

- [Componentes](diagramas/componentes.svg): consola, PWA, SSR, puertos de entrada y servicios de Supabase.
- [Estados](diagramas/estados.svg): transiciones y guardas de la solicitud y la atención.
- [Modelo de datos](diagramas/modelo.svg): tablas y cardinalidades, con catálogos resumidos.
- [Flujo de traslado](diagramas/flujo-traslado.svg): pasos operativos y rutas de la consola y la PWA.

El [índice de diagramas](diagramas/README.md) enlaza los archivos fuente de cada uno.

## Agregados: solicitud_traslado y atencion_traslado

- `solicitud_traslado`: la necesidad. Nueve estados, desde Registrada hasta Cerrada, con Suspendida y Rechazada.
  Las transiciones de dominio se definen en `src/lib/estados.ts`.
- `atencion_traslado`: la ejecución (la FAT). Tiene 9 hitos: despacho, salida, recepción, transporte, llegada,
  entrega, regreso, en_base y disponible.
- Relación 1 a 0-1 entre solicitud y atención. La FAT referencia la solicitud y no copia sus campos (RF-39).
- Una reprogramación crea una solicitud nueva, vinculada por `solicitud_origen_id`. El historial no se borra.
- El alta (RF-01/RF-02/RF-29, CU-02; RF-03 no aplica, D-46) entra por `public.registrar_solicitud` (`00021`, D-44): revalida rol,
  clave vigente y código sintético, resuelve o crea el paciente y escribe la solicitud y su evento `registrar` en la
  misma transacción. El `folio` es correlativo desde 10001 (`drizzle/0009`, D-43) y `via_ingreso` es catálogo base (`00020`).
  `00072` agrega al alta el cargo sintético de quien solicita y los días de espera del traslado, ambos opcionales.
  `00073`–`00074` agregan y corrigen la captura opcional de edad y previsión sintéticas. Conserva las huellas de las
  altas anteriores; los datos nuevos se incorporan a la huella para detectar cambios en un reintento con el mismo
  UUID. El cargo pasa el filtro de datos identificatorios de D-42; no se admite información real de pacientes.
  `drizzle/0026` añade `registro_diferido` como marca de origen en papel; `00075` amplía la RPC y el evento de alta
  conserva la marca. Solo se incorpora a la huella cuando es verdadera (D-137). La hora de recepción corresponde a la
  digitalización.

## Historial de eventos (evento)

- La lectura de `evento` sigue la política `evento_select` de `00009`: operadora, gestor de cama,
  jefatura, admin y auditor leen eventos; tripulación lee solo los propios. Auditor mantiene solo
  lectura en todas las tablas (D-15). KIN-012 consulta los eventos de la solicitud y su atención para
  los cinco roles de consola; la página no reemplaza la autorización RLS. La inserción directa del
  cliente está revocada por `00027`; las acciones del servidor escriben el evento dentro de su transacción.
- Los triggers `evento_rechazar_update` y `evento_rechazar_delete` (`00005`) impiden modificar o borrar
  eventos y auditan el intento. `00006` permite que el rol `authenticated` llegue a esos triggers;
  `00009` limita el acceso al rol de aplicación activo (D-18). `00007` rechaza `TRUNCATE` con `42501`,
  sin auditoría.
- La auditoría del trigger usa `auth.uid()` como `usuario_id`. Si el JWT trae un `sub` sin fila en `usuario`, la
  FK falla (23503) y la sentencia completa se rechaza: no se aplica la mutación ni queda auditoría.
- Para hitos de KIN-015, el dispositivo genera `hito_atencion.id`; el servidor genera el UUID de `evento`
  mediante trigger. Los eventos de checklist también reciben UUID del servidor (`00039`, D-83).
- Dos marcas de tiempo: `ocurrido_en` (instante de ocurrencia) y `recibido_en` (recepción en servidor).
  En hitos la primera la aporta el dispositivo; en checklists ambas son del servidor.
- La vista `/consola/historial/[id]` presenta a operadora, gestor de cama, jefatura, admin y auditor
  eventos de la solicitud y de su `atencion_traslado`, ordenados por `ocurrido_en`, `recibido_en` e `id`.
- La vista es de solo lectura. No expone `datos` crudo ni observaciones libres; si `usuario_select`
  oculta el nombre de un actor, muestra el `actor_id` persistido (D-72).
- El estado reconstruido se compara con `solicitud_traslado.estado`; una diferencia se presenta como
  error de integridad. La inmutabilidad sigue garantizada por los triggers existentes.

## Catálogos

| Catálogo | Fuente |
| --- | --- |
| Claves 4, 6, 15 y 16; recintos; tipos de móvil ATS/BAS/AVA | Anexo E del Informe 2 (Tabla 79). |
| Los 9 hitos, Tango/Charly y la FAT | Anexo E del Informe 2 (Tabla 79). |
| Claves 8 y 11, «S.T» y `7/1` | No figuran en los informes; pendientes de confirmación con la unidad (KIN-042). |
| Expansión de CAT | El Informe 2 consigna la sigla, no su nombre completo; pendiente de la unidad (KIN-042). |

- `clave_traslado`: 4 «Traslado a otro centro hospitalario» (destino, requiere cama), 6 «Traslado a domicilio»
  y 15 «Otros trámites» (destinos, sin cama), y 16 «Traslado no realizado o suspendido» (resultado, sin cama),
  todas vigentes.
  La 11 conserva su vigencia (D-120) porque la planilla la usa, pero su descripción es provisoria (KIN-042).
  Las claves 3, 5 y 8 siguen con esa misma descripción provisoria e inactivas, fuera del alta. `7/1` no se carga
  ni se reduce a 7: el id es `smallint` (Tabla 63).
- `tipo_movil`: ATS (Transporte simple), BAS (Básico) y AVA (Avanzado), según la Tabla 67; AEM (Aeromédico)
  corresponde a AEROTAC en la planilla. AVIÓN es una modalidad de AEM, no un tipo distinto. AEM tiene nivel 4,
  por encima de AVA (3), y dotación mínima 2 como valor del producto, no como exigencia legal. Ver las
  [fuentes públicas](digitacion-unidad.md#fuentes-públicas-para-los-tipos-de-móvil).
- `base`: códigos 3, 9, 13, 15, 18, 20 y ASA; los siete los carga `00018` y todos están inactivos. Como el Informe no define nombres, el nombre técnico usa el código y no representa una denominación oficial.
- `recinto`: HHHA (Hospital Dr. Hernán Henríquez Aravena, `hospital_red`), HCUM (Hospital Clínico Universidad Mayor, `clinica`), CAT (`Sin nombre en Informe 2 (sigla CAT)`, `otro`), CONAC (Corporación Nacional del Cáncer, `otro`), DIALISIS (Centros de diálisis, `dialisis`) y DOMICILIO (Domicilio, `domicilio`). La comuna es nula en todos los registros.
- `via_ingreso`: «correo», «teléfono» y «presencial» (ids 9001–9003), catálogo base desde `00020` (KIN-007); el
  formulario de alta (RF-02) lo ofrece sin depender de la semilla.
- Motivos de suspensión: Tabla 70 (cupo, clínico, administrativo, paciente, móvil). La traducción del vocabulario
  de la planilla es documental; ver el [vocabulario](digitacion-unidad.md#vocabulario-de-la-planilla-y-catálogos).
- Requerimientos: checklist operativo de «Requerimientos» en la Solicitud de Traslado, la Hoja de Registro de la
  operadora y la FAT (plantillas en blanco; Informe 1, Anexo E, Tabla 28; Informe 2, Tabla 71): posicion (Camilla,
  Sentado); dispositivo (Inmovilización, BIC, Incubadora, Oxígeno, CVC, TET, Vía venosa, SNY, SNG, Sonda Foley,
  Contención); condicion (Aislamiento, No vidente, Hipoacúsico, Obeso, Postrado). Los códigos usan sigla cuando la
  fuente la define; la clasificación por categoría es del orquestador y el owner puede ajustarla con una migración
  nueva. «No indicados», «Otros» y «S.T» no se cargan.

Los catálogos base los cargan `supabase/migrations/00018_catalogos_base.sql` (seis) y
`00020_via_ingreso_catalogo.sql` (`via_ingreso`, KIN-007): filas canónicas en migraciones versionadas e idempotentes.
`00058_catalogos_digitacion.sql` actualiza la vigencia de la 11 e incorpora las claves provisorias de D-120.
`00059_tipo_movil_aeromedico.sql` instala AEM después de que Drizzle habilita el nivel 4.
`00060_clave_traslado_descripciones.sql` corrige solo las descripciones de 11 y 16.
`scripts/seed/catalogos-base.ts` refleja el resultado. El test unitario contrasta los literales con las migraciones
sin Docker y `tests/integration/catalogos-base.test.ts` compara las filas con la base real. El seed de demostración
solo rellena filas faltantes: nunca sobrescribe las existentes. La flota y las solicitudes sintéticas siguen
usando únicamente ATS, BAS y AVA.

## FAT, hitos y checklists (KIN-015)

Las tablas nuevas están en `src/db/schema.ts` y `drizzle/0015_wild_shooting_star.sql`;
las policies, catálogos y triggers están en `supabase/migrations/00039_fat_hitos_checklists.sql`.
El estado de confirmación de cada decisión se registra por separado en D-73 a D-89;
este apartado describe el comportamiento implementado, no una aprobación de los puntos pendientes.

| Tabla | Clave primaria | Contenido |
|---|---|---|
| `preparacion_tipo` | `id` (`smallint`) | `codigo`, `nombre`, `vigente` (default `true`). |
| `preparacion_atencion` | `(atencion_id, preparacion_tipo_id)` | Marcas de preparación por atención. |

- `preparacion_tipo.codigo` y `nombre` son únicos; sus largos máximos son 15 y 60.
  El catálogo RF-10 tiene once ítems de «Aseo y Seguridad», sin Camilla ni Sentado:
  estos siguen en `requerimiento` de la solicitud (D-77/D-78).
- `preparacion_atencion.atencion_id` referencia `atencion_traslado.id` y
  `preparacion_tipo_id` referencia `preparacion_tipo.id`. La PK compuesta evita
  marcas repetidas y hay un índice que encabeza la segunda FK.
- `documento_atencion` conserva su PK por atención/tipo; `documento_tipo` contiene
  dieciséis ítems RF-32, sin «Otros». No tiene columna `vigente`: solo el nuevo
  catálogo de preparación la tiene (D-79). Ambos catálogos se cargan en `00039`
  con `ON CONFLICT (id) DO NOTHING`, no como ampliación de la semilla de demo.
- Tripulación asignada puede marcar y desmarcar ambos checklists mediante INSERT/DELETE
  con RLS; UPDATE no está concedido. Los triggers rechazan la atención cerrada.
  Las tablas nuevas tienen RLS habilitado; el catálogo admite lectura a roles activos
  y las marcas siguen el ámbito de la atención (D-80).

### Trigger de hito: `hito_atencion_registrar`

`BEFORE INSERT` sobre `hito_atencion`, con función homónima `SECURITY DEFINER` y
`search_path = ''`. Sin `auth.uid()` deja pasar una carga privilegiada, que aporta
su `evento_id`. Con identidad de aplicación, el despacho de operadora conserva
la exención de `despachar_solicitud` (D-67); después se exige tripulación asignada,
antes de validar reglas de negocio. Tripulación no tiene esa exención de despacho.

Bloquea primero atención y luego solicitud si cambia de estado. Rechaza atención
cerrada y atención/tipo repetido. Rechaza orden distinto de `max(tipo_hito.orden) + 1`,
salvo el regreso D-93 para una solicitud suspendida con atención `despachada` o
`en_curso`, que admite solo la secuencia `regreso`, `en_base`, `disponible`.
El UUID del hito viene del dispositivo; el trigger reemplaza `evento_id` con un
UUID de servidor e inserta `hito_<codigo>`, agregado `atencion`, actor `auth.uid()`
y origen `pwa`. `ocurrido_en` viene del dispositivo y `recibido_en` del servidor.

`salida` cambia atención y solicitud de `despachada` a `en_curso`; `entrega`, de
`en_curso` a `entregada`. Los demás hitos no cambian estado; `disponible` libera el
móvil (`movil.estado = 'disponible'`, evento `liberar_movil`) y, si la solicitud está
suspendida, cierra la atención (D-93, D-106). El trigger existente `validar_transicion_solicitud`
(`00026`) es el único escritor del evento de la solicitud, con origen `web` y
horas de servidor: `00039` no duplica ese evento. Cualquier error revierte el hito,
sus eventos y los cambios de estado juntos (D-74/D-75/D-76/D-83).

### Cierre de la atención (KIN-025, CU-21, CU-23)

El cierre es un evento de sync `cerrar_atencion` (sin datos) que la tripulación encola desde la PWA (RF-38).
`sincronizar_eventos` lo acepta solo con la atención `entregada` y el hito `disponible` ya registrado. La completitud la
calcula `atencion_faltantes_cierre` (D-106): los 9 hitos, `entrega_paciente` y al menos un `control_signos`. Si falta algo,
responde `cierre_incompleto` (HTTP 409) con la lista en `DETAIL`, sin efectos. Si está completo, la atención pasa a
`cerrada` con `cerrada_en`, y la solicitud a `cerrada` con `clave_final_id = clave_id`; el trigger
`validar_transicion_solicitud` emite `cerrar`. `atencion_resumen_cierre` entrega a la tripulación asignada la lista de
faltantes, porque no tiene `SELECT` sobre `control_signos` ni `entrega_paciente`. Los triggers
`atencion_exigir_cierre_por_sync` y `solicitud_exigir_cierre_por_sync` rechazan el `UPDATE` directo de un rol cliente
sobre `cerrada` y `cerrada_en`.

### Programación, despacho y dispositivo (D-107)

- `fijar_programacion` (`00051`) fija `programada_para` en una solicitud `programada` que llegó sin fecha (clave con
  cama) y escribe el evento `fijar_programacion`. El trigger `solicitud_exigir_programacion_para_despachar` impide
  `programada → despachada` sin fecha.
- `listar_tripulantes_despacho` (`00050`) entrega a la operadora nombre y cargo de las cuentas activas de tripulación;
  `usuario` solo se ve a sí misma por RLS. La consola arma la tripulación (Tango, Charly y otros) con esa lista y la
  dotación mínima la verifica `despachar_solicitud` (D-69).
- `registrar_solicitud` (`00053`) recibe `p_requerimientos smallint[]` (opcional) y los guarda en
  `solicitud_requerimiento` en la misma transacción del alta.
- `sincronizar_eventos` (`00054`) acepta `dispositivoId` por evento, registra la fila de `dispositivo` (un dispositivo es
  de una sola cuenta) y el trigger `evento_anotar_dispositivo` lo copia a `evento.dispositivo_id` durante el sync.
- `entrega_paciente.observacion` (obligatoria si `conforme` es falso) e `incidente.descripcion` (RF-37) pasan el filtro
  PII de la base; los validadores están en `00052`. `incidente.descripcion` es `NOT NULL` y admite hasta 200 caracteres
  (D-107.5).

### Función de los triggers de checklist: `registrar_checklist_evento`

La función `SECURITY DEFINER`, con `search_path = ''`, es compartida por
`documento_atencion_checklist_evento` y `preparacion_atencion_checklist_evento`;
ambos son `BEFORE INSERT OR DELETE` por fila. Sin identidad de aplicación retorna
la fila sin validar ni generar evento (D-87). Con identidad, revalida primero
tripulación y asignación, bloquea la atención y rechaza si está cerrada.

INSERT rechaza una marca repetida; en preparación exige además un ítem vigente.
DELETE de una marca existente genera su desmarcado; sin fila no se dispara el
trigger y la API responde `checklist_sin_cambio` (409). El evento es
`checklist_marcado` o `checklist_desmarcado`, agregado `atencion`, con `datos.tipo`
(`documento`/`preparacion`) e `item_id`, actor `auth.uid()` y origen `pwa`.
UUID y ambas marcas de tiempo los genera el servidor. La marca y el evento
comparten sentencia y rollback; no se modifica ni elimina el historial.

No hay RPC nueva para hitos/checklists ni permiso de ejecución directa de estas
funciones para `PUBLIC`, `anon` o `authenticated`: se disparan por la tabla.
La semilla desactiva solo `hito_atencion_registrar` alrededor de su carga histórica
y lo reactiva en `finally` (D-86), sin desactivar los triggers append-only de `evento`.

La FAT muestra `solicitud_traslado.programada_para` por FK como «Programada»,
separada de la hora de cada hito, sin copiar campos a la atención (RF-25/RF-39, D-84).

## Cama y clave 4 (KIN-009, D-47)

- `intento_cama`: `consultado_en` (hora del servidor), `recinto_id`, `resultado` (`aceptada`, `rechazada`, `sin_respuesta`),
  `receptor_cargo` (rol que responde; nulo solo en `sin_respuesta`) y `gestor_id`. Hay a lo sumo una `aceptada` por solicitud
  (índice único parcial).
- Escritura: solo `public.registrar_intento_cama(p_solicitud_id, p_recinto_id, p_resultado, p_receptor_cargo,
  p_servicio_sala_cama)` (`00024`). `authenticated` no tiene INSERT directo sobre `intento_cama`. Errores: 42501
  `rol_no_autorizado`; P0002 `solicitud_no_encontrada`; P0001 `estado_invalido` y los códigos de dato
  (`resultado_invalido`, `receptor_requerido`, `receptor_no_aplica`, `servicio_requerido`, `servicio_no_aplica`,
  `clave_no_requiere_cama`).
- Evento: cada intento escribe un `evento` en la misma transacción (agregado `solicitud_traslado`, tipo `intento_cama`,
  `datos` con `intento_id`, `recinto_id`, `resultado` y `receptor_cargo`).
- Aceptar fija `destino_final_id`, `servicio_sala_cama_destino` (obligatorio, RF-27) y `estado = programada` en la misma
  transacción.
- Guarda: `en_gestion_cama → programada` exige un intento `aceptada` cuyo `recinto_id` es el `destino_final_id`
  (`solicitud_exigir_cama_confirmada`, `00023`). Aplica a cualquier rol y a cualquier ruta.
- El rol autorizado sale de `rol_actual()`, que lee `auth.uid()`. El cliente nunca envía gestor ni hora.
- Suspensión por cupo (D-48, SP 1.3): `public.suspender_solicitud_por_cupo(p_solicitud_id)` (`00025`). Solo gestor, solo
  desde `en_gestion_cama`, con clave que requiere cama y al menos un intento (`sin_intentos`). Fija `estado = suspendida` y
  `motivo_suspension_id` = «cupo». El evento `suspender` guarda `motivo_suspension_id` y `motivo`. Errores: 42501
  `rol_no_autorizado`; P0002 `solicitud_no_encontrada`; P0001 `estado_invalido`, `clave_no_requiere_cama`, `sin_intentos`.
- El gestor no puede fijar otro motivo ni cambiar `motivo_suspension_id` fuera de esa suspensión (42501).

## Suspensión y reprogramación de operadora (KIN-021, D-91–D-94)

- `public.suspender_solicitud(p_solicitud_id, p_motivo_id, p_observacion)`
  (`00040`, `POST /api/solicitudes/suspension`) exige operadora y una solicitud en
  `en_gestion_cama`, `programada`, `despachada` o `en_curso`. El motivo debe
  existir en `motivo_suspension`; la observación opcional se recorta y limita a
  300 caracteres. La observación pasa al trigger mediante un GUC de transacción;
  el evento `suspender` guarda `motivo_suspension_id`, `motivo` y, si existe,
  `observacion`. Para `cupo` desde gestión de cama se conserva `sin_intentos`.
- `public.reprogramar_solicitud(p_origen_id, p_observacion)` (`00040`,
  `POST /api/solicitudes/reprogramacion`) bloquea el origen, exige estado
  `suspendida` y rechaza una segunda hija. Inserta una nueva solicitud `registrada`
  vinculada por `solicitud_origen_id`, copia datos operativos y requerimientos,
  y escribe su primer evento `reprogramar` con
  `datos = { solicitudOrigenId: <id del origen> }`. El origen y su historia no
  cambian. Las guardas de catálogos vigentes siguen aplicándose a la nueva fila.
- La FAT de la tripulación asignada muestra el estado suspendido y el nombre del
  motivo, sin incluir la observación. En solicitudes suspendidas con atención en
  `despachada` o `en_curso`, la tripulación puede registrar solo `regreso`,
  `en_base` y `disponible`, en ese orden; `salida`, `entrega` y otros hitos quedan
  bloqueados. Las solicitudes no suspendidas conservan el orden estricto D-74.
  Decisión confirmada por el dueño, 26-oct-2026 (D-93).
- KPI-P4 queda como invariante, sin tablero. Desde `00040` los eventos nuevos de
  rechazo y suspensión llevan el id de motivo; las diez excepciones históricas
  de rechazo sintético de la semilla se conservan sin alterar (D-94).

## Evaluación, programación y rechazo (KIN-010, D-55)

- **Vía de la aplicación:** `public.evaluar_solicitud(p_solicitud_id, p_accion, p_programada_para, p_motivo_rechazo_id, p_observacion, p_servicio_notificado)`
  (`00026`), llamada por `POST /api/solicitudes/evaluacion`. `evaluar` deriva una clave con
  `requiere_cama = true` a `en_gestion_cama`; `programar` exige clave sin cama y una `programada_para` finita y pasa a
  `programada`; `rechazar` exige motivo y pasa a `rechazada`. `rechazada` es terminal.
- **Lo que no cubre esa vía:** el `UPDATE` directo que `00012` concede a la operadora sigue llegando al
  trigger, y el trigger exige lo mismo que la función: la transición listada, clave que requiera cama para
  `evaluar`, `requiere_cama IS FALSE` y una `programada_para` finita para `programar`. Un trigger
  adicional sobre `programada_para` aplica la misma guarda cuando el `UPDATE` solo cambia la fecha.
  `rechazada` sin `kin.motivo_rechazo_id` en el GUC se bloquea (`motivo_requerido`, CU-04).
- **Catálogo y observación:** `rechazar` exige `p_motivo_rechazo_id` del catálogo `motivo_rechazo` (valores oficiales de la unidad) y acepta `p_observacion` opcional (máximo 200). **PII de la observación:** la RPC aplica `detectar_pii_motivo` (RUN y marcador de persona seguido de nombre)
  y responde `observacion_con_pii`. El detector completo de `pii.ts` corre en el endpoint y en la isla; los
  nombres sin marcador solo se revisan ahí (D-55).
- Errores: 42501 `rol_no_autorizado`; P0002 `solicitud_no_encontrada`; P0001 `accion_invalida`,
  `estado_invalido`, `clave_no_evaluable`, `clave_no_programable`, `programada_para_requerido`,
  `programada_para_invalida`, `motivo_requerido`, `motivo_rechazo_invalido`, `observacion_larga`, `observacion_con_pii` y
  `transicion_invalida` del trigger.
- Eventos: el mismo trigger escribe `evaluar` con `clave`, `programar` con `clave` y
  `programada_para`, y `rechazar` con `motivo_rechazo_id` y `observacion`. El id llega en el GUC de transacción
  `kin.motivo_rechazo_id` y la observación en `kin.observacion_rechazo` (D-25, D-55).
- La pantalla `/consola/solicitudes/[id]` ofrece solo las acciones que la máquina admite para el
  estado y la clave (`accionesDisponibles` en `src/lib/solicitud/evaluacion.ts`); el alta enlaza a
  esa pantalla. La bandeja `/consola/solicitudes` (KIN-011) las lista y enlaza el detalle.

## Roles y políticas de acceso (RBAC + RLS)

- Supabase concede `TRUNCATE`, `REFERENCES` y `TRIGGER` a `anon` y `authenticated` por defecto. `00008` los revoca:
  TRUNCATE no pasa por RLS y vaciaría `auditoria_acceso`.

- Dos defensas de autorización: RBAC en el middleware y RLS en PostgreSQL. Se prueban por separado.
- Roles de aplicación: `operadora`, `gestor_cama`, `tripulacion`, `jefatura`, `admin` y `auditor`.
  `auditor` hereda los permisos de solo lectura de Jefatura, incluida `auditoria_acceso` (D-15).
- `rol_actual()` resuelve `usuario.rol_id → rol.codigo` para `auth.uid()` y solo devuelve el rol si la
  cuenta está activa. Es `SECURITY DEFINER` con `search_path` fijado para evitar recursión al consultar
  tablas protegidas por RLS.
- Las tablas iniciales del modelo lógico de `public` tienen RLS habilitado y forzado;
  `supabase/migrations/00001` a `00003` dejan 80 políticas. Estas filtran filas según rol y ámbito:
  tripulación ve y actualiza solo atenciones
  asignadas, y sus inserciones deben corresponder a esas atenciones. La tabla técnica `bloqueo_login` tiene RLS
  habilitado sin políticas y acceso directo revocado para `PUBLIC`, `anon` y `authenticated`; solo `service_role`
  puede ejecutar las funciones de `supabase/migrations/00017_bloqueo_login.sql`.
- `rol` sigue la fila «usuario, rol» de la Tabla 20, no la de catálogos: Operadora, Gestor de cama y
  Tripulación leen solo su propio rol; Jefatura, admin y `auditor` leen todos; `admin` modifica.
- `usuario` no admite `DELETE` para ningún rol: la baja es lógica con `activo` (Tabla 59).
- Las cuentas de aplicación comparten el rol PostgreSQL `authenticated`; el rol de aplicación se
  obtiene de `usuario`, no de un rol PostgreSQL distinto por perfil. Los privilegios de tabla permiten
  llegar a RLS y las políticas implementan la matriz. La migración `00012` agrega escrituras acotadas
  por CU/SP (D-32): la operadora inserta requerimientos de solicitudes propias y asigna tripulantes a
  atenciones que despachó; actualiza estado, programación, motivo de suspensión y clave final, pero no
  destino ni cama. El gestor de cama actualiza destino final y servicio/sala/cama solo desde
  `en_gestion_cama`, y puede pasar esa solicitud a `programada` o `suspendida`; no cambia otras columnas.
  La tripulación conserva su actualización acotada de atenciones asignadas. Cliente no escribe en
  `auditoria_acceso`; `evento` no admite `UPDATE` ni `DELETE`.
- La consulta paginada de la auditoría de accesos (KIN-029) es `GET /api/admin/auditoria` con su vista
  `/admin/auditoria`, reservadas a jefatura y administrador (D-115); la RLS de `auditoria_acceso` ya concedía lectura
  al auditor y el recorte vive en middleware, API y navegación. Expone solo metadatos de acceso (`usuario_id`,
  `accion`, `recurso`, `resultado`, `ocurrido_en`), nunca el payload de los eventos, y ordena por `ocurrido_en` con
  desempate por `id` sobre el índice `auditoria_acceso_ocurrido_en_id_idx` (`drizzle/0019_loose_lionheart.sql`).
- `cierre_periodo` (D-118): RLS habilitada y forzada; jefatura y admin leen; solo el cron (`service_role`) inserta.
- `sonda_estado`: muestras de `base` y `auth`, con resultado, latencia en ms y fecha con zona. La clave compuesta
  `(componente, medido_en)` es también el índice de consulta. RLS habilitada y forzada, sin políticas ni permisos
  para clientes. Solo el servidor con `service_role` registra, consulta o borra muestras. El cron diario existente
  y las visitas a `/estado` alimentan un límite común de una muestra por componente en una ventana móvil de 60 s,
  aplicada por Postgres. El cron solo elimina muestras anteriores a 90 días.
- `/estado` expone 30 días UTC, incluido hoy. La disponibilidad es el porcentaje de muestras exitosas, no de
  tiempo; un día sin mediciones no equivale a 0 %. El p95 usa las últimas 24 h y cuenta también sondas fallidas.
  Dos fallos consecutivos de un componente confirman una interrupción dentro del historial: se estima desde el
  primer fallo hasta la primera recuperación observada y se agrupan los intervalos solapados. Sin visitas entre
  ejecuciones del cron, los cambios de estado pueden tardar en detectarse.
- En la Tabla 20, Operadora lee y crea solicitudes, actualiza su estado y crea despachos; Gestor de cama
  lee y registra intentos; Tripulación lee y actualiza atenciones asignadas, registra sus propios
  eventos y crea hitos en esas atenciones. Jefatura y `auditor` leen las tablas operativas y la
  auditoría, sin escrituras. `admin` lee y administra catálogos y usuarios, no escrituras operativas.
- Las seis tablas sin fila propia en la Tabla 20 reciben lectura derivada, salvo las escrituras
  expresamente autorizadas para CU-02 y SP 2.1 por D-32: `paciente` y `solicitud_requerimiento` siguen
  la visibilidad de la solicitud; `dispositivo` queda acotado al
  usuario propio para roles operativos y a supervisión/admin; `tripulante_atencion` y
  `documento_atencion` siguen el ámbito de atención; `exportacion_estadistica` queda para Jefatura,
  admin y auditor. KIN-015 añade la escritura acotada de checklists descrita arriba (D-80),
  además de la lectura de hitos propios para tripulación asignada (D-73); no amplía la lectura
  de signos, incidentes o entregas de paciente.
- `pnpm test:integration` reúne la prueba de esquema en un contenedor PostgreSQL descartable y las
  pruebas RLS contra la base local de Supabase; requiere Docker y Supabase local. `pnpm test`
  selecciona solo el proyecto unitario (`src/**/*.test.ts`) y es el comando de CI. La separación no
  cambia el alcance de CI de KIN-013 (EC-08).

## Minimización de datos

El paciente existe solo como código sintético (`es_sintetico = true`). Nombre y RUT no existen en el esquema.
El alta bloquea estrictamente texto con apariencia de RUN/RUT o de nombre: responde 422 `posible_pii` y la isla pide
corregir; nada se guarda, ni con confirmación (D-42, CP-02). La única excepción vigente es la de D-14 (personal receptor).

## Mapa del proceso

El [flujo de traslado](diagramas/flujo-traslado.svg) documenta la implementación. No sustituye el mapa de proceso
institucional: su validación con los participantes sigue pendiente (gate G2).
