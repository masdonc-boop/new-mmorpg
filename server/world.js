// Core world simulation: entities, spatial grid, players, snapshots.
// Game systems live in sibling modules and are mixed into World.prototype.
import { createWorld } from '../shared/world.js';
import { ITEMS, ARCHETYPES, WEAPONS, RARITY, MAX_LEVEL, xpToNext, CONFIG_DEFAULTS, abilitiesFor, ABILITIES, className, profLevel } from '../shared/data.js';
import { combat } from './combat.js';
import { ai } from './ai.js';
import { hearthSys } from './hearths.js';
import { economy } from './economy.js';
import { social } from './social.js';

export const TICK_MS = 50;
const CELL = 32;
const VIEW = 120;
export const INV_SIZE = 36;

export class World {
  constructor(opts = {}) {
    this.seed = opts.seed ?? 7331;
    this.map = createWorld(this.seed);
    this.cfg = { ...CONFIG_DEFAULTS, ...(opts.cfg || {}) };
    this.dev = !!opts.dev;
    this.accounts = opts.accounts; // Map name(lowercase) -> account record (persisted)
    this.state = opts.state || {};
    this.ents = new Map();
    this.grid = new Map();
    this.players = new Map(); // id -> player entity
    this.byName = new Map(); // lower name -> player entity
    this.nextId = 1;
    this.now = Date.now();
    this.tickN = 0;
    this.fxQueue = [];
    this.timers = [];
    this.dayTime = this.state.dayTime ?? 0.35;
    this.weather = 'clear';
    this.weatherUntil = this.now + 5 * 60e3;
    this.initSocial();
    this.initResources();
    this.initCamps();
    this.initHearths();
  }

  // ------------------------------------------------------------ entities
  add(e) {
    e.id = this.nextId++;
    e.v = 1;
    e.buffs ||= [];
    e.shields ||= [];
    e.cd ||= {};
    e.r ??= 0;
    this.ents.set(e.id, e);
    this.gridInsert(e);
    return e;
  }
  remove(e) {
    if (!this.ents.has(e.id)) return;
    this.gridRemove(e);
    this.ents.delete(e.id);
    e.removed = true;
  }
  cellKey(x, z) { return (Math.floor(x / CELL) + 1000) * 4096 + (Math.floor(z / CELL) + 1000); }
  gridInsert(e) {
    const k = this.cellKey(e.x, e.z);
    e.cell = k;
    let s = this.grid.get(k);
    if (!s) this.grid.set(k, (s = new Set()));
    s.add(e);
  }
  gridRemove(e) {
    const s = this.grid.get(e.cell);
    if (s) { s.delete(e); if (!s.size) this.grid.delete(e.cell); }
  }
  moveEnt(e, x, z) {
    const H = this.map.height;
    void H;
    e.x = Math.max(-795, Math.min(795, x));
    e.z = Math.max(-795, Math.min(795, z));
    const k = this.cellKey(e.x, e.z);
    if (k !== e.cell) { this.gridRemove(e); this.gridInsert(e); }
  }
  // iterate entities within radius
  near(x, z, r, fn) {
    const c0x = Math.floor((x - r) / CELL), c1x = Math.floor((x + r) / CELL);
    const c0z = Math.floor((z - r) / CELL), c1z = Math.floor((z + r) / CELL);
    const r2 = r * r;
    for (let cx = c0x; cx <= c1x; cx++) for (let cz = c0z; cz <= c1z; cz++) {
      const s = this.grid.get((cx + 1000) * 4096 + (cz + 1000));
      if (!s) continue;
      for (const e of s) {
        const dx = e.x - x, dz = e.z - z;
        if (dx * dx + dz * dz <= r2) fn(e);
      }
    }
  }
  nearList(x, z, r, pred) {
    const out = [];
    this.near(x, z, r, e => { if (!pred || pred(e)) out.push(e); });
    return out;
  }
  dist(a, b) { return Math.hypot(a.x - b.x, a.z - b.z); }
  radius(e) { return e.rad ?? 0.6; }
  touch(e) { e.v++; }

