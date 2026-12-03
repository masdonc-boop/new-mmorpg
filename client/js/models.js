// Procedural low-poly models for everything in the Riftlands.
import * as THREE from 'three';

const matCache = new Map();
export function mat(color, o = {}) {
  const key = color + '|' + JSON.stringify(o);
  let m = matCache.get(key);
  if (!m) {
    if (o.basic) m = new THREE.MeshBasicMaterial({ color, transparent: !!o.opacity, opacity: o.opacity ?? 1, depthWrite: o.opacity ? false : true });
    else m = new THREE.MeshLambertMaterial({ color, flatShading: o.flat !== false, emissive: o.emissive ?? 0x000000, emissiveIntensity: o.ei ?? 1, transparent: !!o.opacity, opacity: o.opacity ?? 1 });
    matCache.set(key, m);
  }
  return m;
}
const geoCache = new Map();
function geo(key, make) {
  let g = geoCache.get(key);
  if (!g) { g = make(); geoCache.set(key, g); }
  return g;
}
const box = (w, h, d) => geo(`b${w},${h},${d}`, () => new THREE.BoxGeometry(w, h, d));
const cyl = (rt, rb, h, s = 8) => geo(`c${rt},${rb},${h},${s}`, () => new THREE.CylinderGeometry(rt, rb, h, s));
const cone = (r, h, s = 8) => geo(`k${r},${h},${s}`, () => new THREE.ConeGeometry(r, h, s));
const sph = (r, w = 8, h = 6) => geo(`s${r},${w},${h}`, () => new THREE.SphereGeometry(r, w, h));
const ico = (r, d = 0) => geo(`i${r},${d}`, () => new THREE.IcosahedronGeometry(r, d));
const dode = r => geo(`d${r}`, () => new THREE.DodecahedronGeometry(r, 0));
const octa = r => geo(`o${r}`, () => new THREE.OctahedronGeometry(r, 0));

export function mesh(g, m, x = 0, y = 0, z = 0, shadow = true) {
  const o = new THREE.Mesh(g, m);
  o.position.set(x, y, z);
  if (shadow) { o.castShadow = true; }
  return o;
}
function pivot(parent, x, y, z) {
  const p = new THREE.Group();
  p.position.set(x, y, z);
  parent.add(p);
  return p;
}
const hex = c => (typeof c === 'string' ? parseInt(c.replace('#', ''), 16) : c);
function shade(c, k) {
  const col = new THREE.Color(hex(c));
  col.multiplyScalar(k);
  return col.getHex();
}

// ---------------------------------------------------------------- weapons
function makeWeapon(type, accent = 0xd0c090) {
  const g = new THREE.Group();
  const steel = mat(0xc8ccd4), wood = mat(0x6b4a2a), dark = mat(0x2a2420);
  switch (type) {
    case 'sword':
      g.add(mesh(box(0.08, 1.0, 0.03), steel, 0, 0.55, 0));
      g.add(mesh(box(0.3, 0.05, 0.08), mat(accent), 0, 0.05, 0));
      g.add(mesh(box(0.05, 0.2, 0.05), dark, 0, -0.07, 0));
      break;
    case 'daggers':
      g.add(mesh(box(0.06, 0.45, 0.02), steel, 0, 0.3, 0));
      g.add(mesh(box(0.16, 0.04, 0.06), mat(accent), 0, 0.06, 0));
      break;
    case 'bow': {
      const arc = new THREE.Mesh(geo('bow', () => new THREE.TorusGeometry(0.6, 0.035, 4, 14, Math.PI * 0.9)), wood);
      arc.rotation.z = Math.PI / 2 + Math.PI * 0.05;
      arc.castShadow = true;
      g.add(arc);
      const s = mesh(box(0.01, 1.16, 0.01), mat(0xeeeeee), -0.0, 0, 0, false);
      s.position.x = 0.04;
      g.add(s);
      break;
    }
    case 'staff':
      g.add(mesh(cyl(0.035, 0.045, 1.7, 5), wood, 0, 0.5, 0));
      g.add(mesh(octa(0.13), mat(accent, { emissive: accent, ei: 0.8 }), 0, 1.42, 0));
      break;
    case 'mace':
      g.add(mesh(cyl(0.035, 0.035, 0.75, 5), wood, 0, 0.3, 0));
      g.add(mesh(dode(0.15), steel, 0, 0.72, 0));
      break;
    case 'lute':
      g.add(mesh(sph(0.22, 8, 6), wood, 0, 0.1, 0)).scale.set(1, 1.2, 0.5);
      g.add(mesh(box(0.06, 0.6, 0.04), mat(0x4a3220), 0, 0.5, 0));
      break;
    case 'claws':
      g.add(mesh(cone(0.06, 0.3, 4), mat(0xe8e0d0), 0, 0.15, 0));
      break;
  }
  return g;
}

