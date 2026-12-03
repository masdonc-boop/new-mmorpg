// Minimap (HUD corner) and world map window.
import { HALF, WORLD_SIZE } from '/shared/world.js';
import { STAGES, HEARTH_TYPES } from '/shared/data.js';

const BIOME_RGB = { sand: [196, 180, 130], ash: [70, 58, 54], snow: [228, 232, 240], rock: [124, 118, 108], forest: [52, 92, 48], grass: [96, 140, 70] };
const IMG = 400;

export class Minimap {
  constructor(game) {
    this.G = game;
    this.mm = document.getElementById('minimap');
    this.ctx = this.mm.getContext('2d');
    this.zoomR = 110; // world units shown from center to edge
    this.mm.addEventListener('wheel', ev => { ev.preventDefault(); this.zoomR = Math.max(50, Math.min(320, this.zoomR * (ev.deltaY > 0 ? 1.2 : 0.83))); });
    this.mm.addEventListener('click', () => this.G.ui.toggle('map'));
  }

  // render the terrain once into an offscreen canvas
  bake() {
    const map = this.G.map;
    const c = document.createElement('canvas');
    c.width = c.height = IMG;
    const g = c.getContext('2d');
    const img = g.createImageData(IMG, IMG);
    const step = WORLD_SIZE / IMG;
    for (let py = 0; py < IMG; py++) {
      for (let px = 0; px < IMG; px++) {
        const x = -HALF + (px + 0.5) * step, z = -HALF + (py + 0.5) * step;
        const h = map.rawHeight(x, z);
        let rgb;
        if (h < 0) { const d = Math.min(1, -h / 14); rgb = [40 - d * 20, 80 - d * 30, 120 - d * 20]; }
        else {
          const b = BIOME_RGB[map.biome(x, z, h)];
          const shade = 0.75 + Math.min(0.45, h / 70);
          // hillshade from x-gradient
          const hx = map.rawHeight(x + step, z) - h;
          const s = shade - hx * 0.05;
          rgb = [b[0] * s, b[1] * s, b[2] * s];
        }
        const i = (py * IMG + px) * 4;
        img.data[i] = rgb[0]; img.data[i + 1] = rgb[1]; img.data[i + 2] = rgb[2]; img.data[i + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
    // roads
    g.strokeStyle = 'rgba(200,170,110,0.85)';
    g.lineWidth = 1.6;
    for (const r of map.roads) {
      g.beginPath();
      g.moveTo(((r.ax + HALF) / WORLD_SIZE) * IMG, ((r.az + HALF) / WORLD_SIZE) * IMG);
      g.lineTo(((r.bx + HALF) / WORLD_SIZE) * IMG, ((r.bz + HALF) / WORLD_SIZE) * IMG);
      g.stroke();
    }
    this.terrain = c;
  }

  hearthColor(h) { return HEARTH_TYPES[h.type]?.color || '#ccc'; }

  // ---------------------------------------------------------- minimap
  draw() {
    const G = this.G, g = this.ctx, W = this.mm.width, H = this.mm.height;
    if (!this.terrain) return;
    const R = this.zoomR;
    const s = W / (R * 2); // pixels per world unit
    const toPx = (x, z) => [W / 2 + (x - G.px) * s, H / 2 + (z - G.pz) * s];
    g.save();
    g.clearRect(0, 0, W, H);
    g.beginPath(); g.arc(W / 2, H / 2, W / 2 - 1, 0, Math.PI * 2); g.clip();
    const k = IMG / WORLD_SIZE;
    g.imageSmoothingEnabled = true;
    g.drawImage(this.terrain, (G.px - R + HALF) * k, (G.pz - R + HALF) * k, R * 2 * k, R * 2 * k, 0, 0, W, H);
    // night tint
    const t = G.world?.time ?? 0.5;
    if (t < 0.23 || t > 0.77) { g.fillStyle = 'rgba(10,15,40,0.35)'; g.fillRect(0, 0, W, H); }
    // landing + hearths
    const L = G.map.landing;
    let [lx, ly] = toPx(L.x, L.z);
    g.fillStyle = '#9ad8ff'; g.beginPath(); g.arc(lx, ly, 5, 0, 7); g.fill();
    for (const h of G.world?.hearths || []) {
      const [x, y] = toPx(h.x ?? G.map.hearths.find(q => q.id === h.id).x, h.z ?? G.map.hearths.find(q => q.id === h.id).z);
      g.fillStyle = this.hearthColor(h);
      g.strokeStyle = '#000'; g.lineWidth = 1;
      const r = 3 + h.stage;
      g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); g.stroke();
      if (h.siege || h.warband) { g.strokeStyle = '#ff3020'; g.lineWidth = 2; g.beginPath(); g.arc(x, y, r + 4 + Math.sin(performance.now() / 150) * 2, 0, 7); g.stroke(); }
    }
    // homesteads
    for (const hm of G.homes || []) { const [x, y] = toPx(hm.x, hm.z); g.fillStyle = hm.owner === G.me?.name ? '#ffe080' : '#c09060'; g.fillRect(x - 2.5, y - 2.5, 5, 5); }
    // entities
    for (const e of G.ents.list.values()) {
      if (e.id === G.myId || !e.def) continue;
      const d = e.def;
      const dx = e.x - G.px, dz = e.z - G.pz;
      if (dx * dx + dz * dz > R * R) continue;
      const [x, y] = toPx(e.x, e.z);
      const rel = G.ents.relation(e);
      let col = null, r = 2;
      if (d.k === 'r') { if (!d.av) continue; col = { tree: '#3fa040', ore: '#b0b0c0', herb: '#e070e0' }[d.rk]; r = 1.4; }
      else if (d.k === 'm') { if (e.fl & 1) continue; col = rel === 'guard' ? '#8ab4ff' : rel === 'pet' ? '#7af0e0' : d.b ? '#ff2a2a' : d.e ? '#ff9a30' : '#e05040'; r = d.b ? 4 : d.e ? 3 : 2; }
      else if (d.k === 'p') { col = { party: '#5aa0ff', guild: '#6fe08a', outlaw: '#ff3a2a', combat: '#d08cff' }[rel] || '#ffffff'; r = 2.6; }
      else if (d.k === 'c') { col = '#e8c170'; r = 3; }
      else if (d.k === 'l') { col = '#ffe060'; r = 1.6; }
      else continue;
      g.fillStyle = col; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
    }
    // tracked outlaws (Bastion citizens)
    for (const [, ox, oz] of G.world?.outlaws || []) { const [x, y] = toPx(ox, oz); g.fillStyle = '#ff2020'; g.font = 'bold 11px sans-serif'; g.fillText('☠', x - 5, y + 4); }
    // party markers beyond view
    for (const p of G.pm || []) {
      if (p[0] === G.myId) continue;
      let [x, y] = toPx(p[9], p[10]);
      const dx = x - W / 2, dy = y - H / 2, dd = Math.hypot(dx, dy), max = W / 2 - 6;
      if (dd > max) { x = W / 2 + (dx / dd) * max; y = H / 2 + (dy / dd) * max; }
      g.fillStyle = '#5aa0ff'; g.strokeStyle = '#fff'; g.lineWidth = 1; g.beginPath(); g.arc(x, y, 3.5, 0, 7); g.fill(); g.stroke();
    }
    // player arrow (camera-yaw independent: shows facing)
    g.translate(W / 2, H / 2);
    g.rotate(-G.pr + Math.PI);
    g.fillStyle = '#fff'; g.strokeStyle = '#000'; g.lineWidth = 1.2;
    g.beginPath(); g.moveTo(0, -7); g.lineTo(5, 5); g.lineTo(0, 2.5); g.lineTo(-5, 5); g.closePath(); g.fill(); g.stroke();
    g.restore();
    // view cone of camera
    g.strokeStyle = 'rgba(232,193,112,0.6)'; g.lineWidth = 2;
    g.beginPath(); g.arc(W / 2, H / 2, W / 2 - 1, 0, 7); g.stroke();
    g.fillStyle = '#e8c170'; g.font = 'bold 11px Georgia'; g.fillText('N', W / 2 - 4, 12);
  }

  // ---------------------------------------------------------- world map
  drawBigMap() {
    const G = this.G;
    const cv = document.getElementById('mapCanvas');
    if (!cv || !this.terrain) return;
    const g = cv.getContext('2d'), W = cv.width, H = cv.height;
    const toPx = (x, z) => [((x + HALF) / WORLD_SIZE) * W, ((z + HALF) / WORLD_SIZE) * H];
    g.drawImage(this.terrain, 0, 0, W, H);
    const t = G.world?.time ?? 0.5;
    if (t < 0.23 || t > 0.77) { g.fillStyle = 'rgba(10,15,40,0.25)'; g.fillRect(0, 0, W, H); }
    // level bands from the landing
    const L = G.map.landing;
    g.setLineDash([3, 5]); g.strokeStyle = 'rgba(255,255,255,0.18)'; g.lineWidth = 1;
    g.font = '10px sans-serif'; g.fillStyle = 'rgba(255,255,255,0.45)';
    const [lx, ly] = toPx(L.x, L.z);
    for (const lvl of [5, 10, 15, 20]) {
      const r = (60 + (lvl - 1) * 46) * (W / WORLD_SIZE);
      g.beginPath(); g.arc(lx, ly, r, 0, Math.PI * 2); g.stroke();
      g.fillText(`Lv ${lvl}`, lx + 3, ly - r + 11);
    }
    g.setLineDash([]);
    // landing
    g.fillStyle = '#9ad8ff'; g.strokeStyle = '#000';
    g.beginPath(); g.arc(lx, ly, 7, 0, 7); g.fill(); g.stroke();
    this.label(g, "Wayfarer's Landing", lx, ly + 18, '#cfeaff');
    this.hits = [{ id: 'landing', x: lx, y: ly }];
    // hearths
    for (const hm of G.map.hearths) {
      const h = G.world?.hearths.find(q => q.id === hm.id) || { stage: 0, type: hm.type, name: hm.name };
      const [x, y] = toPx(hm.x, hm.z);
      const T = HEARTH_TYPES[h.type];
      // vassal links
      if (h.vassalOf) {
        const o = G.map.hearths.find(q => q.id === h.vassalOf);
        const [ox, oy] = toPx(o.x, o.z);
        g.strokeStyle = 'rgba(255,90,70,0.6)'; g.setLineDash([4, 3]); g.lineWidth = 1.5;
        g.beginPath(); g.moveTo(x, y); g.lineTo(ox, oy); g.stroke(); g.setLineDash([]);
      }
      const r = 5 + h.stage * 1.6;
      g.fillStyle = T.color; g.strokeStyle = h.stage >= 3 ? '#fff' : '#000'; g.lineWidth = h.stage >= 5 ? 2.5 : 1.3;
      g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); g.stroke();
      g.font = `${10 + h.stage}px sans-serif`; g.fillText(T.icon, x - 6 - h.stage * 0.5, y + 4);
      this.label(g, `${hm.name}`, x, y + r + 12, '#fff');
      g.font = '10px sans-serif'; g.fillStyle = '#e8d8b0'; g.textAlign = 'center'; g.fillText(STAGES[h.stage], x, y + r + 23); g.textAlign = 'left';
      if (h.stage >= 3) { const [hx, hy] = toPx(hm.hollow.x, hm.hollow.z); g.font = '12px sans-serif'; g.fillText('🕳️', hx - 6, hy + 4); }
      if (h.stage >= 5) { const [wx, wy] = toPx(hm.lair.x, hm.lair.z); g.font = '13px sans-serif'; g.fillText('🐉', wx - 7, wy + 4); }
      if (h.siege || h.warband) { g.strokeStyle = '#ff3020'; g.lineWidth = 3; g.beginPath(); g.arc(x, y, r + 7, 0, 7); g.stroke(); g.font = '14px sans-serif'; g.fillText(h.siege ? '⚔️' : '🔥', x + r + 4, y - r); }
      this.hits.push({ id: hm.id, x, y });
    }
    // homesteads
    g.font = '11px sans-serif';
    for (const hm of G.homes || []) { const [x, y] = toPx(hm.x, hm.z); g.fillText('🏡', x - 6, y + 4); }
    // outlaws
    for (const [n, ox, oz, inf] of G.world?.outlaws || []) { const [x, y] = toPx(ox, oz); g.fillStyle = '#ff3a2a'; g.beginPath(); g.arc(x, y, 4, 0, 7); g.fill(); this.label(g, `☠ ${n} (${inf})`, x, y - 8, '#ff8070'); }
    // party
    for (const p of G.pm || []) { if (p[0] === G.myId) continue; const [x, y] = toPx(p[9], p[10]); g.fillStyle = '#5aa0ff'; g.strokeStyle = '#fff'; g.beginPath(); g.arc(x, y, 4, 0, 7); g.fill(); g.stroke(); }
    // me
    const [mx, my] = toPx(G.px, G.pz);
    g.save(); g.translate(mx, my); g.rotate(-G.pr + Math.PI);
    g.fillStyle = '#fff'; g.strokeStyle = '#000'; g.lineWidth = 1.5;
    g.beginPath(); g.moveTo(0, -9); g.lineTo(6, 6); g.lineTo(0, 3); g.lineTo(-6, 6); g.closePath(); g.fill(); g.stroke();
    g.restore();
  }
  label(g, text, x, y, col) {
    g.font = 'bold 12px Georgia, serif'; g.textAlign = 'center';
    g.lineWidth = 3; g.strokeStyle = 'rgba(0,0,0,0.8)'; g.strokeText(text, x, y);
    g.fillStyle = col; g.fillText(text, x, y); g.textAlign = 'left';
  }
  mapClick(ev) {
    const cv = ev.target, r = cv.getBoundingClientRect();
    const x = ((ev.clientX - r.left) / r.width) * cv.width, y = ((ev.clientY - r.top) / r.height) * cv.height;
    const hit = (this.hits || []).find(h => Math.hypot(h.x - x, h.y - y) < 14);
    if (hit) this.G.ui.open('town', { id: hit.id, tab: 'overview' });
  }
}