  // ------------------------------------------------------------ messaging
  send(p, msg) {
    if (p.ws && p.ws.readyState === 1) {
      try { p.ws.send(JSON.stringify(msg)); } catch { /* ignore */ }
    }
  }
  toast(p, text, kind = 'info') { this.send(p, { t: 'toast', text, kind }); }
  err(p, text) { this.toast(p, text, 'err'); }
  broadcast(msg) { for (const p of this.players.values()) this.send(p, msg); }
  announce(text, kind = 'event') {
    this.broadcast({ t: 'announce', text, kind });
    this.broadcast({ t: 'chat', ch: 'sys', msg: text });
  }
  fx(e, ev) { ev.x = e.x; ev.z = e.z; this.fxQueue.push(ev); }
  later(ms, fn) { this.timers.push({ at: this.now + ms, fn }); }

  // ------------------------------------------------------------ players
  defaultChar(name, arch, sec, color) {
    const L = this.map.landing;
    return {
      name, arch, sec, color, lvl: 1, xp: 0, debt: 0, gold: 60,
      x: L.x + (Math.random() - 0.5) * 8, z: L.z + 12 + (Math.random() - 0.5) * 8, hp: null, mp: null,
      inv: Array(INV_SIZE).fill(null),
      eq: { weapon: null, head: null, chest: null, legs: null, hands: null, feet: null },
      prof: { gather: 0, process: 0, craft: 0 },
      quests: [], tut: 0, citizen: null, infamy: 0, homestead: null, guild: null, bind: 'landing',
      stats: { kills: 0, deaths: 0, pk: 0, caravans: 0 }, created: Date.now(), mounted: false,
    };
  }

  playerJoin(acct, ws) {
    const c = acct.char;
    const p = this.add({
      kind: 'p', acct, c, ws, name: c.name, x: c.x, z: c.z, faction: 'player',
      lvl: c.lvl, known: new Map(), target: null, engaged: false, flagUntil: 0, lastMv: this.now,
      lastAttack: 0, combatUntil: 0, rad: 0.6, dirty: true, lastMeSent: 0, pets: [], partyId: null, msgCount: 0, msgWindow: this.now,
    });
    this.players.set(p.id, p);
    this.byName.set(c.name.toLowerCase(), p);
    // first gear for new characters
    if (!c.eq.weapon && c.lvl === 1 && !c.gotStarter) {
      c.gotStarter = true;
      const wtype = ARCHETYPES[c.arch].weapon;
      c.eq.weapon = this.makeItem(`${wtype}_1`, 0);
      const at = c.arch === 'guardian' || c.arch === 'warrior' || c.arch === 'cleric' ? 'plate' : c.arch === 'mage' || c.arch === 'summoner' || c.arch === 'bard' ? 'cloth' : 'leather';
      c.eq.chest = this.makeItem(`${at}_chest_1`, 0);
      this.addItem(p, 'hpot1', 5);
      this.addItem(p, 'mpot1', 3);
      this.addItem(p, 'recall', 1);
    }
    this.calcStats(p);
    p.hp = c.hp ?? p.mhp;
    p.mp = c.mp ?? p.mmp;
    if (p.hp <= 0) { p.hp = Math.round(p.mhp * 0.5); }
    p.mounted = false;
    this.send(p, {
      t: 'welcome', id: p.id, seed: this.seed, dev: this.dev, cfg: this.cfg,
      abilities: abilitiesFor(c.arch),
    });
    this.sendWorldState(p);
    this.sendHomesteads(p);
    this.onLoginSocial(p);
    this.questLogin(p);
    this.broadcast({ t: 'chat', ch: 'sys', msg: `${c.name} the ${className(c.arch, c.sec)} has entered the Riftlands.` });
    return p;
  }

  playerLeave(p) {
    this.saveChar(p);
    this.onLogoutSocial(p);
    this.onLogoutEconomy(p);
    for (const pet of p.pets) this.remove(pet);
    this.players.delete(p.id);
    this.byName.delete(p.name.toLowerCase());
    this.remove(p);
    this.broadcast({ t: 'chat', ch: 'sys', msg: `${p.name} has left the Riftlands.` });
  }

