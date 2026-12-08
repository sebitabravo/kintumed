#!/usr/bin/env bash
set -euo pipefail

scripts=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
fixture=$(mktemp -d)
trap 'rm -rf -- "$fixture"' EXIT
mkdir -p "$fixture/bin" "$fixture/repo/scripts/db" "$fixture/repo/supabase/migrations"
cp "$scripts/aplicar-esquema.sh" "$fixture/repo/scripts/db/aplicar-esquema.sh"
cp "$scripts/backup.sh" "$fixture/repo/scripts/db/backup.sh"

cat > "$fixture/bin/psql" <<'PSQL'
#!/usr/bin/env bash
set -euo pipefail
command_sql=''
file_arg=''
version=''
name=''
for argumento in "$@"; do
  case "$argumento" in
    --command=*) command_sql=${argumento#--command=} ;;
    --file=*) file_arg=${argumento#--file=} ;;
    --set=mig_version=*) version=${argumento#--set=mig_version=} ;;
    --set=mig_name=*) name=${argumento#--set=mig_name=} ;;
  esac
done
if [[ $command_sql == *":'mig_version'"* || $command_sql == *":'mig_name'"* ]]; then
  printf 'ERROR: syntax error at or near ":"\n' >&2
  exit 1
fi
if [[ -n $file_arg && $file_arg != - ]]; then
  cat >/dev/null
  exit 0
fi
if [[ $file_arg == - ]]; then
  sql=$(cat)
  if [[ $sql == *'supabase_migrations.schema_migrations'* && $sql == *'ORDER BY version'* ]]; then
    if [[ -n ${FAKE_HISTORY_FILE:-} ]]; then cat "$FAKE_HISTORY_FILE"; fi
    exit 0
  fi
  if [[ $sql == *"SELECT CASE WHEN EXISTS"* && $sql == *"pg_policies"* ]]; then
    printf '1\n'
    exit 0
  fi
  if [[ $sql == *"WHERE version = :'mig_version'"* ]]; then
    if [[ -n ${FAKE_HISTORY_FILE:-} ]]; then
      if grep -q "^$version|" "$FAKE_HISTORY_FILE"; then printf '1\n'; fi
    elif [[ $version != 00001 ]]; then printf '1\n'; fi
    exit 0
  fi
  if [[ $sql == *"VALUES (:'mig_version', :'mig_name')"* ]]; then
    if [[ -n ${FAKE_HISTORY_FILE:-} ]]; then
      while IFS= read -r linea; do
        IFS=' ' read -r comando campo valor <<< "$linea"
        case "${comando:-}" in
          '\set')
            case "${campo:-}" in
              mig_version) version=${valor//\'/} ;;
              mig_name) name=${valor//\'/} ;;
            esac
            ;;
          INSERT)
            if ! grep -q "^$version|" "$FAKE_HISTORY_FILE"; then
              printf '%s|%s\n' "$version" "$name" >> "$FAKE_HISTORY_FILE"
            fi
            ;;
        esac
      done <<< "$sql"
      exit 0
    fi
    [[ $version == 00001 && $name == fixture ]]
    exit 0
  fi
  printf 'Unexpected SQL on stdin.\n' >&2
  exit 1
fi
case "$command_sql" in
  *'pg_policies'*) printf '%s\n' "${FAKE_BASELINE_MARKER:-1}" ;;
  *'SELECT required.nombre'*) ;;
  *'NOT c.relrowsecurity'*) ;;
  *'count(*)::text'*) printf '35\n' ;;
  *'CREATE SCHEMA'*) ;;
  *'SELECT 1'*) printf '1\n' ;;
  *) printf 'Unexpected SQL command.\n' >&2; exit 1 ;;
esac
PSQL
cat > "$fixture/bin/pnpm" <<'PNPM'
#!/usr/bin/env bash
set -euo pipefail
[[ "$*" == 'db:migrate' ]]
PNPM
chmod +x "$fixture/bin/psql" "$fixture/bin/pnpm"
printf 'SELECT 1;\n' > "$fixture/repo/supabase/migrations/00001_fixture.sql"

(
  cd "$fixture/repo"
  export PATH="$fixture/bin:$PATH"
  export DATABASE_URL='postgresql://demo:synthetic@db.example.test:5432/postgres?sslmode=require'
  export KIN_ESQUEMA_CONFIRMAR=si
  if ! bash scripts/db/aplicar-esquema.sh > "$fixture/output.log" 2>&1; then
    cat "$fixture/output.log" >&2
    exit 1
  fi
)
grep -F 'Aplicando 00001_fixture.sql' "$fixture/output.log"
grep -F 'RLS habilitada y forzada en todas las tablas de public.' "$fixture/output.log"
grep -F 'Esquema aplicado. No se imprimió la URI.' "$fixture/output.log"
printf '%s\n' 'Prueba del aplicador de esquema aprobada.'

