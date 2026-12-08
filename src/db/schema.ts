import { sql, type SQL } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  date,
  inet,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";
import {
  ATTEMPT_RESULTS,
  CARE_STATES,
  CLAVE_TYPES,
  CREW_DUTIES,
  MOVIL_STATES,
  REQUEST_STATES,
} from "./enums.ts";

// CHECK `columna IN (...)` built from enums.ts so the DDL never drifts from the TS source.
const inValues = (column: string, values: readonly string[]): SQL =>
  sql.raw(`${column} IN (${values.map((value) => `'${value}'`).join(", ")})`);

// PK smallint en catálogos y bigint en auditoría según el diccionario; uuid en el resto.
export const rol = pgTable("rol", {
  id: smallint("id").primaryKey(),
  codigo: text("codigo").notNull().unique(),
  nombre: text("nombre").notNull(),
  descripcion: text("descripcion"),
}, () => [
  check("rol_codigo_largo", sql`char_length(codigo) <= 30`),
  check("rol_nombre_largo", sql`char_length(nombre) <= 60`),
]);

export const tipoMovil = pgTable("tipo_movil", {
  id: smallint("id").primaryKey(),
  codigo: text("codigo").notNull().unique(),
  nombre: text("nombre").notNull(),
  dotacionMinima: text("dotacion_minima"),
  // D-69: orden de capacidad (ATS 1 < BAS 2 < AVA 3 < AEM 4). El despacho rechaza niveles nulos.
  nivel: smallint("nivel"),
}, () => [
  check("tipo_movil_nombre_largo", sql`char_length(nombre) <= 40`),
  check("tipo_movil_nivel", sql`nivel IS NULL OR nivel BETWEEN 1 AND 4`),
]);

export const tipoHito = pgTable("tipo_hito", {
  id: smallint("id").primaryKey(),
  codigo: text("codigo").notNull().unique(),
  orden: smallint("orden").notNull(),
}, () => [check("tipo_hito_codigo_largo", sql`char_length(codigo) <= 15`)]);

export const claveTraslado = pgTable(
  "clave_traslado",
  {
    // El id es el número de clave usado por la unidad; catálogo cargado por `00018` (KIN-008).
    // La clave 8 sigue pendiente de KIN-042 y la 11 se carga inactiva por D-31.
    id: smallint("id").primaryKey(),
    descripcion: text("descripcion").notNull(),
    tipo: text("tipo").notNull(),
    requiereCama: boolean("requiere_cama").notNull(),
    vigente: boolean("vigente").notNull(),
  },
  () => [
    check("clave_traslado_tipo", inValues("tipo", CLAVE_TYPES)),
    check("clave_traslado_descripcion_largo", sql`char_length(descripcion) <= 80`),
    check("clave_traslado_tipo_largo", sql`char_length(tipo) <= 15`),
  ],
);

export const base = pgTable("base", {
  id: smallint("id").primaryKey(),
  codigo: text("codigo").notNull().unique(),
  nombre: text("nombre").notNull().unique(),
  vigente: boolean("vigente").notNull().default(false),
}, () => [
  check("base_codigo_largo", sql`char_length(codigo) <= 10`),
  check("base_nombre_largo", sql`char_length(nombre) <= 60`),
]);

export const recinto = pgTable("recinto", {
  id: smallint("id").primaryKey(),
  codigo: text("codigo").notNull().unique(),
  nombre: text("nombre").notNull().unique(),
  tipo: text("tipo").notNull(),
  comuna: text("comuna"),
  // KIN-028 · CU-14: desactivar sin borrar (Informe 2, Tabla 63: `vigente`). Default true: no desactiva la carga existente.
  vigente: boolean("vigente").notNull().default(true),
}, () => [
  check("recinto_codigo_largo", sql`char_length(codigo) <= 12`),
  check("recinto_nombre_largo", sql`char_length(nombre) <= 120`),
  check("recinto_tipo_largo", sql`char_length(tipo) <= 30`),
  check("recinto_comuna_largo", sql`char_length(comuna) <= 60`),
]);

