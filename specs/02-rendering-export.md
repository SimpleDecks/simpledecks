# Spec 02 — Renderização & Exportação (CSS Grid, Mermaid, PPTX, PDF, ZIP)

> **Status:** Aprovada (v1.0)  
> **Módulos alvo:** `src/render/`, `src/export/`

---

## 1. Renderização em Tela (`src/render/`)

### 1.1 Palco 16:9 Escalável (CSS Grid 1:1)
- O slide **DEVE** ser renderizado em um container de proporção fixa (`1920x1080` virtual para `16:9`, ou `1440x1080` para `4:3`) escalado proporcionalmente (`transform: scale(...)`) para caber no palco central ou em tela cheia sem distorcer tipografia ou padding.
- A grade LSD traduz diretamente para CSS Grid (`grid-template-columns: repeat(N, 1fr)`, `grid-template-rows: repeat(M, 1fr)`), posicionando cada quadrilátero por `grid-column` / `grid-row`.
- **Fundo de imagem (`default.bgimage`):** quando o layout define `default.bgimage`, a imagem cobre o `canvas` inteiro (`1920×1080` ou `1440×1080`, `background-size: cover`, com camada sutil de contraste para preservar legibilidade do texto), sem repetir a imagem dentro de cada quadrilátero individual (que só exibe `bgimage` quando declarado explicitamente no próprio bloco).
- **Auto-ajuste de segurança (anti-corte):** após montar o slide no palco, se o DOM real detectar overflow vertical em algum quadrilátero (`scrollHeight > clientHeight`), o renderizador aplica redução gradual de escala tipográfica naquele bloco (até o piso legível de `70%`) para evitar texto cortado na tela, sinalizando visualmente quando o slide estiver apertado para o usuário acionar o fitting.
- **Segurança:** toda árvore de elementos Markdown **DEVE** ser montada via `document.createElement` / `textContent` (zero `innerHTML`).

### 1.2 Renderização de Diagramas Mermaid
- Blocos `mermaid` são renderizados via `mermaid` com `securityLevel: 'strict'` e tema sincronizado (`dark` / `default`).
- O SVG resultante **DEVE** passar por sanitização estrita antes de ser anexado ao DOM (remoção de `<script>`, atributos `on*` e URIs `javascript:`).
- Erros de sintaxe Mermaid **NÃO PODEM** quebrar a renderização do slide: exibem um card discreto de erro no quadrilátero com a linha do problema.
- O SVG deve ajustar-se automaticamente (`max-width: 100%; max-height: 100%; object-fit: contain`) ao quadrilátero LSD.

### 1.3 Modo Apresentação (Tela Cheia)
- Acionado por botão `Apresentar` ou tecla `F5`.
- Utiliza Fullscreen API nativa do navegador.
- Atalhos obrigatórios (paridade com SimpleDeck `0.2.6`):
  - Próximo slide: `ArrowRight`, `ArrowDown`, `Space`, `l`, `j`, `PageDown`.
  - Slide anterior: `ArrowLeft`, `ArrowUp`, `h`, `k`, `PageUp`.
  - Sair: `Escape`, `q`.
  - Ajuda rápida: `?` (overlay temporário de 3 segundos).

---

## 2. Exportação (`src/export/`)

### 2.1 Exportação `.pptx` Editável (`PptxGenJS`)
- Tamanho do slide: `LAYOUT_WIDE` (`13.333 in × 7.5 in` para `16:9`).
- **Mapeamento matemático LSD -> PowerPoint:**
  - Para cada quadrilátero com coordenadas normalizadas `(x, y, w, h)`:
    - `boxX = x * 13.333`, `boxY = y * 7.5`, `boxW = w * 13.333`, `boxH = h * 7.5`.
    - Padding convertido proporcionalmente (`px / 1920 * 13.333` e `py / 1080 * 7.5`).
  - Fundo do quadrilátero: retângulo com `bgcolor` ou `bgimage` (com crop/cover).
  - Conteúdo textual: **caixas de texto nativas e editáveis** no PowerPoint, preservando `h1`–`h3`, listas com bullets/indentação, `bold`, `italic`, `strikethrough`, `fontcolor`, `halign`, `valign` e tabelas nativas.
  - **Diagramas Mermaid no PPTX:** o SVG renderizado é rasterizado em `<canvas>` offscreen a **3x** (alta nitidez em projetores) como PNG transparente e inserido exatamente na área do quadrilátero preservando proporção.

### 2.2 Exportação PDF 16:9
- Folha de estilo `@media print` dedicada com `@page { size: 1920px 1080px; margin: 0; }`, ocultando chrome da UI e quebrando exatamente 1 slide por página com fundos preservados (`print-color-adjust: exact`).

### 2.3 Pacote Portável `.simpledeck.zip`
- Estrutura padrão do arquivo `.simpledeck.zip`:
  - `manifest.json` (versão do schema, nome do deck, `default_layout`, data).
  - `deck.mdx`
  - `layouts/*.mdl` (todos os layouts referenciados pelo deck).
  - `assets/*` (todas as imagens referenciadas por `bgimage` ou `![alt](...)`).
- **Exportação com imagens locais:** ao exportar `.simpledeck.zip`, o estúdio coleta automaticamente todas as referências `assets/<arquivo>` usadas em imagens Markdown (`![alt](assets/...)`) e em `bgimage` (`default.bgimage` e `<bloco>.bgimage`) dos layouts referenciados, carrega os binários de `/api/assets/<arquivo>` (quando disponíveis no servidor) e os inclui em `assets/*` no pacote.
- **Importação com upload automático de assets:** importar um `.simpledeck.zip` **DEVE** restaurar integralmente o deck, seus layouts e enviar automaticamente os `assets/*` do pacote para `POST /api/assets/upload?name=<arquivo>` (validados por *magic bytes* no servidor). Se a sanitização do servidor ajustar algum nome de arquivo, as referências correspondentes em `deck.mdx` e `layouts/*.mdl` importados são reescritas para o `assetPath` retornado; se a API local estiver indisponível, o deck e os layouts continuam sendo importados com aviso claro ao usuário. (Teste de round-trip obrigatório no CI.)

---

## 3. Critérios de Aceitação
- [ ] Renderização de 100% dos tipos Markdown + Mermaid sem qualquer uso de `innerHTML`.
- [ ] Exportação `.pptx` gera arquivo válido (assinatura ZIP/OOXML) contendo slides na ordem correta, caixas de texto editáveis e imagens PNG para diagramas Mermaid.
- [ ] Round-trip `.simpledeck.zip` (exportar → importar) preserva byte-a-byte o `.mdx` e os `.mdl`.

Para apresentações 4:3, a folha PDF acompanha o palco de 1440 × 1080.
O piloto orçamentário deve manter uma página por slide nas duas proporções.
