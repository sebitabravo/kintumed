// Copia texto al portapapeles con respaldo para contextos donde navigator.clipboard no está disponible.
export async function copiarAlPortapapeles(texto: string): Promise<boolean> {
  const limpio = texto.trim();
  if (!limpio) return false;

  if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(limpio);
      return true;
    } catch {
      // Sigue al respaldo con textarea temporal.
    }
  }

  if (typeof document === "undefined" || !document.body) return false;
  const campo = document.createElement("textarea");
  campo.value = limpio;
  campo.setAttribute("readonly", "");
  campo.style.position = "fixed";
  campo.style.opacity = "0";
  campo.style.pointerEvents = "none";
  document.body.appendChild(campo);
  campo.select();
  const docHeredado: { execCommand?: (comando: string) => boolean } = document;
  try {
    return typeof docHeredado.execCommand === "function" && docHeredado.execCommand("copy");
  } catch {
    return false;
  } finally {
    campo.remove();
  }
}