export const viaIngreso = pgTable("via_ingreso", {
  id: smallint("id").primaryKey(),
  nombre: text("nombre").notNull().unique(),
}, () => [check("via_ingreso_nombre_largo", sql`char_length(nombre) <= 30`)]);

export const motivoSuspension = pgTable("motivo_suspension", {
  id: smallint("id").primaryKey(),
  nombre: text("nombre").notNull().unique(),
}, () => [check("motivo_suspension_nombre_largo", sql`char_length(nombre) <= 30`)]);

export const motivoRechazo = pgTable("motivo_rechazo", {
  id: smallint("id").primaryKey(),
  nombre: text("nombre").notNull().unique(),
  exigeClaveConCama: boolean("exige_clave_con_cama").notNull().default(false),
  exigeObservacion: boolean("exige_observacion").notNull().default(false),
}, () => [check("motivo_rechazo_nombre_largo", sql`char_length(nombre) <= 30`)]);

export const requerimiento = pgTable("requerimiento", {
  id: smallint("id").primaryKey(),
  codigo: text("codigo").notNull().unique(),
  nombre: text("nombre").notNull().unique(),
  categoria: text("categoria").notNull(),
  // KIN-028 · CU-14: ver `recinto.vigente`.
  vigente: boolean("vigente").notNull().default(true),
}, () => [
  check("requerimiento_codigo_largo", sql`char_length(codigo) <= 10`),
  check("requerimiento_nombre_largo", sql`char_length(nombre) <= 60`),
  check("requerimiento_categoria_largo", sql`char_length(categoria) <= 15`),
]);

export const preparacionTipo = pgTable("preparacion_tipo", {
  id: smallint("id").primaryKey(),
  codigo: text("codigo").notNull().unique(),
  nombre: text("nombre").notNull().unique(),
  vigente: boolean("vigente").notNull().default(true),
}, () => [
  check("preparacion_tipo_codigo_largo", sql`char_length(codigo) <= 15`),
  check("preparacion_tipo_nombre_largo", sql`char_length(nombre) <= 60`),
]);

export const documentoTipo = pgTable("documento_tipo", {
  id: smallint("id").primaryKey(),
  nombre: text("nombre").notNull().unique(),
}, () => [check("documento_tipo_nombre_largo", sql`char_length(nombre) <= 60`)]);

export const tipoIncidente = pgTable("tipo_incidente", {
  id: smallint("id").primaryKey(),
  nombre: text("nombre").notNull().unique(),
  impideContinuarDef: boolean("impide_continuar_def").notNull(),
}, () => [check("tipo_incidente_nombre_largo", sql`char_length(nombre) <= 40`)]);

export const servicio = pgTable("servicio", {
  id: smallint("id").primaryKey(),
  recintoId: smallint("recinto_id")
    .notNull()
    .references(() => recinto.id, { onDelete: "restrict" }),
  nombre: text("nombre").notNull(),
  anexo: text("anexo"),
}, (t) => [
  index("servicio_recinto_id_idx").on(t.recintoId),
  check("servicio_nombre_largo", sql`char_length(nombre) <= 80`),
  check("servicio_anexo_largo", sql`char_length(anexo) <= 10`),
]);

export const movil = pgTable(
  "movil",
  {
    id: smallint("id").primaryKey(),
    numero: text("numero").notNull().unique(),
    tipoMovilId: smallint("tipo_movil_id")
      .notNull()
      .references(() => tipoMovil.id, { onDelete: "restrict" }),
    baseId: smallint("base_id")
      .notNull()
      .references(() => base.id, { onDelete: "restrict" }),
    estado: text("estado").notNull(),
    // KIN-028 · CU-14: ver `recinto.vigente`.
    vigente: boolean("vigente").notNull().default(true),
  },
  (t) => [
    index("movil_tipo_movil_id_idx").on(t.tipoMovilId),
    index("movil_base_id_idx").on(t.baseId),
    check("movil_estado", inValues("estado", MOVIL_STATES)),
    check("movil_numero_largo", sql`char_length(numero) <= 10`),
    check("movil_estado_largo", sql`char_length(estado) <= 20`),
  ],
);

