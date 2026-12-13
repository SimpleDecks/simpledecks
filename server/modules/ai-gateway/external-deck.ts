import { randomUUID } from 'node:crypto';
import { inflateSync } from 'node:zlib';
import JSZip from 'jszip';
import type { AssetStore } from '../assets/store.js';

export const MAX_EXTERNAL_DECK_BYTES = 15 * 1024 * 1024; // 15 MB
const MAX_EXTERNAL_DECKS_PER_OWNER = 8;
const MAX_PPTX_ENTRIES = 500;
const MAX_SLIDES_ANALYZED = 80;
const MAX_EXTRACTED_IMAGES = 20;
const MAX_XML_ENTRY_CHARS = 2_000_000;
const MAX_PDF_STREAM_BYTES = 4 * 1024 * 1024;

export type ExternalDeckFormat = 'pptx' | 'pdf';

export interface NormalizedRegion {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

export interface ExternalSlideElement {
  readonly type: 'title' | 'subtitle' | 'text' | 'table' | 'image';
  readonly region: NormalizedRegion;
  readonly text?: string;
  readonly tableRows?: readonly (readonly string[])[];
  readonly assetPath?: string;
}

export interface ExternalSlideSummary {
  readonly index: number;
  readonly title: string;
  readonly layoutHint: string;
  readonly elements: readonly ExternalSlideElement[];
  readonly notes: string;
}

export interface ExternalDeckAnalysis {
  readonly id: string;
  readonly fileName: string;
  readonly format: ExternalDeckFormat;
  readonly aspectRatio: '16:9' | '4:3';
  readonly detectedTheme: 'light' | 'dark';
  readonly pageWidth: number;
  readonly pageHeight: number;
  readonly slideCount: number;
  readonly extractedAssets: readonly string[];
  readonly warnings: readonly string[];
  readonly slides: readonly ExternalSlideSummary[];
  readonly uploadedAt: string;
}

export interface ExternalDeckSummaryItem {
  readonly id: string;
  readonly fileName: string;
  readonly format: ExternalDeckFormat;
  readonly aspectRatio: '16:9' | '4:3';
  readonly detectedTheme: 'light' | 'dark';
  readonly slideCount: number;
  readonly extractedAssets: readonly string[];
  readonly warnings: readonly string[];
  readonly uploadedAt: string;
}

export type ParseExternalDeckResult =
  | { readonly ok: true; readonly analysis: ExternalDeckAnalysis }
  | { readonly ok: false; readonly reason: string };

function clamp01(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.round(Math.max(0, Math.min(1, value)) * 100) / 100;
}

function sanitizeFileName(rawName: string): string {
  const base = rawName.trim().split(/[/\\]/).pop() ?? 'apresentacao';
  const cleaned = base.replace(/[\u0000-\u001f\u007f]/g, '').trim();
  return cleaned.length > 0 ? cleaned.slice(0, 120) : 'apresentacao';
}

function slugifyPrefix(fileName: string): string {
  const stem = fileName.replace(/\.[^.]+$/, '');
  const slug = stem
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
  return slug || 'deck';
}

function isSafeZipPath(entryPath: string): boolean {
  if (entryPath.length === 0 || entryPath.startsWith('/') || entryPath.includes('\\')) {
    return false;
  }
  if (/[\u0000-\u001f\u007f]/.test(entryPath)) {
    return false;
  }
  return !entryPath.split('/').some((seg) => seg === '..');
}

function hasZipSignature(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 4 &&
    bytes[0] === 0x50 &&
    bytes[1] === 0x4b &&
    (bytes[2] === 0x03 || bytes[2] === 0x05 || bytes[2] === 0x07) &&
    (bytes[3] === 0x04 || bytes[3] === 0x06 || bytes[3] === 0x08)
  );
}

function hasPdfSignature(bytes: Uint8Array): boolean {
  const head = Buffer.from(bytes.subarray(0, Math.min(1024, bytes.length))).toString('latin1');
  return head.includes('%PDF-');
}

function decodeXmlEntities(text: string): string {
  return text
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex: string) => {
      const cp = Number.parseInt(hex, 16);
      return Number.isFinite(cp) ? String.fromCodePoint(cp) : '';
    })
    .replace(/&#(\d+);/g, (_m, dec: string) => {
      const cp = Number.parseInt(dec, 10);
      return Number.isFinite(cp) ? String.fromCodePoint(cp) : '';
    })
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&quot;', '"')
    .replaceAll('&apos;', "'")
    .replaceAll('&amp;', '&');
}

function parseRelsXml(xml: string): Map<string, string> {
  const map = new Map<string, string>();
  const relRegex = /<Relationship\b([^>]+)\/?>(?:<\/Relationship>)?/gi;
  let match: RegExpExecArray | null = null;
  while ((match = relRegex.exec(xml)) !== null) {
    const attrs = match[1] ?? '';
    const idMatch = /\bId="([^"]+)"/.exec(attrs);
    const targetMatch = /\bTarget="([^"]+)"/.exec(attrs);
    if (idMatch?.[1] && targetMatch?.[1]) {
      map.set(idMatch[1], decodeXmlEntities(targetMatch[1]));
    }
  }
  return map;
}

function resolvePptxRelativeTarget(baseDir: string, target: string): string {
  const cleanTarget = target.replace(/^\/+/, '');
  const combined = target.startsWith('/') ? cleanTarget : `${baseDir}/${cleanTarget}`;
  const parts: string[] = [];
  for (const seg of combined.split('/')) {
    if (!seg || seg === '.') {
      continue;
    }
    if (seg === '..') {
      parts.pop();
    } else {
      parts.push(seg);
    }
  }
  return parts.join('/');
}

