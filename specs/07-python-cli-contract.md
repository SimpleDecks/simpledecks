# Spec 07 — Contrato Compartilhado para a Fase 2 (Python CLI)

> **Status:** Aprovada (v1.0)  
> **Consumidor futuro:** `simpledeck-cli` (Python 3.12, `uv`, `ruff`, `mypy --strict`)

---

## 1. Objetivo
Garantir que a **Fase 2 (Python CLI)** — voltada para automação de terminal, pipelines CI e fluxo com agentes locais (`simpledeck watch`, `simpledeck validate`, `simpledeck build`) — compartilhe **100% do mesmo contrato de arquivos e AST** definido pelo `simpledeck-web`, evitando divergência entre os dois projetos.

---

## 2. Contrato de Arquivos (Fonte da Verdade)
Ambos os projetos leem e gravam exatamente os mesmos formatos definidos na [Spec 01](01-domain-mdx-lsd.md):
- Apresentação: `*.mdx` (com frontmatter YAML contendo `default_layout`).
- Layout: `*.mdl` (LSD v2.1).
- Pacote portável: `*.simpledeck.zip` (`manifest.json` + `deck.mdx` + `layouts/*.mdl` + `assets/*`).

---

## 3. Esquema Canônico do AST (`DeckDocument` v1)

O parser de domínio (`src/domain/`) exporta um JSON determinístico que serve como fixture de conformidade cruzada (*golden tests*) entre TypeScript e Python:

```json
{
  "schemaVersion": "1.0",
  "meta": {
    "title": "string",
    "author": "string | null",
    "defaultLayout": "default.mdl",
    "aspectRatio": "16:9 | 4:3",
    "theme": "dark | light"
  },
  "slides": [
    {
      "index": 0,
      "layoutRef": "painel_ia.mdl",
      "layoutSource": "slide_override | deck_default | fallback",
      "notes": "string",
      "blocks": {
        "t": [
          { "type": "heading", "level": 1, "spans": [{ "text": "Título", "marks": ["bold"] }] }
        ],
        "b": [
          { "type": "mermaid", "source": "flowchart LR\n  A --> B" }
        ]
      }
    }
  ],
  "diagnostics": [
    {
      "severity": "warning",
      "code": "ORPHAN_BLOCK",
      "slideIndex": 0,
      "line": 14,
      "message": "Bloco 'c' não existe no layout 'default.mdl'."
    }
  ]
}
```

---

## 4. Golden Fixtures Compartilhadas
- A pasta `fixtures/golden/` em `simpledeck-web` conterá pares `*.mdx` + `*.mdl` + `*.expected.ast.json`.
- Na Fase 2, o repositório Python CLI importará exatamente os mesmos `golden fixtures` em sua suíte `pytest`, garantindo paridade matemática entre o parser TypeScript e o parser Python.
