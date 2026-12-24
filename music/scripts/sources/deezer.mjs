// Deezer — the only source here with a documented, key-less REST API.
//
//   /genre                        the 22 editorial genres
//   /editorial/<genre>/charts     that genre's editorial playlists
//   /playlist/<id>/tracks         tracklist, paged, limit <= 100
//
// Metadata only: the `preview` mp3 field comes back empty, so this source never
// yields audio. It is here for the catalogue and for a second editorial voice
// next to Apple's.
import { fetchJson, track, tracks, SourceError } from '../core.mjs';

const BASE = 'https://api.deezer.com';
const PAGE = 100; // the api's ceiling for /tracks
const GATE = ['api.deezer.com', 180]; // documented budget is 50 req / 5 s

const api = (path) => fetchJson(`${BASE}${path}`, { gate: GATE });

// genre list is tiny and never changes mid-run; fetch it once per process
let genreCache = null;
async function genres() {
  if (!genreCache) {
    const d = await api('/genre');
    genreCache = (d.data ?? []).filter((g) => g.id !== 0); // 0 is "All", not a genre
  }
  return genreCache;
}

const norm = (s) =>
  String(s).toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, ' ').trim();

/** Map free text to a genre id: exact, then prefix, then substring, then give up. */
async function findGenre(term) {
  const q = norm(term);
  if (!q) return null;
  const list = await genres();
  return (
    list.find((g) => norm(g.name) === q) ??
    list.find((g) => norm(g.name).startsWith(q) || q.startsWith(norm(g.name))) ??
    list.find((g) => norm(g.name).includes(q) || q.includes(norm(g.name))) ??
    null
  );
}

export default {
  id: 'deezer',
  label: 'Deezer',

  /** Editorial playlists for a genre term; falls back to free-text playlist search. */
  async search(term, { limit = 30 } = {}) {
    const genre = await findGenre(term);
    if (genre) {
      const d = await api(`/editorial/${genre.id}/charts`);
      const editorial = (d.playlists?.data ?? []).map((p) => ({
        id: String(p.id),
        name: p.title,
        url: p.link,
        trackCount: p.nb_tracks,
        by: `Deezer ${genre.name}`,
      }));
      if (editorial.length) return editorial.slice(0, limit);
    }

    // No genre match (or an empty chart): user-made playlists, clearly labelled as such.
    const d = await api(
      `/search/playlist?q=${encodeURIComponent(term)}&limit=${Math.min(limit, PAGE)}`,
    );
    return (d.data ?? []).map((p) => ({
      id: String(p.id),
      name: p.title,
      url: p.link,
      trackCount: p.nb_tracks,
      by: p.user?.name,
    }));
  },

  /** Playlist header + every track. Header and first page go out together. */
  async get(id, { limit = 0 } = {}) {
    const pid = String(id).match(/\d+/)?.[0];
    if (!pid) throw new SourceError(`deezer: not a playlist id: ${id}`);

    const [meta, first] = await Promise.all([
      api(`/playlist/${pid}`),
      api(`/playlist/${pid}/tracks?limit=${PAGE}`),
    ]);
    if (meta.error) throw new SourceError(`deezer: ${meta.error.message}`, { status: meta.error.code });

    const total = first.total ?? meta.nb_tracks ?? 0;
    const want = limit > 0 ? Math.min(limit, total) : total;

    // remaining pages in parallel — deezer has no bulk endpoint, but it is happy in parallel
    const pages = [];
    for (let index = PAGE; index < want; index += PAGE) {
      pages.push(api(`/playlist/${pid}/tracks?limit=${PAGE}&index=${index}`));
    }
    const rest = await Promise.all(pages);

    const raw = [...(first.data ?? []), ...rest.flatMap((p) => p.data ?? [])].slice(0, want);
    const list = tracks(
      raw.map((t) =>
        track({
          id: t.id,
          name: t.title,
          artists: [t.artist?.name],
          album: t.album?.title,
          durationMs: (t.duration ?? 0) * 1000, // deezer gives seconds
        }),
      ),
    );

    return {
      id: String(meta.id ?? pid),
      name: meta.title ?? '',
      url: meta.link,
      trackCount: meta.nb_tracks ?? total,
      tracks: list,
    };
  },
};
