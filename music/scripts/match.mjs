// Turning "what some other catalogue calls a track" into a netease song id.
//
// Two halves, both learned the hard way:
//
//   1. search — netease throttles per ip, and the endpoints do not all throttle
//      together. A burst of /weapi/cloudsearch/pc POSTs earns 405 while the GET
//      /api/cloudsearch/pc and /api/search/suggest/web still answer 200. So search
//      is a ladder: cheapest-decent first, next rung on rate limits, and remember
//      the rung that worked so the next track does not re-pay for the blocked one.
//
//   2. match — a title alone is a trap: "Live", "Remastered 2009", "(Radio Edit)",
//      "feat. X", Japanese vs romanised titles, and covers by other artists all
//      score high on strings and land on the wrong recording. Score on three
//      independent things and only accept when they agree: title, artist, duration.
//      The userscript this replaces required "title AND artist match" — this adds
//      duration as the tiebreaker and refuses when the duration disagrees.
import { api, apiGet, norm, sleep } from './ncm.mjs';

/* ── normalising ─────────────────────────────────────────────────────────── */

// Suffixes that describe a version rather than the song. Stripping them makes
// "Blackbird - Remastered 2009" find "Blackbird (Remastered)", which is the same
// recording; it does NOT strip "Remix", "Live" or "Acoustic", which are not.
const VERSION_SUFFIX = /\s*-\s*(remaster(?:ed)?|digital remaster|single version|album version|mono|stereo)\b[^-]*$/g;
const VERSION_PAREN = /\s*[([][\s]*(remaster(?:ed)?|deluxe|expanded|explicit)\b[^)\]]*[)\]]/g;
// "So What (feat. John Coltrane, ...)" is "So What": featured players are credits, not title.
const FEATURE_PAREN = /\s*[([][\s]*(?:feat|ft|with)\.?\s[^)\]]*[)\]]/gi;

