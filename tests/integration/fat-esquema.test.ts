import { afterAll, expect, test } from "vitest";
import { pool } from "./_bootstrap";

afterAll(async () => { await pool.end(); });

test("preparacion_tipo has the catalog columns and vigente defaults to true", async () => {
  const { rows } = await pool.query(
    `SELECT column_name, data_type, is_nullable, column_default
     FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'preparacion_tipo'
     ORDER BY ordinal_position`,
  );
  expect(rows).toEqual([
    { column_name: "id", data_type: "smallint", is_nullable: "NO", column_default: null },
    { column_name: "codigo", data_type: "text", is_nullable: "NO", column_default: null },
    { column_name: "nombre", data_type: "text", is_nullable: "NO", column_default: null },
    { column_name: "vigente", data_type: "boolean", is_nullable: "NO", column_default: "true" },
  ]);
});

test("preparacion_tipo enforces its primary key, unique names and length checks", async () => {
  const { rows } = await pool.query<{ definition: string }>(
    `SELECT pg_get_constraintdef(c.oid) AS definition FROM pg_constraint c
     JOIN pg_class t ON t.oid = c.conrelid JOIN pg_namespace n ON n.oid = t.relnamespace
     WHERE n.nspname = 'public' AND t.relname = 'preparacion_tipo'`,
  );
  const definitions = rows.map(({ definition }) => definition);
  expect(definitions).toEqual(expect.arrayContaining([
    "PRIMARY KEY (id)", "UNIQUE (codigo)", "UNIQUE (nombre)",
    "CHECK ((char_length(codigo) <= 15))", "CHECK ((char_length(nombre) <= 60))",
  ]));
});

test("preparacion_atencion has a composite primary key and indexed foreign keys", async () => {
  const { rows } = await pool.query<{ definition: string }>(
    `SELECT pg_get_constraintdef(c.oid) AS definition FROM pg_constraint c
     JOIN pg_class t ON t.oid = c.conrelid JOIN pg_namespace n ON n.oid = t.relnamespace
     WHERE n.nspname = 'public' AND t.relname = 'preparacion_atencion'`,
  );
  expect(rows.map(({ definition }) => definition)).toEqual(expect.arrayContaining([
    "PRIMARY KEY (atencion_id, preparacion_tipo_id)",
    "FOREIGN KEY (atencion_id) REFERENCES atencion_traslado(id) ON DELETE RESTRICT",
    "FOREIGN KEY (preparacion_tipo_id) REFERENCES preparacion_tipo(id) ON DELETE RESTRICT",
  ]));
  const indexes = await pool.query<{ indexdef: string }>(
    "SELECT indexdef FROM pg_indexes WHERE schemaname = 'public' AND tablename = 'preparacion_atencion'",
  );
  expect(indexes.rows.map(({ indexdef }) => indexdef)).toEqual(expect.arrayContaining([
    expect.stringContaining("(preparacion_tipo_id)"), expect.stringContaining("(atencion_id, preparacion_tipo_id)"),
  ]));
});

test("RF-39 keeps attention data referenced rather than copied from the request", async () => {
  const { rows } = await pool.query<{ column_name: string }>(
    `SELECT column_name FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'atencion_traslado' ORDER BY ordinal_position`,
  );
  expect(rows.map(({ column_name }) => column_name)).toEqual([
    "id", "solicitud_id", "numero_fat", "movil_id", "despachador_id", "estado", "observaciones_traslado", "cerrada_en",
  ]);
});
