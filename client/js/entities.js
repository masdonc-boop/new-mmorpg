// Client-side entity mirror: interpolation, model lifecycle, animation, nameplates.
import * as THREE from 'three';
import { MOBS, ITEMS } from '/shared/data.js';
import { makePlayerModel, makeMobModel, makeResource, makeHearthstone, makeCaravan, makeLoot, animate } from './models.js';

const INTERP_MS = 110;

export class Entities {
  constructor(scene3d, map, game) {
    this.s3 = scene3d;
    this.map = map;
    this.game = game;
    this.list = new Map();
    this.platesEl = document.getElementById('plates');
    this.hitboxes = [];
  }

  applySnapshot(msg, now) {
    for (const [ids, d] of Object.entries(msg.d)) {
      const id = +ids;
      let e = this.list.get(id);
      if (!e) { e = { id, def: d, buf: [], x: 0, z: 0, r: 0, hp: 1, mhp: 1, fl: 0, atkT: 9, walkPhase: 0, deadT: 0 }; this.list.set(id, e); }
      const rebuild = !e.def || e.model == null || this.modelKey(e.def) !== this.modelKey(d);
      e.def = d;
      if (rebuild) this.buildModel(e);
      else this.updateDefVisual(e);
      if (d.k === 'r') { e.x = d.x; e.z = d.z; e.buf = [{ t: now, x: d.x, z: d.z, r: 0 }]; }
    }
    for (const a of msg.e) {
      const e = this.list.get(a[0]);
      if (!e) continue;
      const first = !e.buf.length;
      e.buf.push({ t: now, x: a[1], z: a[2], r: a[3] });
      if (e.buf.length > 6) e.buf.shift();
      if (first) { e.x = a[1]; e.z = a[2]; e.r = a[3]; }
      const wasDead = e.fl & 1;
      e.hp = a[4]; e.mhp = a[5]; e.fl = a[6]; e.tgt = a[7];
      if (!wasDead && e.fl & 1) e.deadT = 0;
    }
    for (const id of msg.g) this.removeEnt(id);
  }
  modelKey(d) {
    if (d.k === 'p') return `p${d.a}${d.s}${d.c}${d.w}${d.at}${d.ht}${d.tr >= 2}${d.mt}`;
    if (d.k === 'r') return `r${d.rk}${d.t}`;
    if (d.k === 'hs') return `hs${d.h}${d.st}`;
    return d.k + (d.mt || '');
  }
  buildModel(e) {
    if (e.model) { this.s3.scene.remove(e.model); this.hitboxes = this.hitboxes.filter(h => h.userData.eid !== e.id); }
    const d = e.def;
    let m;
    let hbH = 2, hbR = 0.8;
    switch (d.k) {
      case 'p': m = makePlayerModel(d); break;
      case 'm': m = makeMobModel(d, MOBS); hbR = Math.max(0.8, (d.rad || 0.7) * 1.2); hbH = 2 * (d.sc || 1); break;
      case 'r': m = makeResource(d); hbR = 1.3; hbH = d.rk === 'tree' ? 4 : 1.5; break;
      case 'hs': {
        const hh = this.game.world?.hearths.find(h => h.id === d.h);
        m = makeHearthstone(hh?.type || this.map.hearths.find(h => h.id === d.h)?.type, d.st || 1);
        hbR = 3; hbH = 7;
        break;
      }
      case 'c': m = makeCaravan(); hbR = 2.2; hbH = 2.5; break;
      case 'l': m = makeLoot(); hbR = 0.8; hbH = 1.2; break;
      default: m = new THREE.Group();
    }
    e.model = m;
    const hb = new THREE.Mesh(new THREE.CylinderGeometry(hbR, hbR, hbH, 8), new THREE.MeshBasicMaterial({ visible: false }));
    hb.position.y = hbH / 2;
    hb.userData.eid = e.id;
    m.add(hb);
    this.hitboxes.push(hb);
    m.traverse(o => { o.userData.eid ??= e.id; });
    this.s3.scene.add(m);
    if (d.k === 'r') this.updateDefVisual(e);
    if (!e.plate && d.k !== 'r') {
      e.plate = document.createElement('div');
      e.plate.className = 'plate';
      this.platesEl.appendChild(e.plate);
    }
    e.plateKey = '';
  }
  updateDefVisual(e) {
    const d = e.def;
    if (d.k === 'r' && e.model) {
      e.model.userData.live.visible = !!d.av;
      e.model.userData.dead.visible = !d.av;
    }
  }
  removeEnt(id) {
    const e = this.list.get(id);
    if (!e) return;
    if (e.model) this.s3.scene.remove(e.model);
    if (e.plate) e.plate.remove();
    this.hitboxes = this.hitboxes.filter(h => h.userData.eid !== id);
    this.list.delete(id);
    if (this.game.target === id) this.game.setTarget(null);
  }
  clear() { for (const id of [...this.list.keys()]) this.removeEnt(id); }

