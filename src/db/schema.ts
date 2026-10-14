import { sql, type SQL } from "drizzle-orm";
import {
  boolean,
  check,
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";
import { CARE_STATES, CREW_DUTIES, REQUEST_STATES } from "./enums";

// CHECK `columna IN (...)` built from enums.ts so the DDL never drifts from the TS source.
const inValues = (column: string, values: readonly string[]): SQL =>
  sql.raw(`${column} IN (${values.map((value) => `'${value}'`).join(", ")})`);

export const rol = pgTable("rol", {
  code: text("code").primaryKey(),
});

export const tipoMovil = pgTable("tipo_movil", {
  code: text("code").primaryKey(),
});

export const tipoHito = pgTable("tipo_hito", {
  code: text("code").primaryKey(),
});

export const claveTraslado = pgTable("clave_traslado", {
  // Seeds live in KIN-006; claves 8 y 11 pendientes de KIN-042.
  numero: integer("numero").primaryKey(),
});

export const base = pgTable("base", {
  id: uuid("id").primaryKey().defaultRandom(),
  nombre: text("nombre").notNull().unique(),
});

export const recinto = pgTable("recinto", {
  id: uuid("id").primaryKey().defaultRandom(),
  nombre: text("nombre").notNull().unique(),
  tipo: text("tipo").notNull(),
});

export const viaIngreso = pgTable("via_ingreso", {
  id: uuid("id").primaryKey().defaultRandom(),
  nombre: text("nombre").notNull().unique(),
});

export const motivoSuspension = pgTable("motivo_suspension", {
  id: uuid("id").primaryKey().defaultRandom(),
  nombre: text("nombre").notNull().unique(),
});

export const requerimiento = pgTable("requerimiento", {
  id: uuid("id").primaryKey().defaultRandom(),
  nombre: text("nombre").notNull().unique(),
});

export const documentoTipo = pgTable("documento_tipo", {
  id: uuid("id").primaryKey().defaultRandom(),
  nombre: text("nombre").notNull().unique(),
});

export const tipoIncidente = pgTable("tipo_incidente", {
  id: uuid("id").primaryKey().defaultRandom(),
  nombre: text("nombre").notNull().unique(),
});

export const servicio = pgTable("servicio", {
  id: uuid("id").primaryKey().defaultRandom(),
  recintoId: uuid("recinto_id")
    .notNull()
    .references(() => recinto.id),
  nombre: text("nombre").notNull(),
});

export const movil = pgTable("movil", {
  id: uuid("id").primaryKey().defaultRandom(),
  numero: text("numero").notNull().unique(),
  tipo: text("tipo")
    .notNull()
    .references(() => tipoMovil.code),
  baseId: uuid("base_id")
    .notNull()
    .references(() => base.id),
});

export const paciente = pgTable(
  "paciente",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    codigoSintetico: text("codigo_sintetico").notNull().unique(),
    // Solo sintético por diseño: sin columnas de nombre/RUT/apellidos en el DDL.
    esSintetico: boolean("es_sintetico").notNull().default(true),
    prevision: text("prevision"),
    edad: integer("edad"),
  },
  () => [
    check("paciente_codigo_formato", sql`codigo_sintetico ~ '^PAC-[0-9]+$'`),
    check("paciente_sintetico", sql`es_sintetico IS TRUE`),
  ],
);

export const usuario = pgTable("usuario", {
  // El id replica auth.users.id por convención; sin FK entre esquemas.
  id: uuid("id").primaryKey().defaultRandom(),
  rolId: text("rol_id")
    .notNull()
    .references(() => rol.code),
  baseId: uuid("base_id").references(() => base.id),
});

export const dispositivo = pgTable("dispositivo", {
  id: uuid("id").primaryKey().defaultRandom(),
  nombre: text("nombre").notNull(),
});

