const SVG_NS = 'http://www.w3.org/2000/svg';

export type IconName =
  | 'chevron-left'
  | 'chevron-right'
  | 'chevron-down'
  | 'code'
  | 'folder'
  | 'folder-open'
  | 'folder-plus'
  | 'file-deck'
  | 'file-plus'
  | 'layout-grid'
  | 'book-open'
  | 'send-arrow'
  | 'help-circle'
  | 'sparkles'
  | 'play'
  | 'download'
  | 'upload'
  | 'trash';

const ICON_PATHS: Record<IconName, readonly string[]> = {
  'chevron-left': ['M15 18l-6-6 6-6'],
  'chevron-right': ['M9 18l6-6-6-6'],
  'chevron-down': ['M6 9l6 6 6-6'],
  code: ['M16 18l6-6-6-6', 'M8 6l-6 6 6 6'],
  folder: ['M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z'],
  'folder-open': [
    'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v1H3z',
    'M3 10h18l-1.5 7.5A2 2 0 0 1 17.54 19H6.46a2 2 0 0 1-1.96-1.5z',
  ],
  'folder-plus': [
    'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
    'M12 11v6',
    'M9 14h6',
  ],
  'file-deck': [
    'M6 3h8l5 5v13a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z',
    'M14 3v5h5',
    'M8 13h8',
    'M8 17h5',
  ],
  'file-plus': [
    'M6 3h8l5 5v13a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z',
    'M14 3v5h5',
    'M12 11v6',
    'M9 14h6',
  ],
  'layout-grid': [
    'M3 4a1 1 0 0 1 1-1h16a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z',
    'M3 9h18',
    'M10 9v12',
  ],
  'book-open': [
    'M2 5a2 2 0 0 1 2-2h5a4 4 0 0 1 3 1.4A4 4 0 0 1 15 3h5a2 2 0 0 1 2 2v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 2 3 3 0 0 0-3-2H3a1 1 0 0 1-1-1z',
    'M12 4.4V20',
  ],
  'send-arrow': ['M5 12h14', 'M13 6l6 6-6 6'],
  'help-circle': [
    'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z',
    'M9.2 9a3 3 0 0 1 5.6 1.2c0 1.8-2.8 2.3-2.8 3.8',
    'M12 17.5h.01',
  ],
  sparkles: [
    'M12 3l1.8 4.8L18.5 9.5l-4.7 1.7L12 16l-1.8-4.8-4.7-1.7 4.7-1.7z',
    'M19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z',
  ],
  play: ['M6 4l14 8-14 8z'],
  download: ['M12 3v12', 'M7 10l5 5 5-5', 'M4 19h16'],
  upload: ['M12 15V3', 'M7 8l5-5 5 5', 'M4 19h16'],
  trash: [
    'M3 6h18',
    'M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2',
    'M6 6l1 14a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-14',
    'M10 11v6',
    'M14 11v6',
  ],
};

export function createIcon(name: IconName, size = 16): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.8');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  svg.classList.add('sd-icon');

  for (const d of ICON_PATHS[name]) {
    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', d);
    svg.append(path);
  }

  return svg;
}

/**
 * Logo vetorial oficial SimpleDecks (Conceito 1B — 2 cartões empilhados + grade LSD âmbar/off-white).
 */
export function createSimpleDecksLogo(size = 18): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 32 32');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('fill', 'none');
  svg.setAttribute('aria-hidden', 'true');
  svg.classList.add('sd-icon', 'sd-brand-logo');

  const rects: readonly Readonly<Record<string, string>>[] = [
    { x: '7', y: '5', width: '22', height: '16', rx: '3', fill: '#262421', stroke: '#6b665f', 'stroke-width': '1.5' },
    { x: '3', y: '10', width: '23', height: '17', rx: '3', fill: '#161512', stroke: '#e0dedb', 'stroke-width': '1.6' },
    { x: '6', y: '13', width: '17', height: '3.6', rx: '1.2', fill: '#d4962a' },
    { x: '6', y: '18.4', width: '7.6', height: '5.6', rx: '1.2', fill: '#e0dedb' },
    { x: '15.4', y: '18.4', width: '7.6', height: '5.6', rx: '1.2', fill: '#e0dedb', 'fill-opacity': '0.45' },
  ];

  for (const attrs of rects) {
    const rect = document.createElementNS(SVG_NS, 'rect');
    for (const [k, v] of Object.entries(attrs)) {
      rect.setAttribute(k, v);
    }
    svg.append(rect);
  }

  return svg;
}
