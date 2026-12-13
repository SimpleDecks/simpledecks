#!/usr/bin/env bash
set -euo pipefail

# Backup automatizado do PostgreSQL 18 com checksum SHA-256 e retencao (Spec 06 §4)
BACKUP_DIR="${BACKUP_DIR:-/var/backups/simpledeck-web}"
RETENTION_DAYS="${RETENTION_DAYS:-30}"
DATABASE_ADMIN_URL="${DATABASE_ADMIN_URL:-}"

if [[ -z "$DATABASE_ADMIN_URL" ]]; then
  printf 'ERRO [backup]: Defina DATABASE_ADMIN_URL antes de executar o backup.\n' >&2
  exit 1
fi

command -v pg_dump >/dev/null 2>&1 || {
  printf 'ERRO [backup]: pg_dump nao encontrado no PATH.\n' >&2
  exit 1
}

umask 077
mkdir -p "$BACKUP_DIR"

STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
DUMP_FILE="${BACKUP_DIR}/simpledeck-${STAMP}.dump"

printf '==> [backup] Gerando dump PostgreSQL em %s ...\n' "$DUMP_FILE"
pg_dump --format=custom --no-owner --no-privileges --file="$DUMP_FILE" "$DATABASE_ADMIN_URL"
chmod 0600 "$DUMP_FILE"

(
  cd "$BACKUP_DIR"
  sha256sum "$(basename "$DUMP_FILE")" > "$(basename "$DUMP_FILE").sha256"
  chmod 0600 "$(basename "$DUMP_FILE").sha256"
)

printf '==> [backup] Removendo dumps com mais de %s dias...\n' "$RETENTION_DAYS"
find "$BACKUP_DIR" -type f \( -name 'simpledeck-*.dump' -o -name 'simpledeck-*.dump.sha256' \) -mtime +"$RETENTION_DAYS" -delete

printf '==> [backup] Concluido com sucesso: %s\n' "$DUMP_FILE"
