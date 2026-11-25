import { readFileSync } from "node:fs";
import type { PoolClient } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { catalogosBase } from "../../scripts/seed/catalogos-base";
import { aplicarMigraciones, pool } from "./_bootstrap";

const MIGRACION = new URL("../../supabase/migrations/00018_catalogos_base.sql", import.meta.url);
const MIGRACION_VIA = new URL("../../supabase/migrations/00020_via_ingreso_catalogo.sql", import.meta.url);
const MIGRACION_DIGITACION = new URL("../../supabase/migrations/00058_catalogos_digitacion.sql", import.meta.url);
const MIGRACION_AEROMEDICO = new URL("../../supabase/migrations/00059_tipo_movil_aeromedico.sql", import.meta.url);
const MIGRACION_DESCRIPCIONES = new URL(
  "../../supabase/migrations/00060_clave_traslado_descripciones.sql", import.meta.url,
);
const CATALOGOS = catalogosBase();

let cliente: PoolClient;

const contenido = (migracion: URL = MIGRACION): string => readFileSync(migracion, "utf8");

// La migración se ejecuta como una transacción propia; el test la corre dentro de la suya para poder
// revertirla, así que le quita el BEGIN/COMMIT.
const sinTransaccion = (migracion: URL = MIGRACION): string =>
  contenido(migracion).replace(/^\s*(BEGIN|COMMIT);\s*$/gm, "");

const aFila = (fila: Record<string, unknown>): Record<string, unknown> =>
  Object.fromEntries(
    Object.entries(fila).map(([clave, valor]) => [
      clave.replace(/[A-Z]/g, (letra) => `_${letra.toLowerCase()}`),
      valor,
    ]),
  );

const filasDe = async <T>(tabla: string, ids: readonly number[]): Promise<T[]> => {
  const resultado = await cliente.query<{ fila: T }>(
    `SELECT to_jsonb(c) AS fila FROM public.${tabla} c WHERE c.id = ANY($1::smallint[]) ORDER BY c.id`,
    [[...ids]],
  );

  return resultado.rows.map((row) => row.fila);
};

const huellaCatalogos = async (): Promise<string[]> => {
  const huellas: string[] = [];
  for (const [tabla, ids] of Object.entries({
    clave_traslado: CATALOGOS.claveTraslado,
    base: CATALOGOS.base,
    recinto: CATALOGOS.recinto,
    tipo_movil: CATALOGOS.tipoMovil,
    motivo_suspension: CATALOGOS.motivoSuspension,
    requerimiento: CATALOGOS.requerimiento,
    via_ingreso: CATALOGOS.viaIngreso,
  })) {
    const resultado = await cliente.query<{ huella: string }>(
      `SELECT md5(string_agg(to_jsonb(c)::text, ',' ORDER BY c.id)) AS huella
       FROM public.${tabla} c WHERE c.id = ANY($1::smallint[])`,
      [ids.map((fila) => fila.id)],
    );
    huellas.push(`${tabla}=${resultado.rows[0]?.huella}`);
  }

  return huellas;
};

beforeAll(async () => {
  await aplicarMigraciones();
  cliente = await pool.connect();
  await cliente.query("BEGIN");
});

afterAll(async () => {
  if (cliente) {
    await cliente.query("ROLLBACK");
    cliente.release();
  }
  await pool.end();
});

