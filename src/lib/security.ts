import { NextResponse } from 'next/server';
import crypto from 'node:crypto';
import { getDb, queryOne } from '@/lib/db';

export const USER_COOKIE_NAME = 'vkeiba_session';
export const ADMIN_COOKIE_NAME = 'vkeiba_admin_session';

const ADMIN_SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const SESSION_COOKIE_TTL_SEC = 60 * 60 * 24 * 365;

/** Clears database-backed rate limit counters (used by automated tests). */
export async function resetRateLimitsForTesting(): Promise<void> {
  try {
    const db = await getDb();
    await db.execute('DELETE FROM rate_limits');
  } catch {}
}

export function getAdminSecret(): string | null {
  const secret = process.env.ADMIN_KEY?.trim();
  return secret && secret.length > 0 ? secret : null;
}

export function timingSafeEqualStrings(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a).digest();
  const hashB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

export function verifyAdminKey(candidate: unknown): boolean {
  const secret = getAdminSecret();
  if (!secret || typeof candidate !== 'string' || !candidate) return false;
  return timingSafeEqualStrings(candidate, secret);
}

function getAdminSigningKey(secret: string): Buffer {
  return crypto.createHmac('sha256', secret).update('vkeiba-admin-cookie-v1').digest();
}

export function createAdminSessionToken(): string | null {
  const secret = getAdminSecret();
  if (!secret) return null;
  const exp = Date.now() + ADMIN_SESSION_TTL_MS;
  const nonce = crypto.randomBytes(16).toString('hex');
  const payload = `${exp}.${nonce}`;
  const sig = crypto.createHmac('sha256', getAdminSigningKey(secret)).update(payload).digest('hex');
  return `${payload}.${sig}`;
}

export function verifyAdminSessionToken(token: string | null | undefined): boolean {
  const secret = getAdminSecret();
  if (!secret || !token) return false;
  const parts = token.split('.');
  if (parts.length !== 3) return false;
  const [expStr, nonce, sig] = parts;
  if (!/^\d+$/.test(expStr) || !/^[0-9a-f]{32}$/.test(nonce) || !/^[0-9a-f]{64}$/.test(sig)) {
    return false;
  }
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || Date.now() >= exp) {
    return false;
  }
  const expectedSig = crypto
    .createHmac('sha256', getAdminSigningKey(secret))
    .update(`${expStr}.${nonce}`)
    .digest('hex');
  return timingSafeEqualStrings(sig, expectedSig);
}

export function isSecureRequest(request: Request): boolean {
  const proto = request.headers.get('x-forwarded-proto')?.split(',')[0].trim().toLowerCase();
  if (proto === 'https') return true;
  if (proto === 'http') return false;
  try {
    return new URL(request.url).protocol === 'https:';
  } catch {
    return false;
  }
}

export function parseCookieHeader(header: string | null): Record<string, string> {
  const result: Record<string, string> = {};
  if (!header) return result;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const name = part.slice(0, idx).trim();
    const rawVal = part.slice(idx + 1).trim();
    if (!name) continue;
    try {
      result[name] = decodeURIComponent(rawVal);
    } catch {
      result[name] = rawVal;
    }
  }
  return result;
}

export function getCookieFromRequest(request: Request, name: string): string | null {
  const cookies = parseCookieHeader(request.headers.get('cookie'));
  const val = cookies[name];
  return typeof val === 'string' && val.length > 0 ? val : null;
}

export function getUserTokenFromRequest(request: Request): {
  token: string | null;
  source: 'cookie' | 'header' | null;
} {
  const cookieToken = getCookieFromRequest(request, USER_COOKIE_NAME);
  if (cookieToken) {
    return { token: cookieToken, source: 'cookie' };
  }
  const headerToken = request.headers.get('x-user-token')?.trim() || '';
  if (headerToken) {
    return { token: headerToken, source: 'header' };
  }
  return { token: null, source: null };
}

export function setUserSessionCookie(response: NextResponse, token: string, request: Request): void {
  response.cookies.set(USER_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: isSecureRequest(request),
    path: '/',
    maxAge: SESSION_COOKIE_TTL_SEC,
  });
}

export function setAdminSessionCookie(response: NextResponse, sessionToken: string, request: Request): void {
  response.cookies.set(ADMIN_COOKIE_NAME, sessionToken, {
    httpOnly: true,
    sameSite: 'strict',
    secure: isSecureRequest(request),
    path: '/',
    maxAge: Math.floor(ADMIN_SESSION_TTL_MS / 1000),
  });
}

export function clearAdminSessionCookie(response: NextResponse, request: Request): void {
  response.cookies.set(ADMIN_COOKIE_NAME, '', {
    httpOnly: true,
    sameSite: 'strict',
    secure: isSecureRequest(request),
    path: '/',
    maxAge: 0,
  });
}

/**
 * Rejects cross-site browser requests on state-changing routes.
 */
export function verifySameOrigin(request: Request): boolean {
  const fetchSite = request.headers.get('sec-fetch-site')?.trim().toLowerCase();
  if (fetchSite === 'cross-site') {
    return false;
  }

  const origin = request.headers.get('origin');
  if (!origin) {
    return true;
  }

  let originHost = '';
  try {
    originHost = new URL(origin).host.toLowerCase();
  } catch {
    return false;
  }

  let expectedHost = (request.headers.get('x-forwarded-host') || request.headers.get('host') || '')
    .split(',')[0]
    .trim()
    .toLowerCase();

  if (!expectedHost) {
    try {
      expectedHost = new URL(request.url).host.toLowerCase();
    } catch {
      return false;
    }
  }

  return Boolean(originHost && expectedHost && originHost === expectedHost);
}

