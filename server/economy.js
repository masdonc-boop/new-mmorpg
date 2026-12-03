// Economy: gathering, loot, items, crafting, vendors, regional markets, caravans, homesteads.
import { ITEMS, RECIPES, STATIONS, PROF_TIER_LVL, profLevel, processTierAt, craftTierAt, vendorStock, VENDOR_MARKUP, HEARTH_TYPES } from '../shared/data.js';
import { roadPath, TOWN_RADIUS } from '../shared/world.js';

const GATHER_REQ = [0, 1, 8, 18];
const HOME_STORAGE = 30;

export const economy = {
  initResources() {
    for (const r of this.map.resources) {
      this.add({ kind: 'r', rk: r.kind, tier: r.tier, item: r.item, x: r.x, z: r.z, avail: true, respawnAt: 0, rad: r.kind === 'tree' ? 1.3 : 1.0 });
    }
    this.homesteads = this.state.homesteads || [];
    this.nextListing = this.state.nextListing || 1;
  },
  updateResources() {
    for (const e of this.ents.values()) {
      if (e.kind === 'r' && !e.avail && this.now >= e.respawnAt) { e.avail = true; this.touch(e); }
    }
  },
  updateLoot() {
    for (const e of this.ents.values()) if (e.kind === 'l' && this.now > e.expires) this.remove(e);
  },
  spawnLoot(x, z, items, name, owner = null) {
    const merged = [];
    for (const it of items) {
      if (!it) continue;
      const d = ITEMS[it.id];
      if (d.type === 'gear') { merged.push(it); continue; }
      const m = merged.find(o => o.id === it.id);
      if (m) m.n += it.n; else merged.push({ id: it.id, n: it.n });
    }
    if (!merged.length) return null;
    return this.add({ kind: 'l', name, items: merged, x: x + (Math.random() - 0.5), z: z + (Math.random() - 0.5), expires: this.now + 300e3, rad: 0.8, owner });
  },

  // ------------------------------------------------------------ interaction
  interact(p, id) {
    if (p.dead) return;
    const e = this.ents.get(id);
    if (!e) return;
    const d = this.dist(p, e) - this.radius(e);
    if (e.kind === 'r') {
      if (d > 3.5) return this.err(p, 'Too far away.');
      if (!e.avail) return this.err(p, 'This has already been harvested.');
      const lvl = profLevel(p.c.prof.gather);
      if (lvl < GATHER_REQ[e.tier]) return this.err(p, `Requires Gathering level ${GATHER_REQ[e.tier]}.`);
      if (this.now < p.combatUntil) return this.err(p, 'You cannot gather while in combat.');
      this.dismount(p);
      const label = { tree: 'Chopping', ore: 'Mining', herb: 'Harvesting' }[e.rk];
      this.startChannel(p, 'gather', 2.2, () => this.finishGather(p, e), `${label} ${ITEMS[e.item].name}`);
      return;
    }
    if (e.kind === 'l') {
      if (d > 3.5) return this.err(p, 'Too far away.');
      const left = [];
      for (const it of e.items) {
        const rem = ITEMS[it.id].type === 'gear' ? this.addItem(p, it.id, 1, it) : this.addItem(p, it.id, it.n);
        if (rem > 0) left.push(ITEMS[it.id].type === 'gear' ? it : { id: it.id, n: rem });
        else this.send(p, { t: 'loot', id: it.id, n: it.n || 1, q: it.q || 0 });
      }
      e.items = left;
      if (!left.length) this.remove(e); else this.err(p, 'Your bags are full.');
      return;
    }
    if (e.kind === 'hs') {
      if (d > 10) return this.err(p, 'Too far away.');
      return this.sendHearthInfo(p, e.hearth);
    }
  },
  finishGather(p, e) {
    if (!e.avail || this.dist(p, e) > this.radius(e) + 4) return;
    e.avail = false;
    e.respawnAt = this.now + 90e3;
    this.touch(e);
    const lvl = profLevel(p.c.prof.gather);
    const bonus = Math.random() < Math.min(0.6, (lvl - GATHER_REQ[e.tier]) * 0.04) ? 1 : 0;
    this.giveItem(p, e.item, 1 + bonus + (e.rk === 'herb' ? 1 : 0));
    this.gainProf(p, 'gather', 10 * e.tier);
    this.gainXp(p, 6 + e.tier * 6, 'gather');
    const hz = this.map.nearestHearth(e.x, e.z);
    this.addHearthXp(this.hearthById(hz.id), 2 + e.tier, p);
    this.questEvent(p, 'gather', { item: e.item });
  },

  // ------------------------------------------------------------ items
  useItem(p, slot) {
    const it = p.c.inv[slot];
    if (!it || p.dead) return;
    const d = ITEMS[it.id];
    if (d.type === 'gear') return this.equip(p, slot);
    if (it.id === 'writ') return this.declareSiege(p, slot);
    if (it.id === 'deed') return this.placeHomestead(p, slot);
    if (d.type !== 'use') return;
    const cdKey = it.id.startsWith('hpot') ? 'hpot' : it.id.startsWith('mpot') ? 'mpot' : it.id;
    if ((p.cd[cdKey] || 0) > this.now) return this.err(p, 'That item is not ready yet.');
    if (d.recall) {
      if (this.now < p.combatUntil) return this.err(p, 'You cannot recall while in combat.');
      p.cd[cdKey] = this.now + d.cd * 1000;
      this.startChannel(p, 'recall', 6, () => {
        const pt = this.respawnPoint(p, p.c.bind && p.c.bind !== 'landing' ? (p.c.bind === 'home' ? 'home' : 'bind') : 'landing');
        this.forceMove(p, pt.x, pt.z);
        this.fx(p, { k: 'summon', id: p.id });
      }, 'Recalling');
      this.consume(p, slot);
      return;
    }
    p.cd[cdKey] = this.now + d.cd * 1000;
    this.send(p, { t: 'cd', ab: 'item:' + cdKey, d: d.cd * 1000 });
    if (d.heal) this.heal(p, p, d.heal, true);
    if (d.mana) { p.mp = Math.min(p.mmp, p.mp + d.mana); this.fx(p, { k: 'mana', id: p.id, v: d.mana }); }
    if (d.buff) this.addBuff(p, { ...d.buff });
    this.consume(p, slot);
  },
  consume(p, slot) {
    const it = p.c.inv[slot];
    it.n--;
    if (it.n <= 0) p.c.inv[slot] = null;
    p.dirty = true;
  },
  equip(p, slot) {
    const it = p.c.inv[slot];
    if (!it) return;
    const d = ITEMS[it.id];
    if (d.type !== 'gear') return;
    if (p.c.lvl < d.lvl) return this.err(p, `Requires level ${d.lvl}.`);
    if (this.now < p.combatUntil && d.slot === 'weapon') return this.err(p, 'You cannot change weapons in combat.');
    const old = p.c.eq[d.slot];
    p.c.eq[d.slot] = it;
    p.c.inv[slot] = old || null;
    this.calcStats(p);
  },
  unequip(p, slotName) {
    if (!(slotName in p.c.eq) || !p.c.eq[slotName]) return;
    const i = p.c.inv.indexOf(null);
    if (i < 0) return this.err(p, 'Your bags are full.');
    p.c.inv[i] = p.c.eq[slotName];
    p.c.eq[slotName] = null;
    this.calcStats(p);
  },

  // ------------------------------------------------------------ crafting
  stationTiers(p) {
    const s = this.settlementAt(p);
    let pt = 0, ct = 0, h = null, home = false;
    if (s) {
      if (s.landing) { pt = 1; ct = 1; } else { pt = processTierAt(s.stage); ct = craftTierAt(s.stage); h = s; }
    }
    const hs = p.c.homestead && this.homesteads.find(x => x.id === p.c.homestead);
    if (hs && Math.hypot(p.x - hs.x, p.z - hs.z) < 14) {
      const owner = this.hearthById(hs.hearth);
      if (owner && owner.stage >= 3) { pt = Math.max(pt, 2); ct = Math.max(ct, 2); home = true; }
    }
    return { pt, ct, h, home };
  },
  craft(p, rid, n) {
    const r = RECIPES[rid];
    if (!r) return;
    const { pt, ct, h, home } = this.stationTiers(p);
    const st = STATIONS[r.st];
    const avail = st.kind === 'process' ? pt : ct;
    if (avail < r.tier) return this.err(p, avail ? `This location only supports tier ${avail} ${st.kind === 'process' ? 'processing' : 'crafting'}.` : 'You need to be at a crafting station (in a settlement or your homestead).');
    const lvl = profLevel(p.c.prof[r.skill]);
    if (lvl < PROF_TIER_LVL[r.tier]) return this.err(p, `Requires ${r.skill === 'process' ? 'Processing' : 'Crafting'} level ${PROF_TIER_LVL[r.tier]}.`);
    let made = 0;
    for (let i = 0; i < n; i++) {
      if (!Object.entries(r.in).every(([id, k]) => this.countItem(p, id) >= k)) break;
      if (r.gold && p.c.gold < r.gold) break;
      if (!this.freeSlots(p) && !(ITEMS[r.out].stack > 1 && p.c.inv.some(x => x && x.id === r.out && x.n + r.n <= ITEMS[r.out].stack))) break;
      for (const [id, k] of Object.entries(r.in)) this.removeItem(p, id, k);
      if (r.gold) p.c.gold -= r.gold;
      const d = ITEMS[r.out];
      if (d.type === 'gear') {
        let bonus = (lvl - PROF_TIER_LVL[r.tier]) * 0.012;
        const cit = p.c.citizen && this.hearthById(p.c.citizen);
        if (cit?.type === 'athenaeum') bonus += 0.06;
        if (h?.projects.workshop) bonus += 0.1;
        if (home) bonus += 0.03;
        const q = Math.min(r.tier === 4 ? 4 : 3, this.rollRarity(bonus));
        this.giveItem(p, r.out, 1, this.makeItem(r.out, q));
      } else {
        let k = r.n;
        if (h?.projects.workshop && st.kind === 'process' && Math.random() < 0.2) k *= 2;
        this.giveItem(p, r.out, k);
      }
      this.gainProf(p, r.skill, r.xp);
      if (h) this.addHearthXp(h, 1 + r.tier, p);
      made++;
    }
    if (!made) return this.err(p, 'You lack the materials (or bag space) for that.');
    this.questEvent(p, 'craft', { r: rid, n: made });
    this.send(p, { t: 'crafted', r: rid, n: made });
  },

  // ------------------------------------------------------------ vendors
  vendorBuy(p, id, n) {
    const s = this.settlementAt(p);
    if (!s || (!s.landing && s.stage < 1)) return this.err(p, 'There is no vendor here.');
    if (p.c.infamy > 0) return this.err(p, 'Vendors refuse to trade with Outlaws.');
    const stage = s.landing ? 1 : s.stage;
    if (!vendorStock(stage).includes(id)) return this.err(p, 'Not sold here.');
    const d = ITEMS[id];
    const baseCost = Math.ceil(d.value * VENDOR_MARKUP * (s.projects?.market_hall ? 0.9 : 1));
    const tax = Math.ceil(baseCost * (s.tax || 0) / 100);
    const total = (baseCost + tax) * n;
    if (p.c.gold < total) return this.err(p, 'Not enough gold.');
    if (d.type === 'gear') { if (this.freeSlots(p) < n) return this.err(p, 'Not enough bag space.'); }
    p.c.gold -= total;
    if (!s.landing) s.treasury += tax * n;
    if (d.type === 'gear') for (let i = 0; i < n; i++) this.giveItem(p, id, 1, this.makeItem(id, 0), true);
    else this.giveItem(p, id, n, null, true);
    this.toast(p, `Bought ${n}× ${d.name} for ${total} gold.`);
    p.dirty = true;
  },
  itemValue(it) {
    const d = ITEMS[it.id];
    return d.type === 'gear' ? Math.round(d.value * (1 + (it.q || 0) * 0.6)) : d.value;
  },
  vendorSell(p, slot, n) {
    const s = this.settlementAt(p);
    if (!s) return this.err(p, 'There is no vendor here.');
    const it = p.c.inv[slot];
    if (!it) return;
    const d = ITEMS[it.id];
    if (it.id === 'deed' || it.id === 'writ') return this.err(p, 'Vendors will not buy that.');
    n = Math.max(1, Math.min(it.n, n || it.n));
    const g = Math.max(1, Math.floor(this.itemValue(it) / 3)) * n;
    it.n -= n;
    if (it.n <= 0) p.c.inv[slot] = null;
    p.c.gold += g;
    p.dirty = true;
    this.toast(p, `Sold ${n}× ${d.name} for ${g} gold.`);
  },

  // ------------------------------------------------------------ regional markets
  marketAt(s) { return s.landing ? this.landingMarket : s.market; },
  marketAction(p, m) {
    const s = this.settlementAt(p);
    if (!s || (!s.landing && s.stage < 2)) return this.err(p, 'There is no market here (requires a Hamlet).');
    const mk = this.marketAt(s);
    const c = p.c;
    if (m.a === 'list') {
      const it = c.inv[m.slot | 0];
      if (!it) return;
      const n = Math.max(1, Math.min(it.n, m.n | 0 || it.n));
      const price = Math.floor(+m.price);
      if (!(price >= 1 && price <= 1e7)) return this.err(p, 'Invalid price.');
      if (mk.filter(l => l.seller === c.name).length >= 12) return this.err(p, 'You may have at most 12 listings per market.');
      const fee = Math.max(1, Math.ceil(price * n * 0.02));
      if (c.gold < fee) return this.err(p, `Listing fee is ${fee} gold.`);
      c.gold -= fee;
      if (!s.landing) s.treasury += fee;
      const item = ITEMS[it.id].type === 'gear' ? it : { id: it.id, n };
      if (ITEMS[it.id].type === 'gear') c.inv[m.slot | 0] = null;
      else { it.n -= n; if (it.n <= 0) c.inv[m.slot | 0] = null; }
      mk.push({ lid: this.nextListing++, seller: c.name, item, price, at: this.now, origin: s.id });
      p.dirty = true;
      this.toast(p, `Listed ${n}× ${ITEMS[item.id].name} at ${price}g each.`);
    } else if (m.a === 'buy') {
      const i = mk.findIndex(l => l.lid === m.lid);
      if (i < 0) return this.err(p, 'That listing is gone.');
      const l = mk[i];
      if (l.seller === c.name) return this.err(p, 'That is your own listing.');
      const qty = l.item.n || 1;
      const n = Math.max(1, Math.min(qty, m.n | 0 || qty));
      const cost = l.price * n;
      if (c.gold < cost) return this.err(p, 'Not enough gold.');
      if (!this.freeSlots(p) && ITEMS[l.item.id].type === 'gear') return this.err(p, 'Your bags are full.');
      c.gold -= cost;
      let taxRate = (s.tax || 0) / 100;
      if (s.type === 'market') taxRate *= 0.5;
      const tax = Math.floor(cost * taxRate);
      if (!s.landing) s.treasury += Math.round(tax * (s.projects?.market_hall ? 1.25 : 1));
      this.creditGold(l.seller, cost - tax, `Your ${ITEMS[l.item.id].name} sold for ${cost - tax} gold (after tax).`);
      if (ITEMS[l.item.id].type === 'gear') { this.giveItem(p, l.item.id, 1, l.item); mk.splice(i, 1); }
      else {
        this.giveItem(p, l.item.id, n);
        l.item.n -= n;
        if (l.item.n <= 0) mk.splice(i, 1);
      }
      p.dirty = true;
    } else if (m.a === 'cancel') {
      const i = mk.findIndex(l => l.lid === m.lid && l.seller === c.name);
      if (i < 0) return;
      const l = mk.splice(i, 1)[0];
      this.returnListing(l);
    }
    // send market view + regional price board
    const prices = {};
    const all = [['landing', this.landingMarket], ...this.hearths.filter(h => h.stage >= 2).map(h => [h.id, h.market])];
    for (const [sid, list] of all) for (const l of list) {
      const e = (prices[l.item.id] ||= {});
      e[sid] = Math.min(e[sid] ?? Infinity, l.price);
    }
    this.send(p, { t: 'mkt', at: s.id, list: mk.map(l => ({ lid: l.lid, seller: l.seller, item: l.item, price: l.price })), prices });
  },
  returnListing(l) {
    const p = this.byName.get(l.seller.toLowerCase());
    if (p) { this.giveItem(p, l.item.id, l.item.n || 1, ITEMS[l.item.id].type === 'gear' ? l.item : null); return; }
    const ch = this.accounts.get(l.seller.toLowerCase())?.char;
    if (ch) (ch.mail ||= []).push(l.item);
  },

  // ------------------------------------------------------------ caravans
  launchCaravan(p, m) {
    const c = p.c;
    const s = this.settlementAt(p);
    if (!s || (!s.landing && s.stage < 1)) return this.err(p, 'Caravans depart from a Trade Post (Encampment or larger).');
    if (c.lvl < 5) return this.err(p, 'You must be level 5 to run caravans.');
    if ([...this.ents.values()].some(e => e.kind === 'c' && e.owner === p.id)) return this.err(p, 'You already have a caravan on the road.');
    const dest = this.settlementOf(m.dest);
    if (!dest || dest.id === s.id || (!dest.landing && dest.stage < 1)) return this.err(p, 'Invalid destination.');
    const path = roadPath(this.map, s.id, dest.id);
    if (!path) return this.err(p, 'No road leads there.');
    const cargo = [];
    let value = 0;
    const take = Array.isArray(m.cargo) ? m.cargo : [];
    for (const { slot, n } of take) {
      const it = c.inv[slot | 0];
      if (!it || ITEMS[it.id].type !== 'mat') continue;
      const k = Math.max(1, Math.min(it.n, n | 0 || it.n));
      cargo.push({ slot: slot | 0, id: it.id, n: k });
      value += ITEMS[it.id].value * k;
    }
    if (value < 30) return this.err(p, 'A caravan needs cargo worth at least 30 gold.');
    if (c.lvl < 10 && value > 800) return this.err(p, 'Until level 10, caravans may carry at most 800 gold of cargo.');
    const fee = 10 + Math.ceil(value * (m.ins ? 0.1 : 0));
    if (c.gold < fee) return this.err(p, `You need ${fee} gold for fees.`);
    c.gold -= fee;
    for (const k of cargo) {
      const it = c.inv[k.slot];
      it.n -= k.n;
      if (it.n <= 0) c.inv[k.slot] = null;
    }
    p.dirty = true;
    const start = path.pts[0];
    const cv = this.add({
      kind: 'c', name: `${c.name}'s Caravan`, ownerName: c.name, owner: p.id, x: start.x + 3, z: start.z + 3, faction: 'player',
      hp: 900 + c.lvl * 90, mhp: 900 + c.lvl * 90, baseArmor: 30 + c.lvl * 3, basePower: 0, spd: 5.2, rad: 2.2,
      path: path.pts, idx: 1, cargo: cargo.map(k => ({ id: k.id, n: k.n })), value, ins: !!m.ins, origin: s.id, dest: dest.id, length: path.length,
    });
    if (s.hsEnt) void 0;
    this.toast(p, `Your caravan departs for ${dest.name} (${Math.round(path.length)}m). Stay within 45m or it will halt!`, 'good');
    this.broadcast({ t: 'chat', ch: 'sys', msg: `A caravan worth ${value} gold departs ${s.name} for ${dest.name}.` });
    return cv;
  },
  updateCaravans(dt) {
    for (const e of this.ents.values()) {
      if (e.kind !== 'c' || e.dead) continue;
      const o = this.ents.get(e.owner);
      if (!o) { this.remove(e); continue; }
      this.tickBuffs(e, dt);
      if (e.dead) continue;
      e.halted = o.dead || this.dist(o, e) > 45;
      if (e.halted) continue;
      const tgt = e.path[e.idx];
      const dx = tgt.x - e.x, dz = tgt.z - e.z;
      const d = Math.hypot(dx, dz);
      const step = this.speed(e) * dt;
      e.r = Math.atan2(dx, dz);
      if (d <= step) {
        this.moveEnt(e, tgt.x, tgt.z);
        e.idx++;
        if (e.idx >= e.path.length) this.deliverCaravan(e, o);
      } else this.moveEnt(e, e.x + (dx / d) * step, e.z + (dz / d) * step);
    }
  },
  deliverCaravan(e, p) {
    const dest = this.settlementOf(e.dest);
    const origin = this.settlementOf(e.origin);
    let mult = 1.2 + e.length / 350;
    if (dest.type === 'market') mult *= 1.25;
    const gross = Math.round(e.value * mult);
    const tax = Math.floor(gross * (dest.tax || 0) / 100);
    if (!dest.landing) dest.treasury += tax;
    p.c.gold += gross - tax;
    p.c.stats.caravans++;
    p.dirty = true;
    this.gainXp(p, 40 + e.value * 0.8, 'caravan');
    if (!dest.landing) this.addHearthXp(dest, 10 + e.value / 4, p);
    if (!origin.landing) this.addHearthXp(origin, 10 + e.value / 6, p);
    this.toast(p, `Caravan delivered to ${dest.name}! Earned ${gross - tax} gold (×${mult.toFixed(2)} trade value, ${tax}g tax).`, 'good');
    this.broadcast({ t: 'chat', ch: 'sys', msg: `${p.c.name}'s caravan arrived safely in ${dest.name}.` });
    this.questEvent(p, 'caravan', {});
    this.remove(e);
  },
  onCaravanDestroyed(e, killer) {
    const owner = this.ents.get(e.owner);
    const items = e.cargo.map(it => ({ id: it.id, n: Math.max(1, Math.floor(it.n * 0.75)) }));
    this.spawnLoot(e.x, e.z, items, 'Caravan wreckage');
    if (owner) {
      let msg = 'Your caravan has been destroyed!';
      if (e.ins) { const pay = Math.round(e.value * 0.6); owner.c.gold += pay; owner.dirty = true; msg += ` Insurance paid ${pay} gold.`; }
      this.toast(owner, msg, 'err');
    }
    this.broadcast({ t: 'chat', ch: 'sys', msg: `${e.name} was destroyed${killer && killer.kind === 'p' ? ' by ' + killer.name : ''}! Its cargo lies scattered on the road.` });
    this.later(3000, () => this.remove(e));
  },
  onLogoutEconomy(p) {
    for (const e of [...this.ents.values()]) {
      if (e.kind !== 'c' || e.owner !== p.id || e.dead) continue;
      if (this.now - (e.lastHit || 0) < 30000) { this.kill(e, null); continue; }
      for (const it of e.cargo) this.addItem(p, it.id, it.n);
      this.remove(e);
    }
  },

  // ------------------------------------------------------------ homesteads
  placeHomestead(p, slot) {
    const c = p.c;
    if (c.homestead) return this.err(p, 'You already own a homestead.');
    const hz = this.map.nearestHearth(p.x, p.z);
    const h = this.hearthById(hz.id);
    if (h.stage < 3) return this.err(p, `${h.name} must be a Village (stage 3+) to permit homesteads in its territory.`);
    const d = Math.hypot(p.x - h.x, p.z - h.z);
    if (d < TOWN_RADIUS + 30) return this.err(p, 'Too close to the town. Homesteads are built in the countryside.');
    if (d > 260) return this.err(p, 'Too far from the hearth to be protected by its charter.');
    if (this.map.height(p.x, p.z) < 1.5) return this.err(p, 'You cannot build on water.');
    if (this.map.isRoad(p.x, p.z) || this.map.roadInfo(p.x, p.z).d < 10) return this.err(p, 'You cannot build on a road.');
    if (this.homesteads.some(o => Math.hypot(o.x - p.x, o.z - p.z) < 40)) return this.err(p, 'Too close to another homestead.');
    if (this.camps.some(o => Math.hypot(o.x - p.x, o.z - p.z) < 35)) return this.err(p, 'Monsters lair too close by.');
    if (Math.hypot(p.x - this.map.landing.x, p.z - this.map.landing.z) < 120) return this.err(p, 'Too close to the Landing.');
    this.consume(p, slot);
    const hs = { id: 'home' + (this.state.nextHome = (this.state.nextHome || 0) + 1) + '_' + Date.now().toString(36), owner: c.name, hearth: h.id, x: p.x, z: p.z + 4, r: p.r, storage: Array(HOME_STORAGE).fill(null), built: this.now };
    this.homesteads.push(hs);
    c.homestead = hs.id;
    p.dirty = true;
    this.announce(`${c.name} has raised a homestead in the lands of ${h.name}.`, 'good');
    for (const o of this.players.values()) this.sendHomesteads(o);
  },
  sendHomesteads(p) {
    this.send(p, { t: 'homes', list: this.homesteads.map(h => ({ id: h.id, owner: h.owner, x: h.x, z: h.z, r: h.r || 0, hearth: h.hearth, active: (this.hearthById(h.hearth)?.stage || 0) >= 3 })) });
  },
  homesteadAction(p, m) {
    const hs = p.c.homestead && this.homesteads.find(h => h.id === p.c.homestead);
    if (!hs) return this.err(p, 'You do not own a homestead.');
    if (m.a !== 'abandon' && Math.hypot(p.x - hs.x, p.z - hs.z) > 16) return this.err(p, 'You must be at your homestead.');
    const inv = p.c.inv;
    if (m.a === 'store') {
      const i = m.slot | 0;
      if (!inv[i]) return;
      const j = hs.storage.indexOf(null);
      if (j < 0) return this.err(p, 'Storage is full.');
      hs.storage[j] = inv[i]; inv[i] = null;
    } else if (m.a === 'take') {
      const j = m.slot | 0;
      if (!hs.storage[j]) return;
      const i = inv.indexOf(null);
      if (i < 0) return this.err(p, 'Your bags are full.');
      inv[i] = hs.storage[j]; hs.storage[j] = null;
    } else if (m.a === 'bind') {
      p.c.bind = 'home';
      this.toast(p, 'You will now recall to your homestead.', 'good');
    } else if (m.a === 'abandon') {
      if (hs.storage.some(Boolean)) return this.err(p, 'Empty your storage first.');
      this.homesteads = this.homesteads.filter(h => h !== hs);
      p.c.homestead = null;
      if (p.c.bind === 'home') p.c.bind = 'landing';
      for (const o of this.players.values()) this.sendHomesteads(o);
    }
    p.dirty = true;
    const owner = this.hearthById(hs.hearth);
    this.send(p, { t: 'home', id: hs.id, storage: hs.storage, active: owner?.stage >= 3, hearth: owner?.name });
  },
  _unusedEco() { return HEARTH_TYPES; },
};
