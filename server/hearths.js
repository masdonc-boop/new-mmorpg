// Hearths: the living settlements that grow from player activity.
import { STAGES, STAGE_XP, HEARTH_TYPES, PROJECTS, ARCHETYPES, className, processTierAt, craftTierAt, vendorStock, ITEMS, VENDOR_MARKUP } from '../shared/data.js';
import { TOWN_RADIUS } from '../shared/world.js';

const SIEGE_ZONE = 130;

export const hearthSys = {
  initHearths() {
    const saved = this.state.hearths || {};
    this.hearths = this.map.hearths.map(h => {
      const s = saved[h.id] || {};
      return {
        id: h.id, name: h.name, type: h.type, x: h.x, z: h.z, h: h.h, idx: h.idx, neighbors: h.neighbors, hollow: h.hollow, lair: h.lair,
        xp: s.xp || 0, stage: s.stage || 0, treasury: s.treasury || 0, tax: s.tax ?? 5, mayor: s.mayor || null,
        citizens: s.citizens || [], projects: s.projects || {}, building: s.building || null,
        devotion: s.devotion || {}, kills: s.kills || {}, bids: s.bids || {}, votes: s.votes || {}, candidates: s.candidates || [],
        termEnd: s.termEnd || 0, siegeImmune: s.siegeImmune || 0, lastActivity: this.now, market: s.market || [],
        history: s.history || [], peak: s.peak || 0,
        cap: 6, vassalOf: null, siege: null, warband: null, nextWarband: 0, hsEnt: null, guards: [], content: {},
      };
    });
    this.landingMarket = this.state.landingMarket || [];
    this.computeVassals();
    for (const h of this.hearths) this.syncStageContent(h);
  },
  hearthById(id) { return this.hearths.find(h => h.id === id) || null; },
  settlementOf(id) { return id === 'landing' ? this.landingInfo() : this.hearthById(id); },
  landingInfo() {
    const L = this.map.landing;
    return { id: 'landing', name: L.name, x: L.x, z: L.z, stage: 2, landing: true, type: null, tax: 0, projects: {}, market: this.landingMarket };
  },
  // settlement whose town the player is standing in
  settlementAt(p, pad = 22) {
    const L = this.map.landing;
    if (Math.hypot(p.x - L.x, p.z - L.z) < TOWN_RADIUS + pad) return this.landingInfo();
    for (const h of this.hearths) if (Math.hypot(p.x - h.x, p.z - h.z) < TOWN_RADIUS + pad) return h;
    return null;
  },

  // ------------------------------------------------------------ growth
  addHearthXp(h, amt, p, noTithe = false) {
    if (!h || amt <= 0) return;
    if (h.siege && h.siege.state === 'battle') return;
    amt *= this.cfg.hearthXpMul || 1;
    if (p && p.c.citizen === h.id) amt *= 1.25;
    if (h.vassalOf && !noTithe) this.addHearthXp(this.hearthById(h.vassalOf), amt * 0.1, null, true);
    const maxXp = h.cap < 6 ? STAGE_XP[h.cap + 1] - 1 : Infinity;
    h.xp = Math.min(maxXp, h.xp + amt);
    h.lastActivity = this.now;
    this.checkStage(h);
  },
  checkStage(h) {
    let s = 0;
    for (let i = 0; i < STAGE_XP.length; i++) if (h.xp >= STAGE_XP[i]) s = i;
    s = Math.min(s, h.cap);
    if (s > h.stage) {
      for (let k = h.stage + 1; k <= s; k++) {
        h.stage = k;
        this.announce(`${h.name} has grown into a ${STAGES[k]}! (${HEARTH_TYPES[h.type].name} hearth)`, 'good');
        h.history.unshift({ t: this.now, e: `Advanced to ${STAGES[k]}` });
        if (k === 3 && !h.termEnd) h.termEnd = this.now + this.cfg.termMinutes * 60e3;
      }
      h.peak = Math.max(h.peak, h.stage);
      h.history = h.history.slice(0, 12);
      this.computeVassals();
      this.syncStageContent(h);
      this.broadcastWorld();
    }
  },
  setStage(h, s, xp) {
    h.stage = s;
    h.xp = xp;
    this.computeVassals();
    this.syncStageContent(h);
    this.broadcastWorld();
  },
  computeVassals() {
    for (const h of this.hearths) { h.cap = 6; h.vassalOf = null; }
    const sorted = [...this.hearths].sort((a, b) => b.stage - a.stage);
    for (const p of sorted) {
      if (p.stage < 3) continue;
      for (const nid of p.neighbors) {
        const n = this.hearthById(nid);
        if (n.stage < p.stage && (!n.vassalOf || this.hearthById(n.vassalOf).stage < p.stage)) {
          n.cap = Math.min(n.cap, p.stage - 1);
          n.vassalOf = p.id;
        }
      }
    }
  },

  // spawn/despawn everything that depends on stage: hearthstone, wardens, hollow, wyrm lair
  syncStageContent(h) {
    if (h.stage >= 1 && !h.hsEnt) {
      h.hsEnt = this.add({ kind: 'hs', hearth: h.id, name: `${h.name} Hearthstone`, x: h.x, z: h.z, faction: 'hearth', rad: 2.6, hp: 1, mhp: 1, baseArmor: 0, basePower: 0, stage: h.stage });
    }
    if (h.hsEnt) {
      if (h.stage < 1) { this.remove(h.hsEnt); h.hsEnt = null; }
      else {
        const mhp = Math.round(2500 * h.stage * (h.projects.walls ? 1.6 : 1));
        if (h.hsEnt.mhp !== mhp) { h.hsEnt.mhp = mhp; h.hsEnt.hp = mhp; }
        h.hsEnt.baseArmor = 30 * h.stage;
        h.hsEnt.stage = h.stage;
        h.hsEnt.dead = false;
        this.touch(h.hsEnt);
      }
    }
    this.ensureGuards(h);
    const lvl = this.map.levelAt(h.x, h.z);
    if (h.stage >= 3 && !h.content.hollow) {
      h.content.hollow = this.addCamp({ id: h.id + '-hollow', x: h.hollow.x, z: h.hollow.z, lvl: Math.min(25, lvl + 3), mobs: ['hollowguard', 'hollowguard', 'hollowguard', 'tyrant'], biome: 'rock', hearth: h.id, dynamic: true });
      this.announce(`A Hollow has opened near ${h.name}. Its Tyrant guards a cache of Rift Shards.`);
    } else if (h.stage < 3 && h.content.hollow) { this.removeCamp(h.content.hollow); h.content.hollow = null; }
    if (h.stage >= 5 && !h.content.lair) {
      h.content.lair = this.addCamp({ id: h.id + '-lair', x: h.lair.x, z: h.lair.z, lvl: Math.min(25, lvl + 6), mobs: ['wyrm'], biome: 'rock', hearth: h.id, dynamic: true });
      this.announce(`The prosperity of ${h.name} has drawn an Emberwyrm to its territory!`, 'warn');
    } else if (h.stage < 5 && h.content.lair) { this.removeCamp(h.content.lair); h.content.lair = null; }
  },
  guardCount(h) {
    if (h.stage < 1) return 0;
    let n = 1 + h.stage + (h.projects.barracks ? 3 : 0);
    if (h.siege && h.siege.state === 'battle') n += 4;
    return Math.min(14, n);
  },
  ensureGuards(h) {
    h.guards = h.guards.filter(g => !g.removed && !g.dead);
    const want = this.guardCount(h);
    while (h.guards.length > want) { const g = h.guards.pop(); this.mobs.delete(g); this.remove(g); }
    const lvl = Math.min(25, this.map.levelAt(h.x, h.z) + 4 + h.stage);
    while (h.guards.length < want) {
      const i = h.guards.length;
      const a = (i / Math.max(1, want)) * Math.PI * 2 + h.idx;
      const r = i % 2 ? 14 : 26;
      const g = this.spawnMob('guard', lvl, h.x + Math.cos(a) * r, h.z + Math.sin(a) * r, { hearth: h.id, hearthRef: h, name: `${h.name} Warden` });
      g.home = { x: g.x, z: g.z };
      g.col = parseInt(HEARTH_TYPES[h.type].color.slice(1), 16);
      h.guards.push(g);
    }
  },

  // ------------------------------------------------------------ bonuses
  xpBonus(p) {
    let b = 1;
    const h = p.c.citizen && this.hearthById(p.c.citizen);
    if (h) {
      if (h.type === 'sanctum') b += 0.1;
      if (h.projects.shrine && p.zone === h.id) b += 0.05;
    }
    return b;
  },
  profBonus(p) {
    const h = p.c.citizen && this.hearthById(p.c.citizen);
    return h && h.type === 'athenaeum' ? 1.15 : 1;
  },
  hearthPowerBonus(p) {
    const h = p.c.citizen && this.hearthById(p.c.citizen);
    if (!h || p.zone !== h.id) return 1;
    let b = 1;
    if (h.projects.shrine) b += 0.05;
    if (h.stage >= 6) b += 0.05;
    return b;
  },
  isMayor(p) { return this.hearths.some(h => h.mayor === p.name); },

  onPlayerMoved(p) {
    const hz = this.map.nearestHearth(p.x, p.z);
    if (hz && p.zone !== hz.id) {
      p.zone = hz.id;
      const h = this.hearthById(hz.id);
      this.send(p, { t: 'zone', id: h.id, name: h.name, stage: STAGES[h.stage], type: h.type, lvl: this.map.levelAt(p.x, p.z) });
      p.dirty = true;
    }
    const s = this.settlementAt(p, 0);
    const sid = s ? s.id : null;
    if (sid !== p.town) {
      p.town = sid;
      if (s && !s.landing) this.questEvent(p, 'visit', { h: s.id });
      this.send(p, { t: 'town', id: sid });
    }
  },

  // ------------------------------------------------------------ periodic
  hearthTick() {
    this.computeVassals();
    for (const h of this.hearths) {
      // gentle decay of progress within the current stage (never loses a stage)
      if (this.now - h.lastActivity > 5 * 60e3 && this.tickN % 1200 === 0) {
        const floor = STAGE_XP[h.stage];
        h.xp = Math.max(floor, h.xp - (h.xp - floor) * 0.02);
      }
      if (h.xp > (h.cap < 6 ? STAGE_XP[h.cap + 1] - 1 : Infinity)) h.xp = STAGE_XP[h.cap + 1] - 1;
      this.checkStage(h);
      if (h.stage >= 3 && h.termEnd && this.now > h.termEnd) this.runElection(h);
      if (h.building && this.now >= h.building.until) {
        h.projects[h.building.id] = true;
        this.announce(`${h.name} has completed construction of the ${PROJECTS[h.building.id].name}!`, 'good');
        h.building = null;
        this.syncStageContent(h);
      }
      if (h.hsEnt && !h.hsEnt.dead && h.hsEnt.hp < h.hsEnt.mhp && this.now - (h.hsEnt.lastHit || 0) > 20000 && !(h.siege && h.siege.state === 'battle')) {
        h.hsEnt.hp = Math.min(h.hsEnt.mhp, h.hsEnt.hp + h.hsEnt.mhp * 0.02);
      }
      this.siegeTick(h);
      this.warbandTick(h);
    }
  },

  // ------------------------------------------------------------ governance
  runElection(h) {
    const method = HEARTH_TYPES[h.type].election;
    let winner = null;
    const isCit = n => h.citizens.includes(n);
    if (method === 'devotion' || method === 'kills') {
      const tbl = method === 'devotion' ? h.devotion : h.kills;
      let best = 0;
      for (const [n, v] of Object.entries(tbl)) if (isCit(n) && v > best) { best = v; winner = n; }
    } else if (method === 'bid') {
      let best = 0;
      for (const [n, v] of Object.entries(h.bids)) if (v > best && isCit(n)) { best = v; winner = n; }
      for (const [n, v] of Object.entries(h.bids)) {
        if (n === winner) h.treasury += v;
        else this.creditGold(n, v, `Your bid for mayor of ${h.name} was refunded.`);
      }
    } else if (method === 'vote') {
      const tally = {};
      for (const [voter, cand] of Object.entries(h.votes)) if (isCit(voter) && h.candidates.includes(cand)) tally[cand] = (tally[cand] || 0) + 1;
      let best = 0;
      for (const [n, v] of Object.entries(tally)) if (v > best) { best = v; winner = n; }
      if (!winner && h.candidates.length) winner = h.candidates.find(isCit) || null;
    }
    const old = h.mayor;
    h.mayor = winner;
    h.devotion = {}; h.kills = {}; h.bids = {}; h.votes = {}; h.candidates = [];
    h.termEnd = this.now + this.cfg.termMinutes * 60e3;
    if (winner) {
      this.announce(`${winner} has been named Mayor of ${h.name}!`, 'good');
      h.history.unshift({ t: this.now, e: `${winner} became mayor` });
    } else if (old) this.announce(`${h.name} has no mayor this term.`);
    for (const n of [old, winner]) { const p = n && this.byName.get(n.toLowerCase()); if (p) this.touch(p); }
  },
  creditGold(name, amt, msg) {
    const p = this.byName.get(name.toLowerCase());
    if (p) { p.c.gold += amt; p.dirty = true; if (msg) this.toast(p, msg); return; }
    const acct = this.accounts.get(name.toLowerCase());
    if (acct?.char) acct.char.gold += amt;
  },

  hearthAction(p, m) {
    const a = m.a;
    if (a === 'info') return this.sendHearthInfo(p, m.h);
    const s = this.settlementAt(p);
    if (!s) return this.err(p, 'You must be in a settlement to do that.');
    const h = s.landing ? null : s;
    const c = p.c;
    switch (a) {
      case 'bind':
        if (!h || h.stage < 1) { c.bind = 'landing'; this.toast(p, "You are now bound to the Wayfarer's Landing."); }
        else { c.bind = h.id; this.toast(p, `You are now bound to ${h.name}. You may respawn here.`, 'good'); }
        p.dirty = true; break;
      case 'citizen': {
        if (!h || h.stage < 2) return this.err(p, 'Citizenship requires a Hamlet (stage 2) or greater.');
        if (c.citizen === h.id) return this.err(p, 'You are already a citizen here.');
        if (c.infamy > 0) return this.err(p, 'Outlaws cannot become citizens.');
        const fee = 40 * h.stage;
        if (c.gold < fee) return this.err(p, `Citizenship costs ${fee} gold.`);
        if (c.citizen) this.leaveCitizenship(p);
        c.gold -= fee; h.treasury += fee;
        c.citizen = h.id; c.bind = h.id;
        h.citizens.push(c.name);
        this.toast(p, `You are now a citizen of ${h.name}! ${HEARTH_TYPES[h.type].desc}`, 'good');
        this.touch(p); p.dirty = true; break;
      }
      case 'leave':
        if (!c.citizen) return;
        this.leaveCitizenship(p);
        this.toast(p, 'You have renounced your citizenship.');
        break;
      case 'run': {
        if (!h || h.stage < 3) return this.err(p, 'Only Villages (stage 3+) elect mayors.');
        if (c.citizen !== h.id) return this.err(p, 'Only citizens may stand for mayor.');
        if (!h.candidates.includes(c.name)) h.candidates.push(c.name);
        this.toast(p, `You are standing for mayor of ${h.name}.`, 'good'); break;
      }
      case 'vote': {
        if (!h || c.citizen !== h.id) return this.err(p, 'Only citizens may vote.');
        if (!h.candidates.includes(m.cand)) return this.err(p, 'No such candidate.');
        h.votes[c.name] = m.cand;
        this.toast(p, `You voted for ${m.cand}.`); break;
      }
      case 'bid': {
        if (!h || h.type !== 'market' || h.stage < 3) return this.err(p, 'Bidding happens only in Market hearths of stage 3+.');
        if (c.citizen !== h.id) return this.err(p, 'Only citizens may bid.');
        const amt = Math.floor(+m.amt);
        if (!(amt > 0) || c.gold < amt) return this.err(p, 'Invalid bid.');
        c.gold -= amt; h.bids[c.name] = (h.bids[c.name] || 0) + amt;
        p.dirty = true;
        this.toast(p, `Your total bid is now ${h.bids[c.name]} gold.`); break;
      }
      case 'tax': {
        if (!h || h.mayor !== c.name) return this.err(p, 'Only the mayor can set taxes.');
        h.tax = Math.max(0, Math.min(20, Math.round(+m.v)));
        this.announce(`Mayor ${c.name} set the tax rate of ${h.name} to ${h.tax}%.`); break;
      }
      case 'project': {
        if (!h || h.mayor !== c.name) return this.err(p, 'Only the mayor can commission projects.');
        const pr = PROJECTS[m.id];
        if (!pr || h.projects[m.id]) return this.err(p, 'Invalid project.');
        if (h.stage < pr.minStage) return this.err(p, 'The hearth is not developed enough.');
        if (h.building) return this.err(p, 'Another project is already under construction.');
        if (h.treasury < pr.cost) return this.err(p, `The treasury needs ${pr.cost} gold.`);
        h.treasury -= pr.cost;
        h.building = { id: m.id, until: this.now + 120e3 };
        this.announce(`${h.name} begins construction of the ${pr.name}.`); break;
      }
      case 'donate': {
        if (!h) return;
        const amt = Math.floor(+m.amt);
        if (!(amt > 0) || c.gold < amt) return this.err(p, 'Invalid amount.');
        c.gold -= amt; h.treasury += amt; p.dirty = true;
        h.devotion[c.name] = (h.devotion[c.name] || 0) + Math.floor(amt / 50);
        this.toast(p, `You donated ${amt} gold to ${h.name}.`); break;
      }
      case 'deed': {
        if (!h || h.stage < 3) return this.err(p, 'Homestead deeds are sold by Villages (stage 3+).');
        const cost = 1500;
        if (c.gold < cost) return this.err(p, `A deed costs ${cost} gold.`);
        c.gold -= cost; h.treasury += Math.round(cost * 0.3);
        this.giveItem(p, 'deed', 1);
        p.dirty = true; break;
      }
      case 'trainer': {
        if (h && h.stage < 2) return this.err(p, 'This hearth has no trainer yet (stage 2).');
        if (!ARCHETYPES[m.sec] || m.sec === c.sec) return;
        const cost = 20 * c.lvl;
        if (c.gold < cost) return this.err(p, `Retraining costs ${cost} gold.`);
        c.gold -= cost; c.sec = m.sec;
        this.calcStats(p);
        this.toast(p, `You are now a ${className(c.arch, c.sec)}.`, 'good'); break;
      }
      case 'siege_join': {
        const tgt = this.hearthById(m.h);
        if (!tgt || !tgt.siege) return this.err(p, 'There is no siege there.');
        if (Math.hypot(p.x - tgt.x, p.z - tgt.z) > SIEGE_ZONE + 60) return this.err(p, 'You must be near the siege to join.');
        const S = tgt.siege;
        if (S.attackers.has(c.name) || S.defenders.has(c.name)) return this.err(p, 'You have already chosen a side.');
        if (m.side === 'att') { if (c.citizen === tgt.id) return this.err(p, 'You cannot besiege your own hearth.'); S.attackers.add(c.name); }
        else S.defenders.add(c.name);
        this.toast(p, `You joined the ${m.side === 'att' ? 'attackers' : 'defenders'}.`, 'good');
        this.touch(p); break;
      }
      default: return;
    }
    this.sendHearthInfo(p, s.id);
  },
  leaveCitizenship(p) {
    const h = this.hearthById(p.c.citizen);
    if (h) {
      h.citizens = h.citizens.filter(n => n !== p.c.name);
      if (h.mayor === p.c.name) h.mayor = null;
      h.candidates = h.candidates.filter(n => n !== p.c.name);
    }
    if (p.c.bind === p.c.citizen) p.c.bind = 'landing';
    p.c.citizen = null;
    this.touch(p); p.dirty = true;
  },

  hearthSummary(h) {
    return {
      id: h.id, name: h.name, type: h.type, stage: h.stage, xp: Math.floor(h.xp), cap: h.cap, vassalOf: h.vassalOf, mayor: h.mayor,
      citizens: h.citizens.length, treasury: h.treasury, tax: h.tax, projects: Object.keys(h.projects), building: h.building ? { id: h.building.id, left: Math.max(0, h.building.until - this.now) } : null,
      siege: h.siege ? { state: h.siege.state, t: Math.max(0, (h.siege.state === 'warmup' ? h.siege.start : h.siege.end) - this.now), att: h.siege.attackers.size, def: h.siege.defenders.size, by: h.siege.declarer } : null,
      warband: h.warband ? { state: h.warband.state, left: h.warband.left ?? null, t: Math.max(0, (h.warband.at || 0) - this.now) } : null,
      hs: h.hsEnt ? [Math.round(h.hsEnt.hp), h.hsEnt.mhp] : null, lvl: this.map.levelAt(h.x, h.z), immune: Math.max(0, h.siegeImmune - this.now),
    };
  },
  broadcastWorld() { for (const p of this.players.values()) this.sendWorldState(p); },
  sendWorldState(p) {
    if (!this._wsCache || this._wsCache.at !== this.tickN) this._wsCache = { at: this.tickN, h: this.hearths.map(h => this.hearthSummary(h)) };
    const outlaws = [];
    const ph = p.c.citizen && this.hearthById(p.c.citizen);
    if (ph && ph.type === 'bastion') for (const o of this.players.values()) if (o.c.infamy > 0 && o !== p) outlaws.push([o.name, Math.round(o.x), Math.round(o.z), o.c.infamy]);
    this.send(p, { t: 'world', time: this.dayTime, weather: this.weather, hearths: this._wsCache.h, online: this.players.size, outlaws });
  },
  sendHearthInfo(p, id) {
    const s = this.settlementOf(id);
    if (!s) return;
    const here = this.settlementAt(p)?.id === s.id;
    const c = p.c;
    const out = { t: 'hinfo', id: s.id, here, landing: !!s.landing };
    if (!s.landing) {
      const h = s;
      Object.assign(out, this.hearthSummary(h), {
        termEnd: h.termEnd ? Math.max(0, h.termEnd - this.now) : null, candidates: h.candidates, history: h.history,
        votes: h.votes[c.name] || null, myBid: h.bids[c.name] || 0, myDevotion: h.devotion[c.name] || 0, myKills: h.kills[c.name] || 0,
        neighbors: h.neighbors, citizenList: h.citizens.slice(0, 50),
        leaders: Object.entries(HEARTH_TYPES[h.type].election === 'devotion' ? h.devotion : HEARTH_TYPES[h.type].election === 'kills' ? h.kills : h.bids)
          .filter(([n]) => h.citizens.includes(n)).sort((a, b) => b[1] - a[1]).slice(0, 5),
        tally: Object.values(h.votes).reduce((t, v) => ((t[v] = (t[v] || 0) + 1), t), {}),
      });
    } else Object.assign(out, { name: s.name, stage: s.stage, type: null });
    if (here) {
      const stage = s.landing ? 1 : s.stage;
      out.ptier = s.landing ? 1 : processTierAt(stage);
      out.ctier = s.landing ? 1 : craftTierAt(stage);
      const markup = (1 + (s.tax || 0) / 100) * (s.projects?.market_hall ? 0.9 : 1);
      out.vendor = stage >= 1 ? vendorStock(stage).map(id => [id, Math.ceil(ITEMS[id].value * VENDOR_MARKUP * markup)]) : [];
      out.board = this.boardOffers(s);
      out.market = s.landing || s.stage >= 2;
      out.trade = s.landing || s.stage >= 1;
      out.trainer = s.landing || s.stage >= 2;
    }
    this.send(p, out);
  },

  // ------------------------------------------------------------ sieges
  siegeActive(hid) { const h = this.hearthById(hid); return !!(h && h.siege && h.siege.state === 'battle'); },
  siegeSideAt(p, hid) {
    const h = this.hearthById(hid);
    if (!h || !h.siege || !p.c) return null;
    if (h.siege.attackers.has(p.c.name)) return 'att';
    if (h.siege.defenders.has(p.c.name)) return 'def';
    return null;
  },
  siegeSide(p) {
    for (const h of this.hearths) if (h.siege) { const s = this.siegeSideAt(p, h.id); if (s) return s; }
    return null;
  },
  // relation between two players inside an active siege battle zone
  siegeRelation(a, b) {
    if (!a || !b || a.kind !== 'p' || b.kind !== 'p') return null;
    for (const h of this.hearths) {
      if (!h.siege || h.siege.state !== 'battle') continue;
      if (Math.hypot(a.x - h.x, a.z - h.z) > SIEGE_ZONE || Math.hypot(b.x - h.x, b.z - h.z) > SIEGE_ZONE) continue;
      const sa = this.siegeSideAt(a, h.id), sb = this.siegeSideAt(b, h.id);
      if (!sa || !sb) continue;
      return sa === sb ? 'ally' : 'enemy';
    }
    return null;
  },
  declareSiege(p, slot) {
    const c = p.c;
    const h = this.settlementAt(p, 40);
    if (!h || h.landing) return this.err(p, 'Use the Siege Writ inside the Hearth you wish to besiege.');
    if (h.stage < 2) return this.err(p, 'Only Hamlets (stage 2) or larger can be besieged.');
    if (c.lvl < 10) return this.err(p, 'You must be level 10 to declare a siege.');
    if (c.citizen === h.id) return this.err(p, 'You cannot besiege your own hearth.');
    if (h.siege) return this.err(p, 'That hearth is already under siege.');
    if (h.warband) return this.err(p, 'A warband already threatens that hearth.');
    if (this.now < h.siegeImmune) return this.err(p, `${h.name} is protected from sieges for another ${Math.ceil((h.siegeImmune - this.now) / 60000)} minutes.`);
    const it = c.inv[slot];
    it.n--; if (it.n <= 0) c.inv[slot] = null;
    p.dirty = true;
    const S = { state: 'warmup', declarer: c.name, start: this.now + this.cfg.siegeWarmup * 1000, end: 0, attackers: new Set([c.name]), defenders: new Set(h.citizens) };
    S.end = S.start + this.cfg.siegeDuration * 1000;
    const party = p.partyId && this.parties.get(p.partyId);
    if (party) for (const n of party.members) if (!h.citizens.includes(n)) S.attackers.add(n);
    if (c.guild) for (const o of this.players.values()) if (o.c.guild === c.guild && !h.citizens.includes(o.c.name)) S.attackers.add(o.c.name);
    for (const n of S.attackers) S.defenders.delete(n);
    h.siege = S;
    this.announce(`⚔ ${c.name} has declared a SIEGE on ${h.name}! Battle begins in ${Math.round(this.cfg.siegeWarmup / 60)} minutes. Rally to attack or defend!`, 'warn');
    for (const o of this.players.values()) this.touch(o);
    this.broadcastWorld();
  },
  siegeTick(h) {
    const S = h.siege;
    if (!S) return;
    if (S.state === 'warmup' && this.now >= S.start) {
      S.state = 'battle';
      this.announce(`⚔ The siege of ${h.name} has begun! Attackers must destroy the Hearthstone within ${Math.round(this.cfg.siegeDuration / 60)} minutes.`, 'warn');
      if (h.hsEnt) { h.hsEnt.hp = h.hsEnt.mhp; this.touch(h.hsEnt); }
      this.ensureGuards(h);
      this.broadcastWorld();
    } else if (S.state === 'battle' && this.now >= S.end) {
      // defenders hold
      h.siege = null;
      h.siegeImmune = this.now + 45 * 60e3;
      this.announce(`🛡 ${h.name} has withstood the siege! The defenders are victorious.`, 'good');
      h.history.unshift({ t: this.now, e: 'Repelled a siege' });
      const bonus = 100 * h.stage;
      for (const n of S.defenders) {
        const p = this.byName.get(n.toLowerCase());
        if (p && Math.hypot(p.x - h.x, p.z - h.z) < SIEGE_ZONE + 40) { p.c.gold += bonus; p.dirty = true; this.gainXp(p, 300 * h.stage, 'siege'); this.toast(p, `Defender's reward: ${bonus} gold.`, 'good'); }
      }
      this.addHearthXp(h, (STAGE_XP[Math.min(6, h.stage + 1)] - STAGE_XP[h.stage]) * 0.1, null, true);
      this.ensureGuards(h);
      for (const o of this.players.values()) this.touch(o);
      this.broadcastWorld();
    }
  },
  onHearthstoneDestroyed(hs, killer) {
    const h = this.hearthById(hs.hearth);
    if (!h) return;
    if (h.siege && h.siege.state === 'battle') {
      const S = h.siege;
      h.siege = null;
      const oldStage = STAGES[h.stage];
      // the treasury is plundered
      const attackersHere = [...S.attackers].map(n => this.byName.get(n.toLowerCase())).filter(p => p && Math.hypot(p.x - h.x, p.z - h.z) < SIEGE_ZONE + 40);
      const loot = Math.floor(h.treasury * 0.5);
      for (const p of attackersHere) {
        const share = Math.floor(loot / attackersHere.length);
        p.c.gold += share; p.dirty = true;
        this.gainXp(p, 400 * h.stage, 'siege');
        this.toast(p, `Victory! Your share of the plunder: ${share} gold.`, 'good');
      }
      this.destroyHearth(h, `${h.name} (${oldStage}) has FALLEN to the siege led by ${S.declarer}! Its people scatter and the land returns to the wilds.`);
    } else if (h.warband) {
      this.warbandWins(h);
    }
  },
  destroyHearth(h, msg) {
    this.announce('🔥 ' + msg, 'warn');
    h.history.unshift({ t: this.now, e: 'Destroyed' });
    // embers remain: a destroyed hearth keeps a fraction of its experience (below stage 1)
    const ember = Math.min(STAGE_XP[1] - 1, Math.floor(h.xp * 0.05));
    for (const n of h.citizens) {
      const p = this.byName.get(n.toLowerCase());
      const ch = p ? p.c : this.accounts.get(n.toLowerCase())?.char;
      if (ch) { ch.citizen = null; if (ch.bind === h.id) ch.bind = 'landing'; }
      if (p) { this.toast(p, `${h.name} has fallen. Your citizenship is lost.`, 'err'); this.touch(p); p.dirty = true; }
    }
    // market listings are returned to sellers
    for (const l of h.market) this.returnListing(l);
    Object.assign(h, { citizens: [], mayor: null, treasury: 0, projects: {}, building: null, devotion: {}, kills: {}, candidates: [], votes: {}, market: [], termEnd: 0, tax: 5 });
    for (const [n, v] of Object.entries(h.bids)) this.creditGold(n, v);
    h.bids = {};
    h.siegeImmune = this.now + 30 * 60e3;
    if (h.warband) this.endWarband(h);
    this.setStage(h, 0, ember);
    for (const o of this.players.values()) this.touch(o);
  },

  // ------------------------------------------------------------ warbands (PvE assaults)
  warbandTick(h) {
    if (h.stage < 3) { if (h.warband) this.endWarband(h); h.nextWarband = 0; return; }
    if (!h.nextWarband) h.nextWarband = this.now + (this.cfg.warbandMin + Math.random() * (this.cfg.warbandMax - this.cfg.warbandMin)) * 1000;
    const W = h.warband;
    if (!W) {
      if (this.now >= h.nextWarband && !h.siege) {
        const a = Math.random() * Math.PI * 2;
        const from = this.map.findLand(h.x + Math.cos(a) * 160, h.z + Math.sin(a) * 160);
        h.warband = { state: 'warn', at: this.now + 90e3, from, mobs: new Set(), started: this.now };
        this.announce(`🔥 A warband is massing to assault ${h.name}! It will strike in 90 seconds.`, 'warn');
        this.broadcastWorld();
      }
      return;
    }
    if (W.state === 'warn' && this.now >= W.at) {
      W.state = 'active';
      W.at = this.now + 10 * 60e3;
      const lvl = Math.min(25, this.map.levelAt(h.x, h.z) + 2);
      const n = 5 + h.stage * 2;
      for (let i = 0; i < n + 1; i++) {
        const type = i === n ? 'warchief' : 'raider';
        const m = this.spawnMob(type, type === 'warchief' ? lvl + 2 : lvl, W.from.x + (Math.random() - 0.5) * 14, W.from.z + (Math.random() - 0.5) * 14, { warband: h.id });
        W.mobs.add(m.id);
      }
      W.left = W.mobs.size;
      this.announce(`⚔ The warband marches on ${h.name}! Defend the Hearthstone!`, 'warn');
      this.broadcastWorld();
    } else if (W.state === 'active') {
      if (this.now >= W.at) { this.announce(`The warband retreats from ${h.name}.`); this.endWarband(h); }
    }
  },
  onWarbandMobDeath(m) {
    const h = this.hearthById(m.warband);
    if (!h || !h.warband) return;
    const W = h.warband;
    W.mobs.delete(m.id);
    W.left = W.mobs.size;
    if (m.hitters) for (const n of m.hitters) (W.heroes ||= new Set()).add(n);
    if (W.mobs.size === 0) {
      this.announce(`🛡 The warband assaulting ${h.name} has been destroyed!`, 'good');
      h.history.unshift({ t: this.now, e: 'Repelled a warband' });
      const gold = 40 * h.stage;
      for (const n of W.heroes || []) {
        const p = this.byName.get(n.toLowerCase());
        if (p) { p.c.gold += gold; p.dirty = true; this.gainXp(p, 150 * h.stage, 'warband'); this.toast(p, `Warband repelled! +${gold} gold`, 'good'); }
      }
      this.addHearthXp(h, (STAGE_XP[Math.min(6, h.stage + 1)] - STAGE_XP[h.stage]) * 0.05, null, true);
      h.warband = null;
      h.nextWarband = 0;
      this.broadcastWorld();
    }
  },
  warbandWins(h) {
    const ns = h.stage - 1;
    this.announce(`🔥 The warband has shattered the Hearthstone of ${h.name}! It falls back to a ${STAGES[ns]}.`, 'warn');
    h.history.unshift({ t: this.now, e: `Sacked by a warband (to ${STAGES[ns]})` });
    this.endWarband(h);
    if (ns < 3) { h.mayor = null; h.termEnd = 0; }
    this.setStage(h, ns, STAGE_XP[ns]);
  },
  endWarband(h) {
    const W = h.warband;
    if (!W) return;
    for (const id of W.mobs) { const m = this.ents.get(id); if (m) { this.mobs.delete(m); this.remove(m); } }
    h.warband = null;
    h.nextWarband = 0;
    this.broadcastWorld();
  },

  serializeHearths() {
    const out = {};
    for (const h of this.hearths) {
      out[h.id] = {
        xp: h.xp, stage: h.stage, treasury: h.treasury, tax: h.tax, mayor: h.mayor, citizens: h.citizens, projects: h.projects, building: h.building,
        devotion: h.devotion, kills: h.kills, bids: h.bids, votes: h.votes, candidates: h.candidates, termEnd: h.termEnd, siegeImmune: h.siegeImmune,
        market: h.market, history: h.history, peak: h.peak,
      };
    }
    return out;
  },
};
