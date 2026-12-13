# Changelog — SimpleDecks

Todas as mudanças notáveis deste projeto são documentadas neste arquivo, seguindo [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/) e [Versionamento Semântico](https://semver.org/lang/pt-BR/).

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
