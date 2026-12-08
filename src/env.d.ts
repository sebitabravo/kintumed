/// <reference types="astro/client" />
/// <reference types="vite-plugin-pwa/client" />

// Cliente (islas, en el build): solo PUBLIC_SUPABASE_URL y PUBLIC_SUPABASE_ANON_KEY.
// Servidor: el resto. SUPABASE_URL y SUPABASE_ANON_KEY son respaldo de los PUBLIC_; no leerlos en islas.
interface ImportMetaEnv {
  readonly PUBLIC_SUPABASE_URL?: string;
  readonly PUBLIC_SUPABASE_ANON_KEY?: string;
  readonly SUPABASE_URL?: string;
  readonly SUPABASE_ANON_KEY?: string;
  readonly SUPABASE_SERVICE_ROLE_KEY?: string;
  readonly DATABASE_URL?: string;
  readonly POSTGRES_URL?: string;
  readonly POSTGRES_URL_NON_POOLING?: string;
}

type SesionUsuario = import("@/lib/auth").SesionUsuario;
type SupabaseClient = import("@supabase/supabase-js").SupabaseClient;

declare namespace App {
  interface Locals {
    user: SesionUsuario | null;
    // Instante absoluto de vencimiento en epoch segundos (no milisegundos ni duración).
    sesionExpiraEn?: number;
    // Segundo factor (ASVS V4.3.1): nivel de la sesión y si el usuario tiene un factor TOTP verificado.
    mfa?: import("@/lib/mfa/aal").EstadoMfaSesion;
    // Sesión emitida por un enlace de recuperación de contraseña (claim amr=recovery sin password).
    sesionRecuperacion?: boolean;
    supabase: SupabaseClient;
    // Identificador corto de la petición. Solo lo fija el middleware; los fixtures de integración lo omiten.
    idPeticion?: string;
  }
}

declare module "virtual:pwa-register" {
  export interface RegisterSWOptions {
    immediate?: boolean;
    onNeedRefresh?: () => void;
    onRegisterError?: (error: unknown) => void;
  }
  export function registerSW(options?: RegisterSWOptions): (reloadPage?: boolean) => Promise<void>;
}

declare const __PWA_BUILD_ID__: string;
