import { afterAll, beforeAll, expect, test } from "vitest";
import { crearClienteAdmin } from "../../src/lib/supabase/admin";
import { cargarAuditoria } from "../../src/lib/supabase/auditoria";
import {
  LOCAL_API_URL,
  LOCAL_SERVICE_ROLE_KEY,
  aplicarMigraciones,
  assertSetupReady,
  crearUsuariosSinteticos,
  fixtures,
  limpiar,
  pool,
} from "./_bootstrap";

// KIN-029 (RF-17, CU-15): paginación real, orden y ausencia de payload sobre auditoria_acceso,
// más el índice que sostiene el orden. El fixture es propio y aislado: todas las filas creadas
// llevan el mismo marcador en `recurso`, con timestamps posteriores a cualquier semilla, así que
// cada expectativa sale de lo que el test insertó (más un conteo leído de la base en el momento),
// nunca del estado acumulado. El teardown borra por el marcador, con o sin fallo.
const RECURSO = "kin029-auditoria-consulta";
const TAMANO = 20;
const baseFixture = new Date("2030-01-01T12:00:00.000Z");
const TOTAL_FILAS = 12;
const FILAS_CON_CUENTA = 10;

let setupError: unknown;
let idsEnOrdenEsperado: number[] = [];
let nombreJefatura = "";

beforeAll(async () => {
  try {
    await aplicarMigraciones();
    await crearUsuariosSinteticos();
    const cuentas = await pool.query<{ nombre_visible: string }>(
      "SELECT nombre_visible FROM public.usuario WHERE id = $1",
      [fixtures.users.jefatura],
    );
    nombreJefatura = cuentas.rows[0]?.nombre_visible ?? "";

    // Filas propias: 10 con cuenta de Jefatura y 2 sin cuenta. Cada una un minuto previo a la
    // siguiente: el orden descendente esperado es conocido sin depender de desempates.
    const { rows } = await pool.query<{ id: number; ocurrido_en: Date }>(
      `INSERT INTO public.auditoria_acceso (usuario_id, accion, recurso, resultado, ocurrido_en)
       SELECT
         CASE WHEN i < $4 THEN $2::uuid ELSE NULL END,
         (ARRAY['login', 'acceso_denegado'])[1 + i % 2],
         $3,
         (ARRAY['exito', 'rechazo'])[1 + i % 2],
         $1::timestamptz - (i * interval '1 minute')
       FROM generate_series(0, $5 - 1) AS i
       RETURNING id, ocurrido_en`,
      [baseFixture.toISOString(), fixtures.users.jefatura, RECURSO, FILAS_CON_CUENTA, TOTAL_FILAS],
    );
    idsEnOrdenEsperado = [...rows]
      .sort((a, b) => Date.parse(b.ocurrido_en.toISOString()) - Date.parse(a.ocurrido_en.toISOString()))
      // int8 llega como string desde pg; el adaptador normaliza a número.
      .map((fila) => Number(fila.id));
  } catch (error) {
    setupError = error;
  }
});

afterAll(async () => {
  try {
    // Teardown único: todas las filas del fixture llevan el marcador en `recurso`, no hay FK a
    // limpiar (usuario_id es nullable y sin borrado en cascada necesario) y las lecturas no mutan.
    await pool.query("DELETE FROM public.auditoria_acceso WHERE recurso = $1", [RECURSO]);
  } finally {
    await limpiar();
    await pool.end();
  }
});

function admin() {
  return crearClienteAdmin({ url: LOCAL_API_URL, serviceRoleKey: LOCAL_SERVICE_ROLE_KEY });
}

async function contarAuditoria(): Promise<number> {
  const { rows } = await pool.query<{ total: number }>(
    "SELECT count(*)::int AS total FROM public.auditoria_acceso",
  );
  return rows[0]?.total ?? 0;
}

test("la primera página arranca con el fixture propio en orden descendente por ocurrido_en", async () => {
  assertSetupReady(setupError);
  const resultado = await cargarAuditoria(admin(), { pagina: 1, tamano: TAMANO });
  if (!resultado.ok) throw new Error("cargarAuditoria falló");
  // Las 10 filas propias más recientes son las primeras de la página en el orden exacto insertado.
  expect(resultado.filas.slice(0, FILAS_CON_CUENTA).map((fila) => fila.id)).toEqual(idsEnOrdenEsperado.slice(0, FILAS_CON_CUENTA));
  const instantes = resultado.filas.map((fila) => Date.parse(fila.ocurridoEn));
  for (let i = 1; i < instantes.length; i++) {
    expect(instantes[i - 1]).toBeGreaterThanOrEqual(instantes[i]);
  }
});

