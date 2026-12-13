# Spec 03 — Assistente de IA Integrado (Harness v2 Agêntico)

> **Status:** Aprovada (v2.1)  
> **Módulos alvo:** `src/ai/`, `src/domain/slide-patch.ts`, `server/modules/ai-gateway/`  
> **ADR relacionado:** [ADR-003](../docs/adr/ADR-003-estrategia-ia-openrouter-vps-sem-ia.md)

---

## 1. Política de Disponibilidade (Local vs. VPS)

| Ambiente | `AI_ENABLED` padrão | Comportamento |
| :--- | :---: | :--- |
| **Local / Pessoal** (`APP_MODE=local`) | `true` (se `OPENROUTER_API_KEY` configurada) | Chat com IA totalmente ativo via **OpenRouter + DeepSeek** (estratégia inspirada no Karu-Live, especializada para apresentações). |
| **VPS Pública** (`APP_MODE=vps`) | **`false`** | **Desabilitado para o público geral** (proteção contra abuso de usuários e bots). A VPS opera como demonstração + galeria de modelos prontos. |

- Quando `AI_ENABLED=false`, o endpoint `/api/ai/*` **DEVE** retornar `403 Forbidden` com código `AI_DISABLED_IN_PUBLIC_MODE`, e a **barra inferior de IA** no frontend exibe um aviso claro explicando que o assistente está disponível rodando o SimpleDeck localmente com chave própria (mantendo o botão de dúvidas `?` sempre ativo).

---

## 2. Arquitetura do Harness v2 (`ai-gateway`)

### 2.1 Provedor OpenRouter, Privacidade e Prompt Cache
- Interface plugável `AITurnProvider` (com compatibilidade retroativa para `AIProvider` legado):
  - Suporte nativo a `tools`, `tool_choice`, streaming de `delta.content` e `delta.tool_calls`, e `stream_options: { include_usage: true }`.
- Implementação padrão: **`OpenRouterProvider`** (default `deepseek/deepseek-v4.1-flash`, configurável via `OPENROUTER_MODEL`).
- **Privacidade estrita:** toda chamada ao OpenRouter **DEVE** enviar `provider: { data_collection: "deny" }` no body e cabeçalho `X-Data-Collection: deny`.
- **Prompt Cache:** o `system` prompt **DEVE** ser 100% estático por modo editorial (`auto | executivo | didatico | tecnico | pitch`), sem incluir conteúdo dinâmico do deck ou índice de slide no `system`.
- **Defesa contra Prompt Injection:** todo conteúdo vindo do workspace do usuário (`.mdx`, `.mdl` ou futuros arquivos importados) **DEVE** ser encapsulado em `<untrusted_source_content origin="...">...</untrusted_source_content>` com escape de qualquer tag de fechamento interna.
- **Saída generosa para decks completos:** `max_tokens` padrão de `8192` para geração de apresentações, `temperature: 0.35`.

### 2.2 Skills Editoriais Selecionáveis (`editorialMode`)
O usuário pode escolher o perfil editorial na gaveta da IA (default `auto`):
1. `auto`: equilíbrio entre síntese visual no slide e profundidade nas notas; arco de 7–10 slides para apresentações completas, *action titles*, variedade de layouts e `:: notes`.
2. `executivo`: estrutura voltada a decisão (tese no topo, contexto/dados, opções/trade-offs, recomendação e próximos passos).
3. `didatico`: progressão conceitual, exemplos concretos, diagramas explicativos e síntese final.
4. `tecnico`: arquitetura, fluxos Mermaid limpos, tabelas comparativas, trade-offs e especificações.
5. `pitch`: problema, oportunidade, solução, evidências/diferenciais e chamada para ação.

