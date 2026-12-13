import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const REPO_ROOT = resolve(import.meta.dirname, '..', '..');
const DOMAIN_DIR = join(REPO_ROOT, 'src', 'domain');

const FORBIDDEN_PATTERNS: readonly { readonly name: string; readonly regex: RegExp }[] = [
  { name: 'import node:*', regex: /from\s+['"]node:/g },
  { name: 'DOM global (window / document)', regex: /\b(?:window|document|HTMLElement|SVGElement)\b/g },
  { name: 'Browser storage (localStorage / indexedDB)', regex: /\b(?:localStorage|sessionStorage|indexedDB)\b/g },
  { name: 'Network API (fetch / XMLHttpRequest)', regex: /\b(?:fetch|XMLHttpRequest|WebSocket)\b/g },
];

function listDomainProductionFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...listDomainProductionFiles(full));
    } else if (entry.isFile() && entry.name.endsWith('.ts') && !entry.name.endsWith('.test.ts')) {
      results.push(full);
    }
  }
  return results;
}

describe('Guarda de pureza do domínio (Spec 00 §2.2 / AGENTS.md)', () => {
  it('src/domain/ não depende de DOM, browser storage, rede ou módulos Node', () => {
    const files = listDomainProductionFiles(DOMAIN_DIR);
    expect(files.length).toBeGreaterThan(0);

    const violations: string[] = [];
    for (const file of files) {
      const content = readFileSync(file, 'utf8');
      for (const rule of FORBIDDEN_PATTERNS) {
        rule.regex.lastIndex = 0;
        if (rule.regex.test(content)) {
          violations.push(`${relative(REPO_ROOT, file)}: ${rule.name}`);
        }
      }
    }

    expect(violations).toEqual([]);
  });
});
