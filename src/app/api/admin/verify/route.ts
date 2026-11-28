import { NextResponse } from 'next/server';

const ADMIN_SECRET = process.env.ADMIN_KEY || 'vkeiba2026';

export async function GET(request: Request) {
  const adminKey = request.headers.get('x-admin-key');
  if (adminKey !== ADMIN_SECRET) {
    return NextResponse.json({ error: 'Unauthorized: Invalid Admin Secret' }, { status: 401 });
  }
  return NextResponse.json({ ok: true, message: 'Admin verified successfully' });
}
