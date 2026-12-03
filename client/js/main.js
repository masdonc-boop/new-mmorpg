// Riftlands client entry: login, networking, input, camera and the main loop.
import * as THREE from 'three';
import { createWorld, SAFE_RADIUS } from '/shared/world.js';
import { ARCHETYPES, ARCH_ORDER, AUGMENTS, ABILITIES, ITEMS, RECIPES, className, RARITY } from '/shared/data.js';
import { Scene3D } from './scene.js';
import { Entities } from './entities.js';
import { FX } from './fx.js';
import { UI, esc, ARCH_ICON } from './ui.js';
import { Minimap } from './minimap.js';

const $ = id => document.getElementById(id);
const COLORS = [0x8a2a2a, 0x2a4a8a, 0x2a6a3a, 0x6a3a8a, 0x8a6a2a, 0x2a6a6a, 0x4a4a4a, 0xa05a20];

// ------------------------------------------------------------------ game state
const G = {
  ws: null, ready: false, queue: [],
  myId: 0, me: null, st: null, world: null, cfg: null, dev: false,
  map: null, s3: null, ents: null, fx: null, ui: null, minimap: null,
  px: 0, pz: 0, pr: 0, py: 0, jumpV: 0, moving: false, curSpeed: 0, posSeq: 0,
  target: null, abilities: [], cds: {}, gcd: 0, cast: null, chan: null, pm: null,
  tut: null, homes: [], town: null, zone: null, inSafe: false, atHome: false, myPets: new Set(),
  camYaw: Math.PI, camPitch: 0.42, camDist: 16, shakeAmt: 0, dash: null,
  keys: new Set(),
};
window.G = G; // handy for debugging in the console

G.send = m => { if (G.ws && G.ws.readyState === 1) G.ws.send(JSON.stringify(m)); };
G.shake = a => { G.shakeAmt = Math.max(G.shakeAmt, a); };
G.setTarget = id => {
  if (G.target === id) return;
  G.target = id;
  G.send({ t: 'tgt', id });
};
G.onCastFx = f => {
  const e = G.ents.list.get(f.id);
  if (e) { e.castEnd = performance.now() + f.d; e.castDur = f.d; e.castAb = f.ab; }
  if (f.id === G.myId) G.cast = { ab: f.ab, end: performance.now() + f.d, dur: f.d };
};

// ------------------------------------------------------------------ networking
function connect() {
  return new Promise((resolve, reject) => {
    if (G.ws && G.ws.readyState === 1) return resolve();
    const ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws');
    G.ws = ws;
    ws.onopen = () => resolve();
    ws.onerror = () => reject(new Error('Could not reach the server.'));
    ws.onclose = () => {
      if (G.ready) { G.ui.announce('Disconnected from the server. Reload to reconnect.', 'warn'); G.ready = false; }
      else $('loginErr').textContent = 'Connection closed.';
    };
    ws.onmessage = ev => {
      let m;
      try { m = JSON.parse(ev.data); } catch { return; }
      if (!G.ready && !['auth_err', 'need_char', 'welcome'].includes(m.t)) { G.queue.push(m); return; }
      onMessage(m);
    };
  });
}

