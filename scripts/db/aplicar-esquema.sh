#!/usr/bin/env bash
# Aplica el esquema de un despliegue remoto: drizzle/ primero, después supabase/migrations/.
# No imprime DATABASE_URL ni la contraseña. No hace DROP, TRUNCATE ni reset.
#
# Elección: psql --set=ON_ERROR_STOP=1, no `supabase migration up --db-url`.
# El orden reproducible está en los nombres 00001_….sql. psql basta aunque el
# binario `supabase` no esté instalado. `pnpm db:migrate` escribe el journal de
# Drizzle. Cada archivo aplicado se registra en supabase_migrations.schema_migrations
# (version y name, el mismo contrato que la CLI) para no repetirlo.
set +x
set -euo pipefail

script_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
repo_root=$(cd -- "$script_dir/../.." && pwd)
# shellcheck disable=SC1091 source=scripts/db/backup.sh
source "$script_dir/backup.sh"

# Solo el host sale de este proceso. Un error de parseo no incluye la URI.
destino_host() {
  node - <<'NODE'
const raw = process.env.DATABASE_URL || "";
function fail(message) {
  console.error(`Error: ${message}`);
  process.exit(1);
}
if (!raw) fail("Falta DATABASE_URL.");
let url;
try {
  url = new URL(raw);
} catch (e) {
  fail("DATABASE_URL no es una URI PostgreSQL admitida.");
}
const host = url.hostname.replace(/^\[|\]$/g, "").toLowerCase();
if (!["postgres:", "postgresql:"].includes(url.protocol) || !host) {
  fail("DATABASE_URL no es una URI PostgreSQL admitida.");
}
const local = host === "localhost" || host === "127.0.0.1" || host === "::1" ||
  host === "host.docker.internal";
if (!local && !/^[a-z0-9.-]+$/.test(host)) fail("Host no admitido.");
const port = url.port || "5432";
process.stdout.write(`${host}\n`);
if (local) process.exit(2);
if (port !== "5432") process.exit(3);
NODE
}

# Oculta la URI si un hijo la escribe. La contraseña no viaja en argv.
run_redacted() {
  node - "$@" <<'NODE'
const { spawnSync } = require("node:child_process");
const args = process.argv.slice(2);
const raw = process.env.DATABASE_URL || "";
const secrets = [];
if (raw) secrets.push(raw);
try {
  const parsed = new URL(raw);
  if (parsed.password) secrets.push(parsed.password);
  const decoded = decodeURIComponent(parsed.password);
  if (decoded && decoded !== parsed.password) secrets.push(decoded);
} catch (e) {}
secrets.sort((a, b) => b.length - a.length);
function redact(text) {
  let out = String(text || "");
  for (const secret of secrets) {
    if (secret) out = out.split(secret).join("<redacted>");
  }
  return out;
}
const result = spawnSync(args[0], args.slice(1), {
  encoding: "utf8",
  env: process.env,
  maxBuffer: 32 * 1024 * 1024,
});
if (result.stdout) process.stdout.write(redact(result.stdout));
if (result.stderr) process.stderr.write(redact(result.stderr));
if (result.error) {
  console.error(`Error: No se pudo ejecutar ${args[0]}: ${result.error.code}.`);
  process.exit(1);
}
process.exit(result.status === null ? 1 : result.status);
NODE
}

psql_exec() {
  run_pg source psql --no-psqlrc --no-password --pset=pager=off --set=ON_ERROR_STOP=1 "$@"
}

psql_query() {
  psql_exec --quiet --tuples-only --no-align --command="$1"
}

migration_history() {
  psql_exec --quiet --tuples-only --no-align --file=- <<'SQL'
SELECT version || '|' || coalesce(name, '')
FROM supabase_migrations.schema_migrations
ORDER BY version;
SQL
}

