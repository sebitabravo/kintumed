import { describe, expect, it } from "vitest";
import {
  ErrorCola,
  aplicarResultados,
  contarCola,
  crearEventoCola,
  esperaReintentoMs,
  mismoContenido,
  programarFallo,
  resolverEncolado,
  resolverLiquidacion,
  resolverReintento,
  seleccionarLote,
  type EventoCola,
  type EntradaEventoCola,
} from "./cola";

const UUID_A = "550e8400-e29b-41d4-a716-446655440000";
const UUID_B = "550e8400-e29b-41d4-a716-446655440001";
const AGREGADO_ID = "550e8400-e29b-41d4-a716-446655440010";
const USUARIO_ID = "550e8400-e29b-41d4-a716-446655440020";
const USUARIO_ID_B = "550e8400-e29b-41d4-a716-446655440021";
const AHORA = 1_764_000_000_000;
const VERSION = "abc123def456";

const entrada = (cambios: Partial<EntradaEventoCola> = {}): EntradaEventoCola => ({
  agregado: "atencion",
  agregadoId: AGREGADO_ID,
  tipo: "hito_salida",
  datos: { tipoHito: "salida" },
  ...cambios,
});

const evento = (cambios: Partial<EventoCola> = {}): EventoCola => ({
  ...crearEventoCola(entrada(), {
    usuarioId: USUARIO_ID,
    ahoraMs: AHORA,
    versionManifiesto: VERSION,
    generarUuid: () => UUID_A,
  }),
  ...cambios,
});

describe("crearEventoCola", () => {
  it("genera el UUID y la hora del dispositivo a partir del reloj local inyectado", () => {
    const creado = crearEventoCola(
      {
        ...entrada(),
      },
      {
        usuarioId: USUARIO_ID,
        ahoraMs: AHORA,
        generarUuid: () => UUID_A,
      },
    );

    expect(creado.id).toBe(UUID_A);
    expect(creado.ocurridoEn).toBe(new Date(AHORA).toISOString());
    expect(creado.creadoEn).toBe(AHORA);
  });

  it("crea un evento pendiente con UUID, hora del dispositivo y usuarioId", () => {
    const creado = crearEventoCola(entrada(), {
      usuarioId: USUARIO_ID,
      ahoraMs: AHORA,
      generarUuid: () => UUID_A,
    });

    expect(creado).toEqual({
      id: UUID_A,
      usuarioId: USUARIO_ID,
      agregado: "atencion",
      agregadoId: AGREGADO_ID,
      tipo: "hito_salida",
      ocurridoEn: new Date(AHORA).toISOString(),
      datos: { tipoHito: "salida" },
      estado: "pendiente",
      intentos: 0,
      proximoIntentoEn: AHORA,
      creadoEn: AHORA,
      revision: 0,
    });
  });

  it("rechaza un usuarioId ausente o no UUID", () => {
    expect(() =>
      crearEventoCola(entrada(), {
        usuarioId: "no-es-uuid",
        ahoraMs: AHORA,
        generarUuid: () => UUID_A,
      }),
    ).toThrow(ErrorCola);

    expect(() =>
      crearEventoCola(entrada(), {
        // @ts-expect-error usuarioId ausente a propósito
        usuarioId: undefined,
        ahoraMs: AHORA,
        generarUuid: () => UUID_A,
      }),
    ).toThrow(ErrorCola);
  });

  it("rechaza un UUID que no es UUID", () => {
    expect(() =>
      crearEventoCola(entrada(), {
        usuarioId: USUARIO_ID,
        ahoraMs: AHORA,
        generarUuid: () => "no-es-uuid",
      }),
    ).toThrow(ErrorCola);
  });

  it("rechaza una hora del dispositivo no finita", () => {
    expect(() =>
      crearEventoCola(entrada(), {
        usuarioId: USUARIO_ID,
        ahoraMs: Number.NaN,
        generarUuid: () => UUID_A,
      }),
    ).toThrow(ErrorCola);
  });

  it.each([
    ["BigInt", { valor: BigInt(1) }],
    ["undefined", { valor: undefined }],
  ])("rechaza datos que JSON no puede representar (%s)", (_caso, datos) => {
    expect(() =>
      crearEventoCola(entrada({ datos }), {
        usuarioId: USUARIO_ID,
        ahoraMs: AHORA,
        generarUuid: () => UUID_A,
      }),
    ).toThrow(ErrorCola);
  });

  it("usa un objeto de datos vacío cuando no se envían datos", () => {
    const creado = crearEventoCola(entrada({ datos: undefined }), {
      usuarioId: USUARIO_ID,
      ahoraMs: AHORA,
      generarUuid: () => UUID_A,
    });

    expect(creado.datos).toEqual({});
  });
});

