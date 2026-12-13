import { EDITORIAL_DECKS } from './editorial-decks.js';

export const DEMO_DECK_SOURCES: Readonly<Record<string, string>> = {
  'apresentacao-exemplo/visao-geral.mdx': `---
title: SimpleDeck Web — Visão Geral
author: usuario-demo
default_layout: painel_ia.mdl
aspect_ratio: 16:9
theme: dark
---

:: layout capa.mdl
:: t
# **SimpleDeck Web**

:: s
Apresentações **LLM-first** em Markdown (\`.mdx\`), grades LSD (\`.mdl\`) e Mermaid

:: notes
Apresentar o estúdio rodando 100% em DOM seguro com renderização CSS Grid 1:1.

---

:: t
# Arquitetura em Domínio Puro + Mermaid

:: a
### Pilares técnicos

- **Domínio puro** em \`src/domain/\`
  - Parser \`.mdx\` v2 com \`default_layout\`
  - Linter LSD v2.1 retangular
- **Zero \`innerHTML\`** em todo o frontend
- **SVG Mermaid sanitizado** (\`securityLevel: strict\`)

:: b
\`\`\`mermaid
flowchart TD
  A["Arquivo .mdx + .mdl"] --> B["Domínio Puro (AST v1)"]
  B --> C["CSS Grid 16:9"]
  B --> D["PPTX / PDF / ZIP"]
  B --> E["Python CLI (Fase 2)"]
\`\`\`

---

:: layout duas-colunas.mdl
:: t
# Contrato & Portabilidade

:: a
| Formato | Papel |
| :--- | :--- |
| \`.mdx\` | Conteúdo + \`default_layout\` |
| \`.mdl\` | Grade ASCII + estilos LSD |
| \`.zip\` | Pacote 100% portável |

:: b
> Toda sugestão da IA respeita autoria humana: preview, diff e Undo em 1 clique.

Use **F5** (ou clique em **Apresentar**) e navegue com **setas** ou **hjkl**.
`,

  'apresentacao-exemplo/arquitetura-sdd.mdx': `---
title: Fluxo SDD — Spec antes do Código
author: usuario-demo
default_layout: diagrama.mdl
aspect_ratio: 16:9
theme: dark
---

:: t
# Ciclo Spec-Driven Development

:: m
\`\`\`mermaid
flowchart LR
  S["specs/"] --> R["Ramo Git"]
  R --> I["Implementação"]
  I --> V["scripts/verify.sh"]
  V --> P["PR + CI"]
  P --> M["main"]
\`\`\`

---

:: layout duas-colunas.mdl
:: t
# Verificação Única (Local = CI)

:: a
1. TypeScript \`strict: true\` sem \`any\`
2. ESLint 10 + Vitest 5
3. Guardas anti-XSS, anti-rede e pureza

:: b
\`\`\`bash
npm run verify
# typecheck + lint + test + build + privacidade + gitleaks
\`\`\`
`,

  'modelos-prontos/pitch-clean.mdx': `---
title: Modelo Pronto — Pitch Clean
author: usuario-demo
default_layout: duas-colunas.mdl
aspect_ratio: 16:9
theme: dark
---

:: layout capa.mdl
:: t
# **Produto Exemplo**

:: s
Modelo pronto em texto puro · personalize o frontmatter e comece em segundos

---

:: t
# Problema & Solução

:: a
### O desafio
- Ferramentas fechadas prendem seus slides em binários opacos
- Difícil versionar no Git ou revisar com LLMs

:: b
### A resposta
- **Texto puro** versionável (\`.mdx\` + \`.mdl\`)
- **Exportação editável** para \`.pptx\` e PDF 16:9
`,

  'modelos-prontos/diagrama-mermaid.mdx': `---
title: Modelo Pronto — Diagramas Mermaid
author: usuario-demo
default_layout: diagrama.mdl
aspect_ratio: 16:9
theme: dark
---

:: t
# Sequência de Interação com IA (Modo Local)

:: m
\`\`\`mermaid
sequenceDiagram
  participant U as Usuário
  participant S as Estúdio
  participant D as Domínio LSD/MDX
  U->>S: Pede ajuste na barra inferior
  S->>D: Valida proposta .mdx/.mdl
  D-->>S: AST válido + zero erros
  S-->>U: Preview + Diff + Botão Aplicar
\`\`\`
`,
  ...EDITORIAL_DECKS,
};
