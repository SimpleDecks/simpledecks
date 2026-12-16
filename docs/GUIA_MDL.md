# Guia Rápido de Layouts LSD (`.mdl`) — SimpleDecks

> **Resumo em 10 segundos:** um arquivo **`.mdl`** define o desenho visual de um slide usando a linguagem **LSD (*Layout SimpleDeck*)** em duas partes simples: uma **grade matricial ASCII** (onde cada caixa fica) e **propriedades de estilo** (fontes, cores, alinhamento e espaçamento).

---

## 1. Como funciona um arquivo `.mdl`

Um layout `.mdl` tem **dois níveis** no mesmo arquivo texto:

```text
# 1º Nível — Grade matricial ASCII (4 colunas x 3 linhas)
[ t | t | t | t ]
[ a | a | b | b ]
[ a | a | b | b ]

# 2º Nível — Propriedades globais (default) e por bloco (t, a, b)
default.bgcolor="#161512"
default.fontcolor="#e0dedb"
default.font="Inter"
default.fontsize="28"
default.padding="32,48,32,48"

t.valign="center"
t.h1.fontcolor="#d4962a"
t.h1.fontsize="52"
t.h1.fontefect="bold"

a.bgcolor="#262421"
b.bgcolor="#302e2b"
```

No arquivo `.mdx`, basta usar `:: t`, `:: a` e `:: b` para preencher exatamente cada área dessa grade.

*(Linhas iniciadas por `#` ou `//` são tratadas como comentários.)*

---

## 2. Regras de ouro da grade ASCII (1º Nível)

A grade é traduzida **1:1** para CSS Grid no palco virtual (`1920×1080` em `16:9` ou `1440×1080` em `4:3`) e para caixas posicionadas matematicamente no PowerPoint (`.pptx`).

1. **Delimitadores:** cada linha começa com `[` e termina com `]`, com células separadas por `|`.
2. **Mesmo número de colunas:** todas as linhas da matriz devem ter exatamente a mesma quantidade de colunas.
3. **Identificadores válidos:** use apenas letras e números (`[a-zA-Z0-9]`, diferenciando maiúsculas/minúsculas — ex.: `t`, `a`, `b`, `c1`, `rodape`). Não use espaços, traços ou símbolos como `.` dentro do nome da célula.
4. **Cada bloco deve formar um retângulo contíguo:** não pode ter buracos nem formato em `"L"`.

```text
# VÁLIDO — t, a e b são retângulos fechados
[ t | t | t ]
[ a | a | b ]
[ a | a | b ]

# INVÁLIDO — "a" forma um "L" (o linter acusa INVALID_MATRIX_SHAPE)
[ a | a | b ]
[ a | b | b ]
```

> **Dica de proporção:** quer dar 2/3 da largura para o bloco `a` e 1/3 para o bloco `b`? Basta usar 3 ou 6 colunas: `[ a | a | b ]`. Quer deixar uma margem ou área vazia entre blocos? Crie um bloco auxiliar (ex.: `sp`) sem preenchê-lo no `.mdx`, ou ajuste o `padding`.

---

## 3. Propriedades de estilo (2º Nível)

Sintaxe:
- **Global (todo o slide):** `default.<propriedade>="<valor>"`
- **Global por elemento Markdown:** `default.<token>.<propriedade>="<valor>"`
- **Por bloco:** `<id>.<propriedade>="<valor>"`
- **Por elemento Markdown dentro de um bloco:** `<id>.<token>.<propriedade>="<valor>"`

### Lista completa de propriedades suportadas

| Propriedade | Valores aceitos | Exemplo | Observação |
| :--- | :--- | :--- | :--- |
| `bgcolor` | Cor hex `#RRGGBB` ou `#RRGGBBAA` | `a.bgcolor="#262421"` | Cor de fundo do slide (`default`) ou do bloco |
| `bgimage` | Caminho seguro de asset ou imagem | `default.bgimage="assets/fundo.png"` | URLs inseguras (`javascript:`, etc.) são bloqueadas |
| `font` | Família tipográfica | `default.font="Inter"` | Qualquer nome de fonte não vazio |
| `fontsize` | Número positivo (base `1920×1080`) | `t.h1.fontsize="54"` | Escalado automaticamente na tela e no `.pptx` |
| `fontefect` | `normal`, `bold`, `italic`, `underline`, `subscript`, `superscript` | `t.h1.fontefect="bold"` | **Atenção à grafia:** um único `f` (`fontefect`), por compatibilidade com LSD v2 |
| `fontcolor` | Cor hex `#RRGGBB` ou `#RRGGBBAA` | `t.h1.fontcolor="#d4962a"` | Cor do texto |
| `halign` | `left`, `center`, `right` | `t.halign="center"` | Alinhamento horizontal |
| `valign` | `top`, `center`, `bottom` | `a.valign="top"` | Alinhamento vertical |
| `padding` | `"top,left,bottom,right"` (em px, base `1920×1080`) | `default.padding="32,48,32,48"` | **Atenção à ordem:** `topo, esquerda, base, direita` |

### Tokens Markdown suportados (`<token>`)
Você pode estilizar individualmente cada tipo de elemento Markdown dentro de `default` ou de qualquer bloco:

