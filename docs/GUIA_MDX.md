# Guia Rápido de Markdown (`.mdx`) — SimpleDecks

> **Resumo em 10 segundos:** uma apresentação no SimpleDecks é um arquivo texto **`.mdx`** escrito em Markdown comum, com `---` separando os slides e diretivas `:: <bloco>` encaixando cada pedaço de conteúdo em uma área do [layout `.mdl`](GUIA_MDL.md).

---

## 1. Anatomia de um arquivo `.mdx`

```markdown
---
title: Revisão de Arquitetura
author: usuario-demo
default_layout: duas-colunas.mdl
palette: escuro-ambar
aspect_ratio: 16:9
theme: dark
---

:: layout capa.mdl
:: t
# **Revisão de Arquitetura**

:: s
Decisões técnicas e próximos passos do trimestre

:: notes
Fala inicial de 1 minuto contextualizando o objetivo da reunião.

---

:: t
# Onde estamos hoje

:: a
### Pontos fortes
- Entregas contínuas em texto puro
- Exportação fiel para **PowerPoint** e **PDF**

:: b
### Próximos passos
1. Unificar indicadores
2. Automatizar testes de regressão

:: notes
Reforçar que cada item pode ser editado em qualquer editor de texto.
```

---

## 2. Frontmatter YAML (opcional)

O bloco inicial entre `---` e `---` na linha 1 configura os padrões da apresentação inteira. Todas as chaves são opcionais (arquivos sem frontmatter também funcionam normalmente):

| Chave | Valores aceitos | Padrão | Para que serve |
| :--- | :--- | :---: | :--- |
| `title` | Texto livre | `Sem título` | Título da apresentação |
| `author` | Texto livre | *(vazio)* | Autor exibido nos metadados |
| `default_layout` | Nome de um arquivo `.mdl` (ex.: `duas-colunas.mdl`) | `default.mdl` | Layout aplicado a todos os slides sem override |
| `palette` | `escuro-ambar`, `azul-camadas`, `claro-editorial`, `floresta-noturna`, `grafite-minimal` | *(cores do `.mdl`)* | Troca a paleta de cores do deck inteiro sem duplicar arquivos `.mdl` |
| `aspect_ratio` | `16:9` ou `4:3` | `16:9` | Proporção do palco virtual (`1920×1080` ou `1440×1080`) |
| `theme` | `dark` ou `light` | `dark` | Tema base do deck |

---

## 3. Slides, diretivas `::` e notas do apresentador

| Sintaxe | O que faz |
| :--- | :--- |
| `---` *(linha isolada)* | Inicia um **novo slide** (linhas `---` dentro de blocos de código ```` ``` ```` são ignoradas). |
| `:: layout nome.mdl` | Troca o layout **apenas daquele slide** (também aceita `:: template nome.mdl`). |
| `:: <id>` | Direciona o conteúdo abaixo para a área `<id>` definida no layout `.mdl` (ex.: `:: t`, `:: a`, `:: b`). |
| *(sem `:: <id>`)* | Todo conteúdo antes da primeira diretiva vai para o bloco `default`. |
| `:: notes` | **Notas do apresentador:** ficam salvas no `.mdx` e **não** aparecem visualmente no slide. |

### Precedência de layout em cada slide
1. `:: layout <arquivo.mdl>` escrito no próprio slide;
2. `default_layout:` definido no frontmatter;
3. `default.mdl` (fallback embutido).

> **Troca de layout sem perda:** ao trocar o layout de um slide no estúdio, o botão **`Adaptar blocos`** remapeia automaticamente `t`, `a`, `b`, `m`, `s` e `default` sem apagar conteúdo nem mexer em `:: notes`.

---

## 4. Elementos Markdown suportados

### Títulos e formatação inline
```markdown
# Título principal (h1)
## Subtítulo (h2)
### Seção (h3)

Texto com **negrito**, *itálico*, ***ambos***, ~~tachado~~, `código inline`
e [link seguro](https://example.com).
```
*(Por segurança anti-XSS, apenas links `http:`, `https:` e `mailto:` são aceitos.)*

### Listas (com múltiplos níveis) e citações
```markdown
- Primeiro ponto
  - Subitem detalhado
- Segundo ponto

1. Passo um
2. Passo dois

> Uma frase de impacto ou decisão em destaque.
```

### Tabelas GFM
```markdown
| Etapa | Prazo | Responsável |
| :--- | :---: | :--- |
| Especificação | Semana 1 | Equipe A |
| Entrega | Semana 2 | Equipe B |
```

### Blocos de código e diagramas Mermaid
````markdown
```ts
export function somar(a: number, b: number): number {
  return a + b;
}
```

```mermaid
flowchart LR
  MDX[".mdx (Conteúdo)"] --> Palco["Palco 16:9 / 4:3"]
  MDL[".mdl (Grade LSD)"] --> Palco
  Palco --> PPTX["Exportação .pptx / PDF"]
```
````

### Imagens locais (`assets/*`)
Use o botão **`+ Imagem`** no editor `.mdx` (que salva o arquivo na biblioteca local e insere a linha pronta):

```markdown
![Fluxo principal do sistema](assets/arquitetura.png)
```

---

## 5. Dicas rápidas para slides limpos

- **Evite muros de texto:** se um bloco ficar apertado, o estúdio sinaliza automaticamente (`Ajustar encaixe`) — mova detalhes falados para `:: notes` ou troque para um layout com mais área.
- **Combine layouts:** use `capa.mdl` no slide 1, `duas-colunas.mdl` para comparações, `diagrama.mdl` para Mermaid, `indicadores.mdl` para métricas e `decisao.mdl` no fechamento.
- **Click-to-Source:** clique em qualquer bloco do slide no palco para saltar instantaneamente para a linha exata no editor `.mdx` (e no `.mdl`).

---

## Ver também

- [**Guia Rápido de Layouts LSD (`.mdl`)**](GUIA_MDL.md) — aprenda a ler e criar suas próprias grades visuais.
- [**Guia Completo de Funcionalidades**](GUIA_FUNCIONALIDADES.md) — interface, atalhos, IA local e exportação.
- [**Especificação Técnica (Spec 01)**](../specs/01-domain-mdx-lsd.md) — contrato completo do parser e AST.
