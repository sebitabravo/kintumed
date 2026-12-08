import { beforeEach, describe, expect, it } from "vitest";
import { BORRADOR_VACIO, guardarBorrador, leerBorrador } from "./borrador-alta";

const almacen = new Map<string, string>();

beforeEach(() => {
  almacen.clear();
  Object.defineProperty(globalThis, "sessionStorage", {
    configurable: true,
    value: {
      getItem: (clave: string) => almacen.get(clave) ?? null,
      setItem: (clave: string, valor: string) => almacen.set(clave, valor),
      removeItem: (clave: string) => almacen.delete(clave),
    },
  });
});

describe("borrador de alta", () => {
  it("conserva edad y previsión sintéticas al recargar la página", () => {
    const borrador = {
      ...BORRADOR_VACIO,
      valores: { ...BORRADOR_VACIO.valores, edad: "42", prevision: "Fonasa B" },
    };

    guardarBorrador("alta", borrador);

    expect(leerBorrador("alta")?.valores).toMatchObject({ edad: "42", prevision: "Fonasa B" });
  });

  it("mantiene la marca de registro diferido y da valor por defecto a borradores anteriores", () => {
    const antiguo = JSON.stringify({ valores: BORRADOR_VACIO.valores, seleccion: [], operacion: null });
    almacen.set("anterior", antiguo);
    expect(leerBorrador("anterior")?.registroDiferido).toBe(false);

    guardarBorrador("actual", { ...BORRADOR_VACIO, registroDiferido: true });
    expect(leerBorrador("actual")?.registroDiferido).toBe(true);
  });

  it("elimina previsión que parezca contener un nombre del borrador local", () => {
    guardarBorrador("alta", {
      ...BORRADOR_VACIO,
      valores: { ...BORRADOR_VACIO.valores, prevision: "Nombre Sintético" },
    });

    expect(leerBorrador("alta")?.valores.prevision).toBe("");
  });
});