export const solicitudTraslado = pgTable(
  "solicitud_traslado",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    folio: text("folio").notNull().unique(),
    recibidaEn: timestamp("recibida_en", { withTimezone: true }).notNull(),
    viaIngresoId: uuid("via_ingreso_id")
      .notNull()
      .references(() => viaIngreso.id),
    operadoraId: uuid("operadora_id")
      .notNull()
      .references(() => usuario.id),
    claveTrasladoId: integer("clave_traslado_id")
      .notNull()
      .references(() => claveTraslado.numero),
    servicioOrigenId: uuid("servicio_origen_id")
      .notNull()
      .references(() => servicio.id),
    pacienteId: uuid("paciente_id")
      .notNull()
      .references(() => paciente.id),
    destinoSolicitadoId: uuid("destino_solicitado_id")
      .notNull()
      .references(() => recinto.id),
    destinoFinalId: uuid("destino_final_id").references(() => recinto.id),
    tipoMovilReq: text("tipo_movil_req").references(() => tipoMovil.code),
    estado: text("estado").notNull(),
    claveFinalId: integer("clave_final_id").references(() => claveTraslado.numero),
    motivoSuspensionId: uuid("motivo_suspension_id").references(() => motivoSuspension.id),
    // Return type breaks the circular inference of the self reference.
    solicitudOrigenId: uuid("solicitud_origen_id").references((): AnyPgColumn => solicitudTraslado.id),
  },
  () => [check("solicitud_traslado_estado", inValues("estado", REQUEST_STATES))],
);

export const solicitudRequerimiento = pgTable(
  "solicitud_requerimiento",
  {
    solicitudId: uuid("solicitud_id")
      .notNull()
      .references(() => solicitudTraslado.id),
    requerimientoId: uuid("requerimiento_id")
      .notNull()
      .references(() => requerimiento.id),
  },
  (t) => [primaryKey({ columns: [t.solicitudId, t.requerimientoId] })],
);

export const intentoCama = pgTable("intento_cama", {
  id: uuid("id").primaryKey().defaultRandom(),
  solicitudId: uuid("solicitud_id")
    .notNull()
    .references(() => solicitudTraslado.id),
  recintoId: uuid("recinto_id")
    .notNull()
    .references(() => recinto.id),
  gestorId: uuid("gestor_id")
    .notNull()
    .references(() => usuario.id),
  resultado: text("resultado").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
});

export const atencionTraslado = pgTable(
  "atencion_traslado",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    solicitudId: uuid("solicitud_id")
      .notNull()
      .unique()
      .references(() => solicitudTraslado.id),
    numeroFat: text("numero_fat").notNull().unique(),
    movilId: uuid("movil_id").references(() => movil.id),
    despachadorId: uuid("despachador_id").references(() => usuario.id),
    estado: text("estado").notNull(),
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
    documentoTipoId: uuid("documento_tipo_id")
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
    tipoHitoId: text("tipo_hito_id")
      .notNull()
      .references(() => tipoHito.code),
    eventoId: uuid("evento_id").references(() => evento.id),
    registradoEn: timestamp("registrado_en", { withTimezone: true }).notNull(),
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
    glasgow: integer("glasgow").notNull(),
    satO2: integer("sat_o2").notNull(),
    fc: integer("fc").notNull(),
    registradoEn: timestamp("registrado_en", { withTimezone: true }).notNull(),
  },
  () => [
    check("control_signos_glasgow", sql`glasgow BETWEEN 3 AND 15`),
    check("control_signos_sat_o2", sql`sat_o2 BETWEEN 50 AND 100`),
    check("control_signos_fc", sql`fc BETWEEN 20 AND 250`),
  ],
);

export const incidente = pgTable("incidente", {
  id: uuid("id").primaryKey().defaultRandom(),
  atencionId: uuid("atencion_id")
    .notNull()
    .references(() => atencionTraslado.id),
  tipoIncidenteId: uuid("tipo_incidente_id")
    .notNull()
    .references(() => tipoIncidente.id),
  impideContinuar: boolean("impide_continuar").notNull(),
  detalle: text("detalle").notNull(),
});

export const entregaPaciente = pgTable(
  "entrega_paciente",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    atencionId: uuid("atencion_id")
      .notNull()
      .unique()
      .references(() => atencionTraslado.id),
    // Código sintético del receptor (REC-n); nunca nombre ni RUT.
    receptorCodigo: text("receptor_codigo").notNull(),
    receptorCargo: text("receptor_cargo").notNull(),
    entregadoEn: timestamp("entregado_en", { withTimezone: true }).notNull(),
  },
  () => [check("entrega_paciente_receptor_codigo_formato", sql`receptor_codigo ~ '^REC-[0-9]+$'`)],
);

export const auditoriaAcceso = pgTable("auditoria_acceso", {
  id: uuid("id").primaryKey().defaultRandom(),
  usuarioId: uuid("usuario_id")
    .notNull()
    .references(() => usuario.id),
  accion: text("accion").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
});

export const exportacionEstadistica = pgTable("exportacion_estadistica", {
  id: uuid("id").primaryKey().defaultRandom(),
  periodo: text("periodo").notNull(),
  hashSha256: text("hash_sha256").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
});
