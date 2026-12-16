const ORIGENES_PRODUCCION = ["https://kintumed.sbravo.app", "https://kintumed.vercel.app"];

export function origenSmoke(valor = "http://127.0.0.1:4331"): string {
  const produccion = ORIGENES_PRODUCCION.find((origen) => valor === origen || valor === `${origen}/`);
  if (produccion) return produccion;

  const local = valor.match(/^http:\/\/127\.0\.0\.1:(\d{1,5})\/?$/);
  if (local) {
    const puerto = Number(local[1]);
    if (puerto > 0 && puerto <= 65535) return `http://127.0.0.1:${puerto}`;
  }

  throw new Error("SMOKE_URL debe apuntar al alias de producción de Kintumed o al servidor en 127.0.0.1.");
}
