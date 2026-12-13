const STRINGS = {
  pt: {
    ctaOpen: 'Abrir Estúdio',
    heroKicker: 'MARKDOWN (.mdx) · GRADES LSD (.mdl) · MERMAID · PPTX EDITÁVEL',
    heroTitle: 'Apresentações profissionais em texto puro, feitas para trabalhar com LLMs.',
    heroSubtitle:
      'Crie, versione no Git, apresente em tela cheia (hjkl) e exporte para PowerPoint editável (.pptx), PDF 16:9 ou pacote portável .simpledeck.zip — sem vendor lock-in.',
    ctaDemo: 'Experimentar Estúdio',
    ctaGuide: 'Guia rápido LSD',
    card1Title: 'Grade Matricial LSD 1:1',
    card1Body:
      'Desenhe layouts em ASCII ([ t | t ] / [ a | b ]) traduzidos com exatidão matemática para CSS Grid em tela e caixas editáveis no PowerPoint.',
    card2Title: 'Mermaid & Markdown Completo',
    card2Body:
      'CommonMark + GFM (tabelas, listas aninhadas, código, citações) e diagramas Mermaid sanitizados em SVG na tela e PNG 3x no .pptx.',
    card3Title: 'Dual-Mode Seguro (Local + VPS)',
    card3Body:
      'No modo local, use o assistente IA integrado (OpenRouter + DeepSeek) com preview, diff e Undo. Na VPS pública, a IA fica desabilitada por padrão para evitar abusos.',
    card4Title: 'Portabilidade Total (.simpledeck.zip)',
    card4Body:
      'Frontmatter YAML grava o default_layout no próprio .mdx. Exporte e reimporte decks completos com todos os layouts .mdl e assets sem perder um byte.',
    lsdTitle: 'Como funciona em 15 segundos',
    footerText: 'SimpleDeck Web · Licença MIT · Spec-Driven Development',
  },
  en: {
    ctaOpen: 'Open Studio',
    heroKicker: 'MARKDOWN (.mdx) · LSD GRIDS (.mdl) · MERMAID · EDITABLE PPTX',
    heroTitle: 'Plain-text presentations engineered for seamless collaboration with LLMs.',
    heroSubtitle:
      'Author in Git-friendly Markdown, present fullscreen (hjkl), and export editable PowerPoint (.pptx), native 16:9 PDF, or portable .simpledeck.zip packages — zero vendor lock-in.',
    ctaDemo: 'Try Studio',
    ctaGuide: 'LSD Quick Guide',
    card1Title: '1:1 LSD ASCII Grid',
    card1Body:
      'Design layouts in ASCII ([ t | t ] / [ a | b ]) mapped deterministically to CSS Grid on screen and editable boxes in PowerPoint.',
    card2Title: 'Mermaid & Full Markdown',
    card2Body:
      'CommonMark + GFM (tables, nested lists, code, blockquotes) plus sanitized Mermaid diagrams rendered as SVG on screen and 3x PNG in .pptx.',
    card3Title: 'Secure Dual-Mode (Local + VPS)',
    card3Body:
      'Run locally with built-in AI assistance (OpenRouter + DeepSeek) with preview, diff, and Undo. On public VPS, AI stays disabled by default to prevent abuse.',
    card4Title: 'Full Portability (.simpledeck.zip)',
    card4Body:
      'YAML frontmatter binds default_layout inside each .mdx. Export and re-import decks with all referenced .mdl layouts and assets byte-for-byte.',
    lsdTitle: 'How it works in 15 seconds',
    footerText: 'SimpleDeck Web · MIT License · Spec-Driven Development',
  },
};

let currentLocale = 'pt';
const langBtn = document.getElementById('ld-lang-btn');

function applyLocale(locale) {
  const dict = STRINGS[locale];
  if (!dict) {
    return;
  }
  currentLocale = locale;
  document.documentElement.lang = locale === 'pt' ? 'pt-BR' : 'en';
  if (langBtn) {
    langBtn.textContent = locale === 'pt' ? 'EN' : 'PT';
  }
  for (const el of document.querySelectorAll('[data-i18n]')) {
    const key = el.getAttribute('data-i18n');
    if (key && Object.prototype.hasOwnProperty.call(dict, key)) {
      el.textContent = dict[key];
    }
  }
}

if (langBtn) {
  langBtn.addEventListener('click', () => {
    applyLocale(currentLocale === 'pt' ? 'en' : 'pt');
  });
}