export const paciente = pgTable(
  "paciente",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    codigoSintetico: text("codigo_sintetico").notNull().unique(),
    // Solo sintético por diseño: sin columnas de nombre/RUT/apellidos en el DDL.
    esSintetico: boolean("es_sintetico").notNull().default(true),
    prevision: text("prevision"),
    edad: smallint("edad"),
  },
  () => [
    check("paciente_codigo_formato", sql`codigo_sintetico ~ '^PAC-[0-9]+$'`),
    check("paciente_sintetico", sql`es_sintetico IS TRUE`),
    check("paciente_codigo_sintetico_largo", sql`char_length(codigo_sintetico) <= 12`),
    check("paciente_prevision_largo", sql`char_length(prevision) <= 20`),
    check("paciente_edad_no_negativa", sql`edad IS NULL OR edad >= 0`),
  ],
);

export const usuario = pgTable("usuario", {
  // El id replica auth.users.id por convención; sin FK entre esquemas.
  id: uuid("id").primaryKey(),
  rolId: smallint("rol_id")
    .notNull()
    .references(() => rol.id, { onDelete: "restrict" }),
  nombreVisible: text("nombre_visible").notNull(),
  cargo: text("cargo"),
  baseId: smallint("base_id").references(() => base.id, { onDelete: "restrict" }),
  activo: boolean("activo").notNull(),
  creadoEn: timestamp("creado_en", { withTimezone: true }).notNull(),
}, (t) => [
  index("usuario_rol_id_idx").on(t.rolId),
  index("usuario_base_id_idx").on(t.baseId),
  check("usuario_nombre_visible_largo", sql`char_length(nombre_visible) <= 80`),
  check("usuario_cargo_largo", sql`char_length(cargo) <= 60`),
]);

export const dispositivo = pgTable("dispositivo", {
  id: uuid("id").primaryKey().defaultRandom(),
  usuarioId: uuid("usuario_id")
    .notNull()
    .references(() => usuario.id, { onDelete: "restrict" }),
  etiqueta: text("etiqueta"),
  ultimoSyncEn: timestamp("ultimo_sync_en", { withTimezone: true }),
}, (t) => [
  index("dispositivo_usuario_id_idx").on(t.usuarioId),
  check("dispositivo_etiqueta_largo", sql`char_length(etiqueta) <= 40`),
]);

