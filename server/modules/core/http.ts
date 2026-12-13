import type { IncomingMessage, ServerResponse } from 'node:http';
import type { AppMode } from './config.js';

export const STRICT_CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "frame-ancestors 'none'",
].join('; ');

export function applySecurityHeaders(res: ServerResponse): void {
  res.setHeader('Content-Security-Policy', STRICT_CSP);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-Frame-Options', 'DENY');
}

export function isLoopbackRemoteAddress(address: string | undefined): boolean {
  if (!address) {
    return false;
  }
  return (
    address === '127.0.0.1' ||
    address === '::1' ||
    address === '::ffff:127.0.0.1'
  );
}

export interface StructuredLogEntry {
  readonly timestamp: string;
  readonly level: 'info' | 'warn' | 'error';
  readonly request_id: string;
  readonly method: string;
  readonly path: string;
  readonly status: number;
  readonly duration_ms: number;
  readonly mode: AppMode;
  readonly error_name?: string;
  readonly error_code?: string;
}

export type LogSink = (entry: StructuredLogEntry) => void;

export function defaultLogSink(entry: StructuredLogEntry): void {
  process.stdout.write(`${JSON.stringify(entry)}\n`);
}

export function sendJson(
  res: ServerResponse,
  statusCode: number,
  payload: unknown,
  requestId: string,
): void {
  const body = JSON.stringify(payload);
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('X-Request-Id', requestId);
  res.setHeader('Cache-Control', 'no-store');
  res.end(body);
}

export class PayloadTooLargeError extends Error {
  constructor(maxBytes: number) {
    super(`Payload excede o limite máximo permitido (${maxBytes} bytes).`);
    this.name = 'PayloadTooLargeError';
  }
}

export async function readRawBody(
  req: IncomingMessage,
  maxBytes: number,
): Promise<Uint8Array> {
  const chunks: Buffer[] = [];
  let total = 0;

  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as Uint8Array);
    total += buf.byteLength;
    if (total > maxBytes) {
      throw new PayloadTooLargeError(maxBytes);
    }
    chunks.push(buf);
  }

  return Buffer.concat(chunks, total);
}

export async function readJsonBody(
  req: IncomingMessage,
  maxBytes = 256 * 1024,
): Promise<unknown> {
  const raw = await readRawBody(req, maxBytes);
  const text = Buffer.from(raw).toString('utf8').trim();
  if (text.length === 0) {
    return {};
  }
  return JSON.parse(text) as unknown;
}
