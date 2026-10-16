import { describe, expect, it } from "vitest";
import { generarCasos } from "./generar-casos";
import { aplicarEnTransaccion, type ClienteSql } from "./persistencia";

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
  it("abre una transacción, inserta y confirma", async () => {
    const cliente = clienteFalso();
    const resumen = await aplicarEnTransaccion(cliente, generarCasos());

    expect(cliente.statements[0]).toBe("BEGIN");
    expect(cliente.statements.at(-1)).toBe("COMMIT");
    expect(cliente.statements).not.toContain("ROLLBACK");
    expect(resumen.solicitudes).toBe(200);
    expect(resumen.atenciones).toBe(80);
    expect(resumen.eventos).toBe(640);
    expect(resumen.hitos).toBe(440);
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