function onMessage(m) {
  const now = performance.now();
  switch (m.t) {
    case 'auth_err': $('loginErr').textContent = m.msg; $('createErr').textContent = m.msg; break;
    case 'need_char': showCreate(); break;
    case 'welcome': startGame(m); break;
    case 's': onSnapshot(m, now); break;
    case 'me': {
      const first = !G.me;
      G.me = m;
      if (first) { G.ui.setAbilities(G.abilities); }
      G.ui.refresh();
      break;
    }
    case 'world':
      G.world = m;
      G.s3.setHearths(m.hearths);
      if (G.ui.isOpen('map')) G.minimap.drawBigMap();
      if (G.ui.zone) G.ui.updateZone(G.ui.zone);
      break;
    case 'homes': G.homes = m.list; G.s3.setHomes(m.list); break;
    case 'home': G.ui.setHome(m); break;
    case 'hinfo': G.ui.setHinfo(m); break;
    case 'mkt': G.ui.setMarket(m); break;
    case 'ginfo': G.ui.setGuild(m); break;
    case 'tut': G.tut = m; if (G.ui.isOpen('quests')) G.ui.render('quests'); break;
    case 'chat': G.ui.chat(m); break;
    case 'toast': G.ui.toast(m.text, m.kind); break;
    case 'announce': G.ui.announce(m.text, m.kind); G.ui.chat({ ch: 'sys', msg: m.text }); break;
    case 'loot': {
      if (m.id === 'gold') G.ui.toast(`+${m.n} gold`, 'loot');
      else { const d = ITEMS[m.id]; if (d) { G.ui.toast(`${d.icon} ${d.name}${m.n > 1 ? ' ×' + m.n : ''}`, 'loot'); } }
      break;
    }
    case 'xp': G.fx.floatXp(m.n); break;
    case 'crafted': G.ui.toast(`Crafted ${ITEMS[RECIPES[m.r]?.out]?.name || 'item'}${m.n > 1 ? ' ×' + m.n : ''}`, 'good'); break;
    case 'cd': {
      G.cds[m.ab] = { end: now + m.d, dur: m.d };
      if (m.gcd) G.gcd = now + m.gcd;
      if (ABILITIES[m.ab] && G.cast) G.cast = null;
      break;
    }
    case 'chan': G.chan = m.kind ? { kind: m.kind, end: now + m.secs * 1000, dur: m.secs * 1000, label: m.label } : null; break;
    case 'pos': {
      if (m.seq != null) G.posSeq = m.seq;
      if (m.dash) G.dash = { fx: G.px, fz: G.pz, tx: m.x, tz: m.z, t: 0 };
      else { G.px = m.x; G.pz = m.z; G.dash = null; }
      break;
    }
    case 'dead': G.ui.showDeath(m); G.cast = null; G.chan = null; break;
    case 'alive': G.ui.hideDeath(); break;
    case 'zone': G.zone = m.id; G.ui.updateZone(m); break;
    case 'town':
      G.town = m.id;
      if (!m.id && G.ui.isOpen('town') && G.ui.town.tab !== 'overview' && G.ui.town.tab !== 'siege') G.ui.close('town');
      break;
    case 'invite': G.ui.showInvite(m); break;
  }
}

function onSnapshot(m, now) {
  G.ents.applySnapshot(m, now);
  for (const f of m.fx || []) {
    if (f.k === 'castend') {
      const e = G.ents.list.get(f.id);
      if (e) e.castEnd = 0;
      if (f.id === G.myId) G.cast = null;
      continue;
    }
    if (f.k === 'ab' && f.id === G.myId) G.cast = null;
    G.fx.handle(f);
  }
  if (m.me) {
    const a = m.me;
    G.st = { hp: a[0], mhp: a[1], mp: a[2], mmp: a[3], shield: a[4], buffs: a[5], cast: a[6], speed: a[7], rooted: a[8] };
    if (!a[6]) G.cast = null;
  }
  G.pm = m.pm || null;
  // my pets
  G.myPets.clear();
  for (const e of G.ents.list.values()) if (e.def?.k === 'm' && e.def.fa === 'player' && e.def.o === G.myId) G.myPets.add(e.id);
  if (G.target && !G.ents.list.has(G.target)) G.setTarget(null);
}

// ------------------------------------------------------------------ login & character creation
let sel = { arch: 'warrior', sec: 'rogue', color: COLORS[0] };
$('loginForm').addEventListener('submit', async ev => {
  ev.preventDefault();
  $('loginErr').textContent = '';
  const name = $('lname').value.trim(), pass = $('lpass').value;
  if (!/^[A-Za-z][A-Za-z0-9]{2,15}$/.test(name)) { $('loginErr').textContent = 'Names are 3–16 letters/digits and start with a letter.'; return; }
  if (pass.length < 4) { $('loginErr').textContent = 'Password must be at least 4 characters.'; return; }
  try { await connect(); G.send({ t: 'auth', name, pass }); } catch (e) { $('loginErr').textContent = e.message; }
});