function extractXfrmRegion(xmlSnippet: string, slideW: number, slideH: number): NormalizedRegion {
  const offMatch = /<a:off\b[^>]*\bx="(-?\d+)"[^>]*\by="(-?\d+)"/.exec(xmlSnippet);
  const extMatch = /<a:ext\b[^>]*\bcx="(-?\d+)"[^>]*\bcy="(-?\d+)"/.exec(xmlSnippet);
  if (!offMatch || !extMatch) {
    return { x: 0.05, y: 0.1, w: 0.9, h: 0.2 };
  }
  const x = Number(offMatch[1]) / slideW;
  const y = Number(offMatch[2]) / slideH;
  const w = Number(extMatch[1]) / slideW;
  const h = Number(extMatch[2]) / slideH;
  return {
    x: clamp01(x),
    y: clamp01(y),
    w: clamp01(w),
    h: clamp01(h),
  };
}

function isDarkHexColor(hex6: string): boolean {
  const clean = hex6.replace(/^#/, '');
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) {
    return false;
  }
  const r = Number.parseInt(clean.slice(0, 2), 16);
  const g = Number.parseInt(clean.slice(2, 4), 16);
  const b = Number.parseInt(clean.slice(4, 6), 16);
  const luminance = 0.299 * r + 0.587 * g + 0.114 * b;
  return luminance < 128;
}

function detectBgThemeFromXml(xml: string): 'light' | 'dark' | null {
  const bgMatch = /<p:bg\b[^>]*>([\s\S]*?)<\/p:bg>/i.exec(xml);
  if (!bgMatch?.[1]) {
    return null;
  }
  const bgBody = bgMatch[1];
  const srgb = /<a:srgbClr\b[^>]*\bval="([0-9a-fA-F]{6})"/i.exec(bgBody);
  if (srgb?.[1]) {
    return isDarkHexColor(srgb[1]) ? 'dark' : 'light';
  }
  const scheme = /<a:schemeClr\b[^>]*\bval="([^"]+)"/i.exec(bgBody);
  if (scheme?.[1]) {
    const val = scheme[1].toLowerCase();
    if (val === 'dk1' || val === 'dk2') {
      return 'dark';
    }
    if (val === 'lt1' || val === 'lt2' || val === 'bg1' || val === 'bg2') {
      return 'light';
    }
  }
  return null;
}

function extractParagraphLines(xmlSnippet: string): string[] {
  const lines: string[] = [];
  const pRegex = /<a:p\b[^>]*>([\s\S]*?)<\/a:p>/g;
  let pMatch: RegExpExecArray | null = null;
  while ((pMatch = pRegex.exec(xmlSnippet)) !== null) {
    const pBody = pMatch[1] ?? '';
    const lvlMatch = /<a:pPr\b[^>]*\blvl="(\d+)"/.exec(pBody);
    const hasBullet = /<a:buChar\b|<a:buAutoNum\b/.test(pBody) || lvlMatch !== null;
    const lvl = lvlMatch ? Number(lvlMatch[1]) : 0;

    const pieces: string[] = [];
    const tokenRegex = /<a:t(?:\s[^>]*)?>([\s\S]*?)<\/a:t>|<a:br\b[^>]*\/?>/g;
    let tok: RegExpExecArray | null = null;
    while ((tok = tokenRegex.exec(pBody)) !== null) {
      if (tok[1] !== undefined) {
        pieces.push(decodeXmlEntities(tok[1]));
      } else {
        pieces.push('\n');
      }
    }
    const text = pieces.join('').replace(/[ \t]+/g, ' ').trim();
    if (text.length === 0) {
      continue;
    }
    if (hasBullet) {
      const indent = '  '.repeat(Math.min(2, Math.max(0, lvl)));
      lines.push(`${indent}- ${text}`);
    } else {
      lines.push(text);
    }
  }
  return lines;
}

function inferLayoutHint(slideIndex: number, elements: readonly ExternalSlideElement[]): string {
  const hasTable = elements.some((el) => el.type === 'table');
  const hasImage = elements.some((el) => el.type === 'image');
  const hasSubtitle = elements.some((el) => el.type === 'subtitle');
  const bodyElements = elements.filter((el) => el.type !== 'title' && el.type !== 'subtitle');

  if (slideIndex === 1 && (hasSubtitle || bodyElements.length <= 1)) {
    return 'capa.mdl';
  }
  if (hasTable) {
    return bodyElements.length > 1 ? 'tabela-com-leitura.mdl' : 'titulo-conteudo.mdl';
  }
  if (hasImage && bodyElements.length >= 2) {
    return 'evidencia-comentada.mdl';
  }

  const contentBoxes = elements.filter(
    (el) => el.type !== 'title' && el.region.y >= 0.15 && el.region.w <= 0.6,
  );
  const leftBoxes = contentBoxes.filter((el) => el.region.x < 0.35);
  const midBoxes = contentBoxes.filter((el) => el.region.x >= 0.3 && el.region.x <= 0.62);
  const rightBoxes = contentBoxes.filter((el) => el.region.x >= 0.45);

  if (leftBoxes.length >= 1 && midBoxes.length >= 1 && rightBoxes.length >= 1 && contentBoxes.length >= 3) {
    return 'indicadores.mdl';
  }
  if (leftBoxes.length >= 1 && rightBoxes.length >= 1 && contentBoxes.length >= 2) {
    return 'duas-colunas.mdl';
  }
  return 'titulo-conteudo.mdl';
}