// ---------------------------------------------------------------- humanoid
export function makeHumanoid(o = {}) {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const skin = mat(o.skin ?? 0xe0b090);
  const main = hex(o.color ?? 0x8a6a4a);
  const accent = hex(o.accent ?? 0xd0c090);
  const armor = o.armor;
  const torsoCol = armor === 'plate' ? 0x9aa0aa : armor === 'leather' ? 0x6a4a2e : armor === 'cloth' ? main : main;
  const legCol = armor === 'plate' ? 0x7a808a : armor === 'cloth' ? shade(main, 0.6) : 0x4a3a2c;
  const bulky = o.bulky ? 1.35 : 1;
  const P = {};
  // legs
  P.legL = pivot(body, -0.15 * bulky, 0.95, 0);
  P.legR = pivot(body, 0.15 * bulky, 0.95, 0);
  for (const L of [P.legL, P.legR]) {
    L.add(mesh(box(0.22 * bulky, 0.8, 0.25 * bulky), mat(legCol), 0, -0.42, 0));
    L.add(mesh(box(0.24 * bulky, 0.14, 0.34 * bulky), mat(0x3a2a1c), 0, -0.86, 0.04));
  }
  // torso
  P.torso = pivot(body, 0, 0.95, 0);
  const tw = 0.58 * bulky;
  P.torso.add(mesh(box(tw, 0.74, 0.34 * bulky), mat(torsoCol), 0, 0.4, 0));
  P.torso.add(mesh(box(tw + 0.02, 0.1, 0.36 * bulky), mat(main), 0, 0.06, 0)); // belt / sash
  if (armor === 'plate') {
    P.torso.add(mesh(box(0.22, 0.14, 0.4), mat(0xb0b6c0), -tw / 2 - 0.02, 0.72, 0));
    P.torso.add(mesh(box(0.22, 0.14, 0.4), mat(0xb0b6c0), tw / 2 + 0.02, 0.72, 0));
    P.torso.add(mesh(box(0.2, 0.3, 0.02), mat(main), 0, 0.45, 0.18));
  }
  if (armor === 'cloth') {
    P.torso.add(mesh(cyl(0.3, 0.46, 0.82, 8), mat(main), 0, -0.36, 0));
    P.torso.add(mesh(box(0.08, 0.6, 0.02), mat(accent), 0, 0.42, 0.18));
  }
  if (o.cape) {
    const capeMesh = mesh(box(0.5, 1.0, 0.04), mat(shade(main, 0.75)), 0, 0.25, -0.2);
    P.torso.add(capeMesh);
  }
  // head
  P.head = pivot(P.torso, 0, 0.9, 0);
  P.head.add(mesh(box(0.34, 0.36, 0.34), skin, 0, 0.18, 0));
  P.head.add(mesh(box(0.05, 0.05, 0.02), mat(0x111111), -0.08, 0.2, 0.17, false));
  P.head.add(mesh(box(0.05, 0.05, 0.02), mat(0x111111), 0.08, 0.2, 0.17, false));
  if (o.helm) {
    const hc = armor === 'plate' ? 0xa0a6b0 : armor === 'cloth' ? main : 0x5a3e26;
    if (armor === 'cloth') P.head.add(mesh(cone(0.3, 0.5, 6), mat(hc), 0, 0.5, -0.02));
    else P.head.add(mesh(box(0.4, 0.22, 0.4), mat(hc), 0, 0.33, 0));
  } else {
    P.head.add(mesh(box(0.36, 0.1, 0.36), mat(o.hair ?? 0x3a2414), 0, 0.37, -0.01));
  }
  if (o.horns) {
    P.head.add(mesh(cone(0.06, 0.3, 4), mat(0xe0d8c0), -0.16, 0.42, 0)).rotation.z = 0.5;
    P.head.add(mesh(cone(0.06, 0.3, 4), mat(0xe0d8c0), 0.16, 0.42, 0)).rotation.z = -0.5;
  }
  if (o.hood) P.head.add(mesh(cone(0.28, 0.55, 6), mat(main), 0, 0.42, -0.04));
  // arms
  const armLen = o.bulky ? 0.86 : 0.66;
  P.armL = pivot(P.torso, -(tw / 2 + 0.09), 0.7, 0);
  P.armR = pivot(P.torso, tw / 2 + 0.09, 0.7, 0);
  for (const A of [P.armL, P.armR]) {
    A.add(mesh(box(0.16 * bulky, armLen, 0.18 * bulky), mat(armor === 'plate' ? 0x8a909a : torsoCol), 0, -armLen / 2, 0));
    A.add(mesh(box(0.15 * bulky, 0.14, 0.16 * bulky), o.bulky ? skin : skin, 0, -armLen - 0.05, 0));
  }
  // weapon
  if (o.weapon) {
    const w = makeWeapon(o.weapon, accent);
    w.position.set(0, -armLen - 0.05, 0.05);
    w.rotation.x = Math.PI / 2.2;
    if (o.weapon === 'bow') { w.rotation.set(0, Math.PI / 2, 0); P.armL.add(w); w.position.set(0, -armLen - 0.05, 0.05); }
    else P.armR.add(w);
    if (o.weapon === 'daggers') {
      const w2 = makeWeapon('daggers', accent);
      w2.position.set(0, -armLen - 0.05, 0.05);
      w2.rotation.x = Math.PI / 2.2;
      P.armL.add(w2);
    }
    if (o.weapon === 'lute') { w.rotation.set(0.3, 0, 1.2); w.position.set(-0.1, -armLen + 0.1, 0.25); }
    P.weapon = w;
  }
  if (o.shield) {
    const sh = mesh(box(0.08, 0.62, 0.5), mat(accent), -0.1, -armLen + 0.15, 0.05);
    sh.add(mesh(box(0.02, 0.4, 0.3), mat(shade(accent, 0.6)), -0.05, 0, 0));
    P.armL.add(sh);
  }
  const s = (o.scale ?? 1) * (o.bulky ? 1.0 : 1);
  root.scale.setScalar(s);
  root.userData.parts = P;
  root.userData.kind = 'humanoid';
  root.userData.hunch = o.bulky ? 0.25 : 0;
  body.rotation.x = root.userData.hunch;
  P.body = body;
  return root;
}