function showCreate() {
  $('login').classList.add('hidden');
  $('create').classList.remove('hidden');
  const card = (a, which) => `<div class="arch-card ${sel[which] === a ? 'sel' : ''}" data-a="${a}" data-w="${which}" style="--c:${ARCHETYPES[a].color}"><div class="ic">${ARCH_ICON[a]}</div><div class="nm">${ARCHETYPES[a].name}</div><div class="rl">${which === 'arch' ? ARCHETYPES[a].role : AUGMENTS[a].name}</div></div>`;
  const render = () => {
    $('primaryList').innerHTML = ARCH_ORDER.map(a => card(a, 'arch')).join('');
    $('secondaryList').innerHTML = ARCH_ORDER.map(a => card(a, 'sec')).join('');
    const A = ARCHETYPES[sel.arch];
    const abil = Object.entries(ABILITIES).filter(([, x]) => x.arch === sel.arch).map(([, x]) => `<span title="${esc(x.desc)}">${x.icon} ${esc(x.name)}</span>`).join(' · ');
    $('classPreview').innerHTML = `<h2>${className(sel.arch, sel.sec)}</h2><div class="muted">${A.name} (${A.role}) augmented by ${ARCHETYPES[sel.sec].name}</div>
      <p>${esc(A.desc)}</p><p><b style="color:var(--gold)">${AUGMENTS[sel.sec].name}:</b> ${esc(AUGMENTS[sel.sec].desc)}${sel.arch === sel.sec ? ' <i>Pure archetype: +8% power.</i>' : ''}</p><div class="small">${abil}</div>`;
    $('colorList').innerHTML = COLORS.map(c => `<div data-c="${c}" class="${sel.color === c ? 'sel' : ''}" style="background:#${c.toString(16).padStart(6, '0')}"></div>`).join('');
    document.querySelectorAll('.arch-card').forEach(el => el.onclick = () => { sel[el.dataset.w] = el.dataset.a; render(); });
    document.querySelectorAll('#colorList div').forEach(el => el.onclick = () => { sel.color = +el.dataset.c; render(); });
  };
  render();
  $('createBtn').onclick = () => G.send({ t: 'create', arch: sel.arch, sec: sel.sec, color: sel.color });
}

function startGame(m) {
  $('login').classList.add('hidden');
  $('create').classList.add('hidden');
  $('loading').classList.remove('hidden');
  G.myId = m.id; G.cfg = m.cfg; G.dev = m.dev; G.abilities = m.abilities;
  // let the loading screen paint before the heavy world build
  setTimeout(() => {
    G.map = createWorld(m.seed);
    G.s3 = new Scene3D($('game'), G.map);
    G.ents = new Entities(G.s3, G.map, G);
    G.fx = new FX(G.s3, G.map, G);
    G.ui = new UI(G);
    G.minimap = new Minimap(G);
    G.minimap.bake();
    G.ui.setAbilities(G.abilities);
    G.px = G.map.landing.x; G.pz = G.map.landing.z;
    G.ready = true;
    const q = G.queue; G.queue = [];
    for (const msg of q) onMessage(msg);
    // place ourselves at the server position from the first snapshot
    const meEnt = G.ents.list.get(G.myId);
    if (meEnt && meEnt.buf.length) { G.px = meEnt.buf.at(-1).x; G.pz = meEnt.buf.at(-1).z; G.pr = meEnt.buf.at(-1).r; G.camYaw = G.pr + Math.PI; }
    G.placed = !!(meEnt && meEnt.buf.length);
    $('loading').classList.add('hidden');
    $('hud').classList.remove('hidden');
    bindInput();
    G.last = performance.now();
    requestAnimationFrame(loop);
    G.ui.chat({ ch: 'sys', msg: 'Welcome to the Riftlands. Press F1 for the guide, Enter to chat.' });
  }, 30);
}

