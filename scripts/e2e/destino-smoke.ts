export function origenSmoke(valor = "http://127.0.0.1:4331"): string {
  if (/^https:\/\/kintumed\.vercel\.app\/?$/.test(valor)) return "https://kintumed.vercel.app";

  const local = valor.match(/^http:\/\/127\.0\.0\.1:(\d{1,5})\/?$/);
  if (local) {
    const puerto = Number(local[1]);
    if (puerto > 0 && puerto <= 65535) return `http://127.0.0.1:${puerto}`;
  }

  throw new Error("SMOKE_URL debe apuntar al alias de producción de Kintumed o al servidor en 127.0.0.1.");
}
