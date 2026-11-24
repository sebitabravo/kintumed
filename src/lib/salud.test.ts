import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { checkHealth } from "./salud";

describe("checkHealth (KIN-030)", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("libera los temporizadores cuando responden ambos componentes", async () => {
    const healthy = vi.fn().mockResolvedValue(true);

    await expect(checkHealth({ base: healthy, auth: healthy })).resolves.toEqual({
      estado: "ok",
      componentes: { base: "ok", auth: "ok" },
    });
    expect(vi.getTimerCount()).toBe(0);
  });

  it("comprueba ambos componentes en paralelo y corta las esperas a los 1500 ms", async () => {
    const slow = vi.fn<(signal: AbortSignal) => Promise<boolean>>(() => new Promise<boolean>(() => {}));
    const result = checkHealth({ base: slow, auth: slow });

    expect(slow).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1500);

    await expect(result).resolves.toEqual({
      estado: "degradado",
      componentes: { base: "degradado", auth: "degradado" },
    });
    expect(slow.mock.calls.map(([signal]) => signal.aborted)).toEqual([true, true]);
    expect(vi.getTimerCount()).toBe(0);
  });
});
