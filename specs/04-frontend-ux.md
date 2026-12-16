# Spec 04 — Frontend & Experiência do Usuário (Estética SavorChess)

> **Status:** Aprovada (v1.0)  
> **Módulos alvo:** `src/ui/`, `src/styles/`, `src/i18n/`  
> **Referência visual:** `savorchess/src/styles/main.css` e `savorchess/src/ui/app.ts`

---

## 1. Design Tokens (Paleta SavorChess)

```css
:root {
  --bg: #161512;
  --surface: #262421;
  --surface-2: #302e2b;
  --border: #3c3a37;
  --text: #e0dedb;
  --muted: #9e9b97;
  --accent: #629924;
  --accent-hover: #73b12d;
  --amber: #d4962a;
  --danger: #d9534f;
  --info: #4b8bbe;
}
```

- Tipografia do app: `-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif`, base `14px`, `line-height: 1.45`.
- Espaçamento compacto, bordas sutis de `1px`, foco nítido no conteúdo (palco central) sem poluição visual.

---

## 2. Arquitetura de Navegação (Barra Superior Enxuta + Barra Esquerda de Apresentações + Palco/IA + Barra Direita de Layouts)

### 2.1 Barra Superior (`.sd-session-bar`, altura `44px`) — Menu Limpo sem Separadores nem Marca
- Sem texto de marca, sem badge de modo, sem separadores verticais, sem botão de Editor e sem seletor de Layout do slide (movido para abaixo do palco):
- **Bloco esquerdo (na ordem exata da esquerda para a direita):**
  1. **Menu suspenso `Arquivo` (`File`):** dividido em blocos com subtítulos discretos:
     - **Apresentações:** `Nova apresentação`, `Nova pasta`, `Mover apresentação para pasta...` e `Abrir apresentação (.mdx / .zip)`.
     - **Layouts:** `Novo layout` e `Abrir layout (.mdl)`.
     - **Pasta de trabalho (somente em modo local com servidor ativo):** `Definir pasta de trabalho...` — abre modal exibindo o caminho ativo atual, campo para definir nova pasta (aceitando `~/...`) e opção de copiar apresentações e layouts atuais para a nova pasta sem sobrescrever arquivos existentes, alternando o cofre ao vivo sem reiniciar o servidor.
  2. **Select de Paleta** (`palette:` no frontmatter, trocando as cores da apresentação inteira sem duplicar `.mdl`).
  3. **Botão `Exportar`:** abre o modal dedicado exclusivamente à exportação (`PPTX`, `PDF`, `.simpledeck.zip`).
  4. **Botão `Importar`:** ao lado de `Exportar`, abre o modal dedicado à importação reunindo: (a) `.simpledeck.zip` / `.mdx` / `.mdl` e (b) conversão Visual → Texto de apresentações externas `.pptx` / `.pdf` (com listagem dos arquivos enviados na sessão e ações `Extrair conteúdo` $0 e `Com IA`).
  5. **Botão `Apresentar (F5)`** (cor `--accent`).
  6. **Botão `Lixeira`** (último item do bloco esquerdo — modal de itens excluídos com restauração e eliminação definitiva).
- **Bloco direito:**
  - **Seletor de idioma (`PT` / `EN`)**, sozinho no canto direito.

### 2.2 Shell Principal (`.sd-shell`) — Simetria Total: Apresentações (Esquerda) · Palco/IA (Centro) · Layouts (Direita)
Layout flex horizontal com `height: calc(100vh - 44px)` que permite **três modos naturais de trabalho**:
1. **Foco total no palco:** nenhum editor aberto (ambas as barras recolhidas ou nas abas de árvore) → palco central limpo.
2. **Edição de apresentação (`.mdx`) à esquerda:** a aba de edição `.mdx` ocupa o espaço da barra lateral esquerda, trocando a visão da árvore de apresentações pelo editor ao vivo do arquivo `.mdx` atual.
3. **Edição simultânea de apresentação (`.mdx`) e layout (`.mdl`):** a barra lateral direita gerencia os layouts (`.mdl`) com duas abas simétricas — **Árvore de layouts** e **Editor do layout selecionado** — permitindo editar `.mdx` à esquerda e `.mdl` à direita ao mesmo tempo enquanto o slide atualiza ao vivo no centro.