async function parsePptxExternalDeck(
  fileName: string,
  bytes: Uint8Array,
  assetStore?: AssetStore,
): Promise<ParseExternalDeckResult> {
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(bytes);
  } catch {
    return { ok: false, reason: 'Arquivo .pptx inválido ou corrompido (ZIP ilegível).' };
  }

  const entryPaths = Object.keys(zip.files);
  if (entryPaths.length > MAX_PPTX_ENTRIES) {
    return {
      ok: false,
      reason: `Pacote .pptx excede o limite de segurança (${MAX_PPTX_ENTRIES} entradas).`,
    };
  }
  for (const entryPath of entryPaths) {
    if (!isSafeZipPath(entryPath)) {
      return { ok: false, reason: `Entrada insegura detectada no .pptx: "${entryPath}".` };
    }
  }

  const presEntry = zip.file('ppt/presentation.xml');
  if (!presEntry) {
    return {
      ok: false,
      reason: 'Arquivo ZIP não é um PowerPoint (.pptx) válido (ppt/presentation.xml ausente).',
    };
  }

  const presXml = await presEntry.async('string');
  const sldSzMatch = /<p:sldSz\b[^>]*\bcx="(\d+)"[^>]*\bcy="(\d+)"/.exec(presXml);
  const slideW = sldSzMatch ? Math.max(1, Number(sldSzMatch[1])) : 12_192_000;
  const slideH = sldSzMatch ? Math.max(1, Number(sldSzMatch[2])) : 6_858_000;
  const aspectRatio: '16:9' | '4:3' = slideW / slideH < 1.5 ? '4:3' : '16:9';

  const presRelsEntry = zip.file('ppt/_rels/presentation.xml.rels');
  const presRels = presRelsEntry ? parseRelsXml(await presRelsEntry.async('string')) : new Map<string, string>();

  const orderedSlidePaths: string[] = [];
  const sldIdRegex = /<p:sldId\b[^>]*\br:id="([^"]+)"/g;
  let sldIdMatch: RegExpExecArray | null = null;
  while ((sldIdMatch = sldIdRegex.exec(presXml)) !== null) {
    const rId = sldIdMatch[1];
    const target = rId ? presRels.get(rId) : undefined;
    if (target) {
      const resolved = resolvePptxRelativeTarget('ppt', target);
      if (zip.file(resolved)) {
        orderedSlidePaths.push(resolved);
      }
    }
  }

  if (orderedSlidePaths.length === 0) {
    const fallbackSlides = entryPaths
      .filter((p) => /^ppt\/slides\/slide\d+\.xml$/i.test(p))
      .sort((a, b) => {
        const na = Number(/slide(\d+)\.xml$/i.exec(a)?.[1] ?? '0');
        const nb = Number(/slide(\d+)\.xml$/i.exec(b)?.[1] ?? '0');
        return na - nb;
      });
    orderedSlidePaths.push(...fallbackSlides);
  }

  if (orderedSlidePaths.length === 0) {
    return { ok: false, reason: 'Nenhum slide encontrado dentro do arquivo .pptx.' };
  }

  const warnings: string[] = [];
  if (orderedSlidePaths.length > MAX_SLIDES_ANALYZED) {
    warnings.push(
      `A apresentação possui ${orderedSlidePaths.length} slides; apenas os primeiros ${MAX_SLIDES_ANALYZED} foram analisados.`,
    );
  }

  const deckPrefix = slugifyPrefix(fileName);
  const extractedAssets: string[] = [];
  const mediaAssetMap = new Map<string, string>();
  let extractedImageCounter = 0;

  const slides: ExternalSlideSummary[] = [];
  const limit = Math.min(orderedSlidePaths.length, MAX_SLIDES_ANALYZED);
  let darkSlideVotes = 0;
  let lightSlideVotes = 0;

  // Verifica tema no slideMaster1 como fallback
  const masterFile = zip.file('ppt/slideMasters/slideMaster1.xml');
  const masterTheme = masterFile
    ? detectBgThemeFromXml(await masterFile.async('string'))
    : null;

  for (let i = 0; i < limit; i += 1) {
    const slidePath = orderedSlidePaths[i];
    if (!slidePath) {
      continue;
    }
    const slideFile = zip.file(slidePath);
    if (!slideFile) {
      continue;
    }
    const slideXml = (await slideFile.async('string')).slice(0, MAX_XML_ENTRY_CHARS);
    const slideBgTheme = detectBgThemeFromXml(slideXml);
    if (slideBgTheme === 'dark') {
      darkSlideVotes += 1;
    } else if (slideBgTheme === 'light') {
      lightSlideVotes += 1;
    }
    const slideBaseName = slidePath.split('/').pop() ?? '';
    const slideRelsPath = `ppt/slides/_rels/${slideBaseName}.rels`;
    const slideRelsFile = zip.file(slideRelsPath);
    const slideRels = slideRelsFile
      ? parseRelsXml(await slideRelsFile.async('string'))
      : new Map<string, string>();

    const elements: ExternalSlideElement[] = [];

    // 1. Caixas de texto (p:sp)
    const spRegex = /<p:sp\b[^>]*>([\s\S]*?)<\/p:sp>/g;
    let spMatch: RegExpExecArray | null = null;
    while ((spMatch = spRegex.exec(slideXml)) !== null) {
      const spBody = spMatch[1] ?? '';
      const phMatch = /<p:ph\b[^>]*\btype="([^"]+)"/.exec(spBody);
      const phType = phMatch?.[1]?.toLowerCase() ?? '';
      if (phType === 'sldnum' || phType === 'ftr' || phType === 'dt') {
        continue;
      }
      const lines = extractParagraphLines(spBody);
      if (lines.length === 0) {
        continue;
      }
      const region = extractXfrmRegion(spBody, slideW, slideH);
      let elType: ExternalSlideElement['type'] = 'text';
      if (phType === 'title' || phType === 'ctrtitle') {
        elType = 'title';
      } else if (phType === 'subtitle') {
        elType = 'subtitle';
      } else if (region.y < 0.18 && lines.length <= 2 && (lines[0]?.length ?? 0) <= 120) {
        elType = 'title';
      }
      elements.push({
        type: elType,
        region,
        text: lines.join('\n'),
      });
    }

    // 2. Tabelas nativas (p:graphicFrame com a:tbl)
    const gfRegex = /<p:graphicFrame\b[^>]*>([\s\S]*?)<\/p:graphicFrame>/g;
    let gfMatch: RegExpExecArray | null = null;
    while ((gfMatch = gfRegex.exec(slideXml)) !== null) {
      const gfBody = gfMatch[1] ?? '';
      if (!gfBody.includes('<a:tbl')) {
        continue;
      }
      const region = extractXfrmRegion(gfBody, slideW, slideH);
      const rows: string[][] = [];
      const trRegex = /<a:tr\b[^>]*>([\s\S]*?)<\/a:tr>/g;
      let trMatch: RegExpExecArray | null = null;
      while ((trMatch = trRegex.exec(gfBody)) !== null) {
        const trBody = trMatch[1] ?? '';
        const cells: string[] = [];
        const tcRegex = /<a:tc\b[^>]*>([\s\S]*?)<\/a:tc>/g;
        let tcMatch: RegExpExecArray | null = null;
        while ((tcMatch = tcRegex.exec(trBody)) !== null) {
          const cellLines = extractParagraphLines(tcMatch[1] ?? '');
          cells.push(cellLines.join(' ').replace(/\|/g, '\\|').trim());
        }
        if (cells.length > 0) {
          rows.push(cells);
        }
      }
      if (rows.length > 0) {
        elements.push({
          type: 'table',
          region,
          tableRows: rows,
        });
      }
    }

    // 3. Imagens embutidas (p:pic)
    const picRegex = /<p:pic\b[^>]*>([\s\S]*?)<\/p:pic>/g;
    let picMatch: RegExpExecArray | null = null;
    while ((picMatch = picRegex.exec(slideXml)) !== null) {
      const picBody = picMatch[1] ?? '';
      const region = extractXfrmRegion(picBody, slideW, slideH);
      const embedMatch = /<a:blip\b[^>]*\br:embed="([^"]+)"/.exec(picBody);
      const relTarget = embedMatch?.[1] ? slideRels.get(embedMatch[1]) : undefined;
      let assetPath: string | undefined;

      if (relTarget) {
        const mediaPath = resolvePptxRelativeTarget('ppt/slides', relTarget);
        const existingAsset = mediaAssetMap.get(mediaPath);
        if (existingAsset) {
          assetPath = existingAsset;
        } else if (assetStore && extractedImageCounter < MAX_EXTRACTED_IMAGES) {
          const mediaEntry = zip.file(mediaPath);
          if (mediaEntry) {
            try {
              const imgBytes = await mediaEntry.async('uint8array');
              const mediaBase = mediaPath.split('/').pop() ?? `img-${extractedImageCounter + 1}`;
              const saved = assetStore.save(`pptx-${deckPrefix}-${mediaBase}`, imgBytes);
              if (saved.ok) {
                extractedImageCounter += 1;
                assetPath = saved.asset.assetPath;
                mediaAssetMap.set(mediaPath, assetPath);
                extractedAssets.push(assetPath);
              }
            } catch {
              // Ignora formatos de mídia não suportados (ex.: EMF/WMF)
            }
          }
        }
      }

      elements.push({
        type: 'image',
        region,
        ...(assetPath ? { assetPath } : {}),
      });
    }

    // 4. Notas do apresentador (notesSlide)
    let notes = '';
    for (const target of slideRels.values()) {
      if (!target.toLowerCase().includes('notesslide')) {
        continue;
      }
      const notesPath = resolvePptxRelativeTarget('ppt/slides', target);
      const notesFile = zip.file(notesPath);
      if (!notesFile) {
        continue;
      }
      const notesXml = (await notesFile.async('string')).slice(0, MAX_XML_ENTRY_CHARS);
      const noteParts: string[] = [];
      const noteSpRegex = /<p:sp\b[^>]*>([\s\S]*?)<\/p:sp>/g;
      let nsp: RegExpExecArray | null = null;
      while ((nsp = noteSpRegex.exec(notesXml)) !== null) {
        const body = nsp[1] ?? '';
        if (/<p:ph\b[^>]*\btype="(?:sldNum|sldImg)"/i.test(body)) {
          continue;
        }
        noteParts.push(...extractParagraphLines(body));
      }
      notes = noteParts.join('\n').trim();
      break;
    }

    // Ordena elementos por leitura visual (topo -> baixo, esquerda -> direita)
    elements.sort((a, b) => {
      if (Math.abs(a.region.y - b.region.y) > 0.05) {
        return a.region.y - b.region.y;
      }
      return a.region.x - b.region.x;
    });

    const titleEl = elements.find((el) => el.type === 'title');
    const inferredTitle =
      titleEl?.text?.split('\n')[0]?.replace(/^- /, '').trim() ||
      elements.find((el) => el.text)?.text?.split('\n')[0]?.replace(/^- /, '').trim() ||
      `Slide ${i + 1}`;

    slides.push({
      index: i + 1,
      title: inferredTitle.slice(0, 140),
      layoutHint: inferLayoutHint(i + 1, elements),
      elements,
      notes,
    });
  }

  const detectedTheme: 'light' | 'dark' =
    darkSlideVotes > lightSlideVotes
      ? 'dark'
      : lightSlideVotes > darkSlideVotes
        ? 'light'
        : (masterTheme ?? 'light');

  return {
    ok: true,
    analysis: {
      id: randomUUID(),
      fileName,
      format: 'pptx',
      aspectRatio,
      detectedTheme,
      pageWidth: Math.round(slideW / 9525),
      pageHeight: Math.round(slideH / 9525),
      slideCount: slides.length,
      extractedAssets,
      warnings,
      slides,
      uploadedAt: new Date().toISOString(),
    },
  };
}

