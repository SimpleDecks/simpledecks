# Spec 05 — Backend Modular, Armazenamento & Dual-Mode (Local + VPS)

> **Status:** Aprovada (v1.0)  
> **Módulos alvo:** `server/`, `deploy/`  
> **ADRs relacionados:** [ADR-001](../docs/adr/ADR-001-arquitetura-web-first-dual-mode.md), [ADR-003](../docs/adr/ADR-003-estrategia-ia-openrouter-vps-sem-ia.md), [ADR-004](../docs/adr/ADR-004-seguranca-zero-innerhtml-postgres-roles.md)

---

## 1. Dual-Mode de Execução

| Característica | Modo Local (`APP_MODE=local`) | Modo VPS (`APP_MODE=vps`) |
| :--- | :--- | :--- |
| **Bind de rede** | `127.0.0.1` exclusivamente | `127.0.0.1` atrás de reverse proxy HTTPS (Caddy/Nginx) |
| **Autenticação** | Single-user local (sem login) | **Google OAuth 2.0** (PKCE + `state`) + visitantes em modo Demo somente-leitura/memória |
| **Persistência** | Local (PostgreSQL efêmero via `start-local.sh` ou modo 100% browser IndexedDB) | **PostgreSQL 18** com roles separados |
| **Assistente IA** | **Ativo** via OpenRouter + DeepSeek (`OPENROUTER_API_KEY` local) | **Desabilitado por padrão** (`AI_ENABLED=false`) — apenas demo + modelos prontos |

---

## 2. Módulos do Backend (`server/modules/`)

Cada módulo possui contrato explícito, rotas isoladas e testes independentes:

1. **`core/`:**
   - Validação *fail-fast* das variáveis de ambiente no boot (recusa subir em `APP_MODE=vps` se faltarem credenciais OAuth ou URLs de DB, ou se `SESSION_SECRET` for fraco).
   - Middleware de `request_id` (UUID), headers de segurança (`Content-Security-Policy`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `X-Frame-Options: DENY`), logger JSON estruturado e tratamento padronizado de erros.
2. **`auth/` (Google OAuth):**
   - Fluxo `GET /api/auth/google/start` → `GET /api/auth/google/callback` → `POST /api/auth/logout` → `GET /api/auth/session`.
   - Cookies de sessão `HttpOnly`, `SameSite=Lax`, `Secure` (em HTTPS), rotação de ID de sessão no login.
   - Conecta ao PostgreSQL usando exclusivamente o role `simpledeck_auth`.
3. **`library/`:**
   - CRUD de apresentações (`decks`), templates customizados (`layouts`) e revisões (`deck_revisions`).
   - Controle de concorrência otimista (`revision` integer) para evitar sobrescrita silenciosa entre abas.
   - Catálogo de **modelos prontos** (read-only built-in) disponível inclusive no modo Demo da VPS.
   - Conecta ao PostgreSQL usando exclusivamente o role `simpledeck_library`, sempre filtrando por `owner_id`.
4. **`assets/`:**
   - Upload e leitura de imagens (PNG, JPEG, WebP, SVG sanitizado) vinculadas a um deck.
   - Validação obrigatória por **magic bytes** (não confiar apenas em extensão/MIME) + limite de tamanho por arquivo (ex: 5 MB) e cota por usuário.
5. **`ai-gateway/`:**
   - `POST /api/ai/chat` (streaming SSE) e `GET /api/ai/status` (informa se IA está habilitada e qual modo está ativo).
   - Guardião de política: bloqueia com `403` sempre que `AI_ENABLED !== true`.
   - Implementa `OpenRouterProvider` (DeepSeek) com timeout, rate-limit e zero vazamento de chave/prompts em logs.
6. **`observability/`:**
   - `GET /healthz`: liveness leve (`200 OK` se o processo responde).
   - `GET /readyz`: readiness verificando conectividade com PostgreSQL (`SELECT 1`).
   - `GET /metrics`: métricas Prometheus restritas a loopback (`127.0.0.1`), nunca expostas pelo proxy público.

---

## 3. Banco de Dados (PostgreSQL 18 — Padrão SavorChess)

- Migrações SQL numeradas e idempotentes em `server/db/migrations/`:
  - `001-auth.sql` (`users`, `sessions`)
  - `002-library.sql` (`decks`, `layouts`, `deck_revisions`, `assets`)
- **Isolamento de Roles (privilégio mínimo):**
  - `simpledeck_auth`: acesso apenas a `users` e `sessions` (zero acesso a `decks`/`layouts`).
  - `simpledeck_library`: acesso apenas a `decks`, `layouts`, `deck_revisions`, `assets` (zero acesso a `sessions`).
- Verificação automatizada no CI via `server/db/check-isolation.sql` (espelhando o padrão de excelência do SavorChess).

---

## 4. Critérios de Aceitação
- [ ] `check-isolation.sql` passa em PostgreSQL 18 no CI confirmando que `simpledeck_auth` não lê `decks` e `simpledeck_library` não lê `sessions`.
- [ ] `APP_MODE=vps` recusa iniciar se `SESSION_SECRET` ou `GOOGLE_CLIENT_ID` estiverem ausentes, e força `AI_ENABLED=false` por padrão.
- [ ] Upload de arquivo malicioso renomeado para `.png` é rejeitado pela verificação de magic bytes.