1. **Barra Lateral Esquerda (`.sd-sidebar`) — Apresentações (`.mdx`):**
   - **2 abas:**
     1. **Apresentações (árvore):** navegador em árvore de diretórios/arquivos `.mdx` com barra compacta só de ícones (criar nova pasta/projeto — vazia ou com apresentação inicial opcional — e criar nova apresentação), suporte a pastas fixadas, renomeação via **`F2`** ou **botão direito**, **migração de `.mdx` entre pastas (`Mover para pasta...`)** via botão direito ou menu `Arquivo ▾`, e exclusão discreta (`×`) com confirmação movendo para a **Lixeira**.
        - Ao criar uma **nova apresentação**, o fluxo pergunta a pasta de destino e permite **criar uma nova pasta** no ato; ao optar por nova pasta, pergunta o **esquema de layouts** desejado: usar apenas os padrões (`Layouts SimpleDecks`), criar um esquema próprio para aquela pasta, ou clonar os layouts de outra pasta como modelo.
        - Ao **migrar (mover) um `.mdx` para outra pasta**, o usuário pode escolher uma **pasta existente** ou **criar uma nova pasta no ato**; o sistema inspeciona `default_layout` e todos os `:: layout` / `:: template` do arquivo e leva automaticamente os layouts customizados necessários para a pasta irmã de layouts do destino (`<destino>/layouts/` no disco): move diretamente os layouts exclusivos daquele `.mdx` (preservando o nome) e clona + atualiza as referências no `.mdx` migrado quando um layout customizado ainda for usado por outros decks, sem duplicar layouts padrão (`Layouts SimpleDecks`).
     2. **Editor (`.mdx`):** editor ao vivo do arquivo `.mdx` da apresentação aberta (debounce `150ms`, botão `Salvar` / `Ctrl+S`, `+ Imagem`, `Desfazer`/`Refazer`, badge e painel de diagnósticos, destaque sincronizado de linhas ao clicar no slide).
   - **Colapsar / Expandir para a esquerda:**
     - Botão dedicado no topo da barra lateral para colapsar/expandir.
     - Quando **colapsada**, encolhe para uma **rail fina (`44px`)** exibindo no topo a **seta de expandir**, abaixo os **ícones das 2 abas** (`Apresentações` e `Editor .mdx` — clicar em um ícone já expande direto naquela aba) e no rodapé o logo da marca.
     - Quando colapsada, a **área central do slide se expande automaticamente**.
   - **Rodapé da barra lateral esquerda (marca única da aplicação):** botão fixo exibindo o **logo vetorial oficial SimpleDecks (Conceito 1B — pilha de 2 cartões + grade LSD âmbar/off-white)** + nome da marca **`SimpleDecks`** (`14px`, `font-weight: 600`) seguido da versão e modo em texto discreto sem badge (ex.: `v0.1.0 · Local`), com **altura fixa idêntica** (`--footer-bar-height: 48px`) à barra inferior de IA e ao rodapé da barra lateral direita. O mesmo logo compõe o favicon (`public/favicon.svg`) e o avatar oficial da organização (`public/simpledecks-avatar-512.png`).
     - **Modal "Sobre o SimpleDecks":** ao clicar no logo/nome no rodapé (ou no ícone equivalente na rail recolhida), abre um modal conciso em PT/EN explicando o que é a aplicação, o que ela faz e destacando sua simplicidade e arquitetura em texto puro (`.mdx` + `.mdl` + Mermaid) pensada para agilizar apresentações com Markdown e agentes de IA, acompanhado de um link externo seguro (`target="_blank"`, `rel="noopener noreferrer"`) para o **Guia Completo de Funcionalidades** (`docs/GUIA_FUNCIONALIDADES.md`).

2. **Divisor Vertical Redimensionável Esquerdo (`.sd-splitter`):**
   - Linha vertical entre a barra lateral esquerda e a área central que permite arrastar horizontalmente (`240px`–`680px`), preservando a última largura escolhida; bloqueado quando a barra esquerda estiver colapsada.