// ------------------------------------------------------------------ actions
function hostile(e) {
  if (!e?.def || e.fl & 1) return false;
  const r = G.ents.relation(e);
  return r === 'hostile' || r === 'outlaw' || (r === 'combat' && e.def.k === 'p');
}
G.useSlot = i => {
  const ab = G.abilities[i];
  if (!ab || !G.me) return;
  const A = ABILITIES[ab];
  if (G.me.lvl < A.lvl) return G.ui.toast(`${A.name} is learned at level ${A.lvl}.`, 'err');
  let tgt = G.target;
  if (A.target === 'enemy') {
    const t = G.ents.list.get(tgt);
    if (!t || !(t.def?.k === 'm' || t.def?.k === 'p' || t.def?.k === 'c' || t.def?.k === 'hs') || t.fl & 1 || ['self', 'party', 'pet', 'guard'].includes(G.ents.relation(t))) {
      const n = nearestHostile(Math.max(8, A.range || 4) + 4);
      if (!n) return G.ui.toast('You need a target.', 'err');
      tgt = n.id; G.setTarget(n.id);
    }
    faceTarget(tgt);
  } else if (A.target === 'ally') {
    const t = G.ents.list.get(tgt);
    if (!t || !['self', 'party', 'guild', 'player', 'pet'].includes(G.ents.relation(t))) tgt = G.myId;
  }
  G.send({ t: 'ab', ab, tgt });
};
G.usePotion = k => {
  const inv = G.me?.inv || [];
  let best = -1, tier = -1;
  inv.forEach((it, i) => { if (it && it.id.startsWith(k)) { const t = +it.id.slice(-1) || 0; if (t > tier) { tier = t; best = i; } } });
  if (best < 0) return G.ui.toast('You have none.', 'err');
  G.send({ t: 'use', slot: best });
};
G.attackTarget = () => {
  let t = G.ents.list.get(G.target);
  if (!t || !hostile(t)) { const n = nearestHostile(30); if (!n) return G.ui.toast('No target.', 'err'); G.setTarget(n.id); t = n; }
  faceTarget(t.id);
  G.send({ t: 'attack', id: t.id });
};
G.dodge = () => {
  const { mx, mz } = moveVector();
  G.send({ t: 'dodge', dx: mx || Math.sin(G.pr), dz: mz || Math.cos(G.pr) });
};
function nearestHostile(range, exclude) {
  let best = null, bd = range;
  for (const e of G.ents.list.values()) {
    if (e.id === exclude || !hostile(e) || e.def.k === 'hs') continue;
    const d = Math.hypot(e.x - G.px, e.z - G.pz);
    if (d < bd) { bd = d; best = e; }
  }
  return best;
}
function cycleTarget() {
  const fwdX = -Math.sin(G.camYaw), fwdZ = -Math.cos(G.camYaw);
  const list = [...G.ents.list.values()].filter(e => hostile(e) && e.def.k !== 'hs' && Math.hypot(e.x - G.px, e.z - G.pz) < 40)
    .map(e => { const dx = e.x - G.px, dz = e.z - G.pz, d = Math.hypot(dx, dz); return { e, score: d - ((dx * fwdX + dz * fwdZ) / (d || 1)) * 12 }; })
    .sort((a, b) => a.score - b.score).map(o => o.e);
  if (!list.length) return;
  const i = list.findIndex(e => e.id === G.target);
  G.setTarget(list[(i + 1) % list.length].id);
}
function faceTarget(id) {
  const t = G.ents.list.get(id);
  if (!t || id === G.myId) return;
  G.pr = Math.atan2(t.x - G.px, t.z - G.pz);
  G.forceSend = true;
}

