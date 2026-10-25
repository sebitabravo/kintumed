import type { PoolClient } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { transicionar, type AccionSolicitud, type EstadoSolicitud } from "../../src/lib/estados";
import {
  ordenarEventos,
  reconstruirHistorial,
  type EventoHistorial,
} from "../../src/lib/solicitud/historial";
import { ETIQUETA_ESTADO_SOLICITUD } from "../../src/lib/solicitud/presentacion";
import { REQUEST_STATES, USER_ROLES } from "../../src/db/enums";
import { DISTRIBUCION_ESTADOS, generarCasos, type CasosSeed } from "../../scripts/seed/generar-casos";
import { aplicarCasos } from "../../scripts/seed/persistencia";
import { aplicarMigraciones, pool } from "./_bootstrap";

// La suite se ancla a los ids que genera el semillero, no a un rango de folio: así ni una carga
// manual de `pnpm db:seed` ni una fila ajena con folio alto pueden alterar los conteos.
const CASOS = generarCasos();
const IDS_SOLICITUD = CASOS.solicitudes.map((solicitud) => solicitud.id);
const IDS_USUARIO = CASOS.usuarios.map((usuario) => usuario.id);

// Las 24 tablas que escribe el seed, con la columna por la que se ordenan para la huella.
const TABLAS_DE_LA_SEMILLA: { tabla: string; orden: string }[] = [
  { tabla: "rol", orden: "t.id" },
  { tabla: "tipo_movil", orden: "t.id" },
  { tabla: "base", orden: "t.id" },
  { tabla: "recinto", orden: "t.id" },
  { tabla: "servicio", orden: "t.id" },
  { tabla: "via_ingreso", orden: "t.id" },
  { tabla: "clave_traslado", orden: "t.id" },
  { tabla: "motivo_suspension", orden: "t.id" },
  { tabla: "requerimiento", orden: "t.id" },
  { tabla: "tipo_incidente", orden: "t.id" },
  { tabla: "tipo_hito", orden: "t.id" },
  { tabla: "movil", orden: "t.id" },
  { tabla: "usuario", orden: "t.id" },
  { tabla: "dispositivo", orden: "t.id" },
  { tabla: "paciente", orden: "t.id" },
  { tabla: "solicitud_traslado", orden: "t.folio" },
  { tabla: "solicitud_requerimiento", orden: "t.solicitud_id, t.requerimiento_id" },
  { tabla: "atencion_traslado", orden: "t.numero_fat" },
  { tabla: "tripulante_atencion", orden: "t.atencion_id, t.usuario_id" },
  { tabla: "evento", orden: "t.id" },
  { tabla: "hito_atencion", orden: "t.atencion_id, t.tipo_hito_id" },
  { tabla: "incidente", orden: "t.id" },
  { tabla: "intento_cama", orden: "t.id" },
  { tabla: "entrega_paciente", orden: "t.id" },
];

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
     WHERE e.agregado = 'solicitud_traslado' AND e.agregado_id = ANY($1::uuid[])`,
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
  await aplicarMigraciones();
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
  it("keeps key 4 as the only bed-required seeded transfer key", async () => {
    await aplicarCasos(cliente, CASOS);
    const claves = await cliente.query<{ id: number; requiere_cama: boolean }>(
      `SELECT id, requiere_cama FROM public.clave_traslado
       WHERE id = ANY($1::smallint[]) AND requiere_cama ORDER BY id`,
      [[4, 6, 15, 16]],
    );

    expect(claves.rows).toEqual([{ id: 4, requiere_cama: true }]);
  });

  it("carga los conteos esperados", async () => {
    await aplicarCasos(cliente, generarCasos());

    expect(await contarSolicitudes()).toBe(200);
    expect(await contarDePaciente("AND t.es_sintetico")).toBe(150);
    expect(await contarDeSolicitud("atencion_traslado")).toBe(80);
    // Informe 2 P3: regreso, en_base y disponible van tras entrega; cierre suma 9 hitos.
    // 20×1 (despachada) + 20×3 (en_curso) + 20×6 (entregada) + 20×9 (cerrada) = 380.
    expect(await contarDeAtencion("hito_atencion")).toBe(380);
    expect(await contarEventosDeSolicitud()).toBe(
      CASOS.eventos.filter((event) => event.agregado === "solicitud_traslado").length,
    );
    expect(await contarDeSolicitud("intento_cama")).toBe(CASOS.intentos.length);
    const intentosSinEvaluar = await cliente.query<{ intento_id: string }>(
      `SELECT i.id AS intento_id
       FROM public.intento_cama i
       JOIN public.solicitud_traslado s ON s.id = i.solicitud_id
       LEFT JOIN public.evento e
         ON e.agregado = 'solicitud_traslado'
        AND e.agregado_id = s.id
        AND e.tipo = 'evaluar'
       WHERE s.id = ANY($1::uuid[]) AND e.id IS NULL`,
      [IDS_SOLICITUD],
    );
    expect(intentosSinEvaluar.rows).toHaveLength(0);
    expect(await contarDeAtencion("incidente")).toBe(6);
    expect(await contarDeAtencion("entrega_paciente")).toBe(40);
    expect(await contar("SELECT count(*) AS total FROM public.requerimiento WHERE id = ANY($1::smallint[])", [
      CASOS.catalogos.requerimiento.map((fila) => fila.id),
    ])).toBe(18);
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
    await aplicarCasos(cliente, CASOS);
    expect(await contarDePaciente()).toBeGreaterThan(0);
    expect(await contarDeAtencion("entrega_paciente")).toBeGreaterThan(0);
    expect(await contar("SELECT count(*) AS total FROM public.usuario WHERE id = ANY($1::uuid[])", [IDS_USUARIO]))
      .toBeGreaterThan(0);
    expect(
      await contarDePaciente("AND t.codigo_sintetico !~ '^PAC-[0-9]+$'"),
    ).toBe(0);
    expect(
      await contarDeAtencion("entrega_paciente", "AND t.receptor_nombre !~ '^Receptor sintético [0-9]+$'"),
    ).toBe(0);
    expect(
      await contar(
        `SELECT count(*) AS total FROM public.usuario
         WHERE id = ANY($1::uuid[]) AND nombre_visible NOT LIKE 'Usuario sintético KIN-006%'`,
        [IDS_USUARIO],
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

  it("reproduce todas las historias persistidas hasta el estado de la solicitud", async () => {
    await aplicarCasos(cliente, CASOS);
    const claves = await cliente.query<{ id: number; requiere_cama: boolean }>(
      "SELECT id, requiere_cama FROM public.clave_traslado",
    );
    const requiereCamaPorClave = new Map(claves.rows.map((clave) => [clave.id, clave.requiere_cama]));
    const requests = await cliente.query<{
      id: string; estado: EstadoSolicitud; solicitud_origen_id: string | null;
    }>(
      "SELECT id, estado, solicitud_origen_id FROM public.solicitud_traslado WHERE id = ANY($1::uuid[])",
      [IDS_SOLICITUD],
    );
    const events = await cliente.query<{
      agregado_id: string; tipo: AccionSolicitud; estado_anterior: EstadoSolicitud | null;
      estado_nuevo: EstadoSolicitud; datos: Record<string, unknown>; ocurrido_en: Date;
    }>(
      `SELECT agregado_id, tipo, estado_anterior, estado_nuevo, datos, ocurrido_en
       FROM public.evento WHERE agregado = 'solicitud_traslado' AND agregado_id = ANY($1::uuid[])
         AND tipo <> 'intento_cama'
       ORDER BY ocurrido_en`,
      [IDS_SOLICITUD],
    );
    // Los intentos no son transiciones: se cuentan aparte, uno por intento persistido.
    const intentosPersistidos = await cliente.query<{ total: number }>(
      `SELECT count(*)::int AS total FROM public.evento
       WHERE agregado = 'solicitud_traslado' AND tipo = 'intento_cama' AND agregado_id = ANY($1::uuid[])`,
      [IDS_SOLICITUD],
    );
    expect(intentosPersistidos.rows[0]?.total).toBe(CASOS.intentos.length);
    expect(requests.rows).toHaveLength(CASOS.solicitudes.length);
    for (const request of requests.rows) {
      const history = events.rows.filter((event) => event.agregado_id === request.id);
      expect(history.length).toBeGreaterThan(0);
      let state: EstadoSolicitud | null = null;
      for (const [index, event] of history.entries()) {
        expect(event.estado_anterior).toBe(state);
        let source = state;
        if (index === 0 && event.tipo === "reprogramar") {
          const origin = requests.rows.find((item) => item.id === request.solicitud_origen_id)!;
          const suspension = events.rows.filter((item) => item.agregado_id === origin.id).at(-1)!;
          expect(event.datos).toEqual({ solicitudOrigenId: origin.id });
          expect(suspension.tipo).toBe("suspender");
          expect(event.ocurrido_en.getTime()).toBeGreaterThan(suspension.ocurrido_en.getTime());
          source = origin.estado;
        }
        const claveRequiereCama = requiereCamaPorClave.get(event.datos.clave as number);
        const result = transicionar(source, event.tipo, { ...event.datos, claveRequiereCama });
        expect(result.ok, `${request.id}: ${event.tipo}`).toBe(true);
        if (!result.ok) throw new Error("Historia persistida inválida");
        expect(event.estado_nuevo).toBe(result.estadoNuevo);
        state = result.estadoNuevo;
      }
      expect(state).toBe(request.estado);
    }
  });

  it("CP-17 reconstruye la cronología, el actor y el resultado de las 200 solicitudes sintéticas", async () => {
    await aplicarCasos(cliente, CASOS);
    const idsAtencion = CASOS.atenciones.map((atencion) => atencion.id);
    const eventosDb = await cliente.query<{
      id: string;
      agregado: string;
      agregado_id: string;
      tipo: string;
      estado_anterior: string | null;
      estado_nuevo: string | null;
      datos: Record<string, unknown> | null;
      actor_id: string;
      origen: string;
      ocurrido_en: string;
      recibido_en: string;
    }>(
      `SELECT id::text, agregado, agregado_id::text, tipo, estado_anterior, estado_nuevo,
              datos, actor_id::text, origen, ocurrido_en::text, recibido_en::text
       FROM public.evento
       WHERE agregado_id = ANY($1::uuid[])
       ORDER BY ocurrido_en, recibido_en, id`,
      [[...IDS_SOLICITUD, ...idsAtencion]],
    );
    const usuariosDb = await cliente.query<{ id: string; nombre_visible: string }>(
      "SELECT id::text, nombre_visible FROM public.usuario WHERE id = ANY($1::uuid[])",
      [IDS_USUARIO],
    );
    const actores = new Map(usuariosDb.rows.map((usuario) => [usuario.id, usuario.nombre_visible]));
    const resultadoEsperado = (evento: EventoHistorial): string => {
      if (evento.estadoNuevo && (REQUEST_STATES as readonly string[]).includes(evento.estadoNuevo)) {
        return ETIQUETA_ESTADO_SOLICITUD[evento.estadoNuevo as EstadoSolicitud];
      }
      if (evento.tipo.startsWith("hito_")) return "Hito registrado";
      if (evento.tipo === "intento_cama") {
        const etiquetas: Record<string, string> = {
          aceptada: "Aceptada",
          rechazada: "Rechazada",
          sin_respuesta: "Sin respuesta",
        };
        const resultado = evento.datos?.resultado;
        if (typeof resultado !== "string") return "Resultado no disponible";
        return etiquetas[resultado] ?? "Resultado no disponible";
      }
      return "Evento registrado";
    };
    const eventoDominio = (evento: (typeof eventosDb.rows)[number]): EventoHistorial => ({
      id: evento.id,
      agregado: evento.agregado,
      tipo: evento.tipo,
      estadoAnterior: evento.estado_anterior,
      estadoNuevo: evento.estado_nuevo,
      datos: evento.datos,
      actorId: evento.actor_id,
      origen: evento.origen,
      ocurridoEn: evento.ocurrido_en,
      recibidoEn: evento.recibido_en,
    });
    const eventoSeedDominio = (evento: CasosSeed["eventos"][number]): EventoHistorial => ({
      id: evento.id,
      agregado: evento.agregado,
      tipo: evento.tipo,
      estadoAnterior: evento.estadoAnterior,
      estadoNuevo: evento.estadoNuevo,
      datos: evento.datos,
      actorId: evento.actorId,
      origen: evento.origen,
      ocurridoEn: evento.ocurridoEn,
      recibidoEn: evento.recibidoEn,
    });

    expect(eventosDb.rows).toHaveLength(CASOS.eventos.length);
    expect(CASOS.solicitudes).toHaveLength(200);
    for (const solicitud of CASOS.solicitudes) {
      const atencionIds = CASOS.atenciones
        .filter((atencion) => atencion.solicitudId === solicitud.id)
        .map((atencion) => atencion.id);
      const eventosEsperados = CASOS.eventos
        .filter((evento) => evento.agregadoId === solicitud.id || atencionIds.includes(evento.agregadoId))
        .map(eventoSeedDominio);
      const eventosPersistidos = eventosDb.rows
        .filter((evento) => evento.agregado_id === solicitud.id || atencionIds.includes(evento.agregado_id))
        .map(eventoDominio);
      const cronologiaEsperada = ordenarEventos(eventosEsperados);
      const cronologiaPersistida = ordenarEventos(eventosPersistidos);
      const entradas = reconstruirHistorial(eventosPersistidos, actores, {
        recintos: new Map(),
        motivosRechazo: new Map(),
      });

      expect(cronologiaPersistida.map((evento) => evento.id)).toEqual(
        cronologiaEsperada.map((evento) => evento.id),
      );
      expect(entradas).toHaveLength(cronologiaEsperada.length);
      expect(entradas.map((entrada) => entrada.actor)).toEqual(
        cronologiaEsperada.map((evento) => actores.get(evento.actorId)),
      );
      expect(entradas.map((entrada) => entrada.resultado)).toEqual(
        cronologiaEsperada.map(resultadoEsperado),
      );
      expect(entradas.every((entrada) => entrada.hito.trim())).toBe(true);
    }
  });

  it("rechaza un evento sintético incompatible sin mezclar versiones", async () => {
    await aplicarCasos(cliente, CASOS);
    await cliente.query("SAVEPOINT incompatible_seed");
    try {
      const event = CASOS.eventos[0]!;
      const conflictingId = "00000000-0000-4000-8000-000000009001";
      await cliente.query(
        `INSERT INTO public.evento (id, agregado, agregado_id, tipo, estado_anterior, estado_nuevo,
          datos, actor_id, dispositivo_id, origen, ocurrido_en, recibido_en)
         SELECT $1::uuid, agregado, agregado_id, 'evento_sintetico_incompatible', estado_anterior,
          estado_nuevo, datos, actor_id, dispositivo_id, origen, ocurrido_en, recibido_en
         FROM public.evento WHERE id = $2::uuid`,
        [conflictingId, event.id],
      );
      expect(await contar("SELECT count(*) AS total FROM public.evento WHERE id = $1::uuid", [conflictingId]))
        .toBe(1);
      const incompatible = { ...CASOS, eventos: [{ ...event, id: conflictingId }, ...CASOS.eventos] };
      await expect(aplicarCasos(cliente, incompatible))
        .rejects.toThrow(/semilla local.*generador.*docs\/configuracion-supabase\.md/i);
    } finally {
      await cliente.query("ROLLBACK TO SAVEPOINT incompatible_seed");
      await cliente.query("RELEASE SAVEPOINT incompatible_seed");
    }
    expect(await contar("SELECT count(*) AS total FROM public.evento WHERE tipo = $1", [
      "evento_sintetico_incompatible",
    ])).toBe(0);
  });

  it("no sobrescribe el catálogo de roles, que es canónico de la migración", async () => {
    // `supabase/migrations/00001_rls_por_roles.sql` crea `rol` con sus nombres y descripciones.
    // El seed solo lo rellena si faltara: si lo sobrescribiera, el catálogo dejaría de coincidir
    // con la migración (por ejemplo "Operadora" pasaría a ser "Rol operadora").
    const antes = await cliente.query<{ id: number; codigo: string; nombre: string; descripcion: string }>(
      "SELECT id, codigo, nombre, descripcion FROM public.rol ORDER BY id",
    );
    await aplicarCasos(cliente, CASOS);
    const despues = await cliente.query<{ id: number; codigo: string; nombre: string; descripcion: string }>(
      "SELECT id, codigo, nombre, descripcion FROM public.rol ORDER BY id",
    );

    expect(despues.rows).toEqual(antes.rows);
    expect(despues.rows.map((rol) => rol.codigo)).toEqual([...USER_ROLES]);
  });

  it("es idempotente: dos cargas dejan idénticas las 24 tablas de la semilla", async () => {
    const casos = generarCasos();
    // Una huella por cada tabla que escribe el seed. Usa `to_jsonb` para cubrir todas las columnas
    // sin mantener una lista, y ordena por la clave primaria para que la huella sea estable.
    const digest = async (): Promise<string> => {
      const huellas: string[] = [];
      for (const { tabla, orden } of TABLAS_DE_LA_SEMILLA) {
        const resultado = await cliente.query<{ total: string }>(
          `SELECT md5(coalesce(string_agg(to_jsonb(t)::text, ',' ORDER BY ${orden}), '')) AS total
           FROM public.${tabla} t`,
        );
        huellas.push(`${tabla}=${resultado.rows[0]?.total ?? ""}`);
      }
      return huellas.join("|");
    };

    await aplicarCasos(cliente, casos);
    const primera = await digest();
    await aplicarCasos(cliente, casos);
    const segunda = await digest();

    expect(TABLAS_DE_LA_SEMILLA).toHaveLength(24);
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
