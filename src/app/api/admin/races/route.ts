import { NextResponse } from 'next/server';
import { getDb, runInTransaction } from '@/lib/db';
import crypto from 'node:crypto';
import {
  isValidHexColor,
  parseJsonBody,
  requireAdmin,
  sanitizeOptionalText,
  sanitizeText,
} from '@/lib/security';
import { type StreamType, validateAndNormalizeStreamUrl } from '@/lib/streams';

interface HorseInput {
  post_position?: unknown;
  name?: unknown;
  jockey?: unknown;
  silk_color?: unknown;
  morning_line_odds?: unknown;
}

export async function POST(request: Request) {
  try {
    const authError = requireAdmin(request);
    if (authError) return authError;

    const parsed = await parseJsonBody<{
      race_number?: unknown;
      name?: unknown;
      track_name?: unknown;
      stream_type?: unknown;
      stream_url?: unknown;
      post_time?: unknown;
      closes_at?: unknown;
      horses?: unknown;
    }>(request);
    if (!parsed.ok) return parsed.response;

    const {
      race_number,
      name,
      track_name,
      stream_type,
      stream_url,
      post_time,
      closes_at,
      horses,
    } = parsed.data;

    const raceNumber = Number(race_number);
    if (!Number.isInteger(raceNumber) || raceNumber < 1 || raceNumber > 99) {
      return NextResponse.json({ error: 'Race number must be an integer between 1 and 99' }, { status: 400 });
    }

    const cleanName = sanitizeText(name, 120);
    if (!cleanName) {
      return NextResponse.json({ error: 'Race name is required (1-120 characters)' }, { status: 400 });
    }

    const cleanTrack = sanitizeOptionalText(track_name, 120);
    if (cleanTrack === null) {
      return NextResponse.json({ error: 'Track name must be a string up to 120 characters' }, { status: 400 });
    }

    const cleanPostTime = sanitizeOptionalText(post_time, 20);
    if (cleanPostTime === null) {
      return NextResponse.json({ error: 'Post time must be a string up to 20 characters' }, { status: 400 });
    }

    let cleanClosesAt = '';
    if (closes_at !== undefined && closes_at !== null && closes_at !== '') {
      if (typeof closes_at !== 'string' || Number.isNaN(new Date(closes_at).getTime())) {
        return NextResponse.json({ error: 'closes_at must be a valid ISO timestamp' }, { status: 400 });
      }
      cleanClosesAt = new Date(closes_at).toISOString();
    }

    const sType = (stream_type ?? 'youtube') as StreamType;
    if (!['youtube', 'kick', 'none'].includes(sType)) {
      return NextResponse.json({ error: 'stream_type must be youtube, kick, or none' }, { status: 400 });
    }

    if (stream_url !== undefined && stream_url !== null && typeof stream_url !== 'string') {
      return NextResponse.json({ error: 'stream_url must be a string' }, { status: 400 });
    }
    const normalizedStream = validateAndNormalizeStreamUrl(sType, typeof stream_url === 'string' ? stream_url : '');
    if (!normalizedStream.ok) {
      return NextResponse.json({ error: normalizedStream.error }, { status: 400 });
    }

    if (!Array.isArray(horses) || horses.length < 3 || horses.length > 30) {
      return NextResponse.json({ error: 'A race must have between 3 and 30 horses' }, { status: 400 });
    }

    const seenPositions = new Set<number>();
    const validatedHorses: {
      post_position: number;
      name: string;
      jockey: string;
      silk_color: string;
      morning_line_odds: number;
    }[] = [];

    for (let i = 0; i < horses.length; i++) {
      const raw = horses[i];
      if (typeof raw !== 'object' || raw === null) {
        return NextResponse.json({ error: `Invalid runner object at index ${i}` }, { status: 400 });
      }
      const h = raw as HorseInput;
      const postPos = h.post_position === undefined ? i + 1 : Number(h.post_position);
      if (!Number.isInteger(postPos) || postPos < 1 || postPos > 99) {
        return NextResponse.json({ error: `Invalid post_position for runner at index ${i}` }, { status: 400 });
      }
      if (seenPositions.has(postPos)) {
        return NextResponse.json({ error: `Duplicate post_position #${postPos}` }, { status: 400 });
      }
      seenPositions.add(postPos);

      const hName = sanitizeText(h.name, 80);
      if (!hName) {
        return NextResponse.json({ error: `Runner #${postPos} requires a valid name` }, { status: 400 });
      }

      const hJockey = sanitizeOptionalText(h.jockey, 80);
      if (hJockey === null) {
        return NextResponse.json({ error: `Runner #${postPos} jockey must be a string up to 80 characters` }, { status: 400 });
      }

      const hColor = h.silk_color === undefined || h.silk_color === '' ? '#3b82f6' : h.silk_color;
      if (!isValidHexColor(hColor)) {
        return NextResponse.json({ error: `Runner #${postPos} silk_color must be a 6-digit hex color` }, { status: 400 });
      }

      const odds = h.morning_line_odds === undefined ? 3.0 : Number(h.morning_line_odds);
      if (!Number.isFinite(odds) || odds < 1.0 || odds > 9999) {
        return NextResponse.json({ error: `Runner #${postPos} morning_line_odds must be between 1.0 and 9999` }, { status: 400 });
      }

      validatedHorses.push({
        post_position: postPos,
        name: hName,
        jockey: hJockey || 'TBD Jockey',
        silk_color: hColor.trim(),
        morning_line_odds: Math.round(odds * 100) / 100,
      });
    }

    const db = await getDb();
    const raceId = `race_${crypto.randomUUID()}`;

    await runInTransaction(db, async tx => {
      await tx.batch([
        {
          sql: `
            INSERT INTO races (id, race_number, name, track_name, stream_type, stream_url, status, post_time, closes_at)
            VALUES (?, ?, ?, ?, ?, ?, 'OPEN', ?, ?)
          `,
          args: [
            raceId,
            raceNumber,
            cleanName,
            cleanTrack || 'Standard Turf Course',
            sType,
            normalizedStream.storedUrl,
            cleanPostTime,
            cleanClosesAt,
          ],
        },
        ...validatedHorses.map(h => ({
          sql: `
            INSERT INTO horses (id, race_id, post_position, name, jockey, silk_color, morning_line_odds)
            VALUES (?, ?, ?, ?, ?, ?, ?)
          `,
          args: [
            `h_${raceId}_${h.post_position}`,
            raceId,
            h.post_position,
            h.name,
            h.jockey,
            h.silk_color,
            h.morning_line_odds,
          ],
        })),
      ]);
    });

    return NextResponse.json({ message: 'Race created successfully', race_id: raceId });
  } catch (error) {
    console.error('Create race error:', error);
    return NextResponse.json({ error: 'Failed to create race' }, { status: 500 });
  }
}
