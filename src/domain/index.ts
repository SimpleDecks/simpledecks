export type {
  AspectRatio,
  BlockNode,
  BlockquoteBlockNode,
  CodeBlockNode,
  DeckDocument,
  DeckMeta,
  DeckTheme,
  Diagnostic,
  DiagnosticCode,
  DiagnosticSeverity,
  HeadingBlockNode,
  ImageBlockNode,
  InlineMark,
  InlineSpan,
  LayoutSource,
  ListBlockNode,
  ListItemNode,
  LsdFontEffect,
  LsdHAlign,
  LsdLayout,
  LsdPadding,
  LsdQuadrilateral,
  LsdStyle,
  LsdTokenName,
  LsdVAlign,
  MermaidBlockNode,
  ParagraphBlockNode,
  SlideNode,
  TableAlign,
  TableBlockNode,
} from './types.js';

export {
  BUILTIN_LAYOUT_SOURCES,
  getBuiltinLayouts,
  parseLsd,
} from './lsd-parser.js';

export { parseInlineSpans, parseMarkdownBlocks } from './markdown-parser.js';

export {
  compileDeck,
  serializeDeckAst,
  type CompileDeckOptions,
} from './mdx-parser.js';

export { applySlideUpdate } from './slide-patch.js';

export {
  applySlideLayoutChange,
  extractSlideRawBody,
  parseSlideRawSections,
  remapSlideBodyToLayout,
  splitMdxRawSlides,
  type ApplySlideLayoutChangeResult,
  type ParsedRawSlide,
  type RawSlideSection,
  type RemapSlideResult,
} from './slide-remap.js';

export {
  applyPaletteToLayout,
  DECK_PALETTES,
  getDeckPalette,
  isValidDeckPaletteId,
  setDeckPaletteInMdx,
  type DeckPalette,
  type DeckPaletteId,
} from './palettes.js';

export {
  evaluateDeckFit,
  evaluateSlideFit,
  type BlockFitReport,
  type DeckFitReport,
  type FitStatus,
} from './slide-fit.js';

export { isSafeAssetOrImageUrl, isSafeLinkUrl } from './url-safety.js';
