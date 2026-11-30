import { validateNetkeibaRaceId, validateNetkeibaUrl } from './security';

export const JRA_BRACKET_COLORS: Record<number, string> = {
  1: '#f8fafc', // White (Bordered)
  2: '#18181b', // Black
  3: '#dc2626', // Red
  4: '#2563eb', // Blue
  5: '#eab308', // Yellow
  6: '#16a34a', // Green
  7: '#ea580c', // Orange
  8: '#ec4899', // Pink
};

export const JRA_TRACK_CODES: Record<string, string> = {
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

export interface NetkeibaParsedRunner {
  post_position: number;
  bracket: number;
  name: string;
  jockey: string;
  morning_line_odds: number;
  silk_color: string;
}

export interface NetkeibaParsedRace {
  race_id: string;
  race_number: number;
  name: string;
  track_name: string;
  post_time?: string;
  race_date?: string;
  closes_at?: string;
  horses: NetkeibaParsedRunner[];
}

export interface NetkeibaDayRaceSummary {
  race_id: string;
  race_number: number;
  name: string;
  post_time: string;
  distance: string;
  runners_count: number;
  track_name: string;
  race_date?: string;
  closes_at?: string;
}

export interface NetkeibaDayVenue {
  code: string;
  name: string;
  kaisai_id: string;
  races: NetkeibaDayRaceSummary[];
}

export interface NetkeibaDayScanResult {
  kaisai_id: string;
  venue: string;
  date: string;
  default_venue_code: string;
  venues: NetkeibaDayVenue[];
  races: NetkeibaDayRaceSummary[];
}

async function fetchNetkeibaSafe(initialUrl: URL): Promise<Response> {
  let currentUrl = initialUrl;
  for (let hop = 0; hop <= 2; hop++) {
    const res = await fetch(currentUrl.toString(), {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        Accept: 'text/html,application/xhtml+xml',
      },
      redirect: 'manual',
      signal: AbortSignal.timeout(10000),
      next: { revalidate: 0 },
    });

    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get('location');
      if (!location) {
        throw new Error('Netkeiba redirect missing Location header');
      }
      const nextUrl = validateNetkeibaUrl(new URL(location, currentUrl).toString());
      if (!nextUrl) {
        throw new Error('Blocked unsafe redirect outside en.netkeiba.com');
      }
      currentUrl = nextUrl;
      continue;
    }

    return res;
  }
  throw new Error('Too many redirects fetching Netkeiba');
}

