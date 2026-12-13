import { createHash, randomBytes } from 'node:crypto';

export interface PkcePair {
  readonly codeVerifier: string;
  readonly codeChallenge: string;
  readonly method: 'S256';
}

export interface AuthUser {
  readonly id: string;
  readonly displayName: string;
  readonly email: string | null;
}

export interface AuthSession {
  readonly id: string;
  readonly user: AuthUser;
  readonly expiresAt: number;
}

export function generatePkcePair(): PkcePair {
  const codeVerifier = randomBytes(32).toString('base64url');
  const codeChallenge = createHash('sha256').update(codeVerifier).digest('base64url');
  return {
    codeVerifier,
    codeChallenge,
    method: 'S256',
  };
}

export function generateStateToken(): string {
  return randomBytes(24).toString('base64url');
}

export function buildGoogleAuthorizeUrl(params: {
  readonly clientId: string;
  readonly redirectUri: string;
  readonly state: string;
  readonly codeChallenge: string;
}): string {
  const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  url.searchParams.set('client_id', params.clientId);
  url.searchParams.set('redirect_uri', params.redirectUri);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('scope', 'openid email profile');
  url.searchParams.set('state', params.state);
  url.searchParams.set('code_challenge', params.codeChallenge);
  url.searchParams.set('code_challenge_method', 'S256');
  return url.toString();
}

export const SESSION_COOKIE_NAME = 'sd_session';

export function buildSessionCookie(
  sessionId: string,
  options: { readonly secure: boolean; readonly maxAgeSeconds: number },
): string {
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(sessionId)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${options.maxAgeSeconds}`,
  ];
  if (options.secure) {
    parts.push('Secure');
  }
  return parts.join('; ');
}

export function buildClearedSessionCookie(secure: boolean): string {
  return buildSessionCookie('', { secure, maxAgeSeconds: 0 });
}

export function parseCookieHeader(header: string | undefined): Readonly<Record<string, string>> {
  if (!header) {
    return {};
  }
  const cookies: Record<string, string> = {};
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) {
      continue;
    }
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    try {
      cookies[key] = decodeURIComponent(val);
    } catch {
      cookies[key] = val;
    }
  }
  return cookies;
}

export class InMemorySessionStore {
  private readonly sessions = new Map<string, AuthSession>();
  private readonly ttlMs: number;

  constructor(ttlMs = 7 * 24 * 60 * 60 * 1000) {
    this.ttlMs = ttlMs;
  }

  public create(user: AuthUser): AuthSession {
    const id = randomBytes(32).toString('base64url');
    const session: AuthSession = {
      id,
      user,
      expiresAt: Date.now() + this.ttlMs,
    };
    this.sessions.set(id, session);
    return session;
  }

  public get(sessionId: string): AuthSession | null {
    const found = this.sessions.get(sessionId);
    if (!found) {
      return null;
    }
    if (found.expiresAt <= Date.now()) {
      this.sessions.delete(sessionId);
      return null;
    }
    return found;
  }

  public rotate(oldSessionId: string | null, user: AuthUser): AuthSession {
    if (oldSessionId) {
      this.sessions.delete(oldSessionId);
    }
    return this.create(user);
  }

  public delete(sessionId: string): void {
    this.sessions.delete(sessionId);
  }
}