export const normName = (s) =>
  String(s ?? '')
    .toLowerCase()
    .normalize('NFKC')
    .replace(VERSION_SUFFIX, '')
    .replace(VERSION_PAREN, ' ')
    .replace(FEATURE_PAREN, ' ')
    .replace(/[’'`´]/g, "'")
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

/** Spotify writes "Dr. Dre, Snoop Dogg" and escapes literal commas as "\,". */
export const splitArtists = (s) =>
  String(s ?? '')
    .replace(/\\,/g, '\u0001')
    .split(/\s*[,&/]\s*|\s+(?:feat|ft)\.?\s+/i)
    .map((x) => x.replace(/\u0001/g, ',').trim())
    .filter(Boolean);

const bigrams = (s) => {
  const t = normName(s).replace(/ /g, '');
  const m = new Map();
  for (let i = 0; i < t.length - 1; i++) {
    const g = t.slice(i, i + 2);
    m.set(g, (m.get(g) || 0) + 1);
  }
  return m;
};

/** Sørensen–Dice over character bigrams: 0..1, script-agnostic, order-blind-ish. */
export function similarity(a, b) {
  const A = bigrams(a);
  const B = bigrams(b);
  let shared = 0;
  let total = 0;
  for (const [g, n] of A) {
    total += n;
    if (B.has(g)) shared += Math.min(n, B.get(g));
  }
  for (const n of B.values()) total += n;
  return total ? (2 * shared) / total : 0;
}

/* ── scoring one candidate ───────────────────────────────────────────────── */

const ARTIST_EXACT = 1;
const ARTIST_INSIDE = 0.8; // "Beatles" vs "The Beatles", "坂本龍一" vs "坂本龍一, Jaques Morelenbaum"

/** How well do the wanted artists line up with the candidate's? 0..1 */
export function artistScore(candArtists, wantArtist) {
  const want = splitArtists(wantArtist).map(normName).filter(Boolean);
  if (!want.length) return 0;
  const have = (candArtists || []).map((a) => normName(a?.name ?? a)).filter(Boolean);
  if (!have.length) return 0;
  let best = 0;
  for (const w of want) {
    for (const h of have) {
      if (h === w) best = Math.max(best, ARTIST_EXACT);
      else if (h.includes(w) || w.includes(h)) best = Math.max(best, ARTIST_INSIDE);
    }
  }
  return best;
}

/**
 * Score a candidate against a wanted track.
 *   title     0..1   dice over normalised titles
 *   artist    0..1   1 when the artist *id* matches, else name similarity
 *   album     0..1   dice over normalised album names, null when either side has none
 *   duration  seconds apart, or null when either side has no length
 *   score     one number for ranking; only `verdict` decides
 *
 * Artist identity beats artist spelling: netease lists YMO as
 * イエロー・マジック・オーケストラ, so "YELLOW MAGIC ORCHESTRA" scores 0 on strings and
 * 1 on ids. `want.artistId` is filled in by resolve() once per artist.
 */
export function score(cand, want) {
  const title = similarity(cand.name, want.name);
  const byName = artistScore(cand.artists, want.artist ?? (want.artists || []).join(', '));
  const ids = (cand.artists || []).map((a) => String(a?.id ?? '')).filter(Boolean);
  const byId = want.artistId && ids.includes(String(want.artistId)) ? 1 : 0;
  const artist = Math.max(byName, byId);
  const candAlbum = cand.album?.name ?? cand.album ?? '';
  const album = want.album && candAlbum ? similarity(candAlbum, want.album) : null;
  const duration =
    want.durationMs && cand.durationMs ? Math.abs(cand.durationMs - want.durationMs) / 1000 : null;
  return {
    title: +title.toFixed(3),
    artist: +artist.toFixed(2),
    byId: Boolean(byId),
    album: album === null ? null : +album.toFixed(2),
    duration: duration === null ? null : +duration.toFixed(1),
    score: +(title * 100 + artist * 40 + (album ?? 0) * 15 - Math.min(duration ?? 15, 40) * 1.5).toFixed(1),
  };
}

/**
 * Accept or not. Deliberately conservative: a wrongly hearted song is worse than a
 * reported miss the caller can look at.
 *
 * The hard case is the same title performed by somebody else — "East of the Sun"
 * exists as Monk's quartet and as Sinatra with Tommy Dorsey, identical length,
 * identical title. A title+duration match alone therefore proves nothing; without
 * artist agreement we need the *release* to agree too.
 */
export function verdict(s) {
  const { title, artist, album, duration, byId } = s;
  const close = duration === null ? 12 : duration;
  if (title >= 0.86 && artist >= ARTIST_INSIDE && close <= 12) return true; // usual case
  if (title >= 0.93 && artist >= ARTIST_EXACT && (duration === null || duration <= 6)) return true;
  if (title >= 0.98 && artist >= ARTIST_INSIDE && (duration === null || duration <= 6)) return true;
  // credits differ (romanisation, "feat.", compilation credit) — demand the album,
  // unless the artist id already proved who it is.
  if (byId && title >= 0.9 && (duration === null || duration <= 15)) return true;
  if (title >= 0.98 && artist === 0 && (album ?? 0) >= 0.7 && (duration === null || duration <= 5)) return true;
  if (title >= 0.95 && artist === 0 && (album ?? 0) >= 0.5 && duration !== null && duration <= 1.5) return true;
  return false;
}

/* ── artist identity ─────────────────────────────────────────────────────── */

// Normalised artist name → id (or null). One lookup per artist per process: a
// playlist repeats the same dozen names, and each lookup is a throttled request.
const artistIds = new Map();

export async function resolveArtistId(name, { cooldown = 30_000 } = {}) {
  const first = splitArtists(name)[0] || String(name || '');
  const key = normName(first);
  if (!key) return null;
  if (artistIds.has(key)) return artistIds.get(key);

  let found = null;
  try {
    const { items } = await search(first, { type: 'artist', limit: 6, cooldown });
    const scored = items
      .map((a) => ({ id: String(a.id), name: a.name, sim: similarity(a.name, first) }))
      .sort((a, b) => b.sim - a.sim);
    // 0.8 keeps "The Beatles"→"The Beatles" and "YMO"→"イエロー…" apart, which is
    // fine: a wrong id is worse than no id, the name path still runs without it.
    if (scored[0] && scored[0].sim >= 0.8) found = scored[0];
  } catch {
    found = null;
  }
  artistIds.set(key, found);
  return found;
}

/* ── the search ladder ───────────────────────────────────────────────────── */

const TYPES = { song: 1, album: 10, artist: 100, playlist: 1000 };
const keys = { 1: 'songs', 10: 'albums', 100: 'artists', 1000: 'playlists' };

const shapeSong = (s) => norm.track(s);

// Each rung: a name for reporting, and a function returning raw song objects.
// Order is "best ranking first, least-throttled last".
const RUNGS = [
  {
    name: 'cloudsearch-post',
    run: async (q, t, limit, offset) => {
      const r = await api('/cloudsearch/pc', { s: q, type: t, limit, offset, total: true });
      return ((r.result || {})[keys[t]]) || [];
    },
  },
  {
    name: 'cloudsearch-get',
    run: async (q, t, limit, offset) => {
      const r = await apiGet('/api/cloudsearch/pc', { s: q, type: t, limit, offset, total: true });
      return ((r.result || {})[keys[t]]) || [];
    },
  },
  {
    name: 'search-get',
    run: async (q, t, limit, offset) => {
      const r = await apiGet('/api/search/get', { s: q, type: t, limit, offset, total: true });
      return ((r.result || {})[keys[t]]) || [];
    },
  },
  {
    name: 'suggest-get',
    run: async (q, t, limit) => {
      const r = await apiGet('/api/search/suggest/web', { s: q });
      return ((r.result || {})[keys[t]]) || [];
    },
  },
];

// Whichever rung last worked, start there next time: if POST is blocked, every
// track after the first should not wait 60s to rediscover that.
let preferred = 0;

/**
 * Search, walking down the ladder when netease says "too fast".
 * Returns { items, rung }. Throws only when every rung was rate limited.
 */
export async function search(query, { type = 'song', limit = 10, offset = 0, cooldown = 30_000 } = {}) {
  const t = TYPES[type];
  if (!t) throw new Error(`type must be one of ${Object.keys(TYPES).join(', ')}`);

  let lastRateError = null;
  for (let i = 0; i < RUNGS.length; i++) {
    const rung = RUNGS[((preferred + i) % RUNGS.length + RUNGS.length) % RUNGS.length];
    try {
      const raw = await rung.run(query, t, limit, offset);
      preferred = RUNGS.indexOf(rung);
      return { items: raw, rung: rung.name };
    } catch (err) {
      if (err.auth) throw err;
      if (!err.rate) throw err;
      lastRateError = err;
      // One cooldown per rung is enough: after that, try the next door.
      if (i === 0) await sleep(cooldown);
    }
  }
  const err = new Error(`${lastRateError?.message || 'all search endpoints rate limited'} — all rungs blocked`);
  err.rate = true;
  throw err;
}

/** Search for songs and hand back the normalised shape. */
export async function searchSongs(query, { limit = 10 } = {}) {
  const { items, rung } = await search(query, { type: 'song', limit });
  return { songs: items.map(shapeSong), rung };
}

/* ── resolving a list ────────────────────────────────────────────────────── */

/**
 * Resolve a list of wanted tracks to netease ids.
 *
 * wanted: [{ name, artists?: [..] | artist?: string, album?, durationMs? }]
 * Returns { matched, unmatched, calls } where matched keeps input order:
 *   { ...want, match: { id, name, artists, durationMs }, score, rung }
 */
export async function resolve(list, { limit = 12, cooldown = 30_000, onEach } = {}) {
  const matched = [];
  const unmatched = [];
  let calls = 0;

  for (const want of list) {
    const artist = want.artist ?? (want.artists || []).join(', ');
    // Who this artist *is* on netease, not how they spelled it here.
    const artistHit = await resolveArtistId(artist, { cooldown });
    const wantPlus = { ...want, artist, artistId: artistHit?.id };
    const queries = [
      [want.name, splitArtists(artist)[0]].filter(Boolean).join(' '),
      normName(want.name),
    ];

    let best = null;
    let rung = null;
    for (const q of queries) {
      let songs = [];
      let r = null;
      try {
        ({ songs, rung } = await searchSongs(q, { limit }));
        calls++;
      } catch (err) {
        if (err.rate) {
          unmatched.push({ ...want, reason: 'rate-limited' });
          break;
        }
        throw err;
      }
      for (const s of songs) {
        const sc = score(s, wantPlus);
        if (!best || sc.score > best.score.score) best = { song: s, score: sc };
      }
      if (best && verdict(best.score)) break;
      // Stop early only when the artist's own recording was already in the results:
      // there is nothing better to find. Otherwise the name-only query may still
      // surface them ("So What Miles Davis" ranks a Bill Evans cover first).
      if (songs.length && (!wantPlus.artistId || best?.score.byId)) break;
    }

    const row = best && verdict(best.score)
      ? { ...want, match: best.song, score: best.score, rung, artistId: artistHit?.id ?? null, ok: true }
      : { ...want, match: best?.song || null, score: best?.score || null, rung, artistId: artistHit?.id ?? null, ok: false, reason: 'no confident match' };

    (row.ok ? matched : unmatched).push(row);
    if (onEach) onEach(row, { matched: matched.length, unmatched: unmatched.length });
  }

  return { matched, unmatched, calls };
}

/** Search results → the one-line shape a report wants. */
export const brief = (t) => ({
  id: t.id,
  name: t.name,
  artists: (t.artists || []).map((a) => a.name ?? a),
  album: t.album?.name ?? t.album ?? '',
  durationMs: t.durationMs ?? null,
});
