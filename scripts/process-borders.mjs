// Turns simplified historical-basemaps snapshots into compact per-year files + a name list.
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import polylabel from 'polylabel';
import HE1 from './names-he.mjs';
import HE2 from './names-he-2.mjs';
const HE = { ...HE1, ...HE2 };
import { EVENTS, CITIES } from './events.mjs';
const clean = v => { v = (v || '').trim(); return /^[\d\s]*$/.test(v) ? '' : v; };
const SRC = process.argv[2] || '/tmp/simp';
const OUT = 'public/data/b';
const R = Math.PI / 180;
// spherical polygon ring area (km^2-ish units, relative)
function ringArea(ring) {
  let a = 0;
  for (let i = 0; i < ring.length - 1; i++) {
    const [x1, y1] = ring[i], [x2, y2] = ring[i + 1];
    a += (x2 - x1) * R * (2 + Math.sin(y1 * R) + Math.sin(y2 * R));
  }
  return Math.abs(a * 6378 * 6378 / 2);
}
const polyArea = poly => ringArea(poly[0]) - poly.slice(1).reduce((s, r) => s + ringArea(r), 0);
const r2 = v => Math.round(v * 100) / 100;
const years = readdirSync(SRC).map(f => Number(f.replace('.json', ''))).sort((a, b) => a - b);
const index = [];
const nameStats = new Map();
const search = new Map(); // name -> {maxArea, snaps, rankBest}
for (const y of years) {
  const gj = JSON.parse(readFileSync(`${SRC}/${y}.json`));
  const feats = [];
  for (const f of gj.features) {
    if (!f.geometry) continue;
    const p = f.properties;
    const name = clean(p.NAME);
    const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
    let area = 0, big = null, bigA = -1;
    for (const poly of polys) { const a = polyArea(poly); area += a; if (a > bigA) { bigA = a; big = poly; } }
    if (area < 50) continue;
    let lp = [0, 0];
    try { lp = polylabel(big, 0.3); } catch {}
    feats.push({
      n: name, h: HE[name] || '', s: clean(p.SUBJECTO) || name, hs: HE[clean(p.SUBJECTO) || name] || '', p: clean(p.PARTOF), b: p.BORDERPRECISION || 1,
      a: Math.round(area), l: [r2(lp[0]), r2(lp[1])],
      g: polys.map(poly => poly.map(ring => ring.map(([x, yy]) => [r2(x), r2(yy)])))
    });
  }
  feats.sort((a, b) => b.a - a.a);
  for (const f of feats) {
    if (!f.n) continue;
    const e = search.get(f.n) || { n: f.n, h: f.h, y0: y, y1: y, best: y, a: 0, l: f.l };
    e.y1 = y;
    if (f.a > e.a) { e.a = f.a; e.best = y; e.l = f.l; }
    search.set(f.n, e);
  }
  feats.forEach((f, rank) => {
    for (const nm of [f.n, f.s]) {
      if (!nm) continue;
      const st = nameStats.get(nm) || { maxArea: 0, snaps: 0, best: 1e9 };
      st.maxArea = Math.max(st.maxArea, f.a); st.snaps++; st.best = Math.min(st.best, rank);
      nameStats.set(nm, st);
    }
  });
  writeFileSync(`${OUT}/${y}.json`, JSON.stringify({ year: y, f: feats }));
  index.push({ year: y, count: feats.length });
}
writeFileSync('public/data/years.json', JSON.stringify({ years: index, names: [...search.values()].filter(e => e.a > 20000).sort((a, b) => b.a - a.a).map(e => [e.h || e.n, e.n, e.y0, e.y1, e.best, e.l[0], e.l[1]]) }));
writeFileSync('public/data/events.json', JSON.stringify({ events: EVENTS, cities: CITIES }));
const all = [...nameStats.entries()].sort((a, b) => b[1].maxArea - a[1].maxArea);
writeFileSync('/tmp/names.json', JSON.stringify(all.map(([n, s]) => [n, s.maxArea, s.best, s.snaps])));
console.log('years', years.length, 'names', all.length, 'rank<40 names', all.filter(([, s]) => s.best < 40).length, 'area>150k', all.filter(([, s]) => s.maxArea > 150000).length);