/* ============================================================================
   Extrator PDF puro em TypeScript (FlateDecode + ToUnicode + BT/ET + MediaBox)
   ============================================================================ */

interface PdfIndirectObject {
  readonly id: number;
  readonly dictText: string;
  readonly streamBytes: Uint8Array | null;
}

function decodePdfLiteralString(raw: string): string {
  let out = '';
  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i];
    if (ch !== '\\') {
      out += ch;
      continue;
    }
    const next = raw[i + 1];
    if (next === undefined) {
      break;
    }
    i += 1;
    switch (next) {
      case 'n':
        out += '\n';
        break;
      case 'r':
        out += '\r';
        break;
      case 't':
        out += '\t';
        break;
      case 'b':
        out += '\b';
        break;
      case 'f':
        out += '\f';
        break;
      case '(':
      case ')':
      case '\\':
        out += next;
        break;
      case '\r':
        if (raw[i + 1] === '\n') {
          i += 1;
        }
        break;
      case '\n':
        break;
      default: {
        if (next >= '0' && next <= '7') {
          let oct = next;
          for (let k = 0; k < 2; k += 1) {
            const d = raw[i + 1];
            if (d !== undefined && d >= '0' && d <= '7') {
              oct += d;
              i += 1;
            } else {
              break;
            }
          }
          out += String.fromCharCode(Number.parseInt(oct, 8));
        } else {
          out += next;
        }
      }
    }
  }
  return out;
}

