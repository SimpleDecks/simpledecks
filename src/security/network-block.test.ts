import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import tls from 'node:tls';
import { describe, expect, it } from 'vitest';
import {
  isLoopbackHost,
  NetworkAccessBlockedError,
} from './test-setup.js';

describe('Guarda anti-rede nos testes (AGENTS.md / Spec 06)', () => {
  it('bloqueia chamadas fetch para hosts externos', async () => {
    await expect(fetch('https://example.com')).rejects.toThrow(NetworkAccessBlockedError);
    await expect(fetch('https://openrouter.ai/api/v1/chat/completions')).rejects.toThrow(
      NetworkAccessBlockedError,
    );
  });

  it('bloqueia http.get, https.get, net.connect e tls.connect para hosts externos', () => {
    expect(() => http.get('http://example.com')).toThrow(NetworkAccessBlockedError);
    expect(() => https.get('https://example.com')).toThrow(NetworkAccessBlockedError);
    expect(() => net.connect({ host: 'example.com', port: 443 })).toThrow(
      NetworkAccessBlockedError,
    );
    expect(() => tls.connect({ host: 'example.com', port: 443 })).toThrow(
      NetworkAccessBlockedError,
    );
  });

  it('permite apenas hosts loopback estritos e rejeita falsos positivos', () => {
    expect(isLoopbackHost('127.0.0.1')).toBe(true);
    expect(isLoopbackHost('localhost')).toBe(true);
    expect(isLoopbackHost('::1')).toBe(true);

    expect(isLoopbackHost('127.0.0.1.evil.com')).toBe(false);
    expect(isLoopbackHost('localhost.localdomain')).toBe(false);
    expect(isLoopbackHost('example.com')).toBe(false);
    expect(isLoopbackHost('169.254.169.254')).toBe(false);
    expect(isLoopbackHost('')).toBe(false);
  });
});
