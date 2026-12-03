// The 3D world: terrain, water, sky, lighting, vegetation, settlements, weather.
import * as THREE from 'three';
import { mulberry32, hash2 } from '/shared/rng.js';
import { WORLD_SIZE, HALF, TOWN_RADIUS } from '/shared/world.js';
import { B, mat, mesh, makeHearthstone, makeNPC, HEARTH_COLORS } from './models.js';

const BIOME_COL = {
  sand: [0.84, 0.78, 0.56], grass: [0.42, 0.6, 0.26], forest: [0.25, 0.43, 0.19], rock: [0.54, 0.52, 0.47],
  snow: [0.93, 0.95, 0.97], ash: [0.3, 0.24, 0.22],
};

export class Scene3D {
  constructor(container, map) {
    this.map = map;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(this.renderer.domElement);
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.3, 1400);
    this.scene.fog = new THREE.Fog(0x9fc4e0, 120, 520);
    window.addEventListener('resize', () => {
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(window.innerWidth, window.innerHeight);
    });
    this.settlements = new Map();
    this.npcs = [];
    this.homes = new Map();
    this.animated = [];
    this.buildLights();
    this.buildSky();
    this.buildTerrain();
    this.buildWater();
    this.buildDecor();
    this.buildRain();
    this.buildLanding();
  }

  buildLights() {
    this.hemi = new THREE.HemisphereLight(0xcfe4ff, 0x4a4030, 0.9);
    this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xfff0d8, 1.6);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const sc = this.sun.shadow.camera;
    sc.left = -70; sc.right = 70; sc.top = 70; sc.bottom = -70; sc.near = 1; sc.far = 400;
    this.sun.shadow.bias = -0.0008;
    this.sun.shadow.normalBias = 0.04;
    this.scene.add(this.sun);
    this.scene.add(this.sun.target);
  }

  buildSky() {
    const geo = new THREE.SphereGeometry(1200, 24, 12);
    this.skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { top: { value: new THREE.Color(0x3a78c8) }, bottom: { value: new THREE.Color(0xbcd8ee) }, sunDir: { value: new THREE.Vector3(0, 1, 0) }, sunCol: { value: new THREE.Color(0xfff0c0) } },
      vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: `uniform vec3 top; uniform vec3 bottom; uniform vec3 sunDir; uniform vec3 sunCol; varying vec3 vP;
        void main(){ float h = max(vP.y, 0.0); vec3 c = mix(bottom, top, pow(h, 0.6));
        float s = max(dot(vP, normalize(sunDir)), 0.0); c += sunCol * (pow(s, 600.0) * 2.0 + pow(s, 8.0) * 0.25);
        if (vP.y < 0.0) c = bottom * 0.8; gl_FragColor = vec4(c, 1.0); }`,
    });
    this.sky = new THREE.Mesh(geo, this.skyMat);
    this.scene.add(this.sky);
    // stars
    const n = 900, pos = new Float32Array(n * 3);
    const r = mulberry32(5);
    for (let i = 0; i < n; i++) {
      const a = r() * Math.PI * 2, y = r() * 0.95 + 0.05, rr = Math.sqrt(1 - y * y);
      pos.set([Math.cos(a) * rr * 1100, y * 1100, Math.sin(a) * rr * 1100], i * 3);
    }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.starMat = new THREE.PointsMaterial({ color: 0xffffff, size: 2.2, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false });
    this.stars = new THREE.Points(sg, this.starMat);
    this.scene.add(this.stars);
    // the Rift: a scar in the northern sky
    const riftGeo = new THREE.PlaneGeometry(500, 60);
    const riftMat = new THREE.MeshBasicMaterial({ color: 0xb070ff, transparent: true, opacity: 0.35, fog: false, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
    this.rift = new THREE.Mesh(riftGeo, riftMat);
    this.rift.position.set(0, 520, -1000);
    this.rift.rotation.z = 0.25;
    this.scene.add(this.rift);
  }

  buildTerrain() {
    const N = 320, step = WORLD_SIZE / N;
    const M = this.map;
    const verts = (N + 1) * (N + 1);
    const pos = new Float32Array(verts * 3), col = new Float32Array(verts * 3);
    const towns = [M.landing, ...M.hearths];
    for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
      const x = -HALF + i * step, z = -HALF + j * step;
      const h = M.height(x, z);
      const k = (j * (N + 1) + i) * 3;
      pos[k] = x; pos[k + 1] = h; pos[k + 2] = z;
      let c;
      const b = M.biome(x, z, h);
      c = BIOME_COL[b].slice();
      const v = (hash2(i, j, 3) - 0.5) * 0.08;
      if (b === 'grass' && M.moisture(x, z) < -0.25) c = [0.55, 0.6, 0.3];
      if (b === 'ash' && hash2(i, j, 9) > 0.93) c = [0.55, 0.2, 0.1];
      if (h < 0) { const d = Math.min(1, -h / 6); c = [0.75 - d * 0.35, 0.7 - d * 0.25, 0.5 - d * 0.1]; }
      const ri = M.roadInfo(x, z);
      if (ri.d < 4.5 && h > -0.5) { const w = ri.d < 3 ? 1 : (4.5 - ri.d) / 1.5; c = c.map((q, ii) => q * (1 - w) + [0.55, 0.45, 0.32][ii] * w); }
      for (const t of towns) {
        const d = Math.hypot(x - t.x, z - t.z);
        if (d < TOWN_RADIUS + 6) { const w = d < TOWN_RADIUS - 6 ? 0.55 : 0.55 * (TOWN_RADIUS + 6 - d) / 12; c = c.map((q, ii) => q * (1 - w) + [0.5, 0.44, 0.33][ii] * w); }
      }
      col[k] = c[0] + v; col[k + 1] = c[1] + v; col[k + 2] = c[2] + v;
    }
    const idx = new Uint32Array(N * N * 6);
    let p = 0;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const a = j * (N + 1) + i, b = a + 1, c = a + N + 1, d = c + 1;
      idx[p++] = a; idx[p++] = c; idx[p++] = b;
      idx[p++] = b; idx[p++] = c; idx[p++] = d;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    g.computeVertexNormals();
    this.terrain = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }));
    this.terrain.receiveShadow = true;
    this.scene.add(this.terrain);
  }

  buildWater() {
    const g = new THREE.PlaneGeometry(3000, 3000, 1, 1);
    g.rotateX(-Math.PI / 2);
    this.waterMat = new THREE.MeshPhongMaterial({ color: 0x2a6a9a, transparent: true, opacity: 0.8, shininess: 90, specular: 0x88aacc });
    this.water = new THREE.Mesh(g, this.waterMat);
    this.water.position.y = -0.05;
    this.water.receiveShadow = true;
    this.scene.add(this.water);
  }

  buildDecor() {
    const M = this.map;
    const pts = { pine: [], broad: [], dead: [], rock: [], tuft: [] };
    const sp = 7;
    for (let gx = -HALF + 20; gx < HALF - 20; gx += sp) for (let gz = -HALF + 20; gz < HALF - 20; gz += sp) {
      const ix = Math.round(gx), iz = Math.round(gz);
      const x = gx + (hash2(ix, iz, 1) - 0.5) * sp, z = gz + (hash2(ix, iz, 2) - 0.5) * sp;
      const h = M.height(x, z);
      if (h < 1) continue;
      const r = hash2(ix, iz, 4);
      const b = M.biome(x, z, h);
      let kind = null;
      if (b === 'forest') kind = r < 0.5 ? (h > 14 || hash2(ix, iz, 5) < 0.4 ? 'pine' : 'broad') : r < 0.58 ? 'rock' : r < 0.75 ? 'tuft' : null;
      else if (b === 'grass') kind = r < 0.05 ? 'broad' : r < 0.07 ? 'pine' : r < 0.1 ? 'rock' : r < 0.32 ? 'tuft' : null;
      else if (b === 'rock') kind = r < 0.06 ? 'pine' : r < 0.2 ? 'rock' : null;
      else if (b === 'snow') kind = r < 0.08 ? 'pine' : r < 0.14 ? 'rock' : null;
      else if (b === 'ash') kind = r < 0.1 ? 'dead' : r < 0.18 ? 'rock' : null;
      else if (b === 'sand') kind = r < 0.03 ? 'rock' : null;
      if (!kind) continue;
      if (M.roadInfo(x, z).d < (kind === 'tuft' ? 4 : 8)) continue;
      if (M.inTown(x, z, kind === 'tuft' ? -10 : 8)) continue;
      pts[kind].push([x, h, z, 0.75 + hash2(ix, iz, 6) * 0.6, hash2(ix, iz, 7) * 6.28]);
    }
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    const inst = (geom, material, list, fn, shadow = true) => {
      const m = new THREE.InstancedMesh(geom, material, Math.max(1, list.length));
      list.forEach((p, i) => { fn(dummy, p); dummy.updateMatrix(); m.setMatrixAt(i, dummy.matrix); });
      m.count = list.length;
      m.castShadow = shadow; m.receiveShadow = false;
      m.frustumCulled = false;
      this.scene.add(m);
      return m;
    };
    const trunkG = new THREE.CylinderGeometry(0.22, 0.35, 2.4, 5); trunkG.translate(0, 1.2, 0);
    const pineG = new THREE.ConeGeometry(1.6, 4.4, 6); pineG.translate(0, 4.2, 0);
    const broadG = new THREE.IcosahedronGeometry(1.9, 0); broadG.translate(0, 3.6, 0);
    const deadG = new THREE.CylinderGeometry(0.08, 0.3, 4, 4); deadG.translate(0, 2, 0);
    const rockG = new THREE.DodecahedronGeometry(0.9, 0); rockG.translate(0, 0.3, 0);
    const tuftG = new THREE.ConeGeometry(0.25, 0.7, 3); tuftG.translate(0, 0.3, 0);
    const trunks = [...pts.pine, ...pts.broad];
    inst(trunkG, mat(0x5a3e24), trunks, (d, p) => { d.position.set(p[0], p[1] - 0.2, p[2]); d.scale.setScalar(p[3]); d.rotation.set(0, p[4], 0); });
    const pm = inst(pineG, new THREE.MeshLambertMaterial({ flatShading: true }), pts.pine, (d, p) => { d.position.set(p[0], p[1] - 0.2, p[2]); d.scale.set(p[3], p[3] * (0.9 + (p[4] % 1) * 0.4), p[3]); d.rotation.set(0, p[4], 0); });
    pts.pine.forEach((p, i) => pm.setColorAt(i, color.setRGB(0.16 + (p[4] % 0.3) * 0.1, 0.36 + (p[3] - 0.75) * 0.1, 0.2)));
    const bm = inst(broadG, new THREE.MeshLambertMaterial({ flatShading: true }), pts.broad, (d, p) => { d.position.set(p[0], p[1] - 0.2, p[2]); d.scale.setScalar(p[3]); d.rotation.set(p[4], p[4] * 2, 0); });
    pts.broad.forEach((p, i) => bm.setColorAt(i, color.setRGB(0.25 + (p[4] % 0.5) * 0.15, 0.45 + (p[3] - 0.75) * 0.2, 0.18)));
    inst(deadG, mat(0x2a2220), pts.dead, (d, p) => { d.position.set(p[0], p[1], p[2]); d.scale.setScalar(p[3]); d.rotation.set(0.15, p[4], 0.1); });
    inst(rockG, mat(0x7a756e), pts.rock, (d, p) => { d.position.set(p[0], p[1], p[2]); d.scale.set(p[3] * 1.3, p[3] * 0.8, p[3]); d.rotation.set(p[4], p[4] * 3, 0); });
    const tm = inst(tuftG, new THREE.MeshLambertMaterial({ flatShading: true }), pts.tuft, (d, p) => { d.position.set(p[0], p[1], p[2]); d.scale.setScalar(p[3]); d.rotation.set(0, p[4], 0); }, false);
    pts.tuft.forEach((p, i) => tm.setColorAt(i, color.setRGB(0.4, 0.6 + (p[4] % 0.2), 0.25)));
    for (const m of [pm, bm, tm]) if (m.instanceColor) m.instanceColor.needsUpdate = true;
  }

  buildRain() {
    const n = 2500;
    const pos = new Float32Array(n * 6);
    this.rainPos = [];
    for (let i = 0; i < n; i++) this.rainPos.push([(Math.random() - 0.5) * 120, Math.random() * 60, (Math.random() - 0.5) * 120]);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.rain = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xaac0dd, transparent: true, opacity: 0.45 }));
    this.rain.frustumCulled = false;
    this.rain.visible = false;
    this.scene.add(this.rain);
  }

  // ------------------------------------------------------------ settlements
  roadAngles(pt) {
    const out = [];
    for (const r of this.map.roads) {
      if (Math.hypot(r.ax - pt.x, r.az - pt.z) < 1) out.push(Math.atan2(r.bz - r.az, r.bx - r.ax));
      else if (Math.hypot(r.bx - pt.x, r.bz - pt.z) < 1) out.push(Math.atan2(r.az - r.bz, r.ax - r.bx));
    }
    return out;
  }
  makeLayout(pt, seed) {
    const rnd = mulberry32(seed);
    const roads = this.roadAngles(pt);
    const placed = [];
    const free = (a, r, rad) => {
      for (const ra of roads) {
        let d = Math.abs(((a - ra + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
        if (d < Math.PI / 2 && r * Math.sin(d) < rad + 4.5) return false;
      }
      for (const p of placed) if (Math.hypot(p.x - Math.cos(a) * r, p.z - Math.sin(a) * r) < p.rad + rad + 1) return false;
      return true;
    };
    const place = (rMin, rMax, rad, tries = 40) => {
      for (let i = 0; i < tries; i++) {
        const a = rnd() * Math.PI * 2, r = rMin + rnd() * (rMax - rMin);
        if (free(a, r, rad)) { const p = { x: Math.cos(a) * r, z: Math.sin(a) * r, rad, a }; placed.push(p); return p; }
      }
      return null;
    };
    return { place, free, roads, rnd, placed };
  }
  addAt(group, obj, pt, p, rotToCenter = true) {
    const x = pt.x + p.x, z = pt.z + p.z;
    obj.position.set(x, this.map.height(x, z) - 0.05, z);
    if (rotToCenter) obj.rotation.y = Math.atan2(-p.x, -p.z);
    group.add(obj);
    return obj;
  }
  addNPC(group, pt, p, color, role, name, sid) {
    const n = makeNPC(color, role);
    this.addAt(group, n, pt, p);
    n.userData.npc = { name, role, sid };
    this.npcs.push(n);
    return n;
  }

  buildLanding() {
    const L = this.map.landing;
    const g = new THREE.Group();
    const lay = this.makeLayout(L, 4242);
    const plaza = new THREE.Mesh(new THREE.CircleGeometry(14, 24), mat(0x8a8070));
    plaza.rotation.x = -Math.PI / 2;
    plaza.position.set(L.x, L.h + 0.06, L.z);
    plaza.receiveShadow = true;
    g.add(plaza);
    const gp = { x: 0, z: -22, rad: 7 };
    lay.placed.push(gp);
    const gate = B.waygate();
    this.addAt(g, gate, L, gp, false);
    this.portal = gate.userData.portal;
    const fire = B.campfire();
    this.addAt(g, fire, L, { x: 3, z: 3 }, false);
    this.animated.push(fire.userData.fire);
    for (let i = 0; i < 6; i++) { const p = lay.place(16, 30, 2.4); if (p) this.addAt(g, B.tent(i % 2 ? 0xc8b088 : 0x9a7aa8), L, p); }
    for (let i = 0; i < 5; i++) { const p = lay.place(22, 36, 3); if (p) this.addAt(g, B.hut(), L, p); }
    for (let i = 0; i < 3; i++) { const p = lay.place(10, 15, 1.6); if (p) this.addAt(g, B.stall([0xc04040, 0x4060c0, 0x40a060][i]), L, p); }
    const npcSpots = [['Quartermaster Bryn', 'vendor', 0x8a5a2a], ['Warden Alys', 'board', 0x3060a0], ['Mistress of Trade', 'trade', 0x40a060], ['Exchange Broker', 'market', 0xc0a040], ['Arms Trainer', 'trainer', 0xa04040], ['Artisan Tobin', 'craft', 0x6a6a6a]];
    npcSpots.forEach(([n, role, c], i) => {
      const a = -Math.PI / 2 + (i - 2.5) * 0.45 + Math.PI;
      this.addNPC(g, L, { x: Math.cos(a) * 9, z: Math.sin(a) * 9 }, c, role, n, 'landing');
    });
    const board = B.board();
    this.addAt(g, board, L, { x: -6, z: 6 });
    this.scene.add(g);
  }

  setHearths(list) {
    for (const h of list) {
      const key = `${h.stage}|${(h.projects || []).slice().sort().join(',')}`;
      const cur = this.settlements.get(h.id);
      if (cur && cur.key === key) continue;
      if (cur) {
        this.scene.remove(cur.group);
        this.npcs = this.npcs.filter(n => n.userData.npc.sid !== h.id);
      }
      const static_ = this.map.hearths.find(x => x.id === h.id);
      const group = this.buildHearth(static_, h);
      this.scene.add(group);
      this.settlements.set(h.id, { key, group });
    }
  }

  buildHearth(H, h) {
    const g = new THREE.Group();
    const s = h.stage, P = new Set(h.projects || []);
    const lay = this.makeLayout(H, 1000 + H.idx * 77);
    const tc = HEARTH_COLORS[H.type];
    const want = (cond, obj, p) => { if (cond && p) this.addAt(g, obj(), H, p); };
    // fixed order of placement so buildings stay put as the hearth grows
    const spots = {
      tents: Array.from({ length: 5 }, () => lay.place(14, 24, 2.4)),
      stalls: Array.from({ length: 3 }, () => lay.place(10, 15, 1.6)),
      huts: Array.from({ length: 6 }, () => lay.place(18, 30, 2.8)),
      landmark: lay.place(26, 32, 7, 80),
      keep: lay.place(30, 36, 9, 80),
      houses: Array.from({ length: 8 }, () => lay.place(20, 39, 3.2)),
      stone: Array.from({ length: 10 }, () => lay.place(22, 41, 3.2)),
      proj: Array.from({ length: 5 }, () => lay.place(24, 38, 5, 60)),
      spire: lay.place(10, 16, 4, 80),
    };
    if (s >= 1) {
      const plaza = new THREE.Mesh(new THREE.CircleGeometry(8 + s * 1.5, 24), mat(s >= 4 ? 0x9a948a : 0x8a7a60));
      plaza.rotation.x = -Math.PI / 2;
      plaza.position.set(H.x, H.h + 0.06, H.z);
      plaza.receiveShadow = true;
      g.add(plaza);
      const fire = B.campfire();
      this.addAt(g, fire, H, { x: 5, z: 5 }, false);
      this.animated.push(fire.userData.fire);
      const board = B.board();
      this.addAt(g, board, H, { x: -6, z: -4 });
    }
    spots.tents.forEach((p, i) => want(s >= 1 && s <= 2, () => B.tent(i % 2 ? 0xc8b088 : 0xa89070), p));
    spots.stalls.forEach((p, i) => want(s >= 2, () => B.stall([0xc04040, 0x4060c0, 0x40a060][i]), p));
    spots.huts.forEach(p => want(s >= 2 && s <= 3, () => B.hut(), p));
    spots.houses.forEach(p => want(s >= 3, () => B.house(), p));
    spots.stone.forEach((p, i) => want(s >= 4 && i < (s >= 6 ? 10 : s >= 5 ? 7 : 5), () => B.house(0, [0x4a4a6a, 0x6a2a2a, 0x2a4a3a][i % 3], true), p));
    if (s >= 3 && spots.landmark) {
      const lm = { sanctum: B.temple, market: B.hall, bastion: B.barracks, athenaeum: B.observatory }[H.type];
      this.addAt(g, lm(tc), H, spots.landmark);
    }
    if (s >= 5 && spots.keep) this.addAt(g, B.keep(tc), H, spots.keep);
    if (s >= 6 && spots.spire) this.addAt(g, B.spire(tc), H, spots.spire);
    const projModels = { barracks: () => B.watchtower(), market_hall: () => B.hall(0xc8a040), shrine: () => B.temple(0xf0e0a0), workshop: () => B.house(0, 0x3a3a3a, true) };
    let pi = 0;
    for (const [k, fn] of Object.entries(projModels)) if (P.has(k) && spots.proj[pi]) this.addAt(g, fn(), H, spots.proj[pi++]);
    // walls
    if (s >= 3) {
      const stone = s >= 5 || P.has('walls');
      const R = 47, segs = 28;
      for (let i = 0; i < segs; i++) {
        const a = (i / segs) * Math.PI * 2;
        if (!lay.free(a, R, 0.5) && lay.roads.some(ra => Math.abs(((a - ra + Math.PI * 3) % (Math.PI * 2)) - Math.PI) < 0.25)) continue;
        const len = 2 * R * Math.sin(Math.PI / segs) + 0.4;
        const w = B.wallSeg(len, stone, stone ? 4.5 : 3.2);
        const x = H.x + Math.cos(a) * R, z = H.z + Math.sin(a) * R;
        w.position.set(x, this.map.height(x, z) - 0.3, z);
        w.rotation.y = -a + Math.PI / 2;
        g.add(w);
        if (s >= 4 && i % 7 === 0) {
          const t = stone ? B.tower(10, 0x8a867c, tc) : B.watchtower();
          t.position.set(x, this.map.height(x, z) - 0.2, z);
          g.add(t);
        }
      }
    }
    // service NPCs around the plaza
    if (s >= 1) {
      const roles = [['Quartermaster', 'vendor', 0x8a5a2a, 1], ['Trade Master', 'trade', 0x40a060, 1], ['Broker', 'market', 0xc0a040, 2], ['Steward', 'civic', tc, 2], ['Trainer', 'trainer', 0xa04040, 2], ['Artisan', 'craft', 0x6a6a6a, 1]];
      let k = 0;
      for (const [n, role, c, minS] of roles) {
        k++;
        if (s < minS) continue;
        for (let t = 0; t < 12; t++) {
          const a = k * 1.05 + t * 0.3;
          if (lay.free(a, 10, 0.5)) { this.addNPC(g, H, { x: Math.cos(a) * 10, z: Math.sin(a) * 10 }, c, role, `${H.name} ${n}`, H.id); break; }
        }
      }
    }
    return g;
  }

  setHomes(list) {
    const seen = new Set();
    for (const h of list) {
      seen.add(h.id);
      if (this.homes.has(h.id)) continue;
      const g = new THREE.Group();
      const house = B.house(0xc8b898, 0x2a5a8a);
      g.add(house);
      for (let i = 0; i < 4; i++) {
        const f = B.fence(16);
        const a = (i / 4) * Math.PI * 2;
        f.position.set(Math.cos(a) * 8, 0, Math.sin(a) * 8);
        f.rotation.y = -a + Math.PI / 2;
        if (i !== 1) g.add(f);
      }
      const chest = B.chest(); chest.position.set(3.4, 0, 2.6); g.add(chest);
      for (let i = 0; i < 6; i++) g.add(mesh(new THREE.ConeGeometry(0.3, 0.6, 4), mat(0x4a9a3a), -5 + (i % 3) * 1.2, 0.3, 3 + Math.floor(i / 3) * 1.2));
      g.position.set(h.x, this.map.height(h.x, h.z) - 0.05, h.z);
      g.rotation.y = h.r || 0;
      g.userData.home = h;
      this.scene.add(g);
      this.homes.set(h.id, g);
    }
    for (const [id, g] of this.homes) if (!seen.has(id)) { this.scene.remove(g); this.homes.delete(id); }
  }

  // ------------------------------------------------------------ per frame
  update(dt, t, focus, worldTime, weather) {
    // sun position from time of day (0 = midnight, 0.5 = noon)
    const ang = (worldTime - 0.25) * Math.PI * 2;
    const sy = Math.sin(ang), sx = Math.cos(ang);
    const sunDir = new THREE.Vector3(sx * 0.8, sy, 0.45).normalize();
    const day = THREE.MathUtils.smoothstep(sy, -0.12, 0.25);
    const dusk = Math.max(0, 1 - Math.abs(sy) * 4) * (sy > -0.2 ? 1 : 0);
    this.sun.position.set(focus.x + sunDir.x * 200, focus.y + Math.max(0.15, sunDir.y) * 200, focus.z + sunDir.z * 200);
    this.sun.target.position.copy(focus);
    this.sun.intensity = 0.15 + day * 1.55;
    this.sun.color.setRGB(1, 0.85 + day * 0.12 - dusk * 0.2, 0.7 + day * 0.25 - dusk * 0.3);
    this.hemi.intensity = 0.35 + day * 0.6;
    const top = new THREE.Color().setRGB(0.04 + day * 0.19, 0.06 + day * 0.41, 0.16 + day * 0.62);
    const bottom = new THREE.Color().setRGB(0.1 + day * 0.64 + dusk * 0.35, 0.1 + day * 0.74 + dusk * 0.1, 0.2 + day * 0.73 - dusk * 0.1);
    if (weather === 'rain' || weather === 'fog') { top.lerp(new THREE.Color(0.45, 0.48, 0.52).multiplyScalar(0.3 + day * 0.7), 0.6); bottom.lerp(new THREE.Color(0.6, 0.62, 0.65).multiplyScalar(0.3 + day * 0.7), 0.6); }
    this.skyMat.uniforms.top.value.copy(top);
    this.skyMat.uniforms.bottom.value.copy(bottom);
    this.skyMat.uniforms.sunDir.value.copy(sunDir);
    this.sky.position.copy(this.camera.position);
    this.stars.position.copy(this.camera.position);
    this.starMat.opacity = Math.max(0, 1 - day * 1.6) * (weather === 'clear' ? 1 : 0.2);
    this.rift.position.set(this.camera.position.x, 520, this.camera.position.z - 1000);
    this.rift.material.opacity = 0.12 + (1 - day) * 0.35 + Math.sin(t * 0.7) * 0.04;
    const fogTarget = weather === 'fog' ? 110 : weather === 'rain' ? 260 : 520;
    this.scene.fog.far += (fogTarget - this.scene.fog.far) * Math.min(1, dt * 0.5);
    this.scene.fog.near = this.scene.fog.far * 0.2;
    this.scene.fog.color.copy(bottom);
    this.waterMat.color.setRGB(0.1 + day * 0.07, 0.22 + day * 0.2, 0.32 + day * 0.28);
    // rain
    this.rain.visible = weather === 'rain';
    if (this.rain.visible) {
      const arr = this.rain.geometry.attributes.position.array;
      const cp = this.camera.position;
      for (let i = 0; i < this.rainPos.length; i++) {
        const r = this.rainPos[i];
        r[1] -= dt * 38;
        if (r[1] < -5) { r[1] = 45 + Math.random() * 10; r[0] = (Math.random() - 0.5) * 120; r[2] = (Math.random() - 0.5) * 120; }
        const x = cp.x + r[0], y = cp.y + r[1] - 20, z = cp.z + r[2];
        arr.set([x, y, z, x + 0.1, y + 1.1, z], i * 6);
      }
      this.rain.geometry.attributes.position.needsUpdate = true;
    }
    for (const f of this.animated) { f.scale.y = 1 + Math.sin(t * 13 + f.id) * 0.15; f.rotation.y += dt * 2; }
    if (this.portal) this.portal.material.opacity = 0.35 + Math.sin(t * 2) * 0.12;
    for (const n of this.npcs) {
      const P = n.userData.parts;
      if (P) P.armR.rotation.x = Math.sin(t * 1.3 + n.id) * 0.06;
    }
  }

  render() { this.renderer.render(this.scene, this.camera); }

  hearthstoneModel(type, stage) { return makeHearthstone(type, stage); }
}