function decodeHexToUnicode(hex: string): string {
  const clean = hex.replace(/\s+/g, '');
  if (clean.length === 0) {
    return '';
  }
  const padded = clean.length % 2 === 1 ? `${clean}0` : clean;
  if (padded.length >= 4 && padded.length % 4 === 0) {
    let out = '';
    for (let i = 0; i < padded.length; i += 4) {
      const code = Number.parseInt(padded.slice(i, i + 4), 16);
      if (Number.isFinite(code) && code > 0) {
        out += String.fromCharCode(code);
      }
    }
    return out;
  }
  let out = '';
  for (let i = 0; i < padded.length; i += 2) {
    const code = Number.parseInt(padded.slice(i, i + 2), 16);
    if (Number.isFinite(code) && code > 0) {
      out += String.fromCharCode(code);
    }
  }
  return out;
}

function parseToUnicodeCMap(cmapText: string, cmap: Map<string, string>): void {
  const bfcharRegex = /beginbfchar([\s\S]*?)endbfchar/g;
  let m: RegExpExecArray | null = null;
  while ((m = bfcharRegex.exec(cmapText)) !== null) {
    const block = m[1] ?? '';
    const pairRegex = /<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>/g;
    let p: RegExpExecArray | null = null;
    while ((p = pairRegex.exec(block)) !== null) {
      if (p[1] && p[2]) {
        cmap.set(p[1].toUpperCase(), decodeHexToUnicode(p[2]));
      }
    }
  }

  const bfrangeRegex = /beginbfrange([\s\S]*?)endbfrange/g;
  while ((m = bfrangeRegex.exec(cmapText)) !== null) {
    const block = m[1] ?? '';
    const rangeRegex = /<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>/g;
    let r: RegExpExecArray | null = null;
    while ((r = rangeRegex.exec(block)) !== null) {
      if (!r[1] || !r[2] || !r[3]) {
        continue;
      }
      const start = Number.parseInt(r[1], 16);
      const end = Number.parseInt(r[2], 16);
      const dstStart = Number.parseInt(r[3], 16);
      const keyLen = r[1].length;
      const span = Math.min(256, Math.max(0, end - start));
      for (let off = 0; off <= span; off += 1) {
        const key = (start + off).toString(16).toUpperCase().padStart(keyLen, '0');
        cmap.set(key, String.fromCodePoint(dstStart + off));
      }
    }
  }
}

function decodePdfHexString(hex: string, cmap: ReadonlyMap<string, string>): string {
  const clean = hex.replace(/\s+/g, '').toUpperCase();
  if (clean.length === 0) {
    return '';
  }
  if (cmap.size > 0) {
    let out = '';
    let i = 0;
    let matchedAny = false;
    while (i < clean.length) {
      const k4 = clean.slice(i, i + 4);
      const k2 = clean.slice(i, i + 2);
      if (k4.length === 4 && cmap.has(k4)) {
        out += cmap.get(k4) ?? '';
        i += 4;
        matchedAny = true;
      } else if (k2.length === 2 && cmap.has(k2)) {
        out += cmap.get(k2) ?? '';
        i += 2;
        matchedAny = true;
      } else {
        i += 2;
      }
    }
    if (matchedAny) {
      return out;
    }
  }
  if (clean.startsWith('FEFF')) {
    return decodeHexToUnicode(clean.slice(4));
  }
  let out = '';
  for (let i = 0; i + 1 < clean.length; i += 2) {
    const code = Number.parseInt(clean.slice(i, i + 2), 16);
    if (code >= 32 || code === 9 || code === 10) {
      out += String.fromCharCode(code);
    }
  }
  return out;
}

function parsePdfObjects(bytes: Uint8Array): Map<number, PdfIndirectObject> {
  const buf = Buffer.from(bytes);
  const latin1 = buf.toString('latin1');
  const objects = new Map<number, PdfIndirectObject>();

  const objRegex = /(\d+)\s+\d+\s+obj\b/g;
  let match: RegExpExecArray | null = null;
  while ((match = objRegex.exec(latin1)) !== null) {
    const id = Number(match[1]);
    const bodyStart = match.index + match[0].length;
    const endObjIdx = latin1.indexOf('endobj', bodyStart);
    if (endObjIdx < 0) {
      break;
    }
    const bodyLatin1 = latin1.slice(bodyStart, endObjIdx);
    const streamRelIdx = bodyLatin1.indexOf('stream');
    if (streamRelIdx >= 0) {
      const dictText = bodyLatin1.slice(0, streamRelIdx);
      let dataStart = bodyStart + streamRelIdx + 'stream'.length;
      if (buf[dataStart] === 0x0d && buf[dataStart + 1] === 0x0a) {
        dataStart += 2;
      } else if (buf[dataStart] === 0x0a || buf[dataStart] === 0x0d) {
        dataStart += 1;
      }
      const endStreamRelIdx = bodyLatin1.lastIndexOf('endstream');
      const dataEnd =
        endStreamRelIdx > streamRelIdx ? bodyStart + endStreamRelIdx : endObjIdx;
      const rawStream = buf.subarray(dataStart, Math.max(dataStart, dataEnd));
      let streamBytes: Uint8Array | null = new Uint8Array(rawStream);

      if (/\/FlateDecode\b/.test(dictText)) {
        try {
          const inflated = inflateSync(rawStream, { maxOutputLength: MAX_PDF_STREAM_BYTES });
          streamBytes = new Uint8Array(inflated);
        } catch {
          streamBytes = null;
        }
      }
      objects.set(id, { id, dictText, streamBytes });
    } else {
      objects.set(id, { id, dictText: bodyLatin1, streamBytes: null });
    }
  }
  return objects;
}