baseline_fixture=$(mktemp -d)
trap 'rm -rf -- "$fixture" "$baseline_fixture"' EXIT
mkdir -p "$baseline_fixture/bin" "$baseline_fixture/repo/scripts/db" \
  "$baseline_fixture/repo/supabase/migrations"
cp "$scripts/aplicar-esquema.sh" "$baseline_fixture/repo/scripts/db/aplicar-esquema.sh"
cp "$scripts/backup.sh" "$baseline_fixture/repo/scripts/db/backup.sh"
cp "$fixture/bin/psql" "$baseline_fixture/bin/psql"
cp "$fixture/bin/pnpm" "$baseline_fixture/bin/pnpm"
history_file="$baseline_fixture/history.log"
printf '00061|fixture_61\n' > "$history_file"
for ((numero = 1; numero <= 63; numero++)); do
  version=$(printf '%02d' "$numero")
  printf 'SELECT 1;\n' > "$baseline_fixture/repo/supabase/migrations/000${version}_fixture_${version}.sql"
done
(
  cd "$baseline_fixture/repo"
  export PATH="$baseline_fixture/bin:$PATH"
  export DATABASE_URL='postgresql://demo:synthetic@db.example.test:5432/postgres?sslmode=require'
  export KIN_ESQUEMA_CONFIRMAR=si
  export FAKE_HISTORY_FILE="$history_file"
  if bash scripts/db/aplicar-esquema.sh > "$baseline_fixture/no-baseline.log" 2>&1; then
    printf 'Faltó rechazar un historial sin prefijo declarado.\n' >&2
    exit 1
  fi
)
grep -F 'KIN_ESQUEMA_BASELINE_HASTA=00060' "$baseline_fixture/no-baseline.log"
if grep -Fq 'Aplicando 00001_fixture_01.sql' "$baseline_fixture/no-baseline.log"; then
  printf 'Se reejecutó una migración anterior sin línea base.\n' >&2
  exit 1
fi
[[ $(wc -l < "$history_file" | tr -d ' ') == 1 ]]
(
  cd "$baseline_fixture/repo"
  export PATH="$baseline_fixture/bin:$PATH"
  export DATABASE_URL='postgresql://demo:synthetic@db.example.test:5432/postgres?sslmode=require'
  export KIN_ESQUEMA_CONFIRMAR=si
  export KIN_ESQUEMA_BASELINE_HASTA=00060
  export FAKE_HISTORY_FILE="$history_file"
  export FAKE_BASELINE_MARKER=0
  if bash scripts/db/aplicar-esquema.sh > "$baseline_fixture/invalid-baseline.log" 2>&1; then
    printf 'Se aceptó una línea base sin señales de esquema.\n' >&2
    exit 1
  fi
)
grep -F 'El catálogo no acredita la línea base' "$baseline_fixture/invalid-baseline.log"
[[ $(wc -l < "$history_file" | tr -d ' ') == 1 ]]
unset FAKE_BASELINE_MARKER
(
  cd "$baseline_fixture/repo"
  export PATH="$baseline_fixture/bin:$PATH"
  export DATABASE_URL='postgresql://demo:synthetic@db.example.test:5432/postgres?sslmode=require'
  export KIN_ESQUEMA_CONFIRMAR=si
  export KIN_ESQUEMA_BASELINE_HASTA=00060
  export FAKE_HISTORY_FILE="$history_file"
  if ! bash scripts/db/aplicar-esquema.sh > "$baseline_fixture/output.log" 2>&1; then
    cat "$baseline_fixture/output.log" >&2
    exit 1
  fi
)
grep -F 'Línea base 00060 registrada sin reejecutar SQL.' "$baseline_fixture/output.log" || {
  cat "$baseline_fixture/output.log" >&2
  exit 1
}
grep -F 'Ya aplicada: 00060_fixture_60.sql' "$baseline_fixture/output.log" || {
  cat "$baseline_fixture/output.log" >&2
  exit 1
}
grep -F 'Aplicando 00062_fixture_62.sql' "$baseline_fixture/output.log" || {
  cat "$baseline_fixture/output.log" >&2
  exit 1
}
grep -F 'Aplicando 00063_fixture_63.sql' "$baseline_fixture/output.log" || {
  cat "$baseline_fixture/output.log" >&2
  exit 1
}
[[ $(wc -l < "$history_file" | tr -d ' ') == 63 ]]
printf '%s\n' 'Prueba de adopción de línea base aprobada.'