export const solicitudTraslado = pgTable(
  "solicitud_traslado",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    // Folio sintético del piloto: correlativo de la identidad desde 10001 (los rangos 4xxx de las
    // pruebas y 6xxx–7xxx de la semilla quedan libres). Insertar folios explícitos sigue permitido.
    folio: integer("folio").notNull().unique().generatedByDefaultAsIdentity({ startWith: 10001 }),
    recibidaEn: timestamp("recibida_en", { withTimezone: true }).notNull(),
    viaIngresoId: smallint("via_ingreso_id")
      .notNull()
      .references(() => viaIngreso.id, { onDelete: "restrict" }),
    operadoraId: uuid("operadora_id")
      .notNull()
      .references(() => usuario.id, { onDelete: "restrict" }),
    claveId: smallint("clave_id")
      .notNull()
      .references(() => claveTraslado.id, { onDelete: "restrict" }),
    servicioOrigenId: smallint("servicio_origen_id")
      .notNull()
      .references(() => servicio.id, { onDelete: "restrict" }),
    salaCamaOrigen: text("sala_cama_origen"),
    solicitanteCargo: text("solicitante_cargo"),
    solicitanteTelefono: text("solicitante_telefono"),
    pacienteId: uuid("paciente_id")
      .notNull()
      .references(() => paciente.id, { onDelete: "restrict" }),
    destinoSolicitadoId: smallint("destino_solicitado_id")
      .notNull()
      .references(() => recinto.id, { onDelete: "restrict" }),
    destinoFinalId: smallint("destino_final_id").references(() => recinto.id, { onDelete: "restrict" }),
    servicioSalaCamaDestino: text("servicio_sala_cama_destino"),
    diasEspera: smallint("dias_espera"),
    programadaPara: timestamp("programada_para", { withTimezone: true }),
    tipoMovilReqId: smallint("tipo_movil_req_id")
      .notNull()
      .references(() => tipoMovil.id, { onDelete: "restrict" }),
    estado: text("estado").notNull(),
    claveFinalId: smallint("clave_final_id").references(() => claveTraslado.id, { onDelete: "restrict" }),
    motivoSuspensionId: smallint("motivo_suspension_id").references(() => motivoSuspension.id, { onDelete: "restrict" }),
    // Return type breaks the circular inference of the self reference.
    solicitudOrigenId: uuid("solicitud_origen_id").references((): AnyPgColumn => solicitudTraslado.id, { onDelete: "restrict" }),
    observaciones: text("observaciones"),
    registroDiferido: boolean("registro_diferido").notNull().default(false),
    creadaEn: timestamp("creada_en", { withTimezone: true }).notNull(),
  },
  (t) => [
    index("solicitud_traslado_via_ingreso_id_idx").on(t.viaIngresoId),
    index("solicitud_traslado_operadora_id_idx").on(t.operadoraId),
    index("solicitud_traslado_clave_id_idx").on(t.claveId),
    index("solicitud_traslado_servicio_origen_id_idx").on(t.servicioOrigenId),
    index("solicitud_traslado_paciente_id_idx").on(t.pacienteId),
    index("solicitud_traslado_destino_solicitado_id_idx").on(t.destinoSolicitadoId),
    index("solicitud_traslado_destino_final_id_idx").on(t.destinoFinalId),
    index("solicitud_traslado_tipo_movil_req_id_idx").on(t.tipoMovilReqId),
    index("solicitud_traslado_clave_final_id_idx").on(t.claveFinalId),
    index("solicitud_traslado_motivo_suspension_id_idx").on(t.motivoSuspensionId),
    index("solicitud_traslado_solicitud_origen_id_idx").on(t.solicitudOrigenId),
    index("solicitud_traslado_estado_recibida_en_idx").on(t.estado, t.recibidaEn),
    check("solicitud_traslado_estado", inValues("estado", REQUEST_STATES)),
    check(
      "solicitud_traslado_suspension_requiere_motivo",
      sql`estado <> 'suspendida' OR motivo_suspension_id IS NOT NULL`,
    ),
    check("solicitud_traslado_estado_largo", sql`char_length(estado) <= 20`),
    check("solicitud_traslado_sala_cama_origen_largo", sql`char_length(sala_cama_origen) <= 20`),
    check("solicitud_traslado_solicitante_cargo_largo", sql`char_length(solicitante_cargo) <= 60`),
    check("solicitud_traslado_solicitante_telefono_largo", sql`char_length(solicitante_telefono) <= 20`),
    check(
      "solicitud_traslado_servicio_sala_cama_destino_largo",
      sql`char_length(servicio_sala_cama_destino) <= 80`,
    ),
    check("solicitud_traslado_dias_espera_no_negativos", sql`dias_espera IS NULL OR dias_espera >= 0`),
  ],
);

export const solicitudRequerimiento = pgTable(
  "solicitud_requerimiento",
  {
    solicitudId: uuid("solicitud_id")
      .notNull()
      .references(() => solicitudTraslado.id, { onDelete: "restrict" }),
    requerimientoId: smallint("requerimiento_id")
      .notNull()
      .references(() => requerimiento.id, { onDelete: "restrict" }),
    detalle: text("detalle"),
  },
  (t) => [
    primaryKey({ columns: [t.solicitudId, t.requerimientoId] }),
    index("solicitud_requerimiento_requerimiento_id_idx").on(t.requerimientoId),
    check("solicitud_requerimiento_detalle_largo", sql`char_length(detalle) <= 40`),
  ],
);

