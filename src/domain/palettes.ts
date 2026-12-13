import type { DeckTheme, LsdLayout, LsdQuadrilateral, LsdStyle, LsdTokenName } from './types.js';

export type DeckPaletteId =
  | 'escuro-ambar'
  | 'azul-camadas'
  | 'claro-editorial'
  | 'floresta-noturna'
  | 'grafite-minimal';

export interface DeckPalette {
  readonly id: DeckPaletteId;
  readonly label: { readonly pt: string; readonly en: string };
  readonly theme: DeckTheme;
  readonly canvasBg: string;
  readonly textColor: string;
  readonly mutedTextColor: string;
  readonly headingColor: string;
  readonly accentColor: string;
  readonly surfaceColors: readonly [string, string, string];
}

export const DECK_PALETTES: readonly DeckPalette[] = [
  {
    id: 'escuro-ambar',
    label: { pt: 'Escuro Âmbar', en: 'Dark Amber' },
    theme: 'dark',
    canvasBg: '#161512',
    textColor: '#e0dedb',
    mutedTextColor: '#9e9b97',
    headingColor: '#d4962a',
    accentColor: '#d4962a',
    surfaceColors: ['#262421', '#302e2b', '#2b2824'],
  },
  {
    id: 'azul-camadas',
    label: { pt: 'Azul em Camadas', en: 'Layered Blue' },
    theme: 'dark',
    canvasBg: '#0a1a33',
    textColor: '#ffffff',
    mutedTextColor: '#cfe0f7',
    headingColor: '#ffffff',
    accentColor: '#93c5fd',
    surfaceColors: ['#12294d', '#16345f', '#1d4275'],
  },
  {
    id: 'claro-editorial',
    label: { pt: 'Claro Editorial', en: 'Light Editorial' },
    theme: 'light',
    canvasBg: '#f7f5f0',
    textColor: '#1e1c1a',
    mutedTextColor: '#5c5852',
    headingColor: '#8c5311',
    accentColor: '#9a5b13',
    surfaceColors: ['#ece8df', '#e3ddd2', '#efeae1'],
  },
  {
    id: 'floresta-noturna',
    label: { pt: 'Floresta Noturna', en: 'Night Forest' },
    theme: 'dark',
    canvasBg: '#0d1f1a',
    textColor: '#edf5f1',
    mutedTextColor: '#b5d1c5',
    headingColor: '#7be09b',
    accentColor: '#7be09b',
    surfaceColors: ['#142e27', '#1b3d34', '#234d42'],
  },
  {
    id: 'grafite-minimal',
    label: { pt: 'Grafite Minimal', en: 'Minimal Graphite' },
    theme: 'dark',
    canvasBg: '#14161a',
    textColor: '#f1f3f5',
    mutedTextColor: '#a6b0bf',
    headingColor: '#ffffff',
    accentColor: '#93c5fd',
    surfaceColors: ['#1d2128', '#262c36', '#2f3642'],
  },
];

const PALETTE_BY_ID: ReadonlyMap<string, DeckPalette> = new Map(
  DECK_PALETTES.map((p) => [p.id, p]),
);

export function getDeckPalette(paletteId: string | undefined): DeckPalette | undefined {
  if (!paletteId) {
    return undefined;
  }
  return PALETTE_BY_ID.get(paletteId.trim().toLowerCase());
}

export function isValidDeckPaletteId(paletteId: string): paletteId is DeckPaletteId {
  return PALETTE_BY_ID.has(paletteId.trim().toLowerCase());
}

function remapTokenStyles(
  tokens: Partial<Record<LsdTokenName, LsdStyle>>,
  palette: DeckPalette,
  ensureHeadingToken: boolean,
): Partial<Record<LsdTokenName, LsdStyle>> {
  const next: Partial<Record<LsdTokenName, LsdStyle>> = {};
  for (const [key, style] of Object.entries(tokens) as Array<[LsdTokenName, LsdStyle | undefined]>) {
    if (!style) {
      continue;
    }
    if (key === 'h1' || key === 'h2' || key === 'h3') {
      next[key] = { ...style, fontcolor: palette.headingColor };
    } else if (key === 'code') {
      next[key] = { ...style, fontcolor: palette.accentColor };
    } else if (style.fontcolor) {
      next[key] = { ...style, fontcolor: palette.textColor };
    } else {
      next[key] = { ...style };
    }
  }
  if (ensureHeadingToken) {
    next.h1 = { ...(next.h1 ?? {}), fontcolor: palette.headingColor };
  }
  return next;
}

/**
 * Aplica uma paleta de cores desacoplada sobre qualquer layout LSD (.mdl),
 * preservando integralmente geometria, padding, fontes e alinhamentos.
 */
