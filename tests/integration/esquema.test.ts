import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { formatProcessFailure } from "./process-error.js";
import { comandoSpawn } from "../../scripts/plataforma";

// El DDL solo se prueba de verdad contra un motor real. Sin driver nuevo: psql corre dentro del
// contenedor con `docker exec`. `trust` no usa credenciales porque el contenedor es descartable.
// Sin skips: si Docker no corre, la suite falla.
const CONTENEDOR = `kintumed-esquema-test-${process.pid}`;
const IMAGEN = "postgres:17";
const DRIZZLE = new URL("../../drizzle/", import.meta.url);
let containerCreated = false;
let setupError: unknown;

const uuid = (n: number) => `00000000-0000-4000-8000-${n.toString(16).padStart(12, "0")}`;
const ID = {
  servicio: uuid(3),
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

// Catálogos con PK smallint según el diccionario.
const CAT = {
  rol: 1,
  via: 1,
  servicio: 1,
  recintoOrigen: 1,
  recintoDestino: 2,
  base: 1,
  tipoMovil: 1,
  movil: 1,
  tipoHito: 1,
  clave: 4,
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

const assertSetupReady = (error: unknown): void => {
  if (error === undefined) return;
  const reason = error instanceof Error ? error.message : String(error);
  throw new Error(`No se pudo preparar Postgres de esquema: ${reason}`, { cause: error });
};

const precheckLocalServices = (): void => {
  const docker = spawnSync("docker", ["info"], { stdio: "ignore" });
  if (docker.status !== 0) {
    throw new Error("Docker no está disponible. Inicia Docker u OrbStack antes de ejecutar la suite.");
  }

  const spawn = comandoSpawn("pnpm", ["exec", "supabase", "status", "-o", "json"]);
  const result = spawnSync(spawn.command, spawn.args, {
    encoding: "utf8",
    shell: spawn.shell,
  });
  if (result.status !== 0) {
    throw new Error("Supabase local no está disponible. Ejecuta `pnpm db:start` antes de la suite.");
  }

  try {
    const status = JSON.parse(result.stdout) as Record<string, unknown>;
    const serviceRoleKey = status.SERVICE_ROLE_KEY ?? status.service_role_key;
    if (
      typeof status.API_URL !== "string" ||
      typeof status.DB_URL !== "string" ||
      typeof serviceRoleKey !== "string"
    ) {
      throw new Error();
    }
  } catch {
    throw new Error("Supabase local no devolvió el estado requerido; no se imprimieron credenciales.");
  }
};

const solicitudSql = (id: string, folio: number, estado: string) => `
INSERT INTO solicitud_traslado (id, folio, recibida_en, via_ingreso_id, operadora_id, clave_id,
  servicio_origen_id, paciente_id, destino_solicitado_id, tipo_movil_req_id, estado, creada_en)
VALUES ('${id}', ${folio}, '2026-10-14T03:00:00Z', ${CAT.via}, '${ID.usuario}', ${CAT.clave},
  ${CAT.servicio}, '${ID.paciente}', ${CAT.recintoDestino}, ${CAT.tipoMovil}, '${estado}',
  '2026-10-14T03:00:00Z');`;

const atencionSql = (id: string, solicitudId: string, numeroFat: number, estado: string) => `
INSERT INTO atencion_traslado (id, solicitud_id, numero_fat, movil_id, despachador_id, estado)
VALUES ('${id}', '${solicitudId}', ${numeroFat}, ${CAT.movil}, '${ID.usuario}', '${estado}');`;

const tripulanteSql = (funcion: string) => `
INSERT INTO tripulante_atencion (atencion_id, usuario_id, funcion)
VALUES ('${ID.atencion}', '${ID.usuario}', '${funcion}');`;

const entregaSql = (receptorNombre: string) => `
INSERT INTO entrega_paciente (id, atencion_id, recinto_id, receptor_nombre, receptor_cargo,
  entregado_en, conforme)
VALUES ('${ID.entrega}', '${ID.atencion}', ${CAT.recintoDestino}, '${receptorNombre}', 'tens',
  '2026-10-14T03:07:00Z', true);`;

const signosSql = (signos: { glasgow: number; sat: number; fc: number }) => `
INSERT INTO control_signos (id, atencion_id, medido_en, glasgow, sat, fc, registrado_por)
VALUES ('${ID.controlSignos}', '${ID.atencion}', '2026-10-14T03:04:00Z', ${signos.glasgow},
  ${signos.sat}, ${signos.fc}, '${ID.usuario}');`;

const eventoSql = (id: string) => `
INSERT INTO evento (id, agregado, agregado_id, tipo, actor_id, origen, ocurrido_en, recibido_en)
VALUES ('${id}', 'atencion_traslado', '${ID.atencion}', 'hito_registrado', '${ID.usuario}', 'web',
  '2026-10-14T03:05:00Z', '2026-10-14T03:05:02Z');`;

const hitoSql = (id: string) => `
INSERT INTO hito_atencion (id, atencion_id, tipo_hito_id, ocurrido_en, registrado_por, evento_id)
VALUES ('${id}', '${ID.atencion}', ${CAT.tipoHito}, '2026-10-14T03:06:00Z', '${ID.usuario}',
  '${ID.evento}');`;

// Catálogos mínimos y una solicitud válida. Cada prueba la corre en su propia transacción.
const BASE = `
INSERT INTO rol (id, codigo, nombre) VALUES (${CAT.rol}, 'operadora', 'Operadora');
INSERT INTO base (id, codigo, nombre) VALUES (${CAT.base}, 'B1', 'base-sintetica');
INSERT INTO tipo_movil (id, codigo, nombre) VALUES (${CAT.tipoMovil}, 'ATS', 'Transporte simple');
INSERT INTO movil (id, numero, tipo_movil_id, base_id, estado)
VALUES (${CAT.movil}, 'M-01', ${CAT.tipoMovil}, ${CAT.base}, 'disponible');
INSERT INTO tipo_hito (id, codigo, orden) VALUES (${CAT.tipoHito}, 'despacho', 1);
INSERT INTO clave_traslado (id, descripcion, tipo, requiere_cama, vigente)
VALUES (${CAT.clave}, 'clave-sintetica', 'destino', true, true);
INSERT INTO recinto (id, codigo, nombre, tipo) VALUES
  (${CAT.recintoOrigen}, 'R1', 'recinto-origen-sintetico', 'hospital'),
  (${CAT.recintoDestino}, 'R2', 'recinto-destino-sintetico', 'hospital');
INSERT INTO servicio (id, recinto_id, nombre)
VALUES (${CAT.servicio}, ${CAT.recintoOrigen}, 'servicio-sintetico');
INSERT INTO via_ingreso (id, nombre) VALUES (${CAT.via}, 'via-sintetica');
INSERT INTO usuario (id, rol_id, nombre_visible, activo, creado_en)
VALUES ('${ID.usuario}', ${CAT.rol}, 'OP-001', true, '2026-10-14T03:00:00Z');
INSERT INTO paciente (id, codigo_sintetico) VALUES ('${ID.paciente}', 'PAC-0001');
${solicitudSql(ID.solicitud, 1, "registrada")}
`;

const enTransaccion = (cuerpo: string) => `BEGIN;\n${BASE}${cuerpo}\nROLLBACK;\n`;

const atencionValida = atencionSql(ID.atencion, ID.solicitud, 1, "despachada");

const RECHAZOS = [
  {
    caso: "estado de solicitud fuera del catálogo",
    cuerpo: `UPDATE solicitud_traslado SET estado = 'inventada' WHERE id = '${ID.solicitud}';`,
    restriccion: "solicitud_traslado_estado",
  },
  {
    caso: "estado de atención fuera del catálogo",
    cuerpo: atencionSql(ID.atencion, ID.solicitud, 1, "registrada"),
    restriccion: "atencion_traslado_estado",
  },
  {
    caso: "función de tripulante fuera del catálogo",
    cuerpo: atencionValida + tripulanteSql("capitan"),
    restriccion: "tripulante_atencion_funcion",
  },
  {
    caso: "glasgow bajo el rango válido",
    cuerpo: atencionValida + signosSql({ glasgow: 2, sat: 98, fc: 80 }),
    restriccion: "control_signos_glasgow",
  },
  {
    caso: "saturación de O2 fuera del rango válido",
    cuerpo: atencionValida + signosSql({ glasgow: 15, sat: 49, fc: 80 }),
    restriccion: "control_signos_sat",
  },
  {
    caso: "frecuencia cardiaca fuera del rango válido",
    cuerpo: atencionValida + signosSql({ glasgow: 15, sat: 98, fc: 251 }),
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
    cuerpo: solicitudSql(ID.solicitudDuplicada, 1, "registrada"),
    restriccion: "solicitud_traslado_folio_unique",
  },
  {
    caso: "teléfono del solicitante de más de 20 caracteres",
    cuerpo: `UPDATE solicitud_traslado SET solicitante_telefono = repeat('1', 21)
WHERE id = '${ID.solicitud}';`,
    restriccion: "solicitud_traslado_solicitante_telefono_largo",
  },
  {
    caso: "resultado de intento fuera del catálogo",
    cuerpo: `INSERT INTO intento_cama (solicitud_id, recinto_id, consultado_en, receptor_cargo, resultado, gestor_id)
VALUES ('${ID.solicitud}', ${CAT.recintoDestino}, '2026-10-14T03:01:00Z', 'Cargo sintético', 'pendiente', '${ID.usuario}');`,
    restriccion: "intento_cama_resultado",
  },
  {
    caso: "estado de móvil fuera del catálogo",
    cuerpo: `INSERT INTO movil (id, numero, tipo_movil_id, base_id, estado)
VALUES (2, 'M-02', ${CAT.tipoMovil}, ${CAT.base}, 'volando');`,
    restriccion: "movil_estado",
  },
  {
    caso: "tipo de clave fuera del catálogo",
    cuerpo: `INSERT INTO clave_traslado (id, descripcion, tipo, requiere_cama, vigente)
VALUES (6, 'clave-sintetica', 'otro', false, true);`,
    restriccion: "clave_traslado_tipo",
  },
  {
    caso: "segunda atención para la misma solicitud",
    cuerpo: atencionValida + atencionSql(ID.atencionDuplicada, ID.solicitud, 2, "despachada"),
    restriccion: "atencion_traslado_solicitud_id_unique",
  },
  {
    caso: "atención que apunta a una solicitud inexistente",
    cuerpo: atencionSql(ID.atencion, ID.solicitudInexistente, 1, "despachada"),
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
    try {
      precheckLocalServices();
      const arranque = spawnSync(
        "docker",
        ["run", "-d", "--rm", "--name", CONTENEDOR, "-e", "POSTGRES_HOST_AUTH_METHOD=trust", IMAGEN],
        { encoding: "utf8" },
      );
      if (arranque.status !== 0) {
        throw new Error(formatProcessFailure("Falló el arranque del contenedor de prueba", arranque.stderr));
      }
      containerCreated = true;
      await esperarPostgres();
      const migracion = aplicarMigraciones();
      if (migracion.status !== 0) {
        throw new Error(formatProcessFailure("Falló la aplicación de migraciones", migracion.stderr));
      }
    } catch (error) {
      setupError = error;
    }
  }, 180_000);

  afterAll(() => {
    if (!containerCreated) return;
    const cleanup = spawnSync("docker", ["rm", "-f", CONTENEDOR], { encoding: "utf8" });
    if (cleanup.status !== 0) {
      throw new Error(formatProcessFailure("Falló el retiro del contenedor de prueba", cleanup.stderr));
    }
  });

  it("crea las tablas del modelo y de operación, incluida sonda_estado", () => {
    assertSetupReady(setupError);
    const r = ejecutarSql(
      "SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE';",
    );
    expect(r.stdout.trim()).toBe("35");
  });

  it("sonda_estado indexa por componente y tiempo y rechaza valores fuera de dominio", () => {
    assertSetupReady(setupError);
    const indice = ejecutarSql(`SELECT indexdef FROM pg_indexes WHERE tablename = 'sonda_estado';`);
    expect(indice.status, indice.stderr).toBe(0);
    expect(indice.stdout).toContain("USING btree (componente, medido_en)");
    for (const [values, check] of [
      ["'desconocido', true, 1, now()", "sonda_estado_componente_valido"],
      ["'base', true, -1, now()", "sonda_estado_latencia_no_negativa"],
    ]) {
      const r = ejecutarSql(`INSERT INTO sonda_estado VALUES (${values});`);
      expect(r.status).not.toBe(0);
      expect(r.stderr).toContain(check);
    }
  });

  it("permite NULL en solicitante_telefono y define la columna como nullable", () => {
    assertSetupReady(setupError);
    const metadata = ejecutarSql(
      `SELECT is_nullable FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'solicitud_traslado'
         AND column_name = 'solicitante_telefono';`,
    );
    expect(metadata.status, metadata.stderr).toBe(0);
    expect(metadata.stdout.trim()).toBe("YES");

    const nullable = ejecutarSql(
      enTransaccion(`UPDATE solicitud_traslado SET solicitante_telefono = NULL
WHERE id = '${ID.solicitud}';`),
    );
    expect(nullable.status, nullable.stderr).toBe(0);
  });

  it("numero_fat usa una identidad BY DEFAULT que inicia en 10001", () => {
    assertSetupReady(setupError);
    const identity = ejecutarSql(`
      SELECT attidentity::text || '|' || (
        SELECT seqstart::text
        FROM pg_sequence
        WHERE seqrelid = pg_get_serial_sequence('public.atencion_traslado', 'numero_fat')::regclass
      )
      FROM pg_attribute
      WHERE attrelid = 'public.atencion_traslado'::regclass
        AND attname = 'numero_fat'
        AND NOT attisdropped;
    `);
    expect(identity.status, identity.stderr).toBe(0);
    expect(identity.stdout.trim()).toBe("d|10001");
  });

  it("acepta la cadena solicitud, atención, signos, evento e hito con valores válidos", () => {
    assertSetupReady(setupError);
    const cadena = [
      atencionValida,
      tripulanteSql("tango"),
      signosSql({ glasgow: 15, sat: 98, fc: 80 }),
      eventoSql(ID.evento),
      hitoSql(ID.hito),
      entregaSql("Receptor Sintetico"),
    ].join("\n");
    const r = ejecutarSql(enTransaccion(cadena));
    expect(r.status, r.stderr).toBe(0);
  });

  it("un ROLLBACK no deja filas en las tablas del agregado", () => {
    assertSetupReady(setupError);
    const r = ejecutarSql(enTransaccion(""));
    expect(r.status, r.stderr).toBe(0);
    const filas = ejecutarSql("SELECT count(*) FROM solicitud_traslado;");
    expect(filas.stdout.trim()).toBe("0");
  });

  it.each(RECHAZOS)("rechaza $caso", ({ cuerpo, restriccion }) => {
    assertSetupReady(setupError);
    const r = ejecutarSql(enTransaccion(cuerpo));
    expect(r.status).not.toBe(0);
    expect(r.stderr).toContain(restriccion);
  });
});
