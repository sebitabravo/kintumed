import pg from "pg";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { randomUUID } = vi.hoisted(() => ({ randomUUID: vi.fn() }));
vi.mock("node:crypto", () => ({ randomUUID }));

import { asegurarUsuarioSintetico } from "../tests/e2e/_sesion";

describe("asegurarUsuarioSintetico", () => {
  const usuariosAuth = new Map<string, { id: string; password: string }>();
  const usuariosPublicos = new Map<string, { rol: string; activo: boolean }>();
  const metodosAdmin: string[] = [];
  let secuencia = 0;

  beforeEach(() => {
    usuariosAuth.clear();
    usuariosPublicos.clear();
    metodosAdmin.length = 0;
    secuencia = 0;
    randomUUID.mockImplementation(() => `fixture-${++secuencia}`);

    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
        const metodo = init?.method ?? "GET";
        metodosAdmin.push(metodo);
        const cuerpo = JSON.parse(String(init?.body ?? "{}")) as {
          email?: string;
          password?: string;
        };

        if (metodo === "POST") {
          const id = `auth-${usuariosAuth.size + 1}`;
          usuariosAuth.set(cuerpo.email ?? "", { id, password: cuerpo.password ?? "" });
          return new Response(JSON.stringify({ id }), { status: 201 });
        }

        if (metodo === "PUT") {
          const id = String(url).split("/").at(-1) ?? "";
          const entrada = [...usuariosAuth.entries()].find(([, user]) => user.id === id);
          if (entrada) usuariosAuth.set(entrada[0], { ...entrada[1], password: cuerpo.password ?? "" });
          return new Response("{}", { status: 200 });
        }

        throw new Error(`Unexpected admin method: ${metodo}`);
      }),
    );
  });

  afterEach(() => vi.unstubAllGlobals());

  it("uses an isolated email on repeated calls without changing the first synthetic account", async () => {
    const db = {
      query: vi.fn(async (sql: string, values: unknown[] = []) => {
        if (sql.includes("SELECT id FROM auth.users")) {
          const account = usuariosAuth.get(String(values[0]));
          return { rows: account ? [{ id: account.id }] : [], rowCount: account ? 1 : 0 };
        }

        if (sql.includes("INSERT INTO public.usuario")) {
          const [id, rol] = values as [string, string];
          usuariosPublicos.set(id, { rol, activo: true });
          return { rows: [], rowCount: 1 };
        }

        throw new Error(`Unexpected SQL: ${sql}`);
      }),
    } as unknown as pg.Client;

    const correoBase = "operadora.repeat.e2e@kintumed.local";
    const primera = await asegurarUsuarioSintetico(db, {
      correo: correoBase,
      rol: "operadora",
      nombre: "Operadora sintética",
      cargo: "Prueba",
    });
    const correoPrimero = primera.correo;
    const cuentaPrimeraAntes = {
      auth: usuariosAuth.get(correoPrimero ?? ""),
      usuario: usuariosPublicos.get(primera.id),
    };

    const segunda = await asegurarUsuarioSintetico(
      db,
      { correo: correoBase, rol: "admin", nombre: "Administrador sintético", cargo: "Prueba" },
      { sinSegundoFactor: true },
    );

    expect(usuariosAuth.get(correoPrimero)).toEqual(cuentaPrimeraAntes.auth);
    expect(usuariosPublicos.get(primera.id)).toEqual(cuentaPrimeraAntes.usuario);
    expect(segunda.correo).not.toBe(correoPrimero);
    expect(metodosAdmin).not.toContain("PUT");
  });
});
