import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { generarCasos } from "./generar-casos";
import { aplicarEnTransaccion, type ClienteSql } from "./persistencia";

type Sentencia = { sql: string; params: unknown[] };
type InsercionNormalizada = {
  columnas: string[];
  filas: Record<string, unknown>[];
  conflicto: string;
};
type TablaNormalizada = { tabla: string; inserciones: InsercionNormalizada[] };

// Actualizada en KIN-007: `via_ingreso` pasó a `ON CONFLICT (id) DO NOTHING` al volverse catálogo de la
// migración `00020`, igual que el resto de los catálogos base.
// Actualizada en KIN-014 (#20): `tipo_movil` gana la columna `nivel` (D-69, drizzle/0014). Verificado: solo esa
// tabla cambia en el volcado normalizado, y sus filas ATS, BAS y AVA llevan nivel 1, 2 y 3.
// D-120 activó la clave 11 y agregó 3, 5 y 8 inactivas. La historia sintética no cambió: las tablas no
// catalogales conservan los mismos conteos y registros. Si el hash cambia sin un cambio de catálogo,
// es una regresión del generador.
// AEM suma una sola fila a `tipo_movil`. Al quitarla vuelve el hash anterior: la historia sintética es idéntica.
const HASH_SIN_AEM = "c413134f4dcc1de120d47145597057d22aa1978411221e39046ef47fe26a595c";
const HASH_BASELINE = "377ed24b0c577ed3f919cfbd7eff349717e57e0ca5841a74f57113f738f9f2e0";
const COUNTS_BASELINE = {
  rol: 6,
  tipo_movil: 4,
  base: 7,
  recinto: 6,
  servicio: 3,
  via_ingreso: 3,
  clave_traslado: 8,
  motivo_suspension: 5,
  requerimiento: 18,
  tipo_incidente: 2,
  tipo_hito: 9,
  movil: 6,
  usuario: 9,
  dispositivo: 9,
  paciente: 150,
  solicitud_traslado: 200,
  solicitud_requerimiento: 90,
  atencion_traslado: 80,
  tripulante_atencion: 160,
  control_signos: 40,
  evento: 1060,
  hito_atencion: 380,
  incidente: 6,
  intento_cama: 75,
  entrega_paciente: 40,
};

const capturar = async (): Promise<Sentencia[]> => {
  const sentencias: Sentencia[] = [];
  const query = (async (sql: string, params: unknown[] = []) => {
    sentencias.push({ sql: sql.replace(/\s+/g, " ").trim(), params });
    return { rows: [] };
  }) as unknown as ClienteSql["query"];

  await aplicarEnTransaccion({ query }, generarCasos());
  return sentencias;
};

const normalizar = (sentencias: Sentencia[]): TablaNormalizada[] => {
  const tablas = new Map<string, InsercionNormalizada>();

  for (const { sql, params } of sentencias) {
    const match = /^INSERT INTO public\.([a-z_]+) \(([^)]+)\) VALUES (.+) (ON CONFLICT .+)$/.exec(sql);
    if (!match) continue;

    const [, tabla, columnasSql, valuesSql, conflicto] = match;
    const columnas = columnasSql.split(", ").sort();
    const insercion = tablas.get(tabla) ?? { columnas, filas: [], conflicto };
    expect(insercion.columnas).toEqual(columnas);
    expect(insercion.conflicto).toBe(conflicto);

    const tuples = valuesSql.match(/\([^()]+\)/g) ?? [];
    for (const tuple of tuples) {
      const indices = [...tuple.matchAll(/\$(\d+)/g)].map((item) => Number(item[1]) - 1);
      const valores = indices.map((index) => {
        const value = params[index];
        return value instanceof Date ? value.toISOString() : value;
      });
      const row = Object.fromEntries(
        [...columnasSql.split(", ")]
          .map((column, index) => [column, valores[index]] as const)
          .sort(([left], [right]) => left.localeCompare(right)),
      );
      insercion.filas.push(row);
    }
    tablas.set(tabla, insercion);
  }

  return [...tablas].map(([tabla, insercion]) => ({ tabla, inserciones: [insercion] }));
};

const resumir = (normalized: TablaNormalizada[]) => ({
  hash: createHash("sha256").update(JSON.stringify(normalized)).digest("hex"),
  counts: Object.fromEntries(
    normalized.map(({ tabla, inserciones }) => [
      tabla,
      inserciones.reduce((count, insercion) => count + insercion.filas.length, 0),
    ]),
  ),
});

describe("caracterización de las sentencias del seed", () => {
  it("mantiene deterministas las inserciones normalizadas", async () => {
    const tablas = normalizar(await capturar());
    const first = resumir(tablas);
    const second = resumir(normalizar(await capturar()));
    expect(second).toEqual(first);
    expect(first.counts).toEqual(COUNTS_BASELINE);
    expect(first.hash).toBe(HASH_BASELINE);
  });

  it("conserva el volcado anterior si se quita solo la fila de AEM", async () => {
    const tablas = normalizar(await capturar());
    const sinAem = tablas.map((tabla) => tabla.tabla === "tipo_movil"
      ? {
        ...tabla,
        inserciones: tabla.inserciones.map((insercion) => ({
          ...insercion,
          filas: insercion.filas.filter(({ codigo }) => codigo !== "AEM"),
        })),
      }
      : tabla);
    expect(resumir(sinAem).hash).toBe(HASH_SIN_AEM);
  });
});
