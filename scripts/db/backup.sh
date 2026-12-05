#!/usr/bin/env bash
set -euo pipefail

fail() {
  printf 'Error: %s\n' "$*" >&2
  exit 1
}

require_source_url() {
  [[ -n ${DATABASE_URL:-} ]] || fail 'Falta DATABASE_URL.'
}

# libpq recibe los campos por entorno: ni la URL ni la contraseña se incluyen en argv.
run_pg() {
  node - "$@" 3<&0 <<'NODE'
const { spawnSync } = require('node:child_process');
const [side, command, ...args] = process.argv.slice(2);

function fail(message) {
  console.error(`Error: ${message}`);
  process.exit(1);
}

function connection(variable) {
  try {
    const url = new URL(process.env[variable]);
    const host = url.hostname.replace(/^\[|\]$/g, '').toLowerCase();
    const local = host === '127.0.0.1' || host === '::1' || (variable === 'DATABASE_URL' && host === 'localhost');
    const db = decodeURIComponent(url.pathname.slice(1));
    const user = decodeURIComponent(url.username);
    const password = decodeURIComponent(url.password);
    const sslmode = url.searchParams.get('sslmode') ?? (local ? 'prefer' : 'require');
    if (!['postgres:', 'postgresql:'].includes(url.protocol) || url.hash ||
        !(local || /^[a-z0-9.-]+$/.test(host)) || !/^[a-zA-Z0-9_-]{1,63}$/.test(db) ||
        !user || user.includes('\0') || password.includes('\0') || url.port === '0' ||
        [...url.searchParams.keys()].some(key => key !== 'sslmode') ||
        url.searchParams.getAll('sslmode').length > 1 ||
        !(local ? ['disable', 'prefer', 'require', 'verify-ca', 'verify-full'] :
                  ['require', 'verify-ca', 'verify-full']).includes(sslmode)) throw new Error();
    return { host, local, port: url.port || '5432', db, user, password, sslmode };
  } catch {
    fail(`${variable} no es una URL PostgreSQL admitida (host, usuario, nombre de base y sslmode opcional).`);
  }
}

const source = connection('DATABASE_URL');
const config = side === 'target' ? connection('RESTORE_DATABASE_URL') : source;
if (side === 'target' && (!config.local || !/^kintumed_restore_[a-z0-9_]+$/.test(config.db) ||
    config.db === source.db)) {
  fail('Destino rechazado: debe ser una base local kintumed_restore_* distinta del origen.');
}

const env = Object.fromEntries(Object.entries(process.env).filter(([key]) =>
  !key.startsWith('PG') && !['DATABASE_URL', 'RESTORE_DATABASE_URL'].includes(key)));
Object.assign(env, {
  PGHOST: config.host, PGPORT: config.port, PGDATABASE: config.db, PGUSER: config.user,
  PGPASSWORD: config.password, PGSSLMODE: config.sslmode, PGCONNECT_TIMEOUT: '10',
});
// --list solo lee el archivo; para restaurar, el nombre validado no contiene credenciales.
if (command === 'pg_restore' && !args.includes('--list')) args.unshift(`--dbname=${config.db}`);
// Node lee el programa por stdin; el cliente recibe la entrada original (la lista del restore).
const result = spawnSync(command, args, { env, stdio: [3, 'inherit', 'inherit'] });
if (result.error) fail(`No se pudo ejecutar ${command}: ${result.error.code}.`);
process.exit(result.status ?? 1);
NODE
}

sha256() {
  local output
  if command -v sha256sum >/dev/null; then
    output=$(sha256sum) || return
  else
    output=$(shasum -a 256) || return
  fi
  printf '%s\n' "${output%% *}"
}

backup_main() (
  if [[ ${1:-} == --help ]]; then
    printf 'Uso: DATABASE_URL exportada; %s [--encrypt] <directorio-de-respaldos-existente>\n' "$0"
    printf 'Con --encrypt, configure KIN_BACKUP_AGE_RECIPIENT con la clave pública age.\n'
    return
  fi
  require_source_url
  local encrypted=false recipient
  if [[ ${1:-} == --encrypt ]]; then
    encrypted=true
    shift
    recipient=${KIN_BACKUP_AGE_RECIPIENT:-}
    [[ $recipient =~ ^age1[a-z0-9]+$ ]] || fail 'KIN_BACKUP_AGE_RECIPIENT debe ser un destinatario público age.'
    command -v age >/dev/null || fail 'Falta el ejecutable age.'
    age --encrypt --recipient "$recipient" </dev/null >/dev/null || fail 'El destinatario age no es válido.'
  fi
  [[ $# == 1 && -d $1 ]] || fail "Uso: $0 [--encrypt] <directorio-de-respaldos-existente>"
  umask 077
  local stamp directory dump digest
  stamp=$(date -u +%Y%m%dT%H%M%SZ)
  directory=$(mktemp -d "${1%/}/kintumed-${stamp}-XXXXXXXX")
  dump="$directory/kintumed-${stamp}.dump"
  if [[ $encrypted == true ]]; then dump="$dump.age"; fi
  trap 'rm -f -- "$dump.partial" "$dump.sha256.partial"
        if [[ ! -f $dump ]]; then rm -f -- "$dump.sha256"; rmdir -- "$directory"; fi' EXIT
  trap 'exit 130' INT
  trap 'exit 143' TERM

  # public es el esquema del producto (incluidas sus secuencias); auth y storage los administra Supabase.
  local -a args=(--no-password --format=custom --compress=6 --verbose
    --schema=public --no-owner --no-privileges --no-publications --no-subscriptions)
  if [[ $encrypted == true ]]; then
    run_pg source pg_dump "${args[@]}" </dev/null | age --encrypt --recipient "$recipient" > "$dump.partial"
  else
    run_pg source pg_dump "${args[@]}" --file="$dump.partial" </dev/null
  fi
  digest=$(sha256 < "$dump.partial")
  printf '%s  %s\n' "$digest" "${dump##*/}" > "$dump.sha256.partial"
  mv -- "$dump.sha256.partial" "$dump.sha256"
  mv -- "$dump.partial" "$dump"
  printf 'Dump: %s\nSHA-256: %s\n' "$dump" "$digest"
)

if [[ ${BASH_SOURCE[0]} == "$0" ]]; then
  backup_main "$@"
fi