  saveChar(p) {
    const c = p.c;
    c.x = p.x; c.z = p.z; c.hp = p.dead ? Math.round(p.mhp * 0.5) : Math.round(p.hp); c.mp = Math.round(p.mp); c.lvl = p.lvl;
    if (p.dead) { const r = this.respawnPoint(p, 'nearest'); c.x = r.x; c.z = r.z; }
  }

  // ------------------------------------------------------------ items
  makeItem(id, q = 0) {
    const d = ITEMS[id];
    if (!d) return null;
    if (d.type !== 'gear') return { id, n: 1 };
    const mul = RARITY[q].mul;
    const s = {};
    for (const [k, v] of Object.entries(d.base)) s[k] = Math.max(1, Math.round(v * mul * (0.92 + Math.random() * 0.16)));
    return { id, n: 1, q, s };
  }
  rollRarity(bonus = 0) {
    const r = Math.random() - bonus;
    if (r < 0.01) return 4;
    if (r < 0.05) return 3;
    if (r < 0.17) return 2;
    if (r < 0.45) return 1;
    return 0;
  }
  // returns leftover count
  addItem(p, id, n = 1, inst = null) {
    const d = ITEMS[id];
    if (!d) return n;
    const inv = p.c.inv;
    if (inst || d.type === 'gear') {
      const it = inst || this.makeItem(id, 0);
      const i = inv.indexOf(null);
      if (i < 0) return 1;
      inv[i] = it;
      p.dirty = true;
      return 0;
    }
    const max = d.stack || 1;
    for (let i = 0; i < inv.length && n > 0; i++) {
      const s = inv[i];
      if (s && s.id === id && s.n < max) { const k = Math.min(n, max - s.n); s.n += k; n -= k; }
    }
    for (let i = 0; i < inv.length && n > 0; i++) {
      if (!inv[i]) { const k = Math.min(n, max); inv[i] = { id, n: k }; n -= k; }
    }
    p.dirty = true;
    return n;
  }
  giveItem(p, id, n = 1, inst = null, quiet = false) {
    const left = this.addItem(p, id, n, inst);
    const got = n - left;
    if (got > 0 && !quiet) this.send(p, { t: 'loot', id, n: got, q: inst?.q ?? 0 });
    if (left > 0) {
      // overflow into a loot sack at the player's feet
      this.spawnLoot(p.x, p.z, [inst || { id, n: left }], p.name);
      this.err(p, 'Your bags are full! Items dropped at your feet.');
    }
    return got;
  }
  countItem(p, id) { return p.c.inv.reduce((s, it) => s + (it && it.id === id ? it.n : 0), 0); }
  freeSlots(p) { return p.c.inv.filter(x => !x).length; }
  removeItem(p, id, n) {
    if (this.countItem(p, id) < n) return false;
    const inv = p.c.inv;
    for (let i = inv.length - 1; i >= 0 && n > 0; i--) {
      const s = inv[i];
      if (s && s.id === id) { const k = Math.min(n, s.n); s.n -= k; n -= k; if (s.n <= 0) inv[i] = null; }
    }
    p.dirty = true;
    return true;
  }

