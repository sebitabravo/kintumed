import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { createClient, type RealtimeChannel } from "@supabase/supabase-js";
import { afterAll, beforeAll, expect, test } from "vitest";
import { USER_ROLES, type UserRole } from "../../src/db/enums";
import {
  aplicarMigraciones,
  assertSetupReady,
  crearSesionSintetica,
  crearUsuariosSinteticos,
  fixtures,
  limpiar,
  LOCAL_ANON_KEY,
  LOCAL_API_URL,
  pool,
} from "./_bootstrap";

let setupError: unknown;

beforeAll(async () => {
  try {
    await aplicarMigraciones();
    await crearUsuariosSinteticos();
  } catch (error) {
    setupError = error;
  }
});

afterAll(async () => {
  try {
    await pool.query(
      "UPDATE public.solicitud_traslado SET sala_cama_origen = NULL WHERE id = ANY($1::uuid[])",
      [fixtures.requestIds],
    );
    await limpiar();
  } finally {
    await pool.end();
  }
});

const conTimeout = async <T>(promesa: Promise<T>, ms: number, mensaje: string): Promise<T> => {
  let temporizador: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promesa,
      new Promise<T>((_, rechazar) => {
        temporizador = setTimeout(() => rechazar(new Error(mensaje)), ms);
      }),
    ]);
  } finally {
    if (temporizador) clearTimeout(temporizador);
  }
};

type Cambio = { id: string; eventType: string; marca: string | null };

type SesionRealtime = {
  cambios: Cambio[];
  esperarCambio: (id: string, marca: string, ms: number) => Promise<boolean>;
  cerrar: () => Promise<void>;
};

async function abrirCanal(rol: UserRole): Promise<SesionRealtime> {
  const token = await crearSesionSintetica(rol);
  const cliente = createClient(LOCAL_API_URL, LOCAL_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  await cliente.realtime.setAuth(token);

  const cambios: Cambio[] = [];
  const observadores = new Set<(cambio: Cambio) => void>();
  const canal: RealtimeChannel = cliente.channel(`rls-bandeja-${rol}-${randomUUID()}`);
  canal.on(
    "postgres_changes",
    { event: "UPDATE", schema: "public", table: "solicitud_traslado" },
    (payload) => {
      const nuevo = payload.new as { id?: unknown; sala_cama_origen?: unknown };
      if (typeof nuevo.id !== "string") return;
      const cambio = {
        id: nuevo.id,
        eventType: payload.eventType,
        marca: typeof nuevo.sala_cama_origen === "string" ? nuevo.sala_cama_origen : null,
      };
      cambios.push(cambio);
      for (const observar of observadores) observar(cambio);
    },
  );

  const suscrito = new Promise<void>((resolver, rechazar) => {
    canal.subscribe(async (estado, error) => {
      if (estado === "SUBSCRIBED") {
        resolver();
        return;
      }
      if (estado === "CHANNEL_ERROR" || estado === "TIMED_OUT" || estado === "CLOSED") {
        rechazar(new Error(`El canal Realtime del rol ${rol} terminó en ${estado}: ${error?.message ?? ""}`));
      }
    });
  });

  await conTimeout(
    suscrito,
    10_000,
    `El canal Realtime del rol ${rol} no se suscribió dentro de 10 s.`,
  );

  return {
    cambios,
    esperarCambio: (id, marca, ms) => {
      const coincide = (cambio: Cambio): boolean => cambio.id === id && cambio.marca === marca;
      if (cambios.some(coincide)) return Promise.resolve(true);

      return new Promise<boolean>((resolver) => {
        const observar = (cambio: Cambio): void => {
          if (!coincide(cambio)) return;
          clearTimeout(temporizador);
          observadores.delete(observar);
          resolver(true);
        };
        const temporizador = setTimeout(() => {
          observadores.delete(observar);
          resolver(false);
        }, ms);
        observadores.add(observar);
      });
    },
    cerrar: async () => {
      await cliente.removeChannel(canal);
      cliente.realtime.disconnect();
    },
  };
}

async function esperarReadiness(
  sesion: SesionRealtime,
  solicitudId: string,
  rol: UserRole,
): Promise<void> {
  const limite = Date.now() + 20_000;
  while (Date.now() < limite) {
    const marca = await actualizarSala(solicitudId);
    const restante = limite - Date.now();
    if (restante > 0 && (await sesion.esperarCambio(solicitudId, marca, Math.min(1000, restante)))) {
      return;
    }
  }
  throw new Error(`Postgres Changes no confirmó readiness para el rol ${rol} dentro de 20 s.`);
}

async function esperarCambio(
  sesion: SesionRealtime,
  id: string,
  marca: string,
  rol: UserRole,
): Promise<void> {
  if (await sesion.esperarCambio(id, marca, 15_000)) return;
  throw new Error(`El rol ${rol} no recibió el marcador permitido dentro de 15 s.`);
}

async function actualizarSala(id: string): Promise<string> {
  const marca = `r-${randomUUID().replaceAll("-", "").slice(0, 18)}`;
  await pool.query("UPDATE public.solicitud_traslado SET sala_cama_origen = $2 WHERE id = $1", [
    id,
    marca,
  ]);
  return marca;
}

// La publicación es idempotente: Supabase puede reaplicar la migración.
test("publica solicitud_traslado y evento de forma idempotente", async () => {
  assertSetupReady(setupError);
  const sql = readFileSync(
    new URL("../../supabase/migrations/00034_bandeja_realtime.sql", import.meta.url),
    "utf8",
  );
  await pool.query(sql);
  await pool.query(sql);

  const { rows } = await pool.query<{ tablename: string }>(
    `SELECT tablename
     FROM pg_publication_tables
     WHERE pubname = 'supabase_realtime' AND schemaname = 'public'
     ORDER BY tablename`,
  );
  expect(rows.map((fila) => fila.tablename)).toEqual(
    expect.arrayContaining(["evento", "solicitud_traslado"]),
  );
});

// Supabase autoriza cada cambio por suscriptor; DELETE no se filtra por RLS. Postgres Changes
// procesa los cambios en un hilo y conserva su orden: el marcador permitido sirve como barrera
// basada en eventos antes de comprobar el marcador no asignado que tripulación no puede ver.
// Referencia: https://supabase.com/docs/guides/realtime/postgres-changes
test(
  "Realtime solo entrega cambios de las filas visibles para cada rol",
  { timeout: 90_000 },
  async () => {
    assertSetupReady(setupError);
    const asignada = fixtures.requestIds[0];
    const noAsignada = fixtures.requestIds[1];

    for (const rol of USER_ROLES) {
      const sesion = await abrirCanal(rol);
      try {
        await esperarReadiness(sesion, asignada, rol);

        const marcaNoAsignada = await actualizarSala(noAsignada);
        const marcaPermitida = await actualizarSala(asignada);
        await esperarCambio(sesion, asignada, marcaPermitida, rol);

        // Solo tripulación tiene restringida esta solicitud; los otros roles pueden leer ambas.
        expect(
          sesion.cambios.some(
            (cambio) => cambio.id === noAsignada && cambio.marca === marcaNoAsignada,
          ),
        ).toBe(rol !== "tripulacion");
        expect(
          sesion.cambios.some((cambio) => cambio.id === asignada && cambio.marca === marcaPermitida),
        ).toBe(true);
      } finally {
        await sesion.cerrar();
      }
    }
  },
);
