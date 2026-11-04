import { describe, expect, it, vi } from "vitest";
import { CLAVE_USUARIO_PWA, sincronizarUsuarioPwa } from "./cliente";

describe("orden de sincronización de usuario PWA", () => {
  it("escribe el nuevo marcador antes de esperar la purga del caché", async () => {
    const storage = {
      getItem: vi.fn().mockReturnValue("usuario-anterior"),
      setItem: vi.fn(),
    } as unknown as Storage;
    let completarPurga!: (eliminado: boolean) => void;
    const cacheStorage = {
      delete: vi.fn(
        () => new Promise<boolean>((resolve) => { completarPurga = resolve; }),
      ),
    } as unknown as CacheStorage;
    const sincronizacion = sincronizarUsuarioPwa("usuario-actual", {
      storage,
      cacheStorage,
      nombreCache: "pwa-pages-test",
    });

    await Promise.resolve();

    expect(storage.setItem).toHaveBeenCalledWith(CLAVE_USUARIO_PWA, "usuario-actual");
    completarPurga(true);
    await sincronizacion;
    expect(cacheStorage.delete).toHaveBeenCalledOnce();
  });
});
