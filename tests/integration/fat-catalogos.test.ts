import { afterAll, expect, test } from "vitest";
import { pool } from "./_bootstrap";

afterAll(async () => { await pool.end(); });

const preparation = [
  ["LIMPIO", "Paciente limpio"], ["VESTIDO", "Vestido"], ["PANALES", "Pañales"],
  ["UTILES_ASEO", "Útiles de aseo"], ["PROTESIS_DENTAL", "Prótesis dental"], ["ANTEOJOS", "Anteojos"],
  ["DOCUMENTOS", "Documentos"], ["DINERO", "Dinero"], ["CELULAR", "Celular"],
  ["CORREAS_ARNES", "Uso de correas/arnés"], ["CINTURON", "Uso cinturón de seguridad"],
];
const documents = [
  "Interconsulta", "Carta de respaldo", "Compra de servicios", "Epicrisis", "Ficha clínica", "DAU",
  "Carnet de alta", "Carnet control embarazo", "Consentimiento informado", "RX", "Receta", "TAC", "RNM",
  "Exámenes", "Hora a control", "Ingreso a CONAC",
];

test("RF-10 loads precisely the eleven preparation items from the FAT", async () => {
  const { rows } = await pool.query(
    "SELECT id, codigo, nombre, vigente FROM public.preparacion_tipo WHERE id < 30000 ORDER BY id",
  );
  expect(rows).toEqual(preparation.map(([codigo, nombre], index) => ({ id: index + 1, codigo, nombre, vigente: true })));
});

test("RF-32 loads sixteen document labels without inventing Otros or vigente", async () => {
  const { rows } = await pool.query(
    "SELECT id, nombre FROM public.documento_tipo WHERE id < 30000 ORDER BY id",
  );
  expect(rows).toEqual(documents.map((nombre, index) => ({ id: index + 1, nombre })));
  const columns = await pool.query(
    `SELECT column_name FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'documento_tipo' AND column_name = 'vigente'`,
  );
  expect(columns.rows).toEqual([]);
});