describe("resolverEncolado", () => {
  it("agrega un evento nuevo con revision 0 cuando no existe", () => {
    const nuevo = evento({ revision: 99 });
    const resultado = resolverEncolado([], nuevo);

    expect(resultado.resultado).toBe("agregado");
    expect(resultado.evento.id).toBe(UUID_A);
    expect(resultado.evento.revision).toBe(0);
  });

  it("no duplica el mismo UUID con el mismo contenido (replay idéntico) y conserva revisión", () => {
    const original = evento({ revision: 3 });

    const resultado = resolverEncolado([original], evento({ creadoEn: AHORA + 5_000, revision: 10 }));

    expect(resultado.resultado).toBe("replay");
    expect(resultado.evento).toEqual(original);
    expect(resultado.evento.revision).toBe(3);
  });

  it("marca en revisión ante divergencia conservando canónico y registrando en divergencias", () => {
    const original = evento({ revision: 2 });
    const diferente = evento({
      ocurridoEn: "2026-10-31T12:05:00.000Z",
      datos: { tipoHito: "entrega" },
    });

    const resultado = resolverEncolado([original], diferente, AHORA + 10_000);

    expect(resultado.resultado).toBe("revision");
    expect(resultado.evento.id).toBe(original.id);
    expect(resultado.evento.estado).toBe("en_revision");
    expect(resultado.evento.datos).toEqual({ tipoHito: "salida" });
    expect(resultado.evento.divergencias).toEqual([
      {
        usuarioId: diferente.usuarioId,
        agregado: diferente.agregado,
        agregadoId: diferente.agregadoId,
        tipo: diferente.tipo,
        ocurridoEn: "2026-10-31T12:05:00.000Z",
        datos: { tipoHito: "entrega" },
        recibidoEn: AHORA + 10_000,
      },
    ]);
  });

  it.each([
    ["usuarioId", { usuarioId: USUARIO_ID_B }],
    ["agregado", { agregado: "cama" }],
    ["agregadoId", { agregadoId: UUID_B }],
    ["tipo", { tipo: "hito_entrega" }],
    ["ocurridoEn", { ocurridoEn: "2026-10-31T12:05:00.000Z" }],
    ["datos", { datos: { tipoHito: "entrega" } }],
  ] as const)("conserva el sobre divergente completo cuando cambia solo %s", (_campo, cambios) => {
    const original = evento();
    const nuevo = evento(cambios);

    const resultado = resolverEncolado([original], nuevo, AHORA + 10_000);

    expect(resultado.resultado).toBe("revision");
    expect(resultado.evento.divergencias?.[0]).toEqual({
      usuarioId: nuevo.usuarioId,
      agregado: nuevo.agregado,
      agregadoId: nuevo.agregadoId,
      tipo: nuevo.tipo,
      ocurridoEn: nuevo.ocurridoEn,
      datos: nuevo.datos,
      recibidoEn: AHORA + 10_000,
    });
  });

  it("agrega una segunda divergencia sin pisar la anterior", () => {
    const original = evento();
    const dif1 = evento({ datos: { paso: 1 } });
    const dif2 = evento({ datos: { paso: 2 } });

    const res1 = resolverEncolado([original], dif1, AHORA + 1_000);
    const res2 = resolverEncolado([res1.evento], dif2, AHORA + 2_000);

    expect(res2.resultado).toBe("revision");
    expect(res2.evento.divergencias).toHaveLength(2);
    expect(res2.evento.divergencias?.[0]?.datos).toEqual({ paso: 1 });
    expect(res2.evento.divergencias?.[1]?.datos).toEqual({ paso: 2 });
  });
});

