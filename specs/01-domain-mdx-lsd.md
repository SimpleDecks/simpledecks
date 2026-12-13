# Spec 01 — Domínio: Formatos `.mdx` v2 e LSD v2.1 (`.mdl`)

> **Status:** Aprovada (v1.0)  
> **Módulo alvo:** `src/domain/`  
> **ADR relacionado:** [ADR-002](../docs/adr/ADR-002-default-layout-frontmatter-mdx.md)

---

## 1. Formato `.mdx` v2 (Apresentação)

### 1.1 Frontmatter YAML (Opcional, Retrocompatível)
Um arquivo `.mdx` pode iniciar na linha 1 com um bloco delimitador `---` ... `---`:

```yaml
---
title: Arquitetura SimpleDeck
author: usuario-demo
default_layout: painel_ia.mdl
aspect_ratio: 16:9
theme: dark
---
```

- **`default_layout`** (string, opcional): nome do template `.mdl` padrão da apresentação. Se omitido (ex: arquivos legados `0.2.6`), resolve para `default.mdl`.
- **`aspect_ratio`**: `16:9` (padrão) ou `4:3`.
- **`theme`**: `dark` (padrão) ou `light`.
- **`palette`** (string, opcional): nome de uma paleta de cores desacoplada dos arquivos `.mdl` (ex.: `escuro-ambar`, `azul-camadas`, `claro-editorial`, `floresta-noturna`, `grafite-minimal`). Quando declarada, substitui as cores do fundo, superfícies de blocos, texto e destaque de toda a apresentação sem necessidade de duplicar arquivos `.mdl`. Omitida do AST `meta` quando ausente para manter 100% de compatibilidade com golden fixtures.
- **Retrocompatibilidade:** arquivos `.mdx` sem frontmatter **DEVEM** ser aceitos sem erro.