### 2.3 Laço Agêntico com Tool Calling, Auto-Reparo e Checkpoints de 10 Ciclos
O servidor executa um laço multi-rodada **sem limite rígido de ciclos**, operando em lotes de `CHECKPOINT_INTERVAL = 10` ciclos com autorização explícita do usuário:
- Se a tarefa concluir em até 10 ciclos, encerra normalmente.
- Se ainda houver trabalho pendente ao concluir um lote de 10 ciclos (10, 20, 30...), o laço **não retorna erro**: pausa o estado completo em memória (`AICheckpointStore`, isolado por `ownerId`), consulta a IA para estimar o progresso restante (`remainingPercent` e resumo do que já fez e do que falta) e emite `event: checkpoint` com o gasto acumulado real (`spentUsd`), percentual restante estimado e projeção de custo restante (`estimatedRemainingUsd`).
- O usuário pode clicar em **"Autorizar +10 ciclos"** (enviando `resumeCheckpointId` para retomar exatamente do ponto pausado sem perder contexto nem repetir trabalho) ou **"Parar aqui"**.
- **Ferramentas de leitura/planejamento:**
  - `planejar_roteiro`: define público-alvo, tese central e roteiro slide a slide (título de ação, evidência/conteúdo-chave, layout escolhido e elemento visual) antes de redigir o `.mdx`.
  - `listar_workspace`: lista os decks e layouts disponíveis no estúdio.
  - `ler_deck`: lê o conteúdo `.mdx` do deck atual ou de outro deck enviado no contexto da sessão (até `24.000` chars por chamada com paginação opcional `offset`, lista exata de `usedLayouts` referenciados pelo deck e encapsulamento em `<untrusted_source_content>`).
  - `ler_layout`: lê o código LSD `.mdl` completo e os blocos válidos de um layout.
- **Ferramentas de mídia e imagens livres (somente em `APP_MODE=local`, desligadas na VPS pública):**
  - `buscar_imagens(query, limit?)`: consulta a API pública da Wikimedia Commons (`commons.wikimedia.org`) por imagens de licença livre (PNG/JPEG/WebP com largura `>= 640px`), retornando título, dimensões, autor, licença e URL direta de download.
  - `baixar_imagem_asset(url, fileName)`: valida allowlist estrita de domínios HTTPS (`upload.wikimedia.org`, `images.unsplash.com`, `images.pexels.com` — anti-SSRF sem redirecionamentos fora da allowlist), baixa com teto de `5 MB`, valida assinatura binária (`magic bytes`) e grava na biblioteca local (`.local-data/assets/`, servida em `/api/assets/<arquivo>`), retornando o caminho portável `assets/<arquivo>` para uso direto em `default.bgimage="assets/<arquivo>"` ou `![legenda](assets/<arquivo>)`.
- **Pastas de referência externas somente-leitura (`/add-dir <pasta>`, somente em `APP_MODE=local`):**
  - O usuário pode conectar pastas locais explicitamente via comando `/add-dir <pasta>` na barra da IA (listar com `/dirs`, desconectar com `/rm-dir <alias>` ou clicando em `×` no chip da pasta, e consultar a lista de comandos com `/help` ou `/?`), via `GET/POST/DELETE /api/ai/reference-dirs` (`403 REFERENCE_DIRS_LOCAL_ONLY` na VPS).
  - **Persistência local:** a lista de pastas conectadas é persistida em `.local-data/reference-dirs.json` (configurável via `AI_REFERENCE_DIRS_PATH`, suportando `':memory:'` em testes, diretório `0700` e arquivo `0600`). Na inicialização do servidor, cada entrada persistida é revalidada contra existência, `realpath` e lista de raízes bloqueadas; pastas removidas ou bloqueadas são descartadas sem interromper o boot.
  - **Feedback local instantâneo de comandos `/`:** qualquer entrada iniciada por comando slash (`/<comando>`, sem outra `/` no primeiro token para preservar caminhos literais) desconhecido ou com erro de digitação (ex.: `/addir`, `/dir`) responde instantaneamente na gaveta com aviso claro, sugestão do comando mais próximo quando aplicável e indicação de `/help`, **sem** disparar chamada ao provedor de IA nem consumir tokens.
  - Ferramentas `listar_referencias(dir?, query?)` e `ler_referencia(dir, relativePath, offset?, maxChars?)` expõem **somente leitura** de arquivos de documentação/texto permitidos (`.md`, `.mdx`, `.mdl`, `.txt`, `.json`, `.yaml`, código-fonte), com bloqueio estrito anti-segredos (`.env*`, `*.key`, `*.pem`, `*secret*`, `*credential*`, `~/.ssh`, `~/.gnupg`, `~/.aws`, `.git`, `node_modules`) e proteção anti-escape de symlink (`realpath`). Todo conteúdo lido é encapsulado em `<untrusted_source_content>`.