// ---------------------------------------------------------------- creatures
function makeQuadruped(o) {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const c = mat(o.color), dark = mat(shade(o.color, 0.6));
  const L = o.len ?? 1.1, H = o.height ?? 0.55, W = o.width ?? 0.42;
  const legH = o.legH ?? 0.5;
  const P = { body };
  body.add(mesh(box(W, H, L), c, 0, legH + H / 2, 0));
  P.head = pivot(body, 0, legH + H * 0.8, L / 2);
  P.head.add(mesh(box(W * 0.85, H * 0.75, 0.42), c, 0, 0, 0.18));
  P.head.add(mesh(box(W * 0.5, H * 0.4, 0.3), dark, 0, -0.08, 0.48));
  if (o.ears) {
    P.head.add(mesh(cone(0.07, 0.2, 4), c, -0.12, 0.28, 0.1));
    P.head.add(mesh(cone(0.07, 0.2, 4), c, 0.12, 0.28, 0.1));
  }
  if (o.tusks) {
    P.head.add(mesh(cone(0.04, 0.2, 4), mat(0xf0e8d0), -0.12, -0.12, 0.62)).rotation.x = -1;
    P.head.add(mesh(cone(0.04, 0.2, 4), mat(0xf0e8d0), 0.12, -0.12, 0.62)).rotation.x = -1;
  }
  if (o.eyes) {
    P.head.add(mesh(box(0.06, 0.05, 0.02), mat(o.eyes, { basic: true }), -0.1, 0.06, 0.4, false));
    P.head.add(mesh(box(0.06, 0.05, 0.02), mat(o.eyes, { basic: true }), 0.1, 0.06, 0.4, false));
  }
  if (o.tail) { const t = mesh(box(0.08, 0.08, 0.5), c, 0, legH + H * 0.8, -L / 2 - 0.2); t.rotation.x = -0.5; body.add(t); P.tail = t; }
  P.legs = [];
  for (const [x, z] of [[-W / 2 + 0.08, L / 2 - 0.15], [W / 2 - 0.08, L / 2 - 0.15], [-W / 2 + 0.08, -L / 2 + 0.15], [W / 2 - 0.08, -L / 2 + 0.15]]) {
    const lg = pivot(body, x, legH, z);
    lg.add(mesh(box(0.13, legH, 0.13), dark, 0, -legH / 2, 0));
    P.legs.push(lg);
  }
  root.userData.parts = P;
  root.userData.kind = 'quad';
  return root;
}
function makeSpider(color) {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const c = mat(color);
  body.add(mesh(sph(0.45, 8, 6), c, 0, 0.55, -0.35)).scale.set(1, 0.8, 1.2);
  body.add(mesh(sph(0.25, 8, 6), c, 0, 0.5, 0.2));
  body.add(mesh(box(0.06, 0.06, 0.02), mat(0xff3020, { basic: true }), -0.08, 0.56, 0.44, false));
  body.add(mesh(box(0.06, 0.06, 0.02), mat(0xff3020, { basic: true }), 0.08, 0.56, 0.44, false));
  const legs = [];
  for (let i = 0; i < 8; i++) {
    const side = i < 4 ? -1 : 1;
    const k = i % 4;
    const lg = pivot(body, side * 0.2, 0.55, 0.15 - k * 0.18);
    const seg = mesh(box(0.7, 0.05, 0.05), mat(shade(color, 0.7)), side * 0.35, 0.1, 0);
    seg.rotation.z = side * 0.5;
    lg.add(seg);
    const seg2 = mesh(box(0.05, 0.6, 0.05), mat(shade(color, 0.7)), side * 0.68, -0.15, 0);
    lg.add(seg2);
    lg.rotation.y = side * (k - 1.5) * 0.35;
    legs.push(lg);
  }
  root.userData.parts = { body, legs };
  root.userData.kind = 'spider';
  return root;
}
function makeCrab(color) {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const c = mat(color), d = mat(shade(color, 0.7));
  body.add(mesh(box(0.9, 0.35, 0.7), c, 0, 0.45, 0));
  body.add(mesh(box(0.06, 0.18, 0.06), mat(0x111111), -0.15, 0.7, 0.3));
  body.add(mesh(box(0.06, 0.18, 0.06), mat(0x111111), 0.15, 0.7, 0.3));
  const clawL = pivot(body, -0.45, 0.45, 0.35), clawR = pivot(body, 0.45, 0.45, 0.35);
  clawL.add(mesh(box(0.25, 0.22, 0.45), c, -0.1, 0, 0.25));
  clawR.add(mesh(box(0.25, 0.22, 0.45), c, 0.1, 0, 0.25));
  const legs = [];
  for (let i = 0; i < 6; i++) {
    const side = i < 3 ? -1 : 1;
    const lg = pivot(body, side * 0.45, 0.4, 0.15 - (i % 3) * 0.2);
    const s = mesh(box(0.45, 0.06, 0.06), d, side * 0.2, -0.15, 0);
    s.rotation.z = side * -0.7;
    lg.add(s);
    legs.push(lg);
  }
  root.userData.parts = { body, legs, armL: clawL, armR: clawR };
  root.userData.kind = 'spider';
  return root;
}
function makeGolem(color, glow = 0x60c0ff) {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const c = mat(color), d = mat(shade(color, 0.7));
  const P = { body };
  P.legL = pivot(body, -0.25, 0.8, 0); P.legL.add(mesh(dode(0.28), d, 0, -0.4, 0));
  P.legR = pivot(body, 0.25, 0.8, 0); P.legR.add(mesh(dode(0.28), d, 0, -0.4, 0));
  P.torso = pivot(body, 0, 0.8, 0);
  P.torso.add(mesh(dode(0.55), c, 0, 0.55, 0)).scale.set(1.1, 1, 0.8);
  P.torso.add(mesh(octa(0.12), mat(glow, { emissive: glow }), 0, 0.6, 0.42, false));
  P.head = pivot(P.torso, 0, 1.15, 0.05);
  P.head.add(mesh(dode(0.24), c, 0, 0.1, 0));
  P.head.add(mesh(box(0.2, 0.05, 0.02), mat(glow, { basic: true }), 0, 0.12, 0.22, false));
  P.armL = pivot(P.torso, -0.7, 0.85, 0); P.armL.add(mesh(dode(0.26), d, 0, -0.35, 0)); P.armL.add(mesh(dode(0.3), c, 0, -0.8, 0));
  P.armR = pivot(P.torso, 0.7, 0.85, 0); P.armR.add(mesh(dode(0.26), d, 0, -0.35, 0)); P.armR.add(mesh(dode(0.3), c, 0, -0.8, 0));
  root.userData.parts = P;
  root.userData.kind = 'humanoid';
  return root;
}
function makeTreant(color) {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const bark = mat(color), leaf = mat(0x3f7a32);
  const P = { body };
  P.legL = pivot(body, -0.25, 0.9, 0); P.legL.add(mesh(cyl(0.16, 0.24, 0.9, 6), bark, 0, -0.45, 0));
  P.legR = pivot(body, 0.25, 0.9, 0); P.legR.add(mesh(cyl(0.16, 0.24, 0.9, 6), bark, 0, -0.45, 0));
  P.torso = pivot(body, 0, 0.9, 0);
  P.torso.add(mesh(cyl(0.38, 0.45, 1.4, 7), bark, 0, 0.7, 0));
  P.torso.add(mesh(ico(0.9, 0), leaf, 0, 1.8, 0));
  P.torso.add(mesh(ico(0.6, 0), leaf, 0.5, 1.5, 0.2));
  P.torso.add(mesh(box(0.08, 0.06, 0.02), mat(0xffe070, { basic: true }), -0.12, 1.0, 0.4, false));
  P.torso.add(mesh(box(0.08, 0.06, 0.02), mat(0xffe070, { basic: true }), 0.12, 1.0, 0.4, false));
  P.armL = pivot(P.torso, -0.45, 1.1, 0); P.armL.add(mesh(cyl(0.08, 0.12, 1.1, 5), bark, 0, -0.55, 0));
  P.armR = pivot(P.torso, 0.45, 1.1, 0); P.armR.add(mesh(cyl(0.08, 0.12, 1.1, 5), bark, 0, -0.55, 0));
  root.userData.parts = P;
  root.userData.kind = 'humanoid';
  return root;
}
function makeWraith(color, glow = 0x80ff60) {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const c = mat(color, { opacity: 0.9 });
  body.add(mesh(cone(0.45, 1.5, 7), c, 0, 1.0, 0)).rotation.x = Math.PI;
  body.add(mesh(sph(0.26, 7, 5), c, 0, 1.85, 0));
  body.add(mesh(box(0.06, 0.04, 0.02), mat(glow, { basic: true }), -0.08, 1.85, 0.24, false));
  body.add(mesh(box(0.06, 0.04, 0.02), mat(glow, { basic: true }), 0.08, 1.85, 0.24, false));
  const armL = pivot(body, -0.35, 1.55, 0), armR = pivot(body, 0.35, 1.55, 0);
  armL.add(mesh(box(0.12, 0.6, 0.12), c, 0, -0.3, 0));
  armR.add(mesh(box(0.12, 0.6, 0.12), c, 0, -0.3, 0));
  root.userData.parts = { body, armL, armR };
  root.userData.kind = 'float';
  return root;
}
function makeWisp(color) {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  body.add(mesh(ico(0.28, 1), mat(color, { emissive: color, ei: 1 }), 0, 1.3, 0, false));
  body.add(mesh(ico(0.5, 1), mat(color, { basic: true, opacity: 0.25 }), 0, 1.3, 0, false));
  root.userData.parts = { body };
  root.userData.kind = 'float';
  return root;
}
function makeWyrm(color) {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const c = mat(color), d = mat(shade(color, 0.6)), belly = mat(0xd8a060);
  const P = { body };
  body.add(mesh(box(1.1, 0.9, 2.2), c, 0, 1.2, 0));
  body.add(mesh(box(0.9, 0.3, 2.0), belly, 0, 0.8, 0));
  P.head = pivot(body, 0, 1.6, 1.1);
  P.head.add(mesh(box(0.35, 0.35, 0.9), c, 0, 0.2, 0.3)).rotation.x = -0.6;
  P.head.add(mesh(box(0.55, 0.4, 0.7), c, 0, 0.55, 0.85));
  P.head.add(mesh(box(0.45, 0.15, 0.5), d, 0, 0.32, 1.1));
  P.head.add(mesh(cone(0.06, 0.35, 4), mat(0xe0d8c0), -0.2, 0.85, 0.7)).rotation.x = -0.8;
  P.head.add(mesh(cone(0.06, 0.35, 4), mat(0xe0d8c0), 0.2, 0.85, 0.7)).rotation.x = -0.8;
  P.head.add(mesh(box(0.08, 0.06, 0.02), mat(0xffd040, { basic: true }), -0.18, 0.62, 1.2, false));
  P.head.add(mesh(box(0.08, 0.06, 0.02), mat(0xffd040, { basic: true }), 0.18, 0.62, 1.2, false));
  const tail = pivot(body, 0, 1.2, -1.1);
  tail.add(mesh(box(0.6, 0.5, 1.2), c, 0, 0, -0.5));
  tail.add(mesh(box(0.35, 0.3, 1.2), c, 0, -0.1, -1.5));
  tail.add(mesh(cone(0.25, 0.6, 4), d, 0, -0.1, -2.3)).rotation.x = -Math.PI / 2;
  P.tail = tail;
  const wingGeo = geo('wing', () => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0.6, 2.6, 0.4, 0.2, 0, 0, -0.8, 2.6, 0.4, 0.2, 2.2, -0.2, -1.2, 0, 0, -0.8], 3));
    g.computeVertexNormals();
    return g;
  });
  const wm = new THREE.MeshLambertMaterial({ color: shade(color, 0.5), side: THREE.DoubleSide, flatShading: true });
  P.wingL = pivot(body, -0.5, 1.6, 0.2); const wl = new THREE.Mesh(wingGeo, wm); wl.scale.x = -1; P.wingL.add(wl);
  P.wingR = pivot(body, 0.5, 1.6, 0.2); P.wingR.add(new THREE.Mesh(wingGeo, wm));
  P.legs = [];
  for (const [x, z] of [[-0.45, 0.7], [0.45, 0.7], [-0.45, -0.7], [0.45, -0.7]]) {
    const lg = pivot(body, x, 0.9, z);
    lg.add(mesh(box(0.25, 0.9, 0.3), d, 0, -0.45, 0));
    P.legs.push(lg);
  }
  root.userData.parts = P;
  root.userData.kind = 'quad';
  return root;
}
export function makeHorse(color = 0x6a4a30) {
  const h = makeQuadruped({ color, len: 1.5, height: 0.6, width: 0.5, legH: 0.85, tail: true, ears: true });
  const P = h.userData.parts;
  P.head.rotation.x = -0.5;
  P.head.position.y += 0.25;
  P.body.add(mesh(box(0.55, 0.12, 0.6), mat(0x5a2a1a), 0, 1.5, 0));
  return h;
}

