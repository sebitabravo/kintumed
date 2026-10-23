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

const esperar = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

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

type Cambio = { id: string; eventType: string };

type SesionRealtime = {
  cambios: Cambio[];
  cerrar: () => Promise<void>;
};

async function abrirCanal(rol: UserRole): Promise<SesionRealtime> {
  const token = await crearSesionSintetica(rol);
  const cliente = createClient(LOCAL_API_URL, LOCAL_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  await cliente.realtime.setAuth(token);

  const cambios: Cambio[] = [];
  const canal: RealtimeChannel = cliente.channel(`rls-bandeja-${rol}-${randomUUID()}`);
  canal.on(
    "postgres_changes",
    { event: "UPDATE", schema: "public", table: "solicitud_traslado" },
    (payload) => {
      const id = (payload.new as { id?: unknown }).id;
      if (typeof id === "string") cambios.push({ id, eventType: payload.eventType });
    },
  );

  let confirmacionPostgres: () => void = () => {};
  const listoPostgres = new Promise<void>((resolver) => {
    confirmacionPostgres = resolver;
  });

  canal.on("system", {}, (payload: unknown) => {
    const p = payload as { extension?: string; status?: string } | undefined;
    if (p?.extension === "postgres_changes" && p?.status === "ok") {
      confirmacionPostgres();
    }
  });

  const suscrito = new Promise<void>((resolver, rechazar) => {
    canal.subscribe(async (estado, error) => {
      if (estado === "SUBSCRIBED") {
        // Realtime confirma la unión al socket antes de que el worker de Postgres esté listo.
        // Esperamos la confirmación del sistema ("Subscribed to PostgreSQL") o un margen seguro.
        await Promise.race([listoPostgres, esperar(600)]);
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
    cerrar: async () => {
      await cliente.removeChannel(canal);
      cliente.realtime.disconnect();
    },
  };
}

async function esperarCambio(
  cambios: Cambio[],
  id: string,
  rol: UserRole,
  ms = 15_000,
): Promise<void> {
  const inicio = Date.now();
  let reintentos = 0;
  while (!cambios.some((cambio) => cambio.id === id)) {
    if (Date.now() - inicio >= ms) {
      throw new Error(`El rol ${rol} no recibió el cambio permitido dentro de ${ms} ms.`);
    }
    // Si el worker de replicación de Realtime tardó en iniciar (stack frío en CI),
    // re-emitimos el UPDATE para asegurar que ingrese al stream activo de replicación.
    if (Date.now() - inicio > 2_500 && reintentos === 0) {
      reintentos += 1;
      await actualizarSala(id);
    }
    await esperar(50);
  }
}

async function actualizarSala(id: string): Promise<void> {
  const marca = `rls-${randomUUID().slice(0, 8)}`;
  await pool.query("UPDATE public.solicitud_traslado SET sala_cama_origen = $2 WHERE id = $1", [
    id,
    marca,
  ]);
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

// Supabase Realtime aplica RLS a los cambios Postgres, pero no filtra eventos DELETE. La bandeja
// no borra solicitudes; este test verifica las filas visibles para cada rol con un JWT real.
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
        await actualizarSala(noAsignada);
        if (rol === "tripulacion") {
          await esperar(1_200);
          expect(sesion.cambios.some((cambio) => cambio.id === noAsignada)).toBe(false);

          await actualizarSala(asignada);
          await esperarCambio(sesion.cambios, asignada, rol);
          expect(sesion.cambios.some((cambio) => cambio.id === asignada)).toBe(true);
        } else {
          await esperarCambio(sesion.cambios, noAsignada, rol);
        }
      } finally {
        await sesion.cerrar();
      }
    }
  },
);
