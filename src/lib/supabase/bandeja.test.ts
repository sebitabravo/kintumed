import { describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { FiltrosBandeja } from "@/lib/solicitud/bandeja";
import { cargarBandeja, cargarClaves, cargarSuspensionesPendientes } from "./bandeja";

const SOLICITUD_ID = "550e8400-e29b-41d4-a716-446655440000";
const PACIENTE_ID = "550e8400-e29b-41d4-a716-446655440010";
const CLAVES = [
  { id: 6, descripcion: "Clave demo con cama", requiereCama: true, vigente: true },
  { id: 11, descripcion: "Clave histórica inactiva", requiereCama: false, vigente: false },
];

type Tablas = Record<string, Array<Record<string, unknown>>>;
type Llamada = { tabla: string; metodo: string; args: unknown[] };

const FILAS: Tablas = {
  solicitud_traslado: [
    {
      id: SOLICITUD_ID,
      folio: 6001,
      paciente_id: PACIENTE_ID,
      clave_id: 6,
      destino_solicitado_id: 30002,
      tipo_movil_req_id: 9001,
      recibida_en: "2026-10-18T15:30:00.000Z",
      estado: "registrada",
    },
  ],
  paciente: [{ id: PACIENTE_ID, codigo_sintetico: "PAC-0001" }],
  recinto: [{ id: 30002, nombre: "Recinto demo" }],
  tipo_movil: [
    { id: 9001, codigo: "ATS" },
    { id: 9002, codigo: "BAS" },
    { id: 9003, codigo: "AVA" },
  ],
};

const crearSupabaseFalso = (tablas: Tablas, errores: Record<string, string> = {}) => {
  const llamadas: Llamada[] = [];
  const from = (tabla: string) => {
    const filtros: Array<(fila: Record<string, unknown>) => boolean> = [];
    let orden: string | null = null;
    let rango: [number, number] | null = null;
    let contar = false;
    const builder: Record<string, unknown> = {};
    const registrar = (metodo: string, ...args: unknown[]) => llamadas.push({ tabla, metodo, args });
    builder.select = (_columnas: string, opciones?: { count?: string }) => {
      contar = opciones?.count === "exact";
      registrar("select", _columnas, opciones);
      return builder;
    };
    builder.eq = (campo: string, valor: unknown) => {
      filtros.push((fila) => fila[campo] === valor);
      registrar("eq", campo, valor);
      return builder;
    };
    builder.in = (campo: string, valores: readonly unknown[]) => {
      filtros.push((fila) => valores.includes(fila[campo]));
      registrar("in", campo, valores);
      return builder;
    };
    builder.gte = (campo: string, valor: string) => {
      filtros.push((fila) => String(fila[campo]) >= valor);
      registrar("gte", campo, valor);
      return builder;
    };
    builder.lt = (campo: string, valor: string) => {
      filtros.push((fila) => String(fila[campo]) < valor);
      registrar("lt", campo, valor);
      return builder;
    };
    builder.order = (campo: string, opciones?: unknown) => {
      orden = campo;
      registrar("order", campo, opciones);
      return builder;
    };
    builder.range = (desde: number, hasta: number) => {
      rango = [desde, hasta];
      registrar("range", desde, hasta);
      return builder;
    };
    const resolver = () => {
      if (errores[tabla]) return { data: null, error: { message: errores[tabla] }, count: null };
      let data = [...(tablas[tabla] ?? [])];
      for (const filtro of filtros) data = data.filter(filtro);
      if (orden) {
        data.sort((a, b) => {
          const aValor = a[orden!];
          const bValor = b[orden!];
          if (typeof aValor === "number" && typeof bValor === "number") return aValor - bValor;
          return String(aValor ?? "").localeCompare(String(bValor ?? ""));
        });
      }
      const total = data.length;
      if (rango) data = data.slice(rango[0], rango[1] + 1);
      return { data, error: null, count: contar ? total : null };
    };
    builder.maybeSingle = async () => {
      const respuesta = resolver();
      return { data: respuesta.data?.[0] ?? null, error: respuesta.error };
    };
    builder.then = (resolverPromesa: (valor: unknown) => unknown, rechazar?: (error: unknown) => unknown) =>
      Promise.resolve(resolver()).then(resolverPromesa, rechazar);
    return builder;
  };
  return { supabase: { from } as unknown as SupabaseClient, llamadas };
};

const FILTROS: FiltrosBandeja = { q: "", propietario: "operadora", pagina: 1 };

const llamada = (llamadas: Llamada[], tabla: string, metodo: string, args: unknown[]) =>
  llamadas.some(
    (actual) =>
      actual.tabla === tabla && actual.metodo === metodo && JSON.stringify(actual.args) === JSON.stringify(args),
  );

describe("cargarBandeja con suspensión pendiente por incidente", () => {
  const EN_CURSO_ID = "550e8400-e29b-41d4-a716-446655440020";
  const REGISTRADA_ID = "550e8400-e29b-41d4-a716-446655440030";
  const TODAS: FiltrosBandeja = { q: "", propietario: "todas", pagina: 1 };
  const filaCon = (id: string, estado: string) => ({ ...FILAS.solicitud_traslado[0], id, estado });

  it("marca la suspensión pendiente solo en filas en ruta con un incidente que la pide", async () => {
    const { supabase, llamadas } = crearSupabaseFalso({
      ...FILAS,
      solicitud_traslado: [
        filaCon(SOLICITUD_ID, "despachada"),
        filaCon(EN_CURSO_ID, "en_curso"),
        filaCon(REGISTRADA_ID, "registrada"),
      ],
      evento: [
        { agregado: "solicitud_traslado", tipo: "suspension_solicitada", agregado_id: SOLICITUD_ID },
        { agregado: "solicitud_traslado", tipo: "suspension_solicitada", agregado_id: REGISTRADA_ID },
      ],
    });
    const resultado = await cargarBandeja(supabase, TODAS, CLAVES, { conSuspensiones: true });
    expect(resultado.ok).toBe(true);
    expect(resultado).toMatchObject({ suspensiones: [{ id: SOLICITUD_ID, folio: 6001 }] });
    const marcas = resultado.ok
      ? Object.fromEntries(resultado.filas.map((fila) => [fila.id, fila.suspensionPendiente]))
      : {};
    expect(marcas).toEqual({ [SOLICITUD_ID]: true, [EN_CURSO_ID]: false, [REGISTRADA_ID]: false });
    expect(llamadas.some((actual) => actual.tabla === "evento" && actual.metodo === "in")).toBe(true);
  });

  it("no consulta eventos cuando ninguna fila está en ruta", async () => {
    const { supabase, llamadas } = crearSupabaseFalso(FILAS);
    await cargarBandeja(supabase, FILTROS, CLAVES);
    expect(llamadas.some((actual) => actual.tabla === "evento")).toBe(false);
  });

  it("muestra la bandeja sin aviso si falla la consulta de suspensiones", async () => {
    const { supabase } = crearSupabaseFalso(
      { ...FILAS, solicitud_traslado: [filaCon(SOLICITUD_ID, "despachada")] },
      { evento: "boom" },
    );
    const resultado = await cargarBandeja(supabase, TODAS, CLAVES, { conSuspensiones: true });
    expect(resultado).toMatchObject({ ok: true, suspensiones: [] });
    expect(resultado.ok && resultado.filas[0]?.suspensionPendiente).toBe(false);
  });
});

describe("cargarSuspensionesPendientes", () => {
  const SOL_A = "550e8400-e29b-41d4-a716-446655440021";
  const SOL_B = "550e8400-e29b-41d4-a716-446655440022";
  const SOL_C = "550e8400-e29b-41d4-a716-446655440023";
  const SOL_D = "550e8400-e29b-41d4-a716-446655440024";
  const SOLICITUDES = [
    { id: SOL_A, folio: 6003, estado: "en_curso" },
    { id: SOL_B, folio: 6002, estado: "registrada" },
    { id: SOL_C, folio: 6001, estado: "despachada" },
    { id: SOL_D, folio: 6004, estado: "en_curso" },
  ];

  it("lista solo los traslados en ruta con suspensión pendiente, por folio", async () => {
    const { supabase } = crearSupabaseFalso({
      solicitud_traslado: SOLICITUDES,
      evento: [
        { agregado: "solicitud_traslado", tipo: "suspension_solicitada", agregado_id: SOL_A },
        { agregado: "solicitud_traslado", tipo: "suspension_solicitada", agregado_id: SOL_B },
        { agregado: "solicitud_traslado", tipo: "suspender", agregado_id: SOL_D },
        { agregado: "solicitud_traslado", tipo: "suspension_solicitada", agregado_id: SOL_C },
      ],
    });
    expect(await cargarSuspensionesPendientes(supabase)).toEqual({
      ok: true,
      pendientes: [
        { id: SOL_C, folio: 6001 },
        { id: SOL_A, folio: 6003 },
      ],
    });
  });

  it("no consulta eventos cuando no hay traslados en ruta", async () => {
    const { supabase, llamadas } = crearSupabaseFalso({
      solicitud_traslado: [{ id: SOL_B, folio: 6002, estado: "registrada" }],
      evento: [{ agregado: "solicitud_traslado", tipo: "suspension_solicitada", agregado_id: SOL_B }],
    });
    expect(await cargarSuspensionesPendientes(supabase)).toEqual({ ok: true, pendientes: [] });
    expect(llamadas.some((actual) => actual.tabla === "evento")).toBe(false);
  });

  it("devuelve ok false si falla la consulta de eventos o la de solicitudes", async () => {
    const porEvento = crearSupabaseFalso({ solicitud_traslado: SOLICITUDES }, { evento: "boom" });
    expect(await cargarSuspensionesPendientes(porEvento.supabase)).toEqual({ ok: false });

    const porSolicitud = crearSupabaseFalso(
      {
        solicitud_traslado: SOLICITUDES,
        evento: [{ agregado: "solicitud_traslado", tipo: "suspension_solicitada", agregado_id: SOL_C }],
      },
      { solicitud_traslado: "boom" },
    );
    expect(await cargarSuspensionesPendientes(porSolicitud.supabase)).toEqual({ ok: false });
  });
});

describe("cargarClaves", () => {
  it("devuelve el catálogo completo, incluidas las claves inactivas para resolver filas históricas", async () => {
    const ok = crearSupabaseFalso({ clave_traslado: CLAVES.map((clave) => ({
      id: clave.id,
      descripcion: clave.descripcion,
      requiere_cama: clave.requiereCama,
      vigente: clave.vigente,
    })) });
    expect(await cargarClaves(ok.supabase)).toEqual(CLAVES);
    expect(llamada(ok.llamadas, "clave_traslado", "order", ["id", undefined])).toBe(true);
    expect(
      ok.llamadas.some((actual) => actual.tabla === "clave_traslado" && actual.metodo === "eq"),
    ).toBe(false);
  });

  it("devuelve null si falla", async () => {
    const falla = crearSupabaseFalso({}, { clave_traslado: "boom" });
    expect(await cargarClaves(falla.supabase)).toBeNull();
  });
});

describe("cargarBandeja", () => {
  it("aplica propietario, orden y página y mapea catálogos", async () => {
    const { supabase, llamadas } = crearSupabaseFalso(FILAS);
    expect(await cargarBandeja(supabase, FILTROS, CLAVES)).toEqual({
      ok: true,
      total: 1,
      suspensiones: [],
      filas: [
        {
          id: SOLICITUD_ID,
          folio: 6001,
          pacienteCodigo: "PAC-0001",
          clave: "Clave demo con cama",
          destino: "Recinto demo",
          recibidaEn: "2026-10-18T15:30:00.000Z",
          suspensionPendiente: false,
          estado: "registrada",
          claveRequiereCama: true,
        },
      ],
    });
    expect(
      llamada(llamadas, "solicitud_traslado", "in", [
        "estado",
        ["registrada", "programada", "suspendida"],
      ]),
    ).toBe(true);
    expect(llamada(llamadas, "solicitud_traslado", "order", ["recibida_en", { ascending: true }])).toBe(
      true,
    );
    // `recibida_en` no es único: sin el desempate por id, las páginas pueden repetir u omitir filas.
    expect(llamada(llamadas, "solicitud_traslado", "order", ["id", { ascending: true }])).toBe(true);
    expect(llamada(llamadas, "solicitud_traslado", "range", [0, 19])).toBe(true);
  });

  it("combina estado, clave, fechas y página", async () => {
    const { supabase, llamadas } = crearSupabaseFalso(FILAS);
    const resultado = await cargarBandeja(
      supabase,
      {
        ...FILTROS,
        estado: "registrada",
        claveId: 6,
        desde: "2026-10-01",
        hasta: "2026-10-21",
        pagina: 2,
      },
      CLAVES,
    );
    expect(resultado.ok).toBe(true);
    expect(llamada(llamadas, "solicitud_traslado", "eq", ["estado", "registrada"])).toBe(true);
    expect(llamada(llamadas, "solicitud_traslado", "eq", ["clave_id", 6])).toBe(true);
    expect(llamada(llamadas, "solicitud_traslado", "gte", ["recibida_en", "2026-10-01T03:00:00.000Z"])).toBe(
      true,
    );
    expect(llamada(llamadas, "solicitud_traslado", "lt", ["recibida_en", "2026-10-22T03:00:00.000Z"])).toBe(
      true,
    );
    expect(llamada(llamadas, "solicitud_traslado", "range", [20, 39])).toBe(true);
  });

  it("filtra por el tipo de móvil requerido usando el id del catálogo", async () => {
    const { supabase, llamadas } = crearSupabaseFalso(FILAS);
    const resultado = await cargarBandeja(
      supabase,
      { ...FILTROS, propietario: "todas", tipoMovil: "ATS" },
      CLAVES,
    );

    expect(resultado.ok).toBe(true);
    expect(llamada(llamadas, "tipo_movil", "eq", ["codigo", "ATS"])).toBe(true);
    expect(llamada(llamadas, "solicitud_traslado", "eq", ["tipo_movil_req_id", 9001])).toBe(true);
  });

  it("busca por folio o por código sintético", async () => {
    const porFolio = crearSupabaseFalso(FILAS);
    expect((await cargarBandeja(porFolio.supabase, { ...FILTROS, q: "6001" }, CLAVES)).ok).toBe(true);
    expect(llamada(porFolio.llamadas, "solicitud_traslado", "eq", ["folio", 6001])).toBe(true);
    expect(llamada(porFolio.llamadas, "paciente", "eq", ["codigo_sintetico", "PAC-0001"])).toBe(false);

    const porCodigo = crearSupabaseFalso(FILAS);
    expect((await cargarBandeja(porCodigo.supabase, { ...FILTROS, q: "PAC-0001" }, CLAVES)).ok).toBe(true);
    expect(llamada(porCodigo.llamadas, "paciente", "eq", ["codigo_sintetico", "PAC-0001"])).toBe(true);
    expect(llamada(porCodigo.llamadas, "solicitud_traslado", "eq", ["paciente_id", PACIENTE_ID])).toBe(true);
  });

  it("devuelve vacío sin consultar la lista si el código no existe", async () => {
    const { supabase, llamadas } = crearSupabaseFalso({ ...FILAS, paciente: [] });
    expect(await cargarBandeja(supabase, { ...FILTROS, q: "PAC-9999" }, CLAVES)).toEqual({
      ok: true,
      filas: [],
      total: 0,
      suspensiones: [],
    });
    expect(llamadas.some((actual) => actual.tabla === "solicitud_traslado")).toBe(false);
  });

  it("usa el total exacto aunque la página solicitada esté vacía", async () => {
    const { supabase, llamadas } = crearSupabaseFalso({
      ...FILAS,
      solicitud_traslado: Array.from({ length: 21 }, (_, indice) => ({
        ...FILAS.solicitud_traslado[0],
        id: `550e8400-e29b-41d4-a716-44665544${String(indice).padStart(4, "0")}`,
      })),
    });
    expect(await cargarBandeja(supabase, { ...FILTROS, pagina: 3 }, CLAVES)).toEqual({
      ok: true,
      filas: [],
      total: 21,
      suspensiones: [],
    });
    expect(llamadas.some((actual) => actual.tabla === "recinto")).toBe(false);
    expect(llamadas.some((actual) => actual.tabla === "paciente")).toBe(false);
  });

  it("falla en cerrado si una consulta devuelve error", async () => {
    const { supabase } = crearSupabaseFalso(FILAS, { solicitud_traslado: "boom" });
    expect(await cargarBandeja(supabase, FILTROS, CLAVES)).toEqual({ ok: false });
  });
});
