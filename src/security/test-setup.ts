import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import tls from 'node:tls';

export class NetworkAccessBlockedError extends Error {
  public readonly target: string;

  constructor(target: string) {
    super(
      `Acesso de rede externa bloqueado em testes (${target}). Testes do SimpleDeck Web nunca podem acessar a internet ou APIs reais.`,
    );
    this.name = 'NetworkAccessBlockedError';
    this.target = target;
  }
}

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);

export function isLoopbackHost(host: string | undefined | null): boolean {
  if (!host) {
    return false;
  }
  return LOOPBACK_HOSTS.has(host.trim().toLowerCase());
}

export function extractHostFromTarget(input: unknown): string | null {
  if (typeof input === 'string') {
    try {
      const parsed = new URL(input);
      return parsed.hostname;
    } catch {
      return input;
    }
  }
  if (input instanceof URL) {
    return input.hostname;
  }
  if (typeof Request !== 'undefined' && input instanceof Request) {
    try {
      return new URL(input.url).hostname;
    } catch {
      return input.url;
    }
  }
  if (typeof input === 'object' && input !== null) {
    const candidate = input as Record<string, unknown>;
    if (typeof candidate['hostname'] === 'string' && candidate['hostname'].length > 0) {
      return candidate['hostname'];
    }
    if (typeof candidate['host'] === 'string' && candidate['host'].length > 0) {
      return candidate['host'].split(':')[0] ?? candidate['host'];
    }
  }
  return null;
}

export function assertAllowedNetworkTarget(input: unknown): void {
  const host = extractHostFromTarget(input);
  if (host === null || !isLoopbackHost(host)) {
    throw new NetworkAccessBlockedError(host ?? String(input));
  }
}

const originalFetch = globalThis.fetch;

globalThis.fetch = (async (
  input: Parameters<typeof fetch>[0],
  init?: Parameters<typeof fetch>[1],
): Promise<Response> => {
  assertAllowedNetworkTarget(input);
  return originalFetch(input, init);
}) as typeof fetch;

const originalHttpRequest = http.request.bind(http);
const originalHttpGet = http.get.bind(http);
const originalHttpsRequest = https.request.bind(https);
const originalHttpsGet = https.get.bind(https);
const originalNetConnect = net.connect.bind(net);
const originalNetCreateConnection = net.createConnection.bind(net);
const originalTlsConnect = tls.connect.bind(tls);

http.request = ((...args: unknown[]) => {
  assertAllowedNetworkTarget(args[0]);
  return (originalHttpRequest as (...a: unknown[]) => http.ClientRequest)(...args);
}) as typeof http.request;

http.get = ((...args: unknown[]) => {
  assertAllowedNetworkTarget(args[0]);
  return (originalHttpGet as (...a: unknown[]) => http.ClientRequest)(...args);
}) as typeof http.get;

https.request = ((...args: unknown[]) => {
  assertAllowedNetworkTarget(args[0]);
  return (originalHttpsRequest as (...a: unknown[]) => http.ClientRequest)(...args);
}) as typeof https.request;

https.get = ((...args: unknown[]) => {
  assertAllowedNetworkTarget(args[0]);
  return (originalHttpsGet as (...a: unknown[]) => http.ClientRequest)(...args);
}) as typeof https.get;

net.connect = ((...args: unknown[]) => {
  const first = args[0];
  if (typeof first === 'number') {
    const second = typeof args[1] === 'string' ? args[1] : '127.0.0.1';
    assertAllowedNetworkTarget(second);
  } else {
    assertAllowedNetworkTarget(first);
  }
  return (originalNetConnect as (...a: unknown[]) => net.Socket)(...args);
}) as typeof net.connect;

net.createConnection = ((...args: unknown[]) => {
  const first = args[0];
  if (typeof first === 'number') {
    const second = typeof args[1] === 'string' ? args[1] : '127.0.0.1';
    assertAllowedNetworkTarget(second);
  } else {
    assertAllowedNetworkTarget(first);
  }
  return (originalNetCreateConnection as (...a: unknown[]) => net.Socket)(...args);
}) as typeof net.createConnection;

tls.connect = ((...args: unknown[]) => {
  const first = args[0];
  if (typeof first === 'number') {
    const second = typeof args[1] === 'string' ? args[1] : undefined;
    assertAllowedNetworkTarget(second);
  } else {
    assertAllowedNetworkTarget(first);
  }
  return (originalTlsConnect as (...a: unknown[]) => tls.TLSSocket)(...args);
}) as typeof tls.connect;
