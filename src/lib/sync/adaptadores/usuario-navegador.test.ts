import { afterEach, describe, expect, it, vi } from "vitest";
import { CLAVE_USUARIO_PWA } from "@/lib/pwa/cliente";
import { leerUsuarioPwa, escucharCambioUsuarioPwa } from "./usuario-navegador";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("adaptadores de usuario del navegador", () => {
  it("lee el marcador de usuario desde localStorage", () => {
    const getItem = vi.fn().mockReturnValue("usuario-actual");
    vi.stubGlobal("localStorage", { getItem });

    expect(leerUsuarioPwa()).toBe("usuario-actual");
    expect(getItem).toHaveBeenCalledWith(CLAVE_USUARIO_PWA);
  });

  it("devuelve null si no puede leer localStorage", () => {
    vi.stubGlobal("localStorage", {
      getItem: () => {
        throw new Error("storage unavailable");
      },
    });

    expect(leerUsuarioPwa()).toBeNull();
  });

  it("escucha solo el marcador de usuario y permite quitar el listener", () => {
    let escucharStorage: EventListener | undefined;
    const addEventListener = vi.fn((_tipo: string, oyente: EventListener) => {
      escucharStorage = oyente;
    });
    const removeEventListener = vi.fn();
    vi.stubGlobal("window", { addEventListener, removeEventListener });
    const oyenteUsuario = vi.fn();

    const desuscribir = escucharCambioUsuarioPwa(oyenteUsuario);
    escucharStorage?.({ key: "otra-clave", newValue: "otro" } as StorageEvent);
    escucharStorage?.({ key: CLAVE_USUARIO_PWA, newValue: null } as StorageEvent);

    expect(oyenteUsuario).toHaveBeenCalledOnce();
    expect(oyenteUsuario).toHaveBeenCalledWith(null);

    desuscribir();
    expect(removeEventListener).toHaveBeenCalledWith("storage", escucharStorage);
  });
});