export const intentoCama = pgTable(
  "intento_cama",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    solicitudId: uuid("solicitud_id")
      .notNull()
      .references(() => solicitudTraslado.id, { onDelete: "restrict" }),
    recintoId: smallint("recinto_id")
      .notNull()
      .references(() => recinto.id, { onDelete: "restrict" }),
    consultadoEn: timestamp("consultado_en", { withTimezone: true }).notNull(),
    receptorCargo: text("receptor_cargo"),
    resultado: text("resultado").notNull(),
    gestorId: uuid("gestor_id")
      .notNull()
      .references(() => usuario.id, { onDelete: "restrict" }),
  },
  (t) => [
    index("intento_cama_solicitud_id_idx").on(t.solicitudId),
    index("intento_cama_recinto_id_idx").on(t.recintoId),
    index("intento_cama_gestor_id_idx").on(t.gestorId),
    uniqueIndex("intento_cama_una_aceptada_por_solicitud").on(t.solicitudId).where(sql`resultado = 'aceptada'`),
    check("intento_cama_resultado", inValues("resultado", ATTEMPT_RESULTS)),
    // Sin respuesta no hay receptor; con respuesta siempre lo hay (RF-28: autorizador por rol).
    check("intento_cama_receptor_segun_resultado", sql`(resultado = 'sin_respuesta') = (receptor_cargo IS NULL)`),
    check("intento_cama_receptor_cargo_largo", sql`char_length(receptor_cargo) <= 60`),
    check("intento_cama_resultado_largo", sql`char_length(resultado) <= 15`),
  ],
);

export const atencionTraslado = pgTable(
  "atencion_traslado",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    solicitudId: uuid("solicitud_id")
      .notNull()
      .unique()
      .references(() => solicitudTraslado.id, { onDelete: "restrict" }),
    numeroFat: integer("numero_fat").notNull().unique().generatedByDefaultAsIdentity({ startWith: 10001 }),
    movilId: smallint("movil_id")
      .notNull()
      .references(() => movil.id, { onDelete: "restrict" }),
    despachadorId: uuid("despachador_id")
      .notNull()
      .references(() => usuario.id, { onDelete: "restrict" }),
    estado: text("estado").notNull(),
    observacionesTraslado: text("observaciones_traslado"),
    cerradaEn: timestamp("cerrada_en", { withTimezone: true }),
  },
  (t) => [
    index("atencion_traslado_movil_id_idx").on(t.movilId),
    index("atencion_traslado_despachador_id_idx").on(t.despachadorId),
    check("atencion_traslado_estado", inValues("estado", CARE_STATES)),
    check("atencion_traslado_estado_largo", sql`char_length(estado) <= 20`),
  ],
);

export const tripulanteAtencion = pgTable(
  "tripulante_atencion",
  {
    atencionId: uuid("atencion_id")
      .notNull()
      .references(() => atencionTraslado.id, { onDelete: "restrict" }),
    usuarioId: uuid("usuario_id")
      .notNull()
      .references(() => usuario.id, { onDelete: "restrict" }),
    funcion: text("funcion").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.atencionId, t.usuarioId] }),
    index("tripulante_atencion_usuario_id_idx").on(t.usuarioId),
    check("tripulante_atencion_funcion", inValues("funcion", CREW_DUTIES)),
    check("tripulante_atencion_funcion_largo", sql`char_length(funcion) <= 10`),
  ],
);

