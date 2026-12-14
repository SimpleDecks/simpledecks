# Spec 05 — Backend Modular, Armazenamento Local-First & VPS Stateless

> **Status:** Aprovada (v2.0 — alinhada ao ADR-005)  
> **Módulos alvo:** `server/`, `deploy/`, `src/storage/`  
> **ADRs relacionados:** [ADR-001](../docs/adr/ADR-001-arquitetura-web-first-dual-mode.md), [ADR-003](../docs/adr/ADR-003-estrategia-ia-openrouter-vps-sem-ia.md), [ADR-005](../docs/adr/ADR-005-local-first-filesystem-e-vps-stateless.md)

---

## 1. Dual-Mode de Execução (Sem Login, Sem OAuth, Sem Multi-Usuário)

| Característica | Modo Local (`APP_MODE=local`) | Modo VPS Pública (`APP_MODE=vps`) |
| :--- | :--- | :--- |
| **Bind de rede** | `127.0.0.1` exclusivamente | `127.0.0.1` atrás de reverse proxy HTTPS (Caddy/Nginx) |
| **Autenticação** | Single-user local (sem login) | **Vitrine pública stateless (sem login, sem contas, zero PII)** |
| **Persistência** | **Modelo 3: Pasta real no disco (`.mdx` + `.mdl` + `assets/`) + SQLite nativo (`node:sqlite`, `WAL`)** em `<pasta>/.simpledecks/state.sqlite` | **Stateless no servidor** (zero escrita em disco; `PUT /api/workspace`, `POST /api/workspace/location` e `/api/assets/upload` → `403`); visitante salva temporariamente no próprio navegador (`IndexedDB`) e exporta `.pptx`/PDF/`.zip` |
| **Assistente IA** | **Ativo** via OpenRouter + DeepSeek (`OPENROUTER_API_KEY` local) | **Desabilitado por padrão** (`AI_ENABLED=false` → `403`) — demonstração + `modelos-prontos` |

---

## 2. Módulos do Backend (`server/modules/`)

Cada módulo possui contrato explícito, rotas isoladas e testes independentes (100% Node.js 22 nativo, sem Express, sem ORM e sem banco externo):

1. **`core/`:**
   - Validação *fail-fast* das variáveis de ambiente no boot (`APP_MODE`, `PORT`, `HOST`, `AI_TIMEOUT_MS`).
   - Em `APP_MODE=vps`, defaults de persistência local (`aiHistoryDbPath`, `assetsDir`, `referenceDirsPath`, `workspaceDir`, `workspaceConfigPath`) assumem `:memory:` para operar com zero escrita em disco sob `ProtectSystem=strict` do `systemd`.
   - Middleware de `request_id` (UUID), headers de segurança (`Content-Security-Policy`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `X-Frame-Options: DENY`), logger JSON estruturado e serviço seguro de arquivos estáticos (`GET`/`HEAD` em `dist/` e `/landing/`, com redirecionamento `301` de `/landing` para `/landing/` preservando query string para resolução correta de assets relativos).
2. **`workspace/` (Modelo 3 — Pasta Real + SQLite auxiliar):**
   - `SIMPLEDECKS_WORKSPACE_DIR`: pasta real padrão para projetos (`.mdx`) e layouts customizados (`<projeto>/layouts/*.mdl`), default `.local-data/workspace` (suporta `~`).
   - `SIMPLEDECKS_WORKSPACE_CONFIG_PATH`: JSON (`0600`, default `.local-data/workspace-config.json`) persistindo a pasta escolhida pela interface (`Arquivo ▾ → Definir pasta de trabalho...`).
   - SQLite auxiliar por cofre em `<workspaceDir>/.simpledecks/state.sqlite` (`WAL`, `0600`) guardando metadados das pastas, seleção ativa, idioma, índice de arquivos gerenciados e Lixeira restaurável.
   - Proteção estrita anti-path-traversal, anti-symlink e bloqueio de raízes perigosas (`/`, `/etc`, `/usr`, `$HOME`, `~/.ssh`, `~/.gnupg`, `~/.aws`).
   - Endpoints:
     - `GET /api/workspace`: retorna `{ mode: 'filesystem+sqlite', workspaceDir, initialized, snapshot, stats }` em `local`; retorna `{ mode: 'browser-only', workspaceDir: null, initialized: false, snapshot: null }` em `vps`.
     - `PUT /api/workspace`: valida payload (`<= 8 MB`), sincroniza `.mdx`/`.mdl` no disco + SQLite em `local`; retorna `403 WORKSPACE_LOCAL_ONLY` em `vps`.
     - `POST /api/workspace/location`: troca a pasta de trabalho ao vivo (`{ path, copyCurrent? }`) em `local`; retorna `403 WORKSPACE_LOCAL_ONLY` em `vps`.
3. **`assets/`:**
   - Upload (`POST /api/assets/upload`), validação (`POST /api/assets/validate`), listagem (`GET /api/assets`) e leitura (`GET /api/assets/:file`) de imagens (PNG, JPEG, WebP, SVG sanitizado).
   - Validação obrigatória por **magic bytes** e teto de `5 MB`.
   - Em `APP_MODE=vps`, endpoints de escrita/listagem retornam `403`.
4. **`ai-gateway/`:**
   - `POST /api/ai/chat` (streaming SSE), `GET /api/ai/status`, `/api/ai/conversations*`, `/api/ai/reference-dirs*` e `/api/ai/external-decks*`.
   - Guardião de política: bloqueia com `403` sempre que `AI_ENABLED !== true` (padrão em `APP_MODE=vps`).
   - Implementa `OpenRouterProvider` (DeepSeek) com privacidade `data_collection: "deny"`, retry com backoff, timeout, rate-limit e zero vazamento de chaves/prompts em logs.
5. **`observability/`:**
   - `GET /healthz`: liveness leve (`200 OK`).
   - `GET /readyz`: readiness (`200 OK` ou `503`).
   - `GET /metrics`: métricas Prometheus restritas a loopback (`127.0.0.1`), bloqueadas com `403` no proxy público Caddy.

---

## 3. Critérios de Aceitação
- [x] `APP_MODE=vps` inicia sem nenhuma variável de OAuth ou PostgreSQL, força `AI_ENABLED=false` por padrão e bloqueia escrita em disco (`PUT /api/workspace`, `POST /api/workspace/location`, `POST /api/assets/upload` → `403`).
- [x] `APP_MODE=local` persiste `.mdx` e `.mdl` reais no disco + `.simpledecks/state.sqlite` (`0600`) com reconciliação de edições externas e troca de pasta ao vivo.
- [x] Upload de arquivo malicioso renomeado para `.png` é rejeitado pela verificação de magic bytes (`415`).
