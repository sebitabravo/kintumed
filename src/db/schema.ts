import { sql, type SQL } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  date,
  inet,
  integer,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  unique,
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
} from "./enums";

// CHECK `columna IN (...)` built from enums.ts so the DDL never drifts from the TS source.
const inValues = (column: string, values: readonly string[]): SQL =>
  sql.raw(`${column} IN (${values.map((value) => `'${value}'`).join(", ")})`);

// PK smallint en catálogos y bigint en auditoría según el diccionario; uuid en el resto.
export const rol = pgTable("rol", {
  id: smallint("id").primaryKey(),
  codigo: text("codigo").notNull().unique(),
  nombre: text("nombre").notNull(),
  descripcion: text("descripcion"),
});

export const tipoMovil = pgTable("tipo_movil", {
  id: smallint("id").primaryKey(),
  codigo: text("codigo").notNull().unique(),
  nombre: text("nombre").notNull(),
  dotacionMinima: text("dotacion_minima"),
});

export const tipoHito = pgTable("tipo_hito", {
  id: smallint("id").primaryKey(),
  codigo: text("codigo").notNull().unique(),
  orden: smallint("orden").notNull(),
});

export const claveTraslado = pgTable(
  "clave_traslado",
  {
    // El id es el número de clave usado por la unidad; seeds en KIN-006 y claves 8 y 11
    // pendientes de KIN-042.
    id: smallint("id").primaryKey(),
    descripcion: text("descripcion").notNull(),
    tipo: text("tipo").notNull(),
    requiereCama: boolean("requiere_cama").notNull(),
    vigente: boolean("vigente").notNull(),
  },
  () => [check("clave_traslado_tipo", inValues("tipo", CLAVE_TYPES))],
);

export const base = pgTable("base", {
  id: smallint("id").primaryKey(),
  codigo: text("codigo").notNull().unique(),
  nombre: text("nombre").notNull().unique(),
});

export const recinto = pgTable("recinto", {
  id: smallint("id").primaryKey(),
  codigo: text("codigo").notNull().unique(),
  nombre: text("nombre").notNull().unique(),
  tipo: text("tipo").notNull(),
  comuna: text("comuna"),
});

export const viaIngreso = pgTable("via_ingreso", {
  id: smallint("id").primaryKey(),
  nombre: text("nombre").notNull().unique(),
});

export const motivoSuspension = pgTable("motivo_suspension", {
  id: smallint("id").primaryKey(),
  nombre: text("nombre").notNull().unique(),
});

export const requerimiento = pgTable("requerimiento", {
  id: smallint("id").primaryKey(),
  codigo: text("codigo").notNull().unique(),
  nombre: text("nombre").notNull().unique(),
  categoria: text("categoria").notNull(),
});

export const documentoTipo = pgTable("documento_tipo", {
  id: smallint("id").primaryKey(),
  nombre: text("nombre").notNull().unique(),
});

export const tipoIncidente = pgTable("tipo_incidente", {
  id: smallint("id").primaryKey(),
  nombre: text("nombre").notNull().unique(),
  impideContinuarDef: boolean("impide_continuar_def").notNull(),
});

export const servicio = pgTable("servicio", {
  id: smallint("id").primaryKey(),
  recintoId: smallint("recinto_id")
    .notNull()
    .references(() => recinto.id),
  nombre: text("nombre").notNull(),
  anexo: text("anexo"),
});

export const movil = pgTable(
  "movil",
  {
    id: smallint("id").primaryKey(),
    numero: text("numero").notNull().unique(),
    tipoMovilId: smallint("tipo_movil_id")
      .notNull()
      .references(() => tipoMovil.id),
    baseId: smallint("base_id")
      .notNull()
      .references(() => base.id),
    estado: text("estado").notNull(),
  },
  () => [check("movil_estado", inValues("estado", MOVIL_STATES))],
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
  ],
);

export const usuario = pgTable("usuario", {
  // El id replica auth.users.id por convención; sin FK entre esquemas.
  id: uuid("id").primaryKey(),
  rolId: smallint("rol_id")
    .notNull()
    .references(() => rol.id),
  nombreVisible: text("nombre_visible").notNull(),
  cargo: text("cargo"),
  baseId: smallint("base_id").references(() => base.id),
  activo: boolean("activo").notNull(),
  creadoEn: timestamp("creado_en", { withTimezone: true }).notNull(),
});

