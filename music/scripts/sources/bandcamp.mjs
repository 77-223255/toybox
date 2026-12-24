// Bandcamp — one album or track page, straight to a tracklist.
//
// No search here on purpose: which Bandcamp release you want (Album of the Day,
// Essential Releases, a Best-of column, a link a human pasted) is a question for
// the agent and a web search, not for this file. This file answers exactly one
// question: given an album url, what are its tracks.
//
// The page ships the whole release as a json blob, so no scraping of the markup:
//
//   <script type="application/ld+json">   schema.org, has the track names
//   [data-tralbum]                        bandcamp's own payload: artist, title,
//                                         trackinfo[] with durations
//
// data-tralbum is the one to read — it carries durations, which is the signal the
// netease matcher needs to tell two pressings apart.
import { fetchPage, track, tracks, SourceError } from '../core.mjs';

const GATE = ['bandcamp.com', 300];

const unescapeHtml = (s) =>
  s
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&#x27;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');

// bandcamp sits behind a bot gate whose rule is inverted: a browser User-Agent
// from a non-browser TLS fingerprint gets a "Client Challenge" js page (3 kB,
// no tracklist), while a plain curl Agent from the same client is served the
// real 350 kB page. So: ask politely first, then admit what we are.
const CURL_UA = { 'User-Agent': 'curl/8.5.0', Accept: '*/*' };

async function readRelease(url) {
  const page = await fetchPage(url, { gate: GATE });
  const looksChallenged = page.text.includes('Client Challenge') || !page.text.includes('data-tralbum');
  if (!looksChallenged) return page;
  const retry = await fetchPage(url, { gate: GATE, headers: CURL_UA });
  return retry;
}

/** "artist.bandcamp.com/album/slug" | "https://…" | "artist/album" → a url */
function toUrl(raw) {
  const s = String(raw ?? '').trim();
  if (!s) throw new SourceError('bandcamp: empty id');
  if (/^https?:\/\//i.test(s)) return s;
  if (/^[a-z0-9-]+\.bandcamp\.com\//i.test(s)) return `https://${s}`;
  // "artist/album-slug" or "artist/track-slug" — the shorthand people paste from memory
  const m = s.match(/^([a-z0-9-]+)\/(album|track)\/([a-z0-9-]+)$/i);
  if (m) return `https://${m[1]}.bandcamp.com/${m[2]}/${m[3]}`;
  throw new SourceError(`bandcamp: not an album url: ${s}`, {
    hint: 'pass https://<artist>.bandcamp.com/album/<slug>, or artist/album/<slug>',
  });
}

function readTralbum(html) {
  const m = html.match(/data-tralbum="([^"]+)"/);
  if (!m) return null;
  try {
    return JSON.parse(unescapeHtml(m[1]));
  } catch {
    return null;
  }
}

export default {
  id: 'bandcamp',
  label: 'Bandcamp',

  async get(id, { limit = 0 } = {}) {
    const url = toUrl(id);
    const page = await readRelease(url);
    const tralbum = readTralbum(page.text);
    if (!tralbum) {
      throw new SourceError('bandcamp: page has no data-tralbum (not a release page?)', {
        url: page.url,
        hint: 'artist pages and label pages have no tracklist; open one release instead',
      });
    }

    const release = tralbum.current ?? {};
    const albumArtist = tralbum.artist ?? '';
    const isTrack = release.type === 'track';

    const list = tracks(
      (tralbum.trackinfo ?? []).map((t, i) =>
        track({
          // a track page has no per-track artist: the release credit is the artist
          artists: [t.artist || albumArtist].filter(Boolean),
          name: t.title,
          album: isTrack ? undefined : release.title,
          durationMs: Number.isFinite(t.duration) ? Math.round(t.duration * 1000) : undefined,
          id: t.track_id ? String(t.track_id) : `t${i + 1}`,
        }),
      ),
    );

    return {
      id: String(tralbum.id ?? ''),
      name: release.title ?? '',
      url: page.url.split('?')[0],
      by: albumArtist,
      releasedAt: tralbum.album_release_date ?? release.release_date ?? undefined,
      trackCount: list.length,
      tracks: limit > 0 ? list.slice(0, limit) : list,
    };
  },
};
