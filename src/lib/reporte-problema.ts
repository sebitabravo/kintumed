const VERSION_PILOTO = "v1.0.0";

const DISPOSITIVOS = [
  [/Android/i, "Android"], [/iPhone|iPad|iPod/i, "iOS"], [/CrOS/i, "ChromeOS"],
  [/Windows/i, "Windows"], [/Macintosh/i, "Mac"], [/Linux/i, "Linux"],
] as const;

const NAVEGADORES = [
  [/Edg(?:A|iOS)?\//i, "Edge"], [/OPR\//i, "Opera"], [/SamsungBrowser\//i, "Samsung Internet"],
  [/Firefox\/|FxiOS\//i, "Firefox"], [/Chrome\/|CriOS\//i, "Chrome"], [/Safari\//i, "Safari"],
] as const;

interface ContextoReporte {
  ruta: string;
  agente: string;
  momento: Date;
  idPeticion?: string;
}

export function prepararReporteProblema({ ruta, agente, momento, idPeticion }: ContextoReporte): string {
  const dispositivo = DISPOSITIVOS.find(([patron]) => patron.test(agente))?.[1] ?? "Sin identificar";
  const navegador = NAVEGADORES.find(([patron]) => patron.test(agente))?.[1] ?? "Sin identificar";
  const datos = [
    `Versión: ${VERSION_PILOTO}`,
    `Dispositivo: ${dispositivo}`,
    `Navegador: ${navegador}`,
    `Ruta: ${ruta}`,
    `Hora UTC: ${momento.toISOString()}`,
  ];
  if (idPeticion && /^[0-9a-f]{12}$/.test(idPeticion)) datos.push(`Código de esta página: ${idPeticion}`);
  return datos.join("\n");
}