// interaction candidates near the player
function interactCandidate() {
  let best = null, bd = 1e9;
  const consider = (o, d) => { if (d < bd) { bd = d; best = o; } };
  for (const e of G.ents.list.values()) {
    const d = e.def;
    if (!d) continue;
    const dist = Math.hypot(e.x - G.px, e.z - G.pz);
    if (d.k === 'r' && d.av && dist < 4.2) consider({ kind: 'ent', e, label: `${{ tree: 'Chop', ore: 'Mine', herb: 'Harvest' }[d.rk]} ${ITEMS[d.it]?.name}` }, dist);
    else if (d.k === 'l' && dist < 4.2) consider({ kind: 'ent', e, label: `Loot ${d.n || 'sack'}` }, dist - 1);
    else if (d.k === 'hs' && dist < 10) consider({ kind: 'ent', e, label: `Commune with the ${d.n || 'Hearthstone'}` }, dist + 2);
  }
  for (const n of G.s3.npcs) {
    const wp = n.getWorldPosition(new THREE.Vector3());
    const dist = Math.hypot(wp.x - G.px, wp.z - G.pz);
    if (dist < 5) consider({ kind: 'npc', n, label: `Talk to ${n.userData.npc.name}` }, dist);
  }
  const mine = G.me?.homestead && G.homes.find(h => h.id === G.me.homestead);
  if (mine) {
    const dist = Math.hypot(mine.x - G.px, mine.z - G.pz);
    G.atHome = dist < 14 && mine.active;
    if (dist < 12) consider({ kind: 'home', label: 'Open your homestead' }, dist + 3);
  } else G.atHome = false;
  return best;
}
const NPC_TAB = { vendor: 'vendor', board: 'board', trade: 'trade', market: 'market', trainer: 'trainer', craft: 'craft', civic: 'civic' };
function doInteract(c) {
  if (!c) return;
  if (c.kind === 'ent') {
    if (c.e.def.k === 'hs') { G.ui.open('town', { id: c.e.def.h, tab: 'overview' }); return; }
    G.send({ t: 'interact', id: c.e.id });
  } else if (c.kind === 'npc') {
    const npc = c.n.userData.npc;
    G.ui.open('town', { id: npc.sid, tab: NPC_TAB[npc.role] || 'overview' });
    if (npc.role === 'market') G.send({ t: 'mkt', a: 'get' });
  } else if (c.kind === 'home') G.send({ t: 'home', a: 'open' });
}
G.interactNearest = () => {
  const c = interactCandidate();
  if (!c) return G.ui.toast('Nothing to interact with nearby.', 'err');
  doInteract(c);
};

// ------------------------------------------------------------------ input
function moveVector() {
  const k = G.keys;
  let f = 0, s = 0;
  if (k.has('KeyW') || k.has('ArrowUp') || G.bothMouse) f += 1;
  if (k.has('KeyS') || k.has('ArrowDown')) f -= 1;
  if (k.has('KeyA') || k.has('ArrowLeft')) s -= 1;
  if (k.has('KeyD') || k.has('ArrowRight')) s += 1;
  if (!f && !s) return { mx: 0, mz: 0 };
  const fx = -Math.sin(G.camYaw), fz = -Math.cos(G.camYaw);
  const rx = -fz, rz = fx;
  let mx = fx * f + rx * s, mz = fz * f + rz * s;
  const L = Math.hypot(mx, mz);
  return { mx: mx / L, mz: mz / L };
}
const typing = () => { const a = document.activeElement; return a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.tagName === 'SELECT'); };