const ARMOR_ACCENT = { guardian: 0x6f95c9, warrior: 0xc9573f, rogue: 0x6b6b7a, ranger: 0x5f9a4e, mage: 0x9a5fd0, summoner: 0x3fb0a6, cleric: 0xe6c55a, bard: 0xd07aa0 };

export function makePlayerModel(d) {
  const accent = ARMOR_ACCENT[d.s] ?? 0xd0c090;
  const m = makeHumanoid({ color: d.c, accent, armor: d.at, helm: d.ht, weapon: d.w, shield: d.a === 'guardian' && d.w === 'sword', cape: d.tr >= 2 });
  if (d.mt) {
    const horse = makeHorse(0x6a4a30);
    m.add(horse);
    m.userData.horse = horse;
    m.userData.parts.body.position.y = 0.85;
  }
  return m;
}

export function makeMobModel(d, MOBS) {
  const def = MOBS[d.mt] || {};
  const col = d.col ?? def.color ?? 0x888888;
  let m;
  switch (def.model) {
    case 'wolf': m = makeQuadruped({ color: col, len: 1.15, height: 0.45, width: 0.38, legH: 0.48, ears: true, tail: true, eyes: d.mt === 'hound' ? 0xff6020 : d.mt === 'familiar' ? 0xffffff : 0xffd040 }); break;
    case 'boar': m = makeQuadruped({ color: col, len: 1.1, height: 0.6, width: 0.55, legH: 0.35, tusks: true, tail: true }); break;
    case 'spider': m = makeSpider(col); break;
    case 'crab': m = makeCrab(col); break;
    case 'golem': m = makeGolem(col, d.mt === 'tyrant' ? 0xc060ff : 0x60c0ff); break;
    case 'troll': m = makeHumanoid({ color: col, skin: col, bulky: true, weapon: 'mace', horns: d.mt === 'warchief', hair: shade(col, 0.5) }); break;
    case 'treant': m = makeTreant(col); break;
    case 'wraith': m = makeWraith(col); break;
    case 'wisp': m = makeWisp(col); break;
    case 'wyrm': m = makeWyrm(col); break;
    default: {
      const guard = def.faction === 'guard';
      m = makeHumanoid({ color: col, accent: guard ? 0xd8d0b0 : 0x403020, armor: guard ? 'plate' : d.mt === 'cultist' ? 'cloth' : 'leather', helm: guard || d.mt === 'raider', weapon: def.weapon || 'sword', hood: d.mt === 'cultist' || d.mt === 'bandit', shield: guard, skin: d.mt === 'raider' ? 0x8a9a70 : 0xe0b090 });
    }
  }
  if (d.mt === 'familiar') m.traverse(o => { if (o.isMesh) { o.material = mat(0x5fe0d0, { emissive: 0x2a8a80, opacity: 0.75 }); } });
  m.scale.multiplyScalar(d.sc || 1);
  return m;
}

