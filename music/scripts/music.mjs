#!/usr/bin/env node
// music — one small CLI over NetEase Cloud Music and public playlist catalogues.
// Every command prints a single JSON object on stdout; errors go to stderr with exit 1.
//
//   node music.mjs auth | me | search | songs | album | artist | playlist | lyrics
//                  | create | add | del | clear | rename | like | album-sub
//                  | sources | find | get | match
//
// Run `node music.mjs help` for the full list.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { SourceError } from './core.mjs';
import { api, apiGet, apiPost, authed, norm, chunk, SESSION_FILE, RATE_HINT } from './ncm.mjs';
import { search as searchLadder, resolve, brief } from './match.mjs';

const MIN_NODE = [26, 15, 1];
const node = process.versions.node.split('.').map(Number);
if (node[0] < MIN_NODE[0] || (node[0] === MIN_NODE[0] && (node[1] < MIN_NODE[1] || (node[1] === MIN_NODE[1] && node[2] < MIN_NODE[2])))) {
  console.error(`music: Node ${MIN_NODE.join('.')}+ is required (running ${process.versions.node})`);
  process.exit(1);
}

// Node's fetch ignores http(s)_proxy unless NODE_USE_ENV_PROXY was set at startup.
// Re-exec once so a plain `node music.mjs ...` also works behind a proxy.
if (
  !process.env.NODE_USE_ENV_PROXY &&
  (process.env.HTTPS_PROXY || process.env.HTTP_PROXY || process.env.ALL_PROXY)
) {
  const child = spawnSync(process.execPath, process.argv.slice(1), {
    stdio: 'inherit',
    env: { ...process.env, NODE_USE_ENV_PROXY: '1' },
  });
  process.exit(child.status ?? 1);
}

const TYPES = { song: 1, album: 10, artist: 100, playlist: 1000 };
const SEARCH_KEYS = { 1: 'songs', 10: 'albums', 100: 'artists', 1000: 'playlists' };

function die(msg, extra) {
  const out = { ok: false, error: msg };
  if (extra) Object.assign(out, extra);
  console.error(JSON.stringify(out, null, 2));
  process.exit(1);
}

function parseArgs(argv) {
  const args = [];
  const flags = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const key = a.slice(2);
      const next = argv[i + 1];
      if (next === undefined || next.startsWith('--')) flags[key] = true;
      else {
        flags[key] = next;
        i++;
      }
    } else args.push(a);
  }
  return { args, flags };
}

function requireAuth() {
  if (!authed) die(`not logged in: no MUSIC_U cookie (looked at $NCM_COOKIE, $NCM_SESSION, ${SESSION_FILE})`);
}

const SOURCES = path.join(path.dirname(fileURLToPath(import.meta.url)), 'sources');
const knownSources = () =>
  fs.readdirSync(SOURCES).filter((f) => f.endsWith('.mjs')).map((f) => f.slice(0, -4)).sort();
async function loadSource(id) {
  if (!knownSources().includes(id)) die(`unknown source: ${id}`, { have: knownSources() });
  const mod = await import(new URL(`sources/${id}.mjs`, import.meta.url));
  const source = mod.default;
  if (!source || typeof source.get !== 'function') die(`source ${id} has no get()`);
  return source;
}

async function trackByIds(ids) {
  const out = [];
  for (const part of chunk(ids, 100)) {
    const r = await api('/v3/song/detail', { c: JSON.stringify(part.map((id) => ({ id: String(id) }))) });
    out.push(...(r.songs || []).map(norm.track));
  }
  return out;
}

async function playlistFull(id) {
  const r = await api('/v6/playlist/detail', { id: String(id), n: 1000, s: 0 });
  const p = r.playlist;
  if (!p) throw new Error(`playlist ${id} not found`);
  return {
    id: String(p.id),
    name: p.name,
    trackCount: p.trackCount,
    creator: p.creator ? { id: String(p.creator.userId), name: p.creator.nickname } : null,
    updateTime: p.updateTime,
    url: `https://music.163.com/#/playlist?id=${p.id}`,
    tracks: (p.tracks || []).map(norm.track),
  };
}