  // ------------------------------------------------------------ stats
  calcStats(p) {
    const c = p.c;
    const A = ARCHETYPES[c.arch];
    const g = { power: 0, armor: 0, hp: 0, mana: 0 };
    let wp = 0;
    for (const [slot, it] of Object.entries(c.eq)) {
      if (!it) continue;
      const d = ITEMS[it.id];
      for (const [k, v] of Object.entries(it.s || {})) {
        if (slot === 'weapon' && k === 'power') {
          const prof = WEAPONS[d.wtype]?.for.includes(c.arch) ? 1 : 0.7;
          wp += v * prof;
        } else g[k] = (g[k] || 0) + v;
      }
    }
    const L = c.lvl;
    const pure = c.arch === c.sec ? 1.08 : 1;
    const oldMhp = p.mhp, oldMmp = p.mmp;
    p.lvl = L;
    p.mhp = Math.round((100 + L * 22) * A.hp + g.hp);
    p.mmp = Math.round((60 + L * 8) * A.mana + g.mana);
    p.basePower = ((6 + L * 2.4) * A.power + wp + g.power) * pure;
    p.baseArmor = (L * 2 + g.armor) * A.armor;
    p.baseCrit = A.crit + (c.sec === 'rogue' ? 0.1 : 0);
    p.range = A.range;
    if (oldMhp && p.hp != null) p.hp = Math.min(p.mhp, p.hp + Math.max(0, p.mhp - oldMhp));
    if (oldMmp && p.mp != null) p.mp = Math.min(p.mmp, p.mp + Math.max(0, p.mmp - oldMmp));
    p.dirty = true;
    this.touch(p);
  }
  buffSum(e, stat) {
    let s = 0;
    for (const b of e.buffs) if (b.stats && b.stats[stat]) s += b.stats[stat];
    return s;
  }
  power(e) {
    let p = e.basePower * (1 + this.buffSum(e, 'powerMul'));
    if (e.kind === 'p') {
      if (e.c.infamy > 0) p *= Math.max(0.55, 1 - e.c.infamy / 250);
      p *= this.hearthPowerBonus(e);
    }
    return p;
  }
  armor(e) { return e.baseArmor * (1 + this.buffSum(e, 'armorMul')); }
  crit(e) { return (e.baseCrit || 0.05) + this.buffSum(e, 'crit'); }
  haste(e) { return this.buffSum(e, 'haste'); }
  speed(e) {
    let base = e.kind === 'p' ? (e.mounted ? 11.5 : 7) : e.spd || 6;
    base *= 1 + this.buffSum(e, 'speedMul');
    let slow = 0;
    for (const b of e.buffs) if (b.slow) slow = Math.max(slow, b.slow);
    return base * (1 - slow);
  }
  isStunned(e) { return e.stunUntil && e.stunUntil > this.now; }
  isRooted(e) { return e.buffs.some(b => b.slow >= 0.85); }

  gainXp(p, amount, src = '') {
    if (p.lvl >= MAX_LEVEL) return;
    const c = p.c;
    let a = Math.round(amount * this.xpBonus(p));
    if (c.debt > 0) {
      const pay = Math.min(c.debt, Math.ceil(a / 2));
      c.debt -= pay;
      a -= pay;
    }
    c.xp += a;
    if (a > 0) this.send(p, { t: 'xp', n: a, src });
    while (c.xp >= xpToNext(c.lvl) && c.lvl < MAX_LEVEL) {
      c.xp -= xpToNext(c.lvl);
      c.lvl++;
      this.calcStats(p);
      p.hp = p.mhp; p.mp = p.mmp;
      this.fx(p, { k: 'lvl', id: p.id });
      this.toast(p, `You have reached level ${c.lvl}!`, 'good');
      const newAb = abilitiesFor(c.arch).filter(id => ABILITIES[id].lvl === c.lvl);
      for (const id of newAb) this.toast(p, `New ability learned: ${ABILITIES[id].name}`, 'good');
      if (c.lvl === 10) this.toast(p, 'You may now declare sieges and trade caravans of greater value.', 'info');
    }
    if (c.lvl >= MAX_LEVEL) c.xp = 0;
    p.dirty = true;
  }
  gainProf(p, skill, amount) {
    const c = p.c;
    const mul = this.profBonus(p);
    const before = profLevel(c.prof[skill]);
    c.prof[skill] += Math.round(amount * mul);
    const after = profLevel(c.prof[skill]);
    if (after > before) this.toast(p, `${skill[0].toUpperCase() + skill.slice(1)} skill increased to ${after}!`, 'good');
    p.dirty = true;
  }

