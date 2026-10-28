/// <reference types="astro/client" />

type SesionUsuario = import("@/lib/auth").SesionUsuario;
type SupabaseClient = import("@supabase/supabase-js").SupabaseClient;

declare namespace App {
  interface Locals {
    user: SesionUsuario | null;
    supabase: SupabaseClient;
  }
}

declare module "virtual:pwa-info" {
  export interface PwaInfo {
    pwaInDevEnvironment: boolean;
    webManifest: {
      href: string;
      useCredentials: boolean;
      linkTag: string;
    };
    registerSW?: {
      inline: boolean;
      inlinePath: string;
      registerPath: string;
      scope: string;
      type: "classic" | "module";
      scriptTag?: string;
    };
  }
  export const pwaInfo: PwaInfo | undefined;
}
