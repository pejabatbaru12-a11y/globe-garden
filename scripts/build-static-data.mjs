// scripts/build-static-data.mjs — prebaked channel data for the static build.
// Runs the same pipeline as the server version (lib/data.js), then keeps only
// streams playable from an HTTPS page (github pages is https-only: http://
// streams would be blocked as mixed content), and writes:
//   public/channels.json        — { radio, tv, countries, stats }
//   public/geo/countries.json   — simplified world geojson (~180KB)
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getChannels } from '../lib/data.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'public');

const data = await getChannels();

// https-only: an https page cannot play http streams (mixed content)
const httpsOnly = (c) => /^https:\/\//i.test(c.u || '');
const radio = data.radio.filter(httpsOnly);
const tv = data.tv.filter(httpsOnly);

// re-aggregate countries over the filtered lists
const centroids = JSON.parse(await fs.readFile(path.join(ROOT, 'lib', 'centroids.json'), 'utf8'));
const counts = new Map();
for (const r of radio) counts.set(r.c, { r: 1, t: 0 });
for (const t of tv) {
  const e = counts.get(t.c) || { r: 0, t: 0 };
  e.t++;
  counts.set(t.c, e);
}
const countries = [...counts.entries()]
  .filter(([cc]) => !!cc)
  .map(([cc, { r, t }]) => ({ cc, name: (centroids[cc] || {}).name || cc, r, t }))
  .sort((a, b) => b.r + b.t - (a.r + a.t));

const payload = {
  radio,
  tv,
  countries,
  stats: {
    radio: radio.length,
    tv: tv.length,
    radioOnline: radio.filter((r) => r.s === 1).length,
    countries: countries.length,
    ts: Date.now(),
    static: true,
  },
};
await fs.writeFile(path.join(OUT, 'channels.json'), JSON.stringify(payload));
console.log(
  `channels.json: ${radio.length} radio (https) + ${tv.length} tv (https), ${countries.length} countries, ` +
    `dropped ${data.radio.length - radio.length} http radio + ${data.tv.length - tv.length} http tv`
);

// simplified geojson (same transform as the server's /api/geo route)
const geo = JSON.parse(await fs.readFile(path.join(ROOT, 'public', 'geo', 'countries.geojson'), 'utf8'));
for (const f of geo.features) {
  const p = f.properties || {};
  f.properties = { name: p.NAME_LONG || p.NAME || '', iso: p.ISO_A2_EH || p.ISO_A2 || '' };
  const walk = (g) => {
    if (typeof g[0] === 'number') {
      g[0] = +g[0].toFixed(2);
      g[1] = +g[1].toFixed(2);
      return;
    }
    for (const x of g) walk(x);
  };
  if (f.geometry) walk(f.geometry.coordinates);
}
await fs.writeFile(path.join(OUT, 'geo', 'countries.json'), JSON.stringify(geo));
console.log('geo/countries.json written');
