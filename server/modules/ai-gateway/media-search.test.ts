import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { createSimpleDeckServer } from '../../app.js';
import { MemoryAssetStore } from '../assets/store.js';
import { parseServerConfig } from '../core/config.js';
import { isAllowedRemoteImageUrl, LocalMediaGateway } from './media-search.js';
import { executeToolCall } from './tools.js';

const MINIMAL_PNG = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
]);

describe('Media Search & Local Assets Store (Spec 03 §2.3 / Anti-SSRF)', () => {
  const servers: Array<ReturnType<typeof createSimpleDeckServer>> = [];

  afterEach(async () => {
    for (const s of servers.splice(0)) {
      await new Promise<void>((resolve) => s.close(() => resolve()));
    }
  });

  it('impõe allowlist estrita anti-SSRF para URLs de imagens remotas', () => {
    expect(
      isAllowedRemoteImageUrl('https://upload.wikimedia.org/wikipedia/commons/a/ab/Maracana.jpg'),
    ).toBe(true);
    expect(isAllowedRemoteImageUrl('https://images.unsplash.com/photo-123')).toBe(true);
    expect(isAllowedRemoteImageUrl('http://upload.wikimedia.org/a.jpg')).toBe(false);
    expect(isAllowedRemoteImageUrl('https://127.0.0.1/secret.png')).toBe(false);
    expect(isAllowedRemoteImageUrl('https://169.254.169.254/latest/meta-data/')).toBe(false);
    expect(isAllowedRemoteImageUrl('https://evil.example/payload.png')).toBe(false);
    expect(isAllowedRemoteImageUrl('https://user:pass@upload.wikimedia.org/a.png')).toBe(false);
  });

  it('busca imagens na Wikimedia Commons (mockado), baixa com magic bytes e expõe via ferramentas do Harness', async () => {
    const assetStore = new MemoryAssetStore();
    const mockFetch: typeof fetch = async (input) => {
      const url = String(input);
      if (url.startsWith('https://commons.wikimedia.org/w/api.php')) {
        return new Response(
          JSON.stringify({
            query: {
              pages: {
                '101': {
                  title: 'File:Maracana Stadium Rio.png',
                  imageinfo: [
                    {
                      url: 'https://upload.wikimedia.org/wikipedia/commons/m/maracana.png',
                      thumburl:
                        'https://upload.wikimedia.org/wikipedia/commons/thumb/maracana-1280.png?utm_source=commons.wikimedia.org&utm_campaign=imageinfo',
                      width: 1920,
                      height: 1080,
                      size: 800_000,
                      mime: 'image/png',
                      extmetadata: {
                        LicenseShortName: { value: 'CC BY-SA 4.0' },
                        Artist: { value: '<a href="#">Autor Demo</a>' },
                      },
                    },
                  ],
                },
                '103': {
                  title: 'File:HugeOriginal.jpg',
                  imageinfo: [
                    {
                      url: 'https://upload.wikimedia.org/wikipedia/commons/h/huge.jpg',
                      thumburl:
                        'https://upload.wikimedia.org/wikipedia/commons/h/huge.jpg?utm_content=thumbnail_unscaled',
                      width: 4000,
                      height: 3000,
                      size: 12_000_000,
                      mime: 'image/jpeg',
                    },
                  ],
                },
                '102': {
                  title: 'File:TinyIcon.png',
                  imageinfo: [
                    {
                      url: 'https://upload.wikimedia.org/wikipedia/commons/t/tiny.png',
                      width: 100,
                      height: 100,
                      mime: 'image/png',
                    },
                  ],
                },
              },
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url === 'https://upload.wikimedia.org/wikipedia/commons/thumb/maracana-1280.png') {
        return new Response(MINIMAL_PNG, {
          status: 200,
          headers: { 'Content-Type': 'image/png' },
        });
      }
      if (url === 'https://upload.wikimedia.org/wikipedia/commons/redirect-evil.png') {
        return new Response(null, {
          status: 302,
          headers: { location: 'https://127.0.0.1/internal.png' },
        });
      }
      return new Response('not found', { status: 404 });
    };

    const mediaGateway = new LocalMediaGateway({ assetStore, fetchImpl: mockFetch });
    const ctx = {
      currentDeckName: 'demo.mdx',
      currentDeckMdx: '',
      activeSlideIndex: 0,
      layoutSources: {},
      workspaceDecks: {},
      mediaGateway,
    };

    // 1. Busca via ferramenta
    const searchRes = await executeToolCall(
      'buscar_imagens',
      { query: 'Maracana stadium Brazil', limit: 3 },
      ctx,
    );
    expect(searchRes.ok).toBe(true);
    const parsedSearch = JSON.parse(searchRes.outputJson) as {
      count: number;
      candidates: Array<{ downloadUrl: string; author: string; license: string }>;
    };
    expect(parsedSearch.count).toBe(1);
    expect(parsedSearch.candidates[0]?.author).toBe('Autor Demo');
    expect(parsedSearch.candidates[0]?.license).toBe('CC BY-SA 4.0');

    // 2. Download validado por magic bytes via ferramenta
    const dlRes = await executeToolCall(
      'baixar_imagem_asset',
      {
        url: parsedSearch.candidates[0]!.downloadUrl,
        fileName: 'selecao-maracana.png',
      },
      ctx,
    );
    expect(dlRes.ok).toBe(true);
    const parsedDl = JSON.parse(dlRes.outputJson) as { assetPath: string; publicUrl: string };
    expect(parsedDl.assetPath).toBe('assets/selecao-maracana.png');
    expect(parsedDl.publicUrl).toBe('/api/assets/selecao-maracana.png');
    expect(assetStore.read('selecao-maracana.png')?.mime).toBe('image/png');

    // 3. Bloqueio de redirecionamento SSRF
    const ssrfRes = await executeToolCall(
      'baixar_imagem_asset',
      {
        url: 'https://upload.wikimedia.org/wikipedia/commons/redirect-evil.png',
        fileName: 'hack.png',
      },
      ctx,
    );
    expect(ssrfRes.ok).toBe(false);
    expect(ssrfRes.outputJson).toContain('Redirecionamento bloqueado');

    // 4. Sem mediaGateway (modo VPS), ferramentas são bloqueadas
    const vpsSearch = await executeToolCall(
      'buscar_imagens',
      { query: 'Maracana' },
      { ...ctx, mediaGateway: undefined },
    );
    expect(vpsSearch.ok).toBe(false);

    // 5. Retry automático 1x após HTTP 429 (rate limit temporário da Wikimedia)
    let retryCalls = 0;
    const retryGateway = new LocalMediaGateway({
      assetStore: new MemoryAssetStore(),
      fetchImpl: async () => {
        retryCalls += 1;
        if (retryCalls === 1) {
          return new Response('rate limited', { status: 429 });
        }
        return new Response(MINIMAL_PNG, {
          status: 200,
          headers: { 'Content-Type': 'image/png' },
        });
      },
      politeDelayMs: 0,
      retryDelayMs: 0,
    });
    const retried = await retryGateway.downloadToAsset(
      'https://upload.wikimedia.org/wikipedia/commons/a/a1/retry-ok.png',
      'retry-ok.png',
    );
    expect(retried.ok).toBe(true);
    expect(retryCalls).toBe(2);
  });

  it('expõe upload, listagem e download seguro em /api/assets e rejeita payloads inválidos com 415', async () => {
    const config = parseServerConfig({
      APP_MODE: 'local',
      AI_HISTORY_DB_PATH: ':memory:',
      ASSETS_DIR: ':memory:',
    });
    const server = createSimpleDeckServer({ config, logSink: () => {} });
    servers.push(server);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const addr = server.address() as AddressInfo;
    const baseUrl = `http://127.0.0.1:${addr.port}`;

    const badRes = await fetch(`${baseUrl}/api/assets/upload?name=falso.png`, {
      method: 'POST',
      body: 'texto-que-nao-e-png',
    });
    expect(badRes.status).toBe(415);

    const okRes = await fetch(`${baseUrl}/api/assets/upload?name=Estadio Capa.png`, {
      method: 'POST',
      body: MINIMAL_PNG,
    });
    expect(okRes.status).toBe(201);
    const uploaded = (await okRes.json()) as { fileName: string; assetPath: string; publicUrl: string };
    expect(uploaded.fileName).toBe('estadio-capa.png');
    expect(uploaded.assetPath).toBe('assets/estadio-capa.png');

    const listRes = await fetch(`${baseUrl}/api/assets`);
    expect(listRes.status).toBe(200);
    const listed = (await listRes.json()) as { assets: Array<{ fileName: string }> };
    expect(listed.assets.map((a) => a.fileName)).toContain('estadio-capa.png');

    const getRes = await fetch(`${baseUrl}${uploaded.publicUrl}`);
    expect(getRes.status).toBe(200);
    expect(getRes.headers.get('content-type')).toBe('image/png');
    expect(new Uint8Array(await getRes.arrayBuffer())).toEqual(MINIMAL_PNG);
  });
});
