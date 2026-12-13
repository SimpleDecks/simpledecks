#!/usr/bin/env bash
set -euo pipefail

# Ensaio automatizado de restauracao a frio (Restore Drill — Spec 06 §4)
# Uso:
#   DATABASE_ADMIN_URL=postgresql://... bash scripts/restore-drill.sh [caminho/do/arquivo.dump]
# Se nenhum .dump for informado, executa um self-test completo (migra -> popula -> dump -> restaura -> valida).

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DATABASE_ADMIN_URL="${DATABASE_ADMIN_URL:-}"
INPUT_DUMP="${1:-}"

if [[ -z "$DATABASE_ADMIN_URL" ]]; then
  printf 'ERRO [restore-drill]: Defina DATABASE_ADMIN_URL apontando para o PostgreSQL 18.\n' >&2
  exit 1
fi

for bin in psql pg_dump pg_restore createdb dropdb; do
  command -v "$bin" >/dev/null 2>&1 || {
    printf 'ERRO [restore-drill]: binario obrigatorio nao encontrado: %s\n' "$bin" >&2
    exit 1
  }
done

STAMP="$(date -u +%Y%m%d%H%M%S)"
DRILL_DB="simpledeck_drill_${STAMP}"
TMP_DIR="$(mktemp -d)"

# Constrói URL para o banco temporario preservando host/credenciais da DATABASE_ADMIN_URL
BASE_ADMIN_URL="${DATABASE_ADMIN_URL%/*}"
DRILL_DB_URL="${BASE_ADMIN_URL}/${DRILL_DB}"

cleanup() {
  rm -rf "$TMP_DIR"
  psql "$DATABASE_ADMIN_URL" -v ON_ERROR_STOP=1 -c "DROP DATABASE IF EXISTS ${DRILL_DB};" >/dev/null 2>&1 || true
}
trap cleanup EXIT

if [[ -n "$INPUT_DUMP" ]]; then
  [[ -f "$INPUT_DUMP" ]] || {
    printf 'ERRO [restore-drill]: arquivo de dump nao encontrado: %s\n' "$INPUT_DUMP" >&2
    exit 1
  }
  if [[ -f "${INPUT_DUMP}.sha256" ]]; then
    printf '==> [restore-drill] Validando SHA-256 do dump...\n'
    (cd "$(dirname "$INPUT_DUMP")" && sha256sum -c "$(basename "$INPUT_DUMP").sha256")
  fi
  DUMP_TO_RESTORE="$INPUT_DUMP"
else
  printf '==> [restore-drill] Modo self-test: criando banco origem temporario e gerando dump...\n'
  SRC_DB="simpledeck_drill_src_${STAMP}"
  SRC_URL="${BASE_ADMIN_URL}/${SRC_DB}"
  psql "$DATABASE_ADMIN_URL" -v ON_ERROR_STOP=1 -c "CREATE DATABASE ${SRC_DB};" >/dev/null
  for migration in "$ROOT_DIR"/server/db/migrations/*.sql; do
    psql "$SRC_URL" -v ON_ERROR_STOP=1 -f "$migration" >/dev/null
  done
  psql "$SRC_URL" -v ON_ERROR_STOP=1 -c \
    "INSERT INTO decks (id, owner_id, folder_name, slug, title, default_layout, mdx_content, revision) VALUES ('00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002', 'drill', 'teste', 'Drill Deck', 'default.mdl', '# Drill', 1);" >/dev/null
  DUMP_TO_RESTORE="${TMP_DIR}/self-test.dump"
  pg_dump --format=custom --no-owner --no-privileges --file="$DUMP_TO_RESTORE" "$SRC_URL"
  psql "$DATABASE_ADMIN_URL" -v ON_ERROR_STOP=1 -c "DROP DATABASE IF EXISTS ${SRC_DB};" >/dev/null
fi

printf '==> [restore-drill] Criando banco efemero %s ...\n' "$DRILL_DB"
psql "$DATABASE_ADMIN_URL" -v ON_ERROR_STOP=1 -c "CREATE DATABASE ${DRILL_DB};" >/dev/null

printf '==> [restore-drill] Aplicando roles e restaurando dump...\n'
for migration in "$ROOT_DIR"/server/db/migrations/*.sql; do
  psql "$DRILL_DB_URL" -v ON_ERROR_STOP=1 -f "$migration" >/dev/null
done
pg_restore --clean --if-exists --no-owner --no-privileges --dbname="$DRILL_DB_URL" "$DUMP_TO_RESTORE"

# Reaplica permissoes dos roles isolados apos restore limpo
for migration in "$ROOT_DIR"/server/db/migrations/*.sql; do
  psql "$DRILL_DB_URL" -v ON_ERROR_STOP=1 -f "$migration" >/dev/null
done

printf '==> [restore-drill] Executando checagens de integridade e isolamento de roles...\n'
psql "$DRILL_DB_URL" -v ON_ERROR_STOP=1 -c \
  "SELECT (SELECT count(*) FROM users) AS users_count, (SELECT count(*) FROM decks) AS decks_count, (SELECT count(*) FROM layouts) AS layouts_count;"
psql "$DRILL_DB_URL" -v ON_ERROR_STOP=1 -f "$ROOT_DIR/server/db/check-isolation.sql"

printf '==> [restore-drill] Ensaio de restauracao passou 100%% verde!\n'
