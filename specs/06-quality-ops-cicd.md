# Spec 06 — Qualidade, Segurança, Operação, Monitoramento, Continuidade & CI/CD

> **Status:** Aprovada (v1.0)  
> **Módulos alvo:** `scripts/`, `.github/workflows/`, `deploy/`, `docs/operacao/`

---

## 1. Gate Único de Verificação (`scripts/verify.sh`)

Tanto no computador local quanto no GitHub Actions, **um único script** executa todas as verificações em ordem fail-fast:
1. **Typecheck & Lint:** `tsc --noEmit` (frontend e backend) + linter.
2. **Build:** `vite build` + verificação de artefatos obrigatórios (`dist/index.html`, `landing/`).
3. **Testes Automatizados (`vitest`):**
   - Domínio (`.mdx` v2, LSD v2.1, linter, contrato JSON).
   - Renderização e exportação (`.pptx`, round-trip `.simpledeck.zip`).
   - Backend modular (com `MockAIProvider` e mock/PostgreSQL efêmero).
   - **Guarda anti-XSS:** `no-innerhtml.test.ts`.
   - **Guarda anti-rede:** nenhum teste pode fazer chamadas externas reais.
4. **Segurança & Privacidade:**
   - `gitleaks` (versão e SHA-256 fixados no CI) varrendo histórico e working tree.
   - Verificação de ausência de termos/dados pessoais ou e-mails não-`noreply` em commits.
5. **Banco de Dados (quando Postgres disponível / no CI):**
   - Aplicação de todas as migrações em banco limpo + `server/db/check-isolation.sql` + smoke test de boot com runtime roles.
6. **Scripts de Deploy:** `bash -n` em todos os scripts de `scripts/` e `deploy/`.

---

## 2. CI/CD (GitHub Actions)

### 2.1 `ci.yml` (em todo PR e push em `main`)
- Todas as GitHub Actions com **commit SHA completo pinado** (supply-chain hardening, padrão Karu-Live).
- Serviço `postgres:18` efêmero com healthcheck.
- `permissions: { contents: read }` (privilégio mínimo).
- Em `main`, gera pacote imutável `simpledeck-web-<SHA>.tar.gz` + arquivo `.sha256` e faz upload como artefato (retenção 30 dias).

### 2.2 `deploy.yml` (Deploy controlado + Rollback)
- Acionado apenas por push de tag semântica `vX.Y.Z` (ou `workflow_dispatch` informando uma tag específica para **rollback**).
- Exige aprovação manual no environment `production` do GitHub.
- Valida checksum `SHA-256` antes de extrair e reiniciar o serviço `systemd` na VPS, checando `/readyz` após o restart (com rollback automático se o healthcheck falhar).

---

## 3. Monitoramento, Operação e Suporte

- **Logs estruturados (JSON):** `timestamp`, `level`, `request_id`, `method`, `path`, `status`, `duration_ms`, `mode`. **Proibido** logar tokens, cookies, chaves de API, PII ou conteúdo bruto de prompts/decks.
- **Healthchecks:**
  - `/healthz` (200 OK — liveness).
  - `/readyz` (200 OK ou 503 — valida conexão PostgreSQL).
- **Métricas (`/metrics`, apenas em `127.0.0.1`):** contagem de requisições HTTP por rota/status, latência p50/p95, exportações PPTX/PDF/ZIP, erros de validação.
- **Runbooks em `docs/operacao/`:**
  - `setup-local.md` (subir em 1 comando com `scripts/start-local.sh`)
  - `deploy-vps.md` (Caddy/Nginx HTTPS, systemd, PostgreSQL 18, Google OAuth)
  - `backup-restore.md` (política de backup + ensaio `scripts/restore-drill.sh`)
  - `incidentes.md` (diagnóstico rápido por `request_id`, rollback por tag)

---

## 4. Continuidade de Negócio
- **Backup automatizado:** dump diário criptografado do PostgreSQL 18 na VPS.
- **Restore Drill (`scripts/restore-drill.sh`):** script automatizado que sobe um cluster PostgreSQL temporário, restaura um dump, roda queries de integridade e valida o boot da aplicação.
- **Portabilidade do usuário:** exportação `.simpledeck.zip` permite ao usuário levar todos os seus dados para qualquer instância local ou futura ferramenta sem dependência da VPS.
