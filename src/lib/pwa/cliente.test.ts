import { describe, expect, it, vi } from "vitest";
import {
  crearNombreCachePaginasPwa,
  purgarPaginasPwa,
  purgarTodasLasPaginasPwa,
  sincronizarUsuarioPwa,
  rutaInicioGuardada,
} from "./cliente";

describe("cache de páginas PWA", () => {
  it("purga todas las versiones del caché de páginas y conserva los ajenos", async () => {
    const versionAnterior = crearNombreCachePaginasPwa("build-anterior");
    const versionActual = crearNombreCachePaginasPwa("build-actual");
    const cacheStorage = {
      keys: vi.fn().mockResolvedValue([versionAnterior, versionActual, "otro-cache"]),
      delete: vi.fn().mockResolvedValue(true),
    } as unknown as CacheStorage;

    expect(await purgarTodasLasPaginasPwa({ cacheStorage })).toBe(true);

    expect(cacheStorage.delete).toHaveBeenCalledWith(versionAnterior);
    expect(cacheStorage.delete).toHaveBeenCalledWith(versionActual);
    expect(cacheStorage.delete).toHaveBeenCalledTimes(2);
  });

  it("devuelve false y no borra nada si Cache Storage no puede listar las versiones", async () => {
    const cacheStorage = {
      keys: vi.fn().mockRejectedValue(new DOMException("Storage bloqueado", "SecurityError")),
      delete: vi.fn().mockResolvedValue(true),
    } as unknown as CacheStorage;

    expect(await purgarTodasLasPaginasPwa({ cacheStorage })).toBe(false);

    expect(cacheStorage.delete).not.toHaveBeenCalled();
  });

  it("versiona el nombre del caché con el identificador del build", () => {
    expect(crearNombreCachePaginasPwa("abc123")).not.toBe(
      crearNombreCachePaginasPwa("def456"),
    );
  });

  it("purga el caché actual cuando se solicita cerrar sesión", async () => {
    const cacheStorage = { delete: vi.fn().mockResolvedValue(true) } as unknown as CacheStorage;
    const nombreCache = crearNombreCachePaginasPwa("test-build");

    await purgarPaginasPwa({ cacheStorage, nombreCache });

    expect(cacheStorage.delete).toHaveBeenCalledWith(nombreCache);
  });

  it("purga las páginas al detectar un cambio de usuario", async () => {
    const valores = new Map([["kintumed_pwa_uid", "usuario-anterior"]]);
    const storage = {
      getItem: vi.fn((clave: string) => valores.get(clave) ?? null),
      setItem: vi.fn((clave: string, valor: string) => valores.set(clave, valor)),
    } as unknown as Storage;
    const cacheStorage = { delete: vi.fn().mockResolvedValue(true) } as unknown as CacheStorage;
    const nombreCache = crearNombreCachePaginasPwa("test-build");

    await sincronizarUsuarioPwa("usuario-actual", { storage, cacheStorage, nombreCache });

    expect(cacheStorage.delete).toHaveBeenCalledWith(nombreCache);
    expect(storage.setItem).toHaveBeenCalledWith("kintumed_pwa_uid", "usuario-actual");
  });

  it("purga todas las versiones del caché al cambiar de usuario cuando CacheStorage expone keys()", async () => {
    const versionAnterior = crearNombreCachePaginasPwa("build-1");
    const versionActual = crearNombreCachePaginasPwa("build-2");
    const valores = new Map([["kintumed_pwa_uid", "usuario-anterior"]]);
    const storage = {
      getItem: vi.fn((clave: string) => valores.get(clave) ?? null),
      setItem: vi.fn((clave: string, valor: string) => valores.set(clave, valor)),
    } as unknown as Storage;
    const cacheStorage = {
      keys: vi.fn().mockResolvedValue([versionAnterior, versionActual, "workbox-precache"]),
      delete: vi.fn().mockResolvedValue(true),
    } as unknown as CacheStorage;

    await sincronizarUsuarioPwa("usuario-actual", { storage, cacheStorage });

    expect(cacheStorage.delete).toHaveBeenCalledWith(versionAnterior);
    expect(cacheStorage.delete).toHaveBeenCalledWith(versionActual);
    expect(cacheStorage.delete).toHaveBeenCalledTimes(2);
  });

  it("purga las páginas si localStorage bloquea la lectura de usuario", async () => {
    const storage = {
      getItem: vi.fn(() => {
        throw new DOMException("Storage bloqueado", "SecurityError");
      }),
      setItem: vi.fn(),
    } as unknown as Storage;
    const cacheStorage = { delete: vi.fn().mockResolvedValue(true) } as unknown as CacheStorage;
    const nombreCache = crearNombreCachePaginasPwa("test-build");

    await sincronizarUsuarioPwa("usuario-actual", { storage, cacheStorage, nombreCache });

    expect(cacheStorage.delete).toHaveBeenCalledWith(nombreCache);
  });

  it("purga las páginas si el navegador bloquea el acceso a la propiedad localStorage", async () => {
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
    const cacheStorage = { delete: vi.fn().mockResolvedValue(true) } as unknown as CacheStorage;
    const nombreCache = crearNombreCachePaginasPwa("test-build");
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      get() {
        throw new DOMException("Storage bloqueado", "SecurityError");
      },
    });

    try {
      await sincronizarUsuarioPwa("usuario-actual", { cacheStorage, nombreCache });
    } finally {
      if (descriptor) Object.defineProperty(globalThis, "localStorage", descriptor);
      else Reflect.deleteProperty(globalThis, "localStorage");
    }

    expect(cacheStorage.delete).toHaveBeenCalledWith(nombreCache);
  });
});

describe("rutaInicioGuardada", () => {
  const storage = (valores: Record<string, string>) => ({ getItem: (clave: string) => valores[clave] ?? null });

  it.each(["/pwa/atenciones", "/consola/solicitudes", "/consola", "/admin"])("devuelve %s con sesión", (ruta) => {
    expect(rutaInicioGuardada(storage({ kintumed_pwa_uid: "u", kintumed_inicio_rol: ruta }))).toBe(ruta);
  });

  it("lleva a la portada sin sesión, aunque quede la ruta de una cuenta anterior", () => {
    expect(rutaInicioGuardada(storage({ kintumed_inicio_rol: "/pwa/atenciones" }))).toBe("/");
  });

  it.each(["https://ejemplo.invalid", "//ejemplo.invalid", "javascript:alert(1)", "/pwax", ""])(
    "descarta el valor ajeno %j",
    (ruta) => {
      expect(rutaInicioGuardada(storage({ kintumed_pwa_uid: "u", kintumed_inicio_rol: ruta }))).toBe("/");
    },
  );

  it("lleva a la portada si el almacenamiento está bloqueado", () => {
    expect(rutaInicioGuardada({ getItem: () => { throw new Error("bloqueado"); } })).toBe("/");
  });
});
