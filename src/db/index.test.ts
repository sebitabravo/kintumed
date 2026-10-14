import { afterEach, describe, expect, it, vi } from "vitest";
import { db } from "./index";
import { rol } from "./schema";

// Drizzle envuelve el error del transporte: el mensaje útil viaja en `cause`.
const causaDeConsulta = async (): Promise<string | undefined> => {
  try {
    await db.select().from(rol);
  } catch (error) {
    return (error as { cause?: Error }).cause?.message;
  }
  return undefined;
};

describe("cliente de base de datos sin transporte", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("falla con un mensaje claro cuando falta DATABASE_URL", async () => {
    vi.stubEnv("DATABASE_URL", "");
    expect(await causaDeConsulta()).toContain("DATABASE_URL ausente");
  });

  it("avisa que el transporte está pendiente cuando DATABASE_URL existe", async () => {
    vi.stubEnv("DATABASE_URL", "postgresql://<usuario>@localhost:6543/postgres");
    expect(await causaDeConsulta()).toContain("transporte postgres pendiente");
  });
});