// ---------------------------------------------------------------- world objects
export function makeResource(d) {
  const g = new THREE.Group();
  const live = new THREE.Group(), dead = new THREE.Group();
  g.add(live, dead);
  if (d.rk === 'tree') {
    const trunk = mat(d.t === 3 ? 0x3a3a4a : 0x6b4a2a);
    dead.add(mesh(cyl(0.35, 0.4, 0.5, 6), trunk, 0, 0.25, 0));
    live.add(mesh(cyl(0.25, 0.38, 2.6, 6), trunk, 0, 1.3, 0));
    if (d.t === 1) {
      const leaf = mat(0x2f6a3a);
      live.add(mesh(cone(1.5, 2.4, 7), leaf, 0, 3.0, 0));
      live.add(mesh(cone(1.1, 2.0, 7), leaf, 0, 4.1, 0));
    } else if (d.t === 2) {
      const leaf = mat(0x4a8a34);
      live.add(mesh(ico(1.7, 0), leaf, 0, 3.6, 0));
      live.add(mesh(ico(1.1, 0), leaf, 0.9, 3.0, 0.3));
    } else {
      const leaf = mat(0x3a6a8a, { emissive: 0x0a2040 });
      live.add(mesh(cone(1.4, 3.2, 5), leaf, 0, 3.6, 0));
      live.add(mesh(cone(0.9, 2.2, 5), leaf, 0, 4.9, 0));
    }
  } else if (d.rk === 'ore') {
    const vein = [0, 0xd07a3a, 0xa0503a, 0x60a0ff][d.t];
    const rock = mat(0x7a7570);
    live.add(mesh(dode(0.9), rock, 0, 0.5, 0)).scale.set(1.2, 0.8, 1);
    live.add(mesh(dode(0.6), rock, 0.7, 0.35, 0.3));
    for (let i = 0; i < 4; i++) live.add(mesh(octa(0.2), mat(vein, { emissive: d.t === 3 ? vein : 0, ei: 0.6 }), Math.cos(i * 1.7) * 0.6, 0.6 + (i % 2) * 0.3, Math.sin(i * 1.7) * 0.5, false));
    dead.add(mesh(dode(0.35), rock, 0, 0.15, 0));
  } else {
    const flower = [0, 0xf0d040, 0xb0c8ff, 0xff5030][d.t];
    const leaf = mat(d.t === 3 ? 0x6a3a20 : 0x3a8a3a);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const s = mesh(cone(0.12, 0.7, 4), leaf, Math.cos(a) * 0.25, 0.35, Math.sin(a) * 0.25);
      s.rotation.z = Math.cos(a) * 0.4; s.rotation.x = Math.sin(a) * 0.4;
      live.add(s);
      live.add(mesh(sph(0.11, 5, 4), mat(flower, { emissive: d.t > 1 ? flower : 0, ei: 0.4 }), Math.cos(a) * 0.38, 0.72, Math.sin(a) * 0.38, false));
    }
    dead.add(mesh(cyl(0.2, 0.25, 0.1, 5), leaf, 0, 0.05, 0));
  }
  g.userData.live = live;
  g.userData.dead = dead;
  return g;
}

