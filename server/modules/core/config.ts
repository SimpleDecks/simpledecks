export type AppMode = 'local' | 'vps';

export interface ServerConfig {
  readonly appMode: AppMode;
  readonly host: string;
  readonly port: number;
  readonly appPublicUrl: string;
  readonly logLevel: 'debug' | 'info' | 'warn' | 'error';
  readonly aiEnabled: boolean;
  readonly openRouterApiKey: string | null;
  readonly openRouterModel: string;
  readonly aiTimeoutMs: number;
  readonly aiHistoryDbPath: string;
  readonly assetsDir: string;
  readonly referenceDirsPath: string;
  readonly workspaceDir: string;
  readonly workspaceConfigPath: string;
  readonly workspaceStateDbPath: string | null;
}

export class ConfigValidationError extends Error {
  public readonly missingFields: readonly string[];

  constructor(message: string, missingFields: readonly string[] = []) {
    super(message);
    this.name = 'ConfigValidationError';
    this.missingFields = missingFields;
  }
}

function nonEmpty(value: string | undefined): string | null {
  if (typeof value !== 'string') {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function parseServerConfig(
  env: Readonly<Record<string, string | undefined>>,
): ServerConfig {
  const rawMode = (env['APP_MODE'] ?? 'local').trim().toLowerCase();
  if (rawMode !== 'local' && rawMode !== 'vps') {
    throw new ConfigValidationError(
      `APP_MODE inválido: "${rawMode}". Use "local" ou "vps".`,
      ['APP_MODE'],
    );
  }
  const appMode: AppMode = rawMode;

  const host = nonEmpty(env['HOST']) ?? '127.0.0.1';
  const rawPort = Number(env['PORT'] ?? '3000');
  if (!Number.isInteger(rawPort) || rawPort < 1 || rawPort > 65535) {
    throw new ConfigValidationError(`PORT inválida: "${env['PORT'] ?? ''}".`, ['PORT']);
  }

  const appPublicUrl = nonEmpty(env['APP_PUBLIC_URL']) ?? `http://${host}:${rawPort}`;
  const rawLogLevel = (env['LOG_LEVEL'] ?? 'info').trim().toLowerCase();
  const logLevel: ServerConfig['logLevel'] =
    rawLogLevel === 'debug' ||
    rawLogLevel === 'info' ||
    rawLogLevel === 'warn' ||
    rawLogLevel === 'error'
      ? rawLogLevel
      : 'info';

  const openRouterApiKey = nonEmpty(env['OPENROUTER_API_KEY']);
  const openRouterModel = nonEmpty(env['OPENROUTER_MODEL']) ?? 'deepseek/deepseek-v4.1-flash';
  const rawAiFlag = nonEmpty(env['AI_ENABLED'])?.toLowerCase() ?? null;

  // Regra de seguranca (ADR-003 / ADR-005 / Spec 03):
  // - Na VPS publica: vitrine stateless sem IA por padrao (AI_ENABLED=false);
  //   so ativa se AI_ENABLED=true explicito + chave.
  // - No Local: ativo se AI_ENABLED=true ou se chave OpenRouter configurada e AI_ENABLED !== 'false'.
  let aiEnabled = false;
  if (appMode === 'vps') {
    aiEnabled = rawAiFlag === 'true' && openRouterApiKey !== null;
  } else {
    aiEnabled =
      rawAiFlag === 'true' || (rawAiFlag !== 'false' && openRouterApiKey !== null);
  }

  const rawTimeout = Number(env['AI_TIMEOUT_MS'] ?? '180000');
  const aiTimeoutMs =
    Number.isFinite(rawTimeout) && rawTimeout >= 1000 && rawTimeout <= 300_000
      ? Math.round(rawTimeout)
      : 180_000;

  // Em APP_MODE=vps (vitrine stateless), defaults sao ':memory:' para zero escrita em disco
  // sob ProtectSystem=strict do systemd.
  const statelessDefault = appMode === 'vps';
  const aiHistoryDbPath =
    nonEmpty(env['AI_HISTORY_DB_PATH']) ??
    (statelessDefault ? ':memory:' : '.local-data/ai-conversations.sqlite');
  const assetsDir =
    nonEmpty(env['ASSETS_DIR']) ??
    (statelessDefault ? ':memory:' : '.local-data/assets');
  const explicitReferenceDirsPath = nonEmpty(env['AI_REFERENCE_DIRS_PATH']);
  const isMemoryTestMode = aiHistoryDbPath === ':memory:' && assetsDir === ':memory:';
  const referenceDirsPath =
    explicitReferenceDirsPath ??
    (statelessDefault || isMemoryTestMode ? ':memory:' : '.local-data/reference-dirs.json');
  const workspaceDir =
    nonEmpty(env['SIMPLEDECKS_WORKSPACE_DIR']) ??
    (statelessDefault || isMemoryTestMode ? ':memory:' : '.local-data/workspace');
  const workspaceConfigPath =
    nonEmpty(env['SIMPLEDECKS_WORKSPACE_CONFIG_PATH']) ??
    (statelessDefault || isMemoryTestMode ? ':memory:' : '.local-data/workspace-config.json');
  const explicitStateDbPath = nonEmpty(env['SIMPLEDECKS_STATE_DB_PATH']);
  const workspaceStateDbPath =
    explicitStateDbPath ?? (statelessDefault || isMemoryTestMode ? ':memory:' : null);

  return {
    appMode,
    host,
    port: rawPort,
    appPublicUrl,
    logLevel,
    aiEnabled,
    openRouterApiKey,
    openRouterModel,
    aiTimeoutMs,
    aiHistoryDbPath,
    assetsDir,
    referenceDirsPath,
    workspaceDir,
    workspaceConfigPath,
    workspaceStateDbPath,
  };
}
