#!/usr/bin/env bash
set -euo pipefail

# shellcheck source=scripts/db/backup.sh
source "$(dirname -- "${BASH_SOURCE[0]}")/backup.sh"

query() {
  run_pg "$1" psql --no-psqlrc --no-password --quiet --tuples-only --no-align --set=ON_ERROR_STOP=1 \
    --command='SET default_transaction_read_only = on; SET row_security = off;' --command="$2"
}

# Inventario esperado según src/db/schema.ts; una tabla ausente no equivale a cero filas.
count_tables() {
  query "$1" "
    SELECT * FROM (
    SELECT 'solicitud_traslado' AS tabla, count(*) FROM public.solicitud_traslado
    UNION ALL SELECT 'atencion_traslado', count(*) FROM public.atencion_traslado
    UNION ALL SELECT 'evento', count(*) FROM public.evento
    UNION ALL SELECT 'hito_atencion', count(*) FROM public.hito_atencion
    UNION ALL SELECT 'usuario', count(*) FROM public.usuario
    UNION ALL SELECT 'rol', count(*) FROM public.rol
    UNION ALL SELECT 'tipo_movil', count(*) FROM public.tipo_movil
    UNION ALL SELECT 'tipo_hito', count(*) FROM public.tipo_hito
    UNION ALL SELECT 'clave_traslado', count(*) FROM public.clave_traslado
    UNION ALL SELECT 'base', count(*) FROM public.base
    UNION ALL SELECT 'recinto', count(*) FROM public.recinto
    UNION ALL SELECT 'via_ingreso', count(*) FROM public.via_ingreso
    UNION ALL SELECT 'motivo_suspension', count(*) FROM public.motivo_suspension
    UNION ALL SELECT 'motivo_rechazo', count(*) FROM public.motivo_rechazo
    UNION ALL SELECT 'requerimiento', count(*) FROM public.requerimiento
    UNION ALL SELECT 'preparacion_tipo', count(*) FROM public.preparacion_tipo
    UNION ALL SELECT 'documento_tipo', count(*) FROM public.documento_tipo
    UNION ALL SELECT 'tipo_incidente', count(*) FROM public.tipo_incidente
    UNION ALL SELECT 'servicio', count(*) FROM public.servicio
    UNION ALL SELECT 'movil', count(*) FROM public.movil
    UNION ALL SELECT 'paciente', count(*) FROM public.paciente
    UNION ALL SELECT 'dispositivo', count(*) FROM public.dispositivo
    UNION ALL SELECT 'solicitud_requerimiento', count(*) FROM public.solicitud_requerimiento
    UNION ALL SELECT 'intento_cama', count(*) FROM public.intento_cama
    UNION ALL SELECT 'tripulante_atencion', count(*) FROM public.tripulante_atencion
    UNION ALL SELECT 'preparacion_atencion', count(*) FROM public.preparacion_atencion
    UNION ALL SELECT 'documento_atencion', count(*) FROM public.documento_atencion
    UNION ALL SELECT 'control_signos', count(*) FROM public.control_signos
    UNION ALL SELECT 'incidente', count(*) FROM public.incidente
    UNION ALL SELECT 'entrega_paciente', count(*) FROM public.entrega_paciente
    UNION ALL SELECT 'auditoria_acceso', count(*) FROM public.auditoria_acceso
    UNION ALL SELECT 'exportacion_estadistica', count(*) FROM public.exportacion_estadistica
    UNION ALL SELECT 'bloqueo_login', count(*) FROM public.bloqueo_login
    UNION ALL SELECT 'cierre_periodo', count(*) FROM public.cierre_periodo
    UNION ALL SELECT 'sonda_estado', count(*) FROM public.sonda_estado
    ) AS counts ORDER BY tabla COLLATE \"C\";"
}

