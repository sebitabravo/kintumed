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
  exit 0
fi
if [[ $file_arg == - ]]; then
  sql=$(cat)
  if [[ $sql == *"WHERE version = :'mig_version'"* ]]; then
    if [[ $version != 00001 ]]; then printf '1\n'; fi
    exit 0
  fi
  if [[ $sql == *"VALUES (:'mig_version', :'mig_name')"* ]]; then
    [[ $version == 00001 && $name == fixture ]]
    exit 0
  fi
  printf 'Unexpected SQL on stdin.\n' >&2
  exit 1
fi
case "$command_sql" in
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