export function applyPaletteToLayout(layout: LsdLayout, paletteId: string | undefined): LsdLayout {
  const palette = getDeckPalette(paletteId);
  if (!palette) {
    return layout;
  }

  const orderedQuads = Object.values(layout.quadrilaterals).sort((a, b) =>
    a.minRow !== b.minRow ? a.minRow - b.minRow : a.minCol - b.minCol,
  );
  const contentQuads = orderedQuads.filter((q) => q.id !== 't' && q.id !== 's' && q.id !== 'default');
  const shouldLayerContent = contentQuads.length >= 2 || orderedQuads.some((q) => Boolean(q.style.bgcolor));

  const nextQuads: Record<string, LsdQuadrilateral> = {};
  let surfaceCursor = 0;

  for (const quad of orderedQuads) {
    const nextStyle: { -readonly [K in keyof LsdStyle]: LsdStyle[K] } = { ...quad.style };

    if (quad.id === 't') {
      delete nextStyle.bgcolor;
      if (nextStyle.fontcolor) {
        nextStyle.fontcolor = palette.headingColor;
      }
    } else if (quad.id === 's') {
      delete nextStyle.bgcolor;
      nextStyle.fontcolor = palette.mutedTextColor;
    } else if (quad.id === 'default') {
      delete nextStyle.bgcolor;
      nextStyle.fontcolor = palette.textColor;
    } else {
      if (quad.style.bgcolor || shouldLayerContent) {
        const layerBg = palette.surfaceColors[surfaceCursor % palette.surfaceColors.length];
        if (layerBg) {
          nextStyle.bgcolor = layerBg;
        }
        surfaceCursor += 1;
      }
      if (nextStyle.fontcolor) {
        nextStyle.fontcolor = palette.textColor;
      }
    }

    nextQuads[quad.id] = {
      ...quad,
      style: nextStyle,
      tokenStyles: remapTokenStyles(quad.tokenStyles, palette, quad.id === 't'),
    };
  }

  return {
    ...layout,
    defaultStyle: {
      ...layout.defaultStyle,
      bgcolor: palette.canvasBg,
      fontcolor: palette.textColor,
    },
    defaultTokenStyles: remapTokenStyles(layout.defaultTokenStyles, palette, true),
    quadrilaterals: nextQuads,
  };
}

/**
 * Atualiza (ou remove, se `paletteId === null`) a chave `palette:` no frontmatter YAML do `.mdx`,
 * sincronizando `theme:` quando uma paleta conhecida é selecionada.
 */
export function setDeckPaletteInMdx(mdxSource: string, paletteId: string | null): string {
  const normalized = mdxSource.replace(/\r\n/g, '\n');
  const lines = normalized.split('\n');
  const cleanId = paletteId?.trim() || null;
  const matchedPalette = cleanId ? getDeckPalette(cleanId) : undefined;

  if (lines.length >= 3 && (lines[0] ?? '').trim() === '---') {
    let closingIndex = -1;
    for (let i = 1; i < lines.length; i += 1) {
      if ((lines[i] ?? '').trim() === '---') {
        closingIndex = i;
        break;
      }
    }

    if (closingIndex > 0) {
      const frontmatterLines = lines.slice(1, closingIndex);
      let paletteReplaced = false;
      let themeReplaced = false;
      const updatedFrontmatter: string[] = [];

      for (const line of frontmatterLines) {
        if (/^\s*palette\s*:/i.test(line)) {
          paletteReplaced = true;
          if (cleanId) {
            updatedFrontmatter.push(`palette: ${cleanId}`);
          }
          continue;
        }
        if (/^\s*theme\s*:/i.test(line) && matchedPalette) {
          themeReplaced = true;
          updatedFrontmatter.push(`theme: ${matchedPalette.theme}`);
          continue;
        }
        updatedFrontmatter.push(line);
      }

      if (cleanId && !paletteReplaced) {
        updatedFrontmatter.push(`palette: ${cleanId}`);
      }
      if (matchedPalette && !themeReplaced) {
        updatedFrontmatter.push(`theme: ${matchedPalette.theme}`);
      }

      return ['---', ...updatedFrontmatter, '---', ...lines.slice(closingIndex + 1)].join('\n');
    }
  }

  if (!cleanId) {
    return normalized;
  }

  const trimmedStart = normalized.replace(/^\n+/, '');
  const themeLine = matchedPalette ? `\ntheme: ${matchedPalette.theme}` : '';
  return `---\npalette: ${cleanId}${themeLine}\n---\n\n${trimmedStart}`;
}
