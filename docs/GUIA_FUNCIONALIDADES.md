# Guia Completo de Funcionalidades — SimpleDecks

> **Versão documentada:** `v0.1.1`  
> **Proposta:** estúdio de apresentações em texto puro (*LLM-first*) criado para agilizar a construção de slides com **Markdown (`.mdx`)**, grades visuais **LSD (`.mdl`)**, diagramas **Mermaid** e **agentes de IA** — sem *vendor lock-in*.

---

## Sumário

1. [Por que o SimpleDecks é simples e rápido](#1-por-que-o-simpledecks-é-simples-e-rápido)
2. [Visão geral do estúdio (3 áreas simétricas)](#2-visão-geral-do-estúdio-3-áreas-simétricas)
3. [Projetos, pastas locais, modelos prontos e Lixeira](#3-projetos-pastas-locais-modelos-prontos-e-lixeira)
4. [Conteúdo em Markdown (`.mdx`) e diagramas Mermaid](#4-conteúdo-em-markdown-mdx-e-diagramas-mermaid)
5. [Layouts em grade ASCII (`.mdl`), edição simultânea e Click-to-Source](#5-layouts-em-grade-ascii-mdl-edição-simultânea-e-click-to-source)
6. [13 layouts oficiais, mini-prévia, remapeamento e 5 paletas](#6-13-layouts-oficiais-mini-prévia-remapeamento-e-5-paletas)
7. [Assistente de IA local e conversão de `.pptx` / `.pdf`](#7-assistente-de-ia-local-e-conversão-de-pptx--pdf)
8. [Modo Apresentação (`F5`) e atalhos de teclado](#8-modo-apresentação-f5-e-atalhos-de-teclado)
9. [Exportação e portabilidade (`.pptx`, PDF e `.simpledeck.zip`)](#9-exportação-e-portabilidade-pptx-pdf-e-simpledeckzip)
10. [Idioma (`PT`/`EN`), modo Local vs. VPS e segurança por design](#10-idioma-pten-modo-local-vs-vps-e-segurança-por-design)

---

## 1. Por que o SimpleDecks é simples e rápido

Ferramentas tradicionais misturam texto, posicionamento manual e estilo dentro de arquivos binários pesados. Isso torna cada ajuste lento e dificulta o trabalho com Git ou com agentes de IA.

O **SimpleDecks** resolve isso separando a apresentação em três camadas simples de texto puro:

| Camada | Arquivo / Chave | Papel |
| :--- | :--- | :--- |
| **Conteúdo** | `.mdx` | Texto em Markdown, tabelas, imagens, notas do apresentador (`:: notes`) e diagramas Mermaid. |
| **Estrutura visual** | `.mdl` (LSD) | Grade matricial ASCII legível (`[ t \| t ]` / `[ a \| b ]`) com estilos e proporções traduzidos 1:1 para CSS Grid e PowerPoint. |
| **Identidade de cor** | `palette:` | 5 paletas desacopladas aplicadas à apresentação inteira sem duplicar arquivos `.mdl`. |

Essa arquitetura torna cada apresentação:
- **Rápida de escrever** em Markdown puro, sem perder tempo alinhando caixas no mouse;
- **Natural para agentes de IA**, que leem, criam e revisam `.mdx` e `.mdl` com validação determinística antes de aplicar qualquer mudança;
- **Versionável e portável**, pronta para Git, PowerPoint editável (`.pptx`), PDF 16:9/4:3 e pacote `.simpledeck.zip`.

---

## 2. Visão geral do estúdio (3 áreas simétricas)

![Visão geral do estúdio SimpleDecks](assets/01-visao-geral-estudio.png)

A interface adota um layout escuro focado no slide, organizado em uma barra superior enxuta e três áreas simétricas:

- **Barra superior (`44px`):**
  - **`Arquivo ▾`:** organizado em **Apresentações** (`Nova apresentação`, `Abrir (.mdx / .zip)...`), **Layouts** (`Novo layout`, `Abrir (.mdl)...`) e, no modo local, **Pasta de trabalho** (`Definir pasta de trabalho...`).
  - **`Paleta`:** aplica uma paleta de cores sobre toda a apresentação sem editar o `.mdl`.
  - **`Exportar`:** abre o modal dedicado de exportação (`.pptx`, PDF e `.simpledeck.zip`).
  - **`Importar`:** ao lado de `Exportar`, centraliza a importação de `.simpledeck.zip` / `.mdx` / `.mdl` e a importação Visual → Texto de arquivos `.pptx` e `.pdf`.
  - **`Apresentar (F5)`:** entra em tela cheia.
  - **`Lixeira`:** recupera ou elimina definitivamente apresentações e layouts excluídos.
  - **`PT / EN`:** alterna instantaneamente todo o idioma da interface sem perder o estado aberto.
- **Barra lateral esquerda — Apresentações (`.mdx`):**
  - Alterna entre a árvore de projetos (`Apresentações`) e o **`Editor .mdx`** ao vivo.
  - Colapsável em uma rail fina (`44px`) com ícones de acesso rápido e divisória vertical redimensionável (`240px–680px`).
  - **Rodapé com a marca `SimpleDecks`:** exibe o logo oficial, a versão e o modo (`Local` ou `VPS`) e abre o modal **Sobre o SimpleDecks**.
- **Área central — Palco ao vivo + Barra de IA:**
  - Renderiza o slide ativo em escala fiel (`1920×1080` para `16:9` ou `1440×1080` para `4:3`).
  - Abaixo do palco ficam a navegação (`Anterior` / `Slide X / Y` / `Próximo`), o **seletor de layout do slide atual**, alertas acionáveis (`Adaptar blocos` / `Ajustar encaixe`) quando necessários e o botão `Apresentar (F5)`.
  - Na base fica a barra de interação com o **Assistente de IA** e o botão de ajuda rápida (`?`).
- **Barra lateral direita — Layouts (`.mdl`):**
  - 100% simétrica à barra esquerda, com abas `Layouts` e `Editor .mdl`, rail colapsável (retraída no boot para maximizar o palco) e divisória vertical redimensionável.

---

## 3. Projetos, pastas locais, modelos prontos e Lixeira

- **Pastas de projeto fixadas:** organize seus `.mdx` por projeto/tema na barra esquerda. Clique com o botão direito ou pressione **`F2`** para renomear, e clique em `×` para enviar à **Lixeira** com confirmação.
- **Nova apresentação com esquema de layouts:** ao criar uma nova apresentação, você pode escolher uma pasta existente ou criar uma nova pasta no ato, definindo se ela usará:
  1. Os layouts padrão (**`Layouts SimpleDecks`**);
  2. Um **esquema próprio** (cópia editável naquela pasta); ou
  3. Os layouts **clonados de outro projeto**.
- **Biblioteca `modelos-prontos` (100% offline, sem IA):** o estúdio já vem com 9 roteiros sintéticos prontos para adaptar:
  - `pitch-clean.mdx` · `diagrama-mermaid.mdx` · `revisao-orcamentaria.mdx` · `relato-executivo.mdx` · `proposta-produto.mdx` · `planejamento.mdx` · `controle-projeto.mdx` · `arquitetura-tecnica.mdx` · `aula-com-pratica.mdx`
- **Persistência em pasta real no disco + SQLite auxiliar (modo local):** no modo local (`npm run start:local`), suas apresentações não ficam presas ao navegador. Cada projeto é gravado como arquivos reais no disco (`<projeto>/<deck>.mdx` e `<projeto>/layouts/<layout>.mdl`), acompanhado de um banco SQLite auxiliar em `<pasta>/.simpledecks/state.sqlite` (estilo `.obsidian/`, guardando metadados das pastas, preferências e Lixeira):
  - **Independência de navegador:** abra o estúdio no Brave, Firefox ou Chrome e veja exatamente os mesmos projetos, mesmo após limpar dados do navegador.
  - **Compatível com Git, Syncthing e agentes de IA:** edições feitas diretamente nos arquivos `.mdx`/`.mdl` no disco são refletidas automaticamente ao recarregar o estúdio, sem jamais apagar arquivos externos (como `.git/` ou `README.md`).
  - **Como escolher ou trocar a pasta de trabalho:**
    1. **Pela interface (recomendado):** clique em **`Arquivo ▾ → Definir pasta de trabalho...`**, informe o caminho desejado (aceita `~/SimpleDecks` ou caminho completo) e marque a opção **"Copiar apresentações e layouts atuais para a nova pasta"** se quiser migrar seu acervo atual sem sobrescrever nada — ou desmarque para alternar para outra pasta já existente. A mudança acontece na hora, sem reiniciar o servidor.
    2. **Pelo `.env` local:** se preferir fixar o caminho padrão no boot, defina `SIMPLEDECKS_WORKSPACE_DIR=~/SimpleDecks` no seu `.env` local (o padrão inicial é `.local-data/workspace`). Se já tiver apresentações na pasta anterior, basta copiar as pastas de projeto (ou usar a opção de cópia do menu) para a pasta nova.
  - **Migração automática do navegador:** na primeira execução local após atualizar da v0.1.0, eventuais apresentações salvas anteriormente no `IndexedDB` do navegador são migradas automaticamente para a pasta real + SQLite sem perda de dados. Na vitrine web pública (`APP_MODE=vps`), cada visitante trabalha de forma stateless no próprio `IndexedDB` e exporta `.pptx`/PDF/`.simpledeck.zip`.
- **Lixeira segura:** exclusões de decks ou layouts vão primeiro para a Lixeira, permitindo restauração imediata ou limpeza definitiva.

---

## 4. Conteúdo em Markdown (`.mdx`) e diagramas Mermaid

Um arquivo `.mdx` combina frontmatter YAML opcional, slides separados por `---` e blocos nomeados (`:: <id>`) que encaixam diretamente na grade do layout:

```markdown
---
title: Revisão de Arquitetura
author: usuario-demo
default_layout: painel_ia.mdl
palette: escuro-ambar
aspect_ratio: 16:9
theme: dark
---

:: layout capa.mdl
:: t
# **Revisão de Arquitetura**

:: s
Slides em texto puro prontos para Git e agentes de IA

:: notes
Notas do apresentador (não aparecem no slide, mas ficam salvas no .mdx).

---

:: t
# Fluxo de Compilação

:: a
- Frontmatter YAML com `default_layout`, `palette`, `aspect_ratio` (`16:9` ou `4:3`) e `theme`
- Suporte completo a **títulos**, listas aninhadas, citações, tabelas GFM, código e imagens (`+ Imagem`)

:: b
```mermaid
flowchart TD
  A[".mdx + .mdl"] --> B["Domínio Puro (AST)"]
  B --> C["Palco CSS Grid"]
  B --> D["PPTX / PDF / ZIP"]
```
```

**Diretivas especiais de slide:**
- `:: <id>` — direciona o conteúdo seguinte ao quadrilátero `<id>` do layout ativo (`t`, `s`, `a`, `b`, `c`, `d`, `m`, `default`).
- `:: layout <arquivo.mdl>` — sobrescreve o `default_layout` apenas naquele slide.
- `:: notes` — guarda notas do apresentador sem poluir o slide.

**Mermaid nativo e seguro:** blocos ```` ```mermaid ```` são renderizados em `securityLevel: 'strict'` com sanitização de SVG, tema sincronizado (`dark`/`light`) e erro isolado no bloco caso haja erro de sintaxe (sem derrubar o resto do slide).

---

## 5. Layouts em grade ASCII (`.mdl`), edição simultânea e Click-to-Source

![Edição simultânea .mdx e .mdl com Click-to-Source](assets/02-edicao-simultanea-click-to-source.png)

Os layouts usam a **Linguagem LSD v2.1** em dois níveis simples:

1. **Grade matricial ASCII:** cada letra identifica um retângulo contíguo traduzido 1:1 para CSS Grid e para caixas no PowerPoint:
   ```text
   [ t | t | t | t | t | t ]
   [ a | a | a | b | b | b ]
   [ a | a | a | b | b | b ]
   ```
2. **Regras de estilo (`<id>.<prop>` ou `<id>.<token>.<prop>`):**
   - Propriedades: `bgcolor`, `bgimage`, `font`, `fontsize`, `fontefect` (`normal`, `bold`, `italic`, `underline`, `subscript`, `superscript`), `fontcolor`, `halign`, `valign`, `padding`.
   - Tokens Markdown: `h1`, `h2`, `h3`, `p`, `li`, `blockquote`, `code` (ex.: `t.h1.fontcolor="#d4962a"`).

**Recursos dos editores ao vivo (`.mdx` à esquerda + `.mdl` à direita):**
- **Edição simultânea em 3 colunas:** edite o conteúdo `.mdx` à esquerda e a estrutura `.mdl` à direita enquanto vê o palco central atualizar ao vivo (debounce de `150ms`).
- **Click-to-Source sincronizado:** clicar em qualquer área do slide no palco destaca a região (`:: <id>`) e rola + destaca em âmbar **simultaneamente** as linhas exatas nos editores `.mdx` e `.mdl` que estiverem abertos (sem nunca abrir ou trocar abas sozinho).
- **Linter em tempo real:** detecta blocos órfãos (`ORPHAN_BLOCK`), layouts ausentes (`MISSING_LAYOUT`), matrizes em "L" ou colunas desiguais (`INVALID_MATRIX_SHAPE`) e URLs inseguras (`UNSAFE_URL`).
- **Histórico completo e atalhos:** `Desfazer`/`Refazer`, `Salvar` (`Ctrl+S`), inserção rápida de imagens (`+ Imagem`) e acompanhamento automático do layout do slide ativo no `Editor .mdl`.

---

## 6. 13 layouts oficiais, mini-prévia, remapeamento e 5 paletas

![Layouts escopados, mini-prévia visual e paleta Azul em Camadas](assets/03-layouts-miniprevia-paletas.png)

### Escopo limpo, mini-prévia e personalização segura
- A aba **`Layouts`** na barra direita mostra apenas duas pastas: os **layouts do projeto atual** e **`Layouts SimpleDecks`** (os 13 padrões oficiais, protegidos como base somente leitura).
- Clicar em qualquer `.mdl` exibe uma **mini-prévia visual fixa na base** (proporções da grade + paleta ativa) sem sobrescrever o palco central, com ações em 1 clique (**`Aplicar neste slide`** e **`Editar`** / **`Personalizar`**).
- Ao abrir um layout padrão no `Editor .mdl`, o botão **`Personalizar neste projeto`** clona o `.mdl` para a pasta do projeto atual e já o vincula ao slide ativo.
- O botão **`Importar de outro projeto`** traz todos os layouts ou uma única tela `.mdl` de outro projeto para o atual.

### Catálogo dos 13 layouts oficiais (`Layouts SimpleDecks`)

| Layout | Finalidade principal | Blocos |
| :--- | :--- | :--- |
| `default.mdl` | Área livre para mensagem breve em bloco único | `default` |
| `capa.mdl` | Capa de abertura ou divisor de seção | `t`, `s` |
| `titulo-conteudo.mdl` | Agenda, objetivos, exercício ou síntese | `t`, `a` |
| `duas-colunas.mdl` | Comparação lado a lado com critérios equivalentes | `t`, `a`, `b` |
| `painel_ia.mdl` | Argumento à esquerda e destaque visual/diagrama à direita | `t`, `a`, `b` |
| `diagrama.mdl` | Fluxograma ou arquitetura Mermaid em destaque | `t`, `m` |
| `tabela-com-leitura.mdl` | Tabela curta no topo e interpretação/fonte abaixo | `t`, `a`, `b` |
| `evidencia-comentada.mdl` | Evidência ocupando 2/3 e leitura guiada lateral | `t`, `a`, `b` |
| `decisao.mdl` | Recomendação, justificativa, risco e pedido com prazo | `t`, `a`, `b`, `c` |
| `indicadores.mdl` | Três métricas com unidades e metas lado a lado | `t`, `a`, `b`, `c` |
| `etapas.mdl` | Três entregas sequenciais com marcos | `t`, `a`, `b`, `c` |
| `numero-destaque.mdl` | Uma medida de grande impacto com referência abaixo | `t`, `a`, `b` |
| `roadmap.mdl` | Quatro fases, trimestres ou horizontes em paralelo | `t`, `a`, `b`, `c`, `d` |

### Remapeamento orgânico, ajuste de encaixe e 5 paletas
- **Remapeamento sem perda (`Adaptar blocos`):** ao trocar o layout de um slide (`A → B`), o motor preserva blocos equivalentes, extrai o primeiro `# título` para `:: t` quando necessário e incorpora excedentes sem apagar nada nem perder `:: notes`.
- **Encaixe inteligente (`Ajustar encaixe`):** um estimador determinístico sinaliza blocos apertados ou em extrapolação (`overflow`), e o palco aplica auto-ajuste gradual de segurança (até `70%`) para evitar texto cortado.
- **5 paletas desacopladas (`palette:` no frontmatter):**
  - `escuro-ambar` (Escuro Âmbar) · `azul-camadas` (Azul em Camadas) · `claro-editorial` (Claro Editorial) · `floresta-noturna` (Floresta Noturna) · `grafite-minimal` (Grafite Minimal).

---

## 7. Assistente de IA local e conversão de `.pptx` / `.pdf`

![Gaveta do Assistente de IA e comandos locais](assets/04-assistente-ia-gaveta.png)

No modo local (`APP_MODE=local`), basta copiar `.env.example` para `.env`, preencher sua `OPENROUTER_API_KEY` (veja o [Guia de Setup Local](operacao/setup-local.md)) e rodar `npm run start:local` (ou `docker compose up -d --build`) para abrir a gaveta do **Assistente de IA** na barra inferior (OpenRouter + DeepSeek por padrão, configurável via `OPENROUTER_MODEL` e sempre enviando `data_collection: "deny"`). Em instâncias públicas (`APP_MODE=vps`), a IA permanece desabilitada por padrão (`403`) para evitar abuso.

### O que o Assistente de IA faz
- **5 perfis editoriais selecionáveis:** `Auto`, `Executivo`, `Didático`, `Técnico` e `Pitch`.
- **Autoria humana sempre preservada:** toda proposta de deck (`.mdx`), slide ou layout (`.mdl`) é validada no servidor pelo motor de domínio (com auto-reparo automático de erros sintáticos e de encaixe) e exibida para revisão com **código recolhível**, **Aplicar proposta** / **Aplicar todas** e **Desfazer em 1 clique**.
- **Checkpoints de controle a cada 10 ciclos:** tarefas longas pausam automaticamente a cada 10 rodadas mostrando o gasto real em USD e a projeção restante, permitindo **`Autorizar +10 ciclos`** ou **`Parar aqui`**.
- **Histórico persistente em SQLite:** conversas ficam salvas localmente em `.local-data/ai-conversations.sqlite` com criação, busca, arquivamento e compactação sem perda.
- **Busca segura de imagens livres:** a IA pode pesquisar imagens livres na Wikimedia Commons e baixar assets validados por *magic bytes* para `assets/*`.

### Comandos slash instantâneos (sem gastar tokens)
Digite diretamente no campo da IA para gerenciar pastas de referência somente-leitura:
- `/add-dir <caminho-da-pasta>` — conecta uma pasta local somente-leitura para a IA consultar documentos de texto/código (bloqueando automaticamente `.env`, chaves, `~/.ssh`, `.git` e binários).
- `/dirs` — lista as pastas de referência conectadas.
- `/rm-dir <nome>` — desconecta uma pasta de referência.
- `/help` (ou `/?`) — exibe a lista de comandos disponíveis instantaneamente.

### Conversão Visual → Texto (`Importar → .pptx / .pdf`)
Clique em **`Importar`** na barra superior e selecione **`Importar PowerPoint / PDF (.pptx / .pdf)`** para enviar uma apresentação externa (até `15 MB`, validada por assinatura binária) e escolha o modo de conversão:
- **`Extrair conteúdo` ($0, determinístico):** converte fielmente 1:1 para `.mdx` validado, preservando ordem dos slides, textos, listas, tabelas Markdown, imagens extraídas para `assets/*` e notas do apresentador (`:: notes`), sem gastar tokens de IA.
- **`Com IA`:** usa o agente para estruturar, refinar e diagramar a apresentação convertida em `.mdx` + `.mdl`.

---

## 8. Modo Apresentação (`F5`) e atalhos de teclado

Clique em **`Apresentar (F5)`** (na barra superior ou abaixo do palco) para apresentar em tela cheia com proporção fiel e zero elementos de edição na tela.

| Contexto | Atalho | Ação |
| :--- | :--- | :--- |
| **Estúdio** | `F5` | Iniciar apresentação em tela cheia |
| **Editores `.mdx` / `.mdl`** | `Ctrl + S` | Salvar alterações imediatamente |
| **Editores `.mdx` / `.mdl`** | `Ctrl + Z` / `Ctrl + Y` | Desfazer / Refazer |
| **Árvores de arquivos** | `F2` (ou botão direito) | Renomear pasta, apresentação ou layout |
| **Tela cheia (`F5`)** | `→`, `↓`, `Espaço`, `PageDown`, `l`, `j` | Próximo slide |
| **Tela cheia (`F5`)** | `←`, `↑`, `PageUp`, `h`, `k` | Slide anterior |
| **Tela cheia (`F5`)** | `?` | Exibir overlay rápido de atalhos (3s) |
| **Tela cheia (`F5`)** | `Esc` ou `q` | Sair da tela cheia |

---

## 9. Exportação e portabilidade (`.pptx`, PDF e `.simpledeck.zip`)

![Modal de Exportação e Importação](assets/05-exportacao-portabilidade.png)

O menu superior separa claramente **`Exportar`** e **`Importar`** para oferecer portabilidade completa nos dois sentidos:

1. **Exportar — PowerPoint Editável (`.pptx`):**
   - Mapeia matematicamente cada quadrilátero da grade LSD para coordenadas reais de slide (`13.333 × 7.5 in` em 16:9).
   - Gera **caixas de texto e tabelas nativas editáveis** no PowerPoint/LibreOffice Impress, preservando títulos, listas, negrito/itálico, cores e alinhamentos.
   - Rasteriza diagramas Mermaid em PNG **3×** de alta nitidez e embute imagens locais (`assets/*`).
2. **Exportar — PDF 16:9 / 4:3 Nativo (Imprimir):**
   - Folha `@media print` dedicada que oculta a interface do estúdio, mantém fundos e cores exatos e gera 1 slide por página tanto em `16:9` quanto em `4:3`.
3. **Exportar — Pacote Portável (`.simpledeck.zip`):**
   - Empacota `manifest.json`, `deck.mdx`, todos os `layouts/*.mdl` referenciados e as imagens `assets/*`.
4. **Importar (botão dedicado ao lado de `Exportar`):**
   - **`.simpledeck.zip` / `.mdx` / `.mdl`:** restaura integralmente o deck, seus layouts e reenvia automaticamente as imagens `assets/*` para o servidor local com validação por *magic bytes*.
   - **PowerPoint / PDF (`.pptx` / `.pdf`):** analisa apresentações externas para extração determinística 1:1 (`Extrair conteúdo`, $0) ou conversão assistida (`Com IA`).

---

## 10. Idioma (`PT`/`EN`), modo Local vs. VPS e segurança por design

![Modal Sobre o SimpleDecks](assets/06-modal-sobre.png)

- **Interface bilíngue (`PT` / `EN`):** alterne no canto superior direito a qualquer momento; menus, dicas, catálogo de layouts, paleta e modais (como o modal **Sobre o SimpleDecks** no rodapé lateral esquerdo) atualizam sem recarregar a página.
- **Execução Dual-Mode:**
  - **Modo Local (`APP_MODE=local`):** roda em `127.0.0.1` sem login, salvando apresentações reais `.mdx`/`.mdl` na pasta de trabalho configurada (`Arquivo ▾ → Definir pasta de trabalho...` ou `SIMPLEDECKS_WORKSPACE_DIR` no `.env`) + SQLite auxiliar (`.simpledecks/state.sqlite`), com IA local opcional via OpenRouter + DeepSeek, histórico SQLite, `/add-dir` e biblioteca de assets.
  - **Modo VPS Pública (`APP_MODE=vps`):** vitrine stateless atrás de proxy HTTPS (Caddy) com `AI_ENABLED=false` por padrão (`403` anti-abuso) e sem gravação de arquivos de visitantes no disco do servidor (`PUT /api/workspace` → `403`), headers de segurança e métricas Prometheus restritas a loopback (`/metrics`).
- **Segurança por design:**
  - **Zero `innerHTML`:** toda renderização Markdown e de UI usa construção segura de DOM (`createElement`/`textContent`), validada por guarda automatizada no CI.
  - **Validação binária (*magic bytes*):** uploads de imagens e `.pptx`/`.pdf` são validados por assinatura binária real, não apenas por extensão.
  - **Proteção contra Prompt Injection e vazamentos:** conteúdo de workspace e arquivos externos são encapsulados em `<untrusted_source_content>`, e a suíte `npm run verify` executa TypeScript estrito, ESLint, Vitest offline, guarda de privacidade e `gitleaks`.

---

### Documentos relacionados
- [README do SimpleDecks](../README.md)
- [Guia de Setup Local (1 comando)](operacao/setup-local.md)
- [Especificações SDD](../specs/) · [ADRs](adr/)
