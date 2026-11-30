import { NextResponse } from 'next/server';
import { parseNetkeibaRace } from '@/lib/netkeiba';
import {
  parseJsonBody,
  requireAdmin,
  validateNetkeibaRaceId,
  validateNetkeibaUrl,
} from '@/lib/security';

export const maxDuration = 60;

export async function POST(request: Request) {
  try {
    const authError = requireAdmin(request);
    if (authError) return authError;

    const parsed = await parseJsonBody<{ url?: unknown }>(request);
    if (!parsed.ok) return parsed.response;

    const rawInput = typeof parsed.data.url === 'string' ? parsed.data.url.trim() : '';
    if (!rawInput) {
      return NextResponse.json({ error: 'Valid netkeiba race URL or 12-digit race ID is required' }, { status: 400 });
    }

    let raceId = validateNetkeibaRaceId(rawInput);
    if (!raceId) {
      const validUrl = validateNetkeibaUrl(rawInput);
      if (!validUrl) {
        return NextResponse.json(
          { error: 'URL must target https://en.netkeiba.com/race/... or be a 12-digit race ID' },
          { status: 400 }
        );
      }
      raceId = validateNetkeibaRaceId(validUrl.searchParams.get('race_id'));
    }

    if (!raceId) {
      return NextResponse.json(
        { error: 'Could not detect a valid 12-digit race_id from the link.' },
        { status: 400 }
      );
    }

    const race = await parseNetkeibaRace(raceId);
    if (!race.horses || race.horses.length === 0) {
      return NextResponse.json({ error: 'No runners could be parsed from the Shutuba table.' }, { status: 422 });
    }

    return NextResponse.json({
      message: 'Successfully imported race from netkeiba!',
      race: {
        race_number: race.race_number,
        name: race.name,
        track_name: race.track_name,
        post_time: race.post_time || '',
        closes_at: race.closes_at || '',
        horses: race.horses,
      },
    });
  } catch (error) {
    console.error('Netkeiba import error:', error);
    return NextResponse.json({ error: 'Failed to import race from Netkeiba' }, { status: 502 });
  }
}
