<p align="center">
  <img src="public/simpledecks-logo.svg" alt="SimpleDecks Logo" width="84" height="84" />
</p>

<h1 align="center">SimpleDecks</h1>

<p align="center">
  <strong>LLM-first Slide Studio</strong> — crie, apresente e exporte slides profissionais a partir de
  <strong>Markdown (<code>.mdx</code>)</strong>, grades visuais <strong>LSD (<code>.mdl</code>)</strong> e diagramas <strong>Mermaid</strong>.
</p>

<p align="center">
  <em>Create, present, and export professional decks from plain-text Markdown (<code>.mdx</code>), ASCII LSD grids (<code>.mdl</code>), and Mermaid diagrams — with live dual-editor sync and editable PPTX/PDF/ZIP export.</em>
</p>

<p align="center">
  <a href="https://github.com/SimpleDecks/simpledecks/actions/workflows/ci.yml"><img src="https://github.com/SimpleDecks/simpledecks/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-629924.svg" alt="MIT License" /></a>
  <img src="https://img.shields.io/badge/node-%3E%3D22-302e2b.svg" alt="Node 22+" />
  <img src="https://img.shields.io/badge/TypeScript-strict-d4962a.svg" alt="TypeScript Strict" />
  <img src="https://img.shields.io/badge/version-v0.1.1-d4962a.svg" alt="v0.1.1" />
</p>

---

## Por que o SimpleDecks? / Why SimpleDecks?

Apresentações tradicionais prendem conteúdo e design em arquivos binários difíceis de versionar e quase impossíveis de co-criar com precisão junto a LLMs. O **SimpleDecks** separa completamente:

- **Conteúdo em texto puro ([`.mdx` — Guia Rápido](docs/GUIA_MDX.md)):** Markdown limpo com frontmatter YAML (`default_layout`, `palette`, `aspect_ratio`, `theme`), blocos nomeados (`:: t`, `:: a`, `:: b`), notas do apresentador (`:: notes`) e diagramas `mermaid`.
- **Layout visual em grade ASCII ([`.mdl` LSD — Guia Rápido](docs/GUIA_MDL.md)):** matriz legível por humanos e LLMs (`[ t | t | t | t ]` / `[ a | a | b | b ]`) que traduz **1:1** para CSS Grid no palco e para caixas posicionadas matematicamente no PowerPoint (`.pptx`).
- **Zero vendor lock-in:** tudo é arquivo texto + pacote portável `.simpledeck.zip` (incluindo layouts e imagens `assets/*`).

---

## Destaques da v0.1.1

- **Persistência local-first em pasta real (`.mdx` + `.mdl` + SQLite auxiliar):** seus projetos vivem como arquivos texto reais no diretório escolhido (trocável ao vivo em `Arquivo ▾ → Definir pasta de trabalho...`), prontos para Git, Syncthing ou backup simples, com banco auxiliar em `<pasta>/.simpledecks/state.sqlite`. Em servidores públicos (`APP_MODE=vps`), roda como vitrine 100% stateless sem banco externo nem login.

- **Edição simultânea `.mdx` + `.mdl` com palco ao vivo no centro:**
  - **Barra lateral esquerda:** árvore de projetos/apresentações (`.mdx`) + **Editor `.mdx`** ao vivo.
  - **Área central:** palco 16:9 / 4:3 ao vivo, seletor de layout escopado por projeto, alertas de encaixe (`Ajustar encaixe`) e modo **Apresentar (`F5`)**.
  - **Barra lateral direita:** árvore escopada de **Layouts** (projeto atual + `Layouts SimpleDecks`), **mini-prévia visual da grade LSD** na base com aplicação em 1 clique, botão **Importar de outro projeto**, **Editor `.mdl`** acompanhando o slide atual e **Personalizar neste projeto** para clonar layouts padrão sem alterar a biblioteca base.
- **Click-to-Source nos dois editores:** clique em qualquer região do slide no palco (ex.: título, coluna, rodapé) e os editores abertos rolam e destacam simultaneamente o trecho exato no `.mdx` e as regras/grade no `.mdl`.
- **13 layouts oficiais + 5 paletas desacopladas:** altere as cores de uma apresentação inteira via `palette:` sem duplicar arquivos `.mdl`, com remapeamento automático de blocos ao trocar de layout.
- **Exportação e portabilidade reais:**
  - **PowerPoint editável (`.pptx`):** caixas de texto e tabelas nativas + Mermaid em PNG 3× + imagens locais embutidas.
  - **PDF nativo 16:9 / 4:3** via folha `@media print`.
  - **Pacote portável (`.simpledeck.zip`):** exporta e reimporta `.mdx`, `.mdl` e imagens `assets/*`.
