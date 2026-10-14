/// <reference types="astro/client" />

type SesionUsuario = import("@/lib/auth").SesionUsuario;
type SupabaseClient = import("@supabase/supabase-js").SupabaseClient;

declare namespace App {
  interface Locals {
    user: SesionUsuario | null;
    supabase: SupabaseClient;
  }
}
