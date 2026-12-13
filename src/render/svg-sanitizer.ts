const SVG_NS = 'http://www.w3.org/2000/svg';
const XHTML_NS = 'http://www.w3.org/1999/xhtml';
const XLINK_NS = 'http://www.w3.org/1999/xlink';

const ALLOWED_SVG_TAGS = new Set([
  'svg',
  'g',
  'path',
  'rect',
  'circle',
  'ellipse',
  'line',
  'polyline',
  'polygon',
  'text',
  'tspan',
  'defs',
  'marker',
  'clippath',
  'mask',
  'lineargradient',
  'radialgradient',
  'stop',
  'pattern',
  'symbol',
  'use',
  'title',
  'desc',
  'style',
  'foreignobject',
]);

// Allowlist mínima estrita para labels de texto que o Mermaid v12 emite dentro de <foreignObject>
const ALLOWED_FOREIGN_HTML_TAGS = new Set([
  'div',
  'span',
  'p',
  'br',
  'b',
  'strong',
  'i',
  'em',
  'small',
  'ul',
  'ol',
  'li',
]);

const ALLOWED_FOREIGN_HTML_ATTRS = new Set(['class', 'style', 'xmlns']);

const FORBIDDEN_CSS_PATTERNS = [
  /@import[^;]*;?/gi,
  /expression\s*\([^)]*\)/gi,
  /javascript\s*:[^;)"']*/gi,
  /vbscript\s*:[^;)"']*/gi,
  /behavior\s*:[^;]*/gi,
  /url\(\s*['"]?\s*(?!#)[^)]*\)/gi,
];

function sanitizeCssText(css: string): string {
  let clean = css;
  for (const pattern of FORBIDDEN_CSS_PATTERNS) {
    clean = clean.replace(pattern, '/* blocked */');
  }
  return clean;
}

function isSafeSvgHref(value: string): boolean {
  const trimmed = value.trim();
  if (trimmed.length === 0) {
    return false;
  }
  // Apenas referências internas (#id) são permitidas em <use> / gradientes / markers SVG
  return /^#[A-Za-z0-9_.:-]+$/.test(trimmed);
}

function isSafeSvgAttribute(name: string, value: string): boolean {
  const lowerName = name.toLowerCase();
  if (lowerName.startsWith('on')) {
    return false;
  }
  if (lowerName === 'srcdoc' || lowerName === 'formaction' || lowerName === 'action') {
    return false;
  }
  if (lowerName === 'href' || lowerName === 'xlink:href') {
    return isSafeSvgHref(value);
  }
  if (lowerName === 'style') {
    const lowerVal = value.toLowerCase();
    if (
      lowerVal.includes('javascript:') ||
      lowerVal.includes('vbscript:') ||
      lowerVal.includes('expression(') ||
      /url\(\s*['"]?\s*(?!#)/i.test(value)
    ) {
      return false;
    }
  }
  if (/^\s*(?:javascript|vbscript|data\s*:\s*text\/html)/i.test(value)) {
    return false;
  }
  return true;
}

function cloneSafeForeignHtmlNode(source: Element, targetDoc: Document): Element | null {
  const tagLower = source.localName.toLowerCase();
  if (!ALLOWED_FOREIGN_HTML_TAGS.has(tagLower)) {
    return null;
  }

  const cleanEl = targetDoc.createElementNS(XHTML_NS, tagLower);

  for (const attr of Array.from(source.attributes)) {
    const lowerName = attr.name.toLowerCase();
    if (!ALLOWED_FOREIGN_HTML_ATTRS.has(lowerName)) {
      continue;
    }
    if (!isSafeSvgAttribute(attr.name, attr.value)) {
      continue;
    }
    cleanEl.setAttribute(lowerName, attr.value);
  }

  for (const child of Array.from(source.childNodes)) {
    if (child.nodeType === 3) {
      if (child.textContent !== null) {
        cleanEl.append(targetDoc.createTextNode(child.textContent));
      }
    } else if (child.nodeType === 1) {
      const sanitizedChild = cloneSafeForeignHtmlNode(child as Element, targetDoc);
      if (sanitizedChild) {
        cleanEl.append(sanitizedChild);
      }
    }
  }

  return cleanEl;
}

function cloneSafeSvgNode(source: Element, targetDoc: Document): SVGElement | null {
  const tagLower = source.localName.toLowerCase();
  if (!ALLOWED_SVG_TAGS.has(tagLower)) {
    return null;
  }

  const cleanEl = targetDoc.createElementNS(SVG_NS, source.localName);

  for (const attr of Array.from(source.attributes)) {
    if (!isSafeSvgAttribute(attr.name, attr.value)) {
      continue;
    }
    if (attr.name.toLowerCase() === 'xlink:href') {
      cleanEl.setAttributeNS(XLINK_NS, 'xlink:href', attr.value);
    } else if (attr.name.toLowerCase() !== 'xmlns' || tagLower === 'svg') {
      cleanEl.setAttribute(attr.name, attr.value);
    }
  }

  if (tagLower === 'style') {
    cleanEl.textContent = sanitizeCssText(source.textContent ?? '');
    return cleanEl;
  }

  for (const child of Array.from(source.childNodes)) {
    if (child.nodeType === 3) {
      // Text node
      if (child.textContent !== null) {
        cleanEl.append(targetDoc.createTextNode(child.textContent));
      }
    } else if (child.nodeType === 1) {
      const sanitizedChild =
        tagLower === 'foreignobject'
          ? cloneSafeForeignHtmlNode(child as Element, targetDoc)
          : cloneSafeSvgNode(child as Element, targetDoc);
      if (sanitizedChild) {
        cleanEl.append(sanitizedChild);
      }
    }
  }

  return cleanEl;
}

export function sanitizeSvgToElement(rawSvg: string, targetDoc: Document): SVGSVGElement | null {
  const trimmed = rawSvg.trim();
  if (trimmed.length === 0) {
    return null;
  }

  const ParserCtor = targetDoc.defaultView?.DOMParser ?? globalThis.DOMParser;
  if (!ParserCtor) {
    return null;
  }

  const parser = new ParserCtor();
  const parsed = parser.parseFromString(trimmed, 'image/svg+xml');

  const root = parsed.documentElement;
  if (!root || root.localName.toLowerCase() !== 'svg') {
    return null;
  }

  if (parsed.getElementsByTagName('parsererror').length > 0) {
    return null;
  }

  const sanitized = cloneSafeSvgNode(root, targetDoc);
  if (!sanitized || sanitized.localName.toLowerCase() !== 'svg') {
    return null;
  }

  sanitized.style.maxWidth = '100%';
  sanitized.style.maxHeight = '100%';
  sanitized.style.height = 'auto';
  sanitized.style.display = 'block';

  return sanitized as SVGSVGElement;
}