apply_supabase() {
  local file base version name applied
  file=$1
  base=${file##*/}
  if [[ ! $base =~ ^([0-9]+)_(.+)\.sql$ ]]; then
    fail "Nombre de migración no admitido: $base"
  fi
  version=${BASH_REMATCH[1]}
  name=${BASH_REMATCH[2]}
  if [[ ! $name =~ ^[A-Za-z0-9_-]+$ ]]; then
    fail "Nombre de migración no admitido: $base"
  fi
  applied=$(psql_exec --quiet --tuples-only --no-align --set=mig_version="$version" --file=- <<'SQL'
SELECT 1 FROM supabase_migrations.schema_migrations WHERE version = :'mig_version';
SQL
  ) || fail "No se pudo consultar el historial de $base."
  applied=${applied//[[:space:]]/}
  if [[ $applied == 1 ]]; then
    printf 'Ya aplicada: %s\n' "$base"
    return
  fi
  printf 'Aplicando %s\n' "$base"
  if grep -q '^COMMIT;$' "$file"; then
    psql_exec --file="$file" </dev/null
  else
    psql_exec --single-transaction --file="$file" </dev/null
  fi
  psql_exec --set=mig_version="$version" --set=mig_name="$name" --file=- <<'SQL'
INSERT INTO supabase_migrations.schema_migrations (version, name)
VALUES (:'mig_version', :'mig_name');
SQL
}

verify_schema() {
  local count missing rls
  local count_sql missing_sql rls_sql
  count_sql="SELECT count(*)::text
FROM pg_catalog.pg_class AS c
JOIN pg_catalog.pg_namespace AS n ON n.oid = c.relnamespace
WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p')"
  missing_sql="SELECT required.nombre
FROM (VALUES ('tipo_movil'), ('clave_traslado'), ('solicitud_traslado')) AS required(nombre)
WHERE NOT EXISTS (
  SELECT 1
  FROM pg_catalog.pg_class AS c
  JOIN pg_catalog.pg_namespace AS n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p') AND c.relname = required.nombre
)
ORDER BY required.nombre"
  rls_sql="SELECT c.relname
FROM pg_catalog.pg_class AS c
JOIN pg_catalog.pg_namespace AS n ON n.oid = c.relnamespace
WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p')
  AND (NOT c.relrowsecurity OR NOT c.relforcerowsecurity)
ORDER BY c.relname"
  count=$(psql_query "$count_sql") || fail "No se pudo contar las tablas de public."
  count=${count//[[:space:]]/}
  [[ $count =~ ^[0-9]+$ ]] || fail "El conteo de tablas no es un número."
  printf 'Tablas en public: %s\n' "$count"
  [[ $count != 0 ]] || fail "public no tiene tablas."
  missing=$(psql_query "$missing_sql") || fail "No se pudo comprobar las tablas requeridas."
  missing=${missing//$'\n'/ }
  missing=${missing## }
  missing=${missing%% }
  [[ -z "$missing" ]] || fail "Faltan tablas en public: $missing"
  printf 'Presentes: tipo_movil, clave_traslado, solicitud_traslado.\n'
  rls=$(psql_query "$rls_sql") || fail "No se pudo comprobar RLS."
  rls=${rls//$'\n'/ }
  rls=${rls## }
  rls=${rls%% }
  [[ -z "$rls" ]] || fail "RLS no está habilitada y forzada en: $rls"
  printf 'RLS habilitada y forzada en todas las tablas de public.\n'
}

validate_and_adopt_migration_baseline() {
  local baseline history base file file_version file_name expected baseline_index=-1
  local first_index=-1 last_index=-1 applied_index applied_version applied_name index
  local marker_sql marker expected_count applied_count=0 expected
  local -a versions=() names=()
  baseline=${KIN_ESQUEMA_BASELINE_HASTA:-}
  history=$(migration_history) || fail 'No se pudo leer el historial de migraciones Supabase.'

  for file in "$@"; do
    base=${file##*/}
    [[ $base =~ ^([0-9]+)_(.+)\.sql$ ]] || fail "Nombre de migración no admitido: $base"
    file_version=${BASH_REMATCH[1]}
    file_name=${BASH_REMATCH[2]}
    [[ $file_name =~ ^[A-Za-z0-9_-]+$ ]] || fail "Nombre de migración no admitido: $base"
    versions+=("$file_version")
    names+=("$file_name")
    if [[ $file_version == "$baseline" ]]; then baseline_index=$((${#versions[@]} - 1)); fi
  done

  if [[ -z $history ]]; then
    [[ -z $baseline ]] || fail 'No hay historial previo para adoptar como línea base.'
    return
  fi

  while IFS='|' read -r applied_version applied_name; do
    [[ -n $applied_version ]] || continue
    applied_index=-1
    for index in "${!versions[@]}"; do
      if [[ ${versions[$index]} == "$applied_version" ]]; then
        applied_index=$index
        break
      fi
    done
    (( applied_index >= 0 )) || fail "El historial incluye una migración sin archivo local: $applied_version."
    [[ ${names[$applied_index]} == "$applied_name" ]] ||
      fail "El nombre del historial no coincide con el archivo $applied_version."
    if (( first_index < 0 )); then
      first_index=$applied_index
    elif (( applied_index != last_index + 1 )); then
      fail "El historial Supabase tiene un salto antes de $applied_version."
    fi
    last_index=$applied_index
    applied_count=$((applied_count + 1))
  done <<< "$history"

  expected_count=$((last_index - first_index + 1))
  [[ $applied_count -eq $expected_count ]] || fail 'El historial Supabase tiene versiones repetidas o fuera de orden.'

  if [[ -z $baseline ]]; then
    if (( first_index > 0 )); then
      fail "El historial empieza en ${versions[$first_index]}; valida la línea base y usa KIN_ESQUEMA_BASELINE_HASTA=00060."
    fi
    return
  fi

  [[ $baseline == 00060 && $baseline_index -ge 0 ]] ||
    fail 'Solo está admitida la línea base validada 00060.'
  [[ $first_index -eq $((baseline_index + 1)) ]] ||
    fail "La línea base 00060 exige que el historial comience en ${versions[$((baseline_index + 1))]}."
  for ((index = 0; index <= baseline_index; index++)); do
    expected=$(printf '%05d' "$((index + 1))")
    [[ ${versions[$index]} == "$expected" ]] ||
      fail "La línea base 00060 requiere migraciones consecutivas; falta $expected."
  done

  verify_schema
  marker_sql="SELECT CASE WHEN
    EXISTS (SELECT 1 FROM pg_catalog.pg_policies WHERE schemaname = 'public'
      AND tablename = 'rol' AND policyname = 'rol_select')
    AND to_regprocedure('public.rol_actual()') IS NOT NULL
    AND to_regprocedure('public.registrar_solicitud(smallint,smallint,smallint,smallint,smallint,text,text,text,smallint[])') IS NOT NULL
    AND to_regprocedure('public.registrar_solicitud(smallint,smallint,smallint,smallint,smallint,text,text,text,smallint[],uuid)') IS NOT NULL
    AND EXISTS (SELECT 1 FROM pg_catalog.pg_trigger t
      JOIN pg_catalog.pg_class c ON c.oid = t.tgrelid
      JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relname = 'evento'
        AND t.tgname = 'evento_rechazar_truncate' AND NOT t.tgisinternal)
    THEN '1' ELSE '0' END"
  marker=$(psql_query "$marker_sql") || fail 'No se pudo comprobar la línea base Supabase.'
  [[ ${marker//[[:space:]]/} == 1 ]] ||
    fail 'El catálogo no acredita la línea base Supabase hasta 00060.'

  {
    for ((index = 0; index <= baseline_index; index++)); do
      printf "\\set mig_version '%s'\n" "${versions[$index]}"
      printf "\\set mig_name '%s'\n" "${names[$index]}"
      printf "INSERT INTO supabase_migrations.schema_migrations (version, name)\n"
      printf "VALUES (:'mig_version', :'mig_name') ON CONFLICT (version) DO NOTHING;\n"
    done
  } | psql_exec --single-transaction --file=-

  history=$(migration_history) || fail 'No se pudo verificar la línea base registrada.'
  for ((index = 0; index <= baseline_index; index++)); do
    expected="${versions[$index]}|${names[$index]}"
    grep -Fqx "$expected" <<< "$history" ||
      fail "No se pudo registrar la migración de línea base ${versions[$index]}."
  done
  printf 'Línea base %s registrada sin reejecutar SQL.\n' "$baseline"
}

aplicar_esquema_main() {
  local host status file
  local -a sqls=() sorted_sqls=()
  if [[ ${1:-} == --help || ${1:-} == -h ]]; then
    printf 'Uso: DATABASE_URL exportada y KIN_ESQUEMA_CONFIRMAR=si; %s\n' "$0"
    printf 'Muestra solo el host. Rechaza destinos locales y un puerto distinto de 5432.\n'
    printf 'KIN_SEMILLA_DEMO=si carga catálogos y datos sintéticos de demo.\n'
    printf 'La línea base remota validada se declara con KIN_ESQUEMA_BASELINE_HASTA=00060.\n'
    return 0
  fi
  [[ $# -eq 0 ]] || fail "Uso: $0 (sin argumentos; la URL va en DATABASE_URL)"
  cd -- "$repo_root"
  command -v node >/dev/null || fail "Falta node."
  set +e
  host=$(destino_host)
  status=$?
  set -e
  if [[ -n ${host:-} ]]; then
    printf 'Destino (solo host): %s\n' "$host"
  fi
  case $status in
    0) ;;
    2) fail "El destino es local. Este script no aplica el esquema del despliegue sobre la base local." ;;
    3) fail "El puerto no es 5432. No uses el pooler de transacción (6543)." ;;
    *) exit 1 ;;
  esac
  if [[ ${KIN_ESQUEMA_CONFIRMAR:-} != si ]]; then
    fail "Confirma ese host e invoca de nuevo con KIN_ESQUEMA_CONFIRMAR=si. No se aplicó nada."
  fi
  case ${KIN_SEMILLA_DEMO:-} in
    si)
      if [[ ! $host =~ ^db\.[a-z0-9]+\.supabase\.co$ ]]; then
        fail "KIN_SEMILLA_DEMO=si exige el host directo db.<referencia>.supabase.co, no un pooler."
      fi
      ;;
    "") ;;
    *) fail "KIN_SEMILLA_DEMO debe ser si o estar vacío." ;;
  esac

  command -v psql >/dev/null ||
    fail "Falta psql. Instala el cliente de PostgreSQL; este script no usa la CLI de Supabase."
  command -v pnpm >/dev/null || fail "Falta pnpm."
  shopt -s nullglob
  sqls=(supabase/migrations/*.sql)
  if (( ${#sqls[@]} == 0 )); then
    fail "No hay archivos en supabase/migrations/."
  fi
  while IFS= read -r file; do sorted_sqls+=("$file"); done \
    < <(printf '%s\n' "${sqls[@]}" | LC_ALL=C sort)

  printf 'Comprobando conexión de solo lectura.\n'
  if ! psql_exec --quiet --tuples-only --no-align --command='SELECT 1' >/dev/null; then
    fail "No hubo conexión de solo lectura. Revisa IPv6, el puerto 5432 y sslmode. No se aplicó nada."
  fi

  printf 'Aplicando drizzle/ (pnpm db:migrate).\n'
  run_redacted pnpm db:migrate

  printf 'Aplicando supabase/migrations/ con psql.\n'
  psql_exec --command="
  CREATE SCHEMA IF NOT EXISTS supabase_migrations;
  CREATE TABLE IF NOT EXISTS supabase_migrations.schema_migrations (
    version text NOT NULL PRIMARY KEY
  );
  ALTER TABLE supabase_migrations.schema_migrations ADD COLUMN IF NOT EXISTS statements text[];
  ALTER TABLE supabase_migrations.schema_migrations ADD COLUMN IF NOT EXISTS name text;"

  validate_and_adopt_migration_baseline "${sorted_sqls[@]}"

  for file in "${sorted_sqls[@]}"; do
    apply_supabase "$file"
  done

  if [[ ${KIN_SEMILLA_DEMO:-} == si ]]; then
    printf 'Cargando semilla sintética. La CLI llama «staging» a cualquier host remoto; el destino es %s.\n' "$host"
    KIN_SEED_CONFIRMAR=si KIN_SEED_HOSTS_PERMITIDOS="$host" \
      run_redacted pnpm db:seed --permitir-remoto
  else
    printf 'Semilla omitida. Exporta KIN_SEMILLA_DEMO=si para catálogos y datos sintéticos.\n'
  fi

  verify_schema
  printf 'Esquema aplicado. No se imprimió la URI.\n'
}

if [[ ${BASH_SOURCE[0]} == "$0" ]]; then
  aplicar_esquema_main "$@"
fi
