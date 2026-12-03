// Deterministic world generation. createWorld(seed) returns identical
// results on server and client.
import { mulberry32, makeNoise2D, clamp, lerp, smoothstep, hash2 } from './rng.js';
import { HEARTH_TYPES, BIOME_MOBS, BIOME_ELITES } from './data.js';

export const WORLD_SIZE = 1600;
export const HALF = WORLD_SIZE / 2;
export const WATER = 0;
export const TOWN_RADIUS = 42; // flattened, built-up core of a hearth
export const SAFE_RADIUS = 75; // landing safe zone
export const HEARTH_NAMES = ['Thornwick', 'Emberhold', 'Galeford', 'Ravenmere', 'Oakhaven', 'Stonereach', 'Duskvale', 'Silverbrook', 'Highcairn', 'Mistmoor', 'Ashgrove', 'Kestrel Rise'];

export function createWorld(seed = 7331) {
  const rnd = mulberry32(seed);
  const n1 = makeNoise2D(seed + 1);
  const n2 = makeNoise2D(seed + 2);
  const n3 = makeNoise2D(seed + 3);
  const n4 = makeNoise2D(seed + 4);

  function fbm(nz, x, z, oct) {
    let a = 1, f = 1, s = 0, t = 0;
    for (let i = 0; i < oct; i++) { s += a * nz(x * f, z * f); t += a; a *= 0.5; f *= 2.03; }
    return s / t;
  }

  function rawHeight(x, z) {
    const base = fbm(n1, x * 0.0022, z * 0.0022, 5);
    const mask = smoothstep(0.05, 0.55, n2(x * 0.0011 + 40, z * 0.0011 - 30));
    const ridge = 1 - Math.abs(n3(x * 0.0035, z * 0.0035));
    let h = 7 + base * 15 + mask * ridge * ridge * ridge * 48;
    // ocean falloff at the edge of the continent
    const d = Math.max(Math.abs(x), Math.abs(z)) / HALF;
    const e = smoothstep(0.78, 0.98, d);
    h = h * (1 - e) - 18 * e;
    return h;
  }

  // ---- landing (newcomer start, safe zone) near the south
  let landing = null;
  for (let r = 0; r < 400 && !landing; r += 8) {
    for (let a = 0; a < Math.PI * 2; a += 0.35) {
      const x = Math.cos(a) * r, z = 520 + Math.sin(a) * r * 0.5;
      const h = rawHeight(x, z);
      if (h > 3 && h < 12) { landing = { id: 'landing', name: "Wayfarer's Landing", x, z, h: Math.max(h, 3) }; break; }
    }
  }
  if (!landing) landing = { id: 'landing', name: "Wayfarer's Landing", x: 0, z: 520, h: 4 };

  // ---- hearths
  const hearths = [];
  const typeKeys = Object.keys(HEARTH_TYPES);
  for (let tries = 0; tries < 8000 && hearths.length < 11; tries++) {
    const x = (rnd() * 2 - 1) * 640, z = (rnd() * 2 - 1) * 640;
    const h = rawHeight(x, z);
    if (h < 3 || h > 20) continue;
    if (Math.hypot(x - landing.x, z - landing.z) < 210) continue;
    if (hearths.some(o => Math.hypot(o.x - x, o.z - z) < 250)) continue;
    hearths.push({ x, z, h: Math.max(3, h) });
  }
  // sort south->north so ids are stable and the first is closest to the landing
  hearths.sort((a, b) => Math.hypot(a.x - landing.x, a.z - landing.z) - Math.hypot(b.x - landing.x, b.z - landing.z));
  hearths.forEach((hh, i) => {
    hh.id = 'h' + i;
    hh.name = HEARTH_NAMES[i % HEARTH_NAMES.length];
    hh.type = typeKeys[(i + Math.floor(seed / 7)) % typeKeys.length];
    hh.idx = i;
  });

  // ---- roads: MST + a few extra links
  const pts = [landing, ...hearths];
  const edges = [];
  const inTree = new Set([0]);
  while (inTree.size < pts.length) {
    let best = null;
    for (const i of inTree) for (let j = 0; j < pts.length; j++) {
      if (inTree.has(j)) continue;
      const d = Math.hypot(pts[i].x - pts[j].x, pts[i].z - pts[j].z);
      if (!best || d < best.d) best = { i, j, d };
    }
    inTree.add(best.j);
    edges.push([best.i, best.j]);
  }
  for (let i = 1; i < pts.length; i++) {
    const ds = pts.map((p, j) => ({ j, d: Math.hypot(p.x - pts[i].x, p.z - pts[i].z) })).filter(o => o.j !== i && o.j !== 0).sort((a, b) => a.d - b.d);
    for (const o of ds.slice(0, 2)) {
      if (o.d > 470) continue;
      if (edges.some(([a, b]) => (a === i && b === o.j) || (a === o.j && b === i))) continue;
      edges.push([i, o.j]);
    }
  }
  const roads = edges.map(([a, b]) => ({ a: pts[a].id, b: pts[b].id, ax: pts[a].x, az: pts[a].z, bx: pts[b].x, bz: pts[b].z, ha: pts[a].h, hb: pts[b].h }));
  // hearth adjacency (for vassalage)
  for (const hh of hearths) hh.neighbors = [];
  for (const r of roads) {
    const A = hearths.find(h => h.id === r.a), B = hearths.find(h => h.id === r.b);
    if (A && B) { A.neighbors.push(B.id); B.neighbors.push(A.id); }
  }

  const flatPts = [landing, ...hearths];

  function roadInfo(x, z) {
    let best = 1e9, bh = 0, bt = 0, br = null;
    for (const r of roads) {
      const dx = r.bx - r.ax, dz = r.bz - r.az;
      const L2 = dx * dx + dz * dz;
      let t = ((x - r.ax) * dx + (z - r.az) * dz) / L2;
      t = clamp(t, 0, 1);
      const px = r.ax + dx * t, pz = r.az + dz * t;
      const d = Math.hypot(x - px, z - pz);
      if (d < best) { best = d; bh = lerp(r.ha, r.hb, t); bt = t; br = r; }
    }
    return { d: best, h: Math.max(bh, 1.2), t: bt, road: br };
  }

  function height(x, z) {
    let h = rawHeight(x, z);
    const ri = roadInfo(x, z);
    if (ri.d < 16) {
      const w = 1 - smoothstep(3.5, 16, ri.d);
      h = lerp(h, ri.h, w);
    }
    for (const p of flatPts) {
      const d = Math.hypot(x - p.x, z - p.z);
      if (d < 80) {
        const w = 1 - smoothstep(TOWN_RADIUS + 4, 80, d);
        h = lerp(h, p.h, w);
      }
    }
    return h;
  }

  function moisture(x, z) { return n4(x * 0.003 + 50, z * 0.003 - 20); }

  function biome(x, z, h = height(x, z)) {
    if (h < WATER + 1.2) return 'sand';
    // the Ashlands: a scorched, rift-touched region in the far north
    const ash = -z / HALF + n2(x * 0.004, z * 0.004) * 0.25;
    if (ash > 0.62) return 'ash';
    if (h > 31) return 'snow';
    if (h > 21) return 'rock';
    if (moisture(x, z) > 0.12) return 'forest';
    return 'grass';
  }

  function isRoad(x, z) { return roadInfo(x, z).d < 3.6; }

  // level of the land: increases with distance from the landing
  function levelAt(x, z) {
    const d = Math.hypot(x - landing.x, z - landing.z);
    return clamp(1 + Math.floor(Math.max(0, d - 60) / 46), 1, 25);
  }

  function nearestHearth(x, z) {
    let best = null, bd = 1e9;
    for (const hh of hearths) {
      const d = (hh.x - x) ** 2 + (hh.z - z) ** 2;
      if (d < bd) { bd = d; best = hh; }
    }
    return best;
  }

  const inTown = (x, z, pad = 0) => flatPts.some(p => Math.hypot(x - p.x, z - p.z) < TOWN_RADIUS + 18 + pad);

  // ---- resource nodes
  const resources = [];
  const rr = mulberry32(seed + 99);
  for (let tries = 0; tries < 30000 && resources.length < 1100; tries++) {
    const x = (rr() * 2 - 1) * (HALF - 70), z = (rr() * 2 - 1) * (HALF - 70);
    const h = height(x, z);
    if (h < 1.5) continue;
    if (inTown(x, z)) continue;
    if (isRoad(x, z)) continue;
    const b = biome(x, z, h);
    const lvl = levelAt(x, z);
    const tier = lvl < 8 ? 1 : lvl < 16 ? 2 : 3;
    let kind;
    const roll = rr();
    if (b === 'forest') kind = roll < 0.6 ? 'tree' : roll < 0.9 ? 'herb' : 'ore';
    else if (b === 'grass') kind = roll < 0.35 ? 'tree' : roll < 0.8 ? 'herb' : 'ore';
    else if (b === 'rock' || b === 'snow') kind = roll < 0.7 ? 'ore' : roll < 0.85 ? 'herb' : 'tree';
    else if (b === 'ash') kind = roll < 0.5 ? 'ore' : roll < 0.8 ? 'herb' : 'tree';
    else kind = roll < 0.5 ? 'herb' : 'ore';
    resources.push({ id: 'r' + resources.length, kind, tier, x, z, item: { tree: 'log', ore: 'ore', herb: 'herb' }[kind] + tier });
  }

  // ---- monster camps
  const camps = [];
  const cr = mulberry32(seed + 555);
  for (let tries = 0; tries < 20000 && camps.length < 230; tries++) {
    const x = (cr() * 2 - 1) * (HALF - 60), z = (cr() * 2 - 1) * (HALF - 60);
    const h = height(x, z);
    if (h < 0.8) continue;
    if (inTown(x, z, 22)) continue;
    if (Math.hypot(x - landing.x, z - landing.z) < 88) continue;
    if (camps.some(c => Math.hypot(c.x - x, c.z - z) < 42)) continue;
    const b = biome(x, z, h);
    const lvl = levelAt(x, z);
    const elite = lvl >= 6 && cr() < 0.08;
    const table = BIOME_MOBS[b] || BIOME_MOBS.grass;
    let mobs;
    if (elite) {
      const e = BIOME_ELITES[b] === 'tyrant' ? 'troll' : BIOME_ELITES[b];
      mobs = [e];
    } else {
      const count = 3 + Math.floor(cr() * 3);
      mobs = [];
      const main = table[Math.floor(cr() * table.length)];
      for (let i = 0; i < count; i++) mobs.push(cr() < 0.7 ? main : table[Math.floor(cr() * table.length)]);
    }
    camps.push({ id: 'c' + camps.length, x, z, lvl: Math.min(25, lvl + (elite ? 2 : 0)), mobs, biome: b });
  }

  // fixed spots near each hearth that unlock with stage (hollow / wyrm lair / warband rally)
  for (const hh of hearths) {
    const a = hash2(hh.idx, 7, seed) * Math.PI * 2;
    hh.hollow = findLand(hh.x + Math.cos(a) * 120, hh.z + Math.sin(a) * 120);
    const b = a + Math.PI * (0.7 + hash2(hh.idx, 9, seed) * 0.6);
    hh.lair = findLand(hh.x + Math.cos(b) * 170, hh.z + Math.sin(b) * 170);
  }
  function findLand(x, z) {
    for (let r = 0; r < 120; r += 6) {
      for (let a = 0; a < Math.PI * 2; a += 0.5) {
        const px = clamp(x + Math.cos(a) * r, -HALF + 60, HALF - 60), pz = clamp(z + Math.sin(a) * r, -HALF + 60, HALF - 60);
        if (height(px, pz) > 2 && !inTown(px, pz)) return { x: px, z: pz };
      }
    }
    return { x, z };
  }

  return { seed, landing, hearths, roads, height, rawHeight, biome, moisture, isRoad, roadInfo, levelAt, nearestHearth, resources, camps, inTown, findLand };
}

