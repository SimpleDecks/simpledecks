const SAFE_LINK_SCHEMES = new Set(['http:', 'https:', 'mailto:']);
const SAFE_IMAGE_SCHEMES = new Set(['http:', 'https:']);

const SCHEME_PATTERN = /^([a-zA-Z][a-zA-Z0-9+.-]*):/;

function normalizeRawUrl(raw: string): string {
  return raw.trim().replace(/[\u0000-\u001f\u007f]/g, '');
}

function hasPathTraversal(path: string): boolean {
  const normalized = path.replace(/\\/g, '/');
  return (
    normalized.startsWith('/') ||
    normalized.startsWith('//') ||
    normalized.split('/').some((segment) => segment === '..')
  );
}

export function isSafeLinkUrl(rawUrl: string): boolean {
  const cleaned = normalizeRawUrl(rawUrl);
  if (cleaned.length === 0) {
    return false;
  }
  const schemeMatch = SCHEME_PATTERN.exec(cleaned);
  if (!schemeMatch) {
    return false;
  }
  const scheme = `${(schemeMatch[1] ?? '').toLowerCase()}:`;
  return SAFE_LINK_SCHEMES.has(scheme);
}

export function isSafeAssetOrImageUrl(rawUrl: string): boolean {
  const cleaned = normalizeRawUrl(rawUrl);
  if (cleaned.length === 0) {
    return false;
  }
  if (cleaned.startsWith('//')) {
    return false;
  }
  const schemeMatch = SCHEME_PATTERN.exec(cleaned);
  if (schemeMatch) {
    const scheme = `${(schemeMatch[1] ?? '').toLowerCase()}:`;
    return SAFE_IMAGE_SCHEMES.has(scheme);
  }
  return !hasPathTraversal(cleaned);
}