describe("mismoContenido", () => {
  it("ignora el orden de las claves pero compara usuarioId", () => {
    const a = evento({ datos: { x: 1, y: 2 } });
    const b = evento({ datos: { y: 2, x: 1 } });
    const c = evento({ usuarioId: USUARIO_ID_B, datos: { x: 1, y: 2 } });

    expect(mismoContenido(a, b)).toBe(true);
    expect(mismoContenido(a, c)).toBe(false);
  });
});

describe("esperaReintentoMs", () => {
  it("triplica la espera y la topa en 5 min (CU-22 2a)", () => {
    expect([1, 2, 3, 4, 5, 6, 7].map((intentos) => esperaReintentoMs(intentos))).toEqual([
      5_000, 15_000, 45_000, 135_000, 300_000, 300_000, 300_000,
    ]);
  });

  it("programa el fallo con el intento incrementado", () => {
    const fallido = programarFallo(evento(), AHORA + 1_000);

    expect(fallido.intentos).toBe(1);
    expect(fallido.proximoIntentoEn).toBe(AHORA + 6_000);
  });
});

describe("seleccionarLote", () => {
  it("solo toma pendientes cuya espera venció y respeta el orden de ocurrencia", () => {
    const temprano = evento({ creadoEn: AHORA + 2 });
    const tarde = evento({
      id: UUID_B,
      ocurridoEn: "2026-10-31T12:01:00.000Z",
      creadoEn: AHORA + 1,
    });
    // Otra atención: una en espera frena a las posteriores de la misma (cola-orden.test.ts).
    const futuro = evento({
      id: "550e8400-e29b-41d4-a716-446655440002",
      agregadoId: "550e8400-e29b-41d4-a716-446655440099",
      proximoIntentoEn: AHORA + 10_000,
    });
    const revision = evento({
      id: "550e8400-e29b-41d4-a716-446655440003",
      estado: "en_revision",
    });

    const lote = seleccionarLote([tarde, futuro, revision, temprano], AHORA);

    expect(lote.map((item) => item.id)).toEqual([temprano.id, tarde.id]);
  });

  it("corta el lote en 50 eventos", () => {
    const eventos = Array.from({ length: 60 }, (_, indice) =>
      evento({
        id: `550e8400-e29b-41d4-a716-44665544${String(indice).padStart(4, "0")}`,
        creadoEn: AHORA + indice,
      }),
    );

    expect(seleccionarLote(eventos, AHORA)).toHaveLength(50);
  });

  it("con reintento inmediato ignora la espera y conserva el orden", () => {
    const primero = evento({ proximoIntentoEn: AHORA + 60_000, creadoEn: AHORA });
    const segundo = evento({
      id: UUID_B,
      proximoIntentoEn: AHORA + 120_000,
      creadoEn: AHORA + 1,
    });

    const lote = seleccionarLote([segundo, primero], AHORA, { inmediato: true });

    expect(lote.map((item) => item.id)).toEqual([primero.id, segundo.id]);
  });
});