3. **Área Principal Central (`.sd-workspace`) — Palco Interativo do Slide + Barra Inferior de IA:**
   - **Área do Slide (`.sd-stage-area`):** sempre exibe a apresentação ativa ao vivo em todo o espaço central disponível, acompanhada da barra leve de controles (`Anterior`, `Slide X / Y`, `Próximo`, **seletor de Layout do slide atual** filtrado para `Layouts SimpleDecks` + layouts do projeto atual, alertas acionáveis `"Adaptar"` / `"Ajustar encaixe"` quando necessário e botão **`Apresentar (F5)`**), todos com altura uniforme (`28px`) e alinhamento vertical consistente na mesma linha.
   - **Sincronização por clique no slide (Click-to-Source):**
     - Ao clicar em qualquer área/região (`quadId`) do slide no palco (ex.: título, subtítulo, coluna, imagem, rodapé), a região recebe destaque visual sutil no palco (`:: <id>`) e sincroniza **somente nos editores que já estiverem abertos/visíveis** (nunca abre nem troca abas automaticamente), sempre operando sobre o **texto vivo** do `<textarea>` (com normalização CRLF → LF) e mantendo a largura do backdrop sincronizada à largura útil (`textarea.clientWidth` via `ResizeObserver`) para que o destaque visual nunca desalinhar em linhas longas com barra de rolagem:
       - **Editor esquerdo (`.mdx` aberto):** rola e destaca visualmente no arquivo `.mdx` exatamente o bloco completo `:: <id>` do slide atual (da diretiva `:: <id>` até a última linha de conteúdo do bloco, ignorando notas, comentários HTML isolados e cercas de código).
       - **Editor direito (`.mdl` aberto):** acompanha o layout do slide atual, rola e destaca visualmente no arquivo `.mdl` todas as linhas que definem aquela região (regras `<id>.*` e/ou linhas da matriz LSD onde `<id>` aparece), mantendo a seleção de texto contígua sem selecionar linhas pertencentes a outros blocos.
   - **Barra Inferior Central (`.sd-ai-bar`) — Estilo barra do Karu no Karu-Live:**
     - Fixa na parte inferior da área central (`48px`), alinhada aos rodapés laterais.
     - Contém botão de abrir/fechar conversa com badge de pendências ou indicador animado de processamento, campo de interação com a IA, **botão de enviar (seta)** e **botão de dúvidas (`?`)**.
     - No modo local (`AI_ENABLED=true`): interage com o assistente via OpenRouter + DeepSeek com preview/diff e Undo; na VPS pública (`AI_ENABLED=false`): exibe estado transparente de demonstração sem IA pública, mantendo o botão `?` sempre ativo.

