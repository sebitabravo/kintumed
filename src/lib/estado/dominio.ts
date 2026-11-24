export const COMPONENTES = ["base", "auth"] as const;
export type Componente = typeof COMPONENTES[number];
export type Estado = "operativo" | "degradado" | "interrupcion" | "sin_datos";
export type ResultadoSonda = { ok: boolean; latenciaMs: number };
export type Muestra = ResultadoSonda & { componente: Componente; medidoEn: number };

const DIA_MS = 86_400_000;
export const DIAS_HISTORIAL = 30;

export type Interrupcion = { inicio: number; fin: number | null; duracionMs: number; componentes: Componente[] };

type Dia = { inicio: number; exitosas: number; total: number; porcentaje: number | null; estado: Estado };

export function inicioHistorial(ahora: number): number {
  return Math.floor(ahora / DIA_MS) * DIA_MS - (DIAS_HISTORIAL - 1) * DIA_MS;
}

function ordenar(muestras: readonly Muestra[], componente: Componente): Muestra[] {
  return muestras.filter((m) => m.componente === componente).sort((a, b) => a.medidoEn - b.medidoEn);
}

export function estadoComponente(muestras: readonly Muestra[], componente: Componente): Estado {
  const ordenadas = ordenar(muestras, componente);
  const ultima = ordenadas.at(-1);
  const anterior = ordenadas.at(-2);
  if (!ultima) return "sin_datos";
  if (ultima.ok) return "operativo";
  return anterior?.ok === false ? "interrupcion" : "degradado";
}

export function estadoGeneral(muestras: readonly Muestra[]): Estado {
  const estados = COMPONENTES.map((componente) => estadoComponente(muestras, componente));
  if (estados.includes("interrupcion")) return "interrupcion";
  if (estados.every((estado) => estado === "sin_datos")) return "sin_datos";
  return estados.every((estado) => estado === "operativo") ? "operativo" : "degradado";
}

function enHistorial(muestras: readonly Muestra[], ahora: number): Muestra[] {
  const desde = inicioHistorial(ahora);
  return muestras.filter(({ medidoEn }) => medidoEn >= desde && medidoEn <= ahora);
}

function interrupcionesComponente(
  ordenadas: readonly Muestra[], componente: Componente, ahora: number,
): Interrupcion[] {
  const cortes: Interrupcion[] = [];
  let inicio = 0;
  let fallos = 0;
  for (const { ok, medidoEn } of ordenadas) {
    if (!ok) {
      if (fallos++ === 0) inicio = medidoEn;
    } else {
      if (fallos >= 2) cortes.push({ inicio, fin: medidoEn, duracionMs: medidoEn - inicio, componentes: [componente] });
      fallos = 0;
    }
  }
  if (fallos >= 2) cortes.push({ inicio, fin: null, duracionMs: ahora - inicio, componentes: [componente] });
  return cortes;
}

export function interrupciones(muestras: readonly Muestra[], ahora: number): Interrupcion[] {
  const historial = enHistorial(muestras, ahora);
  const cortes = COMPONENTES.flatMap((c) => interrupcionesComponente(ordenar(historial, c), c, ahora))
    .sort((a, b) => a.inicio - b.inicio);
  const agrupados: Interrupcion[] = [];
  for (const corte of cortes) {
    const anterior = agrupados.at(-1);
    if (!anterior || (anterior.fin !== null && corte.inicio >= anterior.fin)) {
      agrupados.push(corte);
      continue;
    }
    anterior.fin = anterior.fin === null || corte.fin === null ? null : Math.max(anterior.fin, corte.fin);
    anterior.duracionMs = (anterior.fin ?? ahora) - anterior.inicio;
    anterior.componentes = COMPONENTES.filter((c) => anterior.componentes.includes(c) || corte.componentes.includes(c));
  }
  return agrupados.reverse();
}

export function disponibilidadDiaria(muestras: readonly Muestra[], componente: Componente, ahora: number): Dia[] {
  const inicio = inicioHistorial(ahora);
  const ordenadas = ordenar(enHistorial(muestras, ahora), componente);
  const cortes = interrupcionesComponente(ordenadas, componente, ahora);
  const dias = Array.from({ length: DIAS_HISTORIAL }, (_, i) => ({
    inicio: inicio + i * DIA_MS, exitosas: 0, total: 0,
  }));
  for (const { medidoEn, ok } of ordenadas) {
    const dia = dias[Math.floor((medidoEn - inicio) / DIA_MS)];
    if (dia) {
      dia.total++;
      if (ok) dia.exitosas++;
    }
  }
  return dias.map((dia) => {
    if (!dia.total) return { ...dia, porcentaje: null, estado: "sin_datos" };
    const huboCorte = cortes.some((c) => c.inicio < dia.inicio + DIA_MS && (c.fin === null || c.fin > dia.inicio));
    const estado = huboCorte ? "interrupcion" : dia.exitosas === dia.total ? "operativo" : "degradado";
    return { ...dia, porcentaje: 100 * dia.exitosas / dia.total, estado };
  });
}

export function latenciaP95(muestras: readonly Muestra[], componente: Componente, ahora: number): number | null {
  const latencias = muestras
    .filter((m) => m.componente === componente && m.medidoEn >= ahora - DIA_MS && m.medidoEn <= ahora)
    .map((m) => m.latenciaMs).sort((a, b) => a - b);
  return latencias[Math.ceil(latencias.length * 0.95) - 1] ?? null;
}
