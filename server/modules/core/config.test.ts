import { describe, expect, it } from 'vitest';
import { ConfigValidationError, parseServerConfig } from './config.js';

describe('Validação fail-fast de configuração (Spec 05 / ADR-003 / ADR-005)', () => {
  it('sobe em APP_MODE=local sem credenciais externas, com bind 127.0.0.1 e paths locais padrão', () => {
    const cfg = parseServerConfig({});
    expect(cfg.appMode).toBe('local');
    expect(cfg.host).toBe('127.0.0.1');
    expect(cfg.port).toBe(3000);
    expect(cfg.aiEnabled).toBe(false);
    expect(cfg.referenceDirsPath).toBe('.local-data/reference-dirs.json');
    expect(cfg.workspaceDir).toBe('.local-data/workspace');
    expect(cfg.workspaceStateDbPath).toBeNull();
  });

  it('suporta AI_REFERENCE_DIRS_PATH customizado e :memory: em modo de teste', () => {
    const custom = parseServerConfig({ AI_REFERENCE_DIRS_PATH: '/tmp/ref-dirs.json' });
    expect(custom.referenceDirsPath).toBe('/tmp/ref-dirs.json');

    const mem = parseServerConfig({ AI_HISTORY_DB_PATH: ':memory:', ASSETS_DIR: ':memory:' });
    expect(mem.referenceDirsPath).toBe(':memory:');
    expect(mem.workspaceDir).toBe(':memory:');
  });

  it('ativa IA em modo local quando OPENROUTER_API_KEY está configurada (sem AI_ENABLED=false)', () => {
    const cfg = parseServerConfig({
      APP_MODE: 'local',
      OPENROUTER_API_KEY: 'sk-or-sintetico-teste',
    });
    expect(cfg.aiEnabled).toBe(true);
    expect(cfg.openRouterModel).toBe('deepseek/deepseek-v4.1-flash');
  });

  it('ativa IA em modo local com AI_ENABLED vazio (ex.: compose.yml) apenas quando há chave, e respeita AI_ENABLED=false explícito', () => {
    const withKey = parseServerConfig({
      APP_MODE: 'local',
      AI_ENABLED: '',
      OPENROUTER_API_KEY: 'sk-or-sintetico-teste',
    });
    expect(withKey.aiEnabled).toBe(true);

    const withoutKey = parseServerConfig({
      APP_MODE: 'local',
      AI_ENABLED: '',
    });
    expect(withoutKey.aiEnabled).toBe(false);

    const explicitlyDisabled = parseServerConfig({
      APP_MODE: 'local',
      AI_ENABLED: 'false',
      OPENROUTER_API_KEY: 'sk-or-sintetico-teste',
    });
    expect(explicitlyDisabled.aiEnabled).toBe(false);
  });

  it('recusa APP_MODE inválido ou PORT fora da faixa válida', () => {
    expect(() => parseServerConfig({ APP_MODE: 'producao' })).toThrow(ConfigValidationError);
    expect(() => parseServerConfig({ PORT: '0' })).toThrow(ConfigValidationError);
    expect(() => parseServerConfig({ PORT: '99999' })).toThrow(ConfigValidationError);
  });

  it('sobe em APP_MODE=vps como vitrine stateless sem exigir OAuth/Postgres, forçando AI_ENABLED=false e :memory:', () => {
    const cfg = parseServerConfig({
      APP_MODE: 'vps',
      OPENROUTER_API_KEY: 'sk-or-sintetico-teste',
    });
    expect(cfg.appMode).toBe('vps');
    expect(cfg.aiEnabled).toBe(false);
    expect(cfg.aiHistoryDbPath).toBe(':memory:');
    expect(cfg.assetsDir).toBe(':memory:');
    expect(cfg.workspaceDir).toBe(':memory:');
    expect(cfg.referenceDirsPath).toBe(':memory:');
  });
});