check_target() {
  local empty
  empty=$(query target "
    SELECT current_database() ~ '^kintumed_restore_[a-z0-9_]+$'
      AND NOT EXISTS (
        SELECT FROM pg_catalog.pg_namespace
        WHERE nspname NOT IN ('public', 'information_schema') AND nspname !~ '^pg_'
      )
      AND NOT EXISTS (
        SELECT FROM pg_catalog.pg_depend
        WHERE refclassid = 'pg_catalog.pg_namespace'::regclass
          AND refobjid = 'public'::regnamespace
      )
      AND NOT EXISTS (SELECT FROM pg_catalog.pg_extension WHERE extname <> 'plpgsql');")
  [[ $empty == t ]] || fail 'Destino rechazado: se requiere una base desechable vacía creada con template0.'
}

restore_toc() {
  local dump=$1 counts=$2 toc
  toc=$(run_pg source pg_restore --list -- "$dump") || fail 'No se pudo leer el índice del dump.'
  # Las políticas RLS dependen de roles y funciones de Supabase (p. ej. authenticated y auth.uid()).
  # Omitir solo POLICY, no ROW SECURITY ni las demás definiciones/datos de public.
  LC_ALL=C KIN_RESTORE_COUNTS="$counts" awk '
    BEGIN { n = split(ENVIRON["KIN_RESTORE_COUNTS"], rows, "\n") }
    $1 !~ /^[0-9]+;$/ { next }
    $4 == "SCHEMA" && $5 == "-" && $6 != "public" {
      printf "Error: El dump incluye el esquema %s; generá un nuevo respaldo limitado a public.\n", $6 > "/dev/stderr"
      failed = 1
    }
    $4 == "TABLE" && $5 == "public" { tables[$6] = 1 }
    $4 == "TABLE" && $5 == "DATA" && $6 == "public" { data[$7] = 1 }
    $4 == "POLICY" { next }
    { print }
    END {
      for (i = 1; i <= n; i++) {
        split(rows[i], fields, /[|]/)
        name = fields[1]
        if (!(name in tables) || !(name in data)) {
          printf "Error: Dump incompleto: falta public.%s o su entrada TABLE DATA.\n", name > "/dev/stderr"
          failed = 1
        }
      }
      exit failed
    }
  ' <<< "$toc"
}

compare_counts() {
  local origin=$1 restored=$2 growth=$3 failed=0
  local table count target_table target_count limit result
  printf 'tabla|origen|restaurada|tolerancia|resultado\n'
  while IFS='|' read -r table count; do
    IFS='|' read -r target_table target_count <&3 || fail 'Faltan conteos en el destino.'
    [[ $table == "$target_table" && $count =~ ^[0-9]+$ && $target_count =~ ^[0-9]+$ ]] ||
      fail 'Los conteos no son comparables.'
    limit=0
    case $table in evento|hito_atencion) limit=$growth ;; esac
    result=OK
    if (( target_count > count || count - target_count > limit )); then
      result=DIFIERE
      failed=1
    fi
    printf '%s|%s|%s|%s|%s\n' "$table" "$count" "$target_count" "$limit" "$result"
  done <<< "$origin" 3< <(printf '%s\n' "$restored")
  (( failed == 0 )) || fail 'La restauración no coincide con los conteos del origen.'
}

if [[ ${1:-} == --help ]]; then
  printf 'Uso: DATABASE_URL y RESTORE_DATABASE_URL exportadas; %s <archivo.dump[.age]>\n' "$0"
  printf 'Con .dump.age, KIN_BACKUP_AGE_IDENTITY debe apuntar al archivo privado con la identidad age.\n'
  printf 'Ensayo local de public sin propietarios, ACL ni políticas RLS de Supabase.\n'
  printf 'APPEND_ONLY_MAX_GROWTH: filas nuevas permitidas por tabla append-only (0 por defecto).\n'
  exit 0
fi
require_source_url
[[ -n ${RESTORE_DATABASE_URL:-} ]] || fail 'Falta RESTORE_DATABASE_URL.'
[[ $# == 1 && -f $1 && -f $1.sha256 ]] || fail "Uso: $0 <archivo.dump[.age]> (con su .sha256 al lado)"
dump=$1
growth=${APPEND_ONLY_MAX_GROWTH:-0}
[[ $growth =~ ^(0|[1-9][0-9]{0,8})$ ]] || fail 'APPEND_ONLY_MAX_GROWTH debe ser un entero entre 0 y 999999999.'

digest=$(sha256 < "$dump")
[[ $(< "$dump.sha256") == "$digest  ${dump##*/}" ]] || fail 'El SHA-256 del dump no coincide.'
printf 'SHA-256 verificado: %s\n' "$digest"

if [[ $dump == *.age ]]; then
  identity=${KIN_BACKUP_AGE_IDENTITY:-}
  [[ $identity != - && -f $identity && -r $identity ]] || fail \
    'Falta un archivo privado KIN_BACKUP_AGE_IDENTITY legible.'
  command -v age >/dev/null || fail 'Falta el ejecutable age.'
  umask 077
  temporal=$(mktemp -d "${TMPDIR:-/tmp}/kintumed-restore-XXXXXXXX")
  trap 'rm -f -- "$temporal/copia.dump"; rmdir -- "$temporal"' EXIT
  trap 'exit 130' INT
  trap 'exit 143' TERM
  # age puede escribir bytes antes de confirmar el archivo completo.
  # pg_restore solo recibe el archivo si age termina en 0.
  age --decrypt --identity "$identity" -- "$dump" > "$temporal/copia.dump" || fail 'No se pudo descifrar el respaldo.'
  dump="$temporal/copia.dump"
fi

check_target
source_counts=$(count_tables source) || fail 'No se pudieron contar todas las tablas esperadas de public en el origen.'
[[ -n $source_counts ]] || fail 'No se obtuvieron conteos de las tablas del origen.'
restore_list=$(restore_toc "$dump" "$source_counts") || exit 1
run_pg target pg_restore --no-password --single-transaction --exit-on-error --verbose \
  --schema=public --no-owner --no-privileges --use-list=/dev/stdin -- "$dump" <<< "$restore_list" ||
  fail 'pg_restore no terminó correctamente; no se verificarán los conteos.'
printf 'Restauración completada en la base desechable.\n'
target_counts=$(count_tables target) || fail 'No se pudieron contar todas las tablas esperadas de public en el destino.'
compare_counts "$source_counts" "$target_counts" "$growth"
printf 'Conteos verificados.\n'
