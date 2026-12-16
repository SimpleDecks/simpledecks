# Changelog — SimpleDecks

Todas as mudanças notáveis deste projeto são documentadas neste arquivo, seguindo [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/) e [Versionamento Semântico](https://semver.org/lang/pt-BR/).

## [0.1.1] — 2026-12-15

Consolidação da arquitetura **Local-First em pasta real + SQLite auxiliar**, **modo VPS 100% stateless**, suporte opcional a **Docker Compose** e onboarding claro para configuração da chave **OpenRouter**.

### Adicionado
- **Persistência local-first em pasta real no disco (`ADR-005`):** apresentações `.mdx`, layouts customizados (`<projeto>/layouts/*.mdl`) e `assets/` gravados diretamente na pasta de trabalho (`SIMPLEDECKS_WORKSPACE_DIR`), acompanhados por banco SQLite auxiliar em `<pasta>/.simpledecks/state.sqlite` (`node:sqlite`, WAL, `0600`), migração automática de dados legados do `IndexedDB` e seletor ao vivo em `Arquivo ▾ → Definir pasta de trabalho...`.
- **Self-hosting Ubuntu e Docker Compose opcional:** `Dockerfile` multi-stage `node:22-alpine` (usuário não-root `node` e `HEALTHCHECK` em `/readyz`), `.dockerignore`, `compose.yml` (modo pessoal local-first `/data` e perfil `vps` stateless `read_only: true`) e guia público em `docs/operacao/self-hosting-ubuntu.md`.
- **Documentação e onboarding OpenRouter:** [Guia Completo de Funcionalidades](docs/GUIA_FUNCIONALIDADES.md) ilustrado com 6 capturas reais (dados sintéticos), modal "Sobre" reescrito em PT/EN e passo a passo dedicado de configuração da chave `OPENROUTER_API_KEY` no `README.md` e em `docs/operacao/setup-local.md`.

### Alterado
- **Modo VPS 100% stateless (`APP_MODE=vps`):** removida toda a camada legada de PostgreSQL 18 e Google OAuth; instâncias públicas operam sem banco externo, sem escrita em disco (`ProtectSystem=strict` / `:memory:`) e com `AI_ENABLED=false` por padrão.
- **Ativação simplificada da IA local:** `.env.example` e `compose.yml` não forçam mais `AI_ENABLED=false` em modo local — basta preencher `OPENROUTER_API_KEY` para ativar automaticamente no boot; mensagens de aviso da interface e da API atualizadas para indicar `.env` + `npm run start:local`.
- **Barra superior e importação reorganizadas:** removida a ação legada `Abrir pasta local`, separados os botões/modais `Exportar` e `Importar` no topo e centralizada a importação `.pptx`/`.pdf` no modal `Importar`.

### Corrigido
- **Streaming SSE da IA (`Error in input stream`):** corrigido timeout do proxy no Vite 8, aplicados `requestTimeout = 0`, `X-Accel-Buffering: no`, `flushHeaders()`, `TCP_NODELAY`, heartbeat de 5s, retry com backoff no `OpenRouterProvider` e mensagens amigáveis no cliente.
- **Roteamento estático e landing page:** redirecionamento `301` de `/landing` para `/landing/`, suporte a requisições `HEAD` em `dist/` e `/landing/`, e marca unificada para **SimpleDecks**.

## [0.1.0] — 2026-12-13

Primeira versão pública open-source do **SimpleDecks**.

### Adicionado
- **Domínio puro (`.mdx` v2 + LSD `.mdl` v2.1):**
  - Parser completo de Markdown para apresentações com frontmatter YAML (`default_layout`, `palette`, `aspect_ratio`, `theme`), blocos nomeados (`:: <id>`), notas do apresentador (`:: notes`), tabelas e diagramas `mermaid`.
  - Parser de grades ASCII LSD (`[ t | t ] / [ a | b ]`) com estilos por bloco e por token (`h1`, `h2`, `p`, `li`, `blockquote`, `code`), validação de geometria e proteção de URLs.
  - **13 layouts oficiais (`Layouts SimpleDecks`)**, **5 paletas de cores desacopladas**, motor de **remapeamento orgânico de blocos** e estimador de **fitting** (`Ajustar encaixe`).
- **Estúdio visual com barras laterais simétricas e edição simultânea:**
  - **Barra esquerda (Apresentações `.mdx`):** árvore de pastas/projetos + Editor `.mdx` ao vivo com Undo/Redo, `+ Imagem`, salvamento (`Ctrl+S`) e diagnósticos.
  - **Palco central 16:9 / 4:3 ao vivo:** renderização sem `innerHTML`, modo apresentação em tela cheia (`F5`), seletor de layout escopado por projeto e pasta `modelos-prontos`.
  - **Barra direita (Layouts `.mdl`):** árvore escopada (projeto atual + `Layouts SimpleDecks`), **mini-prévia visual fixa** da grade LSD com paleta ativa, **Importar layouts de outro projeto** (todos ou uma tela), **Editor `.mdl`** acompanhando o slide ativo e **Personalizar neste projeto** para clonar layouts padrão protegidos.
  - **Click-to-Source:** clicar em qualquer área do slide no palco destaca simultaneamente as linhas correspondentes nos editores `.mdx` e `.mdl` que estiverem abertos.
- **Exportação e portabilidade (Zero Lock-in):**
  - Exportação para **PowerPoint editável (`.pptx`)** com caixas de texto/tabelas nativas, Mermaid em PNG 3× e imagens `assets/*` embutidas.
  - Exportação para **PDF 16:9 / 4:3** via `@media print`.
  - Exportação e importação de pacotes portáveis **`.simpledeck.zip`** incluindo `manifest.json`, `.mdx`, `.mdl` e `assets/*`.
- **Assistente IA local opcional + extração `.pptx` / `.pdf`:**
  - Integração via OpenRouter + DeepSeek em modo local (`AI_ENABLED=true`), com histórico SQLite, diff/Undo, checkpoints de custo a cada 10 ciclos, `/add-dir` somente leitura e extrator determinístico + IA para `.pptx` e `.pdf`.
  - Desabilitado por padrão em modo público (`APP_MODE=vps`, `AI_ENABLED=false`).
- **Qualidade, Segurança e CI/CD:**
  - Identidade visual oficial SimpleDecks (logo vetorial, favicon e avatar 512×512).
  - Porta única `scripts/verify.sh`, guarda anti-XSS (`no-innerhtml.test.ts`), guarda de privacidade, `gitleaks` fixado por SHA-256, isolamento PostgreSQL 18 e workflows GitHub Actions (CI, auditoria de dependências e GitHub Releases por tag `vX.Y.Z`).
