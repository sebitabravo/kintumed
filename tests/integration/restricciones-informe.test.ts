import { afterAll, beforeAll, expect, test } from "vitest";
import { aplicarMigraciones, assertSetupReady, pool } from "./_bootstrap";

type ConstraintKind = "p" | "u" | "f";
type Constraint = {
  kind: ConstraintKind;
  table_name: string;
  columns: string[];
  foreign_schema_name: string | null;
  foreign_table_name: string | null;
  foreign_columns: string[] | null;
};

// Contrato literal de las Figuras 18–22 del Informe 2; no se deriva del esquema Drizzle.
const EXPECTED_PRIMARY_KEYS = [
  "rol(id)",
  "usuario(id)",
  "dispositivo(id)",
  "evento(id)",
  "auditoria_acceso(id)",
  "solicitud_traslado(id)",
  "paciente(id)",
  "solicitud_requerimiento(solicitud_id,requerimiento_id)",
  "intento_cama(id)",
  "tripulante_atencion(atencion_id,usuario_id)",
  "documento_atencion(atencion_id,documento_tipo_id)",
  "preparacion_atencion(atencion_id,preparacion_tipo_id)",
  "hito_atencion(id)",
  "atencion_traslado(id)",
  "control_signos(id)",
  "incidente(id)",
  "entrega_paciente(id)",
  "via_ingreso(id)",
  "clave_traslado(id)",
  "motivo_suspension(id)",
  "motivo_rechazo(id)", // D-55: catálogo oficial de la unidad, fuera de las Figuras 18–22
  "tipo_movil(id)",
  "recinto(id)",
  "servicio(id)",
  "requerimiento(id)",
  "movil(id)",
  "base(id)",
  "tipo_hito(id)",
  "documento_tipo(id)",
  "preparacion_tipo(id)",
  "tipo_incidente(id)",
  "exportacion_estadistica(id)",
] as const;

const EXPECTED_UNIQUE_KEYS = [
  "rol(codigo)",
  "solicitud_traslado(folio)",
  "paciente(codigo_sintetico)",
  "atencion_traslado(solicitud_id)",
  "atencion_traslado(numero_fat)",
  "hito_atencion(atencion_id,tipo_hito_id)",
  "entrega_paciente(atencion_id)",
  "via_ingreso(nombre)",
  "tipo_movil(codigo)",
  "recinto(codigo)",
  "requerimiento(codigo)",
  "movil(numero)",
  "base(codigo)",
  "tipo_hito(codigo)",
  "documento_tipo(nombre)",
  "preparacion_tipo(codigo)",
  "preparacion_tipo(nombre)",
  "tipo_incidente(nombre)",
  "motivo_suspension(nombre)",
  "motivo_rechazo(nombre)", // D-55
] as const;