  // ------------------------------------------------------------ input
  handle(p, m) {
    if (!m || typeof m.t !== 'string') return;
    // simple rate limiting
    if (this.now - p.msgWindow > 1000) { p.msgWindow = this.now; p.msgCount = 0; }
    if (++p.msgCount > 60) return;
    switch (m.t) {
      case 'mv': return this.onMove(p, m);
      case 'tgt': p.target = this.ents.has(m.id) ? m.id : null; if (!p.target) p.engaged = false; return;
      case 'attack': return this.onAttackCmd(p, m);
      case 'ab': return this.useAbility(p, m.ab, m.tgt);
      case 'dodge': return this.dodge(p, m);
      case 'mount': return this.toggleMount(p);
      case 'interact': return this.interact(p, m.id);
      case 'use': return this.useItem(p, m.slot | 0);
      case 'equip': return this.equip(p, m.slot | 0);
      case 'unequip': return this.unequip(p, m.slot);
      case 'destroy': { const it = p.c.inv[m.slot | 0]; if (it) { p.c.inv[m.slot | 0] = null; p.dirty = true; } return; }
      case 'swap': { const inv = p.c.inv; const a = m.a | 0, b = m.b | 0; if (a >= 0 && b >= 0 && a < INV_SIZE && b < INV_SIZE) { [inv[a], inv[b]] = [inv[b], inv[a]]; p.dirty = true; } return; }
      case 'respawn': return this.respawn(p, m.where);
      case 'chat': return this.chat(p, String(m.msg || '').slice(0, 240));
      case 'craft': return this.craft(p, m.r, Math.max(1, Math.min(50, m.n | 0 || 1)), m.at);
      case 'buy': return this.vendorBuy(p, m.id, Math.max(1, Math.min(99, m.n | 0 || 1)));
      case 'sell': return this.vendorSell(p, m.slot | 0, m.n | 0);
      case 'mkt': return this.marketAction(p, m);
      case 'hearth': return this.hearthAction(p, m);
      case 'caravan': return this.launchCaravan(p, m);
      case 'home': return this.homesteadAction(p, m);
      case 'party': return this.partyAction(p, m);
      case 'guild': return this.guildAction(p, m);
      case 'quest': return this.questAction(p, m);
      case 'cancel': this.cancelChannel(p, true); if (p.cast) { p.cast = null; this.fx(p, { k: 'castend', id: p.id }); } return;
      case 'invite_reply': return this.inviteReply(p, m);
    }
  }

  onMove(p, m) {
    if (p.dead) return;
    if (m.ps != null && (p.posSeq || 0) !== (m.ps | 0)) return; // stale: client hasn't seen our last forced position
    const x = +m.x, z = +m.z;
    if (!Number.isFinite(x) || !Number.isFinite(z)) return;
    const dt = Math.max(0.03, (this.now - p.lastMv) / 1000);
    const d = Math.hypot(x - p.x, z - p.z);
    const allowed = this.speed(p) * Math.min(dt, 1) * 1.4 + 1.2;
    if (this.isStunned(p) || this.isRooted(p)) {
      if (d > 0.3) this.send(p, { t: 'pos', x: p.x, z: p.z });
      return;
    }
    p.lastMv = this.now;
    if (Number.isFinite(+m.r)) p.r = +m.r;
    if (d < 0.001) return;
    if (d > allowed) {
      // too fast: accept a clamped move and correct the client
      const k = allowed / d;
      this.moveEnt(p, p.x + (x - p.x) * k, p.z + (z - p.z) * k);
      this.send(p, { t: 'pos', x: p.x, z: p.z });
    } else {
      this.moveEnt(p, x, z);
    }
    if (d > 0.15) {
      if (p.cast) { p.cast = null; this.fx(p, { k: 'castend', id: p.id }); }
      this.cancelChannel(p, false);
    }
    this.onPlayerMoved(p);
  }

  toggleMount(p) {
    if (p.dead) return;
    if (p.mounted) { p.mounted = false; this.touch(p); return; }
    if (this.now < p.combatUntil) return this.err(p, 'You cannot mount while in combat.');
    if (p.cast || p.channel) return;
    this.startChannel(p, 'mount', 1.5, () => { p.mounted = true; this.touch(p); });
  }
  dismount(p) { if (p.mounted) { p.mounted = false; this.touch(p); } }

  // channels: gathering, recall, mounting. Interrupted by moving/damage.
  startChannel(p, kind, secs, done, label) {
    p.channel = { kind, end: this.now + secs * 1000, done, secs };
    this.send(p, { t: 'chan', kind, secs, label: label || kind });
    this.fx(p, { k: 'chan', id: p.id, kind });
  }
  cancelChannel(p, notify) {
    if (!p.channel) return;
    p.channel = null;
    this.send(p, { t: 'chan', kind: null });
    this.fx(p, { k: 'chanend', id: p.id });
    if (notify) this.err(p, 'Interrupted.');
  }