const cmd = {
  help() {
    return {
      usage: 'node music.mjs <command> [args] [--flags]',
      commands: {
        sources: 'external playlist sources (deezer/apple/bandcamp)',
        'find <source> <term> [--limit 30]': 'search external playlists (deezer/apple)',
        'get <source> <id> [--limit 0]': 'external playlist/album tracks (0 = all)',
        auth: 'who is logged in (no args)',
        me: 'account + own playlists',
        'search <query>': '--type song|album|artist|playlist  --limit 10  (walks GET fallbacks when throttled)',
        'match --file tracks.json': 'resolve tracks (name/artists/album/durationMs) to song ids; --limit 12 --add <playlistId>',
        'like <songId...>': 'heart songs; --undo unhearts. ~20 in a row, then netease throttles',
        'artist-albums <artistId>': 'an artist discography (album ids) — the cheap way to find albums',
        'album-sub <albumId...>': 'save albums to the library; `album-sublist` lists them',
        'songs <id...> | --file ids.json': 'song details incl. popularity',
        'album <albumId> [--tracks]': 'album meta + track list',
        'artist <artistId> [--top 20]': 'artist meta + top songs',
        'playlist <playlistId>': 'playlist meta + tracks',
        'lyrics <songId>': 'lyrics (+ translation)',
        'create <name> [--private]': 'create a playlist',
        'add <playlistId> <songId...> | --file ids.json': 'append tracks',
        'del <playlistId> <songId...> | --file ids.json': 'remove tracks',
        'clear <playlistId>': 'remove every track',
        'rename <playlistId> <name>': 'rename a playlist',
      },
      auth: `cookie from $NCM_COOKIE, $NCM_SESSION, or ${SESSION_FILE}`,
    };
  },

  async sources() {
    const out = [];
    for (const id of knownSources()) {
      const s = await loadSource(id);
      out.push({ id: s.id ?? id, label: s.label ?? id, search: typeof s.search === 'function' });
    }
    return { ok: true, sources: out };
  },

  async find({ args, flags }) {
    const [source, ...rest] = args;
    const term = rest.join(' ').trim();
    if (!source || !term) die('find needs <source> <term>');
    const s = await loadSource(source);
    if (typeof s.search !== 'function') die(`${source} cannot search; pass an id to get`);
    const limit = Number(flags.limit ?? 30);
    const items = (await s.search(term, { limit })) ?? [];
    return { ok: true, source, query: term, count: items.length, items: limit > 0 ? items.slice(0, limit) : items };
  },

  async get({ args, flags }) {
    const [source, id] = args;
    if (!source || !id) die('get needs <source> <id>');
    const s = await loadSource(source);
    const limit = Number(flags.limit ?? 0);
    return { ok: true, source, ...(await s.get(id, { limit })) };
  },

  async auth() {
    if (!authed) return { ok: true, authed: false, session: SESSION_FILE };
    const r = await api('/nuser/account/get');
    const p = r.profile || {};
    return { ok: true, authed: true, uid: String(p.userId), nickname: p.nickname, session: SESSION_FILE };
  },

  async me({ flags }) {
    requireAuth();
    const acc = await api('/nuser/account/get');
    const uid = String(acc.profile.userId);
    const r = await api('/user/playlist', { uid, limit: 1000, offset: 0 });
    return {
      ok: true,
      uid,
      nickname: acc.profile.nickname,
      playlists: (r.playlist || []).map((p) => ({
        id: String(p.id),
        name: p.name,
        trackCount: p.trackCount,
        own: String(p.userId) === uid,
        special: { 0: 'liked', 5: 'created' }[String(p.specialType)] || null,
      })),
    };
  },

  async search({ args, flags }) {
    const query = args.join(' ');
    if (!query) die('search needs a query');
    const type = flags.type || 'song';
    const t = TYPES[type];
    if (!t) die(`--type must be one of ${Object.keys(TYPES).join(', ')}`);
    const limit = Number(flags.limit || 10);
    const offset = Number(flags.offset || 0);
    // The ladder in match.mjs walks POST → GET → suggest, and remembers which rung
    // worked, so a throttled session does not pay the cooldown once per track.
    let raw;
    let rung;
    try {
      ({ items: raw, rung } = await searchLadder(query, { type, limit, offset }));
    } catch (err) {
      die(err.message, err.rate ? { hint: RATE_HINT } : undefined);
    }
    const key = SEARCH_KEYS[t];
    const items = raw || [];
    const shaped =
      type === 'song'
        ? items.map(norm.track)
        : type === 'album'
          ? items.map((a) => ({
              id: String(a.id),
              name: a.name,
              artists: (a.artists || a.ar || []).map((x) => ({ id: String(x.id), name: x.name })),
              publishDate: a.publishTime ? new Date(a.publishTime).toISOString().slice(0, 10) : null,
              trackCount: a.size ?? null,
            }))
          : type === 'artist'
            ? items.map(norm.artist)
            : items.map((p) => ({
                id: String(p.id),
                name: p.name,
                trackCount: p.trackCount,
                creator: p.creator ? p.creator.nickname : null,
              }));
    const total = raw ? items.length : 0;
    return { ok: true, query, type, rung, total: total ?? shaped.length, items: shaped };
  },

  /**
   * Resolve a list of tracks to song ids — the step between `playlists get` and `add`.
   *
   * stdin: [{ name, artists: [..] }]  |  { tracks: [..] }  |  { ids: [..] }
   */
  async match({ args, flags }) {
    const raw = flags.file && flags.file !== '-'
      ? JSON.parse(fs.readFileSync(flags.file, 'utf8'))
      : JSON.parse(fs.readFileSync(0, 'utf8'));
    // A payload may carry the artist/album once at the top (bandcamp album pages,
    // hand-written lists) instead of on every track — inherit it rather than
    // handing every track an empty artist, which no scoring path can rescue.
    const albumArtist = raw.artist ?? raw.artists ?? null;
    const albumName = raw.album ?? null;
    const list = (Array.isArray(raw) ? raw : raw.tracks || raw.songs || [])
      .filter((t) => t && t.name)
      .map((t) => {
        const own = t.artists
          ? Array.isArray(t.artists) ? t.artists.map((a) => a.name ?? a) : [t.artists]
          : [t.artist].filter(Boolean);
        const artists = own.length ? own : albumArtist ? (Array.isArray(albumArtist) ? albumArtist.map((a) => a.name ?? a) : [albumArtist]) : [];
        return {
          name: String(t.name),
          artists,
          album: t.album?.name ?? t.album ?? albumName ?? undefined,
          durationMs: t.durationMs ?? t.duration ?? undefined,
          sourceId: t.id ?? undefined,
        };
      });
    if (!list.length) die('match needs tracks (each with a name)');

    const limit = Number(flags.limit || 12);
    const out = await resolve(list, {
      limit,
      onEach: flags.verbose
        ? (row, n) => console.log(`${n.matched + n.unmatched}/${list.length} ${row.ok ? 'ok  ' : 'miss'} ${row.name} → ${row.match ? row.match.name + ' (' + row.match.id + ')' : '-'}`)
        : undefined,
    });

    const songs = out.matched.map((r) => ({ ...brief(r.match), sourceId: r.sourceId, score: r.score }));
    const result = {
      ok: true,
      requested: list.length,
      matched: songs.length,
      unmatched: out.unmatched.length,
      songs,
      // A miss is only actionable with the best candidate and its score attached.
      misses: out.unmatched.map((r) => ({
        name: r.name,
        artists: r.artists,
        album: r.album,
        reason: r.reason,
        best: r.match ? { ...brief(r.match), score: r.score } : null,
      })),
    };

    if (flags.add) {
      const pid = String(flags.add);
      const ids = [...new Set(songs.map((s) => s.id))];
      const before = await playlistFull(pid);
      const have = new Set(before.tracks.map((t) => t.id));
      const fresh = ids.filter((id) => !have.has(id));
      if (fresh.length) {
        for (const part of chunk(fresh.reverse(), 200)) {
          await api('/playlist/manipulate/tracks', {
            op: 'add',
            pid,
            trackIds: JSON.stringify(part),
            imme: 'true',
          });
        }
      }
      const after = await playlistFull(pid);
      Object.assign(result, {
        playlist: { id: pid, added: fresh.length, skipped: ids.length - fresh.length, trackCount: after.trackCount },
      });
    }

    if (flags.out) fs.writeFileSync(flags.out, JSON.stringify(result, null, 2));
    return result;
  },

  /** Heart (or unheart) songs. Netease starts refusing after ~20 in a row. */
  async like({ args, flags }) {
    requireAuth();
    const undo = Boolean(flags.undo);
    const ids = args;
    if (!ids.length) die('like needs at least one song id (--undo to unheart)');
    const acc = await api('/nuser/account/get');
    const uid = String(acc.profile?.userId ?? '');
    const sent = [];
    for (const id of ids) {
      const r = await apiGet('/api/radio/like', { alg: 'itembased', trackId: id, like: undo ? 'false' : 'true', time: '3' }, { retries: 0 });
      sent.push({ id, code: r.code, playlistId: r.playlistId });
    }
    const after = uid ? await apiGet('/api/song/like/get', { uid }).catch(() => ({})) : {};
    return { ok: true, liked: !undo, count: sent.length, responses: sent, likelistSize: (after.ids || []).length || undefined };
  },

  /** Every album of an artist, with ids — one call per 100 albums, not throttled like search. */
  async 'artist-albums'({ args }) {
    const id = args[0];
    if (!id) die('artist-albums needs an artist id');
    const out = [];
    for (let page = 0, more = true; more && page < 20; page++) {
      const r = await apiGet(`/api/artist/albums/${id}`, { limit: 100, offset: page * 100 });
      const list = r.hotAlbums || [];
      out.push(...list.map((a) => ({
        id: String(a.id),
        name: a.name,
        year: a.publishTime ? new Date(a.publishTime).getFullYear() : null,
        trackCount: a.size ?? null,
      })));
      more = Boolean(r.more) && list.length === 100;
    }
    return { ok: true, artistId: String(id), count: out.length, albums: out };
  },

  /** Albums already saved to the library. */
  async 'album-sublist'({ flags }) {
    requireAuth();
    const out = [];
    for (let page = 0, more = true; more && page < 60; page++) {
      const r = await apiGet('/api/album/sublist', { limit: 100, offset: page * 100 });
      const list = r.data || [];
      out.push(...list.map((a) => ({
        id: String(a.id),
        name: a.name,
        artists: (a.artists || []).map((x) => x.name),
        trackCount: a.size ?? null,
      })));
      more = Boolean(r.hasMore) && list.length === 100;
    }
    return { ok: true, count: out.length, albums: out };
  },

  /** Save albums to the library (idempotent-ish: re-saving an album re-adds it). */
  async 'album-sub'({ args, flags }) {
    requireAuth();
    const ids = flags.file ? readIdFile(flags.file) : args;
    if (!ids.length) die('album-sub needs album ids');
    const sent = [];
    for (const id of ids) {
      const r = await apiPost('/api/album/sub', { id }, { retries: 0 }).catch((e) => ({ code: 'error', message: e.message }));
      sent.push({ id, code: r.code, message: r.message });
    }
    return { ok: true, requested: ids.length, saved: sent.filter((s) => s.code === 200).length, responses: sent };
  },

  async songs({ args, flags }) {
    const ids = flags.file ? readIdFile(flags.file) : args;
    if (!ids.length) die('songs needs at least one id');
    return { ok: true, songs: await trackByIds(ids) };
  },

  async album({ args, flags }) {
    const id = args[0];
    if (!id) die('album needs an album id');
    const r = await api(`/v1/album/${id}`);
    const a = r.album || {};
    return {
      ok: true,
      album: {
        id: String(a.id),
        name: a.name,
        artists: (a.artists || []).map((x) => ({ id: String(x.id), name: x.name })),
        publishDate: a.publishTime ? new Date(a.publishTime).toISOString().slice(0, 10) : null,
        company: a.company || null,
        trackCount: (r.songs || []).length,
        description: (a.description || '').slice(0, 400),
        url: `https://music.163.com/#/album?id=${a.id}`,
      },
      tracks: flags.tracks === false ? undefined : (r.songs || []).map(norm.track),
    };
  },

  async artist({ args, flags }) {
    const id = args[0];
    if (!id) die('artist needs an artist id');
    const r = await api(`/artist/${id}`);
    const a = r.artist || {};
    const top = await api('/artist/top/song', { id: String(id) });
    const n = Number(flags.top || 10);
    return {
      ok: true,
      artist: { id: String(a.id), name: a.name, alias: a.alias || [], briefDesc: (a.briefDesc || '').slice(0, 300) },
      topSongs: (top.songs || []).slice(0, n).map(norm.track),
    };
  },

  async playlist({ args, flags }) {
    const id = args[0];
    if (!id) die('playlist needs a playlist id');
    const p = await playlistFull(id);
    const limit = Number(flags.limit || p.tracks.length);
    return { ok: true, ...p, tracks: p.tracks.slice(0, limit) };
  },

  async lyrics({ args }) {
    const id = args[0];
    if (!id) die('lyrics needs a song id');
    const r = await api('/song/lyric', { id: String(id), lv: 1, tv: -1 });
    return {
      ok: true,
      songId: String(id),
      lyric: (r.lrc && r.lrc.lyric) || '',
      translation: (r.tlyric && r.tlyric.lyric) || '',
    };
  },

  async create({ args, flags }) {
    requireAuth();
    const name = args.join(' ');
    if (!name) die('create needs a name');
    const r = await api('/playlist/create', { name, type: 'NORMAL', privacy: flags.private ? 10 : 0 });
    if (!r.id) die('create failed', { upstream: r });
    return { ok: true, id: String(r.id), name, url: `https://music.163.com/#/playlist?id=${r.id}` };
  },

  async add({ args, flags }) {
    requireAuth();
    const pid = args[0];
    const ids = flags.file ? readIdFile(flags.file) : args.slice(1);
    if (!pid || !ids.length) die('add needs <playlistId> <songId...> or --file ids.json');
    const sent = [];
    for (const part of chunk(ids, 200)) {
      const r = await api('/playlist/manipulate/tracks', {
        op: 'add',
        pid: String(pid),
        trackIds: JSON.stringify(part.map(String)),
        imme: 'true',
      });
      sent.push({ count: part.length, code: r.code, added: r.trackIds ? r.trackIds.length : undefined });
    }
    const after = await playlistFull(pid);
    return { ok: true, playlistId: String(pid), requested: ids.length, batches: sent, trackCount: after.trackCount };
  },

  async del({ args, flags }) {
    requireAuth();
    const pid = args[0];
    const ids = flags.file ? readIdFile(flags.file) : args.slice(1);
    if (!pid || !ids.length) die('del needs <playlistId> <songId...> or --file ids.json');
    const sent = [];
    for (const part of chunk(ids, 200)) {
      const r = await api('/playlist/manipulate/tracks', {
        op: 'del',
        pid: String(pid),
        trackIds: JSON.stringify(part.map(String)),
      });
      sent.push({ count: part.length, code: r.code });
    }
    const after = await playlistFull(pid);
    return { ok: true, playlistId: String(pid), requested: ids.length, batches: sent, trackCount: after.trackCount };
  },

  async clear({ args }) {
    requireAuth();
    const pid = args[0];
    if (!pid) die('clear needs a playlist id');
    const p = await playlistFull(pid);
    if (!p.tracks.length) return { ok: true, playlistId: String(pid), removed: 0, trackCount: 0 };
    const removed = p.tracks.length;
    const ids = p.tracks.map((t) => t.id);
    for (const part of chunk(ids, 200)) {
      await api('/playlist/manipulate/tracks', { op: 'del', pid: String(pid), trackIds: JSON.stringify(part) });
    }
    const after = await playlistFull(pid);
    return { ok: true, playlistId: String(pid), removed, trackCount: after.trackCount, tracksLeft: after.tracks.map((t) => t.name) };
  },

  async rename({ args }) {
    requireAuth();
    const pid = args[0];
    const name = args.slice(1).join(' ');
    if (!pid || !name) die('rename needs <playlistId> <name>');
    const r = await api('/playlist/update/name', { id: String(pid), name });
    if (r.code !== 200) die('rename rejected', { upstream: r });
    const after = await playlistFull(pid);
    return { ok: true, playlistId: String(pid), name: after.name, trackCount: after.trackCount };
  },
};

function readIdFile(file) {
  const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (Array.isArray(raw)) return raw.map(String);
  if (Array.isArray(raw.ids)) return raw.ids.map(String);
  die(`${file} must be an array of ids or {"ids": [...]}`);
}

const [command = 'help', ...rest] = process.argv.slice(2);
const handler = cmd[command];
if (!handler) die(`unknown command: ${command} (try: node music.mjs help)`);
const { args, flags } = parseArgs(rest);
try {
  const out = await handler({ args, flags });
  console.log(JSON.stringify(out, null, 2));
} catch (err) {
  die(err.message, {
    ...(err instanceof SourceError ? {} : { type: err.name }),
    ...(err.url ? { url: err.url } : {}),
    ...(err.auth ? { hint: 'cookie expired or missing — see SKILL.md → auth' } : err.hint ? { hint: err.hint } : {}),
  });
}
