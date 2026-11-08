import { describe, expect, it } from "vitest";
import { USER_ROLES } from "@/db/enums";
import {
  clasificarReenvioEvento,
  esquemaLoteSync,
  evaluarEntradaSync,
  evaluarHitoSync,
  puedeSincronizar,
  traducirErrorSync,
  validarPayloadEventoSync,
  verificarPropietarioLote,
  type EventoSync,
} from "./protocolo";

const USUARIO_ID = "550e8400-e29b-41d4-a716-446655440020";
const OTRO_USUARIO_ID = "550e8400-e29b-41d4-a716-446655440099";
const ATENCION_ID = "550e8400-e29b-41d4-a716-446655440010";
const FECHA = "2026-10-31T12:00:00.000Z";

const crearEvento = ( indice = 0, cambios: Partial<EventoSync> = {}): EventoSync => ({
  id: `550e8400-e29b-41d4-a716-44665544${String(indice).padStart(4, "0")}`,
  usuarioId: USUARIO_ID,
  agregado: "atencion",
  agregadoId: ATENCION_ID,
  tipo: "hito_salida",
  ocurridoEn: FECHA,
  datos: { tipoHito: "salida" },
  ...cambios,
});

describe("protocolo de sincronización (KIN-018)", () => {
  it("autoriza únicamente al rol tripulacion", () => {
    for (const rol of USER_ROLES) {
      expect(puedeSincronizar(rol)).toBe(rol === "tripulacion");
    }
  });

  it("valida lotes de 1 a 50 eventos y rechaza lotes vacíos, > 50 o sin usuarioId", () => {
    expect(esquemaLoteSync.safeParse({ eventos: [] }).success).toBe(false);
    expect(esquemaLoteSync.safeParse({ eventos: [crearEvento(1)] }).success).toBe(true);
    const cincuenta = Array.from({ length: 50 }, (_, i) => crearEvento(i));
    expect(esquemaLoteSync.safeParse({ eventos: cincuenta }).success).toBe(true);
    const cincuentaYUno = Array.from({ length: 51 }, (_, i) => crearEvento(i));
    expect(esquemaLoteSync.safeParse({ eventos: cincuentaYUno }).success).toBe(false);

    const sinUsuario = { ...crearEvento(1) } as Record<string, unknown>;
    delete sinUsuario.usuarioId;
    expect(esquemaLoteSync.safeParse({ eventos: [sinUsuario] }).success).toBe(false);
  });

  it("verifica que todos los eventos del lote pertenezcan al usuario autenticado (N117-03)", () => {
    expect(verificarPropietarioLote([crearEvento(1), crearEvento(2)], USUARIO_ID)).toBe(true);
    expect(
      verificarPropietarioLote(
        [crearEvento(1), crearEvento(2, { usuarioId: OTRO_USUARIO_ID })],
        USUARIO_ID,
      ),
    ).toBe(false);
  });

  it("rechaza claves no permitidas en datos según el tipo de evento", () => {
    const lote = (evento: EventoSync) => esquemaLoteSync.safeParse({ eventos: [evento] });

    expect(lote(crearEvento(1)).success).toBe(true);
    expect(
      lote(crearEvento(2, { tipo: "checklist_marcado", datos: { tipo: "preparacion", itemId: 1 } }))
        .success,
    ).toBe(true);
    expect(
      lote(crearEvento(3, { datos: { tipoHito: "salida", nota: "texto libre" } })).success,
    ).toBe(false);
    expect(
      lote(
        crearEvento(4, {
          tipo: "checklist_marcado",
          datos: { tipo: "preparacion", itemId: 1, nota: "texto libre" },
        }),
      ).success,
    ).toBe(false);
  });

  it("valida la carga útil según el tipo de evento de atención", () => {
    expect(validarPayloadEventoSync(crearEvento(1))).toEqual({
      ok: true,
      operacion: { clase: "hito", codigoHito: "salida" },
    });
    expect(
      validarPayloadEventoSync(crearEvento(1, { datos: { tipoHito: "entrega" } })),
    ).toEqual({ ok: false, codigo: "dato_invalido" });

    expect(
      validarPayloadEventoSync(
        crearEvento(2, {
          tipo: "checklist_marcado",
          datos: { tipo: "preparacion", itemId: 3 },
        }),
      ),
    ).toEqual({
      ok: true,
      operacion: { clase: "checklist", marcado: true, tipoChecklist: "preparacion", itemId: 3 },
    });

    expect(
      validarPayloadEventoSync(
        crearEvento(3, {
          tipo: "checklist_desmarcado",
          datos: { tipo: "documento", item_id: 5 },
        }),
      ),
    ).toEqual({
      ok: true,
      operacion: { clase: "checklist", marcado: false, tipoChecklist: "documento", itemId: 5 },
    });

    expect(
      validarPayloadEventoSync(crearEvento(4, { agregado: "solicitud" })),
    ).toEqual({ ok: false, codigo: "dato_invalido" });
    expect(
      validarPayloadEventoSync(crearEvento(5, { tipo: "accion_desconocida" })),
    ).toEqual({ ok: false, codigo: "dato_invalido" });
    expect(
      validarPayloadEventoSync(
        crearEvento(6, { tipo: "checklist_marcado", datos: { tipo: "preparacion", itemId: 0 } }),
      ),
    ).toEqual({ ok: false, codigo: "dato_invalido" });
    expect(
      validarPayloadEventoSync(
        crearEvento(7, {
          tipo: "checklist_marcado",
          datos: { tipo: "preparacion", itemId: 1, item_id: 2 },
        }),
      ),
    ).toEqual({ ok: false, codigo: "dato_invalido" });
  });

  it("evalúa el lote de entrada completo mediante una unión discriminada de estados", () => {
    const evento = crearEvento(1);
    expect(
      evaluarEntradaSync({ eventos: [evento] }, { id: USUARIO_ID, rol: "operadora" }),
    ).toEqual({ ok: false, status: 403, codigo: "rol_no_autorizado" });

    expect(
      evaluarEntradaSync({ eventos: [] }, { id: USUARIO_ID, rol: "tripulacion" }),
    ).toEqual({ ok: false, status: 400, codigo: "datos_invalidos" });

    expect(
      evaluarEntradaSync({ eventos: [evento] }, { id: OTRO_USUARIO_ID, rol: "tripulacion" }),
    ).toEqual({ ok: false, status: 403, codigo: "usuario_no_coincide" });

    expect(
      evaluarEntradaSync(
        { eventos: [crearEvento(1, { agregado: "solicitud" })] },
        { id: USUARIO_ID, rol: "tripulacion" },
      ),
    ).toEqual({ ok: false, status: 422, codigo: "dato_invalido" });

    expect(
      evaluarEntradaSync({ eventos: [evento] }, { id: USUARIO_ID, rol: "tripulacion" }),
    ).toEqual({ ok: true, eventos: [evento] });
  });

  it("clasifica un UUID existente como duplicado solo si el contenido completo coincide", () => {
    const base = crearEvento(1, { datos: { a: 1, b: 2 } });
    const mismoOrdenDistinto = crearEvento(1, { datos: { b: 2, a: 1 } });
    const distintoDato = crearEvento(1, { datos: { a: 1, b: 3 } });
    const distintoTipo = crearEvento(1, { tipo: "hito_recepcion", datos: { a: 1, b: 2 } });
    const distintoUsuario = crearEvento(1, { usuarioId: OTRO_USUARIO_ID, datos: { a: 1, b: 2 } });

    expect(clasificarReenvioEvento(base, mismoOrdenDistinto)).toBe("duplicado");
    expect(clasificarReenvioEvento(base, distintoDato)).toBe("en_revision");
    expect(clasificarReenvioEvento(base, distintoTipo)).toBe("en_revision");
    expect(clasificarReenvioEvento(base, distintoUsuario)).toBe("en_revision");
  });

  it("reutiliza transicionarHito de estados.ts para validar orden y estado de hitos", () => {
    const hitosPrevios = [{ codigo: "despacho", orden: 1 }];
    expect(
      evaluarHitoSync("despachada", hitosPrevios, { codigo: "salida", orden: 2 }),
    ).toEqual({ ok: true, estadoNuevo: "en_curso", accionSolicitud: "hito_salida" });

    expect(
      evaluarHitoSync("despachada", hitosPrevios, { codigo: "entrega", orden: 6 }),
    ).toEqual({ ok: false, razon: "hito_fuera_de_orden" });

    expect(
      evaluarHitoSync("cerrada", hitosPrevios, { codigo: "salida", orden: 2 }),
    ).toEqual({ ok: false, razon: "estado_invalido" });
  });

  it("traduce errores de base de datos a códigos HTTP del contrato de sync", () => {
    expect(traducirErrorSync({ code: "42501", message: "rol_no_autorizado" })).toEqual({
      status: 403,
      codigo: "rol_no_autorizado",
    });
    expect(traducirErrorSync({ code: "42501", message: "usuario_no_coincide" })).toEqual({
      status: 403,
      codigo: "usuario_no_coincide",
    });
    expect(traducirErrorSync({ code: "P0002", message: "atencion_no_encontrada" })).toEqual({
      status: 404,
      codigo: "atencion_no_encontrada",
    });
    expect(traducirErrorSync({ code: "P0002", message: "tipo_hito_no_encontrado" })).toEqual({
      status: 404,
      codigo: "tipo_hito_no_encontrado",
    });
    expect(traducirErrorSync({ code: "P0001", message: "hito_fuera_de_orden" })).toEqual({
      status: 409,
      codigo: "hito_fuera_de_orden",
    });
    expect(traducirErrorSync({ code: "P0001", message: "estado_invalido" })).toEqual({
      status: 409,
      codigo: "estado_invalido",
    });
    expect(traducirErrorSync({ code: "P0001", message: "dato_invalido" })).toEqual({
      status: 422,
      codigo: "dato_invalido",
    });
    expect(traducirErrorSync({ code: "22P02", message: "invalid input syntax" })).toEqual({
      status: 422,
      codigo: "dato_invalido",
    });
    expect(traducirErrorSync({ code: "23505", message: "hito_duplicado" })).toEqual({
      status: 409,
      codigo: "hito_duplicado",
    });
    expect(traducirErrorSync({ code: "23503", message: "tipo_hito_no_encontrado" })).toEqual({
      status: 404,
      codigo: "tipo_hito_no_encontrado",
    });
    expect(traducirErrorSync({ code: "23505", message: "evento_pkey" })).toEqual({
      status: 500,
      codigo: "error_interno",
    });
    expect(traducirErrorSync({ code: "23503", message: "otra_fk" })).toEqual({
      status: 500,
      codigo: "error_interno",
    });
    expect(traducirErrorSync({ code: "XX000", message: "boom" })).toEqual({
      status: 500,
      codigo: "error_interno",
    });
  });
});
