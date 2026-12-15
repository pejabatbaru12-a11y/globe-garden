// lib/data.js — server-side data pipeline for GlobeGarden
// Sources (free, no login):
//  - Radio: radio-browser.info community API (geo coords + lastcheckok status)
//  - TV:   iptv-org github pages (channels.json + streams.json)
import fs from 'node:fs/promises';
import path from 'node:path';
import { smartJSON } from './fetcher.js';

const ROOT = process.cwd();
// In the cloud, /app may be read-only: keep the cache under $DATA_DIR when provided.
const CACHE_DIR = process.env.DATA_DIR
  ? path.join(process.env.DATA_DIR, 'cache')
  : path.join(ROOT, 'data', 'cache');
const TTL_MS = 6 * 60 * 60 * 1000; // 6 hours

const RB_MIRRORS = [
  'https://de1.api.radio-browser.info',
  'https://de2.api.radio-browser.info',
  'https://fi1.api.radio-browser.info',
];
const UA = 'GlobeGarden/1.0 (world radio & tv map)';

let centroidsCache = null;
let inflight = new Map();

async function getCentroids() {
  if (centroidsCache) return centroidsCache;
  centroidsCache = JSON.parse(await fs.readFile(path.join(ROOT, 'lib', 'centroids.json'), 'utf8'));
  return centroidsCache;
}

async function persist(name, d) {
  // Best-effort write: a read-only filesystem must never fail the request.
  try {
    await fs.mkdir(CACHE_DIR, { recursive: true });
    await fs.writeFile(path.join(CACHE_DIR, name), JSON.stringify(d));
  } catch (e) {
    console.warn('cache write skipped:', e.message);
  }
  return d;
}

async function cachedOrFresh(name, loader) {
  const file = path.join(CACHE_DIR, name);
  try {
    const st = await fs.stat(file);
    if (Date.now() - st.mtimeMs < TTL_MS) {
      return JSON.parse(await fs.readFile(file, 'utf8'));
    }
    // stale -> refresh in background, serve stale meanwhile
    if (!inflight.has(name)) {
      const p = loader()
        .then(async (d) => persist(name, d))
        .catch((e) => {
          console.warn('background refresh failed:', name, e.message);
          return null;
        })
        .finally(() => inflight.delete(name));
      inflight.set(name, p);
    }
    return JSON.parse(await fs.readFile(file, 'utf8'));
  } catch {
    // no cache yet
    if (!inflight.has(name)) {
      const p = loader()
        .then(async (d) => persist(name, d))
        .finally(() => inflight.delete(name));
      inflight.set(name, p);
    }
    return inflight.get(name);
  }
}

