import { matchingLayoutCard } from '../../../src/domain/layout-catalog.js';
import {
  applySlideUpdate,
  BUILTIN_LAYOUT_SOURCES,
  compileDeck,
  evaluateDeckFit,
  getBuiltinLayouts,
  parseLsd,
  type DeckDocument,
  type Diagnostic,
  type LsdLayout,
} from '../../../src/domain/index.js';
import {
  formatExternalSlidesCompact,
  type ExternalDeckAnalysis,
  type ExternalDeckSummaryItem,
} from './external-deck.js';
import type { AIMediaGateway } from './media-search.js';
import { wrapUntrustedContent } from './prompts.js';
import type { ReferenceDirectoryManager } from './reference-dirs.js';

export type ProposalAction = 'create_deck' | 'replace_deck' | 'update_slide' | 'propose_layout';

export interface ValidatedProposalPayload {
  readonly action: ProposalAction;
  readonly targetName?: string;
  readonly content: string;
  readonly diagnostics: readonly Diagnostic[];
  readonly hasErrors: boolean;
  readonly slideCount?: number;
}

export interface ToolDefinition {
  readonly type: 'function';
  readonly function: {
    readonly name: string;
    readonly description: string;
    readonly parameters: Readonly<Record<string, unknown>>;
  };
}

export interface ExternalDeckContextAccessor {
  readonly list: () => readonly ExternalDeckSummaryItem[];
  readonly get: (deckId?: string) => ExternalDeckAnalysis | null;
}

export interface ToolExecutionContext {
  readonly currentDeckName: string;
  readonly currentDeckMdx: string;
  readonly activeSlideIndex: number;
  readonly layoutSources: Readonly<Record<string, string>>;
  readonly workspaceDecks: Readonly<Record<string, string>>;
  readonly allowFitRepair?: boolean;
  readonly mediaGateway?: AIMediaGateway;
  readonly referenceDirs?: ReferenceDirectoryManager;
  readonly externalDecks?: ExternalDeckContextAccessor;
}

export interface ToolExecutionResult {
  readonly ok: boolean;
  readonly status: 'ok' | 'repair';
  readonly summary: string;
  readonly outputJson: string;
  readonly proposal?: ValidatedProposalPayload;
  readonly isFitRepair?: boolean;
}