- **Ferramentas de proposta com validação no servidor:**
  - `propor_deck` (`action: create_deck | replace_deck`, `targetName?`, `mdxContent`): executa `compileDeck()` usando os layouts reais do workspace **mais** quaisquer layouts validados por `propor_layout` no mesmo turno (*staging* intra-turno) + verificação de cercas/Mermaid.
  - `propor_slide` (`slideIndex?`, `slideContent`): aplica no slide alvo via `applySlideUpdate()` e valida o deck inteiro com `compileDeck()`.
  - `propor_layout` (`targetName`, `mdlContent`): valida com `parseLsd()` e disponibiliza o layout no *staging* do turno para validação subsequente de `propor_deck`/`propor_slide`.
- **Auto-reparo no laço (sintaxe + fitting):** se qualquer ferramenta de proposta detectar erro de domínio (`ORPHAN_BLOCK`, `MISSING_LAYOUT`, grade LSD inválida, deck vazio ou cerca desbalanceada), ela retorna `{ ok: false, diagnostics, repairHint }` ao modelo para que ele **corrija na rodada seguinte**. Além disso, `propor_deck` e `propor_slide` executam o estimador determinístico de encaixe (`evaluateDeckFit`); se houver blocos com extrapolação severa (`overflow > 115%`), solicitam automaticamente até 2 rodadas de **fitting** (`status: 'repair'`) indicando exatamente qual slide/bloco estourou para a IA enxugar o texto (movendo detalhes para `:: notes`), trocar de layout ou ajustar a grade `.mdl`.
- **Empurrão com recibo:** se o usuário pediu explicitamente criar/alterar deck, slide ou layout e o modelo respondeu apenas texto sem chamar ferramenta de proposta (nem gerar bloco estruturado), o laço faz 1 empurrão automático com `tool_choice: "required"`, emitindo `event: reset` para descartar o rascunho anterior.
- **Síntese limpa:** o texto exibido ao usuário prioriza o resumo final após a execução das ferramentas (emitindo `event: reset` quando rodadas intermediárias com chamadas de ferramenta geraram rascunho solto), evitando concatenar notas internas de execução.

### 2.4 Orçamento e Controle de Custo (`AIBudgetGuard` + Checkpoints)
- **Modo local (`APP_MODE=local`):** opera sem teto bloqueante por turno/dia por padrão (`UNLIMITED_BUDGET_LIMITS`), delegando o controle de gasto diretamente ao usuário nos checkpoints a cada 10 ciclos (com gasto real em USD e estimativa restante).
- **Limites explícitos / modo restrito:** `AIBudgetGuard` continua suportando tetos configuráveis (`DEFAULT_BUDGET_LIMITS`: `$0.15`/turno e `$2.00`/dia) e timeout padrão `90000ms` (`AI_TIMEOUT_MS`).
- Liquidação pelo uso real retornado pelo provedor (com fallback de estimativa por caracteres quando o provedor não reporta `usage`).
- Cancelamento limpo via `AbortSignal` vinculado ao encerramento prematuro da **resposta** (`res.on('close')` quando `!res.writableEnded`), evitando falsos aborts no Node 22 após a leitura do corpo `POST`.
- Turnos que falham ou são interrompidos persistem no SQLite o estado parcial/mensagem sanitizada de erro (sem expor segredos) para auditoria completa.

---

## 3. Protocolo SSE v2, Histórico SQLite (Padrão Karu) e Experiência na UI