export const preparacionAtencion = pgTable(
  "preparacion_atencion",
  {
    atencionId: uuid("atencion_id")
      .notNull()
      .references(() => atencionTraslado.id, { onDelete: "restrict" }),
    preparacionTipoId: smallint("preparacion_tipo_id")
      .notNull()
      .references(() => preparacionTipo.id, { onDelete: "restrict" }),
  },
  (t) => [
    primaryKey({ columns: [t.atencionId, t.preparacionTipoId] }),
    index("preparacion_atencion_preparacion_tipo_id_idx").on(t.preparacionTipoId),
  ],
);

export const documentoAtencion = pgTable(
  "documento_atencion",
  {
    atencionId: uuid("atencion_id")
      .notNull()
      .references(() => atencionTraslado.id, { onDelete: "restrict" }),
    documentoTipoId: smallint("documento_tipo_id")
      .notNull()
      .references(() => documentoTipo.id, { onDelete: "restrict" }),
  },
  (t) => [
    primaryKey({ columns: [t.atencionId, t.documentoTipoId] }),
    index("documento_atencion_documento_tipo_id_idx").on(t.documentoTipoId),
  ],
);

export const evento = pgTable("evento", {
  // Id generado por la app/dispositivo, nunca por la BD.
  id: uuid("id").primaryKey(),
  agregado: text("agregado").notNull(),
  // Referencia lógica al agregado; sin FK deliberadamente.
  agregadoId: uuid("agregado_id").notNull(),
  tipo: text("tipo").notNull(),
  estadoAnterior: text("estado_anterior"),
  estadoNuevo: text("estado_nuevo"),
  datos: jsonb("datos"),
  actorId: uuid("actor_id")
    .notNull()
    .references(() => usuario.id, { onDelete: "restrict" }),
  dispositivoId: uuid("dispositivo_id").references(() => dispositivo.id, { onDelete: "restrict" }),
  origen: text("origen").notNull(),
  ocurridoEn: timestamp("ocurrido_en", { withTimezone: true }).notNull(),
  recibidoEn: timestamp("recibido_en", { withTimezone: true }).notNull(),
}, (t) => [
  index("evento_actor_id_idx").on(t.actorId),
  index("evento_dispositivo_id_idx").on(t.dispositivoId),
  index("evento_agregado_agregado_id_ocurrido_en_idx").on(
    t.agregado,
    t.agregadoId,
    t.ocurridoEn,
  ),
  check("evento_agregado_largo", sql`char_length(agregado) <= 20`),
  check("evento_estado_anterior_largo", sql`char_length(estado_anterior) <= 20`),
  check("evento_estado_nuevo_largo", sql`char_length(estado_nuevo) <= 20`),
  check("evento_origen_largo", sql`char_length(origen) <= 10`),
  // Informe 2, Tabla 20: el origen del evento es web, pwa o sistema.
  check("evento_origen_valores", sql`origen IN ('web', 'pwa', 'sistema')`),
  check("evento_tipo_largo", sql`char_length(tipo) <= 40`),
]);

export const hitoAtencion = pgTable(
  "hito_atencion",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    atencionId: uuid("atencion_id")
      .notNull()
      .references(() => atencionTraslado.id, { onDelete: "restrict" }),
    tipoHitoId: smallint("tipo_hito_id")
      .notNull()
      .references(() => tipoHito.id, { onDelete: "restrict" }),
    ocurridoEn: timestamp("ocurrido_en", { withTimezone: true }).notNull(),
    registradoPor: uuid("registrado_por")
      .notNull()
      .references(() => usuario.id, { onDelete: "restrict" }),
    eventoId: uuid("evento_id")
      .notNull()
      .references(() => evento.id, { onDelete: "restrict" }),
  },
  (t) => [
    unique("hito_atencion_atencion_tipo_uk").on(t.atencionId, t.tipoHitoId),
    index("hito_atencion_tipo_hito_id_idx").on(t.tipoHitoId),
    index("hito_atencion_registrado_por_idx").on(t.registradoPor),
    index("hito_atencion_evento_id_idx").on(t.eventoId),
  ],
);

