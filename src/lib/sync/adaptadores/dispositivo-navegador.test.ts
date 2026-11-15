import { describe, expect, it } from "vitest";
import { obtenerDispositivoId, type AlmacenClaves } from "./dispositivo-navegador";

const USUARIO = "550e8400-e29b-41d4-a716-446655440020";
const UUID_A = "550e8400-e29b-41d4-a716-446655440001";
const UUID_B = "550e8400-e29b-41d4-a716-446655440002";

const crearAlmacen = (inicial: Record<string, string> = {}): AlmacenClaves & { datos: Map<string, string> } => {
  const datos = new Map(Object.entries(inicial));
  return {
    datos,
    getItem: (clave) => datos.get(clave) ?? null,
    setItem: (clave, valor) => void datos.set(clave, valor),
  };
};

describe("obtenerDispositivoId (Anexo A, dispositivo)", () => {
  it("genera el UUID la primera vez y lo conserva", () => {
    const almacen = crearAlmacen();
    expect(obtenerDispositivoId(USUARIO, { almacen, generarUuid: () => UUID_A })).toBe(UUID_A);
    expect(obtenerDispositivoId(USUARIO, { almacen, generarUuid: () => UUID_B })).toBe(UUID_A);
  });

  it("es distinto por usuario del mismo navegador", () => {
    const almacen = crearAlmacen();
    const otro = "550e8400-e29b-41d4-a716-446655440021";
    expect(obtenerDispositivoId(USUARIO, { almacen, generarUuid: () => UUID_A })).toBe(UUID_A);
    expect(obtenerDispositivoId(otro, { almacen, generarUuid: () => UUID_B })).toBe(UUID_B);
  });

  it("reemplaza un valor guardado que no es UUID", () => {
    const almacen = crearAlmacen({ [`kintumed.dispositivo.${USUARIO}`]: "no-es-uuid" });
    expect(obtenerDispositivoId(USUARIO, { almacen, generarUuid: () => UUID_A })).toBe(UUID_A);
  });

  it("devuelve null si no hay almacenamiento o lanza", () => {
    expect(obtenerDispositivoId(USUARIO, { almacen: null })).toBeNull();
    const roto: AlmacenClaves = {
      getItem: () => {
        throw new Error("bloqueado");
      },
      setItem: () => undefined,
    };
    expect(obtenerDispositivoId(USUARIO, { almacen: roto })).toBeNull();
  });
});