### 3.1 Histórico Persistente em SQLite no Servidor (`server/modules/ai-gateway/history.ts`)
Seguindo o mesmo desenho do `karu-live`:
- Banco SQLite local nativo (`node:sqlite`, zero dependência externa) em `.local-data/ai-conversations.sqlite` (configurável via `AI_HISTORY_DB_PATH`, fora do versionamento Git, diretório `0700`, arquivo `0600`).
- **Isolamento por usuário (`owner_id`):** cada conversa pertence a quem a criou (`local-user` no modo local ou usuário autenticado na VPS); para outros usuários, retorna `404`.
- **Limites de proteção:** até `100` conversas ativas por usuário, `300` mensagens por conversa e `400.000` caracteres por conversa.
- **Auditoria completa de turnos:** cada mensagem do assistente guarda o texto final, a trilha de ferramentas executadas (`tools_json`, incluindo eventuais auto-reparos), as propostas geradas (`proposals_json`) e as métricas de uso/custo (`usage_json`) — **nunca** grava chaves de API nem segredos.
- **Compactação sem perda:** ao compactar conversas longas, o resumo é gravado em `conversations.summary` + `covered_until`, sem apagar nenhuma mensagem original do banco.
- **Endpoints REST:**
  - `GET /api/ai/conversations` (com filtros opcionais `archived=true|false` e busca normalizada `q=...`)
  - `POST /api/ai/conversations` (cria nova conversa)
  - `GET /api/ai/conversations/:id` (retorna conversa + mensagens)
  - `PATCH /api/ai/conversations/:id` (atualiza título, perfil editorial ou arquivamento)

### 3.2 Contexto enviado pela UI (`POST /api/ai/chat`)
- `conversationId` (opcional — se omitido, o servidor cria uma nova conversa e emite `event: conversation`).
- `messages`: histórico recente da conversa (com fallback para compactação local quando sem backend).
- `editorialMode`: `'auto' | 'executivo' | 'didatico' | 'tecnico' | 'pitch'`.
- `currentDeckName` e `currentDeckMdx`: deck ativo.
- `activeSlideIndex`: slide atualmente selecionado.
- `availableLayouts`, `layoutSpecs` e `layoutSources`: biblioteca de layouts reais (built-ins + customizados).
- `workspaceDecks`: resumo/conteúdo dos decks do workspace para leitura sob demanda (`listar_workspace` / `ler_deck`).

### 3.3 Eventos SSE emitidos pelo servidor
1. `event: conversation` → `{ id, title, editorialMode }` (identifica a conversa persistida no SQLite)
2. `event: tool` → `{ name, status: 'running' | 'ok' | 'repair', summary }`
3. `event: reset` → `{}` (descarta texto parcial antes de um empurrão)
4. `event: token` → `{ delta }`
5. `event: proposal` → `{ action, targetName?, content, diagnostics, hasErrors, slideCount? }`
6. `event: checkpoint` → `{ checkpointId, cyclesCompleted, nextCycles, spentUsd, estimatedRemainingPercent, estimatedRemainingUsd, summary }` (pausa a cada 10 ciclos aguardando autorização do usuário para continuar)
7. `event: usage` → `{ promptTokens, completionTokens, totalTokens, estimatedCostUsd, rounds }`
8. `event: done` → `{ ok: true }`
9. `event: error` → `{ message, code?, request_id? }`

### 3.4 Regra de ouro (Autoria Humana), Aprovação em Lote e Gestão de Conversas
- Nenhuma proposta altera o editor automaticamente sem clique explícito em **"Aplicar proposta"**, **"Aplicar todas"** ou **"Salvar como novo deck"**.
- Antes de aplicar, o estado anterior entra na pilha de **Undo** (desfazer em 1 clique).
- **Aprovação sem fricção nem perda de contexto:**
  - Quando uma resposta traz 2 ou mais propostas (ex.: família de layouts `.mdl` + deck `.mdx`), a UI exibe uma barra de lote com **"Aplicar todas (N)"** (aplicando `.mdl` antes de `.mdx`) e **"Ignorar todas"**.
  - Cada proposta rastreia seu estado (`pending` | `applied` | `dismissed`), exibe botão **"Ignorar"** e mantém o código-fonte recolhível por padrão (`Ver código`).
  - Aplicar um layout `.mdl` **não** troca o palco da apresentação para a aba `Layouts`, e a gaveta da IA **permanece aberta** enquanto ainda existirem propostas pendentes na conversa.
  - Quando a gaveta estiver fechada e houver propostas pendentes (ou conversa ativa), a barra inferior exibe um botão/badge claro de retomada (ex.: `6 pendentes`).
