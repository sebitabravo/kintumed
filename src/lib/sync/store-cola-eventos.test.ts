import { describe, expect, it } from "vitest";
import { crearAlmacenMemoria } from "../../../tests/support/almacen-memoria";
import { crearStoreCola } from "./store-cola";
import { SinRedError, type TransporteSync } from "./transporte";

const USUARIO_ID = "550e8400-e29b-41d4-a716-446655440020";
const ATENCION_ID = "550e8400-e29b-41d4-a716-446655440010";

const transporteSinRed: TransporteSync = {
  enviar: async () => {
    throw new SinRedError();
  },
};

describe("StoreCola.leerEventos (KIN-025, RF-38)", () => {
  it("devuelve los eventos encolados para que la ficha sepa qué falta sincronizar", async () => {
    const almacen = crearAlmacenMemoria();
    const store = crearStoreCola({
      usuarioId: USUARIO_ID,
      versionManifiesto: "v1",
      almacen,
      transporte: transporteSinRed,
      programar: () => 0,
      canal: { publicar: () => undefined, suscribirse: () => () => undefined, cerrar: () => undefined },
    });

    expect(await store.leerEventos()).toEqual([]);
    await store.encolar({
      agregado: "atencion",
      agregadoId: ATENCION_ID,
      tipo: "cerrar_atencion",
      datos: {},
    });

    const eventos = await store.leerEventos();
    expect(eventos).toHaveLength(1);
    expect(eventos[0]).toMatchObject({ agregadoId: ATENCION_ID, tipo: "cerrar_atencion", estado: "pendiente" });
    store.detener();
  });
});
