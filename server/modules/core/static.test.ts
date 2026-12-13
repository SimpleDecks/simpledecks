import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { resolveSafeStaticFile } from './static.js';

const REPO_ROOT = resolve(import.meta.dirname, '..', '..', '..');
const LANDING_DIR = resolve(REPO_ROOT, 'landing');

describe('Servimento seguro de arquivos estáticos (Spec 06)', () => {
  it('serve landing/index.html com Content-Type text/html', () => {
    const file = resolveSafeStaticFile(LANDING_DIR, '/');
    expect(file).not.toBeNull();
    expect(file?.contentType).toBe('text/html; charset=utf-8');
    expect(file?.body.toString('utf8')).toContain('SimpleDeck Web');
  });

  it('bloqueia tentativas de path traversal e bytes nulos', () => {
    expect(resolveSafeStaticFile(LANDING_DIR, '/../package.json')).toBeNull();
    expect(resolveSafeStaticFile(LANDING_DIR, '/%2e%2e/package.json')).toBeNull();
    expect(resolveSafeStaticFile(LANDING_DIR, '/index.html%00.png')).toBeNull();
    expect(resolveSafeStaticFile(LANDING_DIR, '/..\\package.json')).toBeNull();
  });
});
