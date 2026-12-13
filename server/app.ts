import { randomUUID } from 'node:crypto';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { resolve } from 'node:path';
import {
  AIBudgetGuard,
  BudgetExceededError,
  UNLIMITED_BUDGET_LIMITS,
} from './modules/ai-gateway/budget.js';
import {
  ExternalDeckStore,
  MAX_EXTERNAL_DECK_BYTES,
  parseExternalPresentation,
  summarizeExternalDeck,
} from './modules/ai-gateway/external-deck.js';
import { convertExternalDeckToSimpleDeck } from './modules/ai-gateway/external-deck-converter.js';
import {
  AIConversationHistoryStore,
  ConversationFullError,
  ConversationNotFoundError,
  deriveConversationTitle,
  type StoredToolTrace,
  type StoredUsageTrace,
} from './modules/ai-gateway/history.js';
import { AICheckpointStore } from './modules/ai-gateway/loop.js';
import { LocalMediaGateway, type AIMediaGateway } from './modules/ai-gateway/media-search.js';
import { isEditorialMode } from './modules/ai-gateway/prompts.js';
import { ReferenceDirectoryManager } from './modules/ai-gateway/reference-dirs.js';
import {
  MockAIProvider,
  OpenRouterProvider,
  type AIChatRequest,
  type AIProvider,
  type ChatMessage,
} from './modules/ai-gateway/provider.js';
import type { ValidatedProposalPayload } from './modules/ai-gateway/tools.js';
import { SlidingWindowRateLimiter } from './modules/ai-gateway/rate-limit.js';
import {
  MAX_ASSET_BYTES,
  validateAssetMagicBytes,
} from './modules/assets/magic-bytes.js';
import { createAssetStore, type AssetStore } from './modules/assets/store.js';
import {
  buildClearedSessionCookie,
  buildGoogleAuthorizeUrl,
  generatePkcePair,
  generateStateToken,
  InMemorySessionStore,
  parseCookieHeader,
  SESSION_COOKIE_NAME,
} from './modules/auth/oauth.js';
import type { ServerConfig } from './modules/core/config.js';
import {
  applySecurityHeaders,
  defaultLogSink,
  isLoopbackRemoteAddress,
  PayloadTooLargeError,
  readJsonBody,
  readRawBody,
  sendJson,
  type LogSink,
} from './modules/core/http.js';
import { resolveSafeStaticFile } from './modules/core/static.js';
import {
  InMemoryLibraryStore,
  RevisionConflictError,
} from './modules/library/store.js';
import { MetricsRegistry } from './modules/observability/metrics.js';
import {
  LocalWorkspaceManager,
  MAX_WORKSPACE_PAYLOAD_BYTES,
  WorkspaceValidationError,
} from './modules/workspace/store.js';

export interface AppDependencies {
  readonly config: ServerConfig;
  readonly aiProvider?: AIProvider;
  readonly aiBudgetGuard?: AIBudgetGuard;
  readonly aiCheckpointInterval?: number;
  readonly aiHistoryStore?: AIConversationHistoryStore;
  readonly assetStore?: AssetStore;
  readonly workspaceManager?: LocalWorkspaceManager;
  readonly mediaGateway?: AIMediaGateway;
  readonly referenceDirs?: ReferenceDirectoryManager;
  readonly externalDeckStore?: ExternalDeckStore;
  readonly libraryStore?: InMemoryLibraryStore;
  readonly sessionStore?: InMemorySessionStore;
  readonly metrics?: MetricsRegistry;
  readonly logSink?: LogSink;
  readonly readinessCheck?: () => Promise<boolean>;
  readonly staticDistDir?: string;
  readonly staticLandingDir?: string;
}

function isValidChatMessages(value: unknown): value is ChatMessage[] {
  if (!Array.isArray(value) || value.length === 0 || value.length > 40) {
    return false;
  }
  return value.every((item) => {
    if (typeof item !== 'object' || item === null) {
      return false;
    }
    const obj = item as Record<string, unknown>;
    return (
      (obj['role'] === 'user' || obj['role'] === 'assistant') &&
      typeof obj['content'] === 'string' &&
      obj['content'].length > 0 &&
      obj['content'].length <= 16_000
    );
  });
}

function resolveAiProvider(config: ServerConfig, injected?: AIProvider): AIProvider {
  if (injected) {
    return injected;
  }
  if (config.openRouterApiKey) {
    return new OpenRouterProvider({
      apiKey: config.openRouterApiKey,
      model: config.openRouterModel,
      appPublicUrl: config.appPublicUrl,
      timeoutMs: config.aiTimeoutMs,
    });
  }
  return new MockAIProvider();
}