### 1.2 Separação de Slides e Blocos
- Slides são separados por uma linha contendo apenas `---` (fora de blocos de código cercados por ```` ``` ````).
- Dentro de um slide, uma linha iniciando com `:: <id>` direciona os elementos subsequentes ao quadrilátero `<id>` do layout LSD.
- Diretivas reservadas de slide:
  - `:: layout <nome.mdl>` (ou `:: template <nome.mdl>`): sobrescreve o `default_layout` apenas para aquele slide.
  - `:: notes`: notas do apresentador (não renderizadas no slide, visíveis no painel de notas/presenter).
- Conteúdo antes de qualquer `:: <id>` vai para o bloco `"default"`.

### 1.3 Resolução Determinística de Layout por Slide e Remapeamento Orgânico
1. Override do slide (`:: layout ...`), se presente e existente.
2. `default_layout` do frontmatter da apresentação.
3. Fallback built-in (`default.mdl`).

Quando o usuário troca o layout de um slide existente (`A → B`), o domínio oferece `remapSlideToLayout` (módulo puro em `src/domain/slide-remap.ts`) com garantia de **zero perda de conteúdo**:
- Preserva blocos com mesmo ID (`t → t`, `a → a`, `b → b`).
- Converte automaticamente `default` ↔ layouts estruturados (extrai o primeiro `# título` para `:: t` e distribui o restante nos blocos de conteúdo; no sentido inverso, reúne tudo em `:: default`).
- Mapeia equivalentes semânticos (`m` ↔ `b`/`a`; `s` ↔ `a`) e incorpora eventuais blocos excedentes no último bloco de conteúdo do layout destino, preservando `:: notes` intacto.

### 1.4 Elementos Markdown Suportados (CommonMark + GFM + Mermaid)
- Cabeçalhos `h1` a `h6` (`#` .. `######`).
- Parágrafos e quebras de linha.
- Estilos inline: `**bold**`, `*italic*`, `***bold_italic***`, `~~strikethrough~~`, `` `inline_code` ``, `[texto](url)` (apenas esquemas seguros `http:`, `https:`, `mailto:`).
- Listas não ordenadas (`-`, `*`, `+`) e ordenadas (`1.`) com múltiplos níveis de indentação.
- Citações (`> blockquote`).
- Tabelas GFM (`| col1 | col2 |`).
- Imagens inline: `![alt](caminho_ou_asset)`.
- Blocos de código cercados (```` ```lang ````).
- **Blocos Mermaid:** ```` ```mermaid ```` gera nó AST do tipo `mermaid` com `source` bruto validável.

---

## 2. Linguagem LSD v2.1 (`.mdl`)

### 2.1 1º Nível — Grade Matricial ASCII
Linhas entre `[` e `]`, células separadas por `|`, identificadores case-sensitive (`[a-zA-Z0-9]`):

```text
[ t | t | t | t | t | t ]
[ a | a | a | b | b | b ]
[ a | a | a | b | b | b ]
```

**Regras de validação (Linter LSD):**
- Todas as linhas da matriz **DEVEM** ter o mesmo número de colunas; divergência gera erro de diagnóstico com número da linha.
- Cada identificador único **DEVE** formar um retângulo contíguo (bounding box sem buracos ou formato em "L"); formatos não-retangulares geram erro explícito de validação.
- Coordenadas normalizadas calculadas para cada quadrilátero `id`:
  - `x = minCol / numCols`, `y = minRow / numRows`
  - `w = (maxCol - minCol + 1) / numCols`, `h = (maxRow - minRow + 1) / numRows`

### 2.2 2º Nível — Propriedades por Quadrilátero e `default`
Sintaxe: `<id>.<prop>="<valor>"` (compatível 100% com LSD v2) e extensão opcional por token Markdown: `<id>.<token>.<prop>="<valor>"`.

Propriedades suportadas:
- `bgcolor` (cor hex `#RRGGBB` ou `#RRGGBBAA`)
- `bgimage` (nome/caminho de asset da biblioteca)
- `font` (família tipográfica)
- `fontsize` (número em pt/px base 1920x1080)
- `fontefect` (`normal`, `bold`, `italic`, `underline`, `subscript`, `superscript`)
- `fontcolor` (cor hex)
- `halign` (`left`, `center`, `right`)
- `valign` (`top`, `center`, `bottom`)
- `padding` (`"top,left,bottom,right"` em px base 1920x1080)

Extensão v2.1 (P1):
- Tokens: `h1`, `h2`, `h3`, `p`, `li`, `blockquote`, `code` (ex: `a.h1.fontcolor="#d4962a"`).

### 2.3 Diagnósticos (Linter Integrado)
O validador de domínio **DEVE** retornar diagnósticos estruturados (`severity: error | warning`, `slideIndex`, `line`, `code`, `message`):
- `ORPHAN_BLOCK`: slide define `:: c`, mas o layout resolvido não possui quadrilátero `c`.
- `MISSING_LAYOUT`: `default_layout` ou `:: layout` aponta para arquivo inexistente.
- `INVALID_MATRIX_SHAPE`: quadrilátero não retangular ou linhas com colunas desiguais.
- `UNSAFE_URL`: link ou imagem com esquema bloqueado (`javascript:`, `data:text/html`).

### 2.4 Estimador Determinístico de Encaixe / Fitting (`src/domain/slide-fit.ts`)
Para evitar que o texto extrapole a área dos quadriláteros sem depender do DOM, o domínio fornece `evaluateSlideFit` e `evaluateDeckFit`:
- Calcula a área útil de cada quadrilátero em coordenadas virtuais (`1920×1080` ou `1440×1080` menos `padding`) e compara com a altura estimada dos nós Markdown (headings, parágrafos, listas, citações, tabelas, código, Mermaid e imagens).
- Classifica cada bloco como `ok` (`<= 102%`), `tight` (`102%–115%`) ou `overflow` (`> 115%`), retornando percentual estimado e sugestão acionável (enxugar texto para `:: notes`, trocar por layout com mais espaço ou ajustar proporção das linhas na grade `.mdl`).

---

## 3. Critérios de Aceitação
- [ ] Parser processa decks legados do `0.2.6` sem frontmatter sem perder blocos nem estilos.
- [ ] Frontmatter com `default_layout` vincula o layout à apresentação e respeita overrides `:: layout`.
- [ ] Blocos ` ```mermaid ` são distinguidos de blocos de código comuns no AST.
- [ ] Linter detecta matriz em "L", colunas desiguais e blocos órfãos com localização precisa.
