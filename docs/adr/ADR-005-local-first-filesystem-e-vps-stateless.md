# ADR-005: Persistência Local-First (Pasta Real + SQLite) e VPS Stateless sem Multi-Usuário

- **Status:** Aceito (evolui parcialmente o ADR-001 quanto à persistência e modo VPS)
- **Data:** 2026-12-13
- **Decisores:** Adriano (AkDev64)

## Contexto
Na v0.1.0, o estúdio persistia apresentações (`.mdx`), layouts customizados (`.mdl`) e a Lixeira exclusivamente no `IndexedDB` do navegador. Embora útil para demonstrações rápidas, depender do armazenamento do navegador traz riscos reais para uso contínuo: trocar de navegador ou porta oculta os projetos, limpar cache do navegador pode apagar dados, e agentes de IA de terminal, Git ou editores externos não enxergam os arquivos texto.

Ao mesmo tempo, para um projeto open-source focado em simplicidade e privacidade, manter contas multi-usuário, Google OAuth e banco PostgreSQL público na VPS adiciona complexidade operacional e custódia de dados pessoais de terceiros fora do objetivo do produto.

## Decisão
Adotar a arquitetura **Local-First em Pasta Real + SQLite auxiliar (Modelo 3)** para uso real e **VPS Stateless** para demonstração pública:

1. **Modo Local (`APP_MODE=local`, uso principal em `127.0.0.1` ou servidor privado do usuário):**
   - **Arquivos reais no disco (`SIMPLEDECKS_WORKSPACE_DIR`, padrão `.local-data/workspace`):** cada projeto vive como pasta real contendo seus arquivos `<projeto>/<deck>.mdx` e layouts customizados `<projeto>/layouts/<layout>.mdl` (sem poluir o disco com os 13 layouts padrão inalterados). Imagens continuam em `ASSETS_DIR` (`.local-data/assets`).
   - **SQLite nativo do Node.js 22 (`node:sqlite`, `SIMPLEDECKS_STATE_DB_PATH`, padrão `.local-data/workspace-state.sqlite`, modo `WAL`, permissão `0600`):** armazena estado estruturado auxiliar (metadados das pastas, seleção ativa, idioma, Lixeira com conteúdo restaurável e índice dos arquivos gerenciados), somando-se ao SQLite já existente do histórico de conversas de IA.
   - **Interoperabilidade nativa:** edições externas nos arquivos `.mdx`/`.mdl` feitas por Git, Syncthing, VS Code, Obsidian ou agentes de IA são refletidas automaticamente ao recarregar o workspace, sem sobrescrever arquivos não gerenciados (como `.git/` ou `README.md`).
   - **Migração transparente:** no primeiro carregamento com backend local ativo e workspace vazio no disco, o frontend migra automaticamente eventuais decks/layouts existentes no `IndexedDB` legado para o disco + SQLite, sem perda de dados.
2. **Modo VPS Pública (`APP_MODE=vps`, vitrine stateless):**
   - **Sem Google OAuth, sem contas e sem multi-usuário:** o servidor público não grava apresentações nem arquivos de visitantes no disco (`PUT /api/workspace` retorna `403 WORKSPACE_LOCAL_ONLY`, assim como `AI_ENABLED=false` bloqueia `/api/ai/chat` com `403`).
   - Visitantes testam o estúdio e os `modelos-prontos` no próprio navegador (`IndexedDB`) e podem exportar `.pptx`, PDF ou `.simpledeck.zip`.

## Consequências
- **Positivas:** independência total de navegador (Brave, Firefox, Chrome compartilham os mesmos arquivos), zero dependência npm adicional (`node:sqlite` nativo), compatibilidade nativa com Git/Syncthing/agentes externos, zero custódia de PII na VPS e redução expressiva da complexidade de self-hosting.
- **Negativas:** o scaffolding legado de OAuth/PostgreSQL multi-usuário deixa de fazer parte do produto e será removido em seguida na Issue #13 (`v0.1.1`).
