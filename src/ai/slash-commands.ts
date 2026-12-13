import type { Locale } from '../i18n/messages.js';

export type ParsedSlashCommand =
  | { readonly kind: 'add-dir'; readonly path: string }
  | { readonly kind: 'dirs' }
  | { readonly kind: 'rm-dir'; readonly target: string }
  | { readonly kind: 'help' }
  | { readonly kind: 'unknown'; readonly command: string; readonly suggestion: string | null };

const KNOWN_COMMANDS = ['/add-dir', '/dirs', '/rm-dir', '/help'] as const;

const COMMAND_ALIASES: Readonly<Record<string, (typeof KNOWN_COMMANDS)[number]>> = {
  '/add_dir': '/add-dir',
  '/adddir': '/add-dir',
  '/addir': '/add-dir',
  '/add': '/add-dir',
  '/dir': '/dirs',
  '/ls-dir': '/dirs',
  '/ls-dirs': '/dirs',
  '/list-dirs': '/dirs',
  '/rm_dir': '/rm-dir',
  '/rmdir': '/rm-dir',
  '/remove-dir': '/rm-dir',
  '/del-dir': '/rm-dir',
  '/comandos': '/help',
  '/commands': '/help',
  '/h': '/help',
};

function levenshteinDistance(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () => Array<number>(n + 1).fill(0));
  for (let i = 0; i <= m; i += 1) {
    const row = dp[i];
    if (row) {
      row[0] = i;
    }
  }
  const firstRow = dp[0];
  if (firstRow) {
    for (let j = 0; j <= n; j += 1) {
      firstRow[j] = j;
    }
  }
  for (let i = 1; i <= m; i += 1) {
    const row = dp[i];
    const prevRow = dp[i - 1];
    if (!row || !prevRow) {
      continue;
    }
    for (let j = 1; j <= n; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      row[j] = Math.min(
        (prevRow[j] ?? 0) + 1,
        (row[j - 1] ?? 0) + 1,
        (prevRow[j - 1] ?? 0) + cost,
      );
    }
  }
  return dp[m]?.[n] ?? Math.max(m, n);
}

export function suggestSlashCommand(unknownCommand: string): string | null {
  const lower = unknownCommand.toLowerCase();
  const directAlias = COMMAND_ALIASES[lower];
  if (directAlias) {
    return directAlias;
  }

  let best: string | null = null;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const candidate of KNOWN_COMMANDS) {
    const dist = levenshteinDistance(lower, candidate);
    if (dist < bestDistance) {
      bestDistance = dist;
      best = candidate;
    }
  }
  return bestDistance <= 3 ? best : null;
}

export function parseSlashCommand(rawInput: string): ParsedSlashCommand | null {
  const trimmed = rawInput.trim();
  if (!trimmed.startsWith('/')) {
    return null;
  }

  const firstWhitespace = trimmed.search(/\s/);
  const head = firstWhitespace === -1 ? trimmed : trimmed.slice(0, firstWhitespace);
  const rest = firstWhitespace === -1 ? '' : trimmed.slice(firstWhitespace).trim();

  // Se o primeiro token contém outra barra interna (ex.: /workspace/projeto/docs), é um caminho literal, não comando slash
  if (head.length > 1 && head.indexOf('/', 1) !== -1) {
    return null;
  }

  const lowerHead = head.toLowerCase();
  if (lowerHead === '/' || lowerHead === '/?' || lowerHead === '/help' || lowerHead === '/ajuda') {
    return { kind: 'help' };
  }
  if (lowerHead === '/add-dir') {
    return { kind: 'add-dir', path: rest };
  }
  if (lowerHead === '/dirs') {
    return { kind: 'dirs' };
  }
  if (lowerHead === '/rm-dir') {
    return { kind: 'rm-dir', target: rest };
  }

  return {
    kind: 'unknown',
    command: head,
    suggestion: suggestSlashCommand(lowerHead),
  };
}

export function formatSlashHelpMessage(locale: Locale): string {
  if (locale === 'en') {
    return [
      'Available local commands (instant, no AI tokens used):',
      '- `/add-dir <folder-path>` — connect a read-only local folder (blocks `.env`, keys, and binaries)',
      '- `/dirs` — list connected read-only reference folders',
      '- `/rm-dir <name>` — disconnect a reference folder',
      '- `/help` (or `/?`) — show this command reference',
    ].join('\n');
  }
  return [
    'Comandos locais disponíveis (instantâneos, sem consumir chamada à IA):',
    '- `/add-dir <caminho-da-pasta>` — conecta uma pasta local somente-leitura (bloqueia `.env`, chaves e binários)',
    '- `/dirs` — lista as pastas de referência conectadas',
    '- `/rm-dir <nome>` — desconecta uma pasta de referência',
    '- `/help` (ou `/?`) — mostra esta lista de comandos',
  ].join('\n');
}

export function formatUnknownSlashCommandMessage(
  command: string,
  suggestion: string | null,
  locale: Locale,
): string {
  if (locale === 'en') {
    const hint = suggestion ? ` Did you mean \`${suggestion}\`?` : '';
    return `Unknown command \`${command}\`.${hint} Type \`/help\` to see available local commands (no AI call was made).`;
  }
  const hint = suggestion ? ` Você quis dizer \`${suggestion}\`?` : '';
  return `Comando desconhecido \`${command}\`.${hint} Digite \`/help\` para ver os comandos locais disponíveis (nenhuma chamada à IA foi feita).`;
}
