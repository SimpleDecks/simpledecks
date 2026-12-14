# Spec 06 — Qualidade, Segurança, Operação, Monitoramento, Continuidade & CI/CD

> **Status:** Aprovada (v2.0 — alinhada ao ADR-005)  
> **Módulos alvo:** `scripts/`, `.github/workflows/`, `deploy/`, `docs/operacao/`

---

## 1. Gate Único de Verificação (`scripts/verify.sh`)

Tanto no computador local quanto no GitHub Actions, **um único script** executa todas as verificações em ordem fail-fast:
1. **Scripts de Deploy:** `bash -n` em todos os scripts de `scripts/` e `deploy/`.
2. **Typecheck & Lint:** `tsc --noEmit` (frontend e backend) + ESLint.
3. **Testes Automatizados (`vitest`):**
   - Domínio (`.mdx` v2, LSD v2.1, paletas, fitting, remapeamento, linter, contrato JSON).
   - Renderização e exportação (`.pptx`, PDF, round-trip `.simpledeck.zip`).
   - Backend modular (`LocalWorkspaceStore`, `LocalWorkspaceManager`, `assets`, `ai-gateway` com `MockAIProvider`, `observability`).
   - **Guarda anti-XSS:** `no-innerhtml.test.ts`.
   - **Guarda anti-rede:** nenhum teste pode fazer chamadas externas reais.
4. **Build:** `vite build` + `build:server` + verificação de artefatos obrigatórios (`dist/index.html`, `dist-server/server/index.js`, `landing/index.html`) + smoke de importação ESM Node 22.
5. **Segurança & Privacidade:**
   - `gitleaks` (versão e SHA-256 fixados no CI) varrendo histórico e working tree.
   - Guarda anti-`.env`, guarda anti-`interno/`, ausência de caminhos absolutos de máquina e e-mails `noreply` em commits.

---

## 2. CI/CD (GitHub Actions)

### 2.1 `ci.yml` (em todo PR, push em `main` e cron semanal)
- Todas as GitHub Actions com **commit SHA completo pinado** (supply-chain hardening).
- Executa `Verify (Local = CI)` (`scripts/verify.sh`) e `Security Dependency Audit` (`npm audit --omit=dev --audit-level=high`).
- `permissions: { contents: read }` (privilégio mínimo).
- Em `main`, gera pacote imutável `simpledecks-<SHA>.tar.gz` + `.sha256` e faz upload como artefato (retenção 30 dias).

### 2.2 `release.yml` e `deploy.yml` (Releases + Deploy controlado com Rollback)
- `release.yml`: dispara por tag semântica `vX.Y.Z`, valida `scripts/verify.sh`, empacota `simpledecks-vX.Y.Z.tar.gz` + `.sha256` e publica a GitHub Release.
- `deploy.yml`: acionado manualmente (`workflow_dispatch`) informando uma tag `vX.Y.Z` (para deploy ou **rollback**), exigindo aprovação no environment `production` do GitHub.
- Valida checksum `SHA-256` antes de extrair e reiniciar o serviço `systemd` hardened (`ProtectSystem=strict`, usuário sem privilégios `simpledeck`) na VPS, checando `/readyz` após o restart (com rollback automático se falhar).

---

## 3. Monitoramento, Operação e Continuidade

- **Logs estruturados (JSON):** `timestamp`, `level`, `request_id`, `method`, `path`, `status`, `duration_ms`, `mode` (e `error_name`/`error_code` opcionais em falhas). **Proibido** logar tokens, chaves de API, PII ou conteúdo bruto de prompts/decks.
- **Healthchecks & Métricas:**
  - `/healthz` (`200 OK` — liveness) e `/readyz` (`200 OK` ou `503` — readiness).
  - `/metrics` (Prometheus restrito a `127.0.0.1`, bloqueado com `403` no Caddy).
- **Continuidade e Portabilidade:**
  - **Modo Local (Modelo 3):** apresentações vivem como arquivos texto reais `.mdx`/`.mdl` + `.simpledecks/state.sqlite` na pasta de trabalho escolhida pelo usuário, compatível com Git, Syncthing e backup convencional de arquivos, além de pacotes `.simpledeck.zip`.
  - **Modo VPS Pública:** serviço 100% stateless (zero banco de dados para backup ou migração); recuperação consiste em ativar qualquer tag validada via `deploy/release.sh`.

---

## 4. Self-Hosting Ubuntu e Container Opcional (`Dockerfile` / `compose.yml`)

- **Guia público (`docs/operacao/self-hosting-ubuntu.md`):**
  - Cobre os dois caminhos recomendados em Ubuntu 22.04/24.04 LTS:
    1. **Nativo (`Node 22 + systemd + Caddy`):** instalação leve (~25 MB RAM) usando `deploy/simpledeck-web.service` (`ProtectSystem=strict`, usuário dedicado `simpledeck`, loopback `127.0.0.1:3000`) e `deploy/Caddyfile` (HTTPS automático, bloqueio `/metrics` → `403`, remoção do header `Server`), atendendo tanto vitrine pública stateless (`APP_MODE=vps`, `AI_ENABLED=false`) quanto instância pessoal privada (`APP_MODE=local`).
    2. **Container (`Docker` / `Docker Compose`):** build multi-stage (`Dockerfile`) em imagem enxuta `node:22-alpine` executando como usuário não-root (`node`), com `HEALTHCHECK` nativo contra `/readyz` e `.dockerignore` bloqueando `.env`, `.local-data/`, `interno/` e `.git/`.
- **`compose.yml` com dois perfis claros (bind restrito a `127.0.0.1` no host):**
  - **Serviço padrão (`simpledecks`):** modo pessoal `APP_MODE=local` com volume montado em `/data` (`/data/workspace`, `/data/assets`, SQLite auxiliar em `/data/workspace/.simpledecks/state.sqlite`), `cap_drop: [ALL]` e `no-new-privileges:true`.
  - **Perfil `vps` (`simpledecks-vps`):** modo vitrine pública `APP_MODE=vps` (`AI_ENABLED=false`), filesystem raiz **`read_only: true`** + `tmpfs: [/tmp]`, `cap_drop: [ALL]` e `no-new-privileges:true` — zero escrita em disco garantida pelo kernel.