// A road path between two settlement ids (BFS over road graph) as a list of points
export function roadPath(world, fromId, toId) {
  const adj = {};
  for (const r of world.roads) {
    (adj[r.a] ||= []).push(r.b);
    (adj[r.b] ||= []).push(r.a);
  }
  const prev = { [fromId]: null };
  const q = [fromId];
  while (q.length) {
    const c = q.shift();
    if (c === toId) break;
    for (const n of adj[c] || []) if (!(n in prev)) { prev[n] = c; q.push(n); }
  }
  if (!(toId in prev)) return null;
  const ids = [];
  for (let c = toId; c != null; c = prev[c]) ids.unshift(c);
  const pos = id => (id === 'landing' ? world.landing : world.hearths.find(h => h.id === id));
  const pts = ids.map(id => ({ x: pos(id).x, z: pos(id).z, id }));
  // densify path so movers follow terrain smoothly
  const out = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1];
    const d = Math.hypot(b.x - a.x, b.z - a.z);
    const n = Math.max(1, Math.ceil(d / 20));
    for (let k = 0; k < n; k++) out.push({ x: lerp(a.x, b.x, k / n), z: lerp(a.z, b.z, k / n) });
  }
  out.push({ x: pts[pts.length - 1].x, z: pts[pts.length - 1].z });
  return { ids, pts: out, length: out.reduce((s, p, i) => (i ? s + Math.hypot(p.x - out[i - 1].x, p.z - out[i - 1].z) : 0), 0) };
}
