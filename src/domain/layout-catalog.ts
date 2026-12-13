export interface LayoutCard {
  readonly name: { readonly pt: string; readonly en: string };
  readonly guidance: { readonly pt: string; readonly en: string };
  readonly source: string;
  readonly example: string;
}

export const LAYOUT_CATALOG: Readonly<Record<string, LayoutCard>> = {
  'default.mdl': {
    name: { pt: "Área livre", en: "Freeform" },
    guidance: {
      pt: "Uma mensagem breve em uma única área.",
      en: "One short message in a single area.",
    },
    source: `[ default | default ]
[ default | default ]

default.bgcolor="#161512"
default.fontcolor="#e0dedb"
default.font="Inter"
default.fontsize="32"
default.padding="48,64,48,64"
`,
    example: `# {title}

Comece a escrever seu conteúdo em Markdown aqui.`,
  },
  'capa.mdl': {
    name: { pt: "Capa ou seção", en: "Title or section" },
    guidance: {
      pt: "Título em t e contexto em uma linha em s.",
      en: "Title in t and one line of context in s.",
    },
    source: `[ t | t | t | t ]
[ t | t | t | t ]
[ s | s | s | s ]

default.bgcolor="#161512"
default.fontcolor="#e0dedb"
default.font="Inter"
t.halign="center"
t.valign="bottom"
t.fontsize="64"
t.h1.fontcolor="#d4962a"
s.halign="center"
s.valign="top"
s.fontsize="28"
s.fontcolor="#9e9b97"
`,
    example: `:: t
# {title}

:: s
Subtítulo da apresentação`,
  },
  'duas-colunas.mdl': {
    name: { pt: "Comparação", en: "Comparison" },
    guidance: {
      pt: "Duas alternativas com os mesmos critérios em a e b.",
      en: "Compare two alternatives on the same criteria in a and b.",
    },
    source: `[ t | t | t | t | t | t ]
[ a | a | a | b | b | b ]
[ a | a | a | b | b | b ]
[ a | a | a | b | b | b ]

default.bgcolor="#161512"
default.fontcolor="#e0dedb"
default.font="Inter"
default.padding="32,48,32,48"
t.h1.fontcolor="#d4962a"
t.valign="center"
a.bgcolor="#262421"
b.bgcolor="#262421"
`,
    example: `:: t
# {title}

:: a
### Situação atual
Revisão semanal por amostra.

:: b
### Alternativa
Revisão diária por exceção.`,
  },
  'painel_ia.mdl': {
    name: { pt: "Texto e destaque", en: "Text and highlight" },
    guidance: {
      pt: "Argumento em a e exemplo curto em destaque em b.",
      en: "Argument in a and a short example highlighted in b.",
    },
    source: `[ t | t | t | t | t | t ]
[ a | a | a | b | b | b ]
[ a | a | a | b | b | b ]
[ a | a | a | b | b | b ]

default.bgcolor="#161512"
default.fontcolor="#e0dedb"
default.font="Inter"
default.padding="32,48,32,48"
t.h1.fontcolor="#d4962a"
a.bgcolor="#262421"
b.bgcolor="#302e2b"
b.halign="center"
b.valign="center"
`,
    example: `:: t
# {title}

:: a
### Objetivo
Reduzir o tempo de espera.

:: b
> Começar pela fila mais longa.`,
  },
  'diagrama.mdl': {
    name: { pt: "Diagrama", en: "Diagram" },
    guidance: {
      pt: "Um fluxo ou arquitetura em m com título em t.",
      en: "One flow or architecture in m with a title in t.",
    },
    source: `[ t | t | t | t ]
[ m | m | m | m ]
[ m | m | m | m ]
[ m | m | m | m ]

default.bgcolor="#161512"
default.fontcolor="#e0dedb"
default.font="Inter"
t.h1.fontcolor="#d4962a"
m.bgcolor="#262421"
m.halign="center"
m.valign="center"
`,
    example: `:: t
# {title}

:: m
\`\`\`mermaid
flowchart LR
  A[Entrada] --> B[Revisão] --> C[Entrega]
\`\`\``,
  },
  'tabela-com-leitura.mdl': {
    name: { pt: "Tabela com interpretação", en: "Table with takeaway" },
    guidance: {
      pt: "Tabela curta em a e interpretação, período, unidade e fonte em b.",
      en: "Short table in a and takeaway, period, unit and source in b.",
    },
    source: `[ t ]
[ a ]
[ a ]
[ a ]
[ b ]

default.bgcolor="#161512"
default.fontcolor="#e0dedb"
default.font="Inter"
default.padding="26,44,26,44"
t.h1.fontcolor="#d4962a"
t.valign="center"
a.bgcolor="#262421"
b.fontsize="28"
`,
    example: `:: t
# {title}

:: a
| Despesa | Orçado | Realizado |
| --- | ---: | ---: |
| Operação | 50 | 54 |

:: b
Operação ficou 4 acima do plano. Trimestre 1, R$ mil. Fonte simulada.`,
  },
  'evidencia-comentada.mdl': {
    name: { pt: "Evidência comentada", en: "Evidence and commentary" },
    guidance: {
      pt: "Uma evidência ocupa dois terços em a. Em b, explique o que observar.",
      en: "One exhibit occupies two thirds in a. In b, explain what to look for.",
    },
    source: `[ t | t | t ]
[ t | t | t ]
[ a | a | b ]
[ a | a | b ]
[ a | a | b ]
[ a | a | b ]

default.bgcolor="#161512"
default.fontcolor="#e0dedb"
default.font="Inter"
default.padding="26,44,26,44"
t.h1.fontcolor="#d4962a"
t.valign="center"
a.bgcolor="#262421"
b.valign="center"
`,
    example: `:: t
# {title}

:: a
| Etapa | Dias |
| --- | ---: |
| Análise | 2 |
| Espera | 8 |

:: b
A espera concentra oito dos dez dias.`,
  },
  'decisao.mdl': {
    name: { pt: "Decisão e encaminhamento", en: "Decision request" },
    guidance: {
      pt: "Recomendação em t, justificativa e risco em a e b, pedido com responsável e prazo em c.",
      en: "Recommendation in t, rationale and risk in a and b, owner and due date in c.",
    },
    source: `[ t | t ]
[ a | b ]
[ a | b ]
[ a | b ]
[ c | c ]

default.bgcolor="#161512"
default.fontcolor="#e0dedb"
default.font="Inter"
default.padding="26,44,26,44"
t.h1.fontcolor="#d4962a"
t.valign="center"
a.bgcolor="#262421"
c.bgcolor="#353126"
`,
    example: `:: t
# {title}

:: a
### Justificativa
A fila concentra os atrasos.

:: b
### Risco
O piloto exige uma semana de equipe.

:: c
**Pedido** · Coordenação aprova o piloto até sexta-feira.`,
  },
  'indicadores.mdl': {
    name: { pt: "Três indicadores", en: "Three indicators" },
    guidance: {
      pt: "Uma métrica com unidade e referência por coluna.",
      en: "One metric with units and a baseline per column.",
    },
    source: `[ t | t | t ]
[ t | t | t ]
[ a | b | c ]
[ a | b | c ]
[ a | b | c ]
[ a | b | c ]

default.bgcolor="#161512"
default.fontcolor="#e0dedb"
default.font="Inter"
default.padding="26,44,26,44"
t.h1.fontcolor="#d4962a"
t.valign="center"
a.bgcolor="#262421"
a.h2.fontcolor="#d4962a"
b.h2.fontcolor="#d4962a"
c.h2.fontcolor="#d4962a"
`,
    example: `:: t
# {title}

:: a
## 90%
Entregas no prazo · meta 95%

:: b
## 4 dias
Ciclo · meta 5 dias

:: c
## 12
Pedidos em aberto · limite 15`,
  },
  'titulo-conteudo.mdl': {
    name: { pt: "Título e conteúdo", en: "Title and content" },
    guidance: {
      pt: "Uma pergunta, agenda ou síntese em a, com até quatro pontos curtos.",
      en: "A question, agenda or summary in a, with up to four short points.",
    },
    source: `[ t ]
[ t ]
[ a ]
[ a ]
[ a ]
[ a ]

default.bgcolor="#161512"
default.fontcolor="#e0dedb"
default.font="Inter"
default.padding="26,44,26,44"
t.h1.fontcolor="#d4962a"
t.valign="center"
a.bgcolor="#262421"

`,
    example: `:: t
# {title}

:: a
- Avaliar o resultado
- Explicar a diferença
- Escolher a próxima ação`,
  },
  'etapas.mdl': {
    name: { pt: "Três etapas", en: "Three stages" },
    guidance: {
      pt: "Três entregas ordenadas em a, b e c, com um marco por etapa.",
      en: "Three ordered deliverables in a, b and c, with one milestone each.",
    },
    source: `[ t ]
[ a ]
[ b ]
[ c ]

default.bgcolor="#161512"
default.fontcolor="#e0dedb"
default.font="Inter"
default.padding="26,44,26,44"
t.h1.fontcolor="#d4962a"
t.valign="center"
a.bgcolor="#22201d"
c.bgcolor="#302e2b"
`,
    example: `:: t
# {title}

:: a
### 1 · Preparar
Definir a amostra.

:: b
### 2 · Executar
Registrar os resultados.

:: c
### 3 · Avaliar
Decidir pela expansão.`,
  },
  'numero-destaque.mdl': {
    name: { pt: "Número em destaque", en: "Key figure" },
    guidance: {
      pt: "Uma medida em a e sua referência e significado em b.",
      en: "One measure in a and its baseline and meaning in b.",
    },
    source: `[ t ]
[ t ]
[ a ]
[ a ]
[ a ]
[ b ]
[ b ]

default.bgcolor="#161512"
default.fontcolor="#e0dedb"
default.font="Inter"
default.padding="26,44,26,44"
t.h1.fontcolor="#d4962a"
t.valign="center"
a.bgcolor="#262421"
a.fontsize="80"
a.valign="center"
`,
    example: `:: t
# {title}

:: a
# 4 dias

:: b
O ciclo caiu de seis para quatro dias no piloto.`,
  },
  'roadmap.mdl': {
    name: { pt: "Roadmap em quatro fases", en: "Four-phase roadmap" },
    guidance: {
      pt: "Quatro fases, trimestres ou horizontes em paralelo (a, b, c, d) com título em t.",
      en: "Four sequential phases, quarters or horizons side by side (a, b, c, d) under title t.",
    },
    source: `[ t | t | t | t ]
[ t | t | t | t ]
[ a | b | c | d ]
[ a | b | c | d ]
[ a | b | c | d ]

default.bgcolor="#161512"
default.fontcolor="#e0dedb"
default.font="Inter"
default.padding="26,44,26,44"
t.h1.fontcolor="#d4962a"
t.valign="center"
a.bgcolor="#262421"
b.bgcolor="#2b2824"
c.bgcolor="#302e2b"
d.bgcolor="#262421"
`,
    example: `:: t
# {title}

:: a
### Fase 1
Base de dados e diagnóstico.

:: b
### Fase 2
Piloto com primeiro caso de uso.

:: c
### Fase 3
Escala e orquestração.

:: d
### Fase 4
Otimização contínua.`,
  },
};

export const BUILTIN_LAYOUT_SOURCES: Readonly<Record<string, string>> = Object.fromEntries(
  Object.entries(LAYOUT_CATALOG).map(([name, card]) => [name, card.source]),
);

export function matchingLayoutCard(name: string, source: string | undefined): LayoutCard | undefined {
  const card = LAYOUT_CATALOG[name];
  return card && card.source === source ? card : undefined;
}