`h1` · `h2` · `h3` · `p` · `li` · `blockquote` · `code`

Exemplo:
```text
default.h2.fontcolor="#d4962a"
a.li.fontsize="26"
b.blockquote.fontefect="italic"
```

### Ordem de herança e interação com `palette:`
1. `default.<prop>` → 2. `default.<token>.<prop>` → 3. `<id>.<prop>` → 4. `<id>.<token>.<prop>` (o mais específico vence).
2. Se o arquivo `.mdx` declarar `palette:` no frontmatter (ex.: `palette: azul-camadas`), a paleta sobrescreve automaticamente as cores de fundo, superfícies, texto e destaque **sem** precisar editar nem duplicar o `.mdl`.

---

## 4. Os 13 layouts oficiais (`Layouts SimpleDecks`)

Todos os projetos já vêm com 13 layouts prontos para usar — e você pode clonar qualquer um para personalizar no seu projeto clicando em **`Personalizar neste projeto`** na barra direita:

| Layout `.mdl` | Quando usar | Blocos disponíveis |
| :--- | :--- | :--- |
| `default.mdl` | Slide livre em coluna única | `default` |
| `capa.mdl` | Abertura / título centralizado | `t`, `s` |
| `titulo-conteudo.mdl` | Título no topo + conteúdo amplo | `t`, `a` |
| `duas-colunas.mdl` | Comparação equilibrada (50% / 50%) | `t`, `a`, `b` |
| `painel_ia.mdl` | Duas colunas com rodapé de síntese | `t`, `a`, `b`, `f` |
| `diagrama.mdl` | Destaque para Mermaid ou imagem + resumo lateral | `t`, `m`, `a` |
| `tabela-com-leitura.mdl` | Tabela principal + leitura guiada | `t`, `a`, `b` |
| `evidencia-comentada.mdl` | Evidência em 2/3 + comentário em 1/3 | `t`, `a`, `b` |
| `decisao.mdl` | Recomendação, contexto, risco e pedido | `t`, `a`, `b`, `c` |
| `indicadores.mdl` | Três métricas lado a lado | `t`, `a`, `b`, `c` |
| `etapas.mdl` | Três entregas sequenciais | `t`, `a`, `b`, `c` |
| `numero-destaque.mdl` | Um grande número de impacto + referência | `t`, `a`, `b` |
| `roadmap.mdl` | Quatro fases ou horizontes em paralelo | `t`, `a`, `b`, `c`, `d` |

---

## 5. Exemplos prontos para copiar

### Capa minimalista (`minha-capa.mdl`)
```text
[ t | t | t ]
[ s | s | s ]

default.bgcolor="#161512"
default.fontcolor="#e0dedb"
default.font="Inter"
default.padding="48,72,48,72"

t.valign="bottom"
t.halign="center"
t.h1.fontsize="64"
t.h1.fontcolor="#d4962a"
t.h1.fontefect="bold"

s.valign="top"
s.halign="center"
s.p.fontsize="30"
```

### Três cartões com cabeçalho (`tres-cartoes.mdl`)
```text
[ t | t | t ]
[ a | b | c ]
[ a | b | c ]
[ a | b | c ]

default.bgcolor="#161512"
default.fontcolor="#e0dedb"
default.font="Inter"
default.fontsize="26"
default.padding="28,36,28,36"

t.valign="center"
t.h1.fontsize="46"
t.h1.fontcolor="#d4962a"

a.bgcolor="#262421"
b.bgcolor="#2c2925"
c.bgcolor="#262421"
```

---

## 6. Erros comuns (detectados automaticamente pelo linter)

| Código | Causa | Como corrigir |
| :--- | :--- | :--- |
| `INVALID_MATRIX_SHAPE` | Linhas com número diferente de colunas, bloco em `"L"` ou caractere inválido na célula | Iguale as colunas, mantenha cada bloco retangular e use apenas `[a-zA-Z0-9]` |
| `INVALID_LSD_PROPERTY` | Cor fora de `#RRGGBB`, `padding` sem 4 números ou nome de propriedade incorreto (ex.: `fonteffect`) | Use hex `#RRGGBB`, `padding="top,left,bottom,right"` e `fontefect` |
| `ORPHAN_BLOCK` | O `.mdx` declarou `:: c`, mas o `.mdl` do slide só tem `t`, `a` e `b` | Adicione `c` à grade do `.mdl` ou use **`Adaptar blocos`** no palco |
| `UNSAFE_URL` | `bgimage` aponta para esquema bloqueado | Use caminho local em `assets/...` ou URL `https://` válida |

---

## Ver também

- [**Guia Rápido de Markdown (`.mdx`)**](GUIA_MDX.md) — frontmatter, slides, blocos `::`, tabelas e Mermaid.
- [**Guia Completo de Funcionalidades**](GUIA_FUNCIONALIDADES.md) — editor simultâneo, mini-prévia, Click-to-Source e paletas.
- [**Especificação Técnica (Spec 01)**](../specs/01-domain-mdx-lsd.md) — contrato formal completo da linguagem LSD v2.1.