interface PdfTextFragment {
  readonly x: number;
  readonly y: number;
  readonly text: string;
}

function extractTextFragmentsFromContentStream(
  content: string,
  cmap: ReadonlyMap<string, string>,
): PdfTextFragment[] {
  const fragments: PdfTextFragment[] = [];
  const btRegex = /\bBT\b([\s\S]*?)\bET\b/g;
  let btMatch: RegExpExecArray | null = null;

  while ((btMatch = btRegex.exec(content)) !== null) {
    const block = btMatch[1] ?? '';
    let tx = 0;
    let ty = 0;
    let i = 0;

    const readLiteral = (): string => {
      // assumes block[i] === '('
      i += 1;
      let depth = 1;
      let raw = '';
      while (i < block.length && depth > 0) {
        const ch = block[i];
        if (ch === '\\') {
          raw += ch + (block[i + 1] ?? '');
          i += 2;
          continue;
        }
        if (ch === '(') {
          depth += 1;
          raw += ch;
        } else if (ch === ')') {
          depth -= 1;
          if (depth > 0) {
            raw += ch;
          }
        } else {
          raw += ch;
        }
        i += 1;
      }
      return decodePdfLiteralString(raw);
    };

    const readHex = (): string => {
      // assumes block[i] === '<'
      i += 1;
      let raw = '';
      while (i < block.length && block[i] !== '>') {
        raw += block[i];
        i += 1;
      }
      if (block[i] === '>') {
        i += 1;
      }
      return decodePdfHexString(raw, cmap);
    };

    const numStack: number[] = [];
    let pendingText = '';

    while (i < block.length) {
      const ch = block[i];
      if (!ch || /\s/.test(ch)) {
        i += 1;
        continue;
      }
      if (ch === '(') {
        pendingText += readLiteral();
        continue;
      }
      if (ch === '<' && block[i + 1] !== '<') {
        pendingText += readHex();
        continue;
      }
      if (ch === '[') {
        i += 1;
        let arrayText = '';
        while (i < block.length && block[i] !== ']') {
          const c = block[i];
          if (c === '(') {
            arrayText += readLiteral();
          } else if (c === '<' && block[i + 1] !== '<') {
            arrayText += readHex();
          } else if (c === '-' || (c !== undefined && c >= '0' && c <= '9')) {
            let numStr = '';
            while (i < block.length && /[-+0-9.]/.test(block[i] ?? '')) {
              numStr += block[i];
              i += 1;
            }
            const kerning = Number(numStr);
            if (Number.isFinite(kerning) && kerning < -180 && arrayText.length > 0 && !arrayText.endsWith(' ')) {
              arrayText += ' ';
            }
          } else {
            i += 1;
          }
        }
        if (block[i] === ']') {
          i += 1;
        }
        pendingText += arrayText;
        continue;
      }

      // Lê token numérico ou operador
      let tok = '';
      while (i < block.length && !/[\s()[\]<>]/.test(block[i] ?? '')) {
        tok += block[i];
        i += 1;
      }
      if (tok.length === 0) {
        i += 1;
        continue;
      }
      if (/^[-+]?(?:\d+\.?\d*|\.\d+)$/.test(tok)) {
        numStack.push(Number(tok));
        continue;
      }

      if (tok === 'Tm' && numStack.length >= 6) {
        const f = numStack[numStack.length - 1] ?? 0;
        const e = numStack[numStack.length - 2] ?? 0;
        tx = e;
        ty = f;
        numStack.length = 0;
      } else if ((tok === 'Td' || tok === 'TD') && numStack.length >= 2) {
        const dy = numStack[numStack.length - 1] ?? 0;
        const dx = numStack[numStack.length - 2] ?? 0;
        tx += dx;
        ty += dy;
        numStack.length = 0;
      } else if (tok === 'T*') {
        ty -= 14;
        numStack.length = 0;
      } else if (tok === 'Tj' || tok === 'TJ' || tok === "'" || tok === '"') {
        if (tok === "'" || tok === '"') {
          ty -= 14;
        }
        const cleaned = pendingText.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').trim();
        if (cleaned.length > 0) {
          fragments.push({ x: tx, y: ty, text: cleaned });
        }
        pendingText = '';
        numStack.length = 0;
      } else {
        numStack.length = 0;
      }
    }
  }

  return fragments;
}

function parseMediaBox(dictText: string): { width: number; height: number } | null {
  const m = /\/MediaBox\s*\[\s*([-0-9.]+)\s+([-0-9.]+)\s+([-0-9.]+)\s+([-0-9.]+)\s*\]/.exec(dictText);
  if (!m) {
    return null;
  }
  const w = Math.abs(Number(m[3]) - Number(m[1]));
  const h = Math.abs(Number(m[4]) - Number(m[2]));
  if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) {
    return null;
  }
  return { width: w, height: h };
}

