import { NextResponse } from 'next/server';
import { parseNetkeibaDayList } from '@/lib/netkeiba';

export const dynamic = 'force-dynamic';

const ADMIN_SECRET = process.env.ADMIN_KEY || 'vkeiba2026';

export async function POST(request: Request) {
  try {
    const adminKey = request.headers.get('x-admin-key');
    if (adminKey !== ADMIN_SECRET) {
      return NextResponse.json({ error: 'Unauthorized: Invalid Admin Secret' }, { status: 401 });
    }

    const { url } = await request.json();
    if (!url || typeof url !== 'string') {
      return NextResponse.json({ error: 'Valid Netkeiba day list URL is required' }, { status: 400 });
    }

    const data = await parseNetkeibaDayList(url.trim());

    if (!data.races || data.races.length === 0) {
      return NextResponse.json(
        { error: 'No races found for this Netkeiba day link. Please verify the URL format.' },
        { status: 404 }
      );
    }

    return NextResponse.json({
      message: `Found ${data.races.length} races for ${data.venue}`,
      kaisai_id: data.kaisai_id,
      venue: data.venue,
      date: data.date,
      default_venue_code: data.default_venue_code,
      venues: data.venues,
      races: data.races,
    });
  } catch (error) {
    console.error('Netkeiba batch list error:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to scan Netkeiba day list' },
      { status: 500 }
    );
  }
}