export const dispositivo = pgTable("dispositivo", {
  id: uuid("id").primaryKey().defaultRandom(),
  usuarioId: uuid("usuario_id")
    .notNull()
    .references(() => usuario.id),
  etiqueta: text("etiqueta"),
  ultimoSyncEn: timestamp("ultimo_sync_en", { withTimezone: true }),
});

export const solicitudTraslado = pgTable(
  "solicitud_traslado",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    folio: integer("folio").notNull().unique(),
    recibidaEn: timestamp("recibida_en", { withTimezone: true }).notNull(),
    viaIngresoId: smallint("via_ingreso_id")
      .notNull()
      .references(() => viaIngreso.id),
    operadoraId: uuid("operadora_id")
      .notNull()
      .references(() => usuario.id),
    claveId: smallint("clave_id")
      .notNull()
      .references(() => claveTraslado.id),
    servicioOrigenId: smallint("servicio_origen_id")
      .notNull()
      .references(() => servicio.id),
    salaCamaOrigen: text("sala_cama_origen"),
    solicitanteCargo: text("solicitante_cargo"),
    pacienteId: uuid("paciente_id")
      .notNull()
      .references(() => paciente.id),
    diagnosticoResumen: text("diagnostico_resumen"),
    destinoSolicitadoId: smallint("destino_solicitado_id")
      .notNull()
      .references(() => recinto.id),
    destinoFinalId: smallint("destino_final_id").references(() => recinto.id),
    servicioSalaCamaDestino: text("servicio_sala_cama_destino"),
    diasEspera: smallint("dias_espera"),
    programadaPara: timestamp("programada_para", { withTimezone: true }),
    tipoMovilReqId: smallint("tipo_movil_req_id")
      .notNull()
      .references(() => tipoMovil.id),
    estado: text("estado").notNull(),
    claveFinalId: smallint("clave_final_id").references(() => claveTraslado.id),
    motivoSuspensionId: smallint("motivo_suspension_id").references(() => motivoSuspension.id),
    // Return type breaks the circular inference of the self reference.
    solicitudOrigenId: uuid("solicitud_origen_id").references((): AnyPgColumn => solicitudTraslado.id),
    observaciones: text("observaciones"),
    creadaEn: timestamp("creada_en", { withTimezone: true }).notNull(),
  },
  () => [check("solicitud_traslado_estado", inValues("estado", REQUEST_STATES))],
);

export const solicitudRequerimiento = pgTable(
  "solicitud_requerimiento",
  {
    solicitudId: uuid("solicitud_id")
      .notNull()
      .references(() => solicitudTraslado.id),
    requerimientoId: smallint("requerimiento_id")
      .notNull()
      .references(() => requerimiento.id),
    detalle: text("detalle"),
  },
  (t) => [primaryKey({ columns: [t.solicitudId, t.requerimientoId] })],
);

export const intentoCama = pgTable(
  "intento_cama",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    solicitudId: uuid("solicitud_id")
      .notNull()
      .references(() => solicitudTraslado.id),
    recintoId: smallint("recinto_id")
      .notNull()
      .references(() => recinto.id),
    consultadoEn: timestamp("consultado_en", { withTimezone: true }).notNull(),
    receptorCargo: text("receptor_cargo"),
    resultado: text("resultado").notNull(),
    gestorId: uuid("gestor_id")
      .notNull()
      .references(() => usuario.id),
  },
  () => [check("intento_cama_resultado", inValues("resultado", ATTEMPT_RESULTS))],
);

export const atencionTraslado = pgTable(
  "atencion_traslado",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    solicitudId: uuid("solicitud_id")
      .notNull()
      .unique()
      .references(() => solicitudTraslado.id),
    numeroFat: integer("numero_fat").notNull().unique(),
    movilId: smallint("movil_id")
      .notNull()
      .references(() => movil.id),
    despachadorId: uuid("despachador_id")
      .notNull()
      .references(() => usuario.id),
    estado: text("estado").notNull(),
    observacionesTraslado: text("observaciones_traslado"),
    cerradaEn: timestamp("cerrada_en", { withTimezone: true }),
  },
  () => [check("atencion_traslado_estado", inValues("estado", CARE_STATES))],
);