export const TOOL_DEFINITIONS: readonly ToolDefinition[] = [
  {
    type: 'function',
    function: {
      name: 'planejar_roteiro',
      description:
        'Estrutura o roteiro editorial de uma apresentação antes de escrever o .mdx (público, tese, 7-10 slides com títulos de ação, evidências, layout e elemento visual).',
      parameters: {
        type: 'object',
        additionalProperties: false,
        required: ['audience', 'thesis', 'slides'],
        properties: {
          audience: { type: 'string', description: 'Público-alvo principal da apresentação.' },
          thesis: { type: 'string', description: 'Tese ou mensagem central da apresentação.' },
          slides: {
            type: 'array',
            minItems: 1,
            maxItems: 20,
            items: {
              type: 'object',
              additionalProperties: false,
              required: ['title', 'layout', 'objective'],
              properties: {
                title: { type: 'string', description: 'Action title do slide.' },
                layout: { type: 'string', description: 'Nome de arquivo .mdl existente.' },
                objective: { type: 'string', description: 'Ideia, dado ou evidência principal.' },
                visualElement: {
                  type: 'string',
                  description: 'Elemento visual (tabela, mermaid flowchart/pie/timeline, bullets, comparação).',
                },
              },
            },
          },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'listar_workspace',
      description:
        'Lista os decks (.mdx) e layouts (.mdl) disponíveis no estúdio com os IDs de blocos permitidos em cada layout.',
      parameters: {
        type: 'object',
        additionalProperties: false,
        properties: {},
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'ler_deck',
      description:
        'Lê o conteúdo .mdx do deck aberto atualmente ou de outro deck existente no workspace.',
      parameters: {
        type: 'object',
        additionalProperties: false,
        properties: {
          deckName: {
            type: 'string',
            description: 'Nome do deck no workspace. Omita para ler o deck aberto atualmente.',
          },
          maxChars: {
            type: 'number',
            description: 'Limite opcional de caracteres por leitura (padrão 24000, máximo 32000).',
          },
          offset: {
            type: 'number',
            description: 'Deslocamento inicial em caracteres para ler a continuação de decks muito grandes (padrão 0).',
          },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'ler_layout',
      description:
        'Lê o código LSD (.mdl) completo e os blocos válidos de um layout da biblioteca.',
      parameters: {
        type: 'object',
        additionalProperties: false,
        required: ['layoutName'],
        properties: {
          layoutName: {
            type: 'string',
            description: 'Nome exato do layout (ex: painel_ia.mdl, capa.mdl).',
          },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'propor_deck',
      description:
        'Valida no compilador do SimpleDeck e registra uma proposta de apresentação .mdx completa (novo deck ou substituição do deck atual). Se retornar ok=false, corrija os diagnósticos e chame novamente.',
      parameters: {
        type: 'object',
        additionalProperties: false,
        required: ['action', 'mdxContent'],
        properties: {
          action: {
            type: 'string',
            enum: ['create_deck', 'replace_deck'],
            description: 'create_deck para criar novo arquivo .mdx; replace_deck para substituir o deck atual.',
          },
          targetName: {
            type: 'string',
            description: 'Nome do arquivo .mdx sugerido (obrigatório ou recomendado em create_deck, ex: historia-ia.mdx).',
          },
          mdxContent: {
            type: 'string',
            description: 'Conteúdo completo em formato .mdx v2 (com frontmatter, slides, blocos válidos e :: notes).',
          },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'propor_slide',
      description:
        'Valida no compilador do SimpleDeck e registra uma proposta de alteração para um slide específico do deck atual.',
      parameters: {
        type: 'object',
        additionalProperties: false,
        required: ['slideContent'],
        properties: {
          slideIndex: {
            type: 'number',
            description: 'Índice zero-based do slide alvo. Omita para usar o slide ativo.',
          },
          slideContent: {
            type: 'string',
            description: 'Conteúdo .mdx v2 apenas deste slide (diretivas :: layout, :: <id> e :: notes opcionais).',
          },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'propor_layout',
      description:
        'Valida com o parser LSD v2.1 e registra uma proposta de novo layout (.mdl) com retângulos perfeitos.',
      parameters: {
        type: 'object',
        additionalProperties: false,
        required: ['targetName', 'mdlContent'],
        properties: {
          targetName: {
            type: 'string',
            description: 'Nome do arquivo de layout terminando em .mdl (ex: comparativo_3col.mdl).',
          },
          mdlContent: {
            type: 'string',
            description: 'Código LSD v2.1 completo (matriz de linhas [ a | b ] e propriedades de estilo).',
          },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'buscar_imagens',
      description:
        'Busca imagens livres (Wikimedia Commons) para usar como fundo (default.bgimage) ou ilustração (![alt](assets/...)) nos slides. Disponível apenas em modo local.',
      parameters: {
        type: 'object',
        additionalProperties: false,
        required: ['query'],
        properties: {
          query: {
            type: 'string',
            description: 'Termos de busca objetivos (preferencialmente em inglês ou nome próprio, ex: "Maracana stadium Brazil football").',
          },
          limit: {
            type: 'number',
            description: 'Quantidade máxima de resultados (padrão 5, máximo 8).',
          },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'baixar_imagem_asset',
      description:
        'Baixa uma imagem retornada por buscar_imagens, valida assinatura binária (PNG/JPG/WebP) e salva localmente em assets/<fileName> para uso direto em default.bgimage ou Markdown.',
      parameters: {
        type: 'object',
        additionalProperties: false,
        required: ['url', 'fileName'],
        properties: {
          url: {
            type: 'string',
            description: 'URL HTTPS direta retornada em downloadUrl por buscar_imagens.',
          },
          fileName: {
            type: 'string',
            description: 'Nome curto e descritivo do arquivo local (ex: selecao-maracana.jpg).',
          },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'listar_referencias',
      description:
        'Lista pastas externas conectadas pelo usuário via /add-dir (somente leitura) e os arquivos de documentação/código seguros disponíveis para consulta.',
      parameters: {
        type: 'object',
        additionalProperties: false,
        properties: {
          dir: {
            type: 'string',
            description: 'Alias opcional de uma pasta conectada (ex: "karu-live"). Omita para listar todas.',
          },
          query: {
            type: 'string',
            description: 'Filtro opcional de substring no caminho do arquivo (ex: "README", "docs/", "pitch").',
          },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'ler_referencia',
      description:
        'Lê em modo somente-leitura um arquivo de texto/documentação de uma pasta externa autorizada via /add-dir (conteúdo protegido contra prompt injection).',
      parameters: {
        type: 'object',
        additionalProperties: false,
        required: ['dir', 'relativePath'],
        properties: {
          dir: {
            type: 'string',
            description: 'Alias da pasta conectada retornado por listar_referencias.',
          },
          relativePath: {
            type: 'string',
            description: 'Caminho relativo do arquivo dentro da pasta (ex: "README.md" ou "docs/guia.md").',
          },
          offset: {
            type: 'number',
            description: 'Deslocamento inicial em caracteres para paginação (padrão 0).',
          },
          maxChars: {
            type: 'number',
            description: 'Limite máximo de caracteres desta leitura (padrão 20000, máximo 24000).',
          },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'analisar_apresentacao_externa',
      description:
        'Inspeciona um arquivo .pptx ou .pdf enviado pelo usuário na sessão (engenharia reversa Visual -> Texto), retornando proporção, geometria normalizada (x,y,w,h) das caixas, textos, tabelas, notas, imagens extraídas em assets/* e sugestão de layout por slide.',
      parameters: {
        type: 'object',
        additionalProperties: false,
        properties: {
          deckId: {
            type: 'string',
            description: 'ID ou nome do arquivo .pptx/.pdf enviado. Omita para analisar o arquivo mais recente.',
          },
          slideStart: {
            type: 'number',
            description: 'Número inicial do slide/página (1-based, padrão 1).',
          },
          slideEnd: {
            type: 'number',
            description: 'Número final do slide/página (inclusive; janela padrão de até 25 slides, máximo 30 por chamada).',
          },
        },
      },
    },
  },
];

function buildResolvedLayouts(
  layoutSources: Readonly<Record<string, string>>,
): Record<string, LsdLayout> {
  const layouts: Record<string, LsdLayout> = { ...getBuiltinLayouts() };
  for (const [name, source] of Object.entries(layoutSources)) {
    if (typeof source === 'string' && source.trim().length > 0) {
      layouts[name] = parseLsd(source, name);
    }
  }
  return layouts;
}

function buildCombinedLayoutSources(
  layoutSources: Readonly<Record<string, string>>,
): Record<string, string> {
  return {
    ...BUILTIN_LAYOUT_SOURCES,
    ...layoutSources,
  };
}

function hasUnbalancedCodeFence(content: string): boolean {
  const lines = content.replace(/\r\n/g, '\n').split('\n');
  let openChar: string | null = null;
  let openLen = 0;

  for (const line of lines) {
    const trimmed = line.trim();
    if (openChar !== null) {
      if (trimmed.length >= openLen && [...trimmed].every((ch) => ch === openChar)) {
        openChar = null;
        openLen = 0;
      }
      continue;
    }
    const match = /^(`{3,}|~{3,})/.exec(trimmed);
    if (match) {
      const marker = match[1] ?? '```';
      openChar = marker[0] ?? '`';
      openLen = marker.length;
    }
  }

  return openChar !== null;
}

const VALID_MERMAID_STARTERS = [
  'flowchart',
  'graph',
  'sequencediagram',
  'classdiagram',
  'statediagram',
  'erdiagram',
  'gantt',
  'pie',
  'mindmap',
  'timeline',
  'journey',
  'gitgraph',
  'quadrantchart',
  'xychart-beta',
];

interface MermaidQualityWarning {
  readonly code: 'MERMAID_CLASSDEF_FONTSIZE' | 'MERMAID_TALL_TD_IN_WIDE_BOX' | 'MERMAID_TOO_DENSE';
  readonly slide: number;
  readonly block: string;
  readonly message: string;
}

function getFirstMermaidDirectiveLine(code: string): string {
  const lines = code.split('\n');
  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (trimmed.length === 0 || trimmed.startsWith('%%')) {
      continue;
    }
    return trimmed;
  }
  return '';
}

function lintMermaidPresentationQuality(
  compiled: DeckDocument,
  layouts: Readonly<Record<string, LsdLayout>>,
): MermaidQualityWarning[] {
  const warnings: MermaidQualityWarning[] = [];

  for (const slide of compiled.slides) {
    const layout = layouts[slide.layoutRef] ?? layouts['default.mdl'];
    for (const [quadId, blocks] of Object.entries(slide.blocks)) {
      const quad = layout?.quadrilaterals[quadId];
      for (const node of blocks) {
        if (node.type !== 'mermaid') {
          continue;
        }
        const code = node.source.trim();
        const firstDirective = getFirstMermaidDirectiveLine(code);
        const hasInitFontSize = /%%\{[\s\S]*?fontSize[\s\S]*?\}%%/i.test(code);
        const hasInitMinNodeWidth = /%%\{[\s\S]*?minNodeWidth[\s\S]*?\}%%/i.test(code);

        if (/^\s*classDef\b[^\n]*font-size\s*:/im.test(code) && !hasInitFontSize) {
          warnings.push({
            code: 'MERMAID_CLASSDEF_FONTSIZE',
            slide: slide.index + 1,
            block: quadId,
            message:
              'Evite font-size dentro de classDef (o Mermaid mede a caixa antes do estilo e aperta/corta o texto). Remova font-size do classDef e use %%{init: {\'themeVariables\': {\'fontSize\': \'20px\'}}}%% no topo.',
          });
        }

        const isVerticalFlow = /^(?:flowchart|graph)\s+(?:TD|TB)\b/i.test(firstDirective);
        if (isVerticalFlow) {
          const brCount = (code.match(/<br\s*\/?>/gi) ?? []).length;
          if (quad && quad.w >= 0.7 && brCount >= 4 && !hasInitMinNodeWidth) {
            warnings.push({
              code: 'MERMAID_TALL_TD_IN_WIDE_BOX',
              slide: slide.index + 1,
              block: quadId,
              message:
                'flowchart TD com 4+ quebras <br/> dentro de bloco largo 16:9 fica alto e estreito (encolhe demais). Troque para flowchart LR, timeline ou use 1 linha por caixa com %%{init: {\'flowchart\': {\'minNodeWidth\': 520, \'rankSpacing\': 20}}}%%.',
            });
          }
        }

        const isFlowchart = /^(?:flowchart|graph)\b/i.test(firstDirective);
        if (isFlowchart) {
          const edgeCount = (code.match(/-->|==>|-\.->|---/g) ?? []).length;
          if (edgeCount > 10) {
            warnings.push({
              code: 'MERMAID_TOO_DENSE',
              slide: slide.index + 1,
              block: quadId,
              message:
                'Diagrama Mermaid muito denso para projeção em slide (>10 conexões). Agrupe em 3 a 6 macro-etapas no slide e leve os detalhes para :: notes.',
            });
          }
        }
      }
    }
  }

  return warnings;
}

function inspectMdxStructuralErrors(
  mdxContent: string,
  layouts: Readonly<Record<string, LsdLayout>>,
): {
  readonly compiled: DeckDocument;
  readonly diagnostics: readonly Diagnostic[];
  readonly structuralErrors: readonly {
    readonly code: string;
    readonly slide: number | null;
    readonly line: number;
    readonly message: string;
  }[];
  readonly mermaidWarnings: readonly MermaidQualityWarning[];
  readonly slideCount: number;
} {
  const compiled = compileDeck(mdxContent, {
    layouts,
    includeBuiltins: false,
  });
  const structuralErrors: Array<{
    readonly code: string;
    readonly slide: number | null;
    readonly line: number;
    readonly message: string;
  }> = [];

  if (hasUnbalancedCodeFence(mdxContent)) {
    structuralErrors.push({
      code: 'UNBALANCED_CODE_FENCE',
      slide: null,
      line: 1,
      message:
        'Há uma cerca de código (``` ou ~~~) aberta sem fechamento correspondente no .mdx.',
    });
  }

  if (compiled.slides.length === 0) {
    structuralErrors.push({
      code: 'EMPTY_DECK',
      slide: null,
      line: 1,
      message: 'A apresentação compilou com 0 slides. Inclua conteúdo válido para os slides.',
    });
  }

  for (const slide of compiled.slides) {
    for (const blocks of Object.values(slide.blocks)) {
      for (const node of blocks) {
        if (node.type === 'mermaid') {
          const code = node.source.trim();
          const firstDirective = getFirstMermaidDirectiveLine(code);
          const firstToken = firstDirective.split(/\s+/)[0]?.toLowerCase() ?? '';
          const substantiveLines = code
            .split('\n')
            .map((l) => l.trim())
            .filter((l) => l.length > 0 && !l.startsWith('%%'));
          if (
            code.length === 0 ||
            substantiveLines.length < 2 ||
            !VALID_MERMAID_STARTERS.some((starter) => firstToken.startsWith(starter))
          ) {
            structuralErrors.push({
              code: 'INVALID_MERMAID',
              slide: slide.index + 1,
              line: 1,
              message:
                'Bloco ```mermaid vazio ou sem diretiva/nós válidos (ex: flowchart LR seguido de nós com rótulos).',
            });
          }
        }
      }
    }
  }

  return {
    compiled,
    diagnostics: compiled.diagnostics,
    structuralErrors,
    mermaidWarnings: lintMermaidPresentationQuality(compiled, layouts),
    slideCount: compiled.slides.length,
  };
}

function normalizeFileName(raw: string | undefined, ext: '.mdx' | '.mdl', fallback: string): string {
  const trimmed = (raw ?? '').trim().replace(/^[/\\]+/, '');
  const base = trimmed.length > 0 ? trimmed.split('/').pop() ?? fallback : fallback;
  const clean = base.replace(/[^a-zA-Z0-9._-]/g, '-');
  if (!clean) {
    return fallback;
  }
  return clean.toLowerCase().endsWith(ext) ? clean : `${clean}${ext}`;
}

export async function executeToolCall(
  name: string,
  rawArgs: unknown,
  ctx: ToolExecutionContext,
): Promise<ToolExecutionResult> {
  const args =
    typeof rawArgs === 'object' && rawArgs !== null
      ? (rawArgs as Record<string, unknown>)
      : {};
  const layouts = buildResolvedLayouts(ctx.layoutSources);
  const combinedSources = buildCombinedLayoutSources(ctx.layoutSources);

  if (name === 'buscar_imagens') {
    if (!ctx.mediaGateway?.enabled) {
      return {
        ok: false,
        status: 'repair',
        summary: 'busca de imagens indisponível neste modo',
        outputJson: JSON.stringify({
          ok: false,
          error: 'Busca externa de imagens está disponível apenas em modo local (APP_MODE=local).',
        }),
      };
    }
    const query = typeof args['query'] === 'string' ? args['query'].trim() : '';
    const limit = typeof args['limit'] === 'number' ? args['limit'] : 5;
    if (query.length === 0) {
      return {
        ok: false,
        status: 'repair',
        summary: 'consulta vazia em buscar_imagens',
        outputJson: JSON.stringify({ ok: false, error: 'Informe um termo de busca não vazio.' }),
      };
    }
    try {
      const candidates = await ctx.mediaGateway.searchImages(query, limit);
      return {
        ok: true,
        status: 'ok',
        summary: `${candidates.length} imagem(ns) encontrada(s) para "${query.slice(0, 32)}"`,
        outputJson: JSON.stringify({
          ok: true,
          query,
          count: candidates.length,
          candidates,
          nextStep:
            candidates.length > 0
              ? 'Escolha as melhores imagens e chame baixar_imagem_asset(url, fileName) para salvá-las em assets/. Registre autor/licença em :: notes.'
              : 'Nenhum resultado adequado. Tente outros termos de busca (ex.: em inglês).',
        }),
      };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Falha na busca de imagens.';
      return {
        ok: false,
        status: 'repair',
        summary: 'falha na busca de imagens',
        outputJson: JSON.stringify({ ok: false, error: msg }),
      };
    }
  }

  if (name === 'baixar_imagem_asset') {
    if (!ctx.mediaGateway?.enabled) {
      return {
        ok: false,
        status: 'repair',
        summary: 'download de imagem indisponível neste modo',
        outputJson: JSON.stringify({
          ok: false,
          error: 'Download de imagens está disponível apenas em modo local (APP_MODE=local).',
        }),
      };
    }
    const url = typeof args['url'] === 'string' ? args['url'].trim() : '';
    const fileName = typeof args['fileName'] === 'string' ? args['fileName'].trim() : '';
    if (!url || !fileName) {
      return {
        ok: false,
        status: 'repair',
        summary: 'argumentos incompletos em baixar_imagem_asset',
        outputJson: JSON.stringify({
          ok: false,
          error: 'Informe url (de buscar_imagens) e fileName (ex: capa-estadio.jpg).',
        }),
      };
    }
    const saved = await ctx.mediaGateway.downloadToAsset(url, fileName);
    if (!saved.ok) {
      return {
        ok: false,
        status: 'repair',
        summary: `falha ao baixar ${fileName}`,
        outputJson: JSON.stringify({ ok: false, error: saved.reason }),
      };
    }
    return {
      ok: true,
      status: 'ok',
      summary: `salvou ${saved.asset.assetPath} (${Math.round(saved.asset.sizeBytes / 1024)} KB)`,
      outputJson: JSON.stringify({
        ok: true,
        assetPath: saved.asset.assetPath,
        publicUrl: saved.asset.publicUrl,
        mime: saved.asset.mime,
        sizeBytes: saved.asset.sizeBytes,
        usageHint: `Use "${saved.asset.assetPath}" em default.bgimage="${saved.asset.assetPath}" no .mdl ou ![legenda](${saved.asset.assetPath}) no .mdx.`,
      }),
    };
  }

  if (name === 'listar_workspace') {
    const layoutList = Object.values(layouts).map((layout) => ({
      name: layout.name,
      guidance: matchingLayoutCard(layout.name, combinedSources[layout.name])?.guidance.pt,
      blocks: Object.keys(layout.quadrilaterals),
      grid: `${layout.numCols}x${layout.numRows}`,
    }));
    const deckNames = Array.from(
      new Set([ctx.currentDeckName, ...Object.keys(ctx.workspaceDecks)].filter(Boolean)),
    );
    const localAssets = ctx.mediaGateway ? ctx.mediaGateway.listAssets().map((a) => a.assetPath) : [];
    return {
      ok: true,
      status: 'ok',
      summary: `${deckNames.length} decks · ${layoutList.length} layouts${localAssets.length > 0 ? ` · ${localAssets.length} imagens` : ''}`,
      outputJson: JSON.stringify({
        ok: true,
        currentDeckName: ctx.currentDeckName,
        activeSlideIndex: ctx.activeSlideIndex,
        decks: deckNames,
        layouts: layoutList,
        assets: localAssets,
      }),
    };
  }

  if (name === 'ler_deck') {
    const requested = typeof args['deckName'] === 'string' ? args['deckName'].trim() : '';
    const maxCharsRaw = typeof args['maxChars'] === 'number' ? args['maxChars'] : 24_000;
    const maxChars = Math.max(500, Math.min(32_000, Math.floor(maxCharsRaw)));
    const offsetRaw =
      typeof args['offset'] === 'number' && Number.isFinite(args['offset'])
        ? Math.max(0, Math.floor(args['offset']))
        : 0;

    const deckName = requested || ctx.currentDeckName || 'deck-atual.mdx';
    const content =
      requested.length === 0 || requested === ctx.currentDeckName
        ? ctx.currentDeckMdx
        : ctx.workspaceDecks[requested];

    if (typeof content !== 'string') {
      return {
        ok: false,
        status: 'repair',
        summary: `deck "${deckName}" não encontrado`,
        outputJson: JSON.stringify({
          ok: false,
          error: `Deck "${deckName}" não encontrado. Decks disponíveis: ${Object.keys(ctx.workspaceDecks).join(', ') || ctx.currentDeckName}.`,
        }),
      };
    }

    const compiled = compileDeck(content, { layouts, includeBuiltins: false });
    const usedLayouts = Array.from(
      new Set([
        compiled.meta.defaultLayout,
        ...compiled.slides.map((s) => s.layoutRef),
      ].filter((x): x is string => typeof x === 'string' && x.trim().length > 0)),
    );

    const safeOffset = Math.min(offsetRaw, content.length);
    const end = Math.min(content.length, safeOffset + maxChars);
    const truncated = end < content.length;
    const rawSlice = content.slice(safeOffset, end);
    const slice = truncated
      ? `${rawSlice}\n... [truncado no caractere ${end} de ${content.length}; chame ler_deck com offset=${end} para continuar]`
      : rawSlice;

    return {
      ok: true,
      status: 'ok',
      summary: truncated
        ? `leu ${deckName} (${safeOffset}-${end}/${content.length} chars)`
        : `leu ${deckName} (${content.length} chars, ${compiled.slides.length} slides)`,
      outputJson: JSON.stringify({
        ok: true,
        deckName,
        totalChars: content.length,
        offset: safeOffset,
        nextOffset: truncated ? end : null,
        truncated,
        slideCount: compiled.slides.length,
        usedLayouts,
        content: wrapUntrustedContent(deckName, slice),
      }),
    };
  }

  if (name === 'ler_layout') {
    const layoutName = typeof args['layoutName'] === 'string' ? args['layoutName'].trim() : '';
    const source = combinedSources[layoutName];
    const parsed = layouts[layoutName];
    const card = matchingLayoutCard(layoutName, source);
    if (!source || !parsed) {
      return {
        ok: false,
        status: 'repair',
        summary: `layout "${layoutName}" não encontrado`,
        outputJson: JSON.stringify({
          ok: false,
          error: `Layout "${layoutName}" não existe. Layouts disponíveis: ${Object.keys(layouts).join(', ')}.`,
        }),
      };
    }

    return {
      ok: true,
      status: 'ok',
      summary: `leu ${layoutName} (${Object.keys(parsed.quadrilaterals).join(', ')})`,
      outputJson: JSON.stringify({
        ok: true,
        layoutName,
        blocks: Object.keys(parsed.quadrilaterals),
        guidance: card?.guidance.pt,
        example: card?.example,
        grid: `${parsed.numCols}x${parsed.numRows}`,
        source: wrapUntrustedContent(layoutName, source),
      }),
    };
  }

  if (name === 'planejar_roteiro') {
    const audience = typeof args['audience'] === 'string' ? args['audience'].trim() : '';
    const thesis = typeof args['thesis'] === 'string' ? args['thesis'].trim() : '';
    const slides = Array.isArray(args['slides']) ? args['slides'] : [];

    if (!thesis || slides.length === 0) {
      return {
        ok: false,
        status: 'repair',
        summary: 'roteiro incompleto',
        outputJson: JSON.stringify({
          ok: false,
          error: 'Informe thesis e uma lista não vazia de slides (com title, layout e objective).',
        }),
      };
    }

    const unknownLayouts: string[] = [];
    for (const item of slides) {
      if (typeof item === 'object' && item !== null) {
        const l = (item as Record<string, unknown>)['layout'];
        if (typeof l === 'string' && !(l in layouts)) {
          unknownLayouts.push(l);
        }
      }
    }

    if (unknownLayouts.length > 0) {
      return {
        ok: false,
        status: 'repair',
        summary: `layout inexistente no roteiro: ${unknownLayouts.join(', ')}`,
        outputJson: JSON.stringify({
          ok: false,
          error: `Layouts inexistentes no roteiro: ${unknownLayouts.join(', ')}. Use apenas: ${Object.keys(layouts).join(', ')}.`,
          availableLayouts: Object.values(layouts).map((l) => ({
            name: l.name,
            blocks: Object.keys(l.quadrilaterals),
          })),
        }),
      };
    }

    return {
      ok: true,
      status: 'ok',
      summary: `roteiro aprovado (${slides.length} slides)`,
      outputJson: JSON.stringify({
        ok: true,
        audience: audience || 'geral',
        thesis,
        plannedSlides: slides.length,
        nextStep:
          'Agora chame propor_deck gerando todos os slides planejados com conteúdo rico, blocos válidos por layout e :: notes.',
        availableLayouts: Object.values(layouts).map((l) => ({
          name: l.name,
          blocks: Object.keys(l.quadrilaterals),
        })),
      }),
    };
  }

  if (name === 'propor_deck') {
    const action = args['action'];
    const mdxContent = typeof args['mdxContent'] === 'string' ? args['mdxContent'].trim() : '';
    if ((action !== 'create_deck' && action !== 'replace_deck') || mdxContent.length === 0) {
      return {
        ok: false,
        status: 'repair',
        summary: 'argumentos inválidos em propor_deck',
        outputJson: JSON.stringify({
          ok: false,
          error: 'propor_deck exige action ("create_deck" ou "replace_deck") e mdxContent não vazio.',
        }),
      };
    }

    const { compiled, diagnostics, structuralErrors, mermaidWarnings, slideCount } =
      inspectMdxStructuralErrors(mdxContent, layouts);
    const blockingDiagnostics = diagnostics.filter(
      (d) =>
        d.severity === 'error' ||
        d.code === 'ORPHAN_BLOCK' ||
        d.code === 'MISSING_LAYOUT' ||
        d.code === 'UNSAFE_URL' ||
        d.code === 'INVALID_FRONTMATTER',
    );
    const totalErrorCount = blockingDiagnostics.length + structuralErrors.length;
    if (totalErrorCount > 0) {
      return {
        ok: false,
        status: 'repair',
        summary: `${totalErrorCount} problema(s) de compilação — auto-reparo`,
        outputJson: JSON.stringify({
          ok: false,
          errorCount: totalErrorCount,
          diagnostics: [
            ...blockingDiagnostics.map((d) => ({
              code: d.code,
              slide: d.slideIndex !== null ? d.slideIndex + 1 : null,
              line: d.line,
              message: d.message,
            })),
            ...structuralErrors,
          ],
          availableLayouts: Object.values(layouts).map((l) => ({
            name: l.name,
            blocks: Object.keys(l.quadrilaterals),
          })),
          repairHint:
            'Corrija todos os problemas acima respeitando exatamente os blocos de cada layout e chame propor_deck novamente.',
        }),
      };
    }

    const fitReport = evaluateDeckFit(compiled, layouts);
    const overflowIssues = fitReport.issues.filter((i) => i.status === 'overflow');
    // Para decks extensos (>= 12 slides) já 100% válidos com apenas poucos blocos apertados (<= 3),
    // evita descartar e reescrever todos os slides do zero; entrega a proposta com avisos pontuais.
    const shouldSkipMinorFitRepairOnLargeDeck =
      slideCount >= 12 && overflowIssues.length <= 3 && mermaidWarnings.length === 0;
    if (
      (overflowIssues.length > 0 || mermaidWarnings.length > 0) &&
      ctx.allowFitRepair !== false &&
      !shouldSkipMinorFitRepairOnLargeDeck
    ) {
      const repairReasons: string[] = [];
      if (overflowIssues.length > 0) {
        repairReasons.push(`${overflowIssues.length} bloco(s) extrapolando espaço`);
      }
      if (mermaidWarnings.length > 0) {
        repairReasons.push(`${mermaidWarnings.length} ajuste(s) de diagramação Mermaid`);
      }
      return {
        ok: false,
        status: 'repair',
        isFitRepair: true,
        summary: `fitting: ${repairReasons.join(' + ')} — ajustando`,
        outputJson: JSON.stringify({
          ok: false,
          code: overflowIssues.length > 0 ? 'CONTENT_OVERFLOW' : 'MERMAID_LAYOUT_QUALITY',
          overflowCount: overflowIssues.length,
          ...(overflowIssues.length > 0
            ? {
                fitIssues: overflowIssues.map((i) => ({
                  slide: i.slideIndex + 1,
                  layout: i.layoutName,
                  block: i.quadId,
                  boxPx: `${i.boxWidthPx}x${i.boxHeightPx}`,
                  estimatedOccupancyPct: Math.round(i.occupancyRatio * 100),
                  suggestion: i.suggestion,
                })),
              }
            : {}),
          ...(mermaidWarnings.length > 0 ? { mermaidWarnings } : {}),
          repairHint:
            'Rodada de fitting e qualidade visual: ajuste os itens acima (enxugando texto para :: notes, ajustando layout .mdl ou corrigindo a diagramação/proporção dos blocos Mermaid) e chame propor_deck novamente.',
        }),
      };
    }

    const targetName =
      action === 'create_deck'
        ? normalizeFileName(
            typeof args['targetName'] === 'string' ? args['targetName'] : undefined,
            '.mdx',
            'apresentacao-ia.mdx',
          )
        : undefined;

    const proposal: ValidatedProposalPayload = {
      action,
      ...(targetName ? { targetName } : {}),
      content: mdxContent,
      diagnostics,
      hasErrors: false,
      slideCount,
    };

    return {
      ok: true,
      status: 'ok',
      summary: `${slideCount} slide(s) validado(s) com 0 erros`,
      outputJson: JSON.stringify({
        ok: true,
        action,
        ...(targetName ? { targetName } : {}),
        slideCount,
        warnings: diagnostics.length,
        message:
          'Proposta validada e entregue ao painel do usuário. Faça um resumo curto explicando o que foi criado.',
      }),
      proposal,
    };
  }

  if (name === 'propor_slide') {
    const slideContent =
      typeof args['slideContent'] === 'string' ? args['slideContent'].trim() : '';
    if (slideContent.length === 0) {
      return {
        ok: false,
        status: 'repair',
        summary: 'slideContent vazio',
        outputJson: JSON.stringify({
          ok: false,
          error: 'propor_slide exige slideContent não vazio.',
        }),
      };
    }

    const targetIndex =
      typeof args['slideIndex'] === 'number' && Number.isFinite(args['slideIndex'])
        ? Math.max(0, Math.floor(args['slideIndex']))
        : ctx.activeSlideIndex;

    const merged = applySlideUpdate(ctx.currentDeckMdx, targetIndex, slideContent);
    const { compiled, diagnostics, structuralErrors, mermaidWarnings, slideCount } =
      inspectMdxStructuralErrors(merged, layouts);
    const blockingDiagnostics = diagnostics.filter(
      (d) =>
        d.severity === 'error' ||
        d.code === 'ORPHAN_BLOCK' ||
        d.code === 'MISSING_LAYOUT' ||
        d.code === 'UNSAFE_URL' ||
        d.code === 'INVALID_FRONTMATTER',
    );
    const totalErrorCount = blockingDiagnostics.length + structuralErrors.length;

    if (totalErrorCount > 0) {
      return {
        ok: false,
        status: 'repair',
        summary: `${totalErrorCount} problema(s) no slide #${targetIndex + 1} — auto-reparo`,
        outputJson: JSON.stringify({
          ok: false,
          errorCount: totalErrorCount,
          diagnostics: [
            ...blockingDiagnostics.map((d) => ({
              code: d.code,
              slide: d.slideIndex !== null ? d.slideIndex + 1 : null,
              line: d.line,
              message: d.message,
            })),
            ...structuralErrors,
          ],
          availableLayouts: Object.values(layouts).map((l) => ({
            name: l.name,
            blocks: Object.keys(l.quadrilaterals),
          })),
          repairHint: 'Corrija o slide respeitando os blocos do layout efetivo e chame propor_slide novamente.',
        }),
      };
    }

    const slideFit = evaluateDeckFit(compiled, layouts).issues.filter(
      (i) => i.slideIndex === targetIndex && i.status === 'overflow',
    );
    const slideMermaidWarnings = mermaidWarnings.filter((w) => w.slide === targetIndex + 1);
    if ((slideFit.length > 0 || slideMermaidWarnings.length > 0) && ctx.allowFitRepair !== false) {
      return {
        ok: false,
        status: 'repair',
        isFitRepair: true,
        summary: `fitting no slide #${targetIndex + 1}: ${slideFit.length + slideMermaidWarnings.length} ajuste(s) visuais`,
        outputJson: JSON.stringify({
          ok: false,
          code: slideFit.length > 0 ? 'CONTENT_OVERFLOW' : 'MERMAID_LAYOUT_QUALITY',
          ...(slideFit.length > 0
            ? {
                fitIssues: slideFit.map((i) => ({
                  slide: i.slideIndex + 1,
                  layout: i.layoutName,
                  block: i.quadId,
                  boxPx: `${i.boxWidthPx}x${i.boxHeightPx}`,
                  estimatedOccupancyPct: Math.round(i.occupancyRatio * 100),
                  suggestion: i.suggestion,
                })),
              }
            : {}),
          ...(slideMermaidWarnings.length > 0 ? { mermaidWarnings: slideMermaidWarnings } : {}),
          repairHint:
            'Rodada de fitting e qualidade visual neste slide: ajuste os pontos acima (enxugando texto para :: notes, ajustando o :: layout ou corrigindo a proporção/estilo do diagrama Mermaid) e chame propor_slide novamente.',
        }),
      };
    }

    return {
      ok: true,
      status: 'ok',
      summary: `slide #${targetIndex + 1} validado (0 erros)`,
      outputJson: JSON.stringify({
        ok: true,
        action: 'update_slide',
        slideIndex: targetIndex,
        totalSlides: slideCount,
        message: 'Alteração do slide validada e enviada ao painel do usuário.',
      }),
      proposal: {
        action: 'update_slide',
        content: slideContent,
        diagnostics,
        hasErrors: false,
        slideCount,
      },
    };
  }

  if (name === 'propor_layout') {
    const mdlContent = typeof args['mdlContent'] === 'string' ? args['mdlContent'].trim() : '';
    const targetName = normalizeFileName(
      typeof args['targetName'] === 'string' ? args['targetName'] : undefined,
      '.mdl',
      'layout-ia.mdl',
    );
    if (mdlContent.length === 0) {
      return {
        ok: false,
        status: 'repair',
        summary: 'mdlContent vazio',
        outputJson: JSON.stringify({
          ok: false,
          error: 'propor_layout exige targetName e mdlContent não vazio.',
        }),
      };
    }

    const parsed = parseLsd(mdlContent, targetName);
    const errors = parsed.diagnostics.filter((d) => d.severity === 'error');
    if (errors.length > 0) {
      return {
        ok: false,
        status: 'repair',
        summary: `${errors.length} erro(s) LSD — auto-reparo`,
        outputJson: JSON.stringify({
          ok: false,
          errorCount: errors.length,
          diagnostics: errors.map((d) => ({
            code: d.code,
            line: d.line,
            message: d.message,
          })),
          repairHint:
            'Corrija a matriz LSD (todas as linhas com mesmo número de colunas e cada bloco formando um retângulo contíguo perfeito) e chame propor_layout novamente.',
        }),
      };
    }

    return {
      ok: true,
      status: 'ok',
      summary: `${targetName} validado (${Object.keys(parsed.quadrilaterals).join(', ')})`,
      outputJson: JSON.stringify({
        ok: true,
        action: 'propose_layout',
        targetName,
        blocks: Object.keys(parsed.quadrilaterals),
        grid: `${parsed.numCols}x${parsed.numRows}`,
        message: 'Layout LSD validado e enviado ao painel do usuário.',
      }),
      proposal: {
        action: 'propose_layout',
        targetName,
        content: mdlContent,
        diagnostics: parsed.diagnostics,
        hasErrors: false,
      },
    };
  }

  if (name === 'listar_referencias') {
    if (!ctx.referenceDirs) {
      return {
        ok: false,
        status: 'repair',
        summary: 'pastas de referência indisponíveis neste modo',
        outputJson: JSON.stringify({
          ok: false,
          error:
            'Pastas de referência (/add-dir) só estão disponíveis em modo local. Peça ao usuário para executar /add-dir <pasta> localmente.',
        }),
      };
    }
    const dir = typeof args['dir'] === 'string' && args['dir'].trim().length > 0 ? args['dir'].trim() : undefined;
    const query =
      typeof args['query'] === 'string' && args['query'].trim().length > 0
        ? args['query'].trim()
        : undefined;
    const listed = ctx.referenceDirs.listFiles({
      ...(dir ? { dir } : {}),
      ...(query ? { query } : {}),
    });
    return {
      ok: true,
      status: 'ok',
      summary: `${listed.dirs.length} pasta(s) · ${listed.files.length} arquivo(s) de referência`,
      outputJson: JSON.stringify({
        ok: true,
        dirs: listed.dirs.map((d) => ({ alias: d.alias, addedAt: d.addedAt })),
        files: listed.files,
        truncated: listed.truncated,
        ...(listed.dirs.length === 0
          ? {
              note: 'Nenhuma pasta externa conectada ainda. Oriente o usuário a digitar /add-dir <caminho-da-pasta> na barra da IA.',
            }
          : {}),
      }),
    };
  }

  if (name === 'ler_referencia') {
    if (!ctx.referenceDirs) {
      return {
        ok: false,
        status: 'repair',
        summary: 'pastas de referência indisponíveis neste modo',
        outputJson: JSON.stringify({
          ok: false,
          error: 'Leitura de pastas externas (/add-dir) disponível apenas em modo local.',
        }),
      };
    }
    const dir = typeof args['dir'] === 'string' ? args['dir'].trim() : '';
    const relativePath = typeof args['relativePath'] === 'string' ? args['relativePath'].trim() : '';
    const offset =
      typeof args['offset'] === 'number' && Number.isFinite(args['offset'])
        ? Math.max(0, Math.floor(args['offset']))
        : 0;
    const maxChars =
      typeof args['maxChars'] === 'number' && Number.isFinite(args['maxChars'])
        ? Math.max(500, Math.min(24_000, Math.floor(args['maxChars'])))
        : 20_000;
    if (!dir || !relativePath) {
      return {
        ok: false,
        status: 'repair',
        summary: 'parâmetros dir/relativePath ausentes',
        outputJson: JSON.stringify({
          ok: false,
          error: 'ler_referencia exige dir e relativePath não vazios.',
        }),
      };
    }

    const res = ctx.referenceDirs.readFile(dir, relativePath, { offset, maxChars });
    if (!res.ok) {
      return {
        ok: false,
        status: 'repair',
        summary: `não foi possível ler ${relativePath}`,
        outputJson: JSON.stringify({ ok: false, error: res.reason }),
      };
    }
    return {
      ok: true,
      status: 'ok',
      summary: `leu ref:${res.dir}/${res.relativePath} (${res.content.length} chars)`,
      outputJson: JSON.stringify({
        ok: true,
        dir: res.dir,
        relativePath: res.relativePath,
        totalChars: res.totalChars,
        offset: res.offset,
        truncated: res.truncated,
        nextOffset: res.nextOffset,
        content: wrapUntrustedContent(`ref:${res.dir}/${res.relativePath}`, res.content),
      }),
    };
  }

  if (name === 'analisar_apresentacao_externa') {
    if (!ctx.externalDecks) {
      return {
        ok: false,
        status: 'repair',
        summary: 'análise de apresentações externas indisponível',
        outputJson: JSON.stringify({
          ok: false,
          error:
            'A análise de arquivos .pptx/.pdf externos não está disponível neste ambiente.',
        }),
      };
    }

    const deckId =
      typeof args['deckId'] === 'string' && args['deckId'].trim().length > 0
        ? args['deckId'].trim()
        : undefined;
    const analysis = ctx.externalDecks.get(deckId);
    if (!analysis) {
      const available = ctx.externalDecks.list().map((d) => ({
        id: d.id,
        fileName: d.fileName,
        format: d.format,
        slideCount: d.slideCount,
      }));
      return {
        ok: false,
        status: 'repair',
        summary: 'nenhum arquivo .pptx/.pdf encontrado',
        outputJson: JSON.stringify({
          ok: false,
          error: deckId
            ? `Apresentação externa "${deckId}" não encontrada nesta sessão.`
            : 'Nenhum arquivo .pptx ou .pdf foi enviado nesta sessão. Peça ao usuário para clicar no botão "+ PPTX / PDF" na gaveta da IA.',
          availableExternalDecks: available,
        }),
      };
    }

    const rawStart =
      typeof args['slideStart'] === 'number' && Number.isFinite(args['slideStart'])
        ? Math.floor(args['slideStart'])
        : 1;
    const slideStart = Math.max(1, Math.min(analysis.slideCount, rawStart));
    const rawEnd =
      typeof args['slideEnd'] === 'number' && Number.isFinite(args['slideEnd'])
        ? Math.floor(args['slideEnd'])
        : slideStart + 24;
    const slideEnd = Math.max(
      slideStart,
      Math.min(analysis.slideCount, Math.min(slideStart + 29, rawEnd)),
    );

    const slice = analysis.slides.slice(slideStart - 1, slideEnd);
    const hasMoreSlides = slideEnd < analysis.slideCount;
    const compactSlides = formatExternalSlidesCompact(slice);

    return {
      ok: true,
      status: 'ok',
      summary: `analisou ${analysis.fileName} (slides ${slideStart}-${slideEnd}/${analysis.slideCount})`,
      outputJson: JSON.stringify({
        ok: true,
        id: analysis.id,
        fileName: analysis.fileName,
        format: analysis.format,
        aspectRatio: analysis.aspectRatio,
        detectedTheme: analysis.detectedTheme,
        slideCount: analysis.slideCount,
        slideRange: { start: slideStart, end: slideEnd },
        hasMoreSlides,
        nextSlideStart: hasMoreSlides ? slideEnd + 1 : null,
        extractedAssets: analysis.extractedAssets,
        warnings: analysis.warnings,
        content: wrapUntrustedContent(`external-deck:${analysis.fileName}`, compactSlides),
      }),
    };
  }

  return {
    ok: false,
    status: 'repair',
    summary: `ferramenta desconhecida: ${name}`,
    outputJson: JSON.stringify({
      ok: false,
      error: `Ferramenta "${name}" não existe.`,
    }),
  };
}
