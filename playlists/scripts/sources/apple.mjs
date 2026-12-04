// Apple Music — the editorial playlists, read off the public web pages.
//
// There is no open catalog API, but two pages ship everything and both work
// signed out:
//
//   /<storefront>/search?term=jazz       the playlist directory for a term
//   /<storefront>/playlist/pl.<id>       header + the whole tracklist
//
// Both put their payload in <script id="serialized-server-data">; the html
// around it is a client-rendered shell, so that blob is the only parse target.
//
// The storefront is whatever Apple geolocates to (a /us url from China is
// redirected to /cn), so it is discovered once and reused. Override with
// PLAYLISTS_STOREFRONT=us (or any two-letter code) to pin it.
import { fetchPage, finalUrl, track, tracks, SourceError } from '../core.mjs';

const HOST = 'music.apple.com';
const GATE = [HOST, 250]; // be a polite guest; the pages are big
const HOME = `https://${HOST}/`;

const SERIALIZED = /<script[^>]*id="serialized-server-data"[^>]*>([\s\S]*?)<\/script>/;

function readPayload(html) {
  const m = html.match(SERIALIZED);
  if (!m) return null;
  try {
    return JSON.parse(m[1])?.data?.[0]?.data ?? null;
  } catch {
    return null;
  }
}

let storefrontCache;
/** Two-letter storefront the site pinned us to, e.g. "cn". One request, then cached. */
async function storefront() {
  const pinned = process.env.PLAYLISTS_STOREFRONT;
  if (pinned) return pinned;
  if (storefrontCache) return storefrontCache;
  // HEAD: the redirect already tells us the storefront, and the home page is 2 MB.
  const code = new URL(await finalUrl(HOME, { gate: GATE })).pathname.split('/').filter(Boolean)[0] ?? '';
  return (storefrontCache = /^[a-z]{2}$/i.test(code) ? code : 'us');
}

const playlistId = (raw) => {
  const s = String(raw).trim();
  const hex = s.match(/pl\.([0-9a-f]{16,})/i)?.[1] ?? s.replace(/^pl\./, '');
  if (!/^[0-9a-f]{16,}$/i.test(hex)) {
    throw new SourceError(`apple: not a playlist id or url: ${raw}`, {
      hint: 'use the pl.xxxx id or the full https://music.apple.com/... url',
    });
  }
  return hex;
};

export default {
  id: 'apple',
  label: 'Apple Music',

  /** Playlists matching a term: the editorial shelf, with real titles and curator names. */
  async search(term, { limit = 30 } = {}) {
    const sf = await storefront();
    const page = await fetchPage(`${HOME}${sf}/search?term=${encodeURIComponent(term)}`, { gate: GATE });
    const sections = readPayload(page.text)?.sections ?? [];

    // Every search page carries exactly one shelf of playlists. Its absence means
    // we landed somewhere else (a dropped term redirects to the front page), which
    // is worth an error: the alternative is returning confident nonsense.
    const shelf = sections.find((s) => String(s.id ?? '').includes('playlist'));
    if (!shelf) {
      throw new SourceError('apple: no playlist shelf on the search page', {
        url: page.url,
        hint: 'retry, or pin the storefront with PLAYLISTS_STOREFRONT=us',
      });
    }

    const items = [];
    const seen = new Set();
    for (const item of shelf.items ?? []) {
      const desc = item.contentDescriptor;
      if (desc?.kind !== 'playlist' || !desc.url) continue;
      const id = desc.identifiers?.storeAdamID;
      const name = item.titleLinks?.[0]?.title ?? item.title;
      if (!id || !name || seen.has(id)) continue;
      seen.add(id);
      items.push({ id, name, url: desc.url, by: item.subtitleLinks?.[0]?.title });
    }

    return items.slice(0, limit);
  },

  /** Playlist header + full tracklist. One request: the page carries every track. */
  async get(id, { limit = 0 } = {}) {
    const raw = String(id).trim();
    const url = /^https?:\/\//i.test(raw)
      ? raw
      : `${HOME}${await storefront()}/playlist/pl.${playlistId(raw)}`;

    const page = await fetchPage(url, { gate: GATE });
    const payload = readPayload(page.text);
    const sections = payload?.sections ?? [];
    const header = sections.find((s) => s.itemKind === 'containerDetailHeaderLockup')?.items?.[0];

    if (!header) {
      throw new SourceError('apple: page has no playlist header (storefront or layout changed?)', {
        url: page.url,
        hint: 'pass a full https://music.apple.com/... playlist url',
      });
    }

    const list = tracks(
      sections
        .filter((s) => s.itemKind === 'trackLockup')
        .flatMap((s) => s.items ?? [])
        .map((t) => {
          // subtitleLinks are the individual artists; artistName is Apple's display
          // string, which collapses a quartet into one "A, B & C" line. Individual
          // names are what a catalogue search wants, so prefer them.
          const linked = (t.subtitleLinks ?? []).map((l) => l.title).filter(Boolean);
          return track({
            id: String(t.id ?? '').split(' - ').pop(), // "track-lockup - pl.x - 6812477282"
            name: t.title,
            artists: linked.length ? linked : [t.artistName],
            album: t.tertiaryLinks?.[0]?.title,
            durationMs: t.duration, // already milliseconds
          });
        }),
    );

    return {
      id: `pl.${playlistId(raw)}`,
      name: header.title ?? '',
      url: page.url.split('?')[0],
      trackCount: header.trackCount ?? list.length,
      tracks: limit > 0 ? list.slice(0, limit) : list,
    };
  },
};