4. **Divisor Vertical Redimensionável Direito (`.sd-splitter`) + Barra Lateral Direita (`.sd-editor-sidebar`) — Layouts (`.mdl`):**
   - **100% simétrica à barra lateral esquerda:**
     - **2 abas:**
       1. **Layouts (árvore escopada + mini-prévia visual):** exibe exclusivamente **duas pastas**:
          - **Pasta do projeto atual:** layouts customizados criados ou importados para a pasta/projeto da apresentação aberta (com criação, renomeação `F2`/botão direito e exclusão com aviso de impacto e envio para a Lixeira).
          - **`Layouts SimpleDecks`:** os 13 layouts estruturais padrão da aplicação (somente leitura como base de fábrica, com ação direta para personalizar no projeto atual).
          - **Botão `Importar de outro projeto`:** abre um modal que lista os outros projetos/pastas com layouts customizados e permite importar para o projeto atual **todos os layouts de outro projeto** ou **um layout específico (uma tela `.mdl`)**.
          - **Painel compacto de pré-visualização fixo na base da aba `Layouts`:** ao clicar em qualquer `.mdl` na árvore direita, exibe uma **amostra visual miniatura (16:9 ou 4:3)** da grade LSD (blocos `:: id`, proporções e cores da paleta ativa) **sem sobrescrever o palco central**, com nome, metadados da grade e ações diretas de 1 clique (**`Aplicar neste slide`** / estado `Em uso neste slide ✓` e **`Editar`** / **`Personalizar`**).
       2. **Editor (`.mdl`):** editor ao vivo do layout selecionado (debounce `150ms`, `Salvar` / `Ctrl+S`, `+ Imagem`, `Desfazer`/`Refazer`, badge e painel de diagnósticos, destaque sincronizado de linhas ao clicar no slide).
          - **Acompanhamento automático do slide atual:** ao navegar entre slides no palco, o editor direito acompanha automaticamente o layout (`layoutRef`) do slide ativo (permitindo ainda abrir qualquer `.mdl` manualmente pela árvore direita).
          - **Personalização segura de layouts padrão:** quando o layout exibido for um dos padrões de `Layouts SimpleDecks`, o editor entra em modo somente-leitura com uma barra contextual oferecendo o botão **`Personalizar neste projeto`**, que clona o `.mdl` para a pasta do projeto atual, aplica a cópia ao slide ativo (se ele usava esse padrão) e libera edição imediata.
     - **Colapsar / Expandir para a direita:**
       - Botão de colapsar (`chevron-right`) no topo esquerdo do cabeçalho direito quando expandido.
       - Quando **colapsada** (estado inicial padrão para maximizar o palco), encolhe para uma **rail fina (`44px`) à direita** exibindo no topo a **seta de expandir (`chevron-left`)** e abaixo os **ícones das 2 abas** (`Layouts` e `Editor .mdl` — clicar em qualquer ícone expande direto naquela aba).
       - **Divisor vertical redimensionável** entre a área central e a barra direita (`240px`–`680px`, preservando a largura escolhida e bloqueado quando retraído), com rodapé de `48px` alinhado à barra inferior de IA.

---

## 3. Internacionalização (i18n) e Acessibilidade
- Suporte completo a **Português (`pt`)** e **Inglês (`en`)** sem recarregar a página.
- Navegação por teclado em todos os controles principais (`focus-visible`, `aria-label`, `role="tablist"`/`role="tab"`).
- Responsividade: abaixo de `1100px`, empilha as colunas de forma utilizável mantendo o palco central prioritário.

---

## 4. Critérios de Aceitação
- [ ] Zero ocorrências de `innerHTML`, `outerHTML` ou `insertAdjacentHTML` em `src/` (verificado por `no-innerhtml.test.ts`).
- [ ] Troca de idioma PT/EN atualiza toda a interface sem perder estado do editor.
- [ ] Ao criar uma nova apresentação, o `default_layout` escolhido é gravado no frontmatter e recarregado automaticamente ao reabrir o deck.

## Biblioteca editorial de layouts e roteiros

O catálogo reúne os cinco layouts originais e sete composições LSD v2.1.
Os seletores de novo projeto e nova apresentação mostram nome e orientação
PT/EN, prévia da grade e exemplo inicial compatível com os blocos reais.
Uma alteração local da grade prevalece sobre a ficha do catálogo. A IA pode
consultar a finalidade, os blocos e o exemplo durante o planejamento.

| Layout novo | Finalidade |
| --- | --- |
| tabela-com-leitura.mdl | Comparar valores exatos e interpretar o desvio |
| evidencia-comentada.mdl | Examinar uma evidência com comentário lateral |
| decisao.mdl | Recomendar, ponderar riscos e encaminhar a aprovação |
| indicadores.mdl | Confrontar três métricas com as respectivas referências |
| titulo-conteudo.mdl | Expor objetivos, agenda, exercício ou síntese |
| etapas.mdl | Mostrar três entregas em sequência |
| numero-destaque.mdl | Explicar a importância de uma medida contextualizada |

A pasta modelos-prontos oferece roteiros sintéticos de relato executivo,
orçamento, produto, planejamento, acompanhamento de projeto, tecnologia e
aula. O piloto orçamentário contém três slides com o desvio em tabela,
a decomposição das causas e uma decisão com responsável e prazo.
Os modelos funcionam sem IA e sem recursos remotos. Workspaces existentes
recebem as adições uma vez, preservando arquivos editados e exclusões.
O piloto deve renderizar nas duas proporções, seguir para impressão e PPTX
com a tabela editável e reabrir do pacote ZIP com todos os layouts.
