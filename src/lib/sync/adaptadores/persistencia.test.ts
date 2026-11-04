import { describe, expect, it, vi } from "vitest";
import * as persistencia from "./persistencia";

type FuncionPersistencia = (nav?: Navigator) => Promise<boolean>;

const obtenerSolicitarPersistencia = (): FuncionPersistencia => {
  const solicitarPersistencia = (
    persistencia as unknown as { solicitarPersistencia?: FuncionPersistencia }
  ).solicitarPersistencia;
  expect(solicitarPersistencia).toBeTypeOf("function");
  return solicitarPersistencia!;
};

describe("solicitarPersistencia", () => {
  it("devuelve true cuando el navegador concede persistencia", async () => {
    const solicitarPersistencia = obtenerSolicitarPersistencia();
    const persist = vi.fn().mockResolvedValue(true);
    const nav = { storage: { persist } } as unknown as Navigator;

    await expect(solicitarPersistencia(nav)).resolves.toBe(true);
    expect(persist).toHaveBeenCalledOnce();
  });

  it("devuelve false cuando el navegador no ofrece persistencia", async () => {
    const solicitarPersistencia = obtenerSolicitarPersistencia();
    const nav = { storage: {} } as unknown as Navigator;

    await expect(solicitarPersistencia(nav)).resolves.toBe(false);
  });

  it("devuelve false cuando la solicitud de persistencia falla", async () => {
    const solicitarPersistencia = obtenerSolicitarPersistencia();
    const persist = vi.fn().mockRejectedValue(new Error("storage denied"));
    const nav = { storage: { persist } } as unknown as Navigator;

    await expect(solicitarPersistencia(nav)).resolves.toBe(false);
    expect(persist).toHaveBeenCalledOnce();
  });
});
