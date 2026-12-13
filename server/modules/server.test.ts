import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { BUILTIN_LAYOUT_SOURCES } from '../../src/domain/index.js';
import { createSimpleDeckServer } from '../app.js';
import { buildSessionCookie, generatePkcePair, InMemorySessionStore } from './auth/oauth.js';
import { parseServerConfig } from './core/config.js';
import type { StructuredLogEntry } from './core/http.js';

describe('Backend Modular — Observabilidade, Segurança, Auth PKCE e Library (Spec 05 / 06)', () => {
  const servers: Array<ReturnType<typeof createSimpleDeckServer>> = [];
  const tempDirs: string[] = [];

  afterEach(async () => {
    for (const s of servers.splice(0)) {
      await new Promise<void>((resolve) => s.close(() => resolve()));
    }
    for (const dir of tempDirs.splice(0)) {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  async function startLocalServer(
    logs: StructuredLogEntry[],
    readinessCheck: () => Promise<boolean> = async () => true,
  ): Promise<string> {
    const config = parseServerConfig({
      APP_MODE: 'local',
      AI_HISTORY_DB_PATH: ':memory:',
      ASSETS_DIR: ':memory:',
    });
    const server = createSimpleDeckServer({
      config,
      logSink: (entry) => logs.push(entry),
      readinessCheck,
    });
    servers.push(server);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const addr = server.address() as AddressInfo;
    return `http://127.0.0.1:${addr.port}`;
  }

  it('expõe /healthz, /readyz, /metrics e headers de segurança + log JSON estruturado', async () => {
    const logs: StructuredLogEntry[] = [];
    const baseUrl = await startLocalServer(logs);

    const health = await fetch(`${baseUrl}/healthz`);
    expect(health.status).toBe(200);
    expect(health.headers.get('x-content-type-options')).toBe('nosniff');
    expect(health.headers.get('x-frame-options')).toBe('DENY');
    expect(health.headers.get('content-security-policy')).toContain("default-src 'self'");
    expect(health.headers.get('x-request-id')).toBeTruthy();

    const ready = await fetch(`${baseUrl}/readyz`);
    expect(ready.status).toBe(200);

    const metrics = await fetch(`${baseUrl}/metrics`);
    expect(metrics.status).toBe(200);
    const metricsBody = await metrics.text();
    expect(metricsBody).toContain('simpledeck_http_requests_total');

    expect(logs.length).toBeGreaterThanOrEqual(2);
    expect(logs[0]).toMatchObject({
      method: 'GET',
      path: '/healthz',
      status: 200,
      mode: 'local',
    });
  });

  it('retorna 503 em /readyz quando a checagem de banco falha', async () => {
    const baseUrl = await startLocalServer([], async () => false);
    const ready = await fetch(`${baseUrl}/readyz`);
    expect(ready.status).toBe(503);
  });

  it('aplica concorrência otimista (409 Conflict) na biblioteca e valida magic bytes no upload', async () => {
    const baseUrl = await startLocalServer([]);

    const createRes = await fetch(`${baseUrl}/api/library/decks`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Deck Otimista',
        mdxContent: '# v1',
      }),
    });
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as { deck: { id: string; revision: number } };
    expect(created.deck.revision).toBe(1);

    const okUpdate = await fetch(`${baseUrl}/api/library/decks/${created.deck.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ expectedRevision: 1, mdxContent: '# v2' }),
    });
    expect(okUpdate.status).toBe(200);

    // Tentativa com revisão antiga 1 deve retornar 409 Conflict
    const conflict = await fetch(`${baseUrl}/api/library/decks/${created.deck.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ expectedRevision: 1, mdxContent: '# sobrescrita' }),
    });
    expect(conflict.status).toBe(409);

    // Upload de arquivo malicioso renomeado para .png deve ser rejeitado (415)
    const badAsset = await fetch(`${baseUrl}/api/assets/validate`, {
      method: 'POST',
      body: '<html><script>alert(1)</script></html>',
    });
    expect(badAsset.status).toBe(415);
  });

  it('gera par PKCE S256, cookies HttpOnly+SameSite+Secure e rotaciona sessão no login', () => {
    const pkce = generatePkcePair();
    expect(pkce.method).toBe('S256');
    expect(pkce.codeVerifier.length).toBeGreaterThanOrEqual(40);
    expect(pkce.codeChallenge).not.toBe(pkce.codeVerifier);

    const cookie = buildSessionCookie('sid-123', { secure: true, maxAgeSeconds: 3600 });
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('SameSite=Lax');
    expect(cookie).toContain('Secure');

    const store = new InMemorySessionStore();
    const s1 = store.create({ id: 'u1', displayName: 'Demo', email: null });
    const s2 = store.rotate(s1.id, s1.user);
    expect(s2.id).not.toBe(s1.id);
    expect(store.get(s1.id)).toBeNull();
    expect(store.get(s2.id)?.user.id).toBe('u1');
  });

  it('expõe GET/PUT /api/workspace gravando arquivos reais + SQLite no modo local e bloqueando escrita (403) na VPS', async () => {
    const tempRoot = mkdtempSync(join(tmpdir(), 'sd-server-workspace-'));
    tempDirs.push(tempRoot);
    const workspaceDir = join(tempRoot, 'workspace');
    const stateDbPath = join(tempRoot, 'workspace-state.sqlite');

    const localConfig = parseServerConfig({
      APP_MODE: 'local',
      AI_HISTORY_DB_PATH: ':memory:',
      ASSETS_DIR: ':memory:',
      SIMPLEDECKS_WORKSPACE_DIR: workspaceDir,
      SIMPLEDECKS_STATE_DB_PATH: stateDbPath,
    });
    const localServer = createSimpleDeckServer({ config: localConfig, logSink: () => undefined });
    servers.push(localServer);
    await new Promise<void>((resolve) => localServer.listen(0, '127.0.0.1', () => resolve()));
    const localUrl = `http://127.0.0.1:${(localServer.address() as AddressInfo).port}`;

    // Boot inicial sem dados no disco
    const initialRes = await fetch(`${localUrl}/api/workspace`);
    expect(initialRes.status).toBe(200);
    const initialBody = (await initialRes.json()) as {
      mode: string;
      initialized: boolean;
      snapshot: unknown;
    };
    expect(initialBody.mode).toBe('filesystem+sqlite');
    expect(initialBody.initialized).toBe(false);
    expect(initialBody.snapshot).toBeNull();

    // Salva workspace via PUT /api/workspace
    const putRes = await fetch(`${localUrl}/api/workspace`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        schemaVersion: 1,
        catalogVersion: 3,
        locale: 'pt',
        editorOpen: false,
        deckFolders: [
          { id: 'proj-demo', name: 'demo', pinned: true, expanded: true, files: ['oi.mdx'] },
        ],
        layoutFolders: [
          {
            id: 'layouts-simpledeck',
            name: 'Layouts SimpleDecks',
            pinned: true,
            expanded: true,
            files: Object.keys(BUILTIN_LAYOUT_SOURCES),
          },
        ],
        deckSources: {
          'demo/oi.mdx': '---\ntitle: Oi\n---\n\n# Olá SQLite + Disco\n',
        },
        layoutSources: { ...BUILTIN_LAYOUT_SOURCES },
        selectedDeck: 'demo/oi.mdx',
        selectedLayout: 'default.mdl',
      }),
    });
    expect(putRes.status).toBe(200);
    expect(existsSync(join(workspaceDir, 'demo', 'oi.mdx'))).toBe(true);
    expect(readFileSync(join(workspaceDir, 'demo', 'oi.mdx'), 'utf8')).toContain(
      '# Olá SQLite + Disco',
    );

    // Lê de volta via GET /api/workspace
    const loadedRes = await fetch(`${localUrl}/api/workspace`);
    const loadedBody = (await loadedRes.json()) as {
      initialized: boolean;
      workspaceDir: string;
      snapshot: { deckSources: Record<string, string> };
    };
    expect(loadedBody.initialized).toBe(true);
    expect(loadedBody.workspaceDir).toBe(workspaceDir);
    expect(loadedBody.snapshot.deckSources['demo/oi.mdx']).toContain('# Olá SQLite + Disco');

    // Troca de pasta ao vivo via POST /api/workspace/location com cópia
    const nextWorkspaceDir = join(tempRoot, 'workspace-novo');
    const switchRes = await fetch(`${localUrl}/api/workspace/location`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path: nextWorkspaceDir, copyCurrent: true }),
    });
    expect(switchRes.status).toBe(200);
    const switchBody = (await switchRes.json()) as {
      ok: boolean;
      workspaceDir: string;
      copiedFiles: number;
    };
    expect(switchBody.ok).toBe(true);
    expect(switchBody.workspaceDir).toBe(nextWorkspaceDir);
    expect(switchBody.copiedFiles).toBe(1);
    expect(existsSync(join(nextWorkspaceDir, 'demo', 'oi.mdx'))).toBe(true);

    // Tentativa de apontar para diretório de sistema bloqueado retorna 400
    const badSwitch = await fetch(`${localUrl}/api/workspace/location`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path: '/etc' }),
    });
    expect(badSwitch.status).toBe(400);

    // Modo VPS: leitura retorna browser-only, PUT e POST /location bloqueiam com 403
    const vpsConfig = parseServerConfig({
      APP_MODE: 'vps',
      SESSION_SECRET: 's'.repeat(40),
      GOOGLE_CLIENT_ID: 'demo-client',
      GOOGLE_CLIENT_SECRET: 'demo-secret',
      GOOGLE_REDIRECT_URI: 'https://demo.exemplo/cb',
      DATABASE_AUTH_URL: 'postgresql://a:b@127.0.0.1:5432/db',
      DATABASE_LIBRARY_URL: 'postgresql://a:b@127.0.0.1:5432/db',
      AI_HISTORY_DB_PATH: ':memory:',
      ASSETS_DIR: ':memory:',
    });
    const vpsServer = createSimpleDeckServer({ config: vpsConfig, logSink: () => undefined });
    servers.push(vpsServer);
    await new Promise<void>((resolve) => vpsServer.listen(0, '127.0.0.1', () => resolve()));
    const vpsUrl = `http://127.0.0.1:${(vpsServer.address() as AddressInfo).port}`;

    const vpsGet = await fetch(`${vpsUrl}/api/workspace`);
    expect(vpsGet.status).toBe(200);
    const vpsGetBody = (await vpsGet.json()) as { mode: string };
    expect(vpsGetBody.mode).toBe('browser-only');

    const vpsPut = await fetch(`${vpsUrl}/api/workspace`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ schemaVersion: 1 }),
    });
    expect(vpsPut.status).toBe(403);

    const vpsSwitch = await fetch(`${vpsUrl}/api/workspace/location`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path: nextWorkspaceDir }),
    });
    expect(vpsSwitch.status).toBe(403);
  });
});