function parsePdfExternalDeck(fileName: string, bytes: Uint8Array): ParseExternalDeckResult {
  const objects = parsePdfObjects(bytes);
  if (objects.size === 0) {
    return { ok: false, reason: 'Não foi possível ler os objetos do arquivo PDF.' };
  }

  // Coleta tabelas ToUnicode disponíveis no PDF
  const cmap = new Map<string, string>();
  for (const obj of objects.values()) {
    if (!obj.streamBytes) {
      continue;
    }
    const text = Buffer.from(obj.streamBytes).toString('latin1');
    if (text.includes('beginbfchar') || text.includes('beginbfrange')) {
      parseToUnicodeCMap(text, cmap);
    }
  }

  // Encontra MediaBox padrão (em /Pages ou qualquer página)
  let defaultBox = { width: 960, height: 540 };
  for (const obj of objects.values()) {
    if (/\/Type\s*\/Pages\b/.test(obj.dictText)) {
      const box = parseMediaBox(obj.dictText);
      if (box) {
        defaultBox = box;
        break;
      }
    }
  }

  // Identifica páginas na ordem de aparição dos objetos (/Type /Page e não /Pages)
  const pageObjects = [...objects.values()].filter(
    (obj) => /\/Type\s*\/Page\b/.test(obj.dictText) && !/\/Type\s*\/Pages\b/.test(obj.dictText),
  );

  const warnings: string[] = [];
  const slides: ExternalSlideSummary[] = [];

  if (pageObjects.length === 0) {
    // Fallback: varre todos os streams contendo BT ... ET
    const allFrags: PdfTextFragment[] = [];
    for (const obj of objects.values()) {
      if (!obj.streamBytes) {
        continue;
      }
      const streamText = Buffer.from(obj.streamBytes).toString('latin1');
      if (streamText.includes('BT') && streamText.includes('ET')) {
        allFrags.push(...extractTextFragmentsFromContentStream(streamText, cmap));
      }
    }
    if (allFrags.length === 0) {
      return {
        ok: false,
        reason: 'Nenhuma página ou conteúdo legível foi encontrado no arquivo PDF.',
      };
    }
    const combined = allFrags.map((f) => f.text).join('\n');
    slides.push({
      index: 1,
      title: allFrags[0]?.text.slice(0, 140) || 'Slide 1',
      layoutHint: 'titulo-conteudo.mdl',
      elements: [{ type: 'text', region: { x: 0.05, y: 0.1, w: 0.9, h: 0.8 }, text: combined }],
      notes: '',
    });
  } else {
    if (pageObjects.length > MAX_SLIDES_ANALYZED) {
      warnings.push(
        `O PDF possui ${pageObjects.length} páginas; apenas as primeiras ${MAX_SLIDES_ANALYZED} foram analisadas.`,
      );
    }

    const firstBox = parseMediaBox(pageObjects[0]?.dictText ?? '') ?? defaultBox;
    defaultBox = firstBox;
    let totalExtractedChars = 0;

    const limit = Math.min(pageObjects.length, MAX_SLIDES_ANALYZED);
    for (let idx = 0; idx < limit; idx += 1) {
      const pageObj = pageObjects[idx];
      if (!pageObj) {
        continue;
      }
      const box = parseMediaBox(pageObj.dictText) ?? defaultBox;
      const contentIds: number[] = [];

      const arrayMatch = /\/Contents\s*\[([^\]]+)\]/.exec(pageObj.dictText);
      if (arrayMatch?.[1]) {
        const refRegex = /(\d+)\s+\d+\s+R/g;
        let rm: RegExpExecArray | null = null;
        while ((rm = refRegex.exec(arrayMatch[1])) !== null) {
          contentIds.push(Number(rm[1]));
        }
      } else {
        const singleMatch = /\/Contents\s+(\d+)\s+\d+\s+R/.exec(pageObj.dictText);
        if (singleMatch?.[1]) {
          contentIds.push(Number(singleMatch[1]));
        }
      }

      const fragments: PdfTextFragment[] = [];
      for (const cid of contentIds) {
        const cObj = objects.get(cid);
        if (!cObj?.streamBytes) {
          continue;
        }
        const streamText = Buffer.from(cObj.streamBytes).toString('latin1');
        fragments.push(...extractTextFragmentsFromContentStream(streamText, cmap));
      }

      // Converte coordenadas PDF (origem inferior-esquerda) para normalizadas (topo-esquerda)
      const normalized = fragments.map((f) => ({
        x: clamp01(f.x / box.width),
        y: clamp01(1 - f.y / box.height),
        text: f.text,
      }));
      normalized.sort((a, b) => (Math.abs(a.y - b.y) > 0.025 ? a.y - b.y : a.x - b.x));

      // Agrupa fragmentos na mesma faixa horizontal apenas quando próximos (preserva 2 colunas na mesma linha)
      const lines: Array<{ x: number; y: number; text: string }> = [];
      for (const frag of normalized) {
        const prev = lines[lines.length - 1];
        const sameColumnBand = !(prev && prev.x < 0.45 && frag.x >= 0.45);
        if (
          prev &&
          Math.abs(prev.y - frag.y) <= 0.025 &&
          frag.x >= prev.x &&
          frag.x - prev.x < 0.25 &&
          sameColumnBand
        ) {
          prev.text = `${prev.text} ${frag.text}`.replace(/\s+/g, ' ').trim();
        } else {
          lines.push({ ...frag });
        }
      }

      const elements: ExternalSlideElement[] = [];
      const topLines = lines.filter((l) => l.y < 0.22);
      const bodyLines = lines.filter((l) => l.y >= 0.22);

      if (topLines.length > 0) {
        elements.push({
          type: 'title',
          region: {
            x: topLines[0]?.x ?? 0.05,
            y: topLines[0]?.y ?? 0.06,
            w: 0.9,
            h: 0.14,
          },
          text: topLines.map((l) => l.text).join('\n'),
        });
      }

      if (bodyLines.length > 0) {
        const leftBody = bodyLines.filter((l) => l.x < 0.45);
        const rightBody = bodyLines.filter((l) => l.x >= 0.45);
        if (leftBody.length > 0 && rightBody.length > 0) {
          elements.push({
            type: 'text',
            region: { x: 0.05, y: 0.24, w: 0.43, h: 0.7 },
            text: leftBody.map((l) => l.text).join('\n'),
          });
          elements.push({
            type: 'text',
            region: { x: 0.52, y: 0.24, w: 0.43, h: 0.7 },
            text: rightBody.map((l) => l.text).join('\n'),
          });
        } else {
          elements.push({
            type: 'text',
            region: { x: 0.05, y: 0.24, w: 0.9, h: 0.7 },
            text: bodyLines.map((l) => l.text).join('\n'),
          });
        }
      }

      totalExtractedChars += lines.reduce((sum, l) => sum + l.text.length, 0);
      const inferredTitle =
        topLines[0]?.text || bodyLines[0]?.text || `Página ${idx + 1}`;

      slides.push({
        index: idx + 1,
        title: inferredTitle.slice(0, 140),
        layoutHint: inferLayoutHint(idx + 1, elements),
        elements,
        notes: '',
      });
    }

    if (totalExtractedChars === 0) {
      warnings.push(
        'PDF sem camada de texto selecionável (possivelmente slides rasterizados/escaneados). A contagem de páginas foi detectada, mas o conteúdo textual precisará ser complementado.',
      );
    }
  }

  const aspectRatio: '16:9' | '4:3' = defaultBox.width / defaultBox.height < 1.5 ? '4:3' : '16:9';

  return {
    ok: true,
    analysis: {
      id: randomUUID(),
      fileName,
      format: 'pdf',
      aspectRatio,
      detectedTheme: 'light',
      pageWidth: Math.round(defaultBox.width),
      pageHeight: Math.round(defaultBox.height),
      slideCount: slides.length,
      extractedAssets: [],
      warnings,
      slides,
      uploadedAt: new Date().toISOString(),
    },
  };
}