function bindInput() {
  const canvas = G.s3.renderer.domElement;
  const chatInput = $('chatInput');
  window.addEventListener('keydown', ev => {
    if (ev.code === 'Enter') {
      if (document.activeElement === chatInput) {
        const msg = chatInput.value.trim();
        if (msg) G.send({ t: 'chat', msg });
        chatInput.value = '';
        chatInput.blur();
      } else if (!typing()) { chatInput.focus(); ev.preventDefault(); }
      return;
    }
    if (ev.code === 'Escape') {
      if (typing()) { document.activeElement.blur(); return; }
      if (!G.ui.closeAll()) { if (G.chan || G.cast) G.send({ t: 'cancel' }); else G.setTarget(null); }
      return;
    }
    if (typing()) return;
    if (ev.code === 'Tab') { ev.preventDefault(); cycleTarget(); return; }
    if (ev.code === 'F1') { ev.preventDefault(); G.ui.toggle('help'); return; }
    if (ev.repeat && !/^Key[WASD]$|^Arrow/.test(ev.code)) return;
    G.keys.add(ev.code);
    switch (ev.code) {
      case 'Digit1': case 'Digit2': case 'Digit3': case 'Digit4': case 'Digit5': G.useSlot(+ev.code.slice(5) - 1); break;
      case 'Digit6': G.usePotion('hpot'); break;
      case 'Digit7': G.usePotion('mpot'); break;
      case 'KeyR': G.attackTarget(); break;
      case 'ShiftLeft': case 'ShiftRight': G.dodge(); break;
      case 'Space': ev.preventDefault(); if (G.py <= 0.001 && !(G.st?.rooted)) G.jumpV = 7.5; break;
      case 'KeyZ': G.send({ t: 'mount' }); break;
      case 'KeyE': case 'KeyF': G.interactNearest(); break;
      case 'KeyI': case 'KeyB': G.ui.toggle('inv'); break;
      case 'KeyC': G.ui.toggle('char'); break;
      case 'KeyH': G.ui.toggle('town', { id: G.town || G.zone }); break;
      case 'KeyM': G.ui.toggle('map'); break;
      case 'KeyL': case 'KeyJ': G.ui.toggle('quests'); break;
      case 'KeyO': case 'KeyP': G.ui.toggle('social'); break;
    }
  });
  window.addEventListener('keyup', ev => G.keys.delete(ev.code));
  window.addEventListener('blur', () => G.keys.clear());

  // mouse: drag to orbit, click to select, right-click to act
  let down = null;
  canvas.addEventListener('contextmenu', ev => ev.preventDefault());
  canvas.addEventListener('mousedown', ev => {
    if (typing()) document.activeElement.blur();
    down = { x: ev.clientX, y: ev.clientY, b: ev.button, moved: false, buttons: ev.buttons };
    G.bothMouse = (ev.buttons & 3) === 3;
  });
  window.addEventListener('mousemove', ev => {
    if (!down) return;
    const dx = ev.movementX, dy = ev.movementY;
    if (Math.abs(ev.clientX - down.x) + Math.abs(ev.clientY - down.y) > 4) down.moved = true;
    if (down.moved) {
      G.camYaw -= dx * 0.006;
      G.camPitch = Math.max(-0.15, Math.min(1.35, G.camPitch + dy * 0.005));
      if (down.b === 2) { G.pr = G.camYaw + Math.PI; G.forceSend = true; }
    }
    G.bothMouse = (ev.buttons & 3) === 3;
  });
  window.addEventListener('mouseup', ev => {
    G.bothMouse = (ev.buttons & 3) === 3;
    if (!down) return;
    const d = down; down = null;
    if (d.moved || ev.target !== canvas) return;
    const hit = pick(ev.clientX, ev.clientY);
    if (d.b === 0) {
      if (hit?.eid) G.setTarget(hit.eid);
      else if (hit?.npc) doInteract({ kind: 'npc', n: hit.npc });
      else if (hit?.home) { if (hit.home.id === G.me?.homestead) doInteract({ kind: 'home' }); else G.ui.toast(`${hit.home.owner}'s homestead`); }
      else G.setTarget(null);
    } else if (d.b === 2 && hit) {
      if (hit.npc) return doInteract({ kind: 'npc', n: hit.npc });
      if (hit.home) return hit.home.id === G.me?.homestead && doInteract({ kind: 'home' });
      const e = G.ents.list.get(hit.eid);
      if (!e) return;
      G.setTarget(e.id);
      const k = e.def.k;
      if (k === 'r' || k === 'l') {
        if (Math.hypot(e.x - G.px, e.z - G.pz) > 4.2) return G.ui.toast('Too far away.', 'err');
        G.send({ t: 'interact', id: e.id });
      } else if (k === 'hs' && !hostile(e)) G.ui.open('town', { id: e.def.h, tab: 'overview' });
      else if (hostile(e) || k === 'hs' || k === 'c' || k === 'p') { faceTarget(e.id); G.send({ t: 'attack', id: e.id }); }
    }
  });
  canvas.addEventListener('wheel', ev => { G.camDist = Math.max(4, Math.min(42, G.camDist * (ev.deltaY > 0 ? 1.1 : 0.9))); }, { passive: true });
  canvas.addEventListener('dblclick', () => G.attackTarget());
}

