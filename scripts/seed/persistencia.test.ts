import { describe, expect, it } from "vitest";
import { getTableColumns } from "drizzle-orm";
import * as schema from "../../src/db/schema";
import { generarCasos } from "./generar-casos";
import {
  aplicarEnTransaccion,
  assertImmutableRows,
  columnasDe,
  type ClienteSql,
} from "./persistencia";

const tablasSeed = [
  schema.rol,
  schema.tipoMovil,
  schema.base,
  schema.recinto,
  schema.servicio,
  schema.viaIngreso,
  schema.claveTraslado,
  schema.motivoSuspension,
  schema.requerimiento,
  schema.tipoIncidente,
  schema.tipoHito,
  schema.movil,
  schema.usuario,
  schema.dispositivo,
  schema.paciente,
  schema.solicitudTraslado,
  schema.solicitudRequerimiento,
  schema.atencionTraslado,
  schema.tripulanteAtencion,
  schema.controlSignos,
  schema.evento,
  schema.hitoAtencion,
  schema.incidente,
  schema.intentoCama,
  schema.entregaPaciente,
];

type ClienteFalso = {
  statements: string[];
  parametros: unknown[][];
} & Pick<ClienteSql, "query">;

// El doble solo necesita registrar sentencias; el cast queda en el test y producción sigue
// exigiendo el `query` real de `pg`, que está sobrecargado.
const clienteFalso = (rechazar?: (sql: string) => boolean): ClienteFalso => {
  const statements: string[] = [];
  const parametros: unknown[][] = [];
  const query = (async (sql: string, valores: unknown[] = []) => {
    statements.push(sql.replace(/\s+/g, " ").trim());
    parametros.push(valores);
    if (rechazar?.(sql)) throw new Error("fallo simulado");
    return { rows: [] };
  }) as unknown as ClienteSql["query"];

  return { statements, parametros, query };
};