export const HEARTH_COLORS = { sanctum: 0xf0d070, market: 0x60e090, bastion: 0xff6050, athenaeum: 0x70a0ff };
export function makeHearthstone(type, stage) {
  const g = new THREE.Group();
  const c = HEARTH_COLORS[type] ?? 0xffffff;
  const s = 0.8 + stage * 0.15;
  g.add(mesh(cyl(2.4, 2.8, 0.8, 8), mat(0x6a6660), 0, 0.4, 0));
  g.add(mesh(cyl(1.6, 2.0, 0.6, 8), mat(0x8a8478), 0, 1.0, 0));
  const crystal = mesh(octa(1), mat(c, { emissive: c, ei: 0.7 }), 0, 3.2 * s, 0);
  crystal.scale.set(0.9 * s, 2.0 * s, 0.9 * s);
  g.add(crystal);
  const halo = mesh(ico(1.6 * s, 1), mat(c, { basic: true, opacity: 0.18 }), 0, 3.2 * s, 0, false);
  g.add(halo);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    g.add(mesh(box(0.35, 2.2, 0.35), mat(0x5a5650), Math.cos(a) * 2.2, 1.6, Math.sin(a) * 2.2));
  }
  g.userData.crystal = crystal;
  g.userData.halo = halo;
  return g;
}
export function makeCaravan() {
  const g = new THREE.Group();
  const wood = mat(0x7a5532), canvas = mat(0xe8dcc0);
  g.add(mesh(box(1.8, 0.5, 3.0), wood, 0, 0.9, 0));
  const cover = mesh(geo('cover', () => new THREE.CylinderGeometry(0.95, 0.95, 2.8, 8, 1, false, 0, Math.PI)), canvas, 0, 1.15, 0);
  cover.rotation.z = Math.PI / 2; cover.rotation.y = Math.PI / 2;
  g.add(cover);
  const wheels = [];
  for (const [x, z] of [[-0.95, 1], [0.95, 1], [-0.95, -1], [0.95, -1]]) {
    const w = mesh(cyl(0.45, 0.45, 0.12, 10), mat(0x4a3420), x, 0.45, z);
    w.rotation.z = Math.PI / 2;
    g.add(w); wheels.push(w);
  }
  g.add(mesh(box(0.1, 0.1, 1.6), wood, -0.3, 0.6, 2.2));
  g.add(mesh(box(0.1, 0.1, 1.6), wood, 0.3, 0.6, 2.2));
  const ox = makeQuadruped({ color: 0x8a6a4a, len: 1.4, height: 0.7, width: 0.6, legH: 0.6, tail: true, tusks: false });
  ox.position.z = 3.3;
  g.add(ox);
  g.add(mesh(box(0.6, 0.6, 0.6), mat(0x9a7a4a), 0.3, 1.6, -1.0));
  g.add(mesh(box(0.5, 0.5, 0.5), mat(0x8a6a3a), -0.35, 1.55, -0.6));
  g.userData.wheels = wheels;
  g.userData.ox = ox;
  return g;
}
export function makeLoot() {
  const g = new THREE.Group();
  g.add(mesh(sph(0.4, 7, 5), mat(0x8a6a3a), 0, 0.35, 0)).scale.set(1, 0.9, 1);
  g.add(mesh(cyl(0.1, 0.2, 0.2, 6), mat(0x6a4a2a), 0, 0.75, 0));
  g.add(mesh(octa(0.15), mat(0xffd860, { emissive: 0xffc030 }), 0, 1.3, 0, false));
  g.userData.spark = g.children[2];
  return g;
}