export const controlSignos = pgTable(
  "control_signos",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    atencionId: uuid("atencion_id")
      .notNull()
      .references(() => atencionTraslado.id, { onDelete: "restrict" }),
    medidoEn: timestamp("medido_en", { withTimezone: true }).notNull(),
    fc: smallint("fc"),
    sat: smallint("sat"),
    paSistolica: smallint("pa_sistolica"),
    paDiastolica: smallint("pa_diastolica"),
    fr: smallint("fr"),
    temperatura: numeric("temperatura", { precision: 3, scale: 1 }),
    hgt: smallint("hgt"),
    glasgow: smallint("glasgow"),
    registradoPor: uuid("registrado_por")
      .notNull()
      .references(() => usuario.id, { onDelete: "restrict" }),
  },
  (t) => [
    index("control_signos_atencion_id_medido_en_idx").on(t.atencionId, t.medidoEn),
    index("control_signos_registrado_por_idx").on(t.registradoPor),
    check("control_signos_glasgow", sql`glasgow BETWEEN 3 AND 15`),
    check("control_signos_sat", sql`sat BETWEEN 50 AND 100`),
    check("control_signos_fc", sql`fc BETWEEN 20 AND 250`),
    // Rangos de plausibilidad (no clínicos) del Informe 2, Tabla 56 sin cifras: rango de medición de monitores
    // multiparamétricos y glucómetros. Un valor fuera de rango es un error de captura y se vuelve a medir.
    check("control_signos_pa_sistolica", sql`pa_sistolica BETWEEN 30 AND 270`),
    check("control_signos_pa_diastolica", sql`pa_diastolica BETWEEN 10 AND 245`),
    check("control_signos_fr", sql`fr BETWEEN 0 AND 150`),
    check("control_signos_hgt", sql`hgt BETWEEN 20 AND 600`),
    check("control_signos_pa_orden", sql`pa_diastolica <= pa_sistolica`),
    check("control_signos_temperatura", sql`temperatura BETWEEN 25.0 AND 45.0`),
  ],
);

export const incidente = pgTable(
  "incidente",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    atencionId: uuid("atencion_id")
      .notNull()
      .references(() => atencionTraslado.id, { onDelete: "restrict" }),
    tipoIncidenteId: smallint("tipo_incidente_id")
      .notNull()
      .references(() => tipoIncidente.id, { onDelete: "restrict" }),
    ocurridoEn: timestamp("ocurrido_en", { withTimezone: true }).notNull(),
    // RF-37 y D-107.5: descripción obligatoria, con filtro anti-RUN y anti-nombre.
    descripcion: text("descripcion").notNull(),
    impideContinuar: boolean("impide_continuar").notNull(),
  },
  (t) => [
    index("incidente_atencion_id_idx").on(t.atencionId),
    index("incidente_tipo_incidente_id_idx").on(t.tipoIncidenteId),
    check("incidente_descripcion_largo", sql`char_length(descripcion) <= 200`),
  ],
);

export const entregaPaciente = pgTable("entrega_paciente", {
  id: uuid("id").primaryKey().defaultRandom(),
  atencionId: uuid("atencion_id")
    .notNull()
    .unique()
    .references(() => atencionTraslado.id, { onDelete: "restrict" }),
  recintoId: smallint("recinto_id")
    .notNull()
    .references(() => recinto.id, { onDelete: "restrict" }),
  receptorNombre: text("receptor_nombre").notNull(),
  receptorCargo: text("receptor_cargo").notNull(),
  entregadoEn: timestamp("entregado_en", { withTimezone: true }).notNull(),
  conforme: boolean("conforme").notNull(),
  // CU-20 3a: si el receptor no firma conformidad, la observación es obligatoria.
  observacion: text("observacion"),
}, (t) => [
  index("entrega_paciente_recinto_id_idx").on(t.recintoId),
  check("entrega_paciente_receptor_nombre_largo", sql`char_length(receptor_nombre) <= 80`),
  check("entrega_paciente_receptor_cargo_largo", sql`char_length(receptor_cargo) <= 60`),
  check("entrega_paciente_observacion_largo", sql`observacion IS NULL OR char_length(observacion) <= 200`),
  check(
    "entrega_paciente_no_conforme_observacion",
    sql`conforme OR (observacion IS NOT NULL AND btrim(observacion) <> '')`,
  ),
]);