const EXPECTED_FOREIGN_KEYS = [
  "usuario(rol_id)->rol(id)",
  "dispositivo(usuario_id)->usuario(id)",
  "solicitud_traslado(via_ingreso_id)->via_ingreso(id)",
  "solicitud_traslado(operadora_id)->usuario(id)",
  "solicitud_traslado(clave_id)->clave_traslado(id)",
  "solicitud_traslado(servicio_origen_id)->servicio(id)",
  "solicitud_traslado(paciente_id)->paciente(id)",
  "solicitud_traslado(destino_solicitado_id)->recinto(id)",
  "solicitud_traslado(destino_final_id)->recinto(id)",
  "solicitud_traslado(tipo_movil_req_id)->tipo_movil(id)",
  "solicitud_traslado(clave_final_id)->clave_traslado(id)",
  "solicitud_traslado(motivo_suspension_id)->motivo_suspension(id)",
  "solicitud_traslado(solicitud_origen_id)->solicitud_traslado(id)",
  "solicitud_requerimiento(solicitud_id)->solicitud_traslado(id)",
  "solicitud_requerimiento(requerimiento_id)->requerimiento(id)",
  "intento_cama(solicitud_id)->solicitud_traslado(id)",
  "intento_cama(recinto_id)->recinto(id)",
  "intento_cama(gestor_id)->usuario(id)",
  "atencion_traslado(solicitud_id)->solicitud_traslado(id)",
  "atencion_traslado(movil_id)->movil(id)",
  "atencion_traslado(despachador_id)->usuario(id)",
  "tripulante_atencion(atencion_id)->atencion_traslado(id)",
  "tripulante_atencion(usuario_id)->usuario(id)",
  "documento_atencion(atencion_id)->atencion_traslado(id)",
  "documento_atencion(documento_tipo_id)->documento_tipo(id)",
  "preparacion_atencion(atencion_id)->atencion_traslado(id)",
  "preparacion_atencion(preparacion_tipo_id)->preparacion_tipo(id)",
  "evento(actor_id)->usuario(id)",
  "evento(dispositivo_id)->dispositivo(id)",
  "hito_atencion(atencion_id)->atencion_traslado(id)",
  "hito_atencion(tipo_hito_id)->tipo_hito(id)",
  "hito_atencion(registrado_por)->usuario(id)",
  "hito_atencion(evento_id)->evento(id)",
  "control_signos(atencion_id)->atencion_traslado(id)",
  "incidente(atencion_id)->atencion_traslado(id)",
  "incidente(tipo_incidente_id)->tipo_incidente(id)",
  "entrega_paciente(atencion_id)->atencion_traslado(id)",
  "entrega_paciente(recinto_id)->recinto(id)",
  "auditoria_acceso(usuario_id)->usuario(id)",
  "movil(tipo_movil_id)->tipo_movil(id)",
  "movil(base_id)->base(id)",
  "servicio(recinto_id)->recinto(id)",
  "exportacion_estadistica(generado_por)->usuario(id)",
] as const;

const ALLOWED_EXTRA_PRIMARY_KEYS = [
  // PK técnica CU-01: src/db/schema.ts:551; drizzle/0008_famous_ozymandias.sql:1-2; lógica Supabase 00017 (D-38).
  // Figuras 18–22 omiten la tabla; pendiente de revisión del owner.
  "bloqueo_login(recurso)",
  // Tabla agregada por el repositorio para el corte mensual (D-117/KIN-030), no declarada en el Informe 2.
  // Solo tiene PK; no declara UK ni FK.
  "cierre_periodo(periodo)",
  // Clave técnica de las muestras de disponibilidad; no pertenece al modelo del Informe 2.
  "sonda_estado(componente,medido_en)",
] as const;

const ALLOWED_EXTRA_UNIQUE_KEYS = [
  // UK: src/db/schema.ts:79; drizzle/0000_shocking_blue_blade.sql:31.
  // Figura 22 no la dibuja; pendiente de revisión del owner.
  "base(nombre)",
  // UK: src/db/schema.ts:89; drizzle/0000_shocking_blue_blade.sql:181.
  // Figura 21 no la dibuja; pendiente de revisión del owner.
  "recinto(nombre)",
  // UK: src/db/schema.ts:112; drizzle/0000_shocking_blue_blade.sql:190.
  // Figura 21 no la dibuja; pendiente de revisión del owner.
  "requerimiento(nombre)",
] as const;

const ALLOWED_EXTRA_FOREIGN_KEYS = [
  // FK: src/db/schema.ts:466; drizzle/0000_shocking_blue_blade.sql:294.
  // Figura 20 no la dibuja; pendiente de revisión del owner.
  "control_signos(registrado_por)->usuario(id)",
  // FK opcional: src/db/schema.ts:192; drizzle/0000_shocking_blue_blade.sql:331.
  // Figuras 18 y 22 la omiten; pendiente de revisión del owner.
  "usuario(base_id)->base(id)",
] as const;

// El fixture de este contrato no crea una cuenta Auth con el UUID sintético de public.usuario.
const DOCUMENTED_ABSENT_AUTH_FOREIGN_KEY = "usuario(id)->auth.users(id)";

let setupError: unknown;

beforeAll(async () => {
  try {
    await aplicarMigraciones();
  } catch (error) {
    setupError = error;
  }
});

afterAll(async () => {
  await pool.end();
});

