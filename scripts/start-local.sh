#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

# Carrega .env local (se existir) sem jamais imprimir segredos
if [[ -f "$ROOT_DIR/.env" ]]; then
  set -a
  # shellcheck disable=SC1091
  source "$ROOT_DIR/.env"
  set +a
fi

export APP_MODE="${APP_MODE:-local}"
export HOST="${HOST:-127.0.0.1}"
export PORT="${PORT:-3000}"

printf '==> [simpledeck] Compilando backend local...\n'
npm run build:server >/dev/null

SERVER_PID=""
cleanup() {
  if [[ -n "$SERVER_PID" ]] && kill -0 "$SERVER_PID" 2>/dev/null; then
    kill "$SERVER_PID" 2>/dev/null || true
    wait "$SERVER_PID" 2>/dev/null || true
  fi
}
trap cleanup INT TERM EXIT

printf '==> [simpledeck] Iniciando servidor local em http://%s:%s ...\n' "$HOST" "$PORT"
node dist-server/server/index.js &
SERVER_PID="$!"

# Aguarda /healthz responder garantindo que o processo iniciado continua vivo (evita falar com servidor antigo na porta)
for _ in $(seq 1 30); do
  if ! kill -0 "$SERVER_PID" 2>/dev/null; then
    printf 'ERRO [simpledeck]: O backend encerrou inesperadamente (verifique se a porta %s ja esta em uso).\n' "$PORT" >&2
    exit 1
  fi
  if curl -fsS "http://${HOST}:${PORT}/healthz" >/dev/null 2>&1; then
    break
  fi
  sleep 0.2
done

if ! kill -0 "$SERVER_PID" 2>/dev/null || ! curl -fsS "http://${HOST}:${PORT}/healthz" >/dev/null 2>&1; then
  printf 'ERRO [simpledeck]: Backend nao respondeu em http://%s:%s/healthz\n' "$HOST" "$PORT" >&2
  exit 1
fi

AI_STATUS_JSON="$(curl -fsS "http://${HOST}:${PORT}/api/ai/status" 2>/dev/null || true)"
printf '==> [simpledeck] Backend pronto! Status IA: %s\n' "${AI_STATUS_JSON:-desconhecido}"
printf '==> [simpledeck] Subindo estudio em http://127.0.0.1:5173 (Ctrl+C encerra ambos)\n'
npm run dev