  onAttackFx(id, style) {
    const e = this.list.get(id);
    if (e) { e.atkT = 0; e.atkStyle = style; }
  }

  // relation of an entity to the local player
  relation(e) {
    const d = e.def, G = this.game;
    if (!d) return 'neutral';
    if (e.id === G.myId) return 'self';
    if (d.k === 'p') {
      if (d.pt) return 'party';
      if (G.me && d.g && d.g === G.me.guild) return 'guild';
      if (d.f === 'outlaw') return 'outlaw';
      if (d.f === 'combat') return 'combat';
      return 'player';
    }
    if (d.k === 'm') {
      if (d.fa === 'guard') return G.me?.flag === 'outlaw' ? 'hostile' : 'guard';
      if (d.fa === 'player') return d.o === G.myId ? 'pet' : 'neutral';
      return 'hostile';
    }
    if (d.k === 'c') return d.o === G.me?.name ? 'party' : 'neutral';
    if (d.k === 'hs') return 'guard';
    return 'neutral';
  }

  update(dt, t, now) {
    const G = this.game;
    const renderT = now - INTERP_MS;
    const cam = this.s3.camera;
    const W = window.innerWidth, H = window.innerHeight;
    const v = new THREE.Vector3();
    const camPos = cam.position;
    for (const e of this.list.values()) {
      if (!e.model) continue;
      const self = e.id === G.myId;
      if (self) {
        e.x = G.px; e.z = G.pz; e.r = G.pr;
      } else if (e.buf.length) {
        // interpolate
        let a = e.buf[0], b = e.buf[e.buf.length - 1];
        for (let i = 0; i < e.buf.length - 1; i++) if (e.buf[i].t <= renderT && e.buf[i + 1].t >= renderT) { a = e.buf[i]; b = e.buf[i + 1]; break; }
        let k = b.t === a.t ? 1 : (renderT - a.t) / (b.t - a.t);
        k = Math.max(0, Math.min(1, k));
        const nx = a.x + (b.x - a.x) * k, nz = a.z + (b.z - a.z) * k;
        const moved = Math.hypot(nx - e.x, nz - e.z);
        e.speed = dt > 0 ? moved / dt : 0;
        e.x = nx; e.z = nz;
        let dr = b.r - e.r;
        while (dr > Math.PI) dr -= Math.PI * 2;
        while (dr < -Math.PI) dr += Math.PI * 2;
        e.r += dr * Math.min(1, dt * 12);
      }
      const d = e.def;
      let y = this.map.height(e.x, e.z);
      if (y < -0.6 && (d.k === 'p' || d.k === 'm')) y = -1.0;
      if (d.k === 'm' && MOBS[d.mt]?.model === 'wyrm') y = Math.max(y, 0);
      e.model.position.set(e.x, y, e.z);
      if (d.k !== 'r' && d.k !== 'hs' && d.k !== 'l') e.model.rotation.y = e.r;
      const dead = !!(e.fl & 1);
      if (dead) e.deadT += dt;
      e.atkT += dt;
      const moving = self ? G.moving : (e.speed || 0) > 0.6;
      const spd = self ? G.curSpeed : e.speed || 0;
      if (moving) e.walkPhase += dt * Math.max(4, spd * 1.6);
      if (d.k === 'p' || d.k === 'm') {
        animate(e.model, { moving: moving && !dead, walkPhase: e.walkPhase, dead, deadT: e.deadT, atkT: e.atkT, atkStyle: e.atkStyle, casting: !!(e.fl & 2), channel: !!(e.fl & 16), mounted: !!d.mt && d.k === 'p' }, t, dt);
      } else if (d.k === 'hs') {
        const c = e.model.userData.crystal;
        c.rotation.y += dt * 0.6;
        c.position.y = c.userData.baseY ??= c.position.y;
        c.position.y = c.userData.baseY + Math.sin(t * 1.2) * 0.25;
        e.model.userData.halo.rotation.y -= dt * 0.3;
      } else if (d.k === 'c') {
        for (const w of e.model.userData.wheels) w.rotation.x += (e.speed || 0) * dt * 2;
        animate(e.model.userData.ox, { moving: (e.speed || 0) > 0.3, walkPhase: (e.walkPhase += dt * 5) }, t, dt);
      } else if (d.k === 'l') {
        const s = e.model.userData.spark;
        s.rotation.y += dt * 3; s.position.y = 1.3 + Math.sin(t * 3) * 0.15;
      }
      // dead mobs sink away
      if (dead && d.k === 'm' && e.deadT > 6) e.model.position.y -= (e.deadT - 6) * 0.6;
      // nameplates
      if (!e.plate) continue;
      const dist = Math.hypot(e.x - camPos.x, e.z - camPos.z);
      const show = dist < 60 && !(dead && d.k === 'm' && e.deadT > 3) && (d.k !== 'l' || dist < 25);
      if (!show) { if (e.plate.style.display !== 'none') e.plate.style.display = 'none'; continue; }
      const top = d.k === 'hs' ? 9 : d.k === 'c' ? 3.5 : d.k === 'l' ? 1.8 : 2.3 * (d.sc || 1) * (d.k === 'm' && (MOBS[d.mt]?.model === 'troll') ? 1.3 : 1) + (d.mt && d.k === 'p' ? 0.9 : 0);
      v.set(e.x, y + top, e.z).project(cam);
      if (v.z > 1 || v.x < -1.2 || v.x > 1.2 || v.y < -1.2 || v.y > 1.2) { e.plate.style.display = 'none'; continue; }
      e.plate.style.display = '';
      e.plate.style.left = ((v.x + 1) / 2) * W + 'px';
      e.plate.style.top = ((1 - v.y) / 2) * H + 'px';
      e.plate.style.opacity = dist > 45 ? String(1 - (dist - 45) / 15) : '1';
      const rel = this.relation(e);
      const hpPct = e.mhp ? Math.max(0, Math.round((e.hp / e.mhp) * 100)) : 100;
      const sel = G.target === e.id;
      const key = `${rel}|${hpPct}|${sel}|${d.n}|${d.l}|${d.g}|${d.f}|${d.my}|${dead}|${d.e}${d.b}`;
      if (key !== e.plateKey) {
        e.plateKey = key;
        const col = { self: '#ffffff', party: '#7ab8ff', guild: '#6fe08a', outlaw: '#ff4a3a', combat: '#d08cff', player: '#f0f0e0', hostile: '#ff7a5a', guard: '#8ab4ff', pet: '#7af0e0', neutral: '#e0d8c0' }[rel];
        const friendly = ['self', 'party', 'guild', 'player', 'guard', 'pet', 'neutral'].includes(rel);
        let name = d.n || '';
        if (d.k === 'm' && d.b) name = '☠ ' + name;
        else if (d.k === 'm' && d.e) name = '★ ' + name;
        const lvl = d.l ? `<span style="color:#ccc">${d.l}</span> ` : '';
        const title = d.k === 'p' && d.my ? '<div class="title">Mayor</div>' : '';
        const guild = d.k === 'p' && d.g ? `<div class="pg">&lt;${d.g}&gt;</div>` : '';
        const showHp = (d.k === 'm' || d.k === 'p' || d.k === 'c' || d.k === 'hs') && !dead && (hpPct < 100 || sel || rel === 'hostile');
        e.plate.className = `plate${friendly ? ' friendly' : ''}${sel ? ' sel' : ''}`;
        e.plate.innerHTML = `${title}<div class="pn" style="color:${col}">${lvl}${name}</div>${guild}${showHp && e.id !== G.myId ? `<div class="ph"><div style="width:${hpPct}%"></div></div>` : ''}`;
      }
    }
  }

  itemName(id) { return ITEMS[id]?.name || id; }
}