async function rbFetch(pathname) {
  let lastErr;
  for (const m of RB_MIRRORS) {
    try {
      return await smartJSON(m + pathname, { headers: { 'User-Agent': UA }, timeoutMs: 60000 });
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr || new Error('radio-browser unreachable');
}

// ---------- RADIO ----------
async function loadRadioRaw() {
  const centroids = await getCentroids();
  const stations = new Map();
  // 1) global pages ordered by votes (includes broken: hidebroken=false)
  for (const offset of [0, 4000]) {
    try {
      const arr = await rbFetch(
        `/json/stations/search?limit=4000&offset=${offset}&order=votes&reverse=true&hidebroken=false&has_geo_info=true`
      );
      for (const s of arr || []) {
        if (s.geo_lat == null || s.geo_long == null) continue;
        if (!s.stationuuid) continue;
        stations.set(s.stationuuid, s);
      }
    } catch (e) {
      console.error('radio global page failed', e.message);
    }
  }
  // 2) country coverage for countries not represented yet
  const covered = new Set();
  for (const s of stations.values()) if (s.countrycode) covered.add(s.countrycode);
  const missing = Object.keys(centroids).filter((cc) => !covered.has(cc));
  for (const cc of missing) {
    try {
      const arr = await rbFetch(
        `/json/stations/search?countrycode=${encodeURIComponent(cc)}&limit=6&order=votes&reverse=true&hidebroken=false&has_geo_info=true`
      );
      for (const s of arr || []) {
        if (s.geo_lat == null || !s.stationuuid) continue;
        if (!stations.has(s.stationuuid)) stations.set(s.stationuuid, s);
      }
      await new Promise((r) => setTimeout(r, 120));
    } catch (e) {
      /* country has no stations, fine */
    }
  }
  // 3) include a batch of currently-broken stations (red markers, honest view)
  try {
    const arr = await rbFetch(
      '/json/stations/search?limit=1500&order=lastcheckok&reverse=false&hidebroken=false&has_geo_info=true'
    );
    for (const s of arr || []) {
      if (s.geo_lat == null || !s.stationuuid) continue;
      if (!stations.has(s.stationuuid)) stations.set(s.stationuuid, s);
    }
  } catch (e) {
    console.error('radio broken batch failed', e.message);
  }
  return [...stations.values()];
}

function normalizeRadio(s) {
  const url = s.url_resolved || s.url || '';
  const tags = (s.tags || '').split(',');
  return {
    i: s.stationuuid,
    t: 'r',
    n: (s.name || 'Tanpa nama').slice(0, 80),
    u: url.startsWith('http') ? url : '',
    c: s.countrycode || '',
    la: +s.geo_lat,
    lo: +s.geo_long,
    s: s.lastcheckok === 1 ? 1 : 0,
    v: s.votes || 0,
    b: s.bitrate || 0,
    k: (s.codec || '').slice(0, 8),
    g: tags[0] ? tags[0].trim().slice(0, 24).toLowerCase() : '',
  };
}

// ---------- TV ----------
async function loadTVRaw() {
  const [channels, streams] = await Promise.all([
    smartJSON('https://iptv-org.github.io/api/channels.json', { timeoutMs: 120000 }),
    smartJSON('https://iptv-org.github.io/api/streams.json', { timeoutMs: 120000 }),
  ]);
  return { channels, streams };
}

function qualityRank(q) {
  const m = { '4k': 5, uhd: 5, '1080p': 4, '720p': 3, '576p': 2, '540p': 2, '480p': 2, '360p': 1, '240p': 1 };
  return m[String(q).toLowerCase()] || 1;
}

function buildTV({ channels, streams }) {
  const centroids = getCentroidsSync();
  const chById = new Map();
  for (const c of channels) {
    if (!c.id) continue;
    chById.set(c.id, c);
  }
  // best stream per channel: HLS first, 24/7 preferred, quality
  const best = new Map();
  for (const s of streams) {
    if (!s.channel || !s.url) continue;
    const ch = chById.get(s.channel);
    if (!ch || ch.is_nsfw) continue;
    const cc = (ch.country || '').toUpperCase();
    const cent = centroids[cc];
    if (!cent) continue;
    const isHls = /\.m3u8(\?|$)/i.test(s.url) || /mpegurl/i.test(s.contentType || '');
    const is24 = !(s.labels || []).includes('Not 24/7');
    const score = (isHls ? 100 : 0) + (is24 ? 40 : 0) + qualityRank(s.quality) * 5;
    const prev = best.get(s.channel);
    if (!prev || score > prev.score) {
      best.set(s.channel, { ch, url: s.url, score, isHls, q: s.quality || '' });
    }
  }
  // group per country, cap, deterministic jitter placement
  const perCountry = new Map();
  for (const { ch, url, isHls, q } of best.values()) {
    const cc = ch.country.toUpperCase();
    if (!perCountry.has(cc)) perCountry.set(cc, []);
    perCountry.get(cc).push({ ch, url, isHls, q });
  }
  const out = [];
  const CAP = 80;
  for (const [cc, list] of perCountry) {
    const cent = centroids[cc];
    const maxR = cent.small ? 0.75 : 3.0;
    list.sort((a, b) => b.score - a.score);
    const n = Math.min(CAP, list.length);
    for (let i = 0; i < n; i++) {
      const { ch, url, isHls, q } = list[i];
      const ang = (i * 137.508 * Math.PI) / 180;
      const r = Math.min(maxR, 0.22 + 0.3 * Math.sqrt(i));
      const latR = (Math.PI / 180) * cent.lat;
      const lngScale = Math.max(0.35, Math.cos(latR));
      out.push({
        i: ch.id,
        t: 'v',
        n: (ch.name || 'TV').slice(0, 80),
        u: url,
        c: cc,
        la: +(cent.lat + r * Math.cos(ang)).toFixed(4),
        lo: +(cent.lng + (r * Math.sin(ang)) / lngScale).toFixed(4),
        s: -1, // unknown until probed
        v: 0,
        q: q || '',
        g: String((ch.categories && ch.categories[0]) || '').trim().toLowerCase().slice(0, 24),
      });
    }
  }
  return out;
}

let _centroidsSync = null;
function getCentroidsSync() {
  if (!_centroidsSync) {
    // data.js is only used server-side; safe sync read via cached promise not
    // possible in sync path -> load lazily from the already-parsed cache
    // (getCentroids was called earlier in the request lifecycle)
    throwIfMissing();
  }
  return _centroidsSync;
}
function throwIfMissing() {
  throw new Error('centroids not loaded');
}

async function loadTV() {
  const cent = await getCentroids();
  _centroidsSync = cent;
  const raw = await loadTVRaw();
  const out = buildTV(raw);
  if (out.length < 500) throw new Error('tv dataset too small: ' + out.length);
  return out;
}

async function loadRadio() {
  const raw = await loadRadioRaw();
  if (raw.length < 500) throw new Error('radio dataset too small: ' + raw.length);
  // cap per country (keep the most voted)
  const byCC = new Map();
  for (const s of raw) {
    const cc = s.countrycode || '??';
    if (!byCC.has(cc)) byCC.set(cc, []);
    byCC.get(cc).push(s);
  }
  const out = [];
  for (const list of byCC.values()) {
    list.sort((a, b) => (b.votes || 0) - (a.votes || 0));
    const n = Math.min(400, list.length);
    for (let i = 0; i < n; i++) {
      const norm = normalizeRadio(list[i]);
      if (norm.u) out.push(norm);
    }
  }
  return out;
}

async function getChannels() {
  const [radio, tv] = await Promise.all([
    cachedOrFresh('radio.json', loadRadio),
    cachedOrFresh('tv.json', loadTV),
  ]);
  // country aggregation
  const counts = new Map();
  const bump = (cc, key) => {
    if (!cc) return;
    if (!counts.has(cc)) counts.set(cc, { r: 0, t: 0 });
    counts.get(cc)[key]++;
  };
  for (const r of radio) bump(r.c, 'r');
  for (const t of tv) bump(t.c, 't');
  const centroids = await getCentroids();
  const countries = [...counts.entries()]
    .map(([cc, { r, t }]) => ({
      cc,
      name: centroids[cc] ? centroids[cc].name : cc,
      r,
      t,
      total: r + t,
    }))
    .sort((a, b) => b.total - a.total);
  const stats = {
    radio: radio.length,
    tv: tv.length,
    radioOnline: radio.filter((r) => r.s === 1).length,
    countries: countries.length,
    ts: Date.now(),
  };
  return { radio, tv, countries, stats };
}

export { getChannels };
