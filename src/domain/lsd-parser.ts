import { BUILTIN_LAYOUT_SOURCES } from './layout-catalog.js';
export { BUILTIN_LAYOUT_SOURCES } from './layout-catalog.js';
import type {
  Diagnostic,
  LsdFontEffect,
  LsdHAlign,
  LsdLayout,
  LsdPadding,
  LsdQuadrilateral,
  LsdStyle,
  LsdTokenName,
  LsdVAlign,
} from './types.js';
import { isSafeAssetOrImageUrl } from './url-safety.js';

const CELL_ID_PATTERN = /^[a-zA-Z0-9]+$/;
const HEX_COLOR_PATTERN = /^#(?:[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;
const PROPERTY_LINE_PATTERN =
  /^([a-zA-Z0-9]+)(?:\.([a-zA-Z0-9]+))?\.([a-zA-Z0-9]+)\s*=\s*"([^"]*)"\s*$/;

const VALID_TOKENS = new Set<LsdTokenName>([
  'h1',
  'h2',
  'h3',
  'p',
  'li',
  'blockquote',
  'code',
]);

const VALID_FONT_EFFECTS = new Set<LsdFontEffect>([
  'normal',
  'bold',
  'italic',
  'underline',
  'subscript',
  'superscript',
]);

const VALID_HALIGN = new Set<LsdHAlign>(['left', 'center', 'right']);
const VALID_VALIGN = new Set<LsdVAlign>(['top', 'center', 'bottom']);

interface MutableStyle {
  bgcolor?: string;
  bgimage?: string;
  font?: string;
  fontsize?: number;
  fontefect?: LsdFontEffect;
  fontcolor?: string;
  halign?: LsdHAlign;
  valign?: LsdVAlign;
  padding?: LsdPadding;
}

interface MatrixRowEntry {
  readonly line: number;
  readonly cells: readonly string[];
}

function isTokenName(value: string): value is LsdTokenName {
  return VALID_TOKENS.has(value as LsdTokenName);
}

function parsePadding(raw: string): LsdPadding | null {
  const parts = raw.split(',').map((part) => part.trim());
  if (parts.length !== 4) {
    return null;
  }
  const nums = parts.map((part) => Number(part));
  if (nums.some((n) => !Number.isFinite(n) || n < 0)) {
    return null;
  }
  return {
    top: nums[0] ?? 0,
    left: nums[1] ?? 0,
    bottom: nums[2] ?? 0,
    right: nums[3] ?? 0,
  };
}

function applyProperty(
  target: MutableStyle,
  prop: string,
  value: string,
  line: number,
  diagnostics: Diagnostic[],
): void {
  switch (prop) {
    case 'bgcolor': {
      if (!HEX_COLOR_PATTERN.test(value)) {
        diagnostics.push({
          severity: 'error',
          code: 'INVALID_LSD_PROPERTY',
          slideIndex: null,
          line,
          message: `Valor inválido para bgcolor: "${value}". Use formato #RRGGBB ou #RRGGBBAA.`,
        });
        return;
      }
      target.bgcolor = value;
      return;
    }
    case 'fontcolor': {
      if (!HEX_COLOR_PATTERN.test(value)) {
        diagnostics.push({
          severity: 'error',
          code: 'INVALID_LSD_PROPERTY',
          slideIndex: null,
          line,
          message: `Valor inválido para fontcolor: "${value}". Use formato #RRGGBB ou #RRGGBBAA.`,
        });
        return;
      }
      target.fontcolor = value;
      return;
    }
    case 'bgimage': {
      if (!isSafeAssetOrImageUrl(value)) {
        diagnostics.push({
          severity: 'error',
          code: 'UNSAFE_URL',
          slideIndex: null,
          line,
          message: `URL ou caminho inseguro em bgimage: "${value}".`,
        });
        return;
      }
      target.bgimage = value.trim();
      return;
    }
    case 'font': {
      if (value.trim().length === 0) {
        diagnostics.push({
          severity: 'error',
          code: 'INVALID_LSD_PROPERTY',
          slideIndex: null,
          line,
          message: 'Propriedade font não pode ser vazia.',
        });
        return;
      }
      target.font = value.trim();
      return;
    }
    case 'fontsize': {
      const parsed = Number(value);
      if (!Number.isFinite(parsed) || parsed <= 0) {
        diagnostics.push({
          severity: 'error',
          code: 'INVALID_LSD_PROPERTY',
          slideIndex: null,
          line,
          message: `Valor inválido para fontsize: "${value}". Informe número positivo.`,
        });
        return;
      }
      target.fontsize = parsed;
      return;
    }
    case 'fontefect': {
      const normalized = value.trim().toLowerCase() as LsdFontEffect;
      if (!VALID_FONT_EFFECTS.has(normalized)) {
        diagnostics.push({
          severity: 'error',
          code: 'INVALID_LSD_PROPERTY',
          slideIndex: null,
          line,
          message: `Valor inválido para fontefect: "${value}".`,
        });
        return;
      }
      target.fontefect = normalized;
      return;
    }
    case 'halign': {
      const normalized = value.trim().toLowerCase() as LsdHAlign;
      if (!VALID_HALIGN.has(normalized)) {
        diagnostics.push({
          severity: 'error',
          code: 'INVALID_LSD_PROPERTY',
          slideIndex: null,
          line,
          message: `Valor inválido para halign: "${value}". Use left, center ou right.`,
        });
        return;
      }
      target.halign = normalized;
      return;
    }
    case 'valign': {
      const normalized = value.trim().toLowerCase() as LsdVAlign;
      if (!VALID_VALIGN.has(normalized)) {
        diagnostics.push({
          severity: 'error',
          code: 'INVALID_LSD_PROPERTY',
          slideIndex: null,
          line,
          message: `Valor inválido para valign: "${value}". Use top, center ou bottom.`,
        });
        return;
      }
      target.valign = normalized;
      return;
    }
    case 'padding': {
      const parsed = parsePadding(value);
      if (!parsed) {
        diagnostics.push({
          severity: 'error',
          code: 'INVALID_LSD_PROPERTY',
          slideIndex: null,
          line,
          message: `Valor inválido para padding: "${value}". Use "top,left,bottom,right".`,
        });
        return;
      }
      target.padding = parsed;
      return;
    }
    default: {
      diagnostics.push({
        severity: 'warning',
        code: 'INVALID_LSD_PROPERTY',
        slideIndex: null,
        line,
        message: `Propriedade LSD desconhecida: "${prop}".`,
      });
    }
  }
}

