import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ESPERA_AVISO_MS,
  ESPERA_INACTIVIDAD_MS,
  avanzarInactividad,
  crearTemporizadorInactividad,
  iniciarInactividad,
  proximaEvaluacionMs,
  registrarActividadExterna,
  registrarActividadLocal,
  segundosRestantesAviso,
  seguirConectado,
} from "./inactividad";

const INICIO = Date.parse("2026-12-05T12:00:00Z");
const MINUTO = 60_000;

describe("reloj de inactividad (funciones puras)", () => {
  it("pasa a aviso exactamente cuando se cumplen 30 min sin actividad", () => {
    const activa = iniciarInactividad(INICIO);
    expect(avanzarInactividad(activa, INICIO + ESPERA_INACTIVIDAD_MS - 1)).toEqual(activa);
    expect(avanzarInactividad(activa, INICIO + ESPERA_INACTIVIDAD_MS)).toEqual({
      fase: "aviso",
      avisoDesdeMs: INICIO + ESPERA_INACTIVIDAD_MS,
    });
  });

  it("la actividad local de esta pestaña reinicia la espera", () => {
    const estado = registrarActividadLocal(iniciarInactividad(INICIO), INICIO + 20 * MINUTO);
    expect(avanzarInactividad(estado, INICIO + 30 * MINUTO).fase).toBe("activa");
    expect(avanzarInactividad(estado, INICIO + 50 * MINUTO).fase).toBe("aviso");
  });

  it("la actividad local no cierra el aviso: solo el botón o Esc lo hacen", () => {
    const aviso = avanzarInactividad(iniciarInactividad(INICIO), INICIO + ESPERA_INACTIVIDAD_MS);
    expect(registrarActividadLocal(aviso, INICIO + ESPERA_INACTIVIDAD_MS + 10_000)).toBe(aviso);
  });

  it("la actividad de otra pestaña posterior al inicio del aviso lo cancela", () => {
    const aviso = avanzarInactividad(iniciarInactividad(INICIO), INICIO + ESPERA_INACTIVIDAD_MS);
    const marca = INICIO + ESPERA_INACTIVIDAD_MS + 5_000;
    expect(registrarActividadExterna(aviso, marca)).toEqual({ fase: "activa", ultimaActividadMs: marca });
  });

  it("la actividad de otra pestaña anterior al aviso no lo cancela", () => {
    const aviso = avanzarInactividad(iniciarInactividad(INICIO), INICIO + ESPERA_INACTIVIDAD_MS);
    expect(registrarActividadExterna(aviso, INICIO + 29 * MINUTO)).toBe(aviso);
  });

  it("la actividad externa en fase activa mueve la fecha límite", () => {
    const estado = registrarActividadExterna(iniciarInactividad(INICIO), INICIO + 25 * MINUTO);
    expect(avanzarInactividad(estado, INICIO + 30 * MINUTO).fase).toBe("activa");
    expect(avanzarInactividad(estado, INICIO + 55 * MINUTO).fase).toBe("aviso");
  });

  it("el aviso vence a los 60 s exactos y no antes", () => {
    const aviso = avanzarInactividad(iniciarInactividad(INICIO), INICIO + ESPERA_INACTIVIDAD_MS);
    const desde = aviso.fase === "aviso" ? aviso.avisoDesdeMs : Number.NaN;
    expect(avanzarInactividad(aviso, desde + ESPERA_AVISO_MS - 1).fase).toBe("aviso");
    expect(avanzarInactividad(aviso, desde + ESPERA_AVISO_MS)).toEqual({ fase: "vencida" });
  });

  it("tras un despertar tardío el aviso empieza al despertar y no con la espera ya cumplida", () => {
    const tresHoras = INICIO + 3 * 60 * MINUTO;
    expect(avanzarInactividad(iniciarInactividad(INICIO), tresHoras)).toEqual({
      fase: "aviso",
      avisoDesdeMs: tresHoras,
    });
  });

  it("seguir conectado reinicia la espera desde el momento del clic", () => {
    const aviso = avanzarInactividad(iniciarInactividad(INICIO), INICIO + ESPERA_INACTIVIDAD_MS);
    const clic = INICIO + ESPERA_INACTIVIDAD_MS + 20_000;
    expect(seguirConectado(aviso, clic)).toEqual({ fase: "activa", ultimaActividadMs: clic });
  });

  it("vencida es terminal: ninguna entrada la reabre", () => {
    const vencida = { fase: "vencida" as const };
    expect(avanzarInactividad(vencida, INICIO + 10 * MINUTO)).toBe(vencida);
    expect(registrarActividadExterna(vencida, INICIO)).toBe(vencida);
    expect(seguirConectado(vencida, INICIO)).toBe(vencida);
  });

  it("la cuenta regresiva baja de 60 a 0 y no pasa de cero", () => {
    const aviso = avanzarInactividad(iniciarInactividad(INICIO), INICIO + ESPERA_INACTIVIDAD_MS);
    const desde = INICIO + ESPERA_INACTIVIDAD_MS;
    expect(segundosRestantesAviso(aviso, desde)).toBe(60);
    expect(segundosRestantesAviso(aviso, desde + 1_500)).toBe(59);
    expect(segundosRestantesAviso(aviso, desde + 61_000)).toBe(0);
    expect(segundosRestantesAviso(iniciarInactividad(INICIO), INICIO)).toBe(0);
  });

  it("la próxima evaluación en fase activa es el límite de inactividad", () => {
    expect(proximaEvaluacionMs(iniciarInactividad(INICIO), INICIO + 10 * MINUTO)).toBe(20 * MINUTO);
    expect(proximaEvaluacionMs({ fase: "vencida" }, INICIO)).toBeNull();
  });
});

