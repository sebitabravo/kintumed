import type { PoolClient } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { UserRole } from "../../src/db/enums";
import { comoUsuario, enTransaccion, type ResultadoComo } from "./_ataques";
import { aplicarMigraciones, crearUsuariosSinteticos, fixtures, limpiar, pool } from "./_bootstrap";

// Pruebas adversariales DB-04 a DB-07 (docs/seguridad.md, D-121): escrituras y lecturas directas por PostgREST
// que la matriz de la Tabla 20 o la máquina de estados no permiten. Postgres real, transacción revertida.
const timestamp = "2026-01-01T12:30:00.000Z";
const solicitudId = "00000000-0115-4000-8000-000000000001";
const eventoAtencion = "00000000-0115-4000-8000-000000000002";
const eventoSolicitud = "00000000-0115-4000-8000-000000000003";

let setupError: unknown;

beforeAll(async () => {
  try {
    await aplicarMigraciones();
    await crearUsuariosSinteticos();
  } catch (error) {
    setupError = error;
  }
});

afterAll(async () => {
  try {
    await limpiar();
  } finally {
    await pool.end();
  }
});

const transaccion = (accion: (client: PoolClient) => Promise<void>) => enTransaccion(setupError, accion);

const como = (client: PoolClient, rol: UserRole, sql: string, values: unknown[] = []): Promise<ResultadoComo> =>
  comoUsuario(client, fixtures.users[rol], sql, values);

// Como dueño de la tabla: la máquina de estados no se recorre, solo se deja la solicitud en el estado del ataque.
async function solicitudEn(client: PoolClient, estado: string): Promise<void> {
  await client.query(
    `INSERT INTO public.solicitud_traslado
     (id, recibida_en, via_ingreso_id, operadora_id, clave_id, servicio_origen_id,
      paciente_id, destino_solicitado_id, tipo_movil_req_id, estado, programada_para, creada_en)
     VALUES ($1, $2, 30001, $3, 30001, 30001, $4, 30001, 30001, $5, $2, $2)`,
    [solicitudId, timestamp, fixtures.users.operadora, fixtures.patientIds[2], estado],
  );
}

async function estadoSolicitud(client: PoolClient): Promise<Record<string, unknown>> {
  const { rows } = await client.query(
    "SELECT estado, programada_para, clave_final_id FROM public.solicitud_traslado WHERE id = $1",
    [solicitudId],
  );
  return rows[0];
}

describe("ataque DB-04: gestor_cama lee signos vitales y receptor por GET /rest/v1/evento", () => {
  async function eventos(client: PoolClient): Promise<void> {
    await client.query(
      `INSERT INTO public.evento (id, agregado, agregado_id, tipo, datos, actor_id, origen, ocurrido_en, recibido_en)
       VALUES ($1, 'atencion', $2, 'control_signos', '{"fc": 80, "sat": 96}', $3, 'pwa', $4, $4),
              ($5, 'solicitud_traslado', $6, 'evaluar', NULL, $7, 'web', $4, $4)`,
      [
        eventoAtencion, fixtures.attentionIds[0], fixtures.users.tripulacion, timestamp,
        eventoSolicitud, fixtures.requestIds[0], fixtures.users.operadora,
      ],
    );
  }

  it("niega a gestor_cama los eventos de la atención (Tabla 20: no lee hitos, signos, incidentes ni entrega)", () =>
    transaccion(async (client) => {
      await eventos(client);
      const leido = await como(client, "gestor_cama", "SELECT id FROM public.evento WHERE id = $1", [eventoAtencion]);
      expect(leido.error).toBeUndefined();
      expect(leido.rowCount).toBe(0);
    }));

  it("mantiene a gestor_cama leyendo los eventos de la solicitud, y a operadora los de la atención", () =>
    transaccion(async (client) => {
      await eventos(client);
      expect((await como(client, "gestor_cama", "SELECT id FROM public.evento WHERE id = $1",
        [eventoSolicitud])).rowCount).toBe(1);
      expect((await como(client, "operadora", "SELECT id FROM public.evento WHERE id = $1",
        [eventoAtencion])).rowCount).toBe(1);
    }));
});

