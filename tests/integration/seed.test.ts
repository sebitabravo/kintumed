import type { PoolClient } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { REQUEST_STATES } from "../../src/db/enums";
import { DISTRIBUCION_ESTADOS, generarCasos, type CasosSeed } from "../../scripts/seed/generar-casos";
import { aplicarCasos } from "../../scripts/seed/persistencia";
import { aplicarMigraciones, pool } from "./_bootstrap";

// La suite se ancla a los ids que genera el semillero, no a un rango de folio: así ni una carga
// manual de `pnpm db:seed` ni una fila ajena con folio alto pueden alterar los conteos.
const CASOS = generarCasos();
const IDS_SOLICITUD = CASOS.solicitudes.map((solicitud) => solicitud.id);
let cliente: PoolClient;

const contar = async (sql: string, valores: unknown[] = []): Promise<number> => {
  const resultado = await cliente.query<{ total: string }>(sql, valores);
  return Number(resultado.rows[0]?.total ?? "0");
};

const contarSolicitudes = async (extra = ""): Promise<number> =>
  contar(
    `SELECT count(*) AS total FROM public.solicitud_traslado WHERE id = ANY($1::uuid[]) ${extra}`,
    [IDS_SOLICITUD],
  );

// Tablas que cuelgan de una solicitud (FK solicitud_id).
const contarDeSolicitud = async (tabla: string, extra = ""): Promise<number> =>
  contar(
    `SELECT count(*) AS total FROM public.${tabla} t
     JOIN public.solicitud_traslado s ON s.id = t.solicitud_id
     WHERE s.id = ANY($1::uuid[]) ${extra}`,
    [IDS_SOLICITUD],
  );

// Tablas que cuelgan de una atención (FK atencion_id).
const contarDeAtencion = async (tabla: string, extra = ""): Promise<number> =>
  contar(
    `SELECT count(*) AS total FROM public.${tabla} t
     JOIN public.atencion_traslado a ON a.id = t.atencion_id
     JOIN public.solicitud_traslado s ON s.id = a.solicitud_id
     WHERE s.id = ANY($1::uuid[]) ${extra}`,
    [IDS_SOLICITUD],
  );

// Los pacientes cuelgan por `solicitud_traslado.paciente_id`; DISTINCT porque 200 solicitudes
// reparten entre 150 pacientes.
const contarDePaciente = async (extra = ""): Promise<number> =>
  contar(
    `SELECT count(DISTINCT t.id) AS total FROM public.paciente t
     JOIN public.solicitud_traslado s ON s.paciente_id = t.id
     WHERE s.id = ANY($1::uuid[]) ${extra}`,
    [IDS_SOLICITUD],
  );

const contarEventosDeSolicitud = async (): Promise<number> =>
  contar(
    `SELECT count(*) AS total FROM public.evento e
     WHERE e.agregado = 'solicitud' AND e.agregado_id = ANY($1::uuid[])`,
    [IDS_SOLICITUD],
  );

// La base local puede venir con una carga previa de `pnpm db:seed`; esta suite mide sobre lo que
// había antes de abrir la transacción y no depende de que esté vacía.
let solicitudesBase = 0;
let catalogosBase = 0;

const contarCatalogos = async (): Promise<number> =>
  contar(
    `SELECT (SELECT count(*) FROM public.usuario WHERE nombre_visible LIKE 'Usuario sintético KIN-006%')
          + (SELECT count(*) FROM public.dispositivo d JOIN public.usuario u ON u.id = d.usuario_id
             WHERE u.nombre_visible LIKE 'Usuario sintético KIN-006%') AS total`,
  );

beforeAll(async () => {
  aplicarMigraciones();
  cliente = await pool.connect();
  solicitudesBase = await contarSolicitudes();
  catalogosBase = await contarCatalogos();
  await cliente.query("BEGIN");
});

afterAll(async () => {
  if (cliente) {
    await cliente.query("ROLLBACK");
    cliente.release();
  }
  await pool.end();
});