describe("temporizador de inactividad (reloj falso)", () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: INICIO });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("avisa a los 30 min y cierra la sesión 60 s después, sin más timers pendientes", () => {
    const alCambiar = vi.fn();
    const alVencer = vi.fn();
    crearTemporizadorInactividad({ alCambiar, alVencer });

    vi.advanceTimersByTime(ESPERA_INACTIVIDAD_MS - 1);
    expect(alCambiar).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);
    expect(alCambiar).toHaveBeenLastCalledWith({ fase: "aviso", avisoDesdeMs: INICIO + ESPERA_INACTIVIDAD_MS });
    expect(alVencer).not.toHaveBeenCalled();

    vi.advanceTimersByTime(ESPERA_AVISO_MS);
    expect(alVencer).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("actualiza la cuenta cada segundo mientras el aviso está abierto", () => {
    const alCambiar = vi.fn();
    crearTemporizadorInactividad({ alCambiar, alVencer: vi.fn() });
    vi.advanceTimersByTime(ESPERA_INACTIVIDAD_MS);
    alCambiar.mockClear();

    vi.advanceTimersByTime(3_000);
    expect(alCambiar).toHaveBeenCalledTimes(3);
  });

  it("la actividad local de esta pestaña retrasa el aviso", () => {
    const alCambiar = vi.fn();
    const temporizador = crearTemporizadorInactividad({ alCambiar, alVencer: vi.fn() });

    vi.advanceTimersByTime(20 * MINUTO);
    temporizador.actividadLocal();
    vi.advanceTimersByTime(15 * MINUTO);
    expect(alCambiar.mock.calls.every(([estado]) => estado.fase === "activa")).toBe(true);

    vi.advanceTimersByTime(15 * MINUTO);
    expect(alCambiar).toHaveBeenLastCalledWith(expect.objectContaining({ fase: "aviso" }));
  });

  it("seguir conectado cierra el aviso y vuelve a contar 30 min", () => {
    const alCambiar = vi.fn();
    const alVencer = vi.fn();
    const temporizador = crearTemporizadorInactividad({ alCambiar, alVencer });
    vi.advanceTimersByTime(ESPERA_INACTIVIDAD_MS);

    temporizador.seguir();
    expect(alCambiar).toHaveBeenLastCalledWith({ fase: "activa", ultimaActividadMs: INICIO + ESPERA_INACTIVIDAD_MS });

    vi.advanceTimersByTime(ESPERA_INACTIVIDAD_MS + ESPERA_AVISO_MS);
    expect(alVencer).toHaveBeenCalledTimes(1);
  });

  it("la actividad de otra pestaña cancela el aviso abierto", () => {
    const alCambiar = vi.fn();
    const alVencer = vi.fn();
    const temporizador = crearTemporizadorInactividad({ alCambiar, alVencer });
    vi.advanceTimersByTime(ESPERA_INACTIVIDAD_MS + 5_000);

    temporizador.actividadExterna(Date.now());
    expect(alCambiar).toHaveBeenLastCalledWith(expect.objectContaining({ fase: "activa" }));

    vi.advanceTimersByTime(ESPERA_AVISO_MS);
    expect(alVencer).not.toHaveBeenCalled();
  });

  it("tras dormir la pestaña, reevaluar abre el aviso al instante en vez de esperar un timer atrasado", () => {
    const alCambiar = vi.fn();
    const alVencer = vi.fn();
    const temporizador = crearTemporizadorInactividad({ alCambiar, alVencer });

    vi.setSystemTime(INICIO + 2 * 60 * MINUTO);
    temporizador.reevaluar();

    expect(alCambiar).toHaveBeenLastCalledWith({
      fase: "aviso",
      avisoDesdeMs: INICIO + 2 * 60 * MINUTO,
    });
    expect(alVencer).not.toHaveBeenCalled();
  });

  it("detener cancela los timers y no vuelve a llamar a ningún callback", () => {
    const alCambiar = vi.fn();
    const alVencer = vi.fn();
    const temporizador = crearTemporizadorInactividad({ alCambiar, alVencer });

    temporizador.detener();
    vi.advanceTimersByTime(2 * 60 * MINUTO);
    expect(vi.getTimerCount()).toBe(0);
    expect(alCambiar).not.toHaveBeenCalled();
    expect(alVencer).not.toHaveBeenCalled();
  });
});