describe("catálogos base de KIN-008", () => {
  it("carga las claves de D-31 y D-120 con el contenido del módulo versionado", async () => {
    const ids = CATALOGOS.claveTraslado.map((clave) => clave.id);

    expect(ids).toEqual([3, 4, 5, 6, 8, 11, 15, 16]);
    expect(await filasDe<Record<string, unknown>>("clave_traslado", ids)).toEqual(
      CATALOGOS.claveTraslado.map(aFila),
    );
  });

  it("no convierte la anotación 7/1 en clave 7", async () => {
    expect(await filasDe("clave_traslado", [7])).toEqual([]);
  });

  it("carga recintos, tipos de móvil, motivos y requerimientos desde el módulo versionado", async () => {
    // `vigente` lo completa el default de la BD (KIN-028): los catálogos cargados quedan vigentes.
    expect(await filasDe<Record<string, unknown>>("recinto", CATALOGOS.recinto.map((fila) => fila.id))).toEqual(
      CATALOGOS.recinto.map((fila) => ({ ...aFila(fila), vigente: true })),
    );
    expect(await filasDe<Record<string, unknown>>("tipo_movil", CATALOGOS.tipoMovil.map((f) => f.id))).toEqual(
      CATALOGOS.tipoMovil.map(aFila),
    );
    expect(
      await filasDe<Record<string, unknown>>("motivo_suspension", CATALOGOS.motivoSuspension.map((f) => f.id)),
    ).toEqual(CATALOGOS.motivoSuspension.map(aFila));
    expect(
      await filasDe<Record<string, unknown>>("requerimiento", CATALOGOS.requerimiento.map((f) => f.id)),
    ).toEqual(CATALOGOS.requerimiento.map((fila) => ({ ...aFila(fila), vigente: true })));
  });

  it("carga las siete bases del Excel, todas inactivas", async () => {
    const filas = await filasDe<{ codigo: string; vigente: boolean }>(
      "base",
      CATALOGOS.base.map((fila) => fila.id),
    );

    expect(filas.map((fila) => fila.codigo)).toEqual(["3", "9", "13", "15", "18", "20", "ASA"]);
    expect(filas.every((fila) => fila.vigente === false)).toBe(true);
  });

  it("carga la vía de ingreso desde el módulo versionado (KIN-007)", async () => {
    expect(await filasDe<Record<string, unknown>>("via_ingreso", CATALOGOS.viaIngreso.map((fila) => fila.id)))
      .toEqual(CATALOGOS.viaIngreso.map(aFila));
  });

  it("deja la 11 vigente y provisoria, 3, 5 y 8 inactivas y la 16 con la descripción del Anexo E", async () => {
    const claves = await filasDe<{ id: number; descripcion: string; vigente: boolean }>(
      "clave_traslado",
      CATALOGOS.claveTraslado.map((clave) => clave.id),
    );

    expect(claves.find((clave) => clave.id === 11)).toMatchObject({
      descripcion: "Clave observada en la digitación de la unidad; significado pendiente (KIN-042)",
      vigente: true,
    });
    expect(claves.filter((clave) => !clave.vigente).map((clave) => clave.id)).toEqual([3, 5, 8]);
    expect(claves.find((clave) => clave.id === 15)?.descripcion).toBe("Otros trámites");
    expect(claves.find((clave) => clave.id === 16)?.descripcion).toBe("Traslado no realizado o suspendido");
  });

  it("00058 reactiva la 11 y 00060 corrige los dos textos; ambas son idempotentes", async () => {
    const antes = await huellaCatalogos();

    await cliente.query(sinTransaccion());
    await cliente.query(sinTransaccion());
    expect(await filasDe("clave_traslado", [11])).toEqual([expect.objectContaining({ vigente: false })]);
    await cliente.query(sinTransaccion(MIGRACION_VIA));
    await cliente.query(sinTransaccion(MIGRACION_VIA));

    await cliente.query(sinTransaccion(MIGRACION_DIGITACION));
    expect(await filasDe("clave_traslado", [11])).toEqual([expect.objectContaining({ vigente: true })]);
    const trasDigitacion = await huellaCatalogos();
    await cliente.query(sinTransaccion(MIGRACION_DIGITACION));
    expect(await huellaCatalogos()).toEqual(trasDigitacion);

    expect((await cliente.query(sinTransaccion(MIGRACION_DESCRIPCIONES))).rowCount).toBe(2);
    expect(await huellaCatalogos()).toEqual(antes);
    expect((await cliente.query(sinTransaccion(MIGRACION_DESCRIPCIONES))).rowCount).toBe(0);
    expect(await huellaCatalogos()).toEqual(antes);
  });

  it("00059 instala AEM sin semilla y su reaplicación deja intacto el catálogo", async () => {
    expect(await filasDe("tipo_movil", [9004])).toEqual([
      { id: 9004, codigo: "AEM", nombre: "Aeromédico", dotacion_minima: "2", nivel: 4 },
    ]);
    const antes = await huellaCatalogos();
    await cliente.query(sinTransaccion(MIGRACION_AEROMEDICO));
    expect(await huellaCatalogos()).toEqual(antes);
  });

  it("conserva el CHECK de nivel al ampliar el máximo a 4", async () => {
    await cliente.query("SAVEPOINT nivel_tipo_movil");
    await expect(cliente.query("UPDATE public.tipo_movil SET nivel = 5 WHERE codigo = 'AEM'"))
      .rejects.toThrow(/tipo_movil_nivel/);
    await cliente.query("ROLLBACK TO SAVEPOINT nivel_tipo_movil");
    await cliente.query("RELEASE SAVEPOINT nivel_tipo_movil");
    expect(await filasDe("tipo_movil", [9004])).toEqual([expect.objectContaining({ nivel: 4 })]);
  });

  it("carga todo el catálogo dentro de una transacción", () => {
    for (const migracion of [
      MIGRACION, MIGRACION_VIA, MIGRACION_DIGITACION, MIGRACION_AEROMEDICO, MIGRACION_DESCRIPCIONES,
    ]) {
      const archivo = contenido(migracion);

      expect(archivo).toMatch(/^\s*BEGIN;/m);
      expect(archivo).toMatch(/COMMIT;\s*$/);
    }
  });

  it("rechaza un tipo fuera de catálogo (clave_traslado_tipo)", async () => {
    await cliente.query("SAVEPOINT prueba");

    const valida = await cliente.query(
      `INSERT INTO public.clave_traslado (id, descripcion, tipo, requiere_cama, vigente)
       VALUES (9999, 'Clave de prueba KIN-008', 'destino', false, true) RETURNING id`,
    );
    expect(valida.rows).toHaveLength(1);

    await expect(cliente.query(
      `INSERT INTO public.clave_traslado (id, descripcion, tipo, requiere_cama, vigente)
       VALUES (9998, 'Clave inválida KIN-008', 'otro', false, true)`,
    )).rejects.toThrow(/clave_traslado_tipo/);

    await cliente.query("ROLLBACK TO SAVEPOINT prueba");

    const trasRollback = await cliente.query<{ total: number }>(
      "SELECT count(*)::int AS total FROM public.clave_traslado WHERE id = 9999",
    );
    expect(trasRollback.rows[0]?.total).toBe(0);
    await cliente.query("RELEASE SAVEPOINT prueba");
  });
});
