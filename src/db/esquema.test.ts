import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

// El DDL solo se prueba de verdad contra un motor real. Sin driver nuevo: psql corre dentro del
// contenedor con `docker exec`. `trust` no usa credenciales porque el contenedor es descartable.
// Sin skips: si Docker no corre, la suite falla.
const CONTENEDOR = "kintumed-esquema-test";
const IMAGEN = "postgres:17";
const DRIZZLE = new URL("../../drizzle/", import.meta.url);

const uuid = (n: number) => `00000000-0000-4000-8000-${n.toString(16).padStart(12, "0")}`;
const ID = {
  recintoOrigen: uuid(1),
  recintoDestino: uuid(2),
  servicio: uuid(3),
  via: uuid(4),
  usuario: uuid(5),
  paciente: uuid(6),
  pacienteNoSintetico: uuid(7),
  solicitud: uuid(8),
  solicitudDuplicada: uuid(9),
  solicitudInexistente: uuid(10),
  atencion: uuid(11),
  atencionDuplicada: uuid(12),
  controlSignos: uuid(13),
  evento: uuid(14),
  hito: uuid(15),
  hitoDuplicado: uuid(16),
  entrega: uuid(17),
};

const ejecutarSql = (sql: string) =>
  spawnSync(
    "docker",
    [
      "exec", "-i", CONTENEDOR,
      "psql", "-X", "-q", "-t", "-A", "-v", "ON_ERROR_STOP=1", "-U", "postgres", "-d", "postgres",
    ],
    { encoding: "utf8", input: sql },
  );

const esperarPostgres = async () => {
  for (let intento = 0; intento < 60; intento++) {
    const listo = spawnSync("docker", ["exec", CONTENEDOR, "pg_isready", "-h", "127.0.0.1", "-U", "postgres"]);
    if (listo.status === 0) return;
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`Postgres no quedó listo en ${CONTENEDOR}`);
};

const aplicarMigraciones = () => {
  const journal = JSON.parse(readFileSync(new URL("meta/_journal.json", DRIZZLE), "utf8")) as {
    entries: { tag: string }[];
  };
  const sql = journal.entries
    .map(({ tag }) => readFileSync(new URL(`${tag}.sql`, DRIZZLE), "utf8"))
    .join("\n");
  return ejecutarSql(`BEGIN;\n${sql}\nCOMMIT;\n`);
};

const solicitudSql = (id: string, folio: string, estado: string) => `
INSERT INTO solicitud_traslado (id, folio, recibida_en, via_ingreso_id, operadora_id, clave_traslado_id,
  servicio_origen_id, paciente_id, destino_solicitado_id, estado)
VALUES ('${id}', '${folio}', '2026-10-14T03:00:00Z', '${ID.via}', '${ID.usuario}', 4,
  '${ID.servicio}', '${ID.paciente}', '${ID.recintoDestino}', '${estado}');`;

const atencionSql = (id: string, solicitudId: string, numeroFat: string, estado: string) => `
INSERT INTO atencion_traslado (id, solicitud_id, numero_fat, estado)
VALUES ('${id}', '${solicitudId}', '${numeroFat}', '${estado}');`;

const tripulanteSql = (funcion: string) => `
INSERT INTO tripulante_atencion (atencion_id, usuario_id, funcion)
VALUES ('${ID.atencion}', '${ID.usuario}', '${funcion}');`;

const entregaSql = (receptorCodigo: string) => `
INSERT INTO entrega_paciente (id, atencion_id, receptor_codigo, receptor_cargo, entregado_en)
VALUES ('${ID.entrega}', '${ID.atencion}', '${receptorCodigo}', 'tens', '2026-10-14T03:07:00Z');`;

const signosSql = (signos: { glasgow: number; satO2: number; fc: number }) => `
INSERT INTO control_signos (id, atencion_id, glasgow, sat_o2, fc, registrado_en)
VALUES ('${ID.controlSignos}', '${ID.atencion}', ${signos.glasgow}, ${signos.satO2}, ${signos.fc},
  '2026-10-14T03:04:00Z');`;

const eventoSql = (id: string) => `
INSERT INTO evento (id, agregado, agregado_id, ocurrido_en, recibido_en)
VALUES ('${id}', 'atencion_traslado', '${ID.atencion}', '2026-10-14T03:05:00Z', '2026-10-14T03:05:02Z');`;

const hitoSql = (id: string) => `
INSERT INTO hito_atencion (id, atencion_id, tipo_hito_id, evento_id, registrado_en)
VALUES ('${id}', '${ID.atencion}', 'despacho', '${ID.evento}', '2026-10-14T03:06:00Z');`;

// Catálogos mínimos y una solicitud válida. Cada prueba la corre en su propia transacción.
const BASE = `
INSERT INTO rol (code) VALUES ('operadora');
INSERT INTO tipo_hito (code) VALUES ('despacho');
INSERT INTO clave_traslado (numero) VALUES (4);
INSERT INTO recinto (id, nombre, tipo) VALUES
  ('${ID.recintoOrigen}', 'recinto-origen-sintetico', 'hospital'),
  ('${ID.recintoDestino}', 'recinto-destino-sintetico', 'hospital');
INSERT INTO servicio (id, recinto_id, nombre)
VALUES ('${ID.servicio}', '${ID.recintoOrigen}', 'servicio-sintetico');
INSERT INTO via_ingreso (id, nombre) VALUES ('${ID.via}', 'via-sintetica');
INSERT INTO usuario (id, rol_id) VALUES ('${ID.usuario}', 'operadora');
INSERT INTO paciente (id, codigo_sintetico) VALUES ('${ID.paciente}', 'PAC-0001');
${solicitudSql(ID.solicitud, "SOL-0001", "registrada")}
`;