describe("aplicarEnTransaccion", () => {
  it("deriva los nombres SQL de columnas desde cada tabla del esquema", () => {
    for (const tabla of tablasSeed) {
      const nombresSql = Object.values(getTableColumns(tabla)).map((columna) => columna.name);
      expect(columnasDe(tabla).map(([, nombreSql]) => nombreSql)).toEqual(nombresSql);
    }
  });

  it("abre una transacción, inserta y confirma", async () => {
    const cliente = clienteFalso();
    const resumen = await aplicarEnTransaccion(cliente, generarCasos());

    expect(cliente.statements[0]).toBe("BEGIN");
    expect(cliente.statements[1]).toContain("SELECT");
    expect(cliente.statements[1]).toContain("UNION ALL");
    const casos = generarCasos();
    expect(cliente.parametros[1]).toEqual([
      [...casos.solicitudes, ...casos.atenciones].map((agregado) => agregado.id),
      casos.atenciones.map((atencion) => atencion.id),
    ]);
    expect(cliente.statements.filter((sql) => sql.startsWith("SELECT"))).toHaveLength(1);
    expect(cliente.statements.at(-1)).toBe("COMMIT");
    expect(cliente.statements).not.toContain("ROLLBACK");
    expect(resumen.solicitudes).toBe(200);
    expect(resumen.atenciones).toBe(80);
    expect(resumen.eventos).toBe(generarCasos().eventos.length);
    expect(resumen.hitos).toBe(380);
  });

  it("revierte todo si una sentencia falla y vuelve a lanzar el error", async () => {
    const cliente = clienteFalso((sql) => sql.includes("INSERT INTO public.paciente"));

    await expect(aplicarEnTransaccion(cliente, generarCasos())).rejects.toThrow("fallo simulado");
    expect(cliente.statements.at(-1)).toBe("ROLLBACK");
    expect(cliente.statements).not.toContain("COMMIT");
  });

  it("respeta el append-only de evento y el upsert del resto", async () => {
    const cliente = clienteFalso();
    await aplicarEnTransaccion(cliente, generarCasos());

    const eventos = cliente.statements.filter((sql) => sql.includes("INSERT INTO public.evento"));
    const solicitudes = cliente.statements.filter((sql) =>
      sql.includes("INSERT INTO public.solicitud_traslado"),
    );

    expect(eventos.length).toBeGreaterThan(0);
    for (const sql of eventos) expect(sql).toContain("ON CONFLICT (id) DO NOTHING");
    for (const sql of solicitudes) expect(sql).toContain("ON CONFLICT (id) DO UPDATE");
  });

  it("no sobrescribe los catálogos base que cargan las migraciones", async () => {
    const cliente = clienteFalso();
    await aplicarEnTransaccion(cliente, generarCasos());

    for (const tabla of [
      "rol", "tipo_movil", "base", "recinto", "via_ingreso", "clave_traslado", "motivo_suspension",
      "requerimiento",
    ]) {
      const sql = cliente.statements.find((sentencia) => sentencia.startsWith(`INSERT INTO public.${tabla} (`))!;

      expect(sql, tabla).toBeDefined();
      expect(sql, tabla).toContain("ON CONFLICT (id) DO NOTHING");
    }
  });

  it("inserta en orden de dependencias y trocea los lotes grandes", async () => {
    const cliente = clienteFalso();
    await aplicarEnTransaccion(cliente, generarCasos());

    const tablas = cliente.statements
      .filter((sql) => sql.startsWith("INSERT INTO"))
      .map((sql) => /INSERT INTO public\.([a-z_]+)/.exec(sql)?.[1]);
    expect(tablas[0]).toBe("rol");
    expect(tablas.indexOf("rol")).toBeLessThan(tablas.indexOf("solicitud_traslado")!);
    expect(tablas.indexOf("solicitud_traslado")).toBeLessThan(tablas.indexOf("evento")!);
    expect(tablas.indexOf("evento")).toBeLessThan(tablas.indexOf("hito_atencion")!);
    // 200 solicitudes × 22 columnas excede el tope por lote: al menos dos sentencias.
    const lotesDeSolicitud = tablas.filter((tabla) => tabla === "solicitud_traslado").length;
    expect(lotesDeSolicitud).toBeGreaterThan(1);
  });

  it("persists each base as inactive", async () => {
    const cliente = clienteFalso();
    const casos = generarCasos();
    await aplicarEnTransaccion(cliente, casos);

    const insertIndex = cliente.statements.findIndex((sql) => sql.startsWith("INSERT INTO public.base"));
    expect(insertIndex).toBeGreaterThanOrEqual(0);
    expect(cliente.statements[insertIndex]).toContain("(id, codigo, nombre, vigente)");
    expect(cliente.parametros[insertIndex]).toEqual(
      casos.catalogos.base.flatMap(({ id, codigo, nombre, vigente }) => [id, codigo, nombre, vigente]),
    );
    expect(casos.catalogos.base.every((base) => base.vigente === false)).toBe(true);
  });

  it("persists controls after attention and crew assignment rows", async () => {
    const cliente = clienteFalso();
    const casos = generarCasos();
    const controles = casos.controlSignos;
    await aplicarEnTransaccion(cliente, casos);

    expect(controles.length).toBeGreaterThan(0);
    if (controles.length === 0) return;

    const tablas = cliente.statements
      .filter((sql) => sql.startsWith("INSERT INTO"))
      .map((sql) => /INSERT INTO public\.([a-z_]+)/.exec(sql)?.[1]);
    const atenciones = tablas.indexOf("atencion_traslado");
    const tripulantes = tablas.indexOf("tripulante_atencion");
    const controlesIndex = tablas.indexOf("control_signos");
    const controlStatementIndex = cliente.statements.findIndex((sql) => sql.includes("INSERT INTO public.control_signos"));

    expect(atenciones).toBeGreaterThanOrEqual(0);
    expect(tripulantes).toBeGreaterThan(atenciones);
    expect(controlesIndex).toBeGreaterThan(tripulantes);
    expect(cliente.statements[controlStatementIndex]).toContain("ON CONFLICT (id) DO UPDATE");
    expect(cliente.parametros[controlStatementIndex]).toEqual(controles.flatMap((control) => [
      control.id,
      control.atencionId,
      control.medidoEn,
      control.fc,
      control.sat,
      control.paSistolica,
      control.paDiastolica,
      control.fr,
      control.temperatura,
      control.hgt,
      control.glasgow,
      control.registradoPor,
    ]));
  });

  it("compara las filas de todos los agregados sembrados, no solo los ids generados", async () => {
    const casos = generarCasos();
    const cliente = clienteFalso();
    await aplicarEnTransaccion(cliente, casos);

    const indice = cliente.statements.findIndex((sql) => sql.includes("FROM public.evento e"));
    const ambito = (cliente.parametros[indice] ?? []).flat();
    const agregados = [...casos.solicitudes, ...casos.atenciones].map((agregado) => agregado.id);
    expect(ambito).toEqual(expect.arrayContaining(agregados));
  });

  it("numera los parámetros una vez por fila del lote", async () => {
    const cliente = clienteFalso();
    await aplicarEnTransaccion(cliente, generarCasos());

    const inserts = cliente.statements
      .map((sql, indice) => [sql, cliente.parametros[indice]] as const)
      .filter(([sql]) => sql.startsWith("INSERT INTO"));
    expect(inserts.length).toBeGreaterThan(0);

    for (const [sql, valores] of inserts) {
      const marcadores = [...sql.matchAll(/\$(\d+)/g)].map((match) => Number(match[1]));
      expect(marcadores.length, sql.slice(0, 60)).toBe(valores.length);
      expect(Math.max(...marcadores), sql.slice(0, 60)).toBe(valores.length);
      expect([...marcadores].sort((a, b) => a - b)).toEqual(
        Array.from({ length: valores.length }, (_, indice) => indice + 1),
      );
    }
  });
});