describe("ataque DB-05: operadora salta hitos y entrega con PATCH a solicitud_traslado.estado", () => {
  for (const [desde, hacia] of [["despachada", "en_curso"], ["en_curso", "entregada"]] as const) {
    it(`rechaza ${desde} -> ${hacia} directo sin hito ni entrega`, () =>
      transaccion(async (client) => {
        await solicitudEn(client, desde);
        const ataque = await como(client, "operadora",
          "UPDATE public.solicitud_traslado SET estado = $2 WHERE id = $1", [solicitudId, hacia]);
        expect(ataque.error).toMatchObject({ code: "42501", message: "avance_solo_por_tripulacion" });
        expect((await estadoSolicitud(client)).estado).toBe(desde);
      }));
  }
});

describe("ataque DB-06: operadora reescribe programación y clave final después del despacho", () => {
  for (const estado of ["despachada", "cerrada"] as const) {
    it(`rechaza cambiar programada_para y clave_final_id con la solicitud ${estado}`, () =>
      transaccion(async (client) => {
        await solicitudEn(client, estado);
        const antes = await estadoSolicitud(client);
        const programacion = await como(client, "operadora",
          "UPDATE public.solicitud_traslado SET programada_para = $2 WHERE id = $1",
          [solicitudId, "2026-02-01T08:00:00.000Z"]);
        expect(programacion.error).toMatchObject({ code: "42501", message: "solicitud_solo_por_rpc" });
        const clave = await como(client, "operadora",
          "UPDATE public.solicitud_traslado SET clave_final_id = 30001 WHERE id = $1", [solicitudId]);
        expect(clave.error).toMatchObject({ code: "42501", message: "solicitud_solo_por_rpc" });
        expect(await estadoSolicitud(client)).toEqual(antes);
      }));
  }

  it("sigue permitiendo fijar la programación antes del despacho", () =>
    transaccion(async (client) => {
      await solicitudEn(client, "programada");
      const programacion = await como(client, "operadora",
        "UPDATE public.solicitud_traslado SET programada_para = $2 WHERE id = $1",
        [solicitudId, "2026-02-01T08:00:00.000Z"]);
      expect(programacion.error).toBeUndefined();
      expect(programacion.rowCount).toBe(1);
    }));
});

describe("ataque DB-07: admin edita usuario por PATCH directo, sin las guardas ni la auditoría de las RPC", () => {
  it("no deja al admin desactivarse ni cambiar su rol sin pasar por las RPC auditadas (00031)", () =>
    transaccion(async (client) => {
      const desactivar = await como(client, "admin",
        "UPDATE public.usuario SET activo = FALSE WHERE id = $1", [fixtures.users.admin]);
      expect(desactivar.rowCount).toBe(0);
      const degradar = await como(client, "admin",
        "UPDATE public.usuario SET rol_id = 1 WHERE id = $1", [fixtures.users.admin]);
      expect(degradar.rowCount).toBe(0);
      const { rows } = await client.query("SELECT activo, rol_id FROM public.usuario WHERE id = $1",
        [fixtures.users.admin]);
      expect(rows[0]).toEqual({ activo: true, rol_id: 5 });
    }));
});