const enTransaccion = (cuerpo: string) => `BEGIN;\n${BASE}${cuerpo}\nROLLBACK;\n`;

const atencionValida = atencionSql(ID.atencion, ID.solicitud, "FAT-0001", "despachada");

const RECHAZOS = [
  {
    caso: "estado de solicitud fuera del catálogo",
    cuerpo: `UPDATE solicitud_traslado SET estado = 'inventada' WHERE id = '${ID.solicitud}';`,
    restriccion: "solicitud_traslado_estado",
  },
  {
    caso: "estado de atención fuera del catálogo",
    cuerpo: atencionSql(ID.atencion, ID.solicitud, "FAT-0001", "registrada"),
    restriccion: "atencion_traslado_estado",
  },
  {
    caso: "función de tripulante fuera del catálogo",
    cuerpo: atencionValida + tripulanteSql("capitan"),
    restriccion: "tripulante_atencion_funcion",
  },
  {
    caso: "glasgow bajo el rango válido",
    cuerpo: atencionValida + signosSql({ glasgow: 2, satO2: 98, fc: 80 }),
    restriccion: "control_signos_glasgow",
  },
  {
    caso: "saturación de O2 fuera del rango válido",
    cuerpo: atencionValida + signosSql({ glasgow: 15, satO2: 49, fc: 80 }),
    restriccion: "control_signos_sat_o2",
  },
  {
    caso: "frecuencia cardiaca fuera del rango válido",
    cuerpo: atencionValida + signosSql({ glasgow: 15, satO2: 98, fc: 251 }),
    restriccion: "control_signos_fc",
  },
  {
    caso: "código de paciente que no sigue el formato sintético",
    cuerpo: `INSERT INTO paciente (id, codigo_sintetico) VALUES ('${ID.pacienteNoSintetico}', 'PAC-ABC');`,
    restriccion: "paciente_codigo_formato",
  },
  {
    caso: "paciente marcado como no sintético",
    cuerpo: `INSERT INTO paciente (id, codigo_sintetico, es_sintetico)
VALUES ('${ID.pacienteNoSintetico}', 'PAC-0002', false);`,
    restriccion: "paciente_sintetico",
  },
  {
    caso: "folio de solicitud repetido",
    cuerpo: solicitudSql(ID.solicitudDuplicada, "SOL-0001", "registrada"),
    restriccion: "solicitud_traslado_folio_unique",
  },
  {
    caso: "receptor identificado por nombre en lugar de código",
    cuerpo: atencionValida + entregaSql("Nombre Apellido"),
    restriccion: "entrega_paciente_receptor_codigo_formato",
  },
  {
    caso: "segunda atención para la misma solicitud",
    cuerpo: atencionValida + atencionSql(ID.atencionDuplicada, ID.solicitud, "FAT-0002", "despachada"),
    restriccion: "atencion_traslado_solicitud_id_unique",
  },
  {
    caso: "atención que apunta a una solicitud inexistente",
    cuerpo: atencionSql(ID.atencion, ID.solicitudInexistente, "FAT-0001", "despachada"),
    restriccion: "atencion_traslado_solicitud_id_solicitud_traslado_id_fk",
  },
  {
    caso: "evento con UUID ya recibido",
    cuerpo: eventoSql(ID.evento) + eventoSql(ID.evento),
    restriccion: "evento_pkey",
  },
  {
    caso: "hito repetido para la misma atención",
    cuerpo: atencionValida + eventoSql(ID.evento) + hitoSql(ID.hito) + hitoSql(ID.hitoDuplicado),
    restriccion: "hito_atencion_atencion_tipo_uk",
  },
];

describe("esquema drizzle contra Postgres real", () => {
  beforeAll(async () => {
    spawnSync("docker", ["rm", "-f", CONTENEDOR]);
    const arranque = spawnSync(
      "docker",
      ["run", "-d", "--rm", "--name", CONTENEDOR, "-e", "POSTGRES_HOST_AUTH_METHOD=trust", IMAGEN],
      { encoding: "utf8" },
    );
    if (arranque.status !== 0) throw new Error(arranque.stderr);
    await esperarPostgres();
    const migracion = aplicarMigraciones();
    if (migracion.status !== 0) throw new Error(migracion.stderr);
  }, 180_000);

  afterAll(() => {
    spawnSync("docker", ["rm", "-f", CONTENEDOR]);
  });

  it("crea las 29 tablas del modelo lógico", () => {
    const r = ejecutarSql(
      "SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE';",
    );
    expect(r.stdout.trim()).toBe("29");
  });

  it("acepta la cadena solicitud, atención, signos, evento e hito con valores válidos", () => {
    const cadena = [
      atencionValida,
      tripulanteSql("tango"),
      signosSql({ glasgow: 15, satO2: 98, fc: 80 }),
      eventoSql(ID.evento),
      hitoSql(ID.hito),
      entregaSql("REC-0001"),
    ].join("\n");
    const r = ejecutarSql(enTransaccion(cadena));
    expect(r.status, r.stderr).toBe(0);
  });

  it("un ROLLBACK no deja filas en las tablas del agregado", () => {
    const r = ejecutarSql(enTransaccion(""));
    expect(r.status, r.stderr).toBe(0);
    const filas = ejecutarSql("SELECT count(*) FROM solicitud_traslado;");
    expect(filas.stdout.trim()).toBe("0");
  });

  it.each(RECHAZOS)("rechaza $caso", ({ cuerpo, restriccion }) => {
    const r = ejecutarSql(enTransaccion(cuerpo));
    expect(r.status).not.toBe(0);
    expect(r.stderr).toContain(restriccion);
  });
});