describe("aplicarResultados", () => {
  it("elimina aceptados y duplicados, conserva revisión y deja intactos los ausentes", () => {
    const aceptado = evento();
    const duplicado = evento({ id: UUID_B });
    const revision = evento({ id: "550e8400-e29b-41d4-a716-446655440002" });
    const ausente = evento({ id: "550e8400-e29b-41d4-a716-446655440003" });

    const resultado = aplicarResultados(
      [aceptado, duplicado, revision, ausente],
      [
        { id: aceptado.id, estado: "aceptado" },
        { id: duplicado.id, estado: "duplicado" },
        { id: revision.id, estado: "en_revision" },
      ],
    );

    expect(resultado.eliminar).toEqual([aceptado.id, duplicado.id]);
    expect(resultado.guardar).toHaveLength(1);
    expect(resultado.guardar[0]?.id).toBe(revision.id);
    expect(resultado.guardar[0]?.estado).toBe("en_revision");
  });
});

describe("contarCola", () => {
  it("cuenta pendientes y eventos en revisión", () => {
    expect(
      contarCola([
        evento(),
        evento({ id: UUID_B }),
        evento({ id: "550e8400-e29b-41d4-a716-446655440002", estado: "en_revision" }),
      ]),
    ).toEqual({ pendientes: 2, enRevision: 1 });
  });
});

describe("resolverLiquidacion y resolverReintento (compare-and-set)", () => {
  it("omite por cambio si la revisión actual no coincide con la enviada", () => {
    const enviado = evento({ revision: 1 });
    const actual = evento({ revision: 2 });

    expect(resolverLiquidacion(actual, enviado, "aceptado")).toEqual({
      accion: "omitir",
      motivo: "cambio",
    });
    expect(resolverReintento(actual, enviado, AHORA)).toEqual({
      accion: "omitir",
      motivo: "cambio",
    });
  });

  it("omite por ausente si el registro actual ya no existe en el almacén", () => {
    const enviado = evento({ revision: 0 });

    expect(resolverLiquidacion(undefined, enviado, "aceptado")).toEqual({
      accion: "omitir",
      motivo: "ausente",
    });
    expect(resolverReintento(undefined, enviado, AHORA)).toEqual({
      accion: "omitir",
      motivo: "ausente",
    });
  });

  it("elimina si coincide la revisión y el resultado es aceptado o duplicado", () => {
    const actual = evento({ revision: 1 });
    const enviado = evento({ revision: 1 });

    expect(resolverLiquidacion(actual, enviado, "aceptado")).toEqual({
      accion: "eliminar",
    });
    expect(resolverLiquidacion(actual, enviado, "duplicado")).toEqual({
      accion: "eliminar",
    });
  });

  it("guarda en revisión e incrementa revisión si coincide la revisión y el resultado es en_revision", () => {
    const actual = evento({ revision: 1 });
    const enviado = evento({ revision: 1 });

    const accion = resolverLiquidacion(actual, enviado, "en_revision");
    expect(accion.accion).toBe("guardar");
    if (accion.accion === "guardar") {
      expect(accion.evento.estado).toBe("en_revision");
      expect(accion.evento.revision).toBe(2);
    }
  });

  it("guarda con fallo e incrementa revisión si no hubo resultado en el lote", () => {
    const actual = evento({ revision: 0, intentos: 0 });
    const enviado = evento({ revision: 0 });

    const accion = resolverLiquidacion(actual, enviado, undefined, AHORA);
    expect(accion.accion).toBe("guardar");
    if (accion.accion === "guardar") {
      expect(accion.evento.intentos).toBe(1);
      expect(accion.evento.revision).toBe(1);
      expect(accion.evento.proximoIntentoEn).toBe(AHORA + 5_000);
    }
  });

  it("resolverReintento programa fallo e incrementa revisión", () => {
    const actual = evento({ revision: 4, intentos: 2 });
    const enviado = evento({ revision: 4 });

    const accion = resolverReintento(actual, enviado, AHORA);
    expect(accion.accion).toBe("guardar");
    if (accion.accion === "guardar") {
      expect(accion.evento.intentos).toBe(3);
      expect(accion.evento.revision).toBe(5);
    }
  });
});
