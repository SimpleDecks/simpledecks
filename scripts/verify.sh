#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

step() {
  printf '\n==> [verify] %s\n' "$1"
}

fail() {
  printf 'ERRO [verify]: %s\n' "$1" >&2
  exit 1
}

# 1. Validacao sintatica de scripts shell
step "Verificando sintaxe de scripts shell (bash -n)"
while IFS= read -r script_file; do
  bash -n "$script_file"
done < <(find scripts deploy -type f -name '*.sh' 2>/dev/null || true)

# 2. Typecheck e Lint
step "Rodando TypeScript estrito (typecheck)"
npm run typecheck

step "Rodando ESLint (lint)"
npm run lint

# 3. Testes automatizados (inclui guarda anti-XSS e guarda anti-rede)
step "Rodando suite de testes (vitest)"
npm test

# 4. Build de producao e checagem de artefatos
step "Rodando build de producao (vite build + server)"
npm run build
[[ -f dist/index.html ]] || fail "Artefato obrigatorio dist/index.html nao encontrado."
[[ -f dist-server/server/index.js ]] || fail "Artefato obrigatorio dist-server/server/index.js nao encontrado."
node -e "import('./dist-server/server/app.js').then((m) => { if (typeof m.createSimpleDeckServer !== 'function') process.exit(1); })"
if [[ -d landing ]]; then
  [[ -f landing/index.html ]] || fail "Diretorio landing/ existe sem landing/index.html."
fi

# 5. Guarda de privacidade (sem caminhos absolutos de maquina e e-mails noreply)
step "Verificando guarda de privacidade (caminhos absolutos e e-mails noreply)"
if git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  HOME_PATTERN='/(home|Users)/[A-Za-z0-9._-]+/'
  WIN_HOME_PATTERN='[A-Za-z]:\\Users\\[A-Za-z0-9._-]+\\'
  if git grep -nE "$HOME_PATTERN|$WIN_HOME_PATTERN" -- . ':!scripts/verify.sh' >/dev/null 2>&1; then
    git grep -nE "$HOME_PATTERN|$WIN_HOME_PATTERN" -- . ':!scripts/verify.sh' >&2
    fail "Encontrados caminhos absolutos de maquina em arquivos rastreados pelo Git."
  fi

  if git rev-parse --verify HEAD >/dev/null 2>&1; then
    BAD_EMAILS="$(
      git log --format='%H %ae %ce' | while read -r sha ae ce; do
        if [[ "$ae" != *noreply* ]] || [[ "$ce" != *noreply* ]]; then
          printf '%s author=%s committer=%s\n' "$sha" "$ae" "$ce"
        fi
      done
    )"
    if [[ -n "$BAD_EMAILS" ]]; then
      printf '%s\n' "$BAD_EMAILS" >&2
      fail "Encontrados commits com e-mail nao-noreply. Use e-mail noreply no repositorio publico."
    fi
  fi
fi

# 6. Varredura de segredos com gitleaks
step "Verificando segredos (gitleaks)"
if git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  if git ls-files --error-unmatch .env >/dev/null 2>&1; then
    fail "Arquivo .env esta rastreado pelo Git! Remova-o do indice imediatamente."
  fi
  if [[ -n "$(git ls-files interno)" ]]; then
    fail "Arquivos em interno/ estao rastreados pelo Git! Essa pasta e estritamente local e privada."
  fi
fi
if command -v gitleaks >/dev/null 2>&1; then
  for scan_dir in src server specs docs scripts deploy landing fixtures public .github; do
    if [[ -d "$scan_dir" ]]; then
      gitleaks dir --no-banner --redact "$scan_dir"
    fi
  done
  if git rev-parse --verify HEAD >/dev/null 2>&1; then
    gitleaks git --no-banner --redact .
    gitleaks git --no-banner --redact --staged .
  fi
else
  if [[ "${CI:-false}" == "true" ]]; then
    fail "gitleaks e obrigatorio no CI, mas nao foi encontrado no PATH."
  else
    printf 'AVISO [verify]: gitleaks nao encontrado localmente; pulando varredura local.\n'
  fi
fi

# 7. Verificacao de migracoes e isolamento PostgreSQL 18 (ativo a partir da Fase 4)
if [[ -d server/db/migrations && -f server/db/check-isolation.sql ]]; then
  step "Verificando migracoes e isolamento de roles no PostgreSQL 18"
  if [[ -n "${DATABASE_ADMIN_URL:-}" ]]; then
    command -v psql >/dev/null 2>&1 || fail "psql necessario quando DATABASE_ADMIN_URL esta definida."
    for migration in server/db/migrations/*.sql; do
      psql "$DATABASE_ADMIN_URL" -v ON_ERROR_STOP=1 -f "$migration"
    done
    psql "$DATABASE_ADMIN_URL" -v ON_ERROR_STOP=1 -f server/db/check-isolation.sql
  elif [[ "${CI:-false}" == "true" ]]; then
    fail "DATABASE_ADMIN_URL nao definida no CI com migracoes presentes."
  else
    printf 'AVISO [verify]: DATABASE_ADMIN_URL nao definida localmente; pulando checagem SQL.\n'
  fi
fi

printf '\n==> [verify] Tudo passou 100%% verde!\n'