export function createSimpleDeckServer(deps: AppDependencies): Server {
  const { config } = deps;
  const aiProvider = resolveAiProvider(config, deps.aiProvider);
  const library = deps.libraryStore ?? new InMemoryLibraryStore();
  const sessions = deps.sessionStore ?? new InMemorySessionStore();
  const metrics = deps.metrics ?? new MetricsRegistry();
  const logSink = deps.logSink ?? defaultLogSink;
  const aiRateLimiter = new SlidingWindowRateLimiter(20, 60_000);
  const aiBudgetGuard =
    deps.aiBudgetGuard ??
    new AIBudgetGuard(config.appMode === 'local' ? UNLIMITED_BUDGET_LIMITS : undefined);
  const aiCheckpointStore = new AICheckpointStore();
  const ownsHistoryStore = deps.aiHistoryStore === undefined;
  const aiHistoryStore =
    deps.aiHistoryStore ?? new AIConversationHistoryStore(config.aiHistoryDbPath);
  const assetStore = deps.assetStore ?? createAssetStore(config.assetsDir);
  const ownsWorkspaceManager = deps.workspaceManager === undefined;
  const workspaceManager: LocalWorkspaceManager | undefined =
    deps.workspaceManager ??
    (config.appMode === 'local' && config.workspaceDir !== ':memory:'
      ? new LocalWorkspaceManager({
          defaultWorkspaceDir: config.workspaceDir,
          configFilePath: config.workspaceConfigPath,
          explicitStateDbPath: config.workspaceStateDbPath,
        })
      : undefined);
  const mediaGateway: AIMediaGateway | undefined =
    deps.mediaGateway ??
    (config.appMode === 'local' ? new LocalMediaGateway({ assetStore }) : undefined);
  const referenceDirs: ReferenceDirectoryManager | undefined =
    deps.referenceDirs ??
    (config.appMode === 'local'
      ? new ReferenceDirectoryManager({ storagePath: config.referenceDirsPath })
      : undefined);
  const externalDeckStore = deps.externalDeckStore ?? new ExternalDeckStore();
  const readinessCheck = deps.readinessCheck ?? (async () => true);
  const staticDistDir = deps.staticDistDir ?? resolve(process.cwd(), 'dist');
  const staticLandingDir = deps.staticLandingDir ?? resolve(process.cwd(), 'landing');

  function resolveOwnerId(req: IncomingMessage): string | null {
    if (config.appMode === 'local') {
      return 'local-user';
    }
    const cookies = parseCookieHeader(req.headers.cookie);
    const sid = cookies[SESSION_COOKIE_NAME];
    if (!sid) {
      return null;
    }
    return sessions.get(sid)?.user.id ?? null;
  }

  async function handleRequest(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const startMs = Date.now();
    const requestId = randomUUID();
    const method = (req.method ?? 'GET').toUpperCase();
    const parsedUrl = new URL(req.url ?? '/', `http://${req.headers.host ?? '127.0.0.1'}`);
    const pathname = parsedUrl.pathname;

    applySecurityHeaders(res);
    res.setHeader('X-Request-Id', requestId);

    res.once('finish', () => {
      const durationMs = Date.now() - startMs;
      metrics.recordHttpRequest(method, pathname, res.statusCode, durationMs);
      logSink({
        timestamp: new Date().toISOString(),
        level: res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info',
        request_id: requestId,
        method,
        path: pathname,
        status: res.statusCode,
        duration_ms: durationMs,
        mode: config.appMode,
      });
    });

    try {
      // ----------------------------------------------------------------------
      // Observability (/healthz, /readyz, /metrics loopback-only)
      // ----------------------------------------------------------------------
      if (method === 'GET' && pathname === '/healthz') {
        sendJson(res, 200, { status: 'ok', mode: config.appMode, request_id: requestId }, requestId);
        return;
      }

      if (method === 'GET' && pathname === '/readyz') {
        const ready = await readinessCheck();
        sendJson(
          res,
          ready ? 200 : 503,
          { status: ready ? 'ready' : 'unavailable', request_id: requestId },
          requestId,
        );
        return;
      }

      if (method === 'GET' && pathname === '/metrics') {
        if (!isLoopbackRemoteAddress(req.socket.remoteAddress)) {
          sendJson(
            res,
            403,
            { error: 'METRICS_LOOPBACK_ONLY', request_id: requestId },
            requestId,
          );
          return;
        }
        res.statusCode = 200;
        res.setHeader('Content-Type', 'text/plain; version=0.0.4; charset=utf-8');
        res.end(metrics.formatPrometheus());
        return;
      }

      // ----------------------------------------------------------------------
      // Auth Module (Google OAuth PKCE na VPS / single-user local)
      // ----------------------------------------------------------------------
      if (method === 'GET' && pathname === '/api/auth/session') {
        if (config.appMode === 'local') {
          sendJson(
            res,
            200,
            {
              mode: 'local',
              authenticated: true,
              user: { id: 'local-user', displayName: 'Local', email: null },
            },
            requestId,
          );
          return;
        }
        const cookies = parseCookieHeader(req.headers.cookie);
        const sid = cookies[SESSION_COOKIE_NAME];
        const session = sid ? sessions.get(sid) : null;
        sendJson(
          res,
          200,
          {
            mode: 'vps',
            authenticated: session !== null,
            user: session?.user ?? null,
          },
          requestId,
        );
        return;
      }

      if (method === 'GET' && pathname === '/api/auth/google/start') {
        if (
          config.appMode !== 'vps' ||
          !config.googleClientId ||
          !config.googleRedirectUri
        ) {
          sendJson(
            res,
            400,
            {
              error: 'OAUTH_NOT_CONFIGURED',
              message: 'Google OAuth só está ativo em APP_MODE=vps.',
              request_id: requestId,
            },
            requestId,
          );
          return;
        }
        const pkce = generatePkcePair();
        const state = generateStateToken();
        const authorizeUrl = buildGoogleAuthorizeUrl({
          clientId: config.googleClientId,
          redirectUri: config.googleRedirectUri,
          state,
          codeChallenge: pkce.codeChallenge,
        });
        sendJson(
          res,
          200,
          { authorizeUrl, state, codeChallengeMethod: pkce.method },
          requestId,
        );
        return;
      }

      if (method === 'POST' && pathname === '/api/auth/logout') {
        const cookies = parseCookieHeader(req.headers.cookie);
        const sid = cookies[SESSION_COOKIE_NAME];
        if (sid) {
          sessions.delete(sid);
        }
        res.setHeader(
          'Set-Cookie',
          buildClearedSessionCookie(config.appPublicUrl.startsWith('https://')),
        );
        sendJson(res, 200, { ok: true }, requestId);
        return;
      }

      // ----------------------------------------------------------------------
      // Local Workspace Module (Modelo 3: Pasta Real .mdx/.mdl + SQLite WAL)
      // ----------------------------------------------------------------------
      if (method === 'GET' && pathname === '/api/workspace') {
        if (config.appMode !== 'local' || !workspaceManager) {
          sendJson(
            res,
            200,
            {
              mode: 'browser-only',
              workspaceDir: null,
              initialized: false,
              snapshot: null,
              updatedAt: null,
              stats: { deckCount: 0, customLayoutCount: 0, trashCount: 0 },
            },
            requestId,
          );
          return;
        }
        const loaded = workspaceManager.load();
        sendJson(
          res,
          200,
          {
            mode: 'filesystem+sqlite',
            workspaceDir: workspaceManager.getWorkspaceDir(),
            initialized: loaded.initialized,
            snapshot: loaded.snapshot,
            updatedAt: loaded.updatedAt,
            stats: loaded.stats,
          },
          requestId,
        );
        return;
      }

      if (method === 'PUT' && pathname === '/api/workspace') {
        if (config.appMode !== 'local' || !workspaceManager) {
          sendJson(
            res,
            403,
            {
              error: 'WORKSPACE_LOCAL_ONLY',
              message:
                'Persistência em disco está disponível apenas em APP_MODE=local. Na VPS pública o estúdio salva no navegador.',
              request_id: requestId,
            },
            requestId,
          );
          return;
        }
        const body = await readJsonBody(req, MAX_WORKSPACE_PAYLOAD_BYTES);
        const saved = workspaceManager.save(body);
        sendJson(
          res,
          200,
          {
            ok: true,
            mode: 'filesystem+sqlite',
            workspaceDir: workspaceManager.getWorkspaceDir(),
            updatedAt: saved.updatedAt,
            stats: saved.stats,
          },
          requestId,
        );
        return;
      }

      if (method === 'POST' && pathname === '/api/workspace/location') {
        if (config.appMode !== 'local' || !workspaceManager) {
          sendJson(
            res,
            403,
            {
              error: 'WORKSPACE_LOCAL_ONLY',
              message:
                'Alteração da pasta de trabalho está disponível apenas em APP_MODE=local.',
              request_id: requestId,
            },
            requestId,
          );
          return;
        }
        const body = (await readJsonBody(req, 16 * 1024)) as Record<string, unknown>;
        const rawPath = typeof body['path'] === 'string' ? body['path'] : '';
        const copyCurrent = body['copyCurrent'] === true;
        const switched = workspaceManager.switchLocation(rawPath, { copyCurrent });
        sendJson(
          res,
          200,
          {
            ok: true,
            mode: 'filesystem+sqlite',
            workspaceDir: switched.workspaceDir,
            copiedFiles: switched.copiedFiles,
            initialized: switched.loaded.initialized,
            snapshot: switched.loaded.snapshot,
            updatedAt: switched.loaded.updatedAt,
            stats: switched.loaded.stats,
          },
          requestId,
        );
        return;
      }

      // ----------------------------------------------------------------------
      // Library Module (Templates públicos + Decks com concorrência otimista)
      // ----------------------------------------------------------------------
      if (method === 'GET' && pathname === '/api/library/templates') {
        sendJson(
          res,
          200,
          {
            templates: library.listTemplates(),
            layouts: library.listBuiltinLayouts(),
          },
          requestId,
        );
        return;
      }

      if (pathname === '/api/library/decks' && method === 'GET') {
        const ownerId = resolveOwnerId(req);
        if (!ownerId) {
          sendJson(res, 401, { error: 'UNAUTHORIZED', request_id: requestId }, requestId);
          return;
        }
        sendJson(res, 200, { decks: library.listDecksByOwner(ownerId) }, requestId);
        return;
      }

      if (pathname === '/api/library/decks' && method === 'POST') {
        const ownerId = resolveOwnerId(req);
        if (!ownerId) {
          sendJson(res, 401, { error: 'UNAUTHORIZED', request_id: requestId }, requestId);
          return;
        }
        const body = (await readJsonBody(req)) as Record<string, unknown>;
        if (
          typeof body['title'] !== 'string' ||
          typeof body['mdxContent'] !== 'string' ||
          body['title'].trim().length === 0
        ) {
          metrics.recordValidationError();
          sendJson(
            res,
            400,
            { error: 'INVALID_DECK_PAYLOAD', request_id: requestId },
            requestId,
          );
          return;
        }
        const created = library.createDeck({
          ownerId,
          folderName: typeof body['folderName'] === 'string' ? body['folderName'] : 'default',
          slug: typeof body['slug'] === 'string' ? body['slug'] : 'deck',
          title: body['title'].trim(),
          defaultLayout:
            typeof body['defaultLayout'] === 'string' ? body['defaultLayout'] : 'default.mdl',
          mdxContent: body['mdxContent'],
        });
        sendJson(res, 201, { deck: created }, requestId);
        return;
      }

      const deckIdMatch = /^\/api\/library\/decks\/([A-Za-z0-9-]+)$/.exec(pathname);
      if (deckIdMatch && method === 'PUT') {
        const ownerId = resolveOwnerId(req);
        if (!ownerId) {
          sendJson(res, 401, { error: 'UNAUTHORIZED', request_id: requestId }, requestId);
          return;
        }
        const deckId = deckIdMatch[1] ?? '';
        const body = (await readJsonBody(req)) as Record<string, unknown>;
        if (
          typeof body['expectedRevision'] !== 'number' ||
          typeof body['mdxContent'] !== 'string'
        ) {
          metrics.recordValidationError();
          sendJson(
            res,
            400,
            { error: 'INVALID_UPDATE_PAYLOAD', request_id: requestId },
            requestId,
          );
          return;
        }
        const updated = library.updateDeck({
          ownerId,
          deckId,
          expectedRevision: body['expectedRevision'],
          mdxContent: body['mdxContent'],
          ...(typeof body['title'] === 'string' ? { title: body['title'] } : {}),
          ...(typeof body['defaultLayout'] === 'string'
            ? { defaultLayout: body['defaultLayout'] }
            : {}),
        });
        if (!updated) {
          sendJson(res, 404, { error: 'DECK_NOT_FOUND', request_id: requestId }, requestId);
          return;
        }
        sendJson(res, 200, { deck: updated }, requestId);
        return;
      }

      // ----------------------------------------------------------------------
      // Assets Module (Validação obrigatória por Magic Bytes)
      // ----------------------------------------------------------------------
      if (method === 'POST' && pathname === '/api/assets/validate') {
        const ownerId = resolveOwnerId(req);
        if (!ownerId) {
          sendJson(res, 401, { error: 'UNAUTHORIZED', request_id: requestId }, requestId);
          return;
        }
        const bytes = await readRawBody(req, MAX_ASSET_BYTES);
        const validation = validateAssetMagicBytes(bytes);
        if (!validation.ok) {
          metrics.recordValidationError();
          sendJson(
            res,
            415,
            {
              error: 'INVALID_ASSET_SIGNATURE',
              message: validation.reason,
              request_id: requestId,
            },
            requestId,
          );
          return;
        }
        sendJson(
          res,
          200,
          {
            ok: true,
            mime: validation.mime,
            extension: validation.extension,
            sizeBytes: bytes.byteLength,
          },
          requestId,
        );
        return;
      }

      if (method === 'GET' && pathname === '/api/assets') {
        const ownerId = resolveOwnerId(req);
        if (!ownerId) {
          sendJson(res, 401, { error: 'UNAUTHORIZED', request_id: requestId }, requestId);
          return;
        }
        sendJson(res, 200, { assets: assetStore.list() }, requestId);
        return;
      }

      if (method === 'POST' && pathname === '/api/assets/upload') {
        const ownerId = resolveOwnerId(req);
        if (!ownerId) {
          sendJson(res, 401, { error: 'UNAUTHORIZED', request_id: requestId }, requestId);
          return;
        }
        const bytes = await readRawBody(req, MAX_ASSET_BYTES);
        const headerName = req.headers['x-asset-filename'];
        const rawName =
          parsedUrl.searchParams.get('name') ??
          (typeof headerName === 'string' ? headerName : 'imagem');
        const saved = assetStore.save(rawName, bytes);
        if (!saved.ok) {
          metrics.recordValidationError();
          sendJson(
            res,
            415,
            {
              error: 'INVALID_ASSET_SIGNATURE',
              message: saved.reason,
              request_id: requestId,
            },
            requestId,
          );
          return;
        }
        sendJson(res, 201, { ok: true, ...saved.asset }, requestId);
        return;
      }

      const assetFileMatch = /^\/api\/assets\/([^/]+)$/.exec(pathname);
      if (assetFileMatch && method === 'GET') {
        const fileName = decodeURIComponent(assetFileMatch[1] ?? '');
        const stored = assetStore.read(fileName);
        if (!stored) {
          sendJson(res, 404, { error: 'ASSET_NOT_FOUND', request_id: requestId }, requestId);
          return;
        }
        res.statusCode = 200;
        res.setHeader('Content-Type', stored.mime);
        res.setHeader('Cache-Control', 'public, max-age=3600');
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.end(stored.bytes);
        return;
      }

      // ----------------------------------------------------------------------
      // AI Gateway Module (OpenRouter+DeepSeek local / 403 na VPS por padrão)
      // + Histórico SQLite de Conversas (Padrão Karu-Live)
      // ----------------------------------------------------------------------
      if (method === 'GET' && pathname === '/api/ai/status') {
        sendJson(
          res,
          200,
          {
            enabled: config.aiEnabled,
            mode: config.appMode,
            provider: config.aiEnabled ? aiProvider.name : null,
            model: config.aiEnabled ? config.openRouterModel : null,
            code: config.aiEnabled ? 'AI_READY' : 'AI_DISABLED_IN_PUBLIC_MODE',
            historyEnabled: true,
          },
          requestId,
        );
        return;
      }

      if (method === 'GET' && pathname === '/api/ai/reference-dirs') {
        if (!referenceDirs) {
          sendJson(
            res,
            403,
            {
              error: 'REFERENCE_DIRS_LOCAL_ONLY',
              message: 'Pastas de referência (/add-dir) só estão disponíveis em modo local.',
              request_id: requestId,
            },
            requestId,
          );
          return;
        }
        sendJson(
          res,
          200,
          {
            dirs: referenceDirs.listDirs().map((d) => ({
              id: d.id,
              alias: d.alias,
              addedAt: d.addedAt,
            })),
          },
          requestId,
        );
        return;
      }

      if (method === 'POST' && pathname === '/api/ai/reference-dirs') {
        if (!referenceDirs) {
          sendJson(
            res,
            403,
            {
              error: 'REFERENCE_DIRS_LOCAL_ONLY',
              message: 'Pastas de referência (/add-dir) só estão disponíveis em modo local.',
              request_id: requestId,
            },
            requestId,
          );
          return;
        }
        const body = (await readJsonBody(req, 16 * 1024)) as Record<string, unknown>;
        const rawPath = typeof body['path'] === 'string' ? body['path'] : '';
        const added = referenceDirs.addDir(rawPath);
        if (!added.ok) {
          sendJson(
            res,
            400,
            { error: 'INVALID_REFERENCE_DIR', message: added.reason, request_id: requestId },
            requestId,
          );
          return;
        }
        sendJson(
          res,
          201,
          {
            dir: {
              id: added.entry.id,
              alias: added.entry.alias,
              addedAt: added.entry.addedAt,
            },
            dirs: added.dirs.map((d) => ({
              id: d.id,
              alias: d.alias,
              addedAt: d.addedAt,
            })),
          },
          requestId,
        );
        return;
      }

      const refDirMatch = /^\/api\/ai\/reference-dirs\/([^/]+)$/.exec(pathname);
      if (refDirMatch && method === 'DELETE') {
        if (!referenceDirs) {
          sendJson(
            res,
            403,
            {
              error: 'REFERENCE_DIRS_LOCAL_ONLY',
              message: 'Pastas de referência (/add-dir) só estão disponíveis em modo local.',
              request_id: requestId,
            },
            requestId,
          );
          return;
        }
        const target = decodeURIComponent(refDirMatch[1] ?? '');
        const removed = referenceDirs.removeDir(target);
        if (!removed) {
          sendJson(
            res,
            404,
            {
              error: 'REFERENCE_DIR_NOT_FOUND',
              message: `Pasta de referência "${target}" não encontrada.`,
              request_id: requestId,
            },
            requestId,
          );
          return;
        }
        sendJson(
          res,
          200,
          {
            dirs: referenceDirs.listDirs().map((d) => ({
              id: d.id,
              alias: d.alias,
              addedAt: d.addedAt,
            })),
          },
          requestId,
        );
        return;
      }

      const externalDecksAllowed = config.appMode === 'local' || config.aiEnabled;

      if (method === 'GET' && pathname === '/api/ai/external-decks') {
        if (!externalDecksAllowed) {
          sendJson(
            res,
            403,
            {
              error: 'AI_DISABLED_IN_PUBLIC_MODE',
              message:
                'A conversão visual → texto (.pptx/.pdf) está desabilitada em modo público.',
              request_id: requestId,
            },
            requestId,
          );
          return;
        }
        const ownerId = resolveOwnerId(req);
        if (!ownerId) {
          sendJson(res, 401, { error: 'UNAUTHORIZED', request_id: requestId }, requestId);
          return;
        }
        sendJson(
          res,
          200,
          { decks: externalDeckStore.list(ownerId) },
          requestId,
        );
        return;
      }

      if (method === 'POST' && pathname === '/api/ai/external-decks/upload') {
        if (!externalDecksAllowed) {
          sendJson(
            res,
            403,
            {
              error: 'AI_DISABLED_IN_PUBLIC_MODE',
              message:
                'A conversão visual → texto (.pptx/.pdf) está desabilitada em modo público.',
              request_id: requestId,
            },
            requestId,
          );
          return;
        }
        const ownerId = resolveOwnerId(req);
        if (!ownerId) {
          sendJson(res, 401, { error: 'UNAUTHORIZED', request_id: requestId }, requestId);
          return;
        }
        const bytes = await readRawBody(req, MAX_EXTERNAL_DECK_BYTES);
        const headerName = req.headers['x-external-deck-filename'];
        const rawName =
          parsedUrl.searchParams.get('name') ??
          (typeof headerName === 'string' ? headerName : 'apresentacao.pptx');
        const parsed = await parseExternalPresentation(rawName, bytes, assetStore);
        if (!parsed.ok) {
          metrics.recordValidationError();
          sendJson(
            res,
            415,
            {
              error: 'INVALID_EXTERNAL_DECK',
              message: parsed.reason,
              request_id: requestId,
            },
            requestId,
          );
          return;
        }
        const saved = externalDeckStore.add(ownerId, parsed.analysis);
        sendJson(
          res,
          201,
          {
            ok: true,
            deck: summarizeExternalDeck(saved),
            decks: externalDeckStore.list(ownerId),
          },
          requestId,
        );
        return;
      }

      const extDeckConvertMatch = /^\/api\/ai\/external-decks\/([^/]+)\/convert$/.exec(pathname);
      if (extDeckConvertMatch && method === 'POST') {
        if (!externalDecksAllowed) {
          sendJson(
            res,
            403,
            {
              error: 'AI_DISABLED_IN_PUBLIC_MODE',
              message:
                'A conversão visual → texto (.pptx/.pdf) está desabilitada em modo público.',
              request_id: requestId,
            },
            requestId,
          );
          return;
        }
        const ownerId = resolveOwnerId(req);
        if (!ownerId) {
          sendJson(res, 401, { error: 'UNAUTHORIZED', request_id: requestId }, requestId);
          return;
        }
        const target = decodeURIComponent(extDeckConvertMatch[1] ?? '');
        const analysis = externalDeckStore.get(ownerId, target);
        if (!analysis) {
          sendJson(
            res,
            404,
            {
              error: 'EXTERNAL_DECK_NOT_FOUND',
              message: `Apresentação externa "${target}" não encontrada.`,
              request_id: requestId,
            },
            requestId,
          );
          return;
        }
        const converted = convertExternalDeckToSimpleDeck(analysis);
        sendJson(
          res,
          200,
          {
            ok: true,
            proposal: {
              action: 'create_deck',
              targetName: converted.targetName,
              content: converted.mdxContent,
              diagnostics: converted.diagnostics,
              hasErrors: converted.hasErrors,
              slideCount: converted.slideCount,
            },
            layoutSummary: converted.layoutSummary,
            extractedAssets: analysis.extractedAssets,
            warnings: analysis.warnings,
          },
          requestId,
        );
        return;
      }

      const extDeckMatch = /^\/api\/ai\/external-decks\/([^/]+)$/.exec(pathname);
      if (extDeckMatch && method === 'DELETE') {
        if (!externalDecksAllowed) {
          sendJson(
            res,
            403,
            {
              error: 'AI_DISABLED_IN_PUBLIC_MODE',
              message:
                'A conversão visual → texto (.pptx/.pdf) está desabilitada em modo público.',
              request_id: requestId,
            },
            requestId,
          );
          return;
        }
        const ownerId = resolveOwnerId(req);
        if (!ownerId) {
          sendJson(res, 401, { error: 'UNAUTHORIZED', request_id: requestId }, requestId);
          return;
        }
        const target = decodeURIComponent(extDeckMatch[1] ?? '');
        const removed = externalDeckStore.remove(ownerId, target);
        if (!removed) {
          sendJson(
            res,
            404,
            {
              error: 'EXTERNAL_DECK_NOT_FOUND',
              message: `Apresentação externa "${target}" não encontrada.`,
              request_id: requestId,
            },
            requestId,
          );
          return;
        }
        sendJson(
          res,
          200,
          { decks: externalDeckStore.list(ownerId) },
          requestId,
        );
        return;
      }

      if (method === 'GET' && pathname === '/api/ai/conversations') {
        const ownerId = resolveOwnerId(req);
        if (!ownerId) {
          sendJson(res, 401, { error: 'UNAUTHORIZED', request_id: requestId }, requestId);
          return;
        }
        const archived = parsedUrl.searchParams.get('archived') === 'true';
        const query = parsedUrl.searchParams.get('q') ?? '';
        const conversations = aiHistoryStore.list(ownerId, { archived, query });
        sendJson(res, 200, { conversations }, requestId);
        return;
      }

      if (method === 'POST' && pathname === '/api/ai/conversations') {
        const ownerId = resolveOwnerId(req);
        if (!ownerId) {
          sendJson(res, 401, { error: 'UNAUTHORIZED', request_id: requestId }, requestId);
          return;
        }
        const body = (await readJsonBody(req, 32 * 1024)) as Record<string, unknown>;
        const conversation = aiHistoryStore.create(ownerId, {
          ...(typeof body['title'] === 'string' ? { title: body['title'] } : {}),
          ...(isEditorialMode(body['editorialMode']) ? { editorialMode: body['editorialMode'] } : {}),
        });
        sendJson(res, 201, { conversation }, requestId);
        return;
      }

      const convMatch = /^\/api\/ai\/conversations\/([A-Za-z0-9-]+)$/.exec(pathname);
      if (convMatch && method === 'GET') {
        const ownerId = resolveOwnerId(req);
        if (!ownerId) {
          sendJson(res, 401, { error: 'UNAUTHORIZED', request_id: requestId }, requestId);
          return;
        }
        const convId = convMatch[1] ?? '';
        const conversation = aiHistoryStore.get(ownerId, convId);
        const messages = aiHistoryStore.getMessages(ownerId, convId);
        sendJson(res, 200, { conversation, messages }, requestId);
        return;
      }

      if (convMatch && method === 'PATCH') {
        const ownerId = resolveOwnerId(req);
        if (!ownerId) {
          sendJson(res, 401, { error: 'UNAUTHORIZED', request_id: requestId }, requestId);
          return;
        }
        const convId = convMatch[1] ?? '';
        const body = (await readJsonBody(req, 32 * 1024)) as Record<string, unknown>;
        const updated = aiHistoryStore.update(ownerId, convId, {
          ...(typeof body['title'] === 'string' || body['title'] === null
            ? { title: body['title'] }
            : {}),
          ...(isEditorialMode(body['editorialMode']) ? { editorialMode: body['editorialMode'] } : {}),
          ...(typeof body['archived'] === 'boolean' ? { archived: body['archived'] } : {}),
        });
        sendJson(res, 200, { conversation: updated }, requestId);
        return;
      }

      if (method === 'POST' && pathname === '/api/ai/chat') {
        if (!config.aiEnabled) {
          sendJson(
            res,
            403,
            {
              error: 'AI_DISABLED_IN_PUBLIC_MODE',
              message:
                'O assistente de IA está desabilitado neste modo. Execute localmente com OPENROUTER_API_KEY configurada.',
              request_id: requestId,
            },
            requestId,
          );
          return;
        }

        const ownerId = resolveOwnerId(req);
        if (!ownerId) {
          sendJson(res, 401, { error: 'UNAUTHORIZED', request_id: requestId }, requestId);
          return;
        }

        const rateKey = req.socket.remoteAddress ?? 'local';
        if (!aiRateLimiter.allow(rateKey)) {
          sendJson(
            res,
            429,
            { error: 'AI_RATE_LIMITED', request_id: requestId },
            requestId,
          );
          return;
        }

        const body = (await readJsonBody(req, 512 * 1024)) as Record<string, unknown>;
        if (!isValidChatMessages(body['messages'])) {
          metrics.recordValidationError();
          sendJson(
            res,
            400,
            { error: 'INVALID_AI_CHAT_PAYLOAD', request_id: requestId },
            requestId,
          );
          return;
        }

        const requestedEditorialMode = isEditorialMode(body['editorialMode'])
          ? body['editorialMode']
          : undefined;
        const requestedConvId =
          typeof body['conversationId'] === 'string' && body['conversationId'].trim().length > 0
            ? body['conversationId'].trim()
            : null;

        let activeConversation = requestedConvId
          ? aiHistoryStore.get(ownerId, requestedConvId, { activeOnly: true })
          : aiHistoryStore.create(ownerId, {
              ...(requestedEditorialMode ? { editorialMode: requestedEditorialMode } : {}),
            });

        if (
          requestedEditorialMode &&
          requestedEditorialMode !== activeConversation.editorialMode
        ) {
          activeConversation = aiHistoryStore.update(ownerId, activeConversation.id, {
            editorialMode: requestedEditorialMode,
          });
        }

        const requestedCheckpointId =
          typeof body['resumeCheckpointId'] === 'string' &&
          body['resumeCheckpointId'].trim().length > 0
            ? body['resumeCheckpointId'].trim()
            : null;
        const resumeState = requestedCheckpointId
          ? aiCheckpointStore.consume(ownerId, requestedCheckpointId)
          : null;

        const incomingMessages = body['messages'];
        const lastUserMessage = [...incomingMessages].reverse().find((m) => m.role === 'user');
        if (!resumeState && lastUserMessage) {
          aiHistoryStore.appendMessage(ownerId, activeConversation.id, {
            role: 'user',
            content: lastUserMessage.content,
          });
          if (!activeConversation.title) {
            const derivedTitle = deriveConversationTitle(lastUserMessage.content);
            aiHistoryStore.setTitleIfEmpty(ownerId, activeConversation.id, derivedTitle);
            activeConversation = aiHistoryStore.get(ownerId, activeConversation.id);
          }
        }

        // Usa contexto compactado persistido no SQLite quando a conversa já possui histórico
        const persistedCtx = aiHistoryStore.getContextForModel(ownerId, activeConversation.id);
        const modelMessages: ChatMessage[] = [];
        if (persistedCtx.summary) {
          modelMessages.push({
            role: 'assistant',
            content: `[Resumo compactado das mensagens anteriores desta conversa]\n${persistedCtx.summary}`,
          });
        }
        for (const persistedMsg of persistedCtx.messages) {
          modelMessages.push({ role: persistedMsg.role, content: persistedMsg.content });
        }
        const effectiveMessages = modelMessages.length > 0 ? modelMessages : incomingMessages;

        const rawSpecs = Array.isArray(body['layoutSpecs']) ? body['layoutSpecs'] : [];
        const layoutSpecs = rawSpecs
          .filter(
            (item): item is { name: string; blocks: string[] } =>
              typeof item === 'object' &&
              item !== null &&
              typeof (item as Record<string, unknown>)['name'] === 'string' &&
              Array.isArray((item as Record<string, unknown>)['blocks']),
          )
          .map((item) => ({
            name: item.name,
            blocks: item.blocks.filter((b): b is string => typeof b === 'string'),
          }));

        const layoutSources: Record<string, string> = {};
        if (typeof body['layoutSources'] === 'object' && body['layoutSources'] !== null) {
          for (const [k, v] of Object.entries(body['layoutSources'] as Record<string, unknown>)) {
            if (typeof v === 'string' && v.length <= 24_000) {
              layoutSources[k] = v;
            }
          }
        }

        const workspaceDecks: Record<string, string> = {};
        if (typeof body['workspaceDecks'] === 'object' && body['workspaceDecks'] !== null) {
          let count = 0;
          for (const [k, v] of Object.entries(body['workspaceDecks'] as Record<string, unknown>)) {
            if (count >= 25) {
              break;
            }
            if (typeof v === 'string' && v.length <= 40_000) {
              workspaceDecks[k] = v;
              count += 1;
            }
          }
        }

        const chatRequest: AIChatRequest = {
          messages: effectiveMessages,
          editorialMode: activeConversation.editorialMode,
          ...(typeof body['currentDeckName'] === 'string' && body['currentDeckName'].trim().length > 0
            ? { currentDeckName: body['currentDeckName'].trim() }
            : {}),
          currentDeckMdx:
            typeof body['currentDeckMdx'] === 'string' ? body['currentDeckMdx'] : '',
          activeSlideIndex:
            typeof body['activeSlideIndex'] === 'number' && body['activeSlideIndex'] >= 0
              ? Math.floor(body['activeSlideIndex'])
              : 0,
          availableLayouts: Array.isArray(body['availableLayouts'])
            ? body['availableLayouts'].filter((x): x is string => typeof x === 'string')
            : [],
          ...(layoutSpecs.length > 0 ? { layoutSpecs } : {}),
          ...(Object.keys(layoutSources).length > 0 ? { layoutSources } : {}),
          ...(Object.keys(workspaceDecks).length > 0 ? { workspaceDecks } : {}),
        };

        metrics.recordAiRequest();

        res.statusCode = 200;
        res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache, no-transform');
        res.setHeader('Connection', 'keep-alive');
        res.setHeader('X-Accel-Buffering', 'no');

        req.setTimeout(0);
        res.setTimeout(0);
        req.socket?.setTimeout(0);
        req.socket?.setNoDelay(true);
        req.socket?.setKeepAlive(true, 15_000);
        res.socket?.setTimeout(0);
        res.socket?.setNoDelay(true);
        res.socket?.setKeepAlive(true, 15_000);
        res.flushHeaders();

        const safeWriteSse = (chunk: string): boolean => {
          if (res.writableEnded || res.destroyed) {
            return false;
          }
          try {
            res.write(chunk);
            return true;
          } catch {
            return false;
          }
        };

        safeWriteSse(
          `event: conversation\ndata: ${JSON.stringify({
            id: activeConversation.id,
            title: activeConversation.title,
            editorialMode: activeConversation.editorialMode,
          })}\n\n`,
        );

        const sseHeartbeat = setInterval(() => {
          safeWriteSse(': keepalive\n\n');
        }, 5_000);
        sseHeartbeat.unref();

        const abortController = new AbortController();
        res.on('close', () => {
          if (!res.writableEnded) {
            abortController.abort();
          }
        });

        let assistantContent = '';
        const collectedTools: StoredToolTrace[] = [];
        const collectedProposals: ValidatedProposalPayload[] = [];
        let collectedUsage: StoredUsageTrace | null = null;
        let assistantSaved = false;

        const persistAssistantTurn = (fallbackNote?: string): void => {
          if (assistantSaved) {
            return;
          }
          const finalContent =
            assistantContent.trim().length > 0
              ? fallbackNote
                ? `${assistantContent.trim()}\n\n${fallbackNote}`
                : assistantContent
              : (fallbackNote ?? '');
          if (
            finalContent.trim().length === 0 &&
            collectedTools.length === 0 &&
            collectedProposals.length === 0
          ) {
            return;
          }
          assistantSaved = true;
          try {
            aiHistoryStore.appendMessage(ownerId, activeConversation.id, {
              role: 'assistant',
              content: finalContent,
              tools: collectedTools,
              proposals: collectedProposals,
              usage: collectedUsage,
            });
            aiHistoryStore.compactIfNeeded(ownerId, activeConversation.id);
          } catch {
            // Não interrompe encerramento da resposta SSE se conversa atingir limite
          }
        };

        try {
          for await (const event of aiProvider.streamChat(
            chatRequest,
            abortController.signal,
            aiBudgetGuard,
            mediaGateway,
            {
              ...(resumeState ? { resumeState } : {}),
              ...(deps.aiCheckpointInterval !== undefined
                ? { checkpointEveryRounds: deps.aiCheckpointInterval }
                : {}),
              ...(referenceDirs ? { referenceDirs } : {}),
              externalDecks: {
                list: () => externalDeckStore.list(ownerId),
                get: (deckId?: string) => externalDeckStore.get(ownerId, deckId),
              },
            },
          )) {
            if (event.type === 'tool') {
              const existingIdx = collectedTools.findIndex(
                (t) => t.name === event.name && t.status === 'running',
              );
              const step: StoredToolTrace = {
                name: event.name,
                status: event.status,
                summary: event.summary,
              };
              if (event.status !== 'running' && existingIdx >= 0) {
                collectedTools[existingIdx] = step;
              } else {
                collectedTools.push(step);
              }
              res.write(`event: tool\ndata: ${JSON.stringify(step)}\n\n`);
            } else if (event.type === 'reset') {
              assistantContent = '';
              res.write(`event: reset\ndata: {}\n\n`);
            } else if (event.type === 'token') {
              assistantContent += event.delta;
              res.write(`event: token\ndata: ${JSON.stringify({ delta: event.delta })}\n\n`);
            } else if (event.type === 'proposal') {
              collectedProposals.push(event.proposal);
              res.write(`event: proposal\ndata: ${JSON.stringify(event.proposal)}\n\n`);
            } else if (event.type === 'checkpoint') {
              aiCheckpointStore.save(ownerId, event.checkpoint.checkpointId, event.pausedState);
              if (assistantContent.trim().length === 0) {
                const remText =
                  event.checkpoint.estimatedRemainingUsd !== null
                    ? ` · projeção restante: ~$${event.checkpoint.estimatedRemainingUsd.toFixed(4)}`
                    : '';
                assistantContent =
                  `[Checkpoint · ${event.checkpoint.cyclesCompleted} ciclos · gasto $${event.checkpoint.spentUsd.toFixed(4)} · ~${event.checkpoint.estimatedRemainingPercent}% restante${remText}]\n` +
                  event.checkpoint.summary;
              }
              res.write(`event: checkpoint\ndata: ${JSON.stringify(event.checkpoint)}\n\n`);
            } else if (event.type === 'usage') {
              collectedUsage = {
                promptTokens: event.promptTokens,
                completionTokens: event.completionTokens,
                totalTokens: event.totalTokens,
                estimatedCostUsd: event.estimatedCostUsd,
                rounds: event.rounds,
              };
              res.write(`event: usage\ndata: ${JSON.stringify(collectedUsage)}\n\n`);
            } else if (event.type === 'done') {
              persistAssistantTurn();
              res.write(`event: done\ndata: ${JSON.stringify({ ok: true })}\n\n`);
            }
          }
        } catch (err: unknown) {
          if (err instanceof BudgetExceededError) {
            persistAssistantTurn(`[Limite de orçamento] ${err.message}`);
            safeWriteSse(
              `event: error\ndata: ${JSON.stringify({
                code: err.code,
                message: err.message,
                request_id: requestId,
              })}\n\n`,
            );
          } else if (abortController.signal.aborted) {
            logSink({
              timestamp: new Date().toISOString(),
              level: 'warn',
              request_id: requestId,
              method,
              path: pathname,
              status: 499,
              duration_ms: Date.now() - startMs,
              mode: config.appMode,
              error_name: err instanceof Error ? err.name : 'AbortError',
              error_code: 'CLIENT_DISCONNECTED',
            });
            persistAssistantTurn('[Geração interrompida antes da conclusão]');
          } else {
            const errName = err instanceof Error ? err.name : 'UnknownError';
            const rawCauseCode =
              err instanceof Error &&
              typeof err.cause === 'object' &&
              err.cause !== null &&
              typeof (err.cause as Record<string, unknown>)['code'] === 'string'
                ? String((err.cause as Record<string, unknown>)['code'])
                : undefined;
            const isTimeout = errName === 'TimeoutError';
            const isHttpErr =
              err instanceof Error && err.message.startsWith('OpenRouter respondeu com status ');
            const isStreamDrop =
              err instanceof Error &&
              /terminated|socket|reset|closed|stream|network|fetch failed/i.test(
                `${err.message} ${rawCauseCode ?? ''}`,
              );
            const errorCode = isTimeout
              ? 'PROVIDER_TIMEOUT'
              : isHttpErr
                ? 'PROVIDER_HTTP_ERROR'
                : isStreamDrop
                  ? (rawCauseCode ?? 'PROVIDER_STREAM_RESET')
                  : (rawCauseCode ?? 'PROVIDER_ERROR');
            const safeMessage = isTimeout
              ? 'Tempo limite excedido ao aguardar o provedor de IA. Tente novamente.'
              : isHttpErr
                ? err.message
                : isStreamDrop
                  ? 'A conexão com o provedor de IA foi interrompida durante a geração. Tente novamente ou peça em partes menores.'
                  : 'Falha ao consultar o provedor de IA.';
            logSink({
              timestamp: new Date().toISOString(),
              level: 'error',
              request_id: requestId,
              method,
              path: pathname,
              status: 502,
              duration_ms: Date.now() - startMs,
              mode: config.appMode,
              error_name: errName,
              error_code: errorCode,
            });
            persistAssistantTurn(`[Erro] ${safeMessage}`);
            safeWriteSse(
              `event: error\ndata: ${JSON.stringify({
                code: errorCode,
                message: safeMessage,
                request_id: requestId,
              })}\n\n`,
            );
          }
        } finally {
          clearInterval(sseHeartbeat);
          if (!assistantSaved) {
            persistAssistantTurn('[Geração interrompida antes da conclusão]');
          }
          if (!res.writableEnded && !res.destroyed) {
            res.end();
          }
        }
        return;
      }

      // ----------------------------------------------------------------------
      // Arquivos Estáticos Seguros (landing/ e dist/ em modo produção/VPS)
      // ----------------------------------------------------------------------
      if (method === 'GET' && !pathname.startsWith('/api/')) {
        if (pathname === '/landing' || pathname.startsWith('/landing/')) {
          const subpath = pathname === '/landing' ? '/' : pathname.slice('/landing'.length);
          const asset = resolveSafeStaticFile(staticLandingDir, subpath);
          if (asset) {
            res.statusCode = 200;
            res.setHeader('Content-Type', asset.contentType);
            res.end(asset.body);
            return;
          }
        } else {
          const asset = resolveSafeStaticFile(staticDistDir, pathname);
          if (asset) {
            res.statusCode = 200;
            res.setHeader('Content-Type', asset.contentType);
            res.end(asset.body);
            return;
          }
        }
      }

      sendJson(res, 404, { error: 'NOT_FOUND', request_id: requestId }, requestId);
    } catch (error: unknown) {
      if (error instanceof ConversationNotFoundError) {
        sendJson(
          res,
          404,
          { error: 'CONVERSATION_NOT_FOUND', message: error.message, request_id: requestId },
          requestId,
        );
        return;
      }
      if (error instanceof ConversationFullError) {
        sendJson(
          res,
          409,
          { error: 'CONVERSATION_FULL', message: error.message, request_id: requestId },
          requestId,
        );
        return;
      }
      if (error instanceof RevisionConflictError) {
        sendJson(
          res,
          409,
          {
            error: 'REVISION_CONFLICT',
            expectedRevision: error.expectedRevision,
            currentRevision: error.currentRevision,
            message: error.message,
            request_id: requestId,
          },
          requestId,
        );
        return;
      }
      if (error instanceof WorkspaceValidationError) {
        metrics.recordValidationError();
        sendJson(
          res,
          400,
          { error: 'INVALID_WORKSPACE_PAYLOAD', message: error.message, request_id: requestId },
          requestId,
        );
        return;
      }
      if (error instanceof PayloadTooLargeError) {
        sendJson(
          res,
          413,
          { error: 'PAYLOAD_TOO_LARGE', message: error.message, request_id: requestId },
          requestId,
        );
        return;
      }
      if (error instanceof SyntaxError) {
        metrics.recordValidationError();
        sendJson(res, 400, { error: 'INVALID_JSON', request_id: requestId }, requestId);
        return;
      }
      sendJson(res, 500, { error: 'INTERNAL_ERROR', request_id: requestId }, requestId);
    }
  }

  const server = createServer((req, res) => {
    void handleRequest(req, res);
  });
  // Evita corte prematuro de streams SSE multi-rodada pelo timeout padrão do Node.js
  server.requestTimeout = 0;
  if (ownsHistoryStore || ownsWorkspaceManager) {
    server.once('close', () => {
      if (ownsHistoryStore) {
        aiHistoryStore.close();
      }
      if (ownsWorkspaceManager && workspaceManager) {
        workspaceManager.close();
      }
    });
  }
  return server;
}
