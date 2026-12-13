import { MAX_ASSET_BYTES } from '../assets/magic-bytes.js';
import type { AssetStore, StoredAssetMeta } from '../assets/store.js';

export interface ImageSearchCandidate {
  readonly title: string;
  readonly downloadUrl: string;
  readonly width: number;
  readonly height: number;
  readonly mime: string;
  readonly license: string;
  readonly author: string;
  readonly source: 'wikimedia-commons';
}

export type DownloadAssetResult =
  | { readonly ok: true; readonly asset: StoredAssetMeta }
  | { readonly ok: false; readonly reason: string };

export interface AIMediaGateway {
  readonly enabled: boolean;
  searchImages(query: string, limit?: number): Promise<readonly ImageSearchCandidate[]>;
  downloadToAsset(url: string, fileName: string): Promise<DownloadAssetResult>;
  listAssets(): readonly StoredAssetMeta[];
}

const ALLOWED_IMAGE_HOSTS = new Set<string>([
  'upload.wikimedia.org',
  'images.unsplash.com',
  'images.pexels.com',
]);

const ALLOWED_SEARCH_MIMES = new Set<string>(['image/jpeg', 'image/png', 'image/webp']);
const MEDIA_TIMEOUT_MS = 15_000;
const USER_AGENT =
  'SimpleDeckWeb/1.0 (https://github.com/AkDev64/simpledeck-web; Local Slide Studio; MIT)';
const DEFAULT_POLITE_DELAY_MS = 350;
const DEFAULT_RETRY_AFTER_MS = 900;
const MAX_RETRY_AFTER_MS = 2_500;

function sleepMs(ms: number): Promise<void> {
  if (ms <= 0) {
    return Promise.resolve();
  }
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Guarda anti-SSRF estrita: permite apenas URLs HTTPS de domínios de imagens livres na allowlist,
 * sem credenciais embutidas, sem portas customizadas e sem IPs privados.
 */
export function isAllowedRemoteImageUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:') {
      return false;
    }
    if (parsed.username || parsed.password || parsed.port) {
      return false;
    }
    return ALLOWED_IMAGE_HOSTS.has(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}

function stripHtmlTags(raw: string | undefined): string {
  if (!raw) {
    return '';
  }
  return raw
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 140);
}

interface WikimediaQueryResponse {
  readonly query?: {
    readonly pages?: Readonly<
      Record<
        string,
        {
          readonly title?: string;
          readonly imageinfo?: ReadonlyArray<{
            readonly url?: string;
            readonly thumburl?: string;
            readonly width?: number;
            readonly height?: number;
            readonly size?: number;
            readonly mime?: string;
            readonly extmetadata?: Readonly<
              Record<string, { readonly value?: string }>
            >;
          }>;
        }
      >
    >;
  };
}

export class LocalMediaGateway implements AIMediaGateway {
  public readonly enabled = true;
  private readonly assetStore: AssetStore;
  private readonly fetchImpl: typeof fetch;
  private readonly politeDelayMs: number;
  private readonly retryDelayMs: number;
  private lastDownloadAtMs = 0;

  constructor(options: {
    readonly assetStore: AssetStore;
    readonly fetchImpl?: typeof fetch;
    readonly politeDelayMs?: number;
    readonly retryDelayMs?: number;
  }) {
    this.assetStore = options.assetStore;
    this.fetchImpl = options.fetchImpl ?? fetch;
    const isCustomFetch = options.fetchImpl !== undefined;
    this.politeDelayMs = options.politeDelayMs ?? (isCustomFetch ? 0 : DEFAULT_POLITE_DELAY_MS);
    this.retryDelayMs = options.retryDelayMs ?? (isCustomFetch ? 0 : DEFAULT_RETRY_AFTER_MS);
  }

  public listAssets(): readonly StoredAssetMeta[] {
    return this.assetStore.list();
  }

