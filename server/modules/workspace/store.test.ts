import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { BUILTIN_LAYOUT_SOURCES } from '../../../src/domain/index.js';
import {
  createEmptyProjectFolder,
  moveDeckToFolder,
  type WorkspaceSnapshot,
} from '../../../src/storage/workspace-ops.js';
import {
  LAYOUT_LIBRARY_FOLDER_ID,
  LocalWorkspaceManager,
  LocalWorkspaceStore,
  validateWorkspaceDirectoryPath,
  WORKSPACE_STATE_FILENAME,
  WORKSPACE_STATE_SUBDIR,
  WorkspaceValidationError,
} from './store.js';

const tempDirs: string[] = [];

function createTempEnv(): { workspaceDir: string; stateDbPath: string } {
  const root = mkdtempSync(join(tmpdir(), 'sd-workspace-store-'));
  tempDirs.push(root);
  return {
    workspaceDir: join(root, 'workspace'),
    stateDbPath: join(root, 'workspace-state.sqlite'),
  };
}

function makeSampleSnapshot(): WorkspaceSnapshot {
  const customMdl = `[ t | t ]\n[ a | b ]\n\ndefault.bgcolor="#102030"\n`;
  return {
    schemaVersion: 1,
    catalogVersion: 3,
    locale: 'pt',
    editorOpen: true,
    deckFolders: [
      {
        id: 'proj-alpha',
        name: 'projeto-alpha',
        pinned: true,
        expanded: true,
        files: ['visao.mdx'],
      },
    ],
    layoutFolders: [
      {
        id: LAYOUT_LIBRARY_FOLDER_ID,
        name: 'Layouts SimpleDecks',
        pinned: true,
        expanded: true,
        files: Object.keys(BUILTIN_LAYOUT_SOURCES),
      },
      {
        id: 'layout-proj-alpha',
        name: 'projeto-alpha',
        expanded: true,
        files: ['grade-alpha.mdl'],
      },
    ],
    deckSources: {
      'projeto-alpha/visao.mdx': '---\ntitle: Visão Alpha\n---\n\n:: t\n# Olá Disco\n',
    },
    layoutSources: {
      ...BUILTIN_LAYOUT_SOURCES,
      'grade-alpha.mdl': customMdl,
    },
    selectedDeck: 'projeto-alpha/visao.mdx',
    selectedLayout: 'grade-alpha.mdl',
    trash: [
      {
        id: 'trash-1',
        kind: 'deck',
        deletedAt: '2026-12-13T12:00:00.000Z',
        folderId: 'proj-alpha',
        folderName: 'projeto-alpha',
        fileName: 'rascunho.mdx',
        deckKey: 'projeto-alpha/rascunho.mdx',
        mdxContent: '# Rascunho antigo\n',
      },
    ],
  };
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('LocalWorkspaceStore (Modelo 3: Pasta Real + SQLite)', () => {
  it('inicia vazio (initialized: false) quando disco e SQLite ainda não possuem dados', () => {
    const env = createTempEnv();
    const store = new LocalWorkspaceStore(env);
    try {
      const loaded = store.load();
      expect(loaded.initialized).toBe(false);
      expect(loaded.snapshot).toBeNull();
    } finally {
      store.close();
    }
  });

  it('grava .mdx e .mdl customizados como arquivos reais no disco, persiste Lixeira no SQLite (0600) e não duplica built-ins', () => {
    const env = createTempEnv();
    const store = new LocalWorkspaceStore(env);
    const snapshot = makeSampleSnapshot();

    try {
      const saved = store.save(snapshot);
      expect(saved.stats.deckCount).toBe(1);
      expect(saved.stats.customLayoutCount).toBe(1);
      expect(saved.stats.trashCount).toBe(1);

      // Verifica arquivos reais gravados na pasta do usuário
      const mdxPath = join(env.workspaceDir, 'projeto-alpha', 'visao.mdx');
      const customMdlPath = join(env.workspaceDir, 'projeto-alpha', 'layouts', 'grade-alpha.mdl');
      expect(existsSync(mdxPath)).toBe(true);
      expect(existsSync(customMdlPath)).toBe(true);
      expect(readFileSync(mdxPath, 'utf8')).toContain('# Olá Disco');
      expect(readFileSync(customMdlPath, 'utf8')).toContain('#102030');

      // Built-ins inalterados não devem poluir o disco
      expect(existsSync(join(env.workspaceDir, '_layouts', 'capa.mdl'))).toBe(false);

      // Permissão restrita 0600 no banco SQLite
      const dbMode = statSync(env.stateDbPath).mode & 0o777;
      expect(dbMode).toBe(0o600);
    } finally {
      store.close();
    }

    // Reabre em nova instância (simulando reinício do servidor ou outro navegador)
    const reopened = new LocalWorkspaceStore(env);
    try {
      const loaded = reopened.load();
      expect(loaded.initialized).toBe(true);
      expect(loaded.snapshot?.selectedDeck).toBe('projeto-alpha/visao.mdx');
      expect(loaded.snapshot?.deckSources['projeto-alpha/visao.mdx']).toContain('# Olá Disco');
      expect(loaded.snapshot?.layoutSources['grade-alpha.mdl']).toContain('#102030');
      expect(loaded.snapshot?.layoutSources['capa.mdl']).toBe(BUILTIN_LAYOUT_SOURCES['capa.mdl']);
      expect(loaded.snapshot?.trash).toHaveLength(1);
      expect(loaded.snapshot?.trash?.[0]?.id).toBe('trash-1');
    } finally {
      reopened.close();
    }
  });

  it('reflete edições externas feitas direto no disco e descobre novos arquivos .mdx/.mdl sem apagar arquivos não gerenciados', () => {
    const env = createTempEnv();
    const store = new LocalWorkspaceStore(env);
    try {
      store.save(makeSampleSnapshot());

      // Arquivo não gerenciado (ex.: README ou .git) deve permanecer intocado
      const readmePath = join(env.workspaceDir, 'projeto-alpha', 'README.md');
      writeFileSync(readmePath, '# Notas externas\n', 'utf8');

      // Edição externa direta em .mdx existente (ex.: agente de IA de terminal / Vim / Git pull)
      writeFileSync(
        join(env.workspaceDir, 'projeto-alpha', 'visao.mdx'),
        '---\ntitle: Editado no Terminal\n---\n\n:: t\n# Novo Conteúdo\n',
        'utf8',
      );

      // Nova pasta + novo deck criado externamente no disco
      mkdirSync(join(env.workspaceDir, 'projeto-beta', 'layouts'), { recursive: true });
      writeFileSync(
        join(env.workspaceDir, 'projeto-beta', 'pitch.mdx'),
        '---\ntitle: Pitch Beta\n---\n\n# Pitch\n',
        'utf8',
      );
      writeFileSync(
        join(env.workspaceDir, 'projeto-beta', 'layouts', 'beta.mdl'),
        '[ t ]\n[ a ]\n',
        'utf8',
      );

      const loaded = store.load();
      expect(loaded.snapshot?.deckSources['projeto-alpha/visao.mdx']).toContain('# Novo Conteúdo');
      expect(loaded.snapshot?.deckSources['projeto-beta/pitch.mdx']).toContain('# Pitch');
      expect(loaded.snapshot?.layoutSources['beta.mdl']).toBe('[ t ]\n[ a ]\n');
      expect(loaded.snapshot?.deckFolders.some((f) => f.name === 'projeto-beta')).toBe(true);

      // Remover visao.mdx do snapshot não apaga o README.md externo
      const withoutVisao: WorkspaceSnapshot = {
        ...loaded.snapshot!,
        deckSources: {
          'projeto-beta/pitch.mdx': loaded.snapshot!.deckSources['projeto-beta/pitch.mdx']!,
        },
      };
      store.save(withoutVisao);
      expect(existsSync(join(env.workspaceDir, 'projeto-alpha', 'visao.mdx'))).toBe(false);
      expect(existsSync(readmePath)).toBe(true);
    } finally {
      store.close();
    }
  });

  it('bloqueia tentativas de path traversal em chaves de deck ou layout', () => {
    const env = createTempEnv();
    const store = new LocalWorkspaceStore(env);
    try {
      const badDeck = {
        ...makeSampleSnapshot(),
        deckSources: {
          '../escape/malicioso.mdx': '# hack',
        },
      };
      expect(() => store.save(badDeck)).toThrow(WorkspaceValidationError);

      const badLayout = {
        ...makeSampleSnapshot(),
        layoutSources: {
          ...BUILTIN_LAYOUT_SOURCES,
          '../../etc.mdl': '[ t ]',
        },
      };
      expect(() => store.save(badLayout)).toThrow(WorkspaceValidationError);
    } finally {
      store.close();
    }
  });

  it('usa <pasta>/.simpledecks/state.sqlite por padrão e suporta troca ao vivo com cópia opcional e persistência em config (0600)', () => {
    const root = mkdtempSync(join(tmpdir(), 'sd-workspace-mgr-'));
    tempDirs.push(root);
    const dirA = join(root, 'cofre-a');
    const dirB = join(root, 'cofre-b');
    const configPath = join(root, 'workspace-config.json');

    // Pré-cria um arquivo em dirB para garantir que copyCurrent não sobrescreva existente
    mkdirSync(join(dirB, 'projeto-alpha'), { recursive: true });
    writeFileSync(join(dirB, 'projeto-alpha', 'existente.mdx'), '# Já estava aqui\n', 'utf8');

    const manager = new LocalWorkspaceManager({
      defaultWorkspaceDir: dirA,
      configFilePath: configPath,
    });
    try {
      manager.save(makeSampleSnapshot());
      const expectedDbA = join(dirA, WORKSPACE_STATE_SUBDIR, WORKSPACE_STATE_FILENAME);
      expect(existsSync(expectedDbA)).toBe(true);

      const switched = manager.switchLocation(dirB, { copyCurrent: true });
      expect(switched.workspaceDir).toBe(dirB);
      expect(switched.copiedFiles).toBe(2); // visao.mdx + grade-alpha.mdl
      expect(existsSync(join(dirB, 'projeto-alpha', 'visao.mdx'))).toBe(true);
      expect(existsSync(join(dirB, 'projeto-alpha', 'layouts', 'grade-alpha.mdl'))).toBe(true);
      expect(readFileSync(join(dirB, 'projeto-alpha', 'existente.mdx'), 'utf8')).toContain(
        '# Já estava aqui',
      );
      expect(existsSync(join(dirB, WORKSPACE_STATE_SUBDIR, WORKSPACE_STATE_FILENAME))).toBe(true);
      expect(statSync(configPath).mode & 0o777).toBe(0o600);
    } finally {
      manager.close();
    }

    // Reabre o manager sem informar dirB -> deve restaurar automaticamente a pasta salva em configPath
    const restarted = new LocalWorkspaceManager({
      defaultWorkspaceDir: dirA,
      configFilePath: configPath,
    });
    try {
      expect(restarted.getWorkspaceDir()).toBe(dirB);
      const loaded = restarted.load();
      expect(loaded.snapshot?.deckSources['projeto-alpha/visao.mdx']).toContain('# Olá Disco');
      expect(loaded.snapshot?.deckSources['projeto-alpha/existente.mdx']).toContain('# Já estava aqui');
    } finally {
      restarted.close();
    }
  });

  it('bloqueia raízes perigosas do sistema ou pastas sensíveis como pasta de trabalho', () => {
    expect(() => validateWorkspaceDirectoryPath('/')).toThrow(WorkspaceValidationError);
    expect(() => validateWorkspaceDirectoryPath('/etc')).toThrow(WorkspaceValidationError);
    expect(() => validateWorkspaceDirectoryPath('/etc/nginx')).toThrow(WorkspaceValidationError);
    expect(() => validateWorkspaceDirectoryPath(homedir())).toThrow(WorkspaceValidationError);
    expect(() => validateWorkspaceDirectoryPath('~')).toThrow(WorkspaceValidationError);
    expect(() => validateWorkspaceDirectoryPath('~/.ssh')).toThrow(WorkspaceValidationError);
  });

  it('persiste no disco a criação de pasta vazia e a migração de .mdx levando layouts customizados para a pasta irmã layouts/', () => {
    const env = createTempEnv();
    const store = new LocalWorkspaceStore(env);
    try {
      const baseSnap = makeSampleSnapshot();
      let snap: WorkspaceSnapshot = {
        ...baseSnap,
        deckSources: {
          ...baseSnap.deckSources,
          'projeto-alpha/visao.mdx':
            '---\ntitle: Visão Alpha\ndefault_layout: grade-alpha.mdl\n---\n\n:: t\n# Olá Disco\n',
        },
      };
      const created = createEmptyProjectFolder(snap, 'cliente-novo');
      expect(created.ok).toBe(true);
      if (!created.ok) {
        throw new Error('Falha ao criar pasta vazia');
      }
      snap = created.snapshot;
      store.save(snap);

      // Pasta vazia sobrevive a reload
      const loadedWithEmpty = store.load();
      expect(loadedWithEmpty.snapshot?.deckFolders.some((f) => f.name === 'cliente-novo')).toBe(
        true,
      );

      // Migra projeto-alpha/visao.mdx (que usa grade-alpha.mdl exclusivo) para cliente-novo
      const moved = moveDeckToFolder(loadedWithEmpty.snapshot!, {
        deckKey: 'projeto-alpha/visao.mdx',
        destinationMode: 'existing',
        existingFolderId: created.folder.id,
      });
      expect(moved.ok).toBe(true);
      if (!moved.ok) {
        throw new Error('Falha ao migrar deck');
      }

      store.save(moved.snapshot);

      // Verifica arquivos reais no disco: novo local existe, antigo foi removido
      expect(existsSync(join(env.workspaceDir, 'cliente-novo', 'visao.mdx'))).toBe(true);
      expect(
        existsSync(join(env.workspaceDir, 'cliente-novo', 'layouts', 'grade-alpha.mdl')),
      ).toBe(true);
      expect(existsSync(join(env.workspaceDir, 'projeto-alpha', 'visao.mdx'))).toBe(false);
      expect(
        existsSync(join(env.workspaceDir, 'projeto-alpha', 'layouts', 'grade-alpha.mdl')),
      ).toBe(false);

      // Recarrega do zero e confirma integridade
      const reloaded = store.load();
      expect(reloaded.snapshot?.selectedDeck).toBe('cliente-novo/visao.mdx');
      expect(reloaded.snapshot?.deckSources['cliente-novo/visao.mdx']).toContain('# Olá Disco');
      expect(reloaded.snapshot?.layoutSources['grade-alpha.mdl']).toContain('[ t | t ]');
    } finally {
      store.close();
    }
  });
});