describe("semilla sintética contra Postgres real", () => {
  it("carga los conteos esperados", async () => {
    await aplicarCasos(cliente, generarCasos());

    expect(await contarSolicitudes()).toBe(200);
    expect(await contarDePaciente("AND t.es_sintetico")).toBe(150);
    expect(await contarDeSolicitud("atencion_traslado")).toBe(80);
    expect(await contarDeAtencion("hito_atencion")).toBe(440);
    expect(await contarEventosDeSolicitud()).toBe(200);
    expect(await contarDeSolicitud("intento_cama")).toBe(60);
    expect(await contarDeAtencion("incidente")).toBe(6);
    expect(await contarDeAtencion("entrega_paciente")).toBe(40);
    expect(await contarDeSolicitud("solicitud_requerimiento")).toBe(90);
    expect(await contarDeAtencion("tripulante_atencion")).toBe(160);
  });

  it("reparte los estados como declara el generador y cubre los 9", async () => {
    const resultado = await cliente.query<{ estado: string; total: string }>(
      `SELECT estado, count(*) AS total FROM public.solicitud_traslado
       WHERE id = ANY($1::uuid[]) GROUP BY estado`,
      [IDS_SOLICITUD],
    );
    const cuenta = Object.fromEntries(resultado.rows.map((fila) => [fila.estado, Number(fila.total)]));

    expect(cuenta).toEqual(DISTRIBUCION_ESTADOS);
    for (const estado of REQUEST_STATES) expect(cuenta[estado]).toBeGreaterThan(0);
    expect(await contarSolicitudes("AND estado = 'suspendida' AND motivo_suspension_id IS NULL")).toBe(0);
    expect(
      await contarDeSolicitud(
        "intento_cama",
        "AND t.resultado NOT IN ('aceptada','rechazada','sin_respuesta')",
      ),
    ).toBe(0);
    expect(await contarDeAtencion("incidente", "AND t.impide_continuar")).toBeGreaterThan(0);
    expect(await contarDeAtencion("entrega_paciente", "AND NOT t.conforme")).toBeGreaterThan(0);
  });

  it("no deja PII: solo códigos sintéticos y sin columnas de identidad", async () => {
    expect(
      await contarDePaciente("AND t.codigo_sintetico !~ '^PAC-[0-9]+$'"),
    ).toBe(0);
    expect(
      await contarDeAtencion("entrega_paciente", "AND t.receptor_nombre !~ '^Receptor sintético [0-9]+$'"),
    ).toBe(0);
    expect(
      await contar(
        `SELECT count(*) AS total FROM public.usuario
         WHERE nombre_visible LIKE 'Usuario sintético%' AND nombre_visible NOT LIKE 'Usuario sintético KIN-006%'`,
      ),
    ).toBe(0);

    const columnas = await cliente.query<{ column_name: string }>(
      "SELECT column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'paciente'",
    );
    expect(columnas.rows.map((columna) => columna.column_name).sort()).toEqual([
      "codigo_sintetico",
      "edad",
      "es_sintetico",
      "id",
      "prevision",
    ]);
  });

  it("es idempotente: dos cargas dejan idéntica toda la semilla", async () => {
    const casos = generarCasos();
    // Huella de cada tabla que el seed escribe: si una segunda carga cambiara o duplicara algo,
    // el conjunto de digest cambiaría.
    const digest = async (): Promise<string> => {
      const solicitudes = await cliente.query<{ total: string }>(
        `SELECT md5(string_agg(folio || estado || coalesce(motivo_suspension_id::text, '-')
                                     || coalesce(clave_final_id::text, '-'), ',' ORDER BY folio)) AS total
         FROM public.solicitud_traslado WHERE id = ANY($1::uuid[])`,
        [IDS_SOLICITUD],
      );
      const atenciones = await cliente.query<{ total: string }>(
        `SELECT md5(string_agg(a.numero_fat || a.estado || coalesce(a.cerrada_en::text, '-')
                                     || a.movil_id || a.despachador_id, ',' ORDER BY a.numero_fat)) AS total
         FROM public.atencion_traslado a
         JOIN public.solicitud_traslado s ON s.id = a.solicitud_id
         WHERE s.id = ANY($1::uuid[])`,
        [IDS_SOLICITUD],
      );
      const eventos = await cliente.query<{ total: string }>(
        `SELECT md5(string_agg(e.id::text || e.tipo || coalesce(e.estado_nuevo, '-'), ',' ORDER BY e.id)) AS total
         FROM public.evento e WHERE e.agregado_id = ANY($1::uuid[])`,
        [IDS_SOLICITUD],
      );
      const hijos = await cliente.query<{ total: string }>(
        `SELECT md5(string_agg(h.tipo_hito_id::text || h.registrado_por, ',' ORDER BY h.tipo_hito_id)) AS total
         FROM public.hito_atencion h
         JOIN public.atencion_traslado a ON a.id = h.atencion_id
         JOIN public.solicitud_traslado s ON s.id = a.solicitud_id
         WHERE s.id = ANY($1::uuid[])`,
        [IDS_SOLICITUD],
      );
      return [
        solicitudes.rows[0]?.total,
        atenciones.rows[0]?.total,
        eventos.rows[0]?.total,
        hijos.rows[0]?.total,
      ].join(":");
    };

    await aplicarCasos(cliente, casos);
    const primera = await digest();
    await aplicarCasos(cliente, casos);
    const segunda = await digest();

    expect(segunda).toBe(primera);
    expect(await contarSolicitudes()).toBe(200);
    expect(await contarDeSolicitud("atencion_traslado")).toBe(80);
  });

  it("la base rechaza estado inválido y paciente no sintético", async () => {
    // Cada rechazo usa su savepoint: una sentencia que falla aborta la transacción entera.
    await cliente.query("SAVEPOINT estado_invalido");
    await expect(
      cliente.query(
        `INSERT INTO public.solicitud_traslado (folio, recibida_en, via_ingreso_id, operadora_id, clave_id,
           servicio_origen_id, paciente_id, destino_solicitado_id, tipo_movil_req_id, estado, creada_en)
         SELECT 6999, now(), via_ingreso_id, operadora_id, clave_id, servicio_origen_id, paciente_id,
           destino_solicitado_id, tipo_movil_req_id, 'estado_inexistente', now()
         FROM public.solicitud_traslado WHERE id = ANY($1::uuid[]) LIMIT 1`,
          [IDS_SOLICITUD],
      ),
    ).rejects.toMatchObject({ code: "23514" });
    await cliente.query("ROLLBACK TO SAVEPOINT estado_invalido");

    await cliente.query("SAVEPOINT paciente_no_sintetico");
    await expect(
      cliente.query("INSERT INTO public.paciente (codigo_sintetico, es_sintetico) VALUES ('PAC-9999', FALSE)"),
    ).rejects.toMatchObject({ code: "23514" });
    await cliente.query("ROLLBACK TO SAVEPOINT paciente_no_sintetico");

    expect(await contar("SELECT count(*) AS total FROM public.solicitud_traslado WHERE folio = 6999")).toBe(0);
    expect(await contar("SELECT count(*) AS total FROM public.paciente WHERE codigo_sintetico = 'PAC-9999'")).toBe(0);
  });

  // Último a propósito: este test borra la carga de los anteriores al revertir la transacción.
  it("revierte todo cuando un caso es inválido", async () => {
    const casos: CasosSeed = generarCasos();
    // Código mal formado según el CHECK `^PAC-[0-9]+$`, sin forma de RUT.
    casos.pacientes[0]!.codigoSintetico = "PAC-NO-VALIDO";

    await expect(aplicarCasos(cliente, casos)).rejects.toThrow();
    await cliente.query("ROLLBACK");
    await cliente.query("BEGIN");
    // La carga falló tras escribir catálogos, usuarios y dispositivos: nada de eso puede quedar.
    expect(await contarSolicitudes()).toBe(solicitudesBase);
    expect(await contarCatalogos()).toBe(catalogosBase);
  });
});
