import { z } from "zod";

// Validador fail-fast de entorno y postura de seguridad (desarrollo vs producción).
// Mantiene reglas claras para scripts de diagnóstico y arranque sin leer ni imprimir secretos.

export interface EntradaEntornoServidor {
  urlSupabase: string;
  claveAnon: string;
  claveServiceRole: string;
  claveHmacAuditoria: string;
  produccion: boolean;
}

export interface ResultadoValidacionEntorno {
  ok: boolean;
  errores: string[];
}

const HOSTS_LOCALES = new Set(["localhost", "127.0.0.1", "0.0.0.0", "::1", "host.docker.internal"]);

const esquemaBase = z.object({
  urlSupabase: z.string().trim().min(1, "Falta la URL de Supabase"),
  claveAnon: z.string().trim().min(1, "Falta la clave pública (anon) de Supabase"),
  claveServiceRole: z.string().trim().min(1, "Falta SUPABASE_SERVICE_ROLE_KEY"),
  claveHmacAuditoria: z.string().trim().min(1, "Falta AUDIT_HMAC_KEY"),
  produccion: z.boolean(),
});

export function validarEntornoServidor(entrada: EntradaEntornoServidor): ResultadoValidacionEntorno {
  const errores: string[] = [];
  const base = esquemaBase.safeParse(entrada);
  if (!base.success) {
    for (const issue of base.error.issues) errores.push(issue.message);
    return { ok: false, errores };
  }

  const { urlSupabase, claveAnon, claveServiceRole, claveHmacAuditoria, produccion } = base.data;
  let parsedUrl: URL | null = null;
  try {
    parsedUrl = new URL(urlSupabase);
  } catch {
    errores.push("La URL de Supabase no tiene un formato URL válido");
  }

  if (parsedUrl) {
    if (!["http:", "https:"].includes(parsedUrl.protocol)) {
      errores.push("La URL de Supabase debe usar protocolo http: o https:");
    }
    if (produccion) {
      if (parsedUrl.protocol !== "https:") {
        errores.push("En producción la URL de Supabase debe usar HTTPS");
      }
      if (HOSTS_LOCALES.has(parsedUrl.hostname.toLowerCase())) {
        errores.push("En producción la URL de Supabase no puede apuntar a localhost ni loopback");
      }
    }
  }

  if (claveAnon === claveServiceRole) {
    errores.push("La clave anon y SUPABASE_SERVICE_ROLE_KEY no pueden ser idénticas");
  }

  if (produccion && claveHmacAuditoria.length < 32) {
    errores.push("En producción AUDIT_HMAC_KEY debe tener al menos 32 caracteres de entropía");
  } else if (!produccion && claveHmacAuditoria.length < 16) {
    errores.push("AUDIT_HMAC_KEY debe tener al menos 16 caracteres");
  }

  return { ok: errores.length === 0, errores };
}
