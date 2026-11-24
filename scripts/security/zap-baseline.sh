#!/usr/bin/env bash
set -euo pipefail

usage='Uso: pnpm test:zap [--permitir-remoto] [URL; por defecto http://127.0.0.1:4321].
La URL debe responder HTTP 200 sin redirecciones (por ejemplo, http://127.0.0.1:4321/login).
Solo loopback por defecto. Para staging: --permitir-remoto o ZAP_ALLOW_REMOTE=1, HTTPS y ZAP_HOSTS_PERMITIDOS.
Nunca ejecutar contra producción.'
if [[ $# -eq 1 && ( $1 == --help || $1 == -h ) ]]; then
  printf '%s\n' "$usage"
  exit 0
fi

allow_remote=${ZAP_ALLOW_REMOTE:-0}
input=''
while [[ $# -gt 0 ]]; do
  case $1 in
    --permitir-remoto) allow_remote=1 ;;
    -*|'') printf '%s\n' "$usage" >&2; exit 3 ;;
    *)
      if [[ -n $input ]]; then
        printf '%s\n' "$usage" >&2
        exit 3
      fi
      input=$1
      ;;
  esac
  shift
done

# La interpolación y los anclajes con $ pertenecen al código JavaScript, no a Bash.
# shellcheck disable=SC2016
target=$(node --input-type=module -e '
const [, input, allowRemote] = process.argv;
const url = URL.parse(input);
const authority = /^https?:\/\/([a-z0-9.-]+)(?=(?::\d+)?(?:\/|$))/i.exec(input);

function reject(message) {
  console.error(`ZAP: ${message}`);
  process.exit(3);
}

if (!url || !authority || /[\\\s\p{Cc}?#]/u.test(input)) {
  reject("usa una URL HTTP(S) sin credenciales, consulta ni fragmento.");
}
// No basta con que el parser normalice una autoridad alternativa a loopback.
const host = url.hostname;
if (authority[1].toLowerCase() !== host || host.endsWith(".")) {
  reject("usa un hostname literal sin alias de loopback ni punto final.");
}
if (host !== "localhost" && host !== "127.0.0.1") {
  if (allowRemote !== "1") {
    reject("destino remoto no permitido. Usa --permitir-remoto o ZAP_ALLOW_REMOTE=1 solo para staging.");
  }
  if (url.protocol !== "https:") reject("el destino remoto debe usar HTTPS.");
  if (host === "kintumed.vercel.app" || /(?:^|[.-])prod(?:uction)?(?:[.-]|$)/.test(host)
      || (host.includes("kintumed") && !host.endsWith(".vercel.app"))) {
    reject("destino de producción no permitido.");
  }
  const allowed = (process.env.ZAP_HOSTS_PERMITIDOS ?? "").split(",").map((entry) => entry.trim().toLowerCase());
  const dnsName = /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z][a-z0-9-]*[a-z0-9]$/;
  if (!dnsName.test(host) || !allowed.includes(host)) {
    reject("el host remoto no está autorizado en ZAP_HOSTS_PERMITIDOS.");
  }
}
console.log(url.href);
' -- "${input:-http://127.0.0.1:4321}" "$allow_remote")
if ! command -v docker >/dev/null 2>&1; then
  printf '%s\n' 'ZAP: Docker no está instalado o no está en PATH.' >&2
  exit 3
fi
if ! engine_platform=$(docker info --format '{{.OSType}}:{{.OperatingSystem}}' 2>/dev/null); then
  printf '%s\n' 'ZAP: inicia Docker y verifica el acceso al daemon antes de repetir.' >&2
  exit 3
fi

# Los motores de escritorio pueden anunciar OSType=linux aunque el daemon corra en una VM.
case $engine_platform in
  *:*OrbStack*|*:*Docker\ Desktop*|*:*Rancher\ Desktop*|*:*[Cc]olima*|windows:*) network=bridge ;;
  linux:*) network=host ;;
  *)
    printf 'ZAP: plataforma del daemon no compatible: %s\n' "$engine_platform" >&2
    exit 3
    ;;
esac

if [[ $network == bridge && $target =~ ^(https?://)(localhost|127\.0\.0\.1)([:/].*)$ ]]; then
  target=${BASH_REMATCH[1]}host.docker.internal${BASH_REMATCH[3]}
fi

# Docker Hub evita el error de acceso anónimo observado en GHCR.
zap_image=${ZAP_IMAGE:-zaproxy/zap-stable}
if ! http_status=$(docker run --rm --network "$network" --entrypoint curl -- "$zap_image" \
  -q --noproxy '*' --globoff --silent --show-error --connect-timeout 5 --max-time 10 \
  --output /dev/null --write-out '%{http_code}' -- "$target"); then
  printf '%s\n' 'ZAP: sin respuesta desde el contenedor; el escaneo no tendría valor.' >&2
  exit 3
fi
if [[ $http_status != 200 ]]; then
  printf 'ZAP: objetivo devolvió HTTP %s desde el contenedor (red %s); se requiere HTTP 200.\n' \
    "$http_status" "$network" >&2
  exit 3
fi

script_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)
umask 077
mkdir -p zap-report
report_dir=$(mktemp -d "$(pwd -P)/zap-report/baseline-XXXXXXXX")
# El usuario de la imagen puede tener otro UID; solo se abre el subdirectorio de esta corrida, no su padre.
chmod 0777 "$report_dir"

printf 'ZAP: precondición HTTP %s (red %s). Solo datos sintéticos. Reportes: %s\n' \
  "$http_status" "$network" "$report_dir"
status=0
# Los reportes de alertas no garantizan que incluyan los estados HTTP de las páginas sin alertas.
docker run --rm -i --network "$network" -v "$report_dir:/zap/wrk:rw" \
  -e "ZAP_BASELINE_TARGET=$target" --entrypoint sh -- "$zap_image" \
  -c 'cat >/tmp/zap-http-status.py && exec zap-baseline.py "$@"' zap-baseline \
  --autooff --hook /tmp/zap-http-status.py -t "$target" -r report.html -J report.json \
  -z '-host 127.0.0.1 -config spider.processForm=false -config spider.postForm=false' <<'PY' || status=$?
import os
from itertools import count
from pathlib import Path
from urllib.parse import urlsplit


def zap_pre_shutdown(zap):
    target = urlsplit(os.environ["ZAP_BASELINE_TARGET"])
    default_port = 443 if target.scheme == "https" else 80
    port = f":{target.port}" if target.port not in (None, default_port) else ""
    origin = f"{target.scheme}://{target.hostname}{port}/"
    statuses = set()
    page_size = 100
    for start in count(0, page_size):
        messages = zap.core.messages(baseurl=origin, start=start, count=page_size)
        for message in messages:
            status_line = message["responseHeader"].partition("\n")[0].split()
            if len(status_line) >= 2 and status_line[0].startswith("HTTP/") and status_line[1].isdigit():
                statuses.add(int(status_line[1]))
        if len(messages) < page_size:
            break
    Path("/zap/wrk/http-status.txt").write_text("".join(f"{code}\n" for code in sorted(statuses)), encoding="ascii")
PY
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
if [[ ! -s $report_dir/http-status.txt ]] || ! grep -qx '200' "$report_dir/http-status.txt"; then
  printf '%s\n' 'ZAP: reporte inválido; ZAP no registró ninguna URL del objetivo con respuesta HTTP 200.' >&2
  exit 3
fi
node "$script_dir/zap-report.mjs" < "$report_dir/report.json"