- **Assistente IA opcional (modo local):** integração via OpenRouter + DeepSeek com histórico em SQLite, diff/Undo, checkpoints de custo a cada 10 ciclos, comando `/add-dir` somente leitura e extração de `.pptx`/`.pdf`. Em instâncias públicas (`APP_MODE=vps`), a IA permanece desabilitada por padrão (`AI_ENABLED=false`).
- **Segurança por design:** zero `innerHTML` em todo o frontend (garantido por teste automatizado), SVG sanitizado no Mermaid, testes 100% offline e varredura `gitleaks` no CI.

---

## Exemplo rápido: `.mdx` + `.mdl`

<table>
<tr>
<th width="50%">Apresentação (<code>visao-geral.mdx</code>)</th>
<th width="50%">Layout LSD (<code>duas-colunas.mdl</code>)</th>
</tr>
<tr>
<td>

```markdown
---
title: Arquitetura SimpleDecks
default_layout: duas-colunas.mdl
palette: azul-camadas
aspect_ratio: 16:9
theme: dark
---

:: t
# Conteúdo e Layout Separados

:: a
### Texto puro (`.mdx`)
- Versionável no Git
- Fácil de editar com LLMs
- Suporta tabelas e Mermaid

:: b
### Grade visual (`.mdl`)
- Matriz ASCII 1:1 com CSS Grid
- Exportação fiel para `.pptx`
- Reutilizável por projeto
```

</td>
<td>

```text
[ t | t | t | t ]
[ a | a | b | b ]
[ a | a | b | b ]

default.bgcolor="#161512"
default.fontcolor="#e0dedb"
default.font="Inter"
default.padding="32,48,32,48"

t.h1.fontcolor="#d4962a"
t.h1.fontsize="52"
a.bgcolor="#262421"
b.bgcolor="#302e2b"
```

</td>
</tr>
</table>

> **Guias rápidos de referência:**
> - [**Guia Rápido de Markdown (`.mdx`)**](docs/GUIA_MDX.md) — frontmatter, separação de slides, blocos `::`, tabelas, Mermaid e `:: notes`.
> - [**Guia Rápido de Layouts LSD (`.mdl`)**](docs/GUIA_MDL.md) — regras da grade ASCII, propriedades de estilo, tokens Markdown e os 13 layouts oficiais.

---

## Início Rápido / Quick Start

**Pré-requisitos:** Node.js `>= 22.0.0` e `npm` (no Windows, use Git Bash ou WSL — ou rode via Docker Compose abaixo).

```bash
git clone https://github.com/SimpleDecks/simpledecks.git
cd simpledecks
npm ci
npm run start:local    # inicia backend (127.0.0.1:3000) + estúdio (127.0.0.1:5173)
```

Abra `http://127.0.0.1:5173` no navegador e experimente também a pasta **`modelos-prontos`** (roteiros executivos, orçamento, produto, tecnologia e aula funcionando 100% offline, sem precisar de IA).

### Ativando o Assistente de IA local (OpenRouter)

O SimpleDecks funciona completamente sem IA, mas você pode habilitar o assistente conversacional na sua máquina usando a sua própria chave da **OpenRouter**:

