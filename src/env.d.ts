/// <reference types="astro/client" />
/// <reference types="vite-plugin-pwa/client" />

type SesionUsuario = import("@/lib/auth").SesionUsuario;
type SupabaseClient = import("@supabase/supabase-js").SupabaseClient;

declare namespace App {
  interface Locals {
    user: SesionUsuario | null;
    // Instante absoluto de vencimiento en epoch segundos (no milisegundos ni duración).
    sesionExpiraEn?: number;
    supabase: SupabaseClient;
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
