type Control = { disabled: boolean };

// Tras hidratar, Preact no reescribe `disabled` si el vnode no cambió. Un soft reload puede
// haber restaurado el control habilitado: se vuelve a aplicar sobre el DOM ya montado.
export function deshabilitarControles(controles: Iterable<Control>): void {
  for (const control of controles) control.disabled = true;
}

export function reforzarFormularioBloqueado(id: string): void {
  if (typeof document === "undefined") return;
  const formulario = document.getElementById(id);
  if (!formulario) return;
  const controles = formulario.querySelectorAll<
    HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement | HTMLButtonElement
  >("input, select, textarea, button");
  deshabilitarControles(controles);
}