  public async searchImages(
    query: string,
    limit = 5,
  ): Promise<readonly ImageSearchCandidate[]> {
    const cleanQuery = query.trim();
    if (cleanQuery.length === 0) {
      return [];
    }
    const safeLimit = Math.max(1, Math.min(8, Math.floor(limit)));
    const params = new URLSearchParams({
      action: 'query',
      generator: 'search',
      gsrnamespace: '6',
      gsrsearch: cleanQuery,
      gsrlimit: String(Math.min(20, safeLimit * 3)),
      prop: 'imageinfo',
      iiprop: 'url|mime|size|extmetadata',
      iiurlwidth: '1280',
      format: 'json',
      origin: '*',
    });

    const endpoint = `https://commons.wikimedia.org/w/api.php?${params.toString()}`;
    const res = await this.fetchImpl(endpoint, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        'User-Agent': USER_AGENT,
      },
      signal: AbortSignal.timeout(MEDIA_TIMEOUT_MS),
    });

    if (!res.ok) {
      throw new Error(`Wikimedia Commons respondeu com status ${res.status}.`);
    }

    const data = (await res.json()) as WikimediaQueryResponse;
    const pages = data.query?.pages ? Object.values(data.query.pages) : [];
    const results: ImageSearchCandidate[] = [];

    for (const page of pages) {
      if (results.length >= safeLimit) {
        break;
      }
      const info = page.imageinfo?.[0];
      if (!info) {
        continue;
      }
      const mime = (info.mime ?? '').toLowerCase();
      if (!ALLOWED_SEARCH_MIMES.has(mime)) {
        continue;
      }
      const width = Number(info.width ?? 0);
      const height = Number(info.height ?? 0);
      if (width < 640 || height < 360) {
        continue;
      }

      const rawThumb =
        typeof info.thumburl === 'string' && isAllowedRemoteImageUrl(info.thumburl)
          ? info.thumburl
          : null;
      const isUnscaledThumb = Boolean(rawThumb && rawThumb.includes('thumbnail_unscaled'));
      const originalBytes = Number(info.size ?? 0);
      if ((!rawThumb || isUnscaledThumb) && originalBytes > MAX_ASSET_BYTES) {
        continue;
      }

      const rawCandidate =
        rawThumb ??
        (typeof info.url === 'string' && isAllowedRemoteImageUrl(info.url) ? info.url : null);
      if (!rawCandidate) {
        continue;
      }
      const cleanUrlObj = new URL(rawCandidate);
      cleanUrlObj.searchParams.delete('utm_source');
      cleanUrlObj.searchParams.delete('utm_campaign');
      cleanUrlObj.searchParams.delete('utm_content');
      const candidateUrl = cleanUrlObj.toString();

      const meta = info.extmetadata ?? {};
      const license =
        stripHtmlTags(meta['LicenseShortName']?.value) ||
        stripHtmlTags(meta['License']?.value) ||
        'Wikimedia Commons';
      const author = stripHtmlTags(meta['Artist']?.value) || 'Wikimedia Commons';
      const title = (page.title ?? 'Imagem').replace(/^File:/i, '').trim();

      results.push({
        title,
        downloadUrl: candidateUrl,
        width,
        height,
        mime,
        license,
        author,
        source: 'wikimedia-commons',
      });
    }

    return results;
  }

  public async downloadToAsset(url: string, fileName: string): Promise<DownloadAssetResult> {
    const currentUrl = url.trim();
    if (!isAllowedRemoteImageUrl(currentUrl)) {
      return {
        ok: false,
        reason:
          'URL bloqueada pela política anti-SSRF. Use apenas URLs HTTPS retornadas por buscar_imagens (upload.wikimedia.org, images.unsplash.com ou images.pexels.com).',
      };
    }

    // Espaçamento mínimo entre downloads consecutivos evita 429 em rajadas na Wikimedia
    if (this.politeDelayMs > 0) {
      const elapsed = Date.now() - this.lastDownloadAtMs;
      if (elapsed < this.politeDelayMs) {
        await sleepMs(this.politeDelayMs - elapsed);
      }
      this.lastDownloadAtMs = Date.now();
    }

    let response: Response | null = null;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      let hopUrl = currentUrl;
      response = null;
      for (let hop = 0; hop < 3; hop += 1) {
        const res = await this.fetchImpl(hopUrl, {
          method: 'GET',
          redirect: 'manual',
          headers: {
            'User-Agent': USER_AGENT,
          },
          signal: AbortSignal.timeout(MEDIA_TIMEOUT_MS),
        });

        if (res.status >= 300 && res.status < 400) {
          const location = res.headers.get('location');
          if (!location) {
            return { ok: false, reason: 'Redirecionamento sem destino ao baixar imagem.' };
          }
          const resolvedNext = new URL(location, hopUrl).toString();
          if (!isAllowedRemoteImageUrl(resolvedNext)) {
            return {
              ok: false,
              reason: 'Redirecionamento bloqueado para domínio fora da allowlist de imagens.',
            };
          }
          hopUrl = resolvedNext;
          continue;
        }

        response = res;
        break;
      }

      if (response && (response.status === 429 || response.status === 503) && attempt === 0) {
        const retryHeader = Number(response.headers.get('retry-after') ?? '');
        const waitMs =
          Number.isFinite(retryHeader) && retryHeader > 0
            ? Math.min(MAX_RETRY_AFTER_MS, retryHeader * 1000)
            : this.retryDelayMs;
        await sleepMs(waitMs);
        continue;
      }
      break;
    }

    if (!response || !response.ok) {
      const status = response?.status ?? 'sem resposta';
      const hint =
        status === 429 || status === 503
          ? ' (limite temporário do servidor de imagens — não repita esta URL; use outro candidato ou os assets já baixados)'
          : ' (não repita esta URL; escolha outro candidato ou siga com os assets já baixados)';
      return {
        ok: false,
        reason: `Falha ao baixar imagem remota (status ${status})${hint}.`,
      };
    }

    const declaredLen = Number(response.headers.get('content-length') ?? '0');
    if (Number.isFinite(declaredLen) && declaredLen > MAX_ASSET_BYTES) {
      return {
        ok: false,
        reason: `Imagem remota excede o limite máximo de ${MAX_ASSET_BYTES} bytes.`,
      };
    }

    const buffer = new Uint8Array(await response.arrayBuffer());
    if (buffer.byteLength > MAX_ASSET_BYTES) {
      return {
        ok: false,
        reason: `Imagem remota excede o limite máximo de ${MAX_ASSET_BYTES} bytes.`,
      };
    }

    const saved = this.assetStore.save(fileName, buffer);
    if (!saved.ok) {
      return { ok: false, reason: saved.reason };
    }
    return { ok: true, asset: saved.asset };
  }
}
