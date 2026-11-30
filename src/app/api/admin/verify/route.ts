import { NextResponse } from 'next/server';
import {
  checkRateLimit,
  clearAdminSessionCookie,
  createAdminSessionToken,
  getAdminSecret,
  getClientIp,
  parseJsonBody,
  rateLimitResponse,
  requireAdmin,
  setAdminSessionCookie,
  verifyAdminKey,
  verifySameOrigin,
} from '@/lib/security';

export async function GET(request: Request) {
  const authError = requireAdmin(request);
  if (authError) return authError;
  return NextResponse.json({ ok: true, message: 'Admin verified successfully' });
}

export async function POST(request: Request) {
  if (!getAdminSecret()) {
    return NextResponse.json(
      { error: 'Admin authentication is not configured on the server.' },
      { status: 503 }
    );
  }

  if (!verifySameOrigin(request)) {
    return NextResponse.json({ error: 'Forbidden: Cross-site request blocked' }, { status: 403 });
  }

  const ip = getClientIp(request);
  const rl = await checkRateLimit('admin_verify', ip, 10, 15 * 60 * 1000);
  if (!rl.allowed) {
    return rateLimitResponse('Too many login attempts. Please wait before trying again.', rl.retryAfterSec);
  }

  const parsed = await parseJsonBody<{ key?: unknown }>(request);
  if (!parsed.ok) return parsed.response;

  const candidate = typeof parsed.data.key === 'string' ? parsed.data.key.trim() : '';
  if (!verifyAdminKey(candidate)) {
    return NextResponse.json({ error: 'Unauthorized: Invalid Admin Secret' }, { status: 401 });
  }

  const sessionToken = createAdminSessionToken();
  if (!sessionToken) {
    return NextResponse.json(
      { error: 'Admin authentication is not configured on the server.' },
      { status: 503 }
    );
  }

  const response = NextResponse.json({ ok: true, message: 'Admin verified successfully' });
  setAdminSessionCookie(response, sessionToken, request);
  return response;
}

export async function DELETE(request: Request) {
  if (!verifySameOrigin(request)) {
    return NextResponse.json({ error: 'Forbidden: Cross-site request blocked' }, { status: 403 });
  }
  const response = NextResponse.json({ ok: true, message: 'Logged out' });
  clearAdminSessionCookie(response, request);
  return response;
}