// ---------------------------------------------------------------- buildings
export const B = {
  tent(c = 0xc8b088) {
    const g = new THREE.Group();
    const t = mesh(cone(2.0, 2.4, 4), mat(c), 0, 1.2, 0); t.rotation.y = Math.PI / 4; g.add(t);
    g.add(mesh(box(0.1, 2.6, 0.1), mat(0x5a3a20), 0, 1.3, 1.4));
    return g;
  },
  hut(c = 0x8a6a42, roof = 0x6a4a2a) {
    const g = new THREE.Group();
    g.add(mesh(box(3.2, 2.2, 3.2), mat(c), 0, 1.1, 0));
    const r = mesh(cone(2.7, 1.8, 4), mat(roof), 0, 3.1, 0); r.rotation.y = Math.PI / 4; g.add(r);
    g.add(mesh(box(0.8, 1.4, 0.1), mat(0x3a2414), 0, 0.7, 1.62, false));
    return g;
  },
  house(c = 0xd8c8a8, roof = 0x8a3a2a, stone = false) {
    const g = new THREE.Group();
    const wall = mat(stone ? 0xa8a49a : c);
    g.add(mesh(box(4.5, 3.0, 3.6), wall, 0, 1.5, 0));
    if (!stone) for (const x of [-2.2, 2.2]) g.add(mesh(box(0.2, 3.0, 3.7), mat(0x5a3a22), x, 1.5, 0));
    const rg = geo('roof', () => {
      const s = new THREE.Shape(); s.moveTo(-2.6, 0); s.lineTo(2.6, 0); s.lineTo(0, 1.8); s.lineTo(-2.6, 0);
      const e = new THREE.ExtrudeGeometry(s, { depth: 4.2, bevelEnabled: false }); e.translate(0, 0, -2.1); return e;
    });
    g.add(mesh(rg, mat(roof), 0, 3.0, 0));
    g.add(mesh(box(0.9, 1.6, 0.1), mat(0x3a2414), 0, 0.8, 1.82, false));
    g.add(mesh(box(0.6, 0.6, 0.1), mat(0xffe0a0, { emissive: 0x806020 }), -1.4, 1.9, 1.82, false));
    g.add(mesh(box(0.6, 0.6, 0.1), mat(0xffe0a0, { emissive: 0x806020 }), 1.4, 1.9, 1.82, false));
    if (stone) g.add(mesh(box(0.6, 1.6, 0.6), mat(0x8a8478), 1.4, 4.0, -0.8));
    return g;
  },
  tower(h = 9, c = 0x9a968c, roof = 0x5a3a7a) {
    const g = new THREE.Group();
    g.add(mesh(cyl(1.6, 1.9, h, 8), mat(c), 0, h / 2, 0));
    g.add(mesh(cyl(2.0, 2.0, 0.6, 8), mat(shade(c, 0.85)), 0, h + 0.3, 0));
    g.add(mesh(cone(2.2, 3, 8), mat(roof), 0, h + 2.1, 0));
    return g;
  },
  watchtower() {
    const g = new THREE.Group();
    const w = mat(0x6a4a2a);
    for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) g.add(mesh(box(0.25, 6, 0.25), w, x, 3, z));
    g.add(mesh(box(2.8, 0.3, 2.8), w, 0, 6, 0));
    const r = mesh(cone(2.2, 1.6, 4), mat(0x5a3a22), 0, 7.4, 0); r.rotation.y = Math.PI / 4; g.add(r);
    return g;
  },
  stall(c = 0xc04040) {
    const g = new THREE.Group();
    g.add(mesh(box(2.4, 0.9, 1.2), mat(0x7a5532), 0, 0.45, 0));
    for (const x of [-1.1, 1.1]) g.add(mesh(box(0.1, 2.2, 0.1), mat(0x5a3a22), x, 1.1, 0.5));
    const a = mesh(box(2.6, 0.08, 1.6), mat(c), 0, 2.2, 0.1); a.rotation.x = 0.25; g.add(a);
    g.add(mesh(box(0.4, 0.3, 0.4), mat(0xd0a040), -0.6, 1.05, 0));
    g.add(mesh(sph(0.2, 6, 4), mat(0x80c040), 0.5, 1.05, 0));
    return g;
  },
  campfire() {
    const g = new THREE.Group();
    for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; g.add(mesh(dode(0.25), mat(0x6a6660), Math.cos(a) * 0.8, 0.15, Math.sin(a) * 0.8)); }
    g.add(mesh(cone(0.45, 1.0, 5), mat(0xff8020, { emissive: 0xff6010 }), 0, 0.5, 0, false));
    g.add(mesh(cone(0.25, 0.7, 5), mat(0xffd040, { emissive: 0xffc020 }), 0, 0.5, 0, false));
    g.userData.fire = g.children[g.children.length - 2];
    return g;
  },
  crate() { return mesh(box(0.9, 0.9, 0.9), mat(0x9a7a4a), 0, 0.45, 0); },
  board() {
    const g = new THREE.Group();
    for (const x of [-0.9, 0.9]) g.add(mesh(box(0.15, 2.4, 0.15), mat(0x5a3a22), x, 1.2, 0));
    g.add(mesh(box(2.1, 1.3, 0.12), mat(0x8a6a42), 0, 1.7, 0));
    for (let i = 0; i < 4; i++) g.add(mesh(box(0.4, 0.5, 0.02), mat(0xf0e8d0), -0.6 + i * 0.4, 1.7 + (i % 2) * 0.15, 0.08, false));
    return g;
  },
  temple(c) {
    const g = new THREE.Group();
    g.add(mesh(box(9, 0.8, 7), mat(0xd8d0c0), 0, 0.4, 0));
    for (let i = 0; i < 5; i++) for (const z of [-2.8, 2.8]) g.add(mesh(cyl(0.35, 0.4, 4.5, 8), mat(0xe8e0d0), -3.6 + i * 1.8, 3.05, z));
    g.add(mesh(box(9.2, 0.6, 7.2), mat(0xd8d0c0), 0, 5.6, 0));
    const r = mesh(cone(6, 2.2, 4), mat(c), 0, 7.0, 0); r.rotation.y = Math.PI / 4; r.scale.z = 0.75; g.add(r);
    g.add(mesh(octa(0.6), mat(c, { emissive: c }), 0, 9, 0, false));
    return g;
  },
  hall(c) {
    const g = new THREE.Group();
    g.add(mesh(box(10, 4, 6), mat(0xc8b088), 0, 2, 0));
    const rg = mesh(box(11, 0.4, 7), mat(c), 0, 4.4, 0); g.add(rg);
    for (let i = 0; i < 4; i++) { const a = mesh(box(2.2, 0.1, 1.6), mat(i % 2 ? c : 0xf0e8d0), -3.3 + i * 2.2, 2.6, 3.6); a.rotation.x = 0.3; g.add(a); }
    g.add(mesh(box(3, 2, 3), mat(0xc8b088), 0, 5.6, 0));
    g.add(mesh(cone(2.4, 1.8, 4), mat(c), 0, 7.4, 0)).rotation.y = Math.PI / 4;
    return g;
  },
  barracks(c) {
    const g = B.tower(12, 0x7a766c, c);
    g.add(mesh(box(8, 3.5, 5), mat(0x8a8478), 5, 1.75, 0));
    g.add(mesh(box(0.1, 3, 2), mat(c), 1.3, 9, 0));
    return g;
  },
  observatory(c) {
    const g = new THREE.Group();
    g.add(mesh(cyl(4, 4.4, 5, 10), mat(0xb8b0a0), 0, 2.5, 0));
    const dome = mesh(geo('dome', () => new THREE.SphereGeometry(4.2, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2)), mat(c), 0, 5, 0);
    g.add(dome);
    const scope = mesh(cyl(0.4, 0.6, 4, 8), mat(0xc0a060), 1.5, 8, 0); scope.rotation.z = -0.8; g.add(scope);
    return g;
  },
  keep(c) {
    const g = new THREE.Group();
    g.add(mesh(box(10, 9, 10), mat(0x9a968c), 0, 4.5, 0));
    for (const [x, z] of [[-5, -5], [5, -5], [-5, 5], [5, 5]]) { const t = B.tower(13, 0x8a867c, c); t.position.set(x, 0, z); g.add(t); }
    g.add(mesh(box(3, 4, 0.2), mat(0x3a2414), 0, 2, 5.05, false));
    g.add(mesh(box(0.1, 3, 2), mat(c), 0, 12, 0));
    g.add(mesh(cyl(0.08, 0.08, 4, 4), mat(0x5a3a22), 0, 11, 0));
    return g;
  },
  spire(c) {
    const g = new THREE.Group();
    g.add(mesh(cyl(2.5, 3.5, 22, 6), mat(0xd8d4cc), 0, 11, 0));
    g.add(mesh(cone(2.8, 8, 6), mat(c), 0, 26, 0));
    g.add(mesh(octa(1.2), mat(c, { emissive: c }), 0, 31, 0, false));
    return g;
  },
  wallSeg(len, stone, h) {
    const g = new THREE.Group();
    if (stone) {
      g.add(mesh(box(len, h, 1.4), mat(0x9a968c), 0, h / 2, 0));
      for (let x = -len / 2 + 0.6; x < len / 2; x += 1.6) g.add(mesh(box(0.8, 0.8, 1.5), mat(0x8a867c), x, h + 0.4, 0));
    } else {
      for (let x = -len / 2; x < len / 2; x += 0.55) g.add(mesh(cyl(0.22, 0.25, h, 5), mat(0x6a4a2a), x, h / 2, 0));
    }
    return g;
  },
  fence(len) {
    const g = new THREE.Group();
    for (let x = -len / 2; x <= len / 2; x += 2) g.add(mesh(box(0.15, 1.1, 0.15), mat(0x6a4a2a), x, 0.55, 0));
    g.add(mesh(box(len, 0.1, 0.08), mat(0x7a5a3a), 0, 0.8, 0));
    g.add(mesh(box(len, 0.1, 0.08), mat(0x7a5a3a), 0, 0.45, 0));
    return g;
  },
  waygate() {
    const g = new THREE.Group();
    const stone = mat(0x6a6478);
    g.add(mesh(box(2, 10, 2), stone, -5, 5, 0));
    g.add(mesh(box(2, 10, 2), stone, 5, 5, 0));
    g.add(mesh(box(13, 2, 2.4), stone, 0, 11, 0));
    for (const x of [-5, 5]) g.add(mesh(octa(0.6), mat(0xa080ff, { emissive: 0x8060ff }), x, 10.5, 1.2, false));
    const portal = mesh(geo('portal', () => new THREE.PlaneGeometry(8, 10)), new THREE.MeshBasicMaterial({ color: 0x9a70ff, transparent: true, opacity: 0.45, side: THREE.DoubleSide, depthWrite: false }), 0, 5, 0, false);
    g.add(portal);
    g.userData.portal = portal;
    return g;
  },
  chest() {
    const g = new THREE.Group();
    g.add(mesh(box(1.0, 0.6, 0.6), mat(0x7a5532), 0, 0.3, 0));
    g.add(mesh(box(1.02, 0.25, 0.62), mat(0x5a3a22), 0, 0.72, 0));
    g.add(mesh(box(0.15, 0.2, 0.05), mat(0xe0c050), 0, 0.5, 0.31, false));
    return g;
  },
};