- Quando o histórico SQLite do servidor está ativo, ele é a **fonte única da verdade** na UI (sem misturar mensagens legadas do IndexedDB). O fallback em IndexedDB só é carregado quando o backend está offline.

---

## 4. Critérios de Aceitação
- [x] Em `APP_MODE=vps` com configuração padrão, `/api/ai/chat` retorna `403` e nunca faz chamadas externas.
- [x] Todos os testes do `ai-gateway` usam providers mock/scripted (zero tráfego de rede).
- [x] `OpenRouterProvider` envia `data_collection: "deny"`, `X-Data-Collection: deny`, `include_usage: true` e system prompt estático separado do contexto `<untrusted_source_content>`.
- [x] O laço agêntico executa auto-reparo automático quando uma rodada gera `ORPHAN_BLOCK` ou erro de LSD, entregando proposta válida (0 erros) ao cliente.
- [x] `AIBudgetGuard` bloqueia execução acima do teto configurado e reporta uso/custo no evento `usage`.
- [x] Histórico de conversas persiste em SQLite (`0600`) com isolamento por dono, busca normalizada, arquivamento, compactação sem perda e gravação automática de ferramentas/propostas/uso em cada turno.
- [x] Proposta de `.mdx`/`.mdl` da IA é validada pelo `src/domain/` antes de habilitar aplicação, e o botão **Desfazer** restaura o estado anterior integralmente.

---

## 5. Visual → Texto (`PPTX / PDF → .mdx + .mdl` via IA)
- **Política de disponibilidade:** ativo quando a IA está habilitada (`AI_ENABLED=true`, padrão em `APP_MODE=local`). Quando `AI_ENABLED=false` (padrão na VPS pública), os endpoints `/api/ai/external-decks*` **DEVEM** retornar `403 Forbidden` (`AI_DISABLED_IN_PUBLIC_MODE`).
- **Ingestão, conversão fiel determinística e validação (`server/modules/ai-gateway/external-deck.ts` + `external-deck-converter.ts`):**
  - Endpoints REST:
    - `POST /api/ai/external-decks/upload?name=<arquivo>`: recebe binário (`application/octet-stream`, limite `15 MB`), valida assinatura binária (*magic bytes* ZIP + `ppt/presentation.xml` para `.pptx`, ou `%PDF-` para `.pdf`), protege contra *Zip Slip* / *Zip Bomb* (`<= 500` entradas, rejeita `..`), extrai a estrutura visual/textual (incluindo detecção de tema `light`/`dark`) e persiste o resultado analisado em memória (`ExternalDeckStore`, isolado por `ownerId`, máximo de 8 arquivos por sessão).
    - `GET /api/ai/external-decks`: lista os arquivos enviados na sessão do usuário (`id`, `fileName`, `format`, `aspectRatio`, `slideCount`, `extractedAssets`, `warnings`, `uploadedAt`).
    - `POST /api/ai/external-decks/:id/convert`: executa **conversão determinística fiel 1:1** (`convertExternalDeckToSimpleDeck`) diretamente para `.mdx` validado por `compileDeck()`, **sem gastar chamada à IA nem reescrever o conteúdo do usuário** — preserva 100% dos slides na ordem original, textos, bullets, tabelas Markdown, imagens extraídas em `assets/*` e notas do apresentador em `:: notes`, mapeando cada slide ao layout da biblioteca mais aderente à sua geometria `(x, y, w, h)` e aplicando `theme` (`light`/`dark`) compatível com o original.
    - `DELETE /api/ai/external-decks/:id`: remove o arquivo analisado da sessão.
  - **Extração `.pptx` (OOXML via JSZip):**
    - Lê ordem real dos slides (`ppt/presentation.xml` + `_rels`), dimensões `p:sldSz` (`16:9` vs `4:3`), fundo dominante (`light`/`dark`), caixas de texto (`p:sp`) com geometria normalizada `(x, y, w, h)` em `0..1`, placeholders (`title`, `ctrTitle`, `subTitle`, `body`), parágrafos/listas, tabelas nativas (`a:tbl`), notas do apresentador (`ppt/notesSlides/*.xml`) e imagens embutidas (`ppt/media/*`) — salvando automaticamente imagens válidas (PNG/JPEG/WebP validadas por *magic bytes*) no `AssetStore` local para reuso como `assets/<arquivo>`.
  - **Extração `.pdf` (parser TypeScript puro sem dependência externa):**
    - Extrai páginas, `MediaBox` (`16:9` vs `4:3`), streams de conteúdo (inclusive comprimidos com `/FlateDecode` via `node:zlib`), blocos `BT ... ET` com posições normalizadas `(x, y)`, operadores `Tj`/`TJ` e `ToUnicode` CMap quando presente; quando o PDF for puramente rasterizado (sem camada de texto selecionável), retorna aviso explícito em `warnings`.
