import { NextResponse } from 'next/server';

const ADMIN_SECRET = process.env.ADMIN_KEY || 'vkeiba2026';

const JRA_BRACKET_COLORS: Record<number, string> = {
  1: '#f8fafc', // White (Bordered)
  2: '#18181b', // Black
  3: '#dc2626', // Red
  4: '#2563eb', // Blue
  5: '#eab308', // Yellow
  6: '#16a34a', // Green
  7: '#ea580c', // Orange
  8: '#ec4899', // Pink
};

export async function POST(request: Request) {
  try {
    const adminKey = request.headers.get('x-admin-key');
    if (adminKey !== ADMIN_SECRET) {
      return NextResponse.json({ error: 'Unauthorized: Invalid Admin Secret' }, { status: 401 });
    }

    const { url } = await request.json();
    if (!url || typeof url !== 'string') {
      return NextResponse.json({ error: 'Valid netkeiba race URL or race ID is required' }, { status: 400 });
    }

    // Extract race_id from URL or raw ID
    let raceId = '';
    const match = url.match(/race_id=([0-9a-zA-Z]+)/);
    if (match) {
      raceId = match[1];
    } else {
      const idMatch = url.match(/\b(20\d{10})\b/);
      if (idMatch) {
        raceId = idMatch[1];
      }
    }

    if (!raceId) {
      return NextResponse.json(
        { error: 'Could not detect race_id from the link. Make sure the link contains ?race_id=...' },
        { status: 400 }
      );
    }

    // Always fetch from en.netkeiba.com for clean English names
    const targetUrl = `https://en.netkeiba.com/race/shutuba.html?race_id=${raceId}`;

    const res = await fetch(targetUrl, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        Accept: 'text/html,application/xhtml+xml',
      },
      next: { revalidate: 0 },
    });

    if (!res.ok) {
      return NextResponse.json(
        { error: `Netkeiba returned status ${res.status}. Could not fetch race card.` },
        { status: res.status }
      );
    }

    const html = await res.text();

    // 1. Parse Title & Race Info
    const titleMatch = html.match(/<title>(.*?)<\/title>/i);
    const titleText = titleMatch ? titleMatch[1] : '';

    let raceName = '';
    if (titleText.includes('Field |')) {
      raceName = titleText.split('Field |')[0].trim();
    } else if (titleText.includes('|')) {
      raceName = titleText.split('|')[0].trim();
    }

    if (!raceName) {
      const dtMatch = html.match(/<dt[^>]*class=["'][^"']*Race_Name[^"']*["'][^>]*>([\s\S]*?)<\/dt>/i);
      if (dtMatch) {
        raceName = dtMatch[1].replace(/<[^>]+>/g, '').trim();
      }
    }

    const rNumMatch = titleText.match(/\bR(\d{1,2})\b/i);
    const raceNum = rNumMatch ? parseInt(rNumMatch[1], 10) : 11;

    if (!raceName) {
      raceName = `Race ${raceNum}`;
    }

    const JRA_TRACK_CODES: Record<string, string> = {
      '01': 'Sapporo',
      '02': 'Hakodate',
      '03': 'Fukushima',
      '04': 'Niigata',
      '05': 'Tokyo',
      '06': 'Nakayama',
      '07': 'Chukyo',
      '08': 'Kyoto',
      '09': 'Hanshin',
      '10': 'Kokura',
    };

    const trackCode = raceId.slice(4, 6);
    const trackFromCode = JRA_TRACK_CODES[trackCode];
    const trackMatch = titleText.match(/R\d+\s+([A-Za-z]+)/);
    const track = trackFromCode || (trackMatch ? trackMatch[1] : 'Tokyo');

    const distMatch = html.match(/([TD]\d{3,4}m\([LR]\))/i);
    const distance = distMatch ? distMatch[1] : '';
    const trackName = `${track} Racecourse — ${distance}`.trim();

    // Parse Post Time and Date
    const timeMatch = html.match(/<dd[^>]*class=["'][^"']*Race_Data[^"']*["'][^>]*>\s*(\d{1,2}:\d{2})/i);
    const postTime = timeMatch ? timeMatch[1].trim() : '';

    const MONTHS: Record<string, string> = {
      jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06',
      jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12',
    };

    let raceDate = '';
    const titleDateMatch = titleText.match(/(\d{1,2})\s+([A-Za-z]{3})\s+(\d{4})/i);
    if (titleDateMatch) {
      const day = titleDateMatch[1].padStart(2, '0');
      const month = MONTHS[titleDateMatch[2].toLowerCase()] || '01';
      const year = titleDateMatch[3];
      raceDate = `${year}-${month}-${day}`;
    }

    let closesAt = '';
    if (raceDate && postTime) {
      try {
        closesAt = new Date(`${raceDate}T${postTime}:00+09:00`).toISOString();
      } catch {}
    }

    // 2. Parse Table Rows
    const tableMatch = html.match(/<table[^>]*class=["'][^"']*Shutuba_Table[^"']*["'][^>]*>([\s\S]*?)<\/table>/i);
    if (!tableMatch) {
      return NextResponse.json({ error: 'Could not find Shutuba_Table in netkeiba page.' }, { status: 422 });
    }

    const rows = tableMatch[1].match(/<tr[^>]*class=["'][^"']*HorseList[^"']*["'][^>]*>([\s\S]*?)<\/tr>/gi) || [];

    const horses: {
      post_position: number;
      bracket: number;
      name: string;
      jockey: string;
      morning_line_odds: number;
      silk_color: string;
    }[] = [];

    rows.forEach((r, idx) => {
      // Post position (PP) and Bracket (BK)
      const wakuCells = [...r.matchAll(/<td[^>]*class=["']Waku\d*["'][^>]*>(\d+)<\/td>/gi)].map(m => m[1]);
      const bracket = wakuCells[0] ? parseInt(wakuCells[0], 10) : Math.ceil((idx + 1) / 2);
      const postPos = wakuCells[1] ? parseInt(wakuCells[1], 10) : (wakuCells[0] ? parseInt(wakuCells[0], 10) : idx + 1);

      // Horse Name
      const horseMatch = r.match(/<dt[^>]*class=["']Horse[^"']*["'][^>]*>[\s\S]*?<a[^>]*>([\s\S]*?)<\/a>/i);
      let horseName = `Runner #${postPos}`;
      if (horseMatch) {
        // Strip out any nested img or tags and &nbsp;
        horseName = horseMatch[1]
          .replace(/<[^>]+>/g, '')
          .replace(/&nbsp;/gi, '')
          .trim();
      }

      // Jockey
      const jockeyMatch = r.match(/<td[^>]*class=["']Txt_L["'][^>]*>\s*([A-Za-z\.\s\-\']+?)\s*<\/td>/i);
      const jockey = jockeyMatch ? jockeyMatch[1].trim() : 'JRA Jockey';

      // Morning line odds
      const oddsMatch = r.match(/<td[^>]*class=["']Popular["'][^>]*>[\s\S]*?<span[^>]*>(.*?)<\/span>/i);
      let odds = 5.0;
      if (oddsMatch) {
        const parsed = parseFloat(oddsMatch[1].trim());
        if (!isNaN(parsed) && parsed > 0) odds = parsed;
      }

      const color = JRA_BRACKET_COLORS[bracket] || '#3b82f6';

      horses.push({
        post_position: postPos,
        bracket,
        name: horseName,
        jockey,
        morning_line_odds: odds,
        silk_color: color,
      });
    });

    if (horses.length === 0) {
      return NextResponse.json({ error: 'No runners could be parsed from the Shutuba table.' }, { status: 422 });
    }

    return NextResponse.json({
      message: 'Successfully imported race from netkeiba!',
      race: {
        race_number: raceNum,
        name: raceName,
        track_name: trackName,
        post_time: postTime,
        closes_at: closesAt,
        horses,
      },
    });
  } catch (error) {
    console.error('Netkeiba import error:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to import from netkeiba' },
      { status: 500 }
    );
  }
}
