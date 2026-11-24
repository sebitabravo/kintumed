# Baseline de seguridad con OWASP ZAP

Prueba del plan del Informe 2. **No ejecutar contra producción**, servicios externos ni con datos reales.
Usa un stack local aislado, con un contexto de Docker local y datos sintéticos. El script solo acepta una URL
HTTP(S) de `127.0.0.1` o `localhost`, sin credenciales, consulta ni fragmento.

## Cómo correrlo

1. Instala e inicia Docker. El runner devuelve un código distinto de cero si falta Docker o no hay acceso al daemon.
2. Arranca el servidor local con el procedimiento del [README](../README.md#entorno-local). Revisa que la ruta
   pública que quieres medir responda y no redirija fuera del entorno local.
3. Desde la raíz del repo, ejecuta `pnpm test:zap` (equivale a `pnpm test:zap http://127.0.0.1:4321`).
   Puedes indicar otro puerto o ruta local, por ejemplo `pnpm test:zap http://127.0.0.1:4321/login`.
   Usa `pnpm test:zap --help` para ver el uso sin ejecutar Docker.

El contenedor usa `host.docker.internal` para llegar al host. En Docker Engine nativo de Linux se configura
ese nombre con `host-gateway`; si el servidor solo escucha en loopback, inicia Astro con `--host` en una
interfaz alcanzable desde Docker y aislada de redes externas. La imagen `ghcr.io/zaproxy/zap-stable` se obtiene
si no está disponible localmente; no se instala con pnpm.

## Alcance y límites

- La araña recorre por tiempo limitado las rutas públicas a las que llega desde la URL indicada, sin enviar
  formularios. Las reglas pasivas inspeccionan solicitudes y respuestas observadas, por ejemplo cabeceras
  de seguridad ausentes, atributos de cookies o detalles expuestos en las respuestas.
- No ejecuta un escaneo activo ni inicia sesión. No acredita cobertura completa de rutas, API, flujos de negocio
  ni permisos por rol; tampoco verifica RLS ni sustituye una auditoría de seguridad o una revisión manual.
- El gate falla ante alertas de riesgo medio o alto, fallos de ejecución o reportes incompletos. Las alertas
  bajas e informativas se conservan en el reporte, pero por sí solas no hacen fallar la prueba.

## Cierre de fase

Corre el baseline en el entorno local sintético del candidato y registra fecha, commit, rutas cubiertas, imagen
(digest si está disponible), código de salida y resultados. Los archivos `report.html` y `report.json` quedan
por corrida en `zap-report/` (ignorado por Git); no subas artefactos que puedan contener cabeceras o datos sensibles.

Triagea las alertas bajas e informativas; corrige o justifica con evidencia las medias y altas y repite la prueba.
No des por cumplido el gate con un reporte fallido, faltante o sin páginas rastreadas. Un baseline aprobado
solo indica que no se observaron alertas medias ni altas en el tráfico cubierto; conserva las pruebas de
roles y RLS y la revisión manual como evidencia separada.
