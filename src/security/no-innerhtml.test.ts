import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { extname, join, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const REPO_ROOT = resolve(import.meta.dirname, '..', '..');
const SOURCE_DIRS = ['src', 'server', 'landing'];
const ALLOWED_EXTENSIONS = new Set(['.ts', '.js', '.mjs', '.cjs', '.html']);

interface ForbiddenRule {
  readonly name: string;
  readonly pattern: RegExp;
}

const FORBIDDEN_RULES: readonly ForbiddenRule[] = [
  {
    name: 'innerHTML / outerHTML / insertAdjacentHTML (acesso por propriedade)',
    pattern: /\.\s*(?:innerHTML|outerHTML|insertAdjacentHTML)\b/g,
  },
  {
    name: 'innerHTML / outerHTML / insertAdjacentHTML (acesso por colchetes)',
    pattern: /\[\s*['"`](?:innerHTML|outerHTML|insertAdjacentHTML)['"`]\s*\]/g,
  },
  {
    name: 'document.write / document.writeln',
    pattern: /\bdocument\.write(?:ln)?\s*\(/g,
  },
  {
    name: 'eval() / new Function()',
    pattern: /\beval\s*\(|\bnew\s+Function\s*\(/g,
  },
];

function collectProductionFiles(dir: string): string[] {
  if (!existsSync(dir)) {
    return [];
  }
  const results: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const fullPath = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name === 'dist') {
        continue;
      }
      results.push(...collectProductionFiles(fullPath));
    } else if (entry.isFile()) {
      const ext = extname(entry.name);
      const isTestFile = /\.(?:test|spec)\.[cm]?[jt]s$/i.test(entry.name);
      if (ALLOWED_EXTENSIONS.has(ext) && !isTestFile) {
        results.push(fullPath);
      }
    }
  }
  return results;
}

export function scanSourceForForbiddenSinks(source: string): string[] {
  const findings: string[] = [];
  const lines = source.split(/\r?\n/);

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index] ?? '';
    for (const rule of FORBIDDEN_RULES) {
      rule.pattern.lastIndex = 0;
      if (rule.pattern.test(line)) {
        findings.push(`L${index + 1}: ${rule.name} -> ${line.trim()}`);
      }
    }
  }

  return findings;
}

describe('Guarda anti-XSS estrutural (Spec 00 / Spec 04 / ADR-004)', () => {
  it('não permite innerHTML, outerHTML, insertAdjacentHTML, document.write nem eval no código de aplicação', () => {
    const files = SOURCE_DIRS.flatMap((dir) => collectProductionFiles(join(REPO_ROOT, dir)));
    expect(files.length).toBeGreaterThan(0);

    const violations: string[] = [];
    for (const filePath of files) {
      const content = readFileSync(filePath, 'utf8');
      const hits = scanSourceForForbiddenSinks(content);
      for (const hit of hits) {
        violations.push(`${relative(REPO_ROOT, filePath)}:${hit}`);
      }
    }

    expect(violations).toEqual([]);
  });

  it('detecta corretamente toda a família de sinks perigosos em payloads sintéticos', () => {
    const dangerousSamples = [
      'el.innerHTML = userInput;',
      'el.outerHTML = "<img onerror=alert(1)>";',
      'el.insertAdjacentHTML("beforeend", html);',
      'el["innerHTML"] = payload;',
      "el['insertAdjacentHTML']('afterbegin', x);",
      'document.write(markup);',
      'eval(code);',
      'const fn = new Function("return 1");',
    ];

    for (const sample of dangerousSamples) {
      expect(scanSourceForForbiddenSinks(sample).length).toBeGreaterThan(0);
    }
  });

  it('aceita construção segura de DOM', () => {
    const safeSample = [
      'const el = document.createElement("div");',
      'el.textContent = userInput;',
      'el.setAttribute("aria-label", title);',
      'root.replaceChildren(el);',
    ].join('\n');

    expect(scanSourceForForbiddenSinks(safeSample)).toEqual([]);
  });
});