1. Crie uma chave em [openrouter.ai/keys](https://openrouter.ai/keys) (adicione créditos na sua conta ou escolha um modelo compatível).
2. Copie o arquivo de exemplo e cole a sua chave no `.env` local (nunca versionado pelo Git):

   ```bash
   cp .env.example .env
   ```

   ```dotenv
   OPENROUTER_API_KEY=sk-or-v1-sua-chave-aqui
   # Opcional: qualquer modelo disponível na OpenRouter
   OPENROUTER_MODEL=deepseek/deepseek-v4.1-flash
   ```

3. Inicie (ou reinicie) o estúdio com `npm run start:local` (ou `docker compose up -d --build`). Em modo local (`APP_MODE=local`), a IA é ativada automaticamente assim que `OPENROUTER_API_KEY` está preenchida — o terminal confirma `Status IA: {"enabled":true,...}`.

> **Privacidade e controle de custo:** sua chave fica restrita ao backend local (nunca enviada ao navegador), toda chamada envia `data_collection: "deny"`, e tarefas longas pausam automaticamente a cada 10 ciclos mostrando o gasto real em USD antes de continuar. Veja mais detalhes no [Guia de Setup Local](docs/operacao/setup-local.md).

### Docker Compose (opcional)

Se preferir rodar via **Docker Compose** (modo pessoal com pasta real montada ou vitrine pública stateless), consulte o [Guia de Self-Hosting (Ubuntu + Docker)](docs/operacao/self-hosting-ubuntu.md):

```bash
docker compose up -d --build                                    # modo pessoal em http://127.0.0.1:3000
docker compose --profile vps up -d --build simpledecks-vps      # vitrine stateless em http://127.0.0.1:8080
```

Para rodar a suíte completa de verificação (`typecheck`, `lint`, testes, build, privacidade e `gitleaks`):

```bash
npm run verify
```

---

## Arquitetura do Repositório

```text
simpledecks/
├── src/
│   ├── domain/       # Motor puro (.mdx, LSD .mdl, paletas, fitting, remapeamento) — zero DOM/rede
│   ├── render/       # Palco virtual 1920×1080 / 1440×1080, Mermaid sanitizado e tela cheia (F5)
│   ├── editor/       # Histórico Undo/Redo e localizador Click-to-Source (.mdx / .mdl)
│   ├── export/       # Exportadores PPTX editável, PDF print e .simpledeck.zip com assets/*
│   ├── storage/      # Persistência local (pasta real + SQLite via backend local; fallback IndexedDB na VPS)
│   ├── ui/           # Shell simétrico, superfícies de editor, ícones e seletor visual de layouts
│   └── i18n/         # Interface bilíngue PT-BR / EN
├── server/           # Backend Node.js 22 modular (workspace pasta+SQLite, assets, AI gateway, extrator PPTX/PDF)
├── specs/            # Especificações executáveis (Spec-Driven Development)
├── docs/             # ADRs, Plano Mestre SDD e guia de setup local
├── public/           # Logo oficial, favicon e avatar
├── deploy/           # systemd hardened (ProtectSystem=strict), Caddyfile e release.sh com rollback
├── Dockerfile        # Build multi-stage Node 22 Alpine (usuário não-root + healthcheck /readyz)
├── compose.yml       # Docker Compose opcional (modo pessoal local-first e perfil vps stateless)
└── scripts/          # verify.sh (porta única Local = CI) e start-local.sh
```

---

## Documentação e Comunidade

- [**Guia Rápido de Markdown (`.mdx`)**](docs/GUIA_MDX.md) — referência direta para escrever apresentações
- [**Guia Rápido de Layouts LSD (`.mdl`)**](docs/GUIA_MDL.md) — referência direta para ler e criar grades visuais
- [**Guia Completo de Funcionalidades (com capturas de tela)**](docs/GUIA_FUNCIONALIDADES.md)
- [Guia de Setup Local](docs/operacao/setup-local.md)
- [Guia Público de Self-Hosting (Ubuntu + Docker)](docs/operacao/self-hosting-ubuntu.md)
- [Como Contribuir (PT / EN)](CONTRIBUTING.md)
- [Código de Conduta](CODE_OF_CONDUCT.md)
- [Política de Segurança](SECURITY.md)
- [Especificações SDD](specs/) · [ADRs](docs/adr/) · [Plano Mestre](docs/PLANO_MESTRE_SDD.md)
- [Changelog](CHANGELOG.md)
- [Regras para Agentes de IA](AGENTS.md)

Contribuições são muito bem-vindas! Se quiser propor uma melhoria, criar um novo layout LSD ou ajudar na Fase 2 (`simpledeck-cli`), abra uma [Issue](https://github.com/SimpleDecks/simpledecks/issues) ou leia o [CONTRIBUTING.md](CONTRIBUTING.md).

---

## Licença / License

Distribuído sob a licença **[MIT](LICENSE)**.  
Copyright © 2026 Adriano (AkDev64) e contribuidores do SimpleDecks.
