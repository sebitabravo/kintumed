#!/usr/bin/env bash
set -euo pipefail

usage='Uso: pnpm test:zap [URL local; por defecto http://127.0.0.1:4321]. No ejecutar contra producción.'
if [[ $# -eq 1 && ( ${1-} == --help || ${1-} == -h ) ]]; then
  printf '%s\n' "$usage"
  exit 0
fi
if [[ $# -gt 1 ]]; then
  printf '%s\n' "$usage" >&2
  exit 3
fi
if ! command -v docker >/dev/null 2>&1; then
  printf '%s\n' 'ZAP: Docker no está instalado o no está en PATH.' >&2
  exit 3
fi
if ! engine_os=$(docker info --format '{{.OperatingSystem}}' 2>/dev/null); then
  printf '%s\n' 'ZAP: inicia Docker y verifica el acceso al daemon antes de repetir.' >&2
  exit 3
fi

target=$(node --input-type=module - "${1-http://127.0.0.1:4321}" <<'NODE'
const url = URL.parse(process.argv[2]);
if (!url || !["http:", "https:"].includes(url.protocol) || !["127.0.0.1", "localhost"].includes(url.hostname)
    || url.username || url.password || url.search || url.hash) {
  console.error("ZAP: usa una URL de loopback HTTP(S) sin credenciales, consulta ni fragmento. Nunca producción.");
  process.exit(3);
}
// Dentro del contenedor, loopback apunta al contenedor y no al servidor de Astro.
url.hostname = "host.docker.internal";
console.log(url.href);
NODE
)

network_args=()
if [[ $OSTYPE == linux* && $engine_os != 'Docker Desktop' ]]; then
  network_args+=(--add-host=host.docker.internal:host-gateway)
fi

script_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)
umask 077
mkdir -p zap-report
report_dir=$(mktemp -d "$(pwd -P)/zap-report/baseline-XXXXXXXX")
# El usuario de la imagen puede tener otro UID; solo se abre el subdirectorio de esta corrida, no su padre.
chmod 0777 "$report_dir"

printf 'ZAP: solo entorno local aislado con datos sintéticos. Reportes: %s\n' "$report_dir"
status=0
docker run --rm ${network_args[@]+"${network_args[@]}"} -v "$report_dir:/zap/wrk:rw" ghcr.io/zaproxy/zap-stable \
  zap-baseline.py -t "$target" -r report.html -J report.json \
  -z '-config spider.processForm=false -config spider.postForm=false' || status=$?
chmod 0700 "$report_dir"

# ZAP devuelve 2 por advertencias de cualquier riesgo; se aplica el umbral usando el JSON, no ese código.
if [[ $status -ne 0 && $status -ne 2 ]]; then
  printf 'ZAP: el contenedor terminó con código %s. Revisa el entorno y la salida del escaneo.\n' "$status" >&2
  exit "$status"
fi
if [[ ! -s $report_dir/report.html || ! -s $report_dir/report.json ]]; then
  printf '%s\n' 'ZAP: faltan reportes completos; no se considera una corrida aprobada.' >&2
  exit 3
fi
node "$script_dir/zap-report.mjs" < "$report_dir/report.json"
