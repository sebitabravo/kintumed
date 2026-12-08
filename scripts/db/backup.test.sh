#!/usr/bin/env bash
set -euo pipefail

scripts=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
fixture=$(mktemp -d)
trap 'rm -rf -- "$fixture"' EXIT
mkdir "$fixture/bin" "$fixture/backups" "$fixture/restore"
export TMPDIR="$fixture/restore"

cat > "$fixture/bin/pg_dump" <<'PG'
#!/usr/bin/env bash
set -euo pipefail
for argumento in "$@"; do
  if [[ $argumento == --file=* ]]; then exec > "${argumento#--file=}"; fi
done
printf '%s\n' 'Volcado sintético de prueba'
exit "${KIN_TEST_PG_DUMP_EXIT:-0}"
PG
chmod +x "$fixture/bin/pg_dump"
export PATH="$fixture/bin:$PATH"
export DATABASE_URL='postgresql://demo@127.0.0.1/demo'
export RESTORE_DATABASE_URL='postgresql://demo@127.0.0.1/kintumed_restore_demo'
unset KIN_BACKUP_AGE_RECIPIENT

if bash "$scripts/backup.sh" --encrypt "$fixture/backups" > "$fixture/sin-clave.log" 2>&1; then
  exit 1
fi
grep -F 'KIN_BACKUP_AGE_RECIPIENT' "$fixture/sin-clave.log"

age-keygen -o "$fixture/identity" 2> /dev/null
age-keygen -o "$fixture/wrong-identity" 2> /dev/null
KIN_BACKUP_AGE_RECIPIENT=$(age-keygen -y "$fixture/identity")
export KIN_BACKUP_AGE_RECIPIENT
bash "$scripts/backup.sh" --encrypt "$fixture/backups"

shopt -s nullglob
cifrados=("$fixture"/backups/*/*.dump.age)
planos=("$fixture"/backups/*/*.dump "$fixture"/backups/*/*.partial)
[[ ${#cifrados[@]} == 1 && ${#planos[@]} == 0 ]]
dump=${cifrados[0]}
[[ $(age --decrypt --identity "$fixture/identity" -- "$dump") == 'Volcado sintético de prueba' ]]

if KIN_BACKUP_AGE_IDENTITY="$fixture/wrong-identity" bash "$scripts/verify-restore.sh" "$dump" \
    > "$fixture/clave-erronea.log" 2>&1; then
  exit 1
fi
grep -F 'No se pudo descifrar' "$fixture/clave-erronea.log"
temporales=("$TMPDIR"/*)
[[ ${#temporales[@]} == 0 ]]

if KIN_TEST_PG_DUMP_EXIT=1 bash "$scripts/backup.sh" --encrypt "$fixture/backups"; then
  exit 1
fi
cifrados=("$fixture"/backups/*/*.dump.age)
parciales=("$fixture"/backups/*/*.partial)
[[ ${#cifrados[@]} == 1 && ${#parciales[@]} == 0 ]]

printf 'cambio' >> "$dump"
if KIN_BACKUP_AGE_IDENTITY="$fixture/identity" bash "$scripts/verify-restore.sh" "$dump" \
    > "$fixture/manipulado.log" 2>&1; then
  exit 1
fi
grep -F 'El SHA-256 del dump no coincide' "$fixture/manipulado.log"
bash "$scripts/backup.sh" "$fixture/backups"
planos=("$fixture"/backups/*/*.dump)
[[ ${#planos[@]} == 1 && $(< "${planos[0]}") == 'Volcado sintético de prueba' ]]
[[ -f ${planos[0]}.sha256 ]]
printf '%s\n' 'Pruebas de respaldo cifrado aprobadas.'
