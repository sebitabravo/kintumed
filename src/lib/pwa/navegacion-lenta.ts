import { PREFIJO_CACHE_PAGINAS_PWA } from "./cache-name.mjs";

interface OpcionesCarga<Copia> {
  cargar: () => Promise<void>;
  leerCopia: () => Promise<Copia | null>;
  esperaMs: number;
}

// Con señal pero sin datos, fetch no falla: queda esperando. Pasado el plazo se usa la copia del dispositivo y, si no
// hay, se sigue esperando a la red. Devuelve la copia usada o null si respondió la red.
export async function cargarConRespaldo<Copia>(
  { cargar, leerCopia, esperaMs }: OpcionesCarga<Copia>,
): Promise<Copia | null> {
  const red = cargar().then(() => "red" as const);
  let temporizador: ReturnType<typeof setTimeout> | undefined;
  const plazo = new Promise<"plazo">((resolver) => {
    temporizador = setTimeout(() => resolver("plazo"), esperaMs);
  });
  try {
    if ((await Promise.race([red, plazo])) === "red") return null;
  } finally {
    clearTimeout(temporizador);
  }
  const copia = await leerCopia().catch(() => null);
  if (copia === null) {
    await red;
    return null;
  }
  // La red puede fallar después: ya no importa, la copia está en pantalla.
  red.catch(() => undefined);
  return copia;
}

export async function leerPaginaGuardada(
  url: URL,
  cacheStorage: Pick<CacheStorage, "keys" | "open"> = globalThis.caches,
): Promise<string | null> {
  const clave = url.origin + url.pathname.replace(/\/+$/, "");
  const nombres = (await cacheStorage.keys()).filter((nombre) => nombre.startsWith(PREFIJO_CACHE_PAGINAS_PWA));
  for (const nombre of nombres) {
    const respuesta = await (await cacheStorage.open(nombre)).match(clave);
    if (respuesta?.ok) return respuesta.text();
  }
  return null;
}
