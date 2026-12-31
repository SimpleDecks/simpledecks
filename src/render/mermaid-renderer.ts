import type { DeckTheme } from '../domain/index.js';
import { sanitizeSvgToElement } from './svg-sanitizer.js';

export type MermaidRenderResult =
  | { readonly ok: true; readonly svg: SVGSVGElement }
  | { readonly ok: false; readonly errorMessage: string };

export type RawMermaidCompiler = (
  source: string,
  theme: DeckTheme,
  renderId: string,
) => Promise<string>;

let renderSequence = 0;
let initializedTheme: DeckTheme | null = null;

async function defaultMermaidCompiler(
  source: string,
  theme: DeckTheme,
  renderId: string,
): Promise<string> {
  const mermaidModule = await import('mermaid');
  const mermaid = mermaidModule.default;

  if (initializedTheme !== theme) {
    mermaid.initialize({
      startOnLoad: false,
      securityLevel: 'strict',
      suppressErrorRendering: true,
      theme: theme === 'dark' ? 'dark' : 'default',
      // Mermaid v13 desenha rótulos exclusivamente como SVG <text> puro (sem foreignObject HTML)
      flowchart: {
        padding: 22,
        wrappingWidth: 640,
      },
      themeVariables:
        theme === 'dark'
          ? {
              darkMode: true,
              background: '#262421',
              primaryColor: '#302e2b',
              primaryTextColor: '#e0dedb',
              primaryBorderColor: '#629924',
              lineColor: '#d4962a',
              textColor: '#e0dedb',
              secondaryColor: '#262421',
              tertiaryColor: '#161512',
              fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
            }
          : {},
    });
    initializedTheme = theme;
  }

  const result = await mermaid.render(renderId, source);
  return result.svg;
}

function formatMermaidError(error: unknown): string {
  if (error instanceof Error && error.message.trim().length > 0) {
    return error.message.trim();
  }
  return 'Erro de sintaxe ao renderizar diagrama Mermaid.';
}

export async function renderMermaidToSvg(
  source: string,
  theme: DeckTheme,
  targetDoc: Document,
  compiler: RawMermaidCompiler = defaultMermaidCompiler,
): Promise<MermaidRenderResult> {
  const trimmed = source.trim();
  if (trimmed.length === 0) {
    return {
      ok: false,
      errorMessage: 'Bloco Mermaid vazio.',
    };
  }

  renderSequence += 1;
  const renderId = `sd-mermaid-${renderSequence}`;

  try {
    const rawSvg = await compiler(trimmed, theme, renderId);
    const sanitized = sanitizeSvgToElement(rawSvg, targetDoc);
    if (!sanitized) {
      return {
        ok: false,
        errorMessage: 'SVG gerado pelo Mermaid foi rejeitado pelo sanitizador de segurança.',
      };
    }
    // Remove o max-width inline que o Mermaid injeta (ex.: max-width: 312px),
    // permitindo que o diagrama escale proporcionalmente para preencher o quadrilátero 1920×1080.
    sanitized.style.removeProperty('max-width');
    if (sanitized.getAttribute('viewBox')) {
      sanitized.setAttribute('width', '100%');
      sanitized.setAttribute('height', '100%');
      if (!sanitized.getAttribute('preserveAspectRatio')) {
        sanitized.setAttribute('preserveAspectRatio', 'xMidYMid meet');
      }
    }
    return { ok: true, svg: sanitized };
  } catch (error: unknown) {
    return {
      ok: false,
      errorMessage: formatMermaidError(error),
    };
  }
}