export async function parseExternalPresentation(
  rawFileName: string,
  bytes: Uint8Array,
  assetStore?: AssetStore,
): Promise<ParseExternalDeckResult> {
  if (bytes.byteLength === 0) {
    return { ok: false, reason: 'Arquivo vazio.' };
  }
  if (bytes.byteLength > MAX_EXTERNAL_DECK_BYTES) {
    return {
      ok: false,
      reason: `Arquivo excede o limite de ${Math.round(MAX_EXTERNAL_DECK_BYTES / (1024 * 1024))} MB.`,
    };
  }

  const fileName = sanitizeFileName(rawFileName);
  const lower = fileName.toLowerCase();

  if (lower.endsWith('.pptx')) {
    if (!hasZipSignature(bytes)) {
      return {
        ok: false,
        reason: 'Assinatura binária inválida para .pptx (cabeçalho ZIP ausente).',
      };
    }
    return parsePptxExternalDeck(fileName, bytes, assetStore);
  }

  if (lower.endsWith('.pdf')) {
    if (!hasPdfSignature(bytes)) {
      return {
        ok: false,
        reason: 'Assinatura binária inválida para .pdf (cabeçalho %PDF- ausente).',
      };
    }
    return parsePdfExternalDeck(fileName, bytes);
  }

  // Fallback por assinatura binária quando extensão não foi informada
  if (hasPdfSignature(bytes)) {
    return parsePdfExternalDeck(`${fileName}.pdf`, bytes);
  }
  if (hasZipSignature(bytes)) {
    return parsePptxExternalDeck(`${fileName}.pptx`, bytes, assetStore);
  }

  return {
    ok: false,
    reason: 'Formato não suportado. Envie um arquivo .pptx ou .pdf válido.',
  };
}

export function formatExternalSlidesCompact(slides: readonly ExternalSlideSummary[]): string {
  const sections: string[] = [];
  for (const slide of slides) {
    const lines: string[] = [
      `### Slide ${slide.index} [hint:${slide.layoutHint}] ${slide.title}`,
    ];
    for (const el of slide.elements) {
      const reg = `@${el.region.x},${el.region.y} ${el.region.w}x${el.region.h}`;
      if (el.type === 'image') {
        lines.push(`- [image ${reg}] ${el.assetPath ?? '(imagem sem asset extraído)'}`);
      } else if (el.type === 'table' && el.tableRows && el.tableRows.length > 0) {
        lines.push(`- [table ${reg}]`);
        for (const row of el.tableRows) {
          lines.push(`  | ${row.join(' | ')} |`);
        }
      } else if (el.text) {
        const compactText = el.text.replace(/\n/g, ' \\n ');
        lines.push(`- [${el.type} ${reg}] ${compactText}`);
      }
    }
    if (slide.notes.trim().length > 0) {
      lines.push(`- [notes] ${slide.notes.replace(/\n/g, ' \\n ')}`);
    }
    sections.push(lines.join('\n'));
  }
  return sections.join('\n\n');
}

export function summarizeExternalDeck(analysis: ExternalDeckAnalysis): ExternalDeckSummaryItem {
  return {
    id: analysis.id,
    fileName: analysis.fileName,
    format: analysis.format,
    aspectRatio: analysis.aspectRatio,
    detectedTheme: analysis.detectedTheme,
    slideCount: analysis.slideCount,
    extractedAssets: analysis.extractedAssets,
    warnings: analysis.warnings,
    uploadedAt: analysis.uploadedAt,
  };
}

export class ExternalDeckStore {
  private readonly byOwner = new Map<string, ExternalDeckAnalysis[]>();

  public add(ownerId: string, analysis: ExternalDeckAnalysis): ExternalDeckAnalysis {
    const list = this.byOwner.get(ownerId) ?? [];
    list.push(analysis);
    while (list.length > MAX_EXTERNAL_DECKS_PER_OWNER) {
      list.shift();
    }
    this.byOwner.set(ownerId, list);
    return analysis;
  }

  public list(ownerId: string): readonly ExternalDeckSummaryItem[] {
    const list = this.byOwner.get(ownerId) ?? [];
    return list.map(summarizeExternalDeck);
  }

  public get(ownerId: string, deckId?: string): ExternalDeckAnalysis | null {
    const list = this.byOwner.get(ownerId) ?? [];
    if (list.length === 0) {
      return null;
    }
    if (!deckId || deckId.trim().length === 0) {
      return list[list.length - 1] ?? null;
    }
    const clean = deckId.trim().toLowerCase();
    return (
      list.find(
        (item) =>
          item.id.toLowerCase() === clean ||
          item.fileName.toLowerCase() === clean,
      ) ?? null
    );
  }

  public remove(ownerId: string, deckId: string): boolean {
    const list = this.byOwner.get(ownerId);
    if (!list) {
      return false;
    }
    const clean = deckId.trim().toLowerCase();
    const idx = list.findIndex(
      (item) => item.id.toLowerCase() === clean || item.fileName.toLowerCase() === clean,
    );
    if (idx < 0) {
      return false;
    }
    list.splice(idx, 1);
    return true;
  }
}
