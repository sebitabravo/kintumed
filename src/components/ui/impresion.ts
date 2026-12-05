// Impresión de registros (RF-21, D-122). El aviso no clínico viaja en BaseLayout y no se oculta aquí.
const SELECTOR_BOTON = "[data-imprimir]";
const SELECTOR_FECHA = "[data-fecha-impresion]";
// Un documento recibe los oyentes una sola vez, aunque el módulo se evalúe de nuevo.
const documentosActivos = new WeakSet<Document>();

// Misma zona que el resto de la consola: la hora impresa no depende del reloj del equipo que imprime.
export function formatearFechaImpresion(fecha: Date, zona = "America/Santiago"): string {
  return new Intl.DateTimeFormat("es-CL", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    // es-CL cambia a 12 horas según el ICU del entorno; el registro impreso usa 24 horas fijas.
    hourCycle: "h23",
    timeZone: zona,
  }).format(fecha);
}

// ClientRouter no vuelve a ejecutar los módulos: los oyentes de documento sobreviven a cada navegación.
export function activarImpresion(documento: Document, ventana: Window = window): void {
  if (documentosActivos.has(documento)) return;
  documentosActivos.add(documento);

  const actualizarPagina = () => {
    documento.querySelectorAll<HTMLButtonElement>(SELECTOR_BOTON).forEach((boton) => {
      boton.hidden = false;
    });
    const ahora = formatearFechaImpresion(new Date());
    documento.querySelectorAll(SELECTOR_FECHA).forEach((elemento) => {
      elemento.textContent = ahora;
    });
  };

  documento.addEventListener("click", (evento) => {
    const objetivo = evento.target;
    if (objetivo instanceof Element && objetivo.closest(SELECTOR_BOTON)) ventana.print();
  });
  documento.addEventListener("astro:page-load", actualizarPagina);
  ventana.addEventListener("beforeprint", actualizarPagina);
  actualizarPagina();
}