function keyOf(constraint: Constraint): string {
  const cols = constraint.columns.join(",");
  if (constraint.kind !== "f") return `${constraint.table_name}(${cols})`;
  const targetSchema = constraint.foreign_schema_name === "public" ? "" : `${constraint.foreign_schema_name}.`;
  return `${constraint.table_name}(${cols})->${targetSchema}${constraint.foreign_table_name}` +
    `(${constraint.foreign_columns?.join(",")})`;
}

test("matches Informe 2 primary, unique, and foreign-key constraints exactly", async () => {
  assertSetupReady(setupError);
  const { rows } = await pool.query<Constraint>(
    `SELECT constraint_row.contype AS kind,
            table_row.relname AS table_name,
            to_json(ARRAY(
              SELECT attribute_row.attname
              FROM unnest(constraint_row.conkey) WITH ORDINALITY AS key_column(attnum, position)
              JOIN pg_attribute AS attribute_row
                ON attribute_row.attrelid = table_row.oid AND attribute_row.attnum = key_column.attnum
              ORDER BY key_column.position
            )) AS columns,
            foreign_namespace.nspname AS foreign_schema_name,
            foreign_table.relname AS foreign_table_name,
            CASE WHEN constraint_row.contype = 'f' THEN to_json(ARRAY(
              SELECT attribute_row.attname
              FROM unnest(constraint_row.confkey) WITH ORDINALITY AS key_column(attnum, position)
              JOIN pg_attribute AS attribute_row
                ON attribute_row.attrelid = foreign_table.oid AND attribute_row.attnum = key_column.attnum
              ORDER BY key_column.position
            )) ELSE NULL END AS foreign_columns
     FROM pg_constraint AS constraint_row
     JOIN pg_class AS table_row ON table_row.oid = constraint_row.conrelid
     JOIN pg_namespace AS namespace_row ON namespace_row.oid = table_row.relnamespace
     LEFT JOIN pg_class AS foreign_table ON foreign_table.oid = constraint_row.confrelid
     LEFT JOIN pg_namespace AS foreign_namespace ON foreign_namespace.oid = foreign_table.relnamespace
     WHERE namespace_row.nspname = 'public' AND constraint_row.contype IN ('p', 'u', 'f')
     ORDER BY constraint_row.contype, table_row.relname, constraint_row.conname`,
  );

  const expectedByKind: Record<ConstraintKind, readonly string[]> = {
    p: [...EXPECTED_PRIMARY_KEYS, ...ALLOWED_EXTRA_PRIMARY_KEYS],
    u: [...EXPECTED_UNIQUE_KEYS, ...ALLOWED_EXTRA_UNIQUE_KEYS],
    f: [...EXPECTED_FOREIGN_KEYS, ...ALLOWED_EXTRA_FOREIGN_KEYS],
  };
  const actualByKind: Record<ConstraintKind, string[]> = { p: [], u: [], f: [] };
  for (const row of rows) actualByKind[row.kind].push(keyOf(row));

  const comparison = (kind: ConstraintKind) => {
    const expected = [...expectedByKind[kind]].sort();
    const actual = actualByKind[kind].sort();
    return {
      expectedCount: expected.length,
      actualCount: actual.length,
      missing: expected.filter((item) => !actual.includes(item)),
      extra: actual.filter((item) => !expected.includes(item)),
    };
  };
  const authConstraintPresent = rows.some(
    (row) => row.kind === "f" && keyOf(row) === DOCUMENTED_ABSENT_AUTH_FOREIGN_KEY,
  );
  const actual = {
    primaryKeys: comparison("p"),
    uniqueKeys: comparison("u"),
    foreignKeys: comparison("f"),
  };

  expect(actual).toEqual({
    primaryKeys: { expectedCount: 35, actualCount: 35, missing: [], extra: [] },
    uniqueKeys: { expectedCount: 23, actualCount: 23, missing: [], extra: [] },
    foreignKeys: { expectedCount: 45, actualCount: 45, missing: [], extra: [] },
  });
  expect(authConstraintPresent, `Unexpected auth FK found: ${DOCUMENTED_ABSENT_AUTH_FOREIGN_KEY}`).toBe(false);
});
