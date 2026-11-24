import { COMPONENTES, type Componente, type ResultadoSonda } from "./dominio";

const MINUTO_MS = 60_000;

type PuertosMuestreo = {
  ahora: number;
  recientes: (desdeExclusivo: number, hasta: number) => Promise<readonly Componente[]>;
  medirSonda: (componente: Componente) => Promise<ResultadoSonda>;
  guardar: (componente: Componente, resultado: ResultadoSonda) => Promise<void>;
};

export async function muestrearSiCorresponde({
  ahora, recientes, medirSonda, guardar,
}: PuertosMuestreo): Promise<void> {
  const yaMedidos = await recientes(ahora - MINUTO_MS, ahora);
  const resultados = await Promise.allSettled(COMPONENTES.filter((c) => !yaMedidos.includes(c))
    .map(async (componente) => guardar(componente, await medirSonda(componente))));
  for (const resultado of resultados) {
    if (resultado.status === "rejected") throw resultado.reason;
  }
}
