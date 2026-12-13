import { describe, expect, it } from 'vitest';
import { ConfigValidationError, parseServerConfig } from './config.js';

const VALID_VPS_ENV = {
  APP_MODE: 'vps',
  SESSION_SECRET: 'a'.repeat(32),
  GOOGLE_CLIENT_ID: 'client-id-sintetico',
  GOOGLE_CLIENT_SECRET: 'client-secret-sintetico',
  GOOGLE_REDIRECT_URI: 'https://demo.example.org/api/auth/google/callback',
  DATABASE_AUTH_URL: 'postgresql://simpledeck_auth:demo@127.0.0.1:5432/simpledeck',
  DATABASE_LIBRARY_URL: 'postgresql://simpledeck_library:demo@127.0.0.1:5432/simpledeck',
};

describe('Validação fail-fast de configuração (Spec 05 / ADR-003)', () => {
  it('sobe em APP_MODE=local sem credenciais VPS e bind padrão 127.0.0.1', () => {
    const cfg = parseServerConfig({});
    expect(cfg.appMode).toBe('local');
    expect(cfg.host).toBe('127.0.0.1');
    expect(cfg.port).toBe(3000);
    expect(cfg.aiEnabled).toBe(false);
    expect(cfg.referenceDirsPath).toBe('.local-data/reference-dirs.json');
  });

  it('suporta AI_REFERENCE_DIRS_PATH customizado e :memory: em modo de teste', () => {
    const custom = parseServerConfig({ AI_REFERENCE_DIRS_PATH: '/tmp/ref-dirs.json' });
    expect(custom.referenceDirsPath).toBe('/tmp/ref-dirs.json');

    const mem = parseServerConfig({ AI_HISTORY_DB_PATH: ':memory:', ASSETS_DIR: ':memory:' });
    expect(mem.referenceDirsPath).toBe(':memory:');
  });

  it('ativa IA em modo local quando OPENROUTER_API_KEY está configurada (sem AI_ENABLED=false)', () => {
    const cfg = parseServerConfig({
      APP_MODE: 'local',
      OPENROUTER_API_KEY: 'sk-or-sintetico-teste',
    });
    expect(cfg.aiEnabled).toBe(true);
    expect(cfg.openRouterModel).toBe('deepseek/deepseek-v4.1-flash');
  });

  it('recusa iniciar em APP_MODE=vps se faltarem credenciais obrigatórias ou SESSION_SECRET fraco', () => {
    expect(() =>
      parseServerConfig({
        APP_MODE: 'vps',
        SESSION_SECRET: 'curto',
      }),
    ).toThrow(ConfigValidationError);
  });

  it('força AI_ENABLED=false por padrão na VPS mesmo se OPENROUTER_API_KEY estiver presente', () => {
    const cfg = parseServerConfig({
      ...VALID_VPS_ENV,
      OPENROUTER_API_KEY: 'sk-or-sintetico-teste',
    });
    expect(cfg.appMode).toBe('vps');
    expect(cfg.aiEnabled).toBe(false);
  });
});