describe("ataque DB-08 (SA-003): cuenta con MFA verificado intenta leer PostgREST con JWT aal1", () => {
  it("anula rol_actual() y oculta filas con aal1, y restaura acceso con aal2", () =>
    transaccion(async (client) => {
      await client.query(
        `INSERT INTO auth.mfa_factors (id, user_id, friendly_name, factor_type, status, created_at, updated_at, secret)
         VALUES ('00000000-0115-4000-8000-000000000099', $1, 'Kintumed', 'totp', 'verified', now(), now(), 'JBSWY3DPEHPK3PXP')`,
        [fixtures.users.admin],
      );

      const rolAal1 = await comoUsuario(client, fixtures.users.admin, "SELECT public.rol_actual() AS rol", [], "aal1");
      expect(rolAal1.error).toBeUndefined();
      expect(rolAal1.rows[0]?.rol).toBeNull();

      const solicitudesAal1 = await comoUsuario(
        client,
        fixtures.users.admin,
        "SELECT id FROM public.solicitud_traslado",
        [],
        "aal1",
      );
      expect(solicitudesAal1.rowCount).toBe(0);

      const rolAal2 = await comoUsuario(client, fixtures.users.admin, "SELECT public.rol_actual() AS rol", [], "aal2");
      expect(rolAal2.rows[0]?.rol).toBe("admin");

      const solicitudesAal2 = await comoUsuario(
        client,
        fixtures.users.admin,
        "SELECT id FROM public.solicitud_traslado",
        [],
        "aal2",
      );
      expect(solicitudesAal2.rowCount).toBeGreaterThan(0);
    }));
});

describe("ataque DB-09 (SA-003): admin intenta INSERT directo en public.usuario sin RPC auditada", () => {
  it("rechaza el alta directa en public.usuario", () =>
    transaccion(async (client) => {
      const insercion = await como(
        client,
        "admin",
        `INSERT INTO public.usuario (id, rol_id, nombre_visible, cargo, activo, creado_en)
         VALUES ('00000000-0115-4000-8000-000000000098', 5, 'Admin oculto', 'Cargo', TRUE, now())`,
      );
      expect(insercion.error?.code).toBe("42501");
    }));
});

describe("ataque DB-10 (SA-004): operadora intenta insertar PII en paciente.prevision por INSERT directo", () => {
  it("bloquea RUN o nombre propio en public.paciente.prevision con texto_con_pii", () =>
    transaccion(async (client) => {
      const conRun = await como(
        client,
        "operadora",
        `INSERT INTO public.paciente (id, codigo_sintetico, es_sintetico, prevision, edad)
         VALUES ('00000000-0115-4000-8000-000000000097', 'PAC-9897', TRUE, '12.345.678-9', 40)`,
      );
      expect(conRun.error).toMatchObject({ code: "P0001", message: "texto_con_pii" });

      const conNombre = await como(
        client,
        "operadora",
        `INSERT INTO public.paciente (id, codigo_sintetico, es_sintetico, prevision, edad)
         VALUES ('00000000-0115-4000-8000-000000000096', 'PAC-9896', TRUE, 'Juan Pérez', 40)`,
      );
      expect(conNombre.error).toMatchObject({ code: "P0001", message: "texto_con_pii" });
    }));
});

describe("ataque DB-11 (SA-006): sobrecarga única de registrar_solicitud y CHECK dias_espera >= 0", () => {
  it("conserva una única sobrecarga de public.registrar_solicitud y bloquea dias_espera negativos en tabla", () =>
    transaccion(async (client) => {
      const { rows } = await client.query<{ total: number }>(
        `SELECT count(*)::int AS total
         FROM pg_proc p
         JOIN pg_namespace n ON n.oid = p.pronamespace
         WHERE n.nspname = 'public' AND p.proname = 'registrar_solicitud'`,
      );
      expect(rows[0]?.total).toBe(1);

      let codigoError: string | undefined;
      await client.query("SAVEPOINT check_dias");
      try {
        await client.query(
          `INSERT INTO public.solicitud_traslado
           (id, recibida_en, via_ingreso_id, operadora_id, clave_id, servicio_origen_id,
            paciente_id, destino_solicitado_id, tipo_movil_req_id, estado, dias_espera, creada_en)
           VALUES ($1, $2, 30001, $3, 30001, 30001, $4, 30001, 30001, 'registrada', -1, $2)`,
          [solicitudId, timestamp, fixtures.users.operadora, fixtures.patientIds[2]],
        );
      } catch (error) {
        codigoError = (error as { code?: string }).code;
      }
      await client.query("ROLLBACK TO SAVEPOINT check_dias");
      await client.query("RELEASE SAVEPOINT check_dias");
      expect(codigoError).toBe("23514");
    }));
});