export function makeNPC(color, role) {
  const m = makeHumanoid({ color, accent: 0xe8c170, armor: role === 'trainer' ? 'plate' : 'cloth', helm: false, weapon: role === 'trainer' ? 'sword' : null, hair: 0x6a5030 });
  return m;
}

// ---------------------------------------------------------------- animation
export function animate(model, st, t, dt) {
  const P = model.userData.parts;
  if (!P) return;
  const kind = model.userData.kind;
  const moving = st.moving;
  const ph = st.walkPhase;
  if (st.dead) {
    const k = Math.min(1, st.deadT * 3);
    P.body.rotation.x = -Math.PI / 2 * k;
    P.body.position.y = 0.2 * k + (model.userData.horse ? 0 : 0);
    return;
  }
  P.body.rotation.x = model.userData.hunch || 0;
  if (kind === 'humanoid') {
    const sw = moving ? Math.sin(ph) * 0.7 : 0;
    if (P.legL) { P.legL.rotation.x = st.mounted ? -1.2 : sw; P.legR.rotation.x = st.mounted ? -1.2 : -sw; }
    if (st.mounted && P.legL) { P.legL.rotation.z = 0.4; P.legR.rotation.z = -0.4; } else if (P.legL) { P.legL.rotation.z = 0; P.legR.rotation.z = 0; }
    let aL = moving ? -sw * 0.8 : Math.sin(t * 1.5) * 0.04, aR = moving ? sw * 0.8 : -Math.sin(t * 1.5) * 0.04;
    let aLz = 0, aRz = 0;
    if (st.casting) { aL = -2.4 + Math.sin(t * 10) * 0.1; aR = -2.4 - Math.sin(t * 10) * 0.1; aLz = -0.3; aRz = 0.3; }
    if (st.channel) { aL = -1.0 + Math.sin(t * 12) * 0.35; aR = -1.0 - Math.sin(t * 12) * 0.35; }
    if (st.atkT < 0.4) {
      const k = st.atkT / 0.4;
      const swing = Math.sin(k * Math.PI);
      aR = -2.2 * swing + (1 - swing) * aR;
      if (st.atkStyle === 'bow') { aL = -1.5; aR = -1.5 + swing * 0.5; }
      if (st.atkStyle === 'cast') { aR = -1.8 * swing; aL = -1.8 * swing; }
    }
    if (P.armL) { P.armL.rotation.x = aL; P.armR.rotation.x = aR; P.armL.rotation.z = aLz; P.armR.rotation.z = aRz; }
    if (P.torso) P.torso.rotation.y = st.atkT < 0.4 ? Math.sin((st.atkT / 0.4) * Math.PI) * -0.4 : 0;
    P.body.position.y = moving ? Math.abs(Math.sin(ph)) * 0.06 : 0;
  } else if (kind === 'quad') {
    const sw = moving ? Math.sin(ph) * 0.6 : 0;
    if (P.legs) P.legs.forEach((l, i) => { l.rotation.x = (i === 0 || i === 3 ? sw : -sw); });
    if (P.head) P.head.rotation.x = st.atkT < 0.35 ? -Math.sin((st.atkT / 0.35) * Math.PI) * 0.5 : Math.sin(t * 2) * 0.03;
    if (P.tail) P.tail.rotation.y = Math.sin(t * 3) * 0.3;
    if (P.wingL) { const f = moving ? Math.sin(t * 6) * 0.5 : Math.sin(t * 1.2) * 0.1; P.wingL.rotation.z = 0.3 + f; P.wingR.rotation.z = -0.3 - f; }
    P.body.position.y = moving ? Math.abs(Math.sin(ph)) * 0.05 : 0;
  } else if (kind === 'spider') {
    if (P.legs) P.legs.forEach((l, i) => { l.rotation.x = moving ? Math.sin(ph * 1.5 + i) * 0.4 : 0; });
    if (P.armL && st.atkT < 0.35) { const s = Math.sin((st.atkT / 0.35) * Math.PI); P.armL.rotation.y = s * 0.6; P.armR.rotation.y = -s * 0.6; }
  } else if (kind === 'float') {
    P.body.position.y = Math.sin(t * 2) * 0.15 + 0.2;
    if (P.armL) { P.armL.rotation.x = st.atkT < 0.4 ? -2 * Math.sin((st.atkT / 0.4) * Math.PI) : -0.3; P.armR.rotation.x = P.armL.rotation.x; }
  }
  if (model.userData.horse) {
    const H = model.userData.horse.userData.parts;
    const sw = moving ? Math.sin(ph * 0.8) * 0.7 : 0;
    H.legs.forEach((l, i) => { l.rotation.x = (i === 0 || i === 3 ? sw : -sw); });
  }
}
