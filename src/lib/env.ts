// Astro solo incluye en el bundle del navegador, en tiempo de build, las variables con prefijo PUBLIC_.
// Cliente (islas): PUBLIC_SUPABASE_URL y PUBLIC_SUPABASE_ANON_KEY. Si hay window, el respaldo no se intenta:
// SUPABASE_URL y SUPABASE_ANON_KEY no llegan al navegador.
// Servidor: el nombre local y, si falta, el de la integración de Supabase en Vercel. No se duplican secretos.
// Solo servidor, nunca en islas: SUPABASE_SERVICE_ROLE_KEY, DATABASE_URL (respaldo POSTGRES_URL) y, para una
// conexión directa de migración, POSTGRES_URL_NON_POOLING. drizzle-kit no usa este módulo: lee DATABASE_URL
// en drizzle.config.ts.

const DOC = "ver docs/configuracion-entornos.md";

function mensajeFalta(nombres: string): string {
  return `Falta la variable de entorno ${nombres}; ${DOC}.`;
}

function enNavegador(): boolean {
  return typeof globalThis.window !== "undefined";
}

function leerNombre(nombre: string): string {
  const valor =
    (typeof import.meta !== "undefined" && import.meta.env?.[nombre]) ||
    (typeof process !== "undefined" && process.env?.[nombre]) ||
    "";
  return typeof valor === "string" ? valor : "";
}

function leerPublicoORespaldo(publico: string, respaldo: string): string {
  const valorPublico = leerNombre(publico);
  if (valorPublico) return valorPublico;
  // El respaldo de servidor no se intenta en islas.
  if (enNavegador()) {
    throw new Error(mensajeFalta(publico));
  }
  const valorRespaldo = leerNombre(respaldo);
  if (valorRespaldo) return valorRespaldo;
  throw new Error(mensajeFalta(`${publico} o ${respaldo}`));
}

function leerSoloServidor(principal: string, respaldo?: string): string {
  if (enNavegador()) {
    throw new Error(`La cadena de conexión solo se lee en el servidor; ${DOC}.`);
  }
  const valorPrincipal = leerNombre(principal);
  if (valorPrincipal) return valorPrincipal;
  const valorRespaldo = respaldo ? leerNombre(respaldo) : "";
  if (valorRespaldo) return valorRespaldo;
  throw new Error(mensajeFalta(respaldo ? `${principal} o ${respaldo}` : principal));
}

export function leerUrlSupabase(): string {
  return leerPublicoORespaldo("PUBLIC_SUPABASE_URL", "SUPABASE_URL");
}

export function leerClaveAnonSupabase(): string {
  return leerPublicoORespaldo("PUBLIC_SUPABASE_ANON_KEY", "SUPABASE_ANON_KEY");
}

export function leerClaveServiceRole(): string {
  if (enNavegador()) {
    throw new Error(`SUPABASE_SERVICE_ROLE_KEY solo se lee en el servidor; ${DOC}.`);
  }
  const valor = leerNombre("SUPABASE_SERVICE_ROLE_KEY");
  if (!valor) {
    throw new Error(mensajeFalta("SUPABASE_SERVICE_ROLE_KEY"));
  }
  return valor;
}

export function leerUrlBaseDatos(): string {
  return leerSoloServidor("DATABASE_URL", "POSTGRES_URL");
}

export function leerUrlBaseDatosMigracion(): string {
  return leerSoloServidor("DATABASE_URL", "POSTGRES_URL_NON_POOLING");
}
