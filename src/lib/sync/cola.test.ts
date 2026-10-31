import { describe, expect, it } from "vitest";
import {
  ErrorCola,
  aplicarResultados,
  contarCola,
  crearEventoCola,
  encolarEvento,
  esperaReintentoMs,
  programarFallo,
  seleccionarLote,
  textoContador,
  textoEstado,
  type EventoCola,
  type EntradaEventoCola,
} from "./cola";

const UUID_A = "550e8400-e29b-41d4-a716-446655440000";
const UUID_B = "550e8400-e29b-41d4-a716-446655440001";
const AGREGADO_ID = "550e8400-e29b-41d4-a716-446655440010";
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
        ahoraMs: AHORA,
        versionManifiesto: VERSION,
        generarUuid: () => UUID_A,
      },
    );

    expect(creado.id).toBe(UUID_A);
    expect(creado.ocurridoEn).toBe(new Date(AHORA).toISOString());
    expect(creado.creadoEn).toBe(AHORA);
  });

  it("crea un evento pendiente con UUID, hora del dispositivo y versión del manifiesto", () => {
    const creado = crearEventoCola(entrada(), {
      ahoraMs: AHORA,
      versionManifiesto: VERSION,
      generarUuid: () => UUID_A,
    });

    expect(creado).toEqual({
      id: UUID_A,
      agregado: "atencion",
      agregadoId: AGREGADO_ID,
      tipo: "hito_salida",
      ocurridoEn: new Date(AHORA).toISOString(),
      datos: { tipoHito: "salida" },
      estado: "pendiente",
      intentos: 0,
      proximoIntentoEn: AHORA,
      creadoEn: AHORA,
      versionManifiesto: VERSION,
      esquema: 1,
    });
  });

  it("rechaza un UUID que no es UUID", () => {
    expect(() =>
      crearEventoCola(entrada(), {
        ahoraMs: AHORA,
        versionManifiesto: VERSION,
        generarUuid: () => "no-es-uuid",
      }),
    ).toThrow(ErrorCola);
  });

  it("rechaza una hora del dispositivo no finita", () => {
    expect(() =>
      crearEventoCola(entrada(), {
        ahoraMs: Number.NaN,
        versionManifiesto: VERSION,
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
        ahoraMs: AHORA,
        versionManifiesto: VERSION,
        generarUuid: () => UUID_A,
      }),
    ).toThrow(ErrorCola);
  });

  it("usa un objeto de datos vacío cuando no se envían datos", () => {
    const creado = crearEventoCola(entrada({ datos: undefined }), {
      ahoraMs: AHORA,
      versionManifiesto: VERSION,
      generarUuid: () => UUID_A,
    });

    expect(creado.datos).toEqual({});
  });
});

describe("encolarEvento", () => {
  it("agrega un evento nuevo al final de la cola", () => {
    const resultado = encolarEvento([], evento());

    expect(resultado.resultado).toBe("agregado");
    expect(resultado.eventos).toHaveLength(1);
    expect(resultado.eventos[0]?.id).toBe(UUID_A);
  });

  it("no duplica el mismo UUID con el mismo contenido (replay idéntico)", () => {
    const original = evento();

    const resultado = encolarEvento([original], evento({ creadoEn: AHORA + 5_000 }));

    expect(resultado.resultado).toBe("replay");
    expect(resultado.eventos).toEqual([original]);
  });

  it("marca en revisión el mismo UUID con contenido distinto y conserva el original", () => {
    const original = evento();

    const resultado = encolarEvento(
      [original],
      evento({ datos: { tipoHito: "entrega" } }),
    );

    expect(resultado.resultado).toBe("revision");
    expect(resultado.eventos).toHaveLength(1);
    expect(resultado.eventos[0]?.estado).toBe("en_revision");
    expect(resultado.eventos[0]?.datos).toEqual({ tipoHito: "salida" });
  });
});

describe("esperaReintentoMs", () => {
  it("duplica la espera y la topa en 60 s", () => {
    expect([1, 2, 3, 4, 5, 6, 7].map((intentos) => esperaReintentoMs(intentos))).toEqual([
      2_000, 4_000, 8_000, 16_000, 32_000, 60_000, 60_000,
    ]);
  });

  it("programa el fallo con el intento incrementado", () => {
    const fallido = programarFallo(evento(), AHORA + 1_000);

    expect(fallido.intentos).toBe(1);
    expect(fallido.proximoIntentoEn).toBe(AHORA + 3_000);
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
    const futuro = evento({
      id: "550e8400-e29b-41d4-a716-446655440002",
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

describe("contarCola y textos", () => {
  it("cuenta pendientes y eventos en revisión", () => {
    expect(
      contarCola([
        evento(),
        evento({ id: UUID_B }),
        evento({ id: "550e8400-e29b-41d4-a716-446655440002", estado: "en_revision" }),
      ]),
    ).toEqual({ pendientes: 2, enRevision: 1 });
  });

  it("redacta el contador en singular y plural", () => {
    expect(textoContador({ pendientes: 0, enRevision: 0 })).toBe(
      "Sin eventos pendientes de sincronizar.",
    );
    expect(textoContador({ pendientes: 1, enRevision: 0 })).toBe(
      "1 evento pendiente de sincronizar.",
    );
    expect(textoContador({ pendientes: 2, enRevision: 0 })).toBe(
      "2 eventos pendientes de sincronizar.",
    );
    expect(textoContador({ pendientes: 0, enRevision: 1 })).toBe("1 evento en revisión.");
    expect(textoContador({ pendientes: 2, enRevision: 1 })).toBe(
      "2 eventos pendientes de sincronizar y 1 en revisión.",
    );
  });

  it("explica el estado de error sin culpar a la persona", () => {
    expect(textoEstado({ pendientes: 0, enRevision: 0, sincronizando: false })).toBeNull();
    expect(
      textoEstado({ pendientes: 1, enRevision: 0, sincronizando: true }),
    ).toBe("Sincronizando eventos pendientes.");
    expect(
      textoEstado({ pendientes: 1, enRevision: 0, sincronizando: false, error: "sin_red" }),
    ).toBe("Sin conexión: se reintentará al recuperar la red.");
    expect(
      textoEstado({ pendientes: 1, enRevision: 0, sincronizando: false, error: "sesion_vencida" }),
    ).toBe("La sesión venció. Vuelva a ingresar para sincronizar.");
    expect(
      textoEstado({ pendientes: 1, enRevision: 0, sincronizando: false, error: "error" }),
    ).toBe("No se pudieron sincronizar los eventos. Se reintentará automáticamente.");
    expect(
      textoEstado({ pendientes: 0, enRevision: 0, sincronizando: false, error: "sin_almacen" }),
    ).toBe("No se pudo abrir la cola local; los eventos no se pueden guardar en este dispositivo.");
  });
});