  // ------------------------------------------------------------ tick
  tick() {
    const now = Date.now();
    const dt = Math.min(0.25, (now - this.now) / 1000);
    this.now = now;
    this.tickN++;
    this.dayTime = (this.dayTime + dt / this.cfg.dayLength) % 1;
    if (now > this.weatherUntil) {
      const r = Math.random();
      this.weather = r < 0.6 ? 'clear' : r < 0.85 ? 'rain' : 'fog';
      this.weatherUntil = now + (6 + Math.random() * 8) * 60e3;
    }
    // timers
    if (this.timers.length) {
      const due = this.timers.filter(t => t.at <= now);
      if (due.length) {
        this.timers = this.timers.filter(t => t.at > now);
        for (const t of due) { try { t.fn(); } catch (e) { console.error('timer', e); } }
      }
    }
    for (const p of this.players.values()) this.updatePlayer(p, dt);
    this.updateMobs(dt);
    this.updateCaravans(dt);
    this.updateEffects(dt);
    if (this.tickN % 20 === 0) { this.hearthTick(); this.updateResources(); this.updateLoot(); }
    if (this.tickN % 2 === 0) this.sendSnapshots();
    if (this.tickN % 40 === 0) for (const p of this.players.values()) this.sendWorldState(p);
    this.fxQueue.length = 0;
  }

  updatePlayer(p, dt) {
    if (p.dead) return;
    // regen
    const inCombat = this.now < p.combatUntil;
    const hpR = inCombat ? 0.004 : 0.03;
    const mpR = inCombat ? 0.02 : 0.05;
    if (p.hp < p.mhp) p.hp = Math.min(p.mhp, p.hp + p.mhp * hpR * dt);
    if (p.mp < p.mmp) p.mp = Math.min(p.mmp, p.mp + p.mmp * mpR * dt);
    this.tickBuffs(p, dt);
    if (p.dead) return;
    // casting
    if (p.cast && this.now >= p.cast.end) {
      const c = p.cast;
      p.cast = null;
      this.finishCast(p, c);
    }
    // channels
    if (p.channel && this.now >= p.channel.end) {
      const ch = p.channel;
      p.channel = null;
      this.send(p, { t: 'chan', kind: null });
      this.fx(p, { k: 'chanend', id: p.id });
      ch.done();
    }
    // combat flag expiry
    if (p.flag === 'combat' && this.now > p.flagUntil) { p.flag = null; p.dirty = true; this.touch(p); this.toast(p, 'You are no longer flagged for combat.'); }
    this.autoAttack(p);
    // safe zone check etc.
    if (p.dirty && this.now - p.lastMeSent > 200) this.sendMe(p);
  }

  // ------------------------------------------------------------ snapshots
  entDef(e, viewer) {
    switch (e.kind) {
      case 'p': return {
        k: 'p', n: e.name, l: e.lvl, a: e.c.arch, s: e.c.sec, c: e.c.color, g: e.c.guild || null,
        f: this.flagOf(e), w: e.c.eq.weapon ? ITEMS[e.c.eq.weapon.id].wtype : null,
        at: e.c.eq.chest ? ITEMS[e.c.eq.chest.id].atype : null, ht: !!e.c.eq.head, tr: e.c.eq.chest ? ITEMS[e.c.eq.chest.id].tier : 0,
        mt: e.mounted ? 1 : 0, cz: e.c.citizen, my: this.isMayor(e) ? 1 : 0, sd: this.siegeSide(e),
        pt: viewer && viewer.partyId && viewer.partyId === e.partyId ? 1 : 0, rad: e.rad,
      };
      case 'm': return { k: 'm', n: e.name, l: e.lvl, mt: e.mt, e: e.elite ? 1 : 0, b: e.boss ? 1 : 0, fa: e.faction, o: e.owner || null, col: e.col, sc: e.scale || 1, ht: e.hearth || null, rad: e.rad };
      case 'r': return { k: 'r', rk: e.rk, t: e.tier, it: e.item, av: e.avail ? 1 : 0, x: e.x, z: e.z };
      case 'l': return { k: 'l', n: e.name, own: e.owner || null };
      case 'c': return { k: 'c', n: e.name, o: e.ownerName, rad: e.rad };
      case 'hs': return { k: 'hs', h: e.hearth, n: e.name, st: e.stage, rad: e.rad };
    }
    return { k: e.kind };
  }
  flagOf(p) {
    if (p.c.infamy > 0) return 'outlaw';
    if (p.flag === 'combat') return 'combat';
    return 'peace';
  }