export const auditoriaAcceso = pgTable("auditoria_acceso", {
  id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
  usuarioId: uuid("usuario_id").references(() => usuario.id, { onDelete: "restrict" }),
  accion: text("accion").notNull(),
  recurso: text("recurso"),
  resultado: text("resultado").notNull(),
  ip: inet("ip"),
  userAgent: text("user_agent"),
  ocurridoEn: timestamp("ocurrido_en", { withTimezone: true }).notNull(),
}, (t) => [
  index("auditoria_acceso_usuario_id_idx").on(t.usuarioId),
  // KIN-029 (CU-15): sostiene el orden descendente de la consulta paginada con desempate por id.
  index("auditoria_acceso_ocurrido_en_id_idx").on(t.ocurridoEn, t.id),
  check("auditoria_acceso_accion_largo", sql`char_length(accion) <= 30`),
  check("auditoria_acceso_resultado_largo", sql`char_length(resultado) <= 10`),
  uniqueIndex("auditoria_acceso_cierre_mes_uidx").on(t.recurso).where(sql`${t.accion} = 'cierre_mes'`),
]);

// Sin políticas para clientes: solo el cron de servidor puede leer o insertar el resumen.
export const cierrePeriodo = pgTable("cierre_periodo", {
  periodo: date("periodo").primaryKey(),
  resumen: jsonb("resumen").notNull(),
  generadoEn: timestamp("generado_en", { withTimezone: true }).notNull(),
}, (t) => [
  check("cierre_periodo_primer_dia", sql`extract(day from ${t.periodo}) = 1`),
]).enableRLS();

export const sondaEstado = pgTable("sonda_estado", {
  componente: text("componente").notNull(),
  ok: boolean("ok").notNull(),
  latenciaMs: integer("latencia_ms").notNull(),
  medidoEn: timestamp("medido_en", { withTimezone: true }).notNull(),
}, (t) => [
  primaryKey({ columns: [t.componente, t.medidoEn] }),
  check("sonda_estado_componente_valido", inValues("componente", ["base", "auth"])),
  check("sonda_estado_latencia_no_negativa", sql`${t.latenciaMs} >= 0`),
]).enableRLS();

export const exportacionEstadistica = pgTable("exportacion_estadistica", {
  id: uuid("id").primaryKey().defaultRandom(),
  desde: date("desde").notNull(),
  hasta: date("hasta").notNull(),
  formato: text("formato").notNull(),
  filas: integer("filas").notNull(),
  hashSha256: text("hash_sha256").notNull(),
  generadoPor: uuid("generado_por")
    .notNull()
    .references(() => usuario.id, { onDelete: "restrict" }),
  generadoEn: timestamp("generado_en", { withTimezone: true }).notNull(),
}, (t) => [
  index("exportacion_estadistica_generado_por_idx").on(t.generadoPor),
  check("exportacion_estadistica_formato_largo", sql`char_length(formato) <= 4`),
]);

// Contador de CU-01; solo lo escriben las funciones de la migración 00017.
export const bloqueoLogin = pgTable("bloqueo_login", {
  recurso: text("recurso").primaryKey(),
  fallos: smallint("fallos").notNull().default(0),
  bloqueadoHasta: timestamp("bloqueado_hasta", { withTimezone: true }),
}, (t) => [
  check("bloqueo_login_recurso_largo", sql`char_length(${t.recurso}) <= 80`),
  check("bloqueo_login_fallos_no_negativos", sql`${t.fallos} >= 0`),
]);
