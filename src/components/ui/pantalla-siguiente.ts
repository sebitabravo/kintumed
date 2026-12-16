// Títulos que ya se conocen al tocar un enlace: la silueta los muestra sin esperar al servidor.
// pantalla-siguiente.test.ts comprueba que coincidan con el título real de cada página.
export const TITULO_PANTALLA: Readonly<Record<string, string>> = {
  "/pwa/atenciones": "Atenciones asignadas",
  "/cuenta": "Mi cuenta",
  "/cuenta/mfa": "Verificación en dos pasos",
  "/consola/solicitudes": "Bandeja de solicitudes",
  "/consola/solicitudes/nueva": "Nueva solicitud de traslado",
  "/consola/cama": "Gestión de cama",
  "/consola/indicadores": "Indicadores de gestión (KPI)",
  "/consola/exportacion": "Exportación estadística",
  "/admin": "Administración",
  "/admin/usuarios": "Usuarios",
  "/admin/auditoria": "Auditoría de accesos",
  "/admin/catalogos": "Catálogos",
};

const TITULO_DETALLE: readonly [RegExp, string][] = [
  [/^\/consola\/solicitudes\/[^/]+$/, "Detalle de solicitud"],
  [/^\/consola\/cama\/[^/]+$/, "Detalle de gestión de cama"],
  [/^\/consola\/historial\/[^/]+$/, "Historial de la solicitud"],
];

export function tituloPantalla(pathname: string, numeroFat?: string | null): string | null {
  const ruta = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  if (Object.hasOwn(TITULO_PANTALLA, ruta)) return TITULO_PANTALLA[ruta]!;
  if (/^\/pwa\/atenciones\/[^/]+$/.test(ruta)) return numeroFat?.trim() ? `FAT ${numeroFat.trim()}` : null;
  return TITULO_DETALLE.find(([patron]) => patron.test(ruta))?.[1] ?? null;
}
