export type StreamType = 'youtube' | 'kick' | 'none';

export type NormalizedStream =
  | {
      ok: true;
      storedUrl: string;
      embedUrl: string;
      externalUrl: string;
    }
  | {
      ok: false;
      error: string;
    };

const KICK_CHANNEL_RE = /^[a-zA-Z0-9_-]{2,50}$/;
const YOUTUBE_ID_RE = /^[a-zA-Z0-9_-]{11}$/;
const EXPLICIT_SCHEME_RE = /^[a-zA-Z][a-zA-Z0-9+.-]*:/;

const KICK_HOSTS = new Set(['kick.com', 'www.kick.com', 'player.kick.com']);
const YOUTUBE_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'youtube-nocookie.com',
  'www.youtube-nocookie.com',
  'youtu.be',
]);

function parseHttpsUrl(raw: string, allowedBareHosts: Set<string>): URL | null {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.startsWith('//')) return null;

  let candidate = trimmed;
  if (EXPLICIT_SCHEME_RE.test(trimmed)) {
    if (!/^https:\/\//i.test(trimmed)) {
      return null;
    }
  } else {
    const firstSegment = trimmed.split('/')[0].toLowerCase();
    if (!allowedBareHosts.has(firstSegment)) {
      return null;
    }
    candidate = `https://${trimmed}`;
  }

  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'https:') return null;
    if (parsed.username || parsed.password || parsed.port) return null;
    if (!allowedBareHosts.has(parsed.hostname.toLowerCase())) return null;
    return parsed;
  } catch {
    return null;
  }
}

/**
 * Validates and normalizes Kick or YouTube stream inputs to canonical HTTPS URLs.
 * Rejects unsafe schemes (e.g. javascript:, data:, http:) and non-allowlisted hosts.
 */
export function validateAndNormalizeStreamUrl(
  streamType: StreamType,
  rawUrl: string
): NormalizedStream {
  if (streamType === 'none') {
    return { ok: true, storedUrl: '', embedUrl: '', externalUrl: '' };
  }

  const trimmed = typeof rawUrl === 'string' ? rawUrl.trim() : '';
  if (!trimmed) {
    return { ok: true, storedUrl: '', embedUrl: '', externalUrl: '' };
  }

  if (streamType === 'kick') {
    let channel = '';
    if (KICK_CHANNEL_RE.test(trimmed)) {
      channel = trimmed;
    } else {
      const parsed = parseHttpsUrl(trimmed, KICK_HOSTS);
      if (!parsed) {
        return { ok: false, error: 'Kick stream must be a valid channel name or https://kick.com URL' };
      }
      const segments = parsed.pathname.split('/').filter(Boolean);
      const first = segments[0] || '';
      if (!KICK_CHANNEL_RE.test(first)) {
        return { ok: false, error: 'Invalid Kick channel name in stream URL' };
      }
      channel = first;
    }

    return {
      ok: true,
      storedUrl: `https://player.kick.com/${channel}`,
      embedUrl: `https://player.kick.com/${channel}?autoplay=true&muted=false`,
      externalUrl: `https://kick.com/${channel}`,
    };
  }

  if (streamType === 'youtube') {
    const parsed = parseHttpsUrl(trimmed, YOUTUBE_HOSTS);
    if (!parsed) {
      return { ok: false, error: 'YouTube stream must be a valid https://youtube.com or https://youtu.be URL' };
    }

    const host = parsed.hostname.toLowerCase();
    const segments = parsed.pathname.split('/').filter(Boolean);
    let videoId = '';

    if (host === 'youtu.be') {
      videoId = segments[0] || '';
    } else if (parsed.pathname === '/watch') {
      videoId = parsed.searchParams.get('v') || '';
    } else if (segments[0] === 'embed' || segments[0] === 'live' || segments[0] === 'shorts') {
      videoId = segments[1] || '';
    }

    if (!YOUTUBE_ID_RE.test(videoId)) {
      return { ok: false, error: 'Could not extract a valid 11-character YouTube video ID' };
    }

    return {
      ok: true,
      storedUrl: `https://www.youtube-nocookie.com/embed/${videoId}`,
      embedUrl: `https://www.youtube-nocookie.com/embed/${videoId}?autoplay=1&mute=0`,
      externalUrl: `https://www.youtube.com/watch?v=${videoId}`,
    };
  }

  return { ok: false, error: 'Invalid stream type' };
}
