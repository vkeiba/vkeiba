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

export async function parseNetkeibaRace(raceId: string): Promise<NetkeibaParsedRace> {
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
    throw new Error(`Netkeiba returned status ${res.status} for race ${raceId}`);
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

  const trackCode = raceId.slice(4, 6);
  const trackFromCode = JRA_TRACK_CODES[trackCode];
  const trackMatch = titleText.match(/R\d+\s+([A-Za-z]+)/);
  const track = trackFromCode || (trackMatch ? trackMatch[1] : 'Tokyo');

  const distMatch = html.match(/([TD]\d{3,4}m\([LR]\))/i);
  const distance = distMatch ? distMatch[1] : '';
  const trackName = `${track} Racecourse — ${distance}`.trim();

  // 2. Shutuba Table
  const tableMatch = html.match(/<table[^>]*class=["'][^"']*Shutuba_Table[^"']*["'][^>]*>([\s\S]*?)<\/table>/i);
  if (!tableMatch) {
    throw new Error(`Could not find Shutuba_Table in netkeiba page for ${raceId}`);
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
    race_id: raceId,
    race_number: raceNum,
    name: raceName,
    track_name: trackName,
    horses,
  };
}

export async function parseNetkeibaDayList(url: string): Promise<NetkeibaDayScanResult> {
  // 1. Determine requested venue from query params or URL keywords
  const jyoMatch = url.match(/jyo_cd=(\d{2})/);
  let requestedVenueCode = jyoMatch ? jyoMatch[1] : '';

  if (!requestedVenueCode) {
    const lowerUrl = url.toLowerCase();
    for (const [code, name] of Object.entries(JRA_TRACK_CODES)) {
      if (lowerUrl.includes(name.toLowerCase())) {
        requestedVenueCode = code;
        break;
      }
    }
  }

  const kaisaiMatch = url.match(/kaisai_id=(\d{10})/);
  const urlKaisaiId = kaisaiMatch ? kaisaiMatch[1] : '';
  if (!requestedVenueCode && urlKaisaiId) {
    requestedVenueCode = urlKaisaiId.slice(4, 6);
  }

  const dateMatch = url.match(/kaisai_date=(\d{8})/);
  let dateStr = dateMatch ? dateMatch[1] : '';
  if (!dateStr && urlKaisaiId) {
    dateStr = urlKaisaiId.slice(0, 4);
  }

  const res = await fetch(url, {
    headers: {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
      Accept: 'text/html,application/xhtml+xml',
    },
    next: { revalidate: 0 },
  });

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
        raceMap.set(rid, {
          race_id: rid,
          race_number: rNum,
          name: parsed[2].trim(),
          post_time: parsed[3],
          distance: parsed[4],
          runners_count: parseInt(parsed[5], 10),
          track_name: `${vName} Racecourse — ${parsed[4]}`,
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