- **Ferramenta no Harness v2 (`analisar_apresentacao_externa`) — modo opcional com IA:**
  - Parâmetros: `deckId?` (opcional; padrão = último arquivo enviado), `slideStart?` (1-based, padrão `1`), `slideEnd?` (janela padrão de até 25 slides em formato estruturado compacto para evitar truncamento e loop de releitura).
  - Retorna metadados estruturais (`fileName`, `format`, `aspectRatio`, `theme`, `slideCount`, `extractedAssets`, `warnings`) e representação textual compacta dos slides solicitados com dicas geométricas (`layoutHint`), regiões `(x,y w×h)`, textos, tabelas e notas — **100% encapsulado em `<untrusted_source_content origin="external-deck:...">`** para defesa contra *prompt injection*.
  - Quando acionada via IA, a diretriz editorial prioriza **conversão fiel ao original** (sem reescrever ou resumir o conteúdo sem pedido explícito), com guarda anti-loop em `loop.ts` (evita repetição idêntica de ferramentas de leitura no mesmo turno) e janela de poda ampliada (`PRUNE_THRESHOLD_CHARS = 180.000`, preservando os 6 retornos mais recentes).
- **Experiência na UI (`src/main.ts` + `src/ai/ai-client.ts`):**
  - Card **`Importar PowerPoint / PDF (.pptx / .pdf)`** no modal superior **`Importar`** (visível/ativo quando em modo local ou `AI_ENABLED=true`) para enviar arquivos `.pptx` ou `.pdf`, centralizando toda importação na barra superior sem poluir o cabeçalho da gaveta de IA.
  - Barra de chips exibindo os arquivos enviados (`nome.pptx · N slides`) com ação **`Extrair conteúdo`** (extração determinística instantânea 1:1 de textos, tabelas, imagens e notas, $0, sem IA, gerando proposta validada pronta para revisar e salvar com Undo), ação **`Com IA`** (conversão estruturada/diagramada via Harness v2) e botão `×` para remover o arquivo da sessão.
  - **Resiliência de streaming SSE:** a rota `/api/ai/chat` desativa `server.requestTimeout`, envia `X-Accel-Buffering: no`, chama `res.flushHeaders()`, ativa `TCP_NODELAY` + `keepAlive`, emite *heartbeat* SSE (`: keepalive\n\n`) a cada 5s (protegido contra socket fechado), distingue desconexão do cliente de falha do provedor (com `error_name`/`error_code` estruturados no log sem vazar segredos), configura proxy Vite com timeout explícito não-nulo (`600_000ms` + `setTimeout(0)` no `configure`), realiza até 2 retentativas com backoff progressivo em falhas transitórias de stream/429/5xx do provedor, traduz falhas de transporte do navegador (ex.: `Error in input stream`) em mensagem amigável no frontend e evita descartar decks extensos (`>= 12` slides, 0 erros de domínio) por poucos avisos pontuais de fitting.

Na biblioteca editorial, `listar_workspace` inclui a orientação de uso de cada
layout embutido e `ler_layout` fornece também um exemplo Markdown. Quando a
fonte LSD local difere da embutida, as ferramentas apresentam a grade real.
