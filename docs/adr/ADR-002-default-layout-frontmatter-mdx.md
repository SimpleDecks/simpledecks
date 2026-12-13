# ADR-002: Vínculo de Layout Padrão (`default_layout`) no Frontmatter do `.mdx`

- **Status:** Aceito
- **Data:** 2026-12-09
- **Decisores:** Adriano (AkDev64)

## Contexto
No SimpleDeck `0.2.6`, o template `.mdl` era selecionado globalmente na UI e não ficava registrado na apresentação (exceto overrides manuais slide a slide via `:: layout`). Ao reabrir uma apresentação antiga ou trocar de template, o usuário precisava procurar manualmente qual `.mdl` era compatível com os blocos `:: id` daquela apresentação.

## Decisão
Introduzir **Frontmatter YAML opcional** no topo dos arquivos `.mdx` (delimitado por `---` na primeira linha), contendo `default_layout` como propriedade canônica da apresentação, além de metadados (`title`, `author`, `aspect_ratio`, `theme`).

A ordem de resolução de layout por slide passa a ser determinística:
1. Override do slide (`:: layout nome.mdl`).
2. `default_layout` do frontmatter da apresentação.
3. Fallback built-in (`default.mdl`).

## Consequências
- **Positivas:** Todo deck abre instantaneamente com o layout correto; retrocompatibilidade total com `.mdx` legados sem frontmatter; validação imediata de blocos órfãos no editor.
- **Negativas:** O parser `.mdx` precisa distinguir o bloco `---` inicial (frontmatter YAML) dos separadores `---` entre slides.
