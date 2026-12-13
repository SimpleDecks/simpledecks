# Spec 05 — Backend Modular, Armazenamento & Dual-Mode (Local + VPS)

> **Status:** Aprovada (v1.1 — atualizada pelo ADR-005)  
> **Módulos alvo:** `server/`, `deploy/`, `src/storage/`  
> **ADRs relacionados:** [ADR-001](../docs/adr/ADR-001-arquitetura-web-first-dual-mode.md), [ADR-003](../docs/adr/ADR-003-estrategia-ia-openrouter-vps-sem-ia.md), [ADR-004](../docs/adr/ADR-004-seguranca-zero-innerhtml-postgres-roles.md), [ADR-005](../docs/adr/ADR-005-local-first-filesystem-e-vps-stateless.md)

---

## 1. Dual-Mode de Execução

| Característica | Modo Local (`APP_MODE=local`) | Modo VPS Pública (`APP_MODE=vps`) |
| :--- | :--- | :--- |
| **Bind de rede** | `127.0.0.1` exclusivamente | `127.0.0.1` atrás de reverse proxy HTTPS (Caddy/Nginx) |
| **Autenticação** | Single-user local (sem login) | **Vitrine pública stateless (sem login/contas — ADR-005)** |
| **Persistência** | **Modelo 3: Pasta real no disco (`.mdx` + `.mdl` + `assets/`) + SQLite nativo (`node:sqlite`, `WAL`)** para estado auxiliar e Lixeira | **Stateless no servidor** (`PUT /api/workspace` → `403`); visitante salva temporariamente no próprio navegador (`IndexedDB`) e exporta `.pptx`/PDF/`.zip` |
| **Assistente IA** | **Ativo** via OpenRouter + DeepSeek (`OPENROUTER_API_KEY` local) | **Desabilitado por padrão** (`AI_ENABLED=false`) — apenas demonstração + `modelos-prontos` |

---

## 1.1 Módulo `workspace/` — Persistência Local em Pasta Real + SQLite (`ADR-005`)

- **Variáveis de ambiente (opcionais, com defaults seguros em `.local-data/`):**
  - `SIMPLEDECKS_WORKSPACE_DIR`: pasta real padrão onde projetos, `.mdx` e `.mdl` customizados são gravados (default: `.local-data/workspace`, permissão `0700`; suporta expansão de `~`).
  - `SIMPLEDECKS_WORKSPACE_CONFIG_PATH`: arquivo JSON local (`0600`, default `.local-data/workspace-config.json`) que persiste a pasta de trabalho escolhida pela interface (`Arquivo ▾ → Definir pasta de trabalho...`).
  - `SIMPLEDECKS_STATE_DB_PATH`: opcional; quando omitido, cada pasta de trabalho guarda seu próprio SQLite auxiliar em **`<workspaceDir>/.simpledecks/state.sqlite`** (padrão autossuficiente estilo `.obsidian/`, `PRAGMA journal_mode = WAL`, permissão `0600`). Quando explicitamente definida (ex.: `':memory:'` em testes), usa o caminho informado.
- **Estrutura de arquivos no disco (`<workspaceDir>`):**
  - Apresentações: `<projeto>/<arquivo>.mdx` (UTF-8 puro).
  - Layouts customizados de um projeto: `<projeto>/layouts/<layout>.mdl` (os 13 layouts padrão de `Layouts SimpleDecks` inalterados não são duplicados no disco).
  - Estado auxiliar do cofre: `.simpledecks/state.sqlite` (`0600`).
  - **Segurança anti-path-traversal e anti-raízes perigosas:** todo nome de pasta/arquivo é validado e resolvido com `realpath`/containment dentro de `<workspaceDir>`, rejeitando `..`, barras absolutas, caracteres nulos e symlinks que escapem da raiz. Ao trocar a pasta de trabalho, raízes de sistema e sensíveis (`/`, `/etc`, `/usr`, `/bin`, `/var`, `/proc`, `/sys`, `$HOME` direto, `~/.ssh`, `~/.gnupg`, `~/.aws`) são recusadas com `400 INVALID_WORKSPACE_PATH`.
  - **Preservação de arquivos externos:** o store só remove arquivos `.mdx`/`.mdl` previamente gerenciados que foram excluídos pelo usuário, jamais removendo `.git/`, `README.md` ou outros arquivos da pasta.
  - **Sincronização com edições externas:** ao ler o workspace (`GET /api/workspace`), o store reconcilia o estado do SQLite com o conteúdo atual dos `.mdx` e `<projeto>/layouts/*.mdl` no disco (refletindo edições feitas por Git, editores externos ou agentes de IA, além de descobrir novos arquivos `.mdx`/`.mdl` adicionados no disco).
- **Estado auxiliar no SQLite (`<workspaceDir>/.simpledecks/state.sqlite`):**
  - Tabela `workspace_meta`: `schema_version`, `catalog_version`, `locale`, `editor_open`, `selected_deck`, `selected_layout`, `deck_folders_json`, `layout_folders_json`, `renamed_builtins_json`, `updated_at`.
  - Tabela `managed_files`: índice dos caminhos relativos (`.mdx`/`.mdl`) gerenciados pelo estúdio (`rel_path`, `kind`, `updated_at`), garantindo remoção segura sem tocar arquivos externos.
  - Tabela `trash_items`: itens movidos para a Lixeira com payload completo para restauração em 1 clique.
- **Endpoints REST:**
  - `GET /api/workspace`:
    - Em `APP_MODE=local`: retorna `200` com `{ mode: 'filesystem+sqlite', workspaceDir, initialized, snapshot, stats }`.
    - Em `APP_MODE=vps`: retorna `200` com `{ mode: 'browser-only', workspaceDir: null, initialized: false, snapshot: null }`.
  - `PUT /api/workspace`:
    - Em `APP_MODE=local`: valida o `WorkspaceSnapshot` (teto de `8 MB`), sincroniza arquivos no disco + transação SQLite e retorna `200 { ok: true, mode: 'filesystem+sqlite', workspaceDir, updatedAt, stats }`.
    - Em `APP_MODE=vps`: retorna `403` com `{ error: 'WORKSPACE_LOCAL_ONLY' }` sem tocar o disco.
  - `POST /api/workspace/location`:
    - Em `APP_MODE=local`: recebe `{ path: string, copyCurrent?: boolean }`, valida o caminho (expandindo `~` e bloqueando raízes perigosas/symlinks inválidos), opcionalmente copia os `.mdx`/`.mdl` atuais para o destino sem sobrescrever arquivos existentes, persiste o novo `workspaceDir` em `workspace-config.json` (`0600`), troca a instância ativa do `LocalWorkspaceStore` ao vivo e retorna `200 { ok: true, workspaceDir, copiedFiles, initialized, snapshot, stats }`.
    - Em `APP_MODE=vps`: retorna `403` com `{ error: 'WORKSPACE_LOCAL_ONLY' }`.
- **Migração automática no frontend (`src/storage/server-store.ts`):**
  - No boot em modo local, se o servidor retornar `initialized: false`, o frontend lê eventuais dados legados do `IndexedDB` (ou cria o snapshot padrão se também estiver vazio) e grava imediatamente via `PUT /api/workspace`, migrando o usuário sem perda de dados.
  - Se o servidor retornar `mode: 'browser-only'` (VPS) ou estiver offline, o estúdio opera sobre `IndexedDB` transparentemente.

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