/**
 * Validates admin authorization via x-admin-key header or signed HttpOnly admin cookie.
 * Fails closed with 503 if ADMIN_KEY is not configured.
 */
export function requireAdmin(request: Request): NextResponse | null {
  if (!getAdminSecret()) {
    return NextResponse.json(
      { error: 'Admin authentication is not configured on the server.' },
      { status: 503 }
    );
  }

  const headerKey = request.headers.get('x-admin-key');
  if (headerKey !== null) {
    if (verifyAdminKey(headerKey)) {
      return null;
    }
    return NextResponse.json({ error: 'Unauthorized: Invalid Admin Secret' }, { status: 401 });
  }

  const cookieToken = getCookieFromRequest(request, ADMIN_COOKIE_NAME);
  if (verifyAdminSessionToken(cookieToken)) {
    const method = request.method.toUpperCase();
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(method) && !verifySameOrigin(request)) {
      return NextResponse.json({ error: 'Forbidden: Cross-site request blocked' }, { status: 403 });
    }
    return null;
  }

  return NextResponse.json({ error: 'Unauthorized: Admin authentication required' }, { status: 401 });
}

export function getClientIp(request: Request): string {
  const xff = request.headers.get('x-forwarded-for');
  if (xff) {
    const first = xff.split(',')[0].trim();
    if (first) return first;
  }
  const realIp = request.headers.get('x-real-ip')?.trim();
  return realIp || 'local';
}

export async function checkRateLimit(
  bucket: string,
  identifier: string,
  maxRequests: number,
  windowMs: number
): Promise<{ allowed: boolean; retryAfterSec: number }> {
  const db = await getDb();
  const now = Date.now();
  const nextReset = now + windowMs;
  const key = `${bucket}:${identifier}`;

  const row = await queryOne<{ count: number; reset_at: number }>(
    db,
    `
      INSERT INTO rate_limits (key, count, reset_at)
      VALUES (?, 1, ?)
      ON CONFLICT(key) DO UPDATE SET
        count = CASE
          WHEN rate_limits.reset_at <= ? THEN 1
          ELSE rate_limits.count + 1
        END,
        reset_at = CASE
          WHEN rate_limits.reset_at <= ? THEN ?
          ELSE rate_limits.reset_at
        END
      RETURNING count, reset_at
    `,
    [key, nextReset, now, now, nextReset]
  );

  const count = Number(row?.count ?? 1);
  const resetAt = Number(row?.reset_at ?? nextReset);

  if (count > maxRequests) {
    const retryAfterSec = Math.max(1, Math.ceil((resetAt - now) / 1000));
    return { allowed: false, retryAfterSec };
  }

  return { allowed: true, retryAfterSec: 0 };
}

export function rateLimitResponse(message: string, retryAfterSec: number): NextResponse {
  return NextResponse.json(
    { error: message },
    {
      status: 429,
      headers: { 'Retry-After': String(retryAfterSec) },
    }
  );
}

export async function parseJsonBody<T = Record<string, unknown>>(
  request: Request
): Promise<{ ok: true; data: T } | { ok: false; response: NextResponse }> {
  try {
    const data = await request.json();
    if (typeof data !== 'object' || data === null || Array.isArray(data)) {
      return {
        ok: false,
        response: NextResponse.json({ error: 'Request body must be a JSON object' }, { status: 400 }),
      };
    }
    return { ok: true, data: data as T };
  } catch {
    return {
      ok: false,
      response: NextResponse.json({ error: 'Invalid JSON request body' }, { status: 400 }),
    };
  }
}

export function sanitizeText(value: unknown, maxLength: number): string | null {
  if (typeof value !== 'string') return null;
  const cleaned = value.replace(/[\x00-\x1F\x7F]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!cleaned || cleaned.length > maxLength) return null;
  return cleaned;
}

export function sanitizeOptionalText(value: unknown, maxLength: number): string | null {
  if (value === undefined || value === null || value === '') return '';
  if (typeof value !== 'string') return null;
  const cleaned = value.replace(/[\x00-\x1F\x7F]/g, ' ').replace(/\s+/g, ' ').trim();
  if (cleaned.length > maxLength) return null;
  return cleaned;
}

export function isValidHexColor(value: unknown): value is string {
  return typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value.trim());
}

/** Validates that a Netkeiba URL targets https://en.netkeiba.com/race/... */
export function validateNetkeibaUrl(rawUrl: unknown): URL | null {
  if (typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return null;
    if (parsed.hostname.toLowerCase() !== 'en.netkeiba.com') return null;
    if (parsed.username || parsed.password || parsed.port) return null;
    if (!parsed.pathname.startsWith('/race/')) return null;
    return parsed;
  } catch {
    return null;
  }
}

/** Validates a 12-digit JRA/Netkeiba race ID. */
export function validateNetkeibaRaceId(rawId: unknown): string | null {
  if (typeof rawId !== 'string') return null;
  const trimmed = rawId.trim();
  return /^\d{12}$/.test(trimmed) ? trimmed : null;
}