  sendSnapshots() {
    for (const p of this.players.values()) {
      if (!p.ws || p.ws.readyState !== 1) continue;
      const ents = [];
      const defs = {};
      const seen = new Set();
      this.near(p.x, p.z, VIEW, e => {
        if (e.kind === 'r' && this.dist(e, p) > 90) return;
        seen.add(e.id);
        const kv = p.known.get(e.id);
        if (kv !== e.v) { defs[e.id] = this.entDef(e, p); p.known.set(e.id, e.v); }
        if (e.kind === 'r') return; // static
        let fl = 0;
        if (e.dead) fl |= 1;
        if (e.cast) fl |= 2;
        if (this.isStunned(e)) fl |= 4;
        if (e.kind === 'p' ? this.now < e.combatUntil : !!e.tgtId) fl |= 8;
        if (e.channel) fl |= 16;
        ents.push([e.id, Math.round(e.x * 10) / 10, Math.round(e.z * 10) / 10, Math.round(e.r * 100) / 100, Math.round(e.hp ?? 0), Math.round(e.mhp ?? 0), fl, e.tgtId || e.target || 0]);
      });
      const gone = [];
      for (const id of p.known.keys()) if (!seen.has(id)) { gone.push(id); p.known.delete(id); }
      const fx = this.fxQueue.filter(f => Math.abs(f.x - p.x) < VIEW && Math.abs(f.z - p.z) < VIEW);
      const shield = p.shields.reduce((s, x) => s + x.amt, 0);
      const me = [Math.round(p.hp), p.mhp, Math.round(p.mp), p.mmp, Math.round(shield),
        p.buffs.filter(b => b.id).map(b => [b.id, Math.max(0, Math.round((b.until - this.now) / 100) / 10), b.debuff ? 1 : 0]),
        p.cast ? [p.cast.ab, Math.round((p.cast.end - this.now))] : null, +this.speed(p).toFixed(2), this.isStunned(p) || this.isRooted(p) ? 1 : 0];
      const party = p.partyId && this.parties.get(p.partyId);
      const pm = party ? party.members.filter(n => n !== p.c.name).map(n => { const o = this.byName.get(n.toLowerCase()); return o ? [o.id, n, Math.round(o.hp), o.mhp, Math.round(o.mp), o.mmp, o.lvl, o.c.arch, o.dead ? 1 : 0, Math.round(o.x), Math.round(o.z)] : [0, n, 0, 1, 0, 1, 0, '', 1, 0, 0]; }) : null;
      this.send(p, { t: 's', e: ents, d: defs, g: gone, fx, me, pm });
    }
  }

  sendMe(p) {
    p.dirty = false;
    p.lastMeSent = this.now;
    const c = p.c;
    this.send(p, {
      t: 'me', name: c.name, arch: c.arch, sec: c.sec, cls: className(c.arch, c.sec), lvl: c.lvl, xp: c.xp, xpn: xpToNext(c.lvl), debt: c.debt,
      gold: c.gold, inv: c.inv, eq: c.eq, prof: c.prof, quests: c.quests, tut: c.tut, citizen: c.citizen, infamy: c.infamy,
      flag: this.flagOf(p), guild: c.guild, homestead: c.homestead, bind: c.bind, mounted: p.mounted,
      stats: { power: Math.round(this.power(p)), armor: Math.round(this.armor(p)), crit: Math.round(this.crit(p) * 100), mhp: p.mhp, mmp: p.mmp, speed: +this.speed(p).toFixed(1) },
      party: this.partyInfo(p), kills: c.stats,
    });
  }
}

Object.assign(World.prototype, combat, ai, hearthSys, economy, social);