const ray = new THREE.Raycaster();
function pick(cx, cy) {
  const ndc = new THREE.Vector2((cx / window.innerWidth) * 2 - 1, -(cy / window.innerHeight) * 2 + 1);
  ray.setFromCamera(ndc, G.s3.camera);
  const objs = [...G.ents.hitboxes.filter(h => h.userData.eid !== G.myId), ...G.s3.npcs, ...G.s3.homes.values()];
  const hits = ray.intersectObjects(objs, true);
  for (const h of hits) {
    let o = h.object;
    while (o) {
      if (o.userData.eid) return { eid: o.userData.eid };
      if (o.userData.npc) return { npc: o };
      if (o.userData.home) return { home: o.userData.home };
      o = o.parent;
    }
  }
  return null;
}

// ------------------------------------------------------------------ main loop
let lastSend = 0, sentX = 0, sentZ = 0, sentR = 0, hintKey = '';
const camPos = new THREE.Vector3(), focus = new THREE.Vector3();
function loop(t) {
  requestAnimationFrame(loop);
  const now = performance.now();
  const dt = Math.min(0.1, (now - G.last) / 1000);
  G.last = now;
  if (!G.ready) return;

  // first placement once a snapshot including ourselves arrives
  if (!G.placed) {
    const meEnt = G.ents.list.get(G.myId);
    if (meEnt && meEnt.buf.length) { const b = meEnt.buf.at(-1); G.px = b.x; G.pz = b.z; G.pr = b.r; G.camYaw = G.pr + Math.PI; G.placed = true; }
  }

  // --- movement (client-predicted)
  const meEnt = G.ents.list.get(G.myId);
  const dead = !!(meEnt && meEnt.fl & 1);
  const locked = dead || !G.st || G.st.rooted || G.dash;
  const { mx, mz } = moveVector();
  G.moving = false;
  if (G.dash) {
    G.dash.t += dt / 0.22;
    const k = Math.min(1, G.dash.t);
    G.px = G.dash.fx + (G.dash.tx - G.dash.fx) * k;
    G.pz = G.dash.fz + (G.dash.tz - G.dash.fz) * k;
    if (k >= 1) G.dash = null;
  } else if (!locked && (mx || mz) && G.placed) {
    const spd = G.st.speed || 7;
    const inWater = G.map.height(G.px, G.pz) < -0.6;
    const v = spd * (inWater ? 0.6 : 1);
    let nx = G.px + mx * v * dt, nz = G.pz + mz * v * dt;
    nx = Math.max(-795, Math.min(795, nx)); nz = Math.max(-795, Math.min(795, nz));
    G.px = nx; G.pz = nz;
    G.moving = true; G.curSpeed = v;
    // face movement direction unless strafing with right mouse held (the camera then sets facing)
    const want = Math.atan2(mx, mz);
    let d = want - G.pr; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2;
    G.pr += d * Math.min(1, dt * 14);
  } else if (!dead && G.target && G.st) {
    // face an engaged target while standing
    const t = G.ents.list.get(G.target);
    if (t && hostile(t) && Math.hypot(t.x - G.px, t.z - G.pz) < 30 && meEnt && (meEnt.fl & 8 || G.cast)) {
      const want = Math.atan2(t.x - G.px, t.z - G.pz);
      let d = want - G.pr; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2;
      G.pr += d * Math.min(1, dt * 10);
    }
  }
  // jump (cosmetic)
  if (G.jumpV || G.py > 0) { G.py += G.jumpV * dt; G.jumpV -= 22 * dt; if (G.py <= 0) { G.py = 0; G.jumpV = 0; } }

  // --- send movement ~12Hz
  if (G.placed && !dead && now - lastSend > 80 && (Math.hypot(G.px - sentX, G.pz - sentZ) > 0.05 || Math.abs(G.pr - sentR) > 0.05 || G.forceSend)) {
    G.send({ t: 'mv', x: +G.px.toFixed(2), z: +G.pz.toFixed(2), r: +G.pr.toFixed(3), ps: G.posSeq });
    lastSend = now; sentX = G.px; sentZ = G.pz; sentR = G.pr; G.forceSend = false;
  }
  // if the server moved us (death/respawn/teleport) far from where we think we are, snap
  if (meEnt && meEnt.buf.length && !G.dash) {
    const b = meEnt.buf.at(-1);
    if (Math.hypot(b.x - G.px, b.z - G.pz) > 30 && now - b.t < 200) { G.px = b.x; G.pz = b.z; }
  }
  G.inSafe = Math.hypot(G.px - G.map.landing.x, G.pz - G.map.landing.z) < SAFE_RADIUS;

  // --- camera
  const gy = G.map.height(G.px, G.pz);
  const py = Math.max(gy, -1) + G.py;
  focus.set(G.px, py + 1.8, G.pz);
  const cp = Math.cos(G.camPitch), sp = Math.sin(G.camPitch);
  camPos.set(G.px + Math.sin(G.camYaw) * cp * G.camDist, py + 1.8 + sp * G.camDist, G.pz + Math.cos(G.camYaw) * cp * G.camDist);
  const ch = G.map.height(camPos.x, camPos.z);
  if (camPos.y < ch + 0.8) camPos.y = ch + 0.8;
  if (G.shakeAmt > 0) { camPos.x += (Math.random() - 0.5) * G.shakeAmt; camPos.y += (Math.random() - 0.5) * G.shakeAmt; G.shakeAmt = Math.max(0, G.shakeAmt - dt * 1.5); }
  G.s3.camera.position.copy(camPos);
  G.s3.camera.lookAt(focus);

  // --- world update + render
  const tsec = now / 1000;
  G.s3.update(dt, tsec, focus, G.world?.time ?? 0.35, G.world?.weather || 'clear');
  G.ents.update(dt, tsec, now);
  if (meEnt?.model && G.py > 0) meEnt.model.position.y += G.py;
  G.fx.update(dt);
  G.s3.render();

  // --- HUD (throttled pieces live inside)
  G.ui.updateHUD();
  if (!G.mmT || now - G.mmT > 100) { G.mmT = now; G.minimap.draw(); if (G.ui.isOpen('map') && (!G.bmT || now - G.bmT > 1000)) { G.bmT = now; G.minimap.drawBigMap(); } }
  // interaction hint
  if (!G.hintT || now - G.hintT > 150) {
    G.hintT = now;
    const c = dead ? null : interactCandidate();
    const key = c ? c.label : '';
    if (key !== hintKey) {
      hintKey = key;
      const h = $('hint');
      if (c) { h.innerHTML = `<kbd>E</kbd> ${esc(c.label)}`; h.classList.remove('hidden'); } else h.classList.add('hidden');
    }
  }
}

// keep RARITY referenced for tree-shaking-free builds (and console use)
G.data = { ITEMS, ABILITIES, RARITY };