test("el total coincide con el conteo real de la base al momento de la consulta", async () => {
  assertSetupReady(setupError);
  const antes = await contarAuditoria();
  const resultado = await cargarAuditoria(admin(), { pagina: 1, tamano: TAMANO });
  const despues = await contarAuditoria();
  if (!resultado.ok) throw new Error("cargarAuditoria falló");
  // Otra prueba en paralelo podría escribir filas de auditoría entre ambos conteos; el snapshot
  // del `count: exact` debe caer dentro de esa ventana y, si la base no cambió, exacto.
  if (antes === despues) {
    expect(resultado.total).toBe(antes);
  } else {
    expect(resultado.total).toBeGreaterThanOrEqual(antes);
    expect(resultado.total).toBeLessThanOrEqual(despues);
  }
});

test("la paginación no repite filas entre páginas y respeta el tamaño acotado", async () => {
  assertSetupReady(setupError);
  const totalBase = await contarAuditoria();
  if (totalBase < 3 * TAMANO) throw new Error(`La semilla no alcanza para 3 páginas: ${totalBase}`);
  const pagina1 = await cargarAuditoria(admin(), { pagina: 1, tamano: TAMANO });
  const pagina2 = await cargarAuditoria(admin(), { pagina: 2, tamano: TAMANO });
  const pagina3 = await cargarAuditoria(admin(), { pagina: 3, tamano: TAMANO });
  if (!pagina1.ok || !pagina2.ok || !pagina3.ok) throw new Error("cargarAuditoria falló");
  expect(pagina1.filas).toHaveLength(TAMANO);
  expect(pagina2.filas).toHaveLength(TAMANO);
  expect(pagina3.filas).toHaveLength(TAMANO);
  const vistas = new Set<number>();
  for (const pagina of [pagina1, pagina2, pagina3]) {
    for (const fila of pagina.filas) {
      expect(vistas.has(fila.id)).toBe(false);
      vistas.add(fila.id);
    }
  }
});

test("la última página devuelve el resto exacto que deriva del conteo de la base", async () => {
  assertSetupReady(setupError);
  const totalBase = await contarAuditoria();
  const ultimaPagina = Math.max(1, Math.ceil(totalBase / TAMANO));
  const restoEsperado = totalBase - (ultimaPagina - 1) * TAMANO;
  const resultado = await cargarAuditoria(admin(), { pagina: ultimaPagina, tamano: TAMANO });
  if (!resultado.ok) throw new Error("cargarAuditoria falló");
  expect(resultado.filas).toHaveLength(restoEsperado);
  expect(resultado.total).toBe(totalBase);
});

test("el actor con cuenta se resuelve por nombre visible y la fila sin cuenta no expone UUID", async () => {
  assertSetupReady(setupError);
  if (!nombreJefatura) throw new Error("La cuenta sintética de Jefatura no está disponible.");
  const resultado = await cargarAuditoria(admin(), { pagina: 1, tamano: TAMANO });
  if (!resultado.ok) throw new Error("cargarAuditoria falló");
  const propias = new Set(idsEnOrdenEsperado.map((id) => Number(id)));
  const conCuenta = resultado.filas.filter((fila) => propias.has(fila.id) && fila.actor !== null);
  const sinCuenta = resultado.filas.filter((fila) => propias.has(fila.id) && fila.actor === null);
  expect(conCuenta).toHaveLength(FILAS_CON_CUENTA);
  expect(sinCuenta).toHaveLength(TOTAL_FILAS - FILAS_CON_CUENTA);
  for (const fila of conCuenta) {
    expect(fila.actor?.nombreVisible).toBe(nombreJefatura);
    // El nombre visible es la etiqueta: ni la fila ni su actor contienen el UUID crudo.
    expect(JSON.stringify(fila)).not.toContain(fixtures.users.jefatura);
  }
  for (const fila of sinCuenta) {
    expect(fila.actor).toBeNull();
    expect(JSON.stringify(fila)).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/);
  }
});

test("la consulta nunca incluye un payload de eventos, solo metadatos de acceso", async () => {
  assertSetupReady(setupError);
  const resultado = await cargarAuditoria(admin(), { pagina: 1, tamano: TAMANO });
  if (!resultado.ok) throw new Error("cargarAuditoria falló");
  const clavesPermitidas = new Set(["id", "accion", "recurso", "resultado", "ocurridoEn", "actor"]);
  for (const fila of resultado.filas) {
    for (const clave of Object.keys(fila)) {
      expect(clavesPermitidas.has(clave)).toBe(true);
    }
  }
});

test("existe el índice que sostiene el orden por ocurrido_en con desempate por id", async () => {
  assertSetupReady(setupError);
  const { rows } = await pool.query<{ indexdef: string }>(
    `SELECT indexdef FROM pg_indexes
     WHERE schemaname = 'public' AND tablename = 'auditoria_acceso'
       AND indexname = 'auditoria_acceso_ocurrido_en_id_idx'`,
  );
  expect(rows[0]?.indexdef).toContain("(ocurrido_en, id)");
});
