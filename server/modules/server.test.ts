import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { createSimpleDeckServer } from '../app.js';
import { buildSessionCookie, generatePkcePair, InMemorySessionStore } from './auth/oauth.js';
import { parseServerConfig } from './core/config.js';
import type { StructuredLogEntry } from './core/http.js';

describe('Backend Modular — Observabilidade, Segurança, Auth PKCE e Library (Spec 05 / 06)', () => {
  const servers: Array<ReturnType<typeof createSimpleDeckServer>> = [];

  afterEach(async () => {
    for (const s of servers.splice(0)) {
      await new Promise<void>((resolve) => s.close(() => resolve()));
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
});
