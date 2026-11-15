import { describe, expect, it } from "vitest";
import { crearAlmacenMemoria } from "../../../tests/support/almacen-memoria";
import { crearEventoCola } from "./cola";
import { crearStoreCola } from "./store-cola";
import { SinRedError, type TransporteSync } from "./transporte";

const USUARIO_ID = "550e8400-e29b-41d4-a716-446655440020";
const ATENCION_ID = "550e8400-e29b-41d4-a716-446655440010";
const AHORA = 1_764_000_000_000;

const transporte: TransporteSync = {
  enviar: async () => {
    throw new SinRedError();
  },
};

const evento = (id: string, estado: "pendiente" | "en_revision") => ({
  ...crearEventoCola(
    { agregado: "atencion", agregadoId: ATENCION_ID, tipo: "cerrar_atencion", datos: {} },
    { usuarioId: USUARIO_ID, ahoraMs: AHORA, generarUuid: () => id },
  ),
  estado,
});

function crearStore(eventos: ReturnType<typeof evento>[]) {
  const almacen = crearAlmacenMemoria(eventos);
  const store = crearStoreCola({
    usuarioId: USUARIO_ID,
    versionManifiesto: "v1",
    almacen,
    transporte,
    programar: () => 0,
    canal: { publicar: () => undefined, suscribirse: () => () => undefined, cerrar: () => undefined },
  });
  return { almacen, store };
}

describe("StoreCola.descartarEnRevision (CU-23, RF-38)", () => {
  it("elimina solo los eventos en revisión y deja los pendientes", async () => {
    const { almacen, store } = crearStore([
      evento("550e8400-e29b-41d4-a716-446655440001", "en_revision"),
      evento("550e8400-e29b-41d4-a716-446655440002", "pendiente"),
    ]);

    expect(await store.descartarEnRevision()).toBe(1);
    const restantes = await almacen.listar();
    expect(restantes.map(({ id }) => id)).toEqual(["550e8400-e29b-41d4-a716-446655440002"]);
    expect(store.leerEstado()).toMatchObject({ pendientes: 1, enRevision: 0 });
  });

  it("devuelve 0 si no hay nada en revisión", async () => {
    const { store } = crearStore([evento("550e8400-e29b-41d4-a716-446655440003", "pendiente")]);
    expect(await store.descartarEnRevision()).toBe(0);
  });

  it("informa error_almacen y propaga el fallo si el almacén no responde", async () => {
    const { almacen, store } = crearStore([evento("550e8400-e29b-41d4-a716-446655440004", "en_revision")]);
    almacen.eliminar = async () => {
      throw new Error("idb");
    };
    await expect(store.descartarEnRevision()).rejects.toThrow("idb");
    expect(store.leerEstado().error).toBe("error_almacen");
  });
});
