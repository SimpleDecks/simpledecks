import { isSafeLinkUrl } from '../domain/url-safety.js';
import type { Locale } from '../i18n/messages.js';

export const SIMPLEDECKS_GUIDE_URL =
  'https://github.com/SimpleDecks/simpledecks/blob/main/docs/GUIA_FUNCIONALIDADES.md';

export interface AboutModalHighlight {
  readonly label: string;
  readonly detail: string;
}

export interface AboutModalContent {
  readonly lead: string;
  readonly architecture: string;
  readonly highlights: readonly AboutModalHighlight[];
  readonly guideLinkLabel: string;
  readonly guideLinkHint: string;
  readonly guideUrl: string;
}

export function getAboutModalContent(locale: Locale): AboutModalContent {
  if (locale === 'en') {
    return {
      lead: 'SimpleDecks is a plain-text slide studio built to turn Markdown into clean presentations in minutes — on your own or alongside AI agents.',
      architecture:
        'Instead of dragging boxes inside opaque binary files, it cleanly separates content (.mdx), ASCII grid layouts (.mdl), and color palettes. That simple architecture keeps every deck human-readable, Git-friendly, and effortless for LLMs to draft, refine, and adapt without breaking visual alignment.',
      highlights: [
        {
          label: 'Write and preview live:',
          detail:
            'edit .mdx and .mdl side by side with a 16:9 / 4:3 stage, Mermaid diagrams, and Click-to-Source sync.',
        },
        {
          label: 'Accelerate with AI agents:',
          detail:
            'draft decks, refine layouts, or convert .pptx / .pdf locally with diff review and 1-click Undo.',
        },
        {
          label: 'Present and export freely:',
          detail:
            'fullscreen mode (F5), editable PowerPoint (.pptx), native PDF, and portable .simpledeck.zip packages.',
        },
      ],
      guideLinkLabel: 'Read the Complete Features Guide →',
      guideLinkHint: 'Full walkthrough with screenshots covering every tool, shortcut, and workflow.',
      guideUrl: SIMPLEDECKS_GUIDE_URL,
    };
  }

  return {
    lead: 'O SimpleDecks é um estúdio de apresentações em texto puro feito para transformar ideias em slides com agilidade — escrevendo em Markdown ou trabalhando junto com agentes de IA.',
    architecture:
      'Em vez de arrastar caixas em arquivos binários pesados, ele separa conteúdo (.mdx), layout em grade ASCII (.mdl) e paletas de cor. Essa arquitetura simples deixa cada slide fácil de ler, versionar no Git e natural para agentes de IA criarem, revisarem e ajustarem sem quebrar o visual.',
    highlights: [
      {
        label: 'Escreva e veja ao vivo:',
        detail:
          'edite .mdx e .mdl lado a lado com palco 16:9 ou 4:3, diagramas Mermaid e clique no slide para ir direto ao código.',
      },
      {
        label: 'Acelere com agentes de IA:',
        detail:
          'crie roteiros, ajuste layouts ou converta .pptx e .pdf no modo local, sempre com revisão em diff e Desfazer em 1 clique.',
      },
      {
        label: 'Apresente e leve sem lock-in:',
        detail:
          'tela cheia (F5) e exportação para PowerPoint editável (.pptx), PDF nativo e pacote portável .simpledeck.zip.',
      },
    ],
    guideLinkLabel: 'Abrir o Guia Completo de Funcionalidades →',
    guideLinkHint: 'Manual ilustrado com todas as telas, recursos, atalhos e fluxos do SimpleDecks.',
    guideUrl: SIMPLEDECKS_GUIDE_URL,
  };
}

export function createAboutModalNodes(locale: Locale): HTMLElement[] {
  const content = getAboutModalContent(locale);
  const nodes: HTMLElement[] = [];

  const lead = document.createElement('p');
  lead.className = 'sd-about-lead';
  lead.textContent = content.lead;
  nodes.push(lead);

  const arch = document.createElement('p');
  arch.className = 'sd-about-copy';
  arch.textContent = content.architecture;
  nodes.push(arch);

  const list = document.createElement('ul');
  list.className = 'sd-modal-list sd-about-highlights';
  for (const item of content.highlights) {
    const li = document.createElement('li');
    const strong = document.createElement('strong');
    strong.textContent = item.label;
    li.append(strong, document.createTextNode(` ${item.detail}`));
    list.append(li);
  }
  nodes.push(list);

  if (isSafeLinkUrl(content.guideUrl)) {
    const guideCard = document.createElement('div');
    guideCard.className = 'sd-about-guide-card';

    const link = document.createElement('a');
    link.className = 'sd-about-guide-link';
    link.href = content.guideUrl;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.textContent = content.guideLinkLabel;

    const hint = document.createElement('p');
    hint.className = 'sd-about-guide-hint';
    hint.textContent = content.guideLinkHint;

    guideCard.append(link, hint);
    nodes.push(guideCard);
  }

  return nodes;
}
