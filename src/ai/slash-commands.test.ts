import { describe, expect, it } from 'vitest';
import {
  formatSlashHelpMessage,
  formatUnknownSlashCommandMessage,
  parseSlashCommand,
} from './slash-commands.js';

describe('Comandos slash locais da barra de IA (Spec 03 §2.3)', () => {
  it('interpreta /add-dir, /dirs, /rm-dir e /help (e aliases /ajuda, /?, /)', () => {
    expect(parseSlashCommand('/add-dir ~/projetos/demo')).toEqual({
      kind: 'add-dir',
      path: '~/projetos/demo',
    });
    expect(parseSlashCommand('  /dirs  ')).toEqual({ kind: 'dirs' });
    expect(parseSlashCommand('/rm-dir demo')).toEqual({
      kind: 'rm-dir',
      target: 'demo',
    });
    expect(parseSlashCommand('/help')).toEqual({ kind: 'help' });
    expect(parseSlashCommand('/ajuda')).toEqual({ kind: 'help' });
    expect(parseSlashCommand('/?')).toEqual({ kind: 'help' });
    expect(parseSlashCommand('/')).toEqual({ kind: 'help' });
  });

  it('intercepta erros de digitação e sugere o comando mais próximo sem gastar IA', () => {
    expect(parseSlashCommand('/addir ~/projetos/demo')).toEqual({
      kind: 'unknown',
      command: '/addir',
      suggestion: '/add-dir',
    });
    expect(parseSlashCommand('/add_dir ~/projetos/demo')).toEqual({
      kind: 'unknown',
      command: '/add_dir',
      suggestion: '/add-dir',
    });
    expect(parseSlashCommand('/dir')).toEqual({
      kind: 'unknown',
      command: '/dir',
      suggestion: '/dirs',
    });
    expect(parseSlashCommand('/rmdir demo')).toEqual({
      kind: 'unknown',
      command: '/rmdir',
      suggestion: '/rm-dir',
    });
    expect(parseSlashCommand('/comando-inexistente-total')).toEqual({
      kind: 'unknown',
      command: '/comando-inexistente-total',
      suggestion: null,
    });
  });

  it('não intercepta mensagens comuns nem caminhos absolutos com subpastas', () => {
    expect(parseSlashCommand('Crie 5 slides sobre arquitetura')).toBeNull();
    expect(parseSlashCommand('/workspace/projeto/docs resuma este diretório')).toBeNull();
    expect(parseSlashCommand('/api/v1/decks explique este endpoint')).toBeNull();
  });

  it('formata mensagens de ajuda e erro em PT e EN', () => {
    const helpPt = formatSlashHelpMessage('pt');
    expect(helpPt).toContain('/add-dir');
    expect(helpPt).toContain('/help');

    const helpEn = formatSlashHelpMessage('en');
    expect(helpEn).toContain('/add-dir');
    expect(helpEn).toContain('no AI tokens used');

    const errPt = formatUnknownSlashCommandMessage('/addir', '/add-dir', 'pt');
    expect(errPt).toContain('/addir');
    expect(errPt).toContain('/add-dir');
    expect(errPt).toContain('/help');

    const errEn = formatUnknownSlashCommandMessage('/xyz', null, 'en');
    expect(errEn).toContain('Unknown command `/xyz`');
    expect(errEn).toContain('/help');
  });
});
