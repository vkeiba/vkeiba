import { NextResponse } from 'next/server';
import { parseNetkeibaDayList } from '@/lib/netkeiba';
import { parseJsonBody, requireAdmin, validateNetkeibaUrl } from '@/lib/security';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function POST(request: Request) {
  try {
    const authError = requireAdmin(request);
    if (authError) return authError;

    const parsed = await parseJsonBody<{ url?: unknown }>(request);
    if (!parsed.ok) return parsed.response;

    const validatedUrl = validateNetkeibaUrl(parsed.data.url);
    if (!validatedUrl) {
      return NextResponse.json(
        { error: 'URL must target https://en.netkeiba.com/race/...' },
        { status: 400 }
      );
    }

    const data = await parseNetkeibaDayList(validatedUrl.toString());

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
    return NextResponse.json({ error: 'Failed to scan Netkeiba day list' }, { status: 502 });
  }
}
