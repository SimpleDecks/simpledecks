export type AspectRatio = '16:9' | '4:3';
export type DeckTheme = 'dark' | 'light';
export type LayoutSource = 'slide_override' | 'deck_default' | 'fallback';

export type DiagnosticSeverity = 'error' | 'warning';
export type DiagnosticCode =
  | 'ORPHAN_BLOCK'
  | 'MISSING_LAYOUT'
  | 'INVALID_MATRIX_SHAPE'
  | 'INVALID_LSD_PROPERTY'
  | 'UNSAFE_URL'
  | 'INVALID_FRONTMATTER';

export interface Diagnostic {
  readonly severity: DiagnosticSeverity;
  readonly code: DiagnosticCode;
  readonly slideIndex: number | null;
  readonly line: number;
  readonly message: string;
}

export type InlineMark = 'bold' | 'italic' | 'strikethrough' | 'code';

export interface InlineSpan {
  readonly text: string;
  readonly marks: readonly InlineMark[];
  readonly href?: string;
}

export interface HeadingBlockNode {
  readonly type: 'heading';
  readonly level: 1 | 2 | 3 | 4 | 5 | 6;
  readonly spans: readonly InlineSpan[];
}

export interface ParagraphBlockNode {
  readonly type: 'paragraph';
  readonly spans: readonly InlineSpan[];
}

export interface ListItemNode {
  readonly spans: readonly InlineSpan[];
  readonly children: readonly ListBlockNode[];
}

export interface ListBlockNode {
  readonly type: 'list';
  readonly ordered: boolean;
  readonly start: number;
  readonly items: readonly ListItemNode[];
}

export interface BlockquoteBlockNode {
  readonly type: 'blockquote';
  readonly blocks: readonly BlockNode[];
}

export interface CodeBlockNode {
  readonly type: 'code';
  readonly language: string;
  readonly source: string;
}

export interface MermaidBlockNode {
  readonly type: 'mermaid';
  readonly source: string;
}

export type TableAlign = 'left' | 'center' | 'right' | null;

export interface TableBlockNode {
  readonly type: 'table';
  readonly headers: readonly (readonly InlineSpan[])[];
  readonly alignments: readonly TableAlign[];
  readonly rows: readonly (readonly (readonly InlineSpan[])[])[];
}

export interface ImageBlockNode {
  readonly type: 'image';
  readonly alt: string;
  readonly src: string;
}

export type BlockNode =
  | HeadingBlockNode
  | ParagraphBlockNode
  | ListBlockNode
  | BlockquoteBlockNode
  | CodeBlockNode
  | MermaidBlockNode
  | TableBlockNode
  | ImageBlockNode;

export interface DeckMeta {
  readonly title: string;
  readonly author: string | null;
  readonly defaultLayout: string;
  readonly aspectRatio: AspectRatio;
  readonly theme: DeckTheme;
  readonly palette?: string;
}

export interface SlideNode {
  readonly index: number;
  readonly layoutRef: string;
  readonly layoutSource: LayoutSource;
  readonly notes: string;
  readonly blocks: Readonly<Record<string, readonly BlockNode[]>>;
}

export interface DeckDocument {
  readonly schemaVersion: '1.0';
  readonly meta: DeckMeta;
  readonly slides: readonly SlideNode[];
  readonly diagnostics: readonly Diagnostic[];
}

/* ============================================================================
   LSD v2.1 (Layout SimpleDeck)
   ============================================================================ */

export type LsdFontEffect =
  | 'normal'
  | 'bold'
  | 'italic'
  | 'underline'
  | 'subscript'
  | 'superscript';

export type LsdHAlign = 'left' | 'center' | 'right';
export type LsdVAlign = 'top' | 'center' | 'bottom';

export type LsdTokenName = 'h1' | 'h2' | 'h3' | 'p' | 'li' | 'blockquote' | 'code';

export interface LsdPadding {
  readonly top: number;
  readonly left: number;
  readonly bottom: number;
  readonly right: number;
}

export interface LsdStyle {
  readonly bgcolor?: string;
  readonly bgimage?: string;
  readonly font?: string;
  readonly fontsize?: number;
  readonly fontefect?: LsdFontEffect;
  readonly fontcolor?: string;
  readonly halign?: LsdHAlign;
  readonly valign?: LsdVAlign;
  readonly padding?: LsdPadding;
}

export interface LsdQuadrilateral {
  readonly id: string;
  readonly minRow: number;
  readonly maxRow: number;
  readonly minCol: number;
  readonly maxCol: number;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly style: LsdStyle;
  readonly tokenStyles: Readonly<Partial<Record<LsdTokenName, LsdStyle>>>;
}

export interface LsdLayout {
  readonly name: string;
  readonly numRows: number;
  readonly numCols: number;
  readonly defaultStyle: LsdStyle;
  readonly defaultTokenStyles: Readonly<Partial<Record<LsdTokenName, LsdStyle>>>;
  readonly quadrilaterals: Readonly<Record<string, LsdQuadrilateral>>;
  readonly diagnostics: readonly Diagnostic[];
}
