#!/usr/bin/env node
// playlists — public playlist catalogs, for agents.
// Node >= 26.15.1. No dependencies. Every command prints ONE json object on stdout;
// failures print {ok:false,error} on stderr and exit 1.
//
//   node cli.mjs sources
//   node cli.mjs search <source> <term> [--limit 30]
//   node cli.mjs get    <source> <id>   [--limit 0]
//
// ── adding a source ─────────────────────────────────────────────────────────
// Drop a file at sources/<id>.mjs. It is picked up by filename; there is no
// registry to edit. Default export:
//
//   id      string                                   matches the filename
//   label   string
//   search?(term, { limit }) -> [{ id, name, url?, by?, trackCount? }]
//   get(id, { limit })       -> { id, name, url?, trackCount?, tracks: [track] }
//
// track = { name, artists: [string], album?, durationMs?, id? }  (see core.mjs)
// Omit a field the source cannot provide. Never invent one, and never let a
// source throw something that is not a SourceError with a readable message.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { SourceError } from './core.mjs';

const MIN_NODE = [26, 15, 1];
const node = process.versions.node.split('.').map(Number);
if (node[0] < MIN_NODE[0] || (node[0] === MIN_NODE[0] && (node[1] < MIN_NODE[1] || (node[1] === MIN_NODE[1] && node[2] < MIN_NODE[2])))) {
  console.error(`playlists: Node ${MIN_NODE.join('.')}+ is required (running ${process.versions.node})`);
  process.exit(1);
}

// Node's fetch ignores http(s)_proxy unless NODE_USE_ENV_PROXY was set at startup,
// and some catalogues are DNS-poisoned where this runs. Re-exec once so a plain
// `node cli.mjs search deezer jazz` also works behind a proxy. ~30ms, only when needed.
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

const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'sources');

/* ── plumbing ────────────────────────────────────────────────────────────── */

function die(error, extra) {
  console.error(JSON.stringify({ ok: false, error, ...extra }, null, 2));
  process.exit(1);
}

// stdout is reserved for this one object, so write it directly instead of console.log
// (which the dispatcher redirects to stderr to keep stray logging out of the payload).
function emit(value) {
  process.stdout.write(JSON.stringify(value, null, 2) + '\n');
}

/** `--flag value` / `--flag` (boolean) / bare positional. */
function parseArgs(argv) {
  const args = [];
  const flags = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) {
      args.push(a);
      continue;
    }
    const next = argv[i + 1];
    if (next === undefined || next.startsWith('--')) flags[a.slice(2)] = true;
    else {
      flags[a.slice(2)] = next;
      i++;
    }
  }
  return { args, flags };
}

// Names come from the directory listing, so a new source costs one file and no
// import until someone actually asks for it.
const known = () =>
  fs
    .readdirSync(DIR)
    .filter((f) => f.endsWith('.mjs'))
    .map((f) => f.slice(0, -4))
    .sort();

async function load(id) {
  if (!known().includes(id)) die(`unknown source: ${id}`, { have: known() });
  const mod = await import(new URL(`sources/${id}.mjs`, import.meta.url));
  const source = mod.default;
  if (!source || typeof source.get !== 'function') die(`source ${id} has no get()`);
  return source;
}

/* ── commands ────────────────────────────────────────────────────────────── */

const cmd = {
  help() {
    return {
      ok: true,
      usage: 'node cli.mjs <command>',
      commands: {
        sources: 'what is installed, and whether it can search',
        'search <source> <term> [--limit 30]': 'playlists for a term, e.g. jazz',
        'get <source> <id> [--limit 0]': 'one playlist and its tracks (0 = all)',
      },
      sources: known(),
    };
  },

  async sources() {
    const out = [];
    for (const id of known()) {
      const s = await load(id);
      out.push({
        id: s.id ?? id,
        label: s.label ?? id,
        search: typeof s.search === 'function', // false => only get(id) by url
      });
    }
    return { ok: true, sources: out };
  },

  async search({ args, flags }) {
    const [source, ...rest] = args;
    const term = rest.join(' ').trim();
    if (!source || !term) die('search needs <source> <term>');

    const s = await load(source);
    if (typeof s.search !== 'function') die(`${source} cannot search; pass an id to get`);

    const limit = Number(flags.limit ?? 30);
    const items = (await s.search(term, { limit })) ?? [];
    return {
      ok: true,
      source,
      query: term,
      count: items.length,
      items: limit > 0 ? items.slice(0, limit) : items,
    };
  },

  async get({ args, flags }) {
    const [source, id] = args;
    if (!source || !id) die('get needs <source> <id>');

    const s = await load(source);
    const limit = Number(flags.limit ?? 0);
    return { ok: true, source, ...(await s.get(id, { limit })) };
  },
};

/* ── dispatch ────────────────────────────────────────────────────────────── */

const [name = 'help', ...rest] = process.argv.slice(2);
const handler = cmd[name];
if (!handler) die(`unknown command: ${name}`, { have: Object.keys(cmd) });
if (name !== 'help') {
  // Keep stdout clean: only the final json object belongs there.
  console.log = (...a) => process.stderr.write(a.join(' ') + '\n');
}

const { args, flags } = parseArgs(rest);

try {
  emit(await handler({ args, flags }));
} catch (err) {
  die(err.message, {
    ...(err instanceof SourceError ? {} : { type: err.name }),
    ...(err.url ? { url: err.url } : {}),
    ...(err.hint ? { hint: err.hint } : {}),
  });
}