export const tripulanteAtencion = pgTable(
  "tripulante_atencion",
  {
    atencionId: uuid("atencion_id")
      .notNull()
      .references(() => atencionTraslado.id),
    usuarioId: uuid("usuario_id")
      .notNull()
      .references(() => usuario.id),
    funcion: text("funcion").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.atencionId, t.usuarioId] }),
    check("tripulante_atencion_funcion", inValues("funcion", CREW_DUTIES)),
  ],
);

export const documentoAtencion = pgTable(
  "documento_atencion",
  {
    atencionId: uuid("atencion_id")
      .notNull()
      .references(() => atencionTraslado.id),
    documentoTipoId: smallint("documento_tipo_id")
      .notNull()
      .references(() => documentoTipo.id),
  },
  (t) => [primaryKey({ columns: [t.atencionId, t.documentoTipoId] })],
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
    .references(() => usuario.id),
  dispositivoId: uuid("dispositivo_id").references(() => dispositivo.id),
  origen: text("origen").notNull(),
  ocurridoEn: timestamp("ocurrido_en", { withTimezone: true }).notNull(),
  recibidoEn: timestamp("recibido_en", { withTimezone: true }).notNull(),
});

export const hitoAtencion = pgTable(
  "hito_atencion",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    atencionId: uuid("atencion_id")
      .notNull()
      .references(() => atencionTraslado.id),
    tipoHitoId: smallint("tipo_hito_id")
      .notNull()
      .references(() => tipoHito.id),
    ocurridoEn: timestamp("ocurrido_en", { withTimezone: true }).notNull(),
    registradoPor: uuid("registrado_por")
      .notNull()
      .references(() => usuario.id),
    eventoId: uuid("evento_id")
      .notNull()
      .references(() => evento.id),
  },
  (t) => [unique("hito_atencion_atencion_tipo_uk").on(t.atencionId, t.tipoHitoId)],
);

export const controlSignos = pgTable(
  "control_signos",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    atencionId: uuid("atencion_id")
      .notNull()
      .references(() => atencionTraslado.id),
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
      .references(() => usuario.id),
  },
  () => [
    check("control_signos_glasgow", sql`glasgow BETWEEN 3 AND 15`),
    check("control_signos_sat", sql`sat BETWEEN 50 AND 100`),
    check("control_signos_fc", sql`fc BETWEEN 20 AND 250`),
  ],
);

export const incidente = pgTable("incidente", {
  id: uuid("id").primaryKey().defaultRandom(),
  atencionId: uuid("atencion_id")
    .notNull()
    .references(() => atencionTraslado.id),
  tipoIncidenteId: smallint("tipo_incidente_id")
    .notNull()
    .references(() => tipoIncidente.id),
  ocurridoEn: timestamp("ocurrido_en", { withTimezone: true }).notNull(),
  descripcion: text("descripcion").notNull(),
  impideContinuar: boolean("impide_continuar").notNull(),
});

export const entregaPaciente = pgTable("entrega_paciente", {
  id: uuid("id").primaryKey().defaultRandom(),
  atencionId: uuid("atencion_id")
    .notNull()
    .unique()
    .references(() => atencionTraslado.id),
  recintoId: smallint("recinto_id")
    .notNull()
    .references(() => recinto.id),
  receptorNombre: text("receptor_nombre").notNull(),
  receptorCargo: text("receptor_cargo").notNull(),
  entregadoEn: timestamp("entregado_en", { withTimezone: true }).notNull(),
  conforme: boolean("conforme").notNull(),
});

export const auditoriaAcceso = pgTable("auditoria_acceso", {
  id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
  usuarioId: uuid("usuario_id").references(() => usuario.id),
  accion: text("accion").notNull(),
  recurso: text("recurso"),
  resultado: text("resultado").notNull(),
  ip: inet("ip"),
  userAgent: text("user_agent"),
  ocurridoEn: timestamp("ocurrido_en", { withTimezone: true }).notNull(),
});

export const exportacionEstadistica = pgTable("exportacion_estadistica", {
  id: uuid("id").primaryKey().defaultRandom(),
  desde: date("desde").notNull(),
  hasta: date("hasta").notNull(),
  formato: text("formato").notNull(),
  filas: integer("filas").notNull(),
  hashSha256: text("hash_sha256").notNull(),
  generadoPor: uuid("generado_por")
    .notNull()
    .references(() => usuario.id),
  generadoEn: timestamp("generado_en", { withTimezone: true }).notNull(),
});
