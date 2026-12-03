// Mob spawning, AI (wild monsters, wardens, pets, warbands) and kill rewards.
import { MOBS, ITEMS, xpToNext } from '../shared/data.js';

const GEAR_BY_TIER = {};
for (const [id, d] of Object.entries(ITEMS)) if (d.type === 'gear' && d.tier <= 3) (GEAR_BY_TIER[d.tier] ||= []).push(id);
const tierForLevel = l => (l < 8 ? 1 : l < 16 ? 2 : 3);

export const ai = {
  isNight() { return this.dayTime < 0.23 || this.dayTime > 0.77; },

  initCamps() {
    this.mobs = new Set();
    this.camps = this.map.camps.map(c => ({ ...c, slots: c.mobs.map(() => null) }));
    for (const camp of this.camps) camp.slots.forEach((_, i) => this.campSpawn(camp, i));
  },

  addCamp(camp) {
    camp.slots = camp.mobs.map(() => null);
    this.camps.push(camp);
    camp.slots.forEach((_, i) => this.campSpawn(camp, i));
    return camp;
  },
  removeCamp(camp) {
    camp.removed = true;
    for (const m of camp.slots) if (m && !m.removed) { this.mobs.delete(m); this.remove(m); }
    this.camps = this.camps.filter(c => c !== camp);
  },

  campSpawn(camp, i) {
    if (camp.removed) return;
    const type = camp.mobs[i];
    const def = MOBS[type];
    const spread = def.boss ? 0 : 7;
    const a = Math.random() * Math.PI * 2, r = Math.random() * spread;
    const lvl = Math.max(1, Math.min(25, camp.lvl + (def.elite ? 0 : Math.floor(Math.random() * 3) - 1)));
    const m = this.spawnMob(type, lvl, camp.x + Math.cos(a) * r, camp.z + Math.sin(a) * r, { camp, slot: i });
    camp.slots[i] = m;
    return m;
  },

  spawnMob(type, lvl, x, z, o = {}) {
    const def = MOBS[type];
    const scale = def.scale || 1;
    const m = this.add({
      kind: 'm', mt: type, def, name: o.name || def.name, lvl, x, z, r: Math.random() * 6.28,
      faction: def.faction || (def.pet ? 'player' : 'wild'),
      mhp: Math.round((40 + lvl * 24) * def.hp), basePower: (5 + lvl * 4) * def.dmg, baseArmor: lvl * 3 * (def.elite ? 1.5 : 1), baseCrit: 0.05,
      spd: def.spd, home: { x, z }, camp: o.camp || null, slot: o.slot, threat: new Map(), tgtId: 0, state: 'idle',
      lastAtk: 0, wanderAt: this.now + Math.random() * 8000, rad: 0.7 * scale * (def.model === 'troll' || def.model === 'wyrm' ? 1.3 : 1),
      scale, elite: !!def.elite, boss: !!def.boss, col: def.color, ranged: def.ranged || 0,
      owner: o.owner || null, hearth: o.hearth || null, warband: o.warband || null, expires: o.expires || 0, specialAt: this.now + 6000,
    });
    m.hp = m.mhp;
    if (o.owner) {
      const p = this.ents.get(o.owner);
      m.basePower = this.power(p) * def.dmg;
      m.mhp = Math.round(p.mhp * def.hp * 0.8);
      m.hp = m.mhp;
      m.baseArmor = this.armor(p);
    }
    if (o.hearthRef) m.hearthRef = o.hearthRef;
    this.mobs.add(m);
    return m;
  },

  summonPet(p, type, dur) {
    if (type === 'familiar') {
      for (const pet of p.pets.filter(x => x.mt === 'familiar')) { this.remove(pet); this.mobs.delete(pet); }
      p.pets = p.pets.filter(x => x.mt !== 'familiar');
    }
    const a = Math.random() * 6.28;
    const pet = this.spawnMob(type, p.lvl, p.x + Math.cos(a) * 2, p.z + Math.sin(a) * 2, { owner: p.id, expires: dur ? this.now + dur * 1000 : 0, name: type === 'familiar' ? `${p.name}'s Familiar` : 'Spirit Wisp' });
    p.pets.push(pet);
    this.fx(pet, { k: 'summon', id: pet.id });
  },

  updateMobs(dt) {
    const players = [...this.players.values()];
    for (const m of this.mobs) {
      if (m.removed) { this.mobs.delete(m); continue; }
      if (m.dead) {
        if (this.now - m.diedAt > 9000) {
          this.mobs.delete(m);
          this.remove(m);
          if (m.camp && !m.camp.removed) {
            const def = m.def;
            const delay = def.worldboss ? 900e3 : def.boss ? 300e3 : def.elite ? 120e3 : 25e3 + Math.random() * 20e3;
            const camp = m.camp, slot = m.slot;
            this.later(delay, () => { if (!camp.removed && (!camp.slots[slot] || camp.slots[slot].removed)) this.campSpawn(camp, slot); });
            camp.slots[slot] = null;
          }
        }
        continue;
      }
      // sleep when nobody is around
      if (!m.tgtId && m.state === 'idle' && !m.warband && !m.owner && m.faction !== 'guard') {
        let near = false;
        for (const p of players) if (Math.abs(p.x - m.x) < 150 && Math.abs(p.z - m.z) < 150) { near = true; break; }
        if (!near) continue;
      }
      if (m.expires && this.now > m.expires) { this.mobs.delete(m); this.remove(m); continue; }
      this.tickBuffs(m, dt);
      if (m.dead) continue;
      if (m.hp < m.mhp && !m.tgtId && m.state !== 'return') m.hp = Math.min(m.mhp, m.hp + m.mhp * 0.05 * dt);
      if (this.isStunned(m)) continue;
      if (m.owner) this.petAI(m, dt);
      else if (m.faction === 'guard') this.guardAI(m, dt);
      else this.wildAI(m, dt);
    }
  },

  pickTarget(m) {
    let t = m.tgtId ? this.ents.get(m.tgtId) : null;
    if (t && (t.dead || t.removed || !this.canAttack(m, t))) { m.threat.delete(m.tgtId); t = null; }
    // highest threat wins
    let best = t, bv = t ? (m.threat.get(t.id) || 0) * 1.1 : -1;
    for (const [id, v] of m.threat) {
      const e = this.ents.get(id);
      if (!e || e.dead || !this.canAttack(m, e) || this.dist(m, e) > 60) { m.threat.delete(id); continue; }
      if (v > bv) { bv = v; best = e; }
    }
    m.tgtId = best ? best.id : 0;
    return best;
  },

  scanAggro(m, radius, pred) {
    let best = null, bd = radius;
    this.near(m.x, m.z, radius, e => {
      if (e === m || e.dead || (e.kind !== 'p' && e.kind !== 'm' && e.kind !== 'c' && e.kind !== 'hs')) return;
      if (!this.canAttack(m, e)) return;
      if (pred && !pred(e)) return;
      const d = this.dist(m, e);
      if (d < bd) { bd = d; best = e; }
    });
    return best;
  },

  wildAI(m, dt) {
    let t = this.pickTarget(m);
    const leash = m.warband ? 1e9 : m.def.worldboss ? 90 : m.boss ? 70 : 48;
    if (!t && m.state !== 'return') {
      const ar = m.def.aggro * (this.isNight() ? 1.3 : 1) * (m.lvl <= 4 ? 0.6 : 1);
      if (ar > 0) {
        t = this.scanAggro(m, ar, e => {
          if (e.kind === 'p') return e.lvl < m.lvl + 8 && !this.inSafeZone(e) && !(e.invulnUntil > this.now);
          if (e.kind === 'hs') return !!m.warband;
          if (e.kind === 'm') return e.faction !== 'wild';
          return true;
        });
        if (t) { m.tgtId = t.id; m.threat.set(t.id, 1); m.state = 'chase'; }
      }
    }
    if (m.state === 'return') {
      if (this.moveToward(m, m.home.x, m.home.z, dt, 1.5)) { m.state = 'idle'; m.hp = m.mhp; m.threat.clear(); }
      return;
    }
    if (t) {
      if (Math.hypot(m.x - m.home.x, m.z - m.home.z) > leash) {
        m.state = 'return'; m.tgtId = 0; m.threat.clear(); m.buffs = []; m.hp = m.mhp;
        this.fx(m, { k: 'evade', id: m.id });
        return;
      }
      m.state = 'chase';
      this.combatStep(m, t, dt);
      return;
    }
    // warbands march on the hearthstone
    if (m.warband) {
      const h = this.hearthById(m.warband);
      if (h && h.hsEnt && !h.hsEnt.dead) {
        if (this.dist(m, h.hsEnt) < 5 + h.hsEnt.rad) { m.tgtId = h.hsEnt.id; m.threat.set(h.hsEnt.id, 1); }
        else this.moveToward(m, h.hsEnt.x, h.hsEnt.z, dt, 2);
      }
      return;
    }
    m.state = 'idle';
    this.wander(m, dt);
  },

  guardAI(m, dt) {
    let t = this.pickTarget(m);
    if (t && Math.hypot(t.x - m.home.x, t.z - m.home.z) > 80) { m.threat.clear(); m.tgtId = 0; t = null; }
    if (!t) {
      t = this.scanAggro(m, m.def.aggro, e => e.kind !== 'hs');
      if (t) { m.tgtId = t.id; m.threat.set(t.id, 1); }
    }
    if (t) { this.combatStep(m, t, dt); return; }
    if (Math.hypot(m.x - m.home.x, m.z - m.home.z) > 2) { this.moveToward(m, m.home.x, m.home.z, dt, 1); if (m.hp < m.mhp) m.hp = Math.min(m.mhp, m.hp + m.mhp * 0.1 * dt); }
    else if (Math.random() < 0.002) m.r = Math.random() * 6.28;
  },

  petAI(m, dt) {
    const o = this.ents.get(m.owner);
    if (!o || o.dead || o.removed) { this.mobs.delete(m); this.remove(m); if (o) o.pets = o.pets.filter(x => x !== m); return; }
    let t = o.engaged && o.target ? this.ents.get(o.target) : null;
    if (t && !this.canAttack(m, t)) t = null;
    if (!t) {
      // defend owner from wild monsters attacking them
      t = this.pickTarget(m);
      if (t && this.ctrl(t).kind === 'p') t = null;
    }
    if (t && this.dist(m, o) < 40) { m.tgtId = t.id; this.combatStep(m, t, dt); return; }
    m.tgtId = 0;
    const d = this.dist(m, o);
    if (d > 60) { this.moveEnt(m, o.x + 1, o.z + 1); return; }
    if (d > 3.5) {
      const sp = m.spd;
      m.spd = Math.max(sp, this.speed(o) * 1.1);
      this.moveToward(m, o.x - Math.sin(o.r) * 2 + 1, o.z - Math.cos(o.r) * 2, dt, 1);
      m.spd = sp;
    }
  },

  combatStep(m, t, dt) {
    const reach = m.ranged || 1.6;
    const d = this.dist(m, t) - this.radius(t) - this.radius(m);
    if (d > reach) {
      this.moveToward(m, t.x, t.z, dt, this.radius(t) + this.radius(m) + reach * 0.8);
      return;
    }
    m.r = Math.atan2(t.x - m.x, t.z - m.z);
    // elite/boss specials
    if ((m.elite || m.boss) && this.now > m.specialAt) {
      m.specialAt = this.now + (m.boss ? 9000 : 13000);
      if (m.boss) {
        const R = m.def.worldboss ? 11 : 8;
        const x = m.x, z = m.z;
        this.fx(m, { k: 'tele', id: m.id, tx: x, tz: z, r: R, d: 1500 });
        this.later(1500, () => {
          if (m.dead || m.removed) return;
          this.fx(m, { k: 'slam', id: m.id, tx: x, tz: z, r: R });
          for (const e of this.nearList(x, z, R, e => this.canAttack(m, e))) this.damage(m, e, this.power(m) * 2.2, { noCrit: true });
        });
      } else {
        this.fx(m, { k: 'ab', id: m.id, tgt: t.id, fx: 'quake' });
        this.damage(m, t, this.power(m) * 1.9);
        return;
      }
    }
    const interval = (m.owner ? 1600 : 2000) / (1 + this.haste(m));
    if (this.now - m.lastAtk < interval) return;
    m.lastAtk = this.now;
    this.fx(m, { k: 'aa', id: m.id, tgt: t.id, w: m.ranged ? (m.mt === 'wraith' || m.mt === 'cultist' || m.mt === 'wisp' ? 'spirit' : m.mt === 'wyrm' ? 'fire' : 'bow') : 'melee' });
    this.damage(m, t, this.power(m) * (0.9 + Math.random() * 0.2), { threat: 1 });
  },

  moveToward(m, x, z, dt, stopAt = 0.5) {
    const dx = x - m.x, dz = z - m.z;
    const d = Math.hypot(dx, dz);
    if (d <= stopAt) return true;
    if (this.isRooted(m)) return false;
    const step = Math.min(d - stopAt, this.speed(m) * dt);
    m.r = Math.atan2(dx, dz);
    this.moveEnt(m, m.x + (dx / d) * step, m.z + (dz / d) * step);
    return false;
  },

  wander(m, dt) {
    if (m.wanderTo) {
      const sp = m.spd;
      m.spd = sp * 0.35;
      if (this.moveToward(m, m.wanderTo.x, m.wanderTo.z, dt, 0.5)) m.wanderTo = null;
      m.spd = sp;
    } else if (this.now > m.wanderAt) {
      m.wanderAt = this.now + 6000 + Math.random() * 9000;
      if (m.boss) return;
      const a = Math.random() * 6.28, r = Math.random() * 9;
      const x = m.home.x + Math.cos(a) * r, z = m.home.z + Math.sin(a) * r;
      if (this.map.height(x, z) > -1) m.wanderTo = { x, z };
    }
  },

  // ------------------------------------------------------------ rewards
  onMobDeath(m, killer) {
    if (m.owner) { const o = this.ents.get(m.owner); if (o) o.pets = o.pets.filter(x => x !== m); return; }
    if (m.faction === 'guard') {
      const h = m.hearthRef;
      if (h) this.later(60e3, () => this.ensureGuards(h));
      return;
    }
    let credit = killer && killer.kind === 'p' ? killer : null;
    if (!credit && m.tagger) { const tg = this.ents.get(m.tagger); if (tg && tg.kind === 'p') credit = tg; }
    if (m.warband) this.onWarbandMobDeath(m);
    if (!credit) return;
    const members = this.partyMembersNear(credit, m.x, m.z, 70);
    const base = (18 + m.lvl * 9) * (m.elite ? 3 : 1) * (m.boss ? 4 : 1) * (m.def.worldboss ? 3 : 1);
    const groupMul = 1 + 0.12 * (members.length - 1);
    for (const p of members) {
      const diff = m.lvl - p.lvl;
      const lm = diff <= -6 ? 0.1 : Math.max(0.3, Math.min(1.5, 1 + diff * 0.08));
      this.gainXp(p, (base * lm * groupMul) / members.length, 'kill');
      p.c.stats.kills++;
      this.questEvent(p, 'kill', { mt: m.mt, x: m.x, z: m.z, elite: m.elite || m.boss });
      if (p.c.infamy > 0) {
        p.c.infamy = Math.max(0, p.c.infamy - (1 + Math.floor(m.lvl / 5)));
        if (p.c.infamy === 0) { this.toast(p, 'Your infamy has faded. You are no longer an Outlaw.', 'good'); this.touch(p); }
        p.dirty = true;
      }
    }
    // hearth growth
    const hz = this.map.nearestHearth(m.x, m.z);
    const h = hz && this.hearthById(hz.id);
    if (h) {
      const hx = (4 + m.lvl * 2) * (m.elite ? 3 : 1) * (m.boss ? 5 : 1);
      this.addHearthXp(h, hx, credit);
      if (credit.c.citizen === h.id) h.kills[credit.name] = (h.kills[credit.name] || 0) + 1;
    }
    this.dropLoot(credit, m);
  },

  dropLoot(p, m) {
    const tier = tierForLevel(m.lvl);
    const mul = (m.elite ? 3 : 1) * (m.boss ? 4 : 1);
    for (const kind of m.def.loot) {
      switch (kind) {
        case 'gold': {
          const g = Math.round((2 + m.lvl * 1.5) * (0.6 + Math.random() * 0.8) * mul);
          p.c.gold += g; p.dirty = true;
          this.send(p, { t: 'loot', id: 'gold', n: g });
          break;
        }
        case 'hide': case 'herb': case 'ore': case 'log':
          if (Math.random() < (kind === 'hide' ? 0.65 : 0.4) || m.elite) this.giveItem(p, kind + tier, 1 + Math.floor(Math.random() * 2) + (m.elite ? 2 : 0));
          break;
        case 'gear': {
          const chance = m.boss ? 1 : m.elite ? 0.5 : 0.07;
          if (Math.random() < chance) {
            const list = GEAR_BY_TIER[tier];
            const id = list[Math.floor(Math.random() * list.length)];
            const q = Math.min(4, this.rollRarity(m.boss ? 0.2 : m.elite ? 0.1 : 0));
            this.giveItem(p, id, 1, this.makeItem(id, q));
          }
          break;
        }
        case 'shard': this.giveItem(p, 'riftshard', 1); break;
      }
    }
    if (Math.random() < 0.05) this.giveItem(p, 'hpot' + tier, 1);
  },

  partyMembersNear(p, x, z, r) {
    const party = p.partyId && this.parties.get(p.partyId);
    if (!party) return [p];
    const out = [];
    for (const name of party.members) {
      const e = this.byName.get(name.toLowerCase());
      if (e && !e.dead && Math.hypot(e.x - x, e.z - z) <= r) out.push(e);
    }
    if (!out.includes(p)) out.push(p);
    return out;
  },

  xpForMob(lvl) { return 18 + lvl * 9; },
  _unused() { return xpToNext; },
};