export function parseLsd(source: string, name = 'unnamed.mdl'): LsdLayout {
  const diagnostics: Diagnostic[] = [];
  const matrixRows: MatrixRowEntry[] = [];
  const defaultStyle: MutableStyle = {};
  const defaultTokenStyles: Partial<Record<LsdTokenName, MutableStyle>> = {};
  const quadStyles = new Map<string, MutableStyle>();
  const quadTokenStyles = new Map<string, Partial<Record<LsdTokenName, MutableStyle>>>();

  const rawLines = source.replace(/\r\n/g, '\n').split('\n');

  for (let i = 0; i < rawLines.length; i += 1) {
    const lineNum = i + 1;
    const trimmed = (rawLines[i] ?? '').trim();

    if (trimmed.length === 0 || trimmed.startsWith('#') || trimmed.startsWith('//')) {
      continue;
    }

    if (trimmed.startsWith('[')) {
      if (!trimmed.endsWith(']')) {
        diagnostics.push({
          severity: 'error',
          code: 'INVALID_MATRIX_SHAPE',
          slideIndex: null,
          line: lineNum,
          message: 'Linha da matriz LSD iniciada com "[" sem fechamento "]".',
        });
        continue;
      }

      const inner = trimmed.slice(1, -1);
      const cells = inner.split('|').map((cell) => cell.trim());

      if (cells.length === 0 || cells.some((cell) => !CELL_ID_PATTERN.test(cell))) {
        diagnostics.push({
          severity: 'error',
          code: 'INVALID_MATRIX_SHAPE',
          slideIndex: null,
          line: lineNum,
          message: 'Célula inválida na matriz LSD. Use identificadores alfanuméricos ([a-zA-Z0-9]).',
        });
        continue;
      }

      matrixRows.push({ line: lineNum, cells });
      continue;
    }

    const propMatch = PROPERTY_LINE_PATTERN.exec(trimmed);
    if (propMatch) {
      const targetId = propMatch[1] ?? '';
      const maybeToken = propMatch[2];
      const propName = propMatch[3] ?? '';
      const propValue = propMatch[4] ?? '';

      if (maybeToken !== undefined && !isTokenName(maybeToken)) {
        diagnostics.push({
          severity: 'warning',
          code: 'INVALID_LSD_PROPERTY',
          slideIndex: null,
          line: lineNum,
          message: `Token Markdown desconhecido em propriedade LSD: "${maybeToken}".`,
        });
        continue;
      }

      if (targetId === 'default') {
        if (maybeToken !== undefined) {
          const existing = defaultTokenStyles[maybeToken] ?? {};
          defaultTokenStyles[maybeToken] = existing;
          applyProperty(existing, propName, propValue, lineNum, diagnostics);
        } else {
          applyProperty(defaultStyle, propName, propValue, lineNum, diagnostics);
        }
      } else if (maybeToken !== undefined) {
        const tokenMap = quadTokenStyles.get(targetId) ?? {};
        quadTokenStyles.set(targetId, tokenMap);
        const existing = tokenMap[maybeToken] ?? {};
        tokenMap[maybeToken] = existing;
        applyProperty(existing, propName, propValue, lineNum, diagnostics);
      } else {
        const existing = quadStyles.get(targetId) ?? {};
        quadStyles.set(targetId, existing);
        applyProperty(existing, propName, propValue, lineNum, diagnostics);
      }
      continue;
    }

    diagnostics.push({
      severity: 'error',
      code: 'INVALID_LSD_PROPERTY',
      slideIndex: null,
      line: lineNum,
      message: `Sintaxe LSD não reconhecida: "${trimmed}".`,
    });
  }

  if (matrixRows.length === 0) {
    diagnostics.push({
      severity: 'error',
      code: 'INVALID_MATRIX_SHAPE',
      slideIndex: null,
      line: 1,
      message: `Layout "${name}" não define nenhuma linha de matriz LSD.`,
    });
    return {
      name,
      numRows: 0,
      numCols: 0,
      defaultStyle,
      defaultTokenStyles,
      quadrilaterals: {},
      diagnostics,
    };
  }

  const expectedCols = matrixRows[0]?.cells.length ?? 0;
  let uniformColumns = true;

  for (const row of matrixRows) {
    if (row.cells.length !== expectedCols) {
      uniformColumns = false;
      diagnostics.push({
        severity: 'error',
        code: 'INVALID_MATRIX_SHAPE',
        slideIndex: null,
        line: row.line,
        message: `Número de colunas divergente (${row.cells.length} encontrado, esperado ${expectedCols}).`,
      });
    }
  }

  const numRows = matrixRows.length;
  const numCols = expectedCols;
  const quadrilaterals: Record<string, LsdQuadrilateral> = {};

  if (uniformColumns && numCols > 0) {
    interface Bounds {
      minRow: number;
      maxRow: number;
      minCol: number;
      maxCol: number;
      firstLine: number;
    }

    const boundsMap = new Map<string, Bounds>();
    for (let r = 0; r < numRows; r += 1) {
      const rowEntry = matrixRows[r];
      if (!rowEntry) {
        continue;
      }
      for (let c = 0; c < numCols; c += 1) {
        const id = rowEntry.cells[c] ?? '';
        const current = boundsMap.get(id);
        if (!current) {
          boundsMap.set(id, {
            minRow: r,
            maxRow: r,
            minCol: c,
            maxCol: c,
            firstLine: rowEntry.line,
          });
        } else {
          current.minRow = Math.min(current.minRow, r);
          current.maxRow = Math.max(current.maxRow, r);
          current.minCol = Math.min(current.minCol, c);
          current.maxCol = Math.max(current.maxCol, c);
        }
      }
    }

    for (const [id, bounds] of boundsMap.entries()) {
      let mismatchLine: number | null = null;
      for (let r = bounds.minRow; r <= bounds.maxRow && mismatchLine === null; r += 1) {
        const rowEntry = matrixRows[r];
        if (!rowEntry) {
          continue;
        }
        for (let c = bounds.minCol; c <= bounds.maxCol; c += 1) {
          if (rowEntry.cells[c] !== id) {
            mismatchLine = rowEntry.line;
            break;
          }
        }
      }

      if (mismatchLine !== null) {
        diagnostics.push({
          severity: 'error',
          code: 'INVALID_MATRIX_SHAPE',
          slideIndex: null,
          line: mismatchLine,
          message: `Quadrilátero "${id}" não forma um retângulo contíguo (formato em L, buraco ou região desconexa).`,
        });
        continue;
      }

      const style: LsdStyle = quadStyles.get(id) ?? {};
      const tokenStyles: Readonly<Partial<Record<LsdTokenName, LsdStyle>>> =
        quadTokenStyles.get(id) ?? {};

      quadrilaterals[id] = {
        id,
        minRow: bounds.minRow,
        maxRow: bounds.maxRow,
        minCol: bounds.minCol,
        maxCol: bounds.maxCol,
        x: bounds.minCol / numCols,
        y: bounds.minRow / numRows,
        w: (bounds.maxCol - bounds.minCol + 1) / numCols,
        h: (bounds.maxRow - bounds.minRow + 1) / numRows,
        style,
        tokenStyles,
      };
    }
  }

  return {
    name,
    numRows,
    numCols,
    defaultStyle,
    defaultTokenStyles,
    quadrilaterals,
    diagnostics,
  };
}

export function getBuiltinLayouts(): Readonly<Record<string, LsdLayout>> {
  const result: Record<string, LsdLayout> = {};
  for (const [name, source] of Object.entries(BUILTIN_LAYOUT_SOURCES)) {
    result[name] = parseLsd(source, name);
  }
  return result;
}
