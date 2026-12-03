// Combat and world visual effects + floating combat text.
import * as THREE from 'three';

const COL = {
  fire: 0xff7020, frost: 0x90d8ff, arcane: 0xc080ff, spirit: 0x60f0e0, holy: 0xffe070, heal: 0x70ff90, poison: 0x80e040,
  shadow: 0x302040, sound: 0xff90d0, arrow: 0xd0b080, slash: 0xffffff, quake: 0xb08050, ring: 0xffd070, shield: 0xa0d0ff,
  spin: 0xe0e0e0, volley: 0xd0b080, meteor: 0xff5010, drain: 0xff3040, dash: 0xc0b090, bow: 0xd0b080,
};
const RANGED_AA = { bow: 'arrow', staff: 'arcane', mace: 'holy', lute: 'sound', spirit: 'spirit', fire: 'fire' };

export class FX {
  constructor(s3, map, game) {
    this.s3 = s3; this.map = map; this.game = game;
    this.list = [];
    this.floatEl = document.getElementById('floaters');
    this.floats = [];
    this.sphere = new THREE.SphereGeometry(0.25, 8, 6);
    this.ringGeo = new THREE.RingGeometry(0.85, 1, 40);
    this.ringGeo.rotateX(-Math.PI / 2);
    this.discGeo = new THREE.CircleGeometry(1, 40);
    this.discGeo.rotateX(-Math.PI / 2);
    this.channels = new Map();
  }
  pos(id, h = 1.2) {
    const e = this.game.ents.list.get(id);
    if (!e) return null;
    return new THREE.Vector3(e.x, (e.model ? e.model.position.y : this.map.height(e.x, e.z)) + h * (e.def?.sc || 1), e.z);
  }
  basic(color, opacity = 1, add = true) {
    return new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending });
  }
  add(obj, life, update) {
    this.s3.scene.add(obj);
    this.list.push({ obj, life, t: 0, update });
  }

  projectile(fromId, toId, kind, speed = 40) {
    const a = this.pos(fromId, 1.4), b = this.pos(toId, 1.0);
    if (!a || !b) return;
    const c = COL[kind] ?? 0xffffff;
    const g = new THREE.Group();
    const core = new THREE.Mesh(this.sphere, this.basic(c, 1));
    g.add(core);
    if (kind === 'arrow') { core.scale.set(0.25, 0.25, 3); }
    else { const halo = new THREE.Mesh(this.sphere, this.basic(c, 0.35)); halo.scale.setScalar(2.2); g.add(halo); }
    g.position.copy(a);
    const dist = a.distanceTo(b);
    const life = Math.max(0.12, dist / speed);
    this.add(g, life, (f, k) => {
      const bb = this.pos(toId, 1.0) || b;
      g.position.lerpVectors(a, bb, k);
      if (kind === 'arrow') g.position.y += Math.sin(k * Math.PI) * dist * 0.05;
      g.lookAt(bb);
      if (k >= 1) this.burst(bb, c, 10, 4);
    });
  }
  ring(x, z, radius, color, life = 0.6, y = null, fill = false) {
    const m = new THREE.Mesh(fill ? this.discGeo : this.ringGeo, this.basic(color, 0.8));
    m.position.set(x, (y ?? this.map.height(x, z)) + 0.25, z);
    this.add(m, life, (f, k) => {
      m.scale.setScalar(0.2 + radius * k);
      m.material.opacity = 0.8 * (1 - k);
    });
  }
  telegraph(x, z, r, ms) {
    const m = new THREE.Mesh(this.discGeo, this.basic(0xff2010, 0.25, false));
    const edge = new THREE.Mesh(this.ringGeo, this.basic(0xff4020, 0.8, false));
    const g = new THREE.Group();
    g.add(m, edge);
    g.position.set(x, this.map.height(x, z) + 0.3, z);
    edge.scale.setScalar(r);
    this.add(g, ms / 1000, (f, k) => { m.scale.setScalar(r * k); m.material.opacity = 0.2 + 0.25 * k; });
  }
  burst(p, color, n = 14, speed = 6, life = 0.7, up = 2) {
    const pos = new Float32Array(n * 3), vel = [];
    for (let i = 0; i < n; i++) {
      pos.set([p.x, p.y, p.z], i * 3);
      vel.push([(Math.random() - 0.5) * speed, Math.random() * speed * 0.6 + up, (Math.random() - 0.5) * speed]);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const m = new THREE.PointsMaterial({ color, size: 0.35, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    const pts = new THREE.Points(g, m);
    let last = 0;
    this.add(pts, life, (f, k) => {
      const dt = (k - last) * life; last = k;
      const arr = g.attributes.position.array;
      for (let i = 0; i < n; i++) {
        vel[i][1] -= 9 * dt * 0.5;
        arr[i * 3] += vel[i][0] * dt; arr[i * 3 + 1] += vel[i][1] * dt; arr[i * 3 + 2] += vel[i][2] * dt;
      }
      g.attributes.position.needsUpdate = true;
      m.opacity = 1 - k;
    });
  }
  sparkle(id, color, n = 16, h = 2) {
    const p = this.pos(id, 0.2);
    if (!p) return;
    const pos = new Float32Array(n * 3), off = [];
    for (let i = 0; i < n; i++) { off.push([(Math.random() - 0.5) * 1.4, Math.random() * 0.5, (Math.random() - 0.5) * 1.4, 1 + Math.random()]); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const m = new THREE.PointsMaterial({ color, size: 0.3, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    const pts = new THREE.Points(g, m);
    this.add(pts, 1.1, (f, k) => {
      const pp = this.pos(id, 0.2) || p;
      const arr = g.attributes.position.array;
      for (let i = 0; i < n; i++) arr.set([pp.x + off[i][0], pp.y + off[i][1] + k * h * off[i][3], pp.z + off[i][2]], i * 3);
      g.attributes.position.needsUpdate = true;
      m.opacity = 1 - k * k;
    });
  }
  pillar(id, color, h = 8, life = 1.0) {
    const p = this.pos(id, 0);
    if (!p) return;
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, h, 12, 1, true), this.basic(color, 0.5));
    m.position.set(p.x, p.y + h / 2, p.z);
    this.add(m, life, (f, k) => { m.material.opacity = 0.5 * (1 - k); m.scale.x = m.scale.z = 1 + k * 0.6; });
  }
  bubble(id, color) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(1.3, 14, 10), this.basic(color, 0.3));
    this.add(m, 0.9, (f, k) => { const p = this.pos(id, 1.0); if (p) m.position.copy(p); m.material.opacity = 0.35 * (1 - k); m.scale.setScalar(1 + k * 0.2); });
  }
  slash(id, tgtId, color = 0xffffff) {
    const p = this.pos(tgtId, 1.2) || this.pos(id, 1.2);
    if (!p) return;
    const m = new THREE.Mesh(new THREE.TorusGeometry(1.1, 0.06, 4, 16, Math.PI), this.basic(color, 0.9));
    m.position.copy(p);
    const a = this.pos(id, 1.2);
    if (a) m.lookAt(a);
    m.rotation.z = Math.random() * Math.PI;
    this.add(m, 0.25, (f, k) => { m.material.opacity = 0.9 * (1 - k); m.scale.setScalar(1 + k * 0.4); });
  }
  beam(fromId, toId, color, life = 0.4) {
    const a = this.pos(fromId, 1.2), b = this.pos(toId, 1.2);
    if (!a || !b) return;
    const len = a.distanceTo(b);
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, len, 6, 1, true), this.basic(color, 0.8));
    m.position.lerpVectors(a, b, 0.5);
    m.lookAt(b); m.rotateX(Math.PI / 2);
    this.add(m, life, (f, k) => { m.material.opacity = 0.8 * (1 - k); });
  }
  meteor(x, z) {
    const y0 = this.map.height(x, z);
    const m = new THREE.Mesh(new THREE.IcosahedronGeometry(1.4, 0), new THREE.MeshBasicMaterial({ color: 0xff5010 }));
    this.add(m, 0.5, (f, k) => {
      m.position.set(x - 10 * (1 - k), y0 + 30 * (1 - k), z);
      if (k >= 1) { this.burst(new THREE.Vector3(x, y0 + 0.5, z), 0xff6010, 40, 14, 1, 3); this.ring(x, z, 7, 0xff5010, 0.7); }
    });
  }

  // ------------------------------------------------------------ server fx events
  handle(f) {
    const G = this.game;
    switch (f.k) {
      case 'aa': {
        const style = RANGED_AA[f.w];
        G.ents.onAttackFx(f.id, style === 'arrow' ? 'bow' : style ? 'cast' : 'melee');
        if (style) this.projectile(f.id, f.tgt, style, style === 'arrow' ? 55 : 35);
        else if (f.w !== 'melee' || Math.random() < 0.5) this.slash(f.id, f.tgt, 0xffffff);
        break;
      }
      case 'ab': this.ability(f); break;
      case 'cast': G.onCastFx?.(f); { const p = this.pos(f.id, 0.1); if (p) this.ring(p.x, p.z, 1.6, 0xffd070, f.d / 1000); } break;
      case 'dmg': this.damageText(f); { const e = G.ents.list.get(f.id); if (e?.model) this.flash(e); } break;
      case 'heal': if (f.id === G.myId || f.s === G.myId) this.floatText(f.id, '+' + f.v, 'heal'); break;
      case 'miss': if (f.id === G.myId || f.s === G.myId) this.floatText(f.id, 'Miss', 'miss'); break;
      case 'die': { const p = this.pos(f.id, 1); if (p) this.burst(p, 0x888888, 12, 3); } break;
      case 'lvl': this.pillar(f.id, 0xffd040, 14, 2); this.sparkle(f.id, 0xffe080, 40, 6); break;
      case 'stun': this.sparkle(f.id, 0xffff80, 8, 0.6); break;
      case 'shield': this.bubble(f.id, 0xa0d0ff); break;
      case 'summon': this.pillar(f.id, 0x80f0ff, 5, 0.8); this.sparkle(f.id, 0x80f0ff, 20, 3); break;
      case 'evade': this.floatText(f.id, 'Evade', 'miss'); break;
      case 'tele': this.telegraph(f.tx, f.tz, f.r, f.d); break;
      case 'slam': this.ring(f.tx, f.tz, f.r, 0xff5020, 0.6); this.burst(new THREE.Vector3(f.tx, this.map.height(f.tx, f.tz) + 0.5, f.tz), 0xb08050, 40, 12, 0.9); G.shake?.(0.5); break;
      case 'dodge': { const p = this.pos(f.id, 0.2); if (p) this.burst(p, 0xc0b090, 10, 3, 0.5, 0.5); } break;
      case 'mana': if (f.id === G.myId) this.floatText(f.id, '+' + f.v, 'mana'); break;
      case 'chan': break;
    }
  }
  ability(f) {
    const G = this.game;
    const c = COL[f.fx] ?? 0xffffff;
    const tp = () => new THREE.Vector3(f.tx, this.map.height(f.tx, f.tz) + 0.5, f.tz);
    const self = f.id === f.tgt;
    G.ents.onAttackFx(f.id, ['arrow', 'volley'].includes(f.fx) ? 'bow' : ['slash', 'spin', 'quake', 'shadow'].includes(f.fx) ? 'melee' : 'cast');
    switch (f.fx) {
      case 'slash': this.slash(f.id, f.tgt, 0xffe0a0); this.slash(f.id, f.tgt, 0xffffff); break;
      case 'spin': { const p = this.pos(f.id, 0.4); if (p) { this.ring(p.x, p.z, 6, 0xe0e0e0, 0.4); this.ring(p.x, p.z, 5, 0xffffff, 0.3); } break; }
      case 'quake': this.ring(f.tx, f.tz, 8, c, 0.6); this.burst(tp(), c, 30, 8, 0.8); G.shake?.(0.25); break;
      case 'ring': { const p = this.pos(f.id, 0.3); if (p) this.ring(p.x, p.z, 10, c, 0.7); this.sparkle(f.id, c, 16, 2); break; }
      case 'shield': this.bubble(f.tgt, c); break;
      case 'poison': if (!self) this.projectile(f.id, f.tgt, 'poison', 30); this.sparkle(f.tgt, c, 14, 1.5); break;
      case 'shadow': this.burst(this.pos(f.id, 1) || tp(), 0x403050, 20, 4, 0.6); break;
      case 'arrow': this.projectile(f.id, f.tgt, 'arrow', 60); break;
      case 'volley': for (let i = 0; i < 8; i++) setTimeout(() => { const p = tp(); p.x += (Math.random() - 0.5) * 8; p.z += (Math.random() - 0.5) * 8; this.burst(p, c, 5, 3, 0.4); }, i * 60); this.ring(f.tx, f.tz, 6, c, 0.6); break;
      case 'dash': this.burst(this.pos(f.id, 0.3) || tp(), c, 14, 4, 0.5, 0.5); break;
      case 'fire': this.projectile(f.id, f.tgt, 'fire', 35); break;
      case 'frost': { const p = this.pos(f.id, 0.3); if (p) { this.ring(p.x, p.z, 7, c, 0.8, null, true); this.burst(p, c, 30, 9, 0.8); } break; }
      case 'arcane': if (self) this.burst(this.pos(f.id, 1) || tp(), c, 24, 6, 0.5); else for (let i = 0; i < 3; i++) setTimeout(() => this.projectile(f.id, f.tgt, 'arcane', 45), i * 90); break;
      case 'meteor': this.meteor(f.tx, f.tz); break;
      case 'spirit': if (self) this.sparkle(f.id, c, 20, 2); else this.projectile(f.id, f.tgt, 'spirit', 35); break;
      case 'drain': this.beam(f.tgt, f.id, c, 0.5); this.sparkle(f.id, c, 10, 1.5); break;
      case 'holy': this.pillar(f.tgt, c, 10, 0.6); this.burst(tp(), c, 16, 5, 0.6); break;
      case 'heal': if (self) { const p = this.pos(f.id, 0.3); if (p) this.ring(p.x, p.z, 10, c, 0.8); } this.sparkle(f.tgt, c, 22, 2.5); break;
      case 'sound': if (self) { const p = this.pos(f.id, 0.5); if (p) { this.ring(p.x, p.z, 9, c, 0.5); setTimeout(() => this.ring(p.x, p.z, 9, c, 0.5), 120); } } else this.projectile(f.id, f.tgt, 'sound', 32); break;
    }
  }
  flash(e) {
    if (e.flashT) return;
    e.flashT = true;
    const mats = [];
    e.model.traverse(o => { if (o.isMesh && o.material?.emissive && o.material.visible !== false) mats.push(o); });
    const saved = mats.map(o => o.material);
    for (const o of mats) { o.material = o.material.clone(); o.material.emissive.setHex(0x803020); }
    setTimeout(() => { mats.forEach((o, i) => { o.material.dispose(); o.material = saved[i]; }); e.flashT = false; }, 90);
  }
  damageText(f) {
    const G = this.game;
    const mineSrc = f.s === G.myId || G.myPets?.has(f.s);
    if (f.id === G.myId) this.floatText(f.id, '-' + f.v, 'taken');
    else if (mineSrc) this.floatText(f.id, String(f.v), f.c ? 'crit' : '');
  }
  floatText(id, text, cls) {
    const p = this.pos(id, 2.4);
    if (!p) return;
    const el = document.createElement('div');
    el.className = 'floater ' + (cls || '');
    if (cls === 'mana') el.style.color = '#7aa8ff';
    el.textContent = text;
    this.floatEl.appendChild(el);
    this.floats.push({ el, p, t: 0, dx: (Math.random() - 0.5) * 40 });
  }
  floatXp(n) {
    const p = this.pos(this.game.myId, 2.8);
    if (!p) return;
    const el = document.createElement('div');
    el.className = 'floater xp';
    el.textContent = `+${n} XP`;
    this.floatEl.appendChild(el);
    this.floats.push({ el, p, t: 0, dx: 0 });
  }

  update(dt) {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const f = this.list[i];
      f.t += dt;
      const k = Math.min(1, f.t / f.life);
      f.update(f, k);
      if (k >= 1) {
        this.s3.scene.remove(f.obj);
        f.obj.traverse(o => { if (o.material) o.material.dispose?.(); if (o.geometry && o.geometry !== this.sphere && o.geometry !== this.ringGeo && o.geometry !== this.discGeo) o.geometry.dispose(); });
        this.list.splice(i, 1);
      }
    }
    const cam = this.s3.camera, W = window.innerWidth, H = window.innerHeight;
    const v = new THREE.Vector3();
    for (let i = this.floats.length - 1; i >= 0; i--) {
      const f = this.floats[i];
      f.t += dt;
      if (f.t > 1.3) { f.el.remove(); this.floats.splice(i, 1); continue; }
      v.copy(f.p).project(cam);
      if (v.z > 1) { f.el.style.display = 'none'; continue; }
      f.el.style.display = '';
      f.el.style.left = ((v.x + 1) / 2) * W + f.dx * f.t + 'px';
      f.el.style.top = ((1 - v.y) / 2) * H - f.t * 60 + 'px';
      f.el.style.opacity = String(Math.min(1, 2.2 - f.t * 1.7));
    }
  }
}