export async function parseNetkeibaRace(raceId: string): Promise<NetkeibaParsedRace> {
  const validRaceId = validateNetkeibaRaceId(raceId);
  if (!validRaceId) {
    throw new Error('Invalid Netkeiba race_id format (expected 12 digits)');
  }

  const targetUrl = new URL(`https://en.netkeiba.com/race/shutuba.html?race_id=${validRaceId}`);
  const res = await fetchNetkeibaSafe(targetUrl);

  if (!res.ok) {
    throw new Error(`Netkeiba returned status ${res.status} for race ${validRaceId}`);
  }

  const html = await res.text();

  // 1. Title & Race info
  const titleMatch = html.match(/<title>(.*?)<\/title>/i);
  const titleText = titleMatch ? titleMatch[1] : '';

  let raceName = '';
  if (titleText.includes('Field |')) {
    raceName = titleText.split('Field |')[0].trim();
  } else if (titleText.includes('|')) {
    raceName = titleText.split('|')[0].trim();
  }

  // If title before "Field |" was blank (e.g. maiden/allowance races), read from <dt class="Race_Name">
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

  const trackCode = validRaceId.slice(4, 6);
  const trackFromCode = JRA_TRACK_CODES[trackCode];
  const trackMatch = titleText.match(/R\d+\s+([A-Za-z]+)/);
  const track = trackFromCode || (trackMatch ? trackMatch[1] : 'Tokyo');

  const distMatch = html.match(/([TD]\d{3,4}m\([LR]\))/i);
  const distance = distMatch ? distMatch[1] : '';
  const trackName = `${track} Racecourse — ${distance}`.trim();

  // Post Time and Date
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
  } else {
    const dataDateMatch = html.match(/data-kaisaidate=["'](\d{8})["']/);
    if (dataDateMatch) {
      const d = dataDateMatch[1];
      raceDate = `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}`;
    }
  }

  let closesAt = '';
  if (raceDate && postTime) {
    try {
      closesAt = new Date(`${raceDate}T${postTime}:00+09:00`).toISOString();
    } catch {}
  }

  // 2. Shutuba Table
  const tableMatch = html.match(/<table[^>]*class=["'][^"']*Shutuba_Table[^"']*["'][^>]*>([\s\S]*?)<\/table>/i);
  if (!tableMatch) {
    throw new Error(`Could not find Shutuba_Table in netkeiba page for ${validRaceId}`);
  }

  const rows = tableMatch[1].match(/<tr[^>]*class=["'][^"']*HorseList[^"']*["'][^>]*>([\s\S]*?)<\/tr>/gi) || [];

  const horses: NetkeibaParsedRunner[] = [];

  rows.forEach((r, idx) => {
    const wakuCells = [...r.matchAll(/<td[^>]*class=["']Waku\d*["'][^>]*>(\d+)<\/td>/gi)].map(m => m[1]);
    const bracket = wakuCells[0] ? parseInt(wakuCells[0], 10) : Math.ceil((idx + 1) / 2);
    const postPos = wakuCells[1] ? parseInt(wakuCells[1], 10) : (wakuCells[0] ? parseInt(wakuCells[0], 10) : idx + 1);

    const horseMatch = r.match(/<dt[^>]*class=["']Horse[^"']*["'][^>]*>[\s\S]*?<a[^>]*>([\s\S]*?)<\/a>/i);
    let horseName = `Runner #${postPos}`;
    if (horseMatch) {
      horseName = horseMatch[1]
        .replace(/<[^>]+>/g, '')
        .replace(/&nbsp;/gi, '')
        .trim();
    }

    const jockeyMatch = r.match(/<td[^>]*class=["']Txt_L["'][^>]*>\s*([A-Za-z\.\s\-\']+?)\s*<\/td>/i);
    const jockey = jockeyMatch ? jockeyMatch[1].trim() : 'JRA Jockey';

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

  return {
    race_id: validRaceId,
    race_number: raceNum,
    name: raceName,
    track_name: trackName,
    post_time: postTime,
    race_date: raceDate,
    closes_at: closesAt,
    horses,
  };
}

export async function parseNetkeibaDayList(url: string): Promise<NetkeibaDayScanResult> {
  const validatedUrl = validateNetkeibaUrl(url);
  if (!validatedUrl) {
    throw new Error('URL must target https://en.netkeiba.com/race/...');
  }
  const normalizedUrl = validatedUrl.toString();

  // 1. Determine requested venue from query params or URL keywords
  const jyoMatch = normalizedUrl.match(/jyo_cd=(\d{2})/);
  let requestedVenueCode = jyoMatch ? jyoMatch[1] : '';

  if (!requestedVenueCode) {
    const lowerUrl = normalizedUrl.toLowerCase();
    for (const [code, name] of Object.entries(JRA_TRACK_CODES)) {
      if (lowerUrl.includes(name.toLowerCase())) {
        requestedVenueCode = code;
        break;
      }
    }
  }

  const kaisaiMatch = normalizedUrl.match(/kaisai_id=(\d{10})/);
  const urlKaisaiId = kaisaiMatch ? kaisaiMatch[1] : '';
  if (!requestedVenueCode && urlKaisaiId) {
    requestedVenueCode = urlKaisaiId.slice(4, 6);
  }

  const dateMatch = normalizedUrl.match(/kaisai_date=(\d{8})/);
  let dateStr = dateMatch ? dateMatch[1] : '';

  const res = await fetchNetkeibaSafe(validatedUrl);

  if (!res.ok) {
    throw new Error(`Netkeiba returned status ${res.status} for race list`);
  }

  const html = await res.text();

  // If dateStr still missing, find data-kaisaidate in html
  if (!dateStr || dateStr.length < 8) {
    const foundDate = html.match(/data-kaisaidate=["'](\d{8})["']/);
    if (foundDate) {
      dateStr = foundDate[1];
    }
  }

  // 2. Parse all RaceListDayWrap containers
  const dayWraps = html.split(/<div class=["']RaceListDayWrap["']/i);
  let targetWrap = '';

  // Look for wrap matching dateStr
  if (dateStr && dateStr.length === 8) {
    for (const wrap of dayWraps) {
      if (wrap.includes(`data-kaisaidate="${dateStr}"`) || wrap.includes(`data-kaisaidate='${dateStr}'`)) {
        targetWrap = wrap;
        break;
      }
    }
  }

  // Fallback: if not found, check if a wrap contains urlKaisaiId
  if (!targetWrap && urlKaisaiId) {
    for (const wrap of dayWraps) {
      if (wrap.includes(urlKaisaiId)) {
        targetWrap = wrap;
        break;
      }
    }
  }

  // Fallback: use whole html if day wraps split didn't isolate it
  const searchContent = targetWrap || html;

  const raceDate = dateStr && dateStr.length === 8
    ? `${dateStr.slice(0, 4)}-${dateStr.slice(4, 6)}-${dateStr.slice(6, 8)}`
    : '';

  // 3. Extract venues from SlideBoxItems or RaceInfoTop inside the search content
  const slideItems = searchContent.split(/<div class=["']RaceList_SlideBoxItem["']/i);
  const venues: NetkeibaDayVenue[] = [];
  const seenKaisai = new Set<string>();

  for (const item of slideItems) {
    const topMatch = item.match(/<div id=["']RaceInfoTop(\d{10})["']>/i);
    if (!topMatch) continue;
    const kid = topMatch[1];
    if (seenKaisai.has(kid)) continue;
    seenKaisai.add(kid);

    const vCode = kid.slice(4, 6);
    const vName = JRA_TRACK_CODES[vCode] || `Track ${vCode}`;

    // Extract all race links for this kaisaiId
    const regex = new RegExp(`href=["'][^"']*race_id=(${kid}\\d{2})[^"']*["'][^>]*>([\\s\\S]*?)<\\/a>`, 'gi');
    const matches = [...item.matchAll(regex)];

    const raceMap = new Map<string, NetkeibaDayRaceSummary>();
    for (const m of matches) {
      const rid = m[1];
      if (raceMap.has(rid)) continue;

      const rawText = m[2].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
      const parsed = rawText.match(/R(\d{1,2})\s+(.*?)\s+(\d{1,2}:\d{2})\s+([TDJ]\d{3,4}m)\s+(\d+)\s*Rnrs/i);

      if (parsed) {
        const rNum = parseInt(parsed[1], 10);
        const pTime = parsed[3];
        let closesAt = '';
        if (raceDate && pTime) {
          try {
            closesAt = new Date(`${raceDate}T${pTime}:00+09:00`).toISOString();
          } catch {}
        }

        raceMap.set(rid, {
          race_id: rid,
          race_number: rNum,
          name: parsed[2].trim(),
          post_time: pTime,
          distance: parsed[4],
          runners_count: parseInt(parsed[5], 10),
          track_name: `${vName} Racecourse — ${parsed[4]}`,
          race_date: raceDate,
          closes_at: closesAt,
        });
      } else {
        const numMatch = rawText.match(/\bR(\d{1,2})\b/);
        if (numMatch) {
          const rNum = parseInt(numMatch[1], 10);
          raceMap.set(rid, {
            race_id: rid,
            race_number: rNum,
            name: rawText || `Race ${rNum}`,
            post_time: '',
            distance: '',
            runners_count: 0,
            track_name: `${vName} Racecourse`,
            race_date: raceDate,
          });
        }
      }
    }

    const races = Array.from(raceMap.values()).sort((a, b) => a.race_number - b.race_number);
    if (races.length > 0) {
      venues.push({
        code: vCode,
        name: vName,
        kaisai_id: kid,
        races,
      });
    }
  }

  // 4. Select the default venue
  let selectedVenue = venues.find(v => v.code === requestedVenueCode);
  if (!selectedVenue && urlKaisaiId) {
    selectedVenue = venues.find(v => v.kaisai_id === urlKaisaiId);
  }
  if (!selectedVenue && venues.length > 0) {
    selectedVenue = venues[0];
  }

  const defaultVenueCode = selectedVenue ? selectedVenue.code : (requestedVenueCode || '05');

  return {
    kaisai_id: selectedVenue ? selectedVenue.kaisai_id : urlKaisaiId,
    venue: selectedVenue ? selectedVenue.name : (JRA_TRACK_CODES[defaultVenueCode] || 'Tokyo'),
    date: dateStr,
    default_venue_code: defaultVenueCode,
    venues,
    races: selectedVenue ? selectedVenue.races : [],
  };
}