describe("assertImmutableRows", () => {
  const cases = generarCasos();
  const event = cases.eventos[0]!;
  const eventRow = Object.fromEntries(Object.entries(event).map(([key, value]) => [
    key.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`), value,
  ]));
  const milestone = cases.hitos[0]!;
  const milestoneRow = Object.fromEntries(Object.entries(milestone).map(([key, value]) => [
    key.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`), value,
  ]));

  it("acepta filas ausentes, fechas equivalentes y jsonb sin orden de claves", () => {
    expect(() => assertImmutableRows(cases, [])).not.toThrow();
    const jsonEvent = cases.eventos.find((item) => item.tipo === "programar")!;
    const row = Object.fromEntries(Object.entries(jsonEvent).map(([key, value]) => [
      key.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`), value,
    ]));
    expect(() => assertImmutableRows(cases, [
      { table_name: "evento", row_data: { ...eventRow, ocurrido_en: new Date(event.ocurridoEn),
        recibido_en: event.recibidoEn.replace(".000Z", "+00:00") } },
      { table_name: "evento", row_data: { ...row, datos: { ...jsonEvent.datos } } },
      { table_name: "hito_atencion", row_data: { ...milestoneRow, ocurrido_en: new Date(milestone.ocurridoEn) } },
    ])).not.toThrow();
    const nestedCases = { ...cases, eventos: [{ ...event, datos: { a: 1, b: { c: 2, d: 3 } } }] };
    expect(() => assertImmutableRows(nestedCases, [
      { table_name: "evento", row_data: { ...eventRow, datos: { b: { d: 3, c: 2 }, a: 1 } } },
    ])).not.toThrow();
  });

  it("rechaza diferencias en cada columna inmutable", () => {
    for (const [table, row] of [["evento", eventRow], ["hito_atencion", milestoneRow]] as const) {
      for (const key of Object.keys(row)) {
        expect(() => assertImmutableRows(cases, [
          { table_name: table, row_data: { ...row, [key]: "distinto" } },
        ]), `${table}.${key}`).toThrow(/semilla local.*generador.*docs\/configuracion-supabase\.md/i);
      }
    }
  });

  it("no pierde diferencias de microsegundos ni columnas inesperadas", () => {
    expect(() => assertImmutableRows(cases, [
      { table_name: "evento", row_data: { ...eventRow, ocurrido_en: event.ocurridoEn.replace(".000Z", ".000001Z") } },
    ])).toThrow(/semilla local.*generador/i);
    expect(() => assertImmutableRows(cases, [
      { table_name: "hito_atencion", row_data: { ...milestoneRow, columna_nueva: null } },
    ])).toThrow(/semilla local.*generador/i);
  });

  it("aborta antes de cualquier INSERT y revierte si la lectura encuentra un conflicto", async () => {
    const statements: string[] = [];
    const client = { query: (async (sql: string) => {
      statements.push(sql);
      return { rows: [{ table_name: "evento", row_data: { ...eventRow, tipo: "incompatible" } }] };
    }) as unknown as ClienteSql["query"] };
    await expect(aplicarEnTransaccion(client, cases)).rejects.toThrow(/semilla local.*generador/i);
    expect(statements[0]).toBe("BEGIN");
    expect(statements.at(-1)).toBe("ROLLBACK");
    expect(statements.filter((sql) => sql.trim().startsWith("SELECT"))).toHaveLength(1);
    expect(statements.some((sql) => sql.includes("INSERT"))).toBe(false);
  });
});
