#!/usr/bin/env bash
set -euo pipefail

# Script de ativacao atomica de release na VPS com validacao SHA-256 e rollback automatico
# Uso: bash deploy/release.sh <tag> <caminho-tarball> <caminho-sha256>

TAG="${1:-}"
TARBALL="${2:-}"
SHA_FILE="${3:-}"
BASE_DIR="${SIMPLEDECK_BASE_DIR:-/opt/simpledeck-web}"
SERVICE_NAME="${SIMPLEDECK_SERVICE_NAME:-simpledeck-web}"
READY_URL="${SIMPLEDECK_READY_URL:-http://127.0.0.1:3000/readyz}"

if [[ -z "$TAG" || -z "$TARBALL" || -z "$SHA_FILE" ]]; then
  printf 'Uso: %s <tag> <tarball.tar.gz> <tarball.tar.gz.sha256>\n' "$0" >&2
  exit 1
fi

printf '==> [release] Validando checksum SHA-256 de %s ...\n' "$TARBALL"
(cd "$(dirname "$TARBALL")" && sha256sum -c "$(basename "$SHA_FILE")")

RELEASE_DIR="${BASE_DIR}/releases/${TAG}"
CURRENT_LINK="${BASE_DIR}/current"
PREVIOUS_TARGET=""

if [[ -L "$CURRENT_LINK" ]]; then
  PREVIOUS_TARGET="$(readlink -f "$CURRENT_LINK")"
fi

mkdir -p "$RELEASE_DIR"
tar -xzf "$TARBALL" -C "$RELEASE_DIR"

printf '==> [release] Instalando dependencias de producao em %s ...\n' "$RELEASE_DIR"
(cd "$RELEASE_DIR" && npm ci --omit=dev)

printf '==> [release] Alternando symlink atomico para %s ...\n' "$RELEASE_DIR"
ln -sfn "$RELEASE_DIR" "$CURRENT_LINK"

printf '==> [release] Reiniciando servico %s ...\n' "$SERVICE_NAME"
sudo systemctl restart "$SERVICE_NAME"

READY="false"
for _ in $(seq 1 30); do
  if curl -fsS "$READY_URL" >/dev/null 2>&1; then
    READY="true"
    break
  fi
  sleep 1
done

if [[ "$READY" != "true" ]]; then
  printf 'ERRO [release]: Healthcheck %s falhou apos deploy da tag %s!\n' "$READY_URL" "$TAG" >&2
  if [[ -n "$PREVIOUS_TARGET" && -d "$PREVIOUS_TARGET" ]]; then
    printf '==> [release] Executando rollback automatico para %s ...\n' "$PREVIOUS_TARGET" >&2
    ln -sfn "$PREVIOUS_TARGET" "$CURRENT_LINK"
    sudo systemctl restart "$SERVICE_NAME"
  fi
  exit 1
fi

printf '==> [release] Deploy da tag %s concluido e /readyz respondeu 200 OK!\n' "$TAG"
