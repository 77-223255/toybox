// Shared plumbing for every playlist source.
// Nothing here knows which site it is talking to: add HTTP, shape tracks, get out of the way.
// Node >= 26.15.1. No dependencies.

const UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

// Statuses worth a second attempt. Everything else is a real answer, not a hiccup.
const RETRY_STATUS = new Set([408, 425, 429, 500, 502, 503, 504]);

/** Anything a caller may want to report: bad id, blocked page, upstream 5xx, layout change. */
export class SourceError extends Error {
  constructor(message, { url, status, hint } = {}) {
    super(message);
    this.name = 'SourceError';
    if (url) this.url = url;
    if (status) this.status = status;
    if (hint) this.hint = hint;
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* ── politeness ──────────────────────────────────────────────────────────────
   One minimum gap per gate key, so a slow host never delays a fast one.
   Sources pass ['host', minMs] instead of sleeping internally. */
const lastHit = new Map();
function throttle(key, minMs) {
  const now = Date.now();
  const at = Math.max(now, (lastHit.get(key) ?? 0) + minMs);
  lastHit.set(key, at);
  const wait = at - now;
  return wait > 0 ? sleep(wait) : Promise.resolve();
}

/* ── http ────────────────────────────────────────────────────────────────── */

async function attempt(url, { timeout, headers, method }) {
  const res = await fetch(url, {
    method,
    headers: { 'User-Agent': UA, 'Accept-Language': 'en-US,en;q=0.9', ...headers },
    redirect: 'follow',
    signal: AbortSignal.timeout(timeout),
  });
  const text = await res.text();
  if (!res.ok) {
    const err = new SourceError(`HTTP ${res.status} from ${new URL(url).host}`, { url, status: res.status });
    err.retryable = RETRY_STATUS.has(res.status);
    throw err;
  }
  // res.url is the url after redirects: sources that get redirected to a
  // different page must be able to notice, so hand it back.
  return { url: res.url, text };
}

function retryable(err) {
  return err.retryable === true || err.name === 'TimeoutError' || err.name === 'TypeError';
}

/** GET a url. Returns { url, text } where url is the final one after redirects. */
export async function fetchPage(url, { timeout = 15000, retries = 2, headers, gate, method = 'GET' } = {}) {
  let last;
  for (let i = 0; i <= retries; i++) {
    if (gate) await throttle(gate[0], gate[1]);
    try {
      return await attempt(url, { timeout, headers, method });
    } catch (err) {
      last = err;
      if (i === retries || !retryable(err)) break;
      await sleep(350 * 2 ** i + Math.random() * 150);
    }
  }
  throw last instanceof SourceError
    ? last
    : new SourceError(`${last?.name || 'request'}: ${last?.message || 'failed'}`, { url });
}

/** GET a url as text. */
export async function fetchText(url, opts) {
  return (await fetchPage(url, opts)).text;
}

/** Follow redirects without downloading the body — cheap way to learn where a url lands. */
export async function finalUrl(url, opts = {}) {
  return (await fetchPage(url, { ...opts, method: 'HEAD' })).url;
}

/** GET a url and parse it as json. */
export async function fetchJson(url, opts = {}) {
  const text = await fetchText(url, {
    ...opts,
    headers: { Accept: 'application/json', ...opts.headers },
  });
  try {
    return JSON.parse(text);
  } catch {
    throw new SourceError(`not json: ${text.slice(0, 120).replace(/\s+/g, ' ')}`, { url });
  }
}

/* ── the one track shape ─────────────────────────────────────────────────────
   { name, artists: [string], album, durationMs, id }
   Fields a source cannot provide are omitted, never emitted as '' or 0.
   Anything that lands here is already what netease's search needs: artist + title. */
export function track(t) {
  if (!t || !t.name) return null;
  const out = { name: String(t.name).trim() };
  if (!out.name) return null;

  const artists = [...new Set((t.artists || []).filter(Boolean).map((a) => String(a).trim()).filter(Boolean))];
  if (artists.length) out.artists = artists;
  if (t.album) out.album = String(t.album).trim();

  const ms = Number(t.durationMs);
  if (Number.isFinite(ms) && ms > 0) out.durationMs = Math.round(ms);

  if (t.id) out.id = String(t.id);
  return out;
}

/** Map a raw list through track(), dropping anything unusable. */
export const tracks = (list) => (list || []).map(track).filter(Boolean);
