import { existsSync, readFileSync, statSync } from 'node:fs';
import { extname, resolve, sep } from 'node:path';

const MIME_BY_EXT: Readonly<Record<string, string>> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};

export interface StaticFileResult {
  readonly contentType: string;
  readonly body: Buffer;
}

export function resolveSafeStaticFile(
  rootDir: string,
  requestSubpath: string,
): StaticFileResult | null {
  const normalizedRoot = resolve(rootDir);
  if (!existsSync(normalizedRoot)) {
    return null;
  }

  let decoded: string;
  try {
    decoded = decodeURIComponent(requestSubpath);
  } catch {
    return null;
  }

  if (decoded.includes('\0') || decoded.includes('\\')) {
    return null;
  }

  const trimmed = decoded.replace(/^\/+/, '');
  const relativeTarget = trimmed.length === 0 || trimmed.endsWith('/')
    ? `${trimmed}index.html`
    : trimmed;

  const candidate = resolve(normalizedRoot, relativeTarget);
  if (candidate !== normalizedRoot && !candidate.startsWith(`${normalizedRoot}${sep}`)) {
    return null;
  }

  if (!existsSync(candidate)) {
    return null;
  }

  const stat = statSync(candidate);
  if (!stat.isFile()) {
    return null;
  }

  const ext = extname(candidate).toLowerCase();
  const contentType = MIME_BY_EXT[ext] ?? 'application/octet-stream';
  return {
    contentType,
    body: readFileSync(candidate),
  };
}
