// Combat: abilities, augments, damage/heal, buffs, death & respawn, PvP flagging.
import { ABILITIES, ITEMS, xpToNext } from '../shared/data.js';
import { SAFE_RADIUS } from '../shared/world.js';

const GCD = 900;

export const combat = {
  // owner/controller of an entity (pets & caravans act on behalf of a player)
  ctrl(e) {
    if (!e) return null;
    if (e.owner) return this.ents.get(e.owner) || e;
    return e;
  },
  inSafeZone(e) {
    const L = this.map.landing;
    return Math.hypot(e.x - L.x, e.z - L.z) < SAFE_RADIUS;
  },

  canAttack(a, b) {
    if (!a || !b || a === b || b.dead || b.removed || a.dead) return false;
    if (b.kind === 'r' || b.kind === 'l') return false;
    if (a.kind === 'hs') return false;
    const A = this.ctrl(a), B = this.ctrl(b);
    if (A === B) return false;
    if (b.kind === 'hs') {
      if (a.kind === 'm' && a.faction === 'wild') return a.warband === b.hearth;
      if (A.kind === 'p') return this.siegeSideAt(A, b.hearth) === 'att' && this.siegeActive(b.hearth);
      return false;
    }
    if (a.faction === 'wild' || b.faction === 'wild') {
      if (a.faction === 'wild' && b.faction === 'wild') return false;
      if (B.kind === 'p' && this.inSafeZone(B) && a.faction === 'wild') return false;
      return true;
    }
    if (a.faction === 'guard' && b.faction === 'guard') return false;
    if (a.faction === 'guard') return B.kind === 'p' && this.guardHostile(a, B);
    if (b.faction === 'guard') return A.kind === 'p' && this.guardHostile(b, A);
    // player-controlled vs player-controlled
    if (A.kind === 'p' && B.kind === 'p') {
      const sw = this.siegeRelation(A, B);
      if (sw === 'enemy') return true;
      if (sw === 'ally') return false;
      if (this.inSafeZone(A) || this.inSafeZone(B)) return false;
      if (A.partyId && A.partyId === B.partyId) return false;
      if (A.c.guild && A.c.guild === B.c.guild) return false;
      return true;
    }
    return false;
  },
  guardHostile(guard, p) {
    if (p.c.infamy > 0) return true;
    if (guard.hearth && this.siegeSideAt(p, guard.hearth) === 'att' && this.siegeActive(guard.hearth)) return true;
    return false;
  },
  isAlly(a, b) {
    if (!b || b.dead || b.removed) return false;
    if (a === b) return true;
    const A = this.ctrl(a), B = this.ctrl(b);
    if (A === B) return true;
    if (B.kind !== 'p') return false;
    if (A.partyId && A.partyId === B.partyId) return true;
    if (A.c?.guild && A.c.guild === B.c.guild) return true;
    if (this.siegeRelation(A, B) === 'ally') return true;
    return !this.canAttack(A, B) && (B.c.infamy === 0 || A.c?.infamy > 0);
  },
  // allies affected by group abilities: self, own pets, party members
  groupAllies(p, x, z, r) {
    const A = this.ctrl(p);
    return this.nearList(x, z, r, e => {
      if (e.dead || (e.kind !== 'p' && e.kind !== 'm')) return false;
      const E = this.ctrl(e);
      if (E === A) return true;
      return E.kind === 'p' && A.partyId && E.partyId === A.partyId;
    });
  },

  onAttackCmd(p, m) {
    const t = this.ents.get(m.id);
    if (!t) return;
    p.target = t.id;
    if (!this.canAttack(p, t)) return this.err(p, t.kind === 'p' ? 'You cannot attack that player here.' : 'You cannot attack that.');
    p.engaged = true;
    if (p.mounted) this.dismount(p);
  },

  autoAttack(p) {
    if (!p.engaged || !p.target || p.cast || p.channel) return;
    const t = this.ents.get(p.target);
    if (!t || !this.canAttack(p, t)) { p.engaged = false; return; }
    if (this.isStunned(p)) return;
    const interval = 1800 / (1 + this.haste(p));
    if (this.now - p.lastAttack < interval) return;
    const d = this.dist(p, t) - this.radius(t) - this.radius(p);
    if (d > p.range + 0.6) return;
    p.lastAttack = this.now;
    this.dismount(p);
    p.r = Math.atan2(t.x - p.x, t.z - p.z);
    const ranged = p.range > 6;
    this.fx(p, { k: 'aa', id: p.id, tgt: t.id, w: p.c.eq.weapon ? ITEMS[p.c.eq.weapon.id].wtype : 'fist' });
    this.damage(p, t, this.power(p) * (ranged ? 0.85 : 1) * (0.9 + Math.random() * 0.2), { aa: true });
  },

  dodge(p, m) {
    if (p.dead || this.isStunned(p) || this.isRooted(p)) return;
    if ((p.cd.dodge || 0) > this.now) return;
    let dx = +m.dx, dz = +m.dz;
    const L = Math.hypot(dx, dz);
    if (!Number.isFinite(L) || L < 0.01) { dx = Math.sin(p.r); dz = Math.cos(p.r); } else { dx /= L; dz /= L; }
    p.cd.dodge = this.now + 4000;
    p.invulnUntil = this.now + 450;
    if (p.cast) { p.cast = null; this.fx(p, { k: 'castend', id: p.id }); }
    this.cancelChannel(p, false);
    this.forceMove(p, p.x + dx * 7, p.z + dz * 7, true);
    this.fx(p, { k: 'dodge', id: p.id });
    this.send(p, { t: 'cd', ab: 'dodge', d: 4000 });
  },

  forceMove(e, x, z, dash = false) {
    this.moveEnt(e, x, z);
    if (e.kind === 'p') {
      e.posSeq = (e.posSeq || 0) + 1;
      e.lastMv = this.now;
      this.send(e, { t: 'pos', x: e.x, z: e.z, dash, seq: e.posSeq });
      this.onPlayerMoved(e);
    }
  },

  // ------------------------------------------------------------ abilities
  useAbility(p, abId, tgtId) {
    const ab = ABILITIES[abId];
    if (!ab || p.dead) return;
    if (ab.arch !== p.c.arch || p.c.lvl < ab.lvl) return this.err(p, 'You have not learned that ability.');
    if (this.isStunned(p)) return this.err(p, 'You are stunned!');
    if (p.cast) return;
    if ((p.cd[abId] || 0) > this.now) return this.err(p, 'That ability is not ready yet.');
    if ((p.gcd || 0) > this.now) return;
    if (p.mp < ab.cost) return this.err(p, 'Not enough mana.');
    const tgt = this.resolveTarget(p, ab, tgtId);
    if (!tgt) return;
    this.cancelChannel(p, false);
    this.dismount(p);
    if (ab.target === 'enemy') { p.target = tgt.id; p.engaged = true; }
    if (ab.cast) {
      const dur = (ab.cast * 1000) / (1 + this.haste(p));
      p.cast = { ab: abId, tgt: tgt.id, end: this.now + dur };
      p.gcd = this.now + GCD;
      this.fx(p, { k: 'cast', id: p.id, ab: abId, d: dur });
      return;
    }
    this.performAbility(p, abId, tgt);
  },
  abRange(p, ab) { return (ab.range || 0) * (p.c?.sec === 'ranger' ? 1.25 : 1); },
  resolveTarget(p, ab, tgtId) {
    if (ab.target === 'self' || ab.target === 'none') return p;
    let t = tgtId ? this.ents.get(tgtId) : null;
    if (ab.target === 'ally') {
      if (!t || !this.isAlly(p, t) || t.kind === 'c') t = p;
    } else if (!t || !this.canAttack(p, t)) {
      this.err(p, t ? 'Invalid target.' : 'You have no target.');
      return null;
    }
    const range = this.abRange(p, ab) + this.radius(t) + this.radius(p);
    if (t !== p && this.dist(p, t) > range) { this.err(p, 'Out of range.'); return null; }
    return t;
  },
  finishCast(p, cast) {
    const ab = ABILITIES[cast.ab];
    const t = this.ents.get(cast.tgt);
    this.fx(p, { k: 'castend', id: p.id });
    if (!t || t.dead) return this.err(p, 'Target lost.');
    if (ab.target === 'enemy' && !this.canAttack(p, t)) return;
    if (t !== p && this.dist(p, t) > this.abRange(p, ab) + this.radius(t) + 3) return this.err(p, 'Out of range.');
    if (p.mp < ab.cost) return this.err(p, 'Not enough mana.');
    this.performAbility(p, cast.ab, t);
  },

  performAbility(p, abId, tgt) {
    const ab = ABILITIES[abId];
    p.mp -= ab.cost;
    p.cd[abId] = this.now + ab.cd * 1000;
    p.gcd = this.now + GCD;
    this.send(p, { t: 'cd', ab: abId, d: ab.cd * 1000, gcd: GCD });
    if (tgt !== p) p.r = Math.atan2(tgt.x - p.x, tgt.z - p.z);
    this.fx(p, { k: 'ab', id: p.id, ab: abId, tgt: tgt.id, fx: ab.fx, tx: tgt.x, tz: tgt.z });
    const sec = p.c.sec;
    const power = this.power(p);

    // augments that trigger on any cast
    if (sec === 'guardian') this.addShield(p, p.mhp * 0.04, 6);
    if (sec === 'summoner' && Math.random() < 0.2) this.summonPet(p, 'wisp', 10);
    if (sec === 'bard') {
      for (const a of this.groupAllies(p, p.x, p.z, 12)) this.addBuff(a, { id: 'harmony', dur: 6, stats: { powerMul: 0.06 } });
    }

    // movement first so AoE originates from the new spot
    for (const ef of ab.eff) if (ef.k === 'dash') this.doDash(p, tgt, ef);

    let list;
    if (ab.aoe) {
      const cx = ab.target === 'enemy' ? tgt.x : p.x, cz = ab.target === 'enemy' ? tgt.z : p.z;
      if (ab.allies) list = this.groupAllies(p, cx, cz, ab.aoe);
      else {
        list = this.nearList(cx, cz, ab.aoe + 1, e => (e.kind === 'p' || e.kind === 'm' || e.kind === 'c' || e.kind === 'hs') && this.canAttack(p, e) && e !== tgt);
        if (ab.target === 'enemy') list.unshift(tgt);
        list = list.slice(0, ab.max || 12);
        if (ab.target === 'enemy' && tgt.kind === 'p' && !list.includes(tgt)) list.unshift(tgt);
        // AoE never drags you into PvP: only hits players you're already fighting
        list = list.filter(e => e === tgt || this.ctrl(e).kind !== 'p' || this.siegeRelation(p, this.ctrl(e)) === 'enemy' || this.flagOf(this.ctrl(e)) !== 'peace');
      }
    } else list = [tgt];

    let dealt = 0;
    for (const ef of ab.eff) {
      switch (ef.k) {
        case 'dmg':
          for (const t of list) {
            let amt = power * ef.m * (0.95 + Math.random() * 0.1);
            if (sec === 'warrior') amt *= 1.1;
            if (ab.behind && this.isBehind(p, t)) amt *= 1 + ab.behind;
            const d = this.damage(p, t, amt, { ab: abId, threat: ab.threat || 1 });
            dealt += d;
            if (d > 0) this.augmentHit(p, t, d, t === list[0]);
          }
          break;
        case 'dot':
          for (const t of list) this.addBuff(t, { id: abId, debuff: true, dur: ef.dur, dot: (power * ef.m) / ef.dur, src: p });
          break;
        case 'hot':
          for (const t of list) this.addBuff(t, { id: abId, dur: ef.dur, hot: (power * ef.m * (sec === 'cleric' ? 1.2 : 1)) / ef.dur, src: p });
          break;
        case 'heal':
          for (const t of list) this.heal(p, t, power * ef.m * (0.95 + Math.random() * 0.1));
          break;
        case 'shield':
          for (const t of list) this.addShield(t, ef.pct ? t.mhp * ef.pct : power * ef.m, ef.dur || 8);
          break;
        case 'stun':
          for (const t of list) this.applyStun(t, ef.dur, p);
          break;
        case 'slow':
          for (const t of list) this.applySlow(t, ef.p, ef.dur, abId);
          break;
        case 'taunt':
          for (const t of list) if (t.kind === 'm' && t.threat) {
            let mx = 0;
            for (const v of t.threat.values()) mx = Math.max(mx, v);
            t.threat.set(p.id, mx + 200 + power * 5);
            t.tgtId = p.id;
          }
          break;
        case 'buff':
          if (ef.self) this.addBuff(p, { id: ef.id, dur: ef.dur, stats: ef.stats });
          else for (const t of list) this.addBuff(t, { id: ef.id, dur: ef.dur, stats: ef.stats });
          break;
        case 'nextcrit': p.nextCrit = true; break;
        case 'drain': if (dealt > 0) this.heal(p, p, dealt * ef.p); break;
        case 'summon': this.summonPet(p, ef.mob, ef.dur || 0); break;
      }
    }
    if (sec === 'cleric' && dealt > 0) this.heal(p, p, dealt * 0.1, true);
  },

  augmentHit(p, t, d, primary) {
    const sec = p.c.sec;
    const power = this.power(p);
    if (t.dead) return;
    if (sec === 'warrior') this.addBuff(t, { id: 'aug_bleed', debuff: true, dur: 4, dot: (power * 0.3) / 4, src: p });
    else if (sec === 'rogue') this.addBuff(t, { id: 'aug_poison', debuff: true, dur: 6, dot: (power * 0.35) / 6, src: p });
    else if (sec === 'ranger') this.applySlow(t, 0.2, 2, 'aug_slow');
    else if (sec === 'mage' && primary) {
      for (const e of this.nearList(t.x, t.z, 4.5, e => e !== t && (e.kind === 'm' || e.kind === 'p') && this.canAttack(p, e) && (this.ctrl(e).kind !== 'p' || this.flagOf(this.ctrl(e)) !== 'peace'))) {
        this.damage(p, e, d * 0.3, { noCrit: true, splash: true });
      }
    }
  },

  isBehind(a, t) {
    const fx = Math.sin(t.r || 0), fz = Math.cos(t.r || 0);
    const dx = a.x - t.x, dz = a.z - t.z;
    return fx * dx + fz * dz < 0;
  },
  doDash(p, tgt, ef) {
    let x = p.x, z = p.z;
    if (ef.to === 'target' && tgt !== p) {
      const d = this.dist(p, tgt);
      const k = Math.max(0, d - this.radius(tgt) - 1.2) / d;
      x = p.x + (tgt.x - p.x) * k; z = p.z + (tgt.z - p.z) * k;
    } else if (ef.to === 'behind' && tgt !== p) {
      const off = this.radius(tgt) + 1.2;
      x = tgt.x - Math.sin(tgt.r || 0) * off; z = tgt.z - Math.cos(tgt.r || 0) * off;
    } else if (ef.to === 'forward') {
      x = p.x + Math.sin(p.r) * ef.dist; z = p.z + Math.cos(p.r) * ef.dist;
    } else if (ef.to === 'back') {
      x = p.x - Math.sin(p.r) * ef.dist; z = p.z - Math.cos(p.r) * ef.dist;
    }
    // clear roots on blink/disengage
    if (ef.to === 'forward' || ef.to === 'back') p.buffs = p.buffs.filter(b => !(b.slow >= 0.85));
    this.forceMove(p, x, z, true);
  },

  // ------------------------------------------------------------ buffs & cc
  addBuff(t, b) {
    if (!t || t.dead) return;
    const src = b.src;
    const i = t.buffs.findIndex(x => x.id === b.id && (!b.dot || x.src === src));
    const buff = { ...b, until: this.now + b.dur * 1000, nextTick: this.now + 1000 };
    if (b.dot || b.hot) buff.per = b.dot || b.hot;
    if (i >= 0) t.buffs[i] = buff; else t.buffs.push(buff);
    if (t.kind === 'p') t.dirty = true;
  },
  applyStun(t, dur, src) {
    if (t.kind === 'hs' || t.kind === 'c') return;
    if (t.boss) dur *= 0.3;
    if (t.kind === 'p' && this.ctrl(src)?.kind === 'p') dur *= 0.6;
    if (t.stunImmuneUntil > this.now) return;
    t.stunUntil = Math.max(t.stunUntil || 0, this.now + dur * 1000);
    t.stunImmuneUntil = this.now + dur * 1000 + 4000;
    if (t.cast) { t.cast = null; this.fx(t, { k: 'castend', id: t.id }); }
    if (t.kind === 'p') this.cancelChannel(t, false);
    this.fx(t, { k: 'stun', id: t.id, d: dur });
  },
  applySlow(t, p, dur, id) {
    if (t.kind === 'hs') return;
    if (t.boss) p *= 0.5;
    this.addBuff(t, { id: 'slow_' + id, debuff: true, dur, slow: p });
  },
  addShield(t, amt, dur) {
    if (!t || t.dead) return;
    t.shields.push({ amt: Math.round(amt), until: this.now + dur * 1000 });
    this.fx(t, { k: 'shield', id: t.id });
  },
  tickBuffs(e, dt) {
    if (e.shields.length) e.shields = e.shields.filter(s => s.until > this.now && s.amt > 0);
    if (!e.buffs.length) return;
    let changed = false;
    for (const b of e.buffs) {
      if ((b.dot || b.hot) && this.now >= b.nextTick) {
        b.nextTick += 1000;
        if (b.dot) {
          const src = b.src && !b.src.removed ? b.src : null;
          this.damage(src, e, b.per, { dot: true, noCrit: true, ab: b.id });
          if (e.dead) return;
        } else this.heal(b.src && !b.src.removed ? b.src : e, e, b.per, true);
      }
    }
    const before = e.buffs.length;
    e.buffs = e.buffs.filter(b => b.until > this.now);
    if (e.buffs.length !== before) changed = true;
    if (changed && e.kind === 'p') e.dirty = true;
  },

  // ------------------------------------------------------------ damage
  damage(src, tgt, amt, o = {}) {
    if (!tgt || tgt.dead || tgt.removed) return 0;
    const S = this.ctrl(src), Tc = this.ctrl(tgt);
    if (tgt.invulnUntil > this.now) { this.fx(tgt, { k: 'miss', id: tgt.id, s: S?.id }); return 0; }
    const dodge = this.buffSum(tgt, 'dodge');
    if (dodge && !o.dot && Math.random() < dodge) { this.fx(tgt, { k: 'miss', id: tgt.id, s: S?.id }); return 0; }
    let crit = false;
    if (src && !o.noCrit) {
      if (src.nextCrit) { crit = true; src.nextCrit = false; } else crit = Math.random() < this.crit(src);
    }
    if (crit) amt *= 1.6;
    const ar = tgt.baseArmor != null ? this.armor(tgt) : 0;
    amt *= 100 / (100 + ar * (o.dot ? 0.5 : 1));
    const pvp = S && Tc && S.kind === 'p' && Tc.kind === 'p' && S !== Tc;
    if (pvp) amt *= 0.6;
    if (src && src.kind === 'm' && src.faction === 'wild' && Tc?.kind === 'p') {
      amt *= 1 + Math.max(-5, Math.min(5, src.lvl - Tc.lvl)) * 0.06;
      if (this.isNight()) amt *= 1.12;
    }
    if (S?.kind === 'p' && tgt.kind === 'm' && tgt.faction === 'wild') amt *= 1 - Math.max(0, Math.min(10, tgt.lvl - S.lvl)) * 0.05;
    if (src && src.kind === 'm' && src.faction === 'guard' && src.hearthRef?.projects?.barracks) amt *= 1.3;
    amt = Math.max(1, Math.round(amt));
    let left = amt;
    for (const s of tgt.shields) {
      const k = Math.min(s.amt, left);
      s.amt -= k; left -= k;
      if (!left) break;
    }
    tgt.hp -= left;
    this.onDamaged(tgt, src, amt, o);
    this.fx(tgt, { k: 'dmg', id: tgt.id, v: amt, c: crit ? 1 : 0, s: S?.id || 0, ab: o.ab, a: left < amt ? 1 : 0 });
    if (tgt.hp <= 0) this.kill(tgt, src);
    return amt;
  },

  onDamaged(tgt, src, amt, o) {
    const S = this.ctrl(src), T = this.ctrl(tgt);
    if (tgt.kind === 'p') {
      tgt.combatUntil = this.now + 8000;
      this.dismount(tgt);
      if (tgt.channel) this.cancelChannel(tgt, true);
    }
    if (S && S.kind === 'p') {
      S.combatUntil = this.now + 8000;
      this.dismount(S);
      // PvP flagging
      if (T && T !== S && (T.kind === 'p' || tgt.kind === 'c') && this.siegeRelation(S, T.kind === 'p' ? T : null) !== 'enemy') {
        if (S.c.infamy === 0) {
          if (S.flag !== 'combat') { S.flag = 'combat'; S.dirty = true; this.touch(S); this.toast(S, 'You are now flagged as a Combatant.', 'warn'); }
          S.flagUntil = this.now + 60000;
        }
      }
    }
    if (tgt.kind === 'm' && tgt.threat && src) {
      const key = src.id;
      tgt.threat.set(key, (tgt.threat.get(key) || 0) + amt * (o.threat || 1));
      if (!tgt.tgtId) tgt.tgtId = src.id;
      if (S && S.kind === 'p') {
        if (!tgt.tagger) tgt.tagger = S.id;
        (tgt.hitters ||= new Set()).add(S.name);
      }
      tgt.lastHit = this.now;
    }
    if (tgt.kind === 'c') {
      tgt.lastHit = this.now;
      const owner = this.ents.get(tgt.owner);
      if (owner && this.now - (tgt.warned || 0) > 8000) { tgt.warned = this.now; this.toast(owner, 'Your caravan is under attack!', 'err'); }
    }
    if (tgt.kind === 'hs') tgt.lastHit = this.now;
  },

  heal(src, tgt, amt, quiet = false) {
    if (!tgt || tgt.dead || tgt.removed) return 0;
    const S = this.ctrl(src);
    if (S?.kind === 'p') {
      if (S.c.sec === 'cleric' && !quiet) amt *= 1.2;
      if (S.c.citizen && this.hearthById(S.c.citizen)?.type === 'sanctum') amt *= 1.1;
    }
    amt = Math.round(amt);
    const real = Math.min(amt, tgt.mhp - tgt.hp);
    tgt.hp += real;
    if (amt > 0) this.fx(tgt, { k: 'heal', id: tgt.id, v: amt, s: S?.id || 0 });
    // healing draws threat from mobs fighting the healed target
    if (real > 0 && S && S !== tgt) {
      this.near(tgt.x, tgt.z, 30, m => {
        if (m.kind === 'm' && m.threat && m.threat.has(tgt.id)) m.threat.set(S.id, (m.threat.get(S.id) || 0) + real * 0.4);
      });
    }
    return real;
  },

  kill(tgt, src) {
    if (tgt.dead) return;
    tgt.dead = true;
    tgt.hp = 0;
    tgt.cast = null;
    tgt.buffs = [];
    tgt.shields = [];
    tgt.diedAt = this.now;
    this.touch(tgt);
    this.fx(tgt, { k: 'die', id: tgt.id });
    const K = this.ctrl(src);
    if (tgt.kind === 'p') this.onPlayerDeath(tgt, K);
    else if (tgt.kind === 'm') this.onMobDeath(tgt, K);
    else if (tgt.kind === 'c') this.onCaravanDestroyed(tgt, K);
    else if (tgt.kind === 'hs') this.onHearthstoneDestroyed(tgt, K);
  },

  onPlayerDeath(p, killer) {
    const c = p.c;
    c.stats.deaths++;
    p.channel = null;
    p.engaged = false;
    p.target = null;
    p.mounted = false;
    for (const pet of p.pets) { pet.dead = true; this.remove(pet); }
    p.pets = [];
    const pvp = killer && killer.kind === 'p' && killer !== p;
    const siege = pvp && this.siegeRelation(killer, p) === 'enemy';
    let dropFrac = 0;
    const victimFlag = this.flagOf(p);
    if (pvp && !siege) {
      if (victimFlag === 'peace') {
        const gain = 20 + Math.max(0, killer.lvl - p.lvl) * 4;
        killer.c.infamy += gain;
        killer.c.stats.pk++;
        killer.flag = null;
        this.touch(killer);
        killer.dirty = true;
        this.toast(killer, `You murdered ${p.name}. You are now an OUTLAW (+${gain} infamy). Wardens will attack you on sight.`, 'err');
        this.broadcast({ t: 'chat', ch: 'sys', msg: `${killer.name} has become an Outlaw after slaying ${p.name}!` });
        dropFrac = 0.25;
      } else if (victimFlag === 'combat') dropFrac = 0.12;
      if (victimFlag === 'outlaw' && killer.c.infamy === 0) {
        let bounty = Math.round(c.infamy * 3 + 20);
        if (killer.c.citizen && this.hearthById(killer.c.citizen)?.type === 'bastion') bounty = Math.round(bounty * 1.5);
        killer.c.gold += bounty;
        killer.dirty = true;
        this.toast(killer, `Bounty collected: ${bounty} gold for bringing ${p.name} to justice.`, 'good');
        const h = this.map.nearestHearth(p.x, p.z);
        const hs = h && this.hearthById(h.id);
        if (hs && killer.c.citizen === hs.id) hs.kills[killer.name] = (hs.kills[killer.name] || 0) + 3;
      }
    }
    if (c.infamy > 0) {
      dropFrac = Math.max(dropFrac, 0.5);
      const gearChance = Math.min(0.6, c.infamy / 150);
      const dropped = [];
      if (Math.random() < gearChance) {
        const slots = Object.keys(c.eq).filter(s => c.eq[s]);
        if (slots.length) {
          const s = slots[Math.floor(Math.random() * slots.length)];
          dropped.push(c.eq[s]);
          c.eq[s] = null;
          this.calcStats(p);
          this.toast(p, `You dropped your ${ITEMS[dropped[0].id].name}!`, 'err');
        }
      }
      if (dropped.length) this.spawnLoot(p.x, p.z, dropped, `${p.name}'s dropped gear`);
      c.infamy = Math.floor(c.infamy * 0.5);
      if (c.infamy < 5) c.infamy = 0;
      this.touch(p);
    }
    if (!siege) c.debt += Math.round(xpToNext(p.lvl) * 0.12);
    if (dropFrac > 0) {
      const items = [];
      for (let i = 0; i < c.inv.length; i++) {
        const it = c.inv[i];
        if (!it || ITEMS[it.id].type !== 'mat') continue;
        const k = Math.max(1, Math.floor(it.n * dropFrac));
        items.push({ id: it.id, n: k });
        it.n -= k;
        if (it.n <= 0) c.inv[i] = null;
      }
      if (items.length) this.spawnLoot(p.x, p.z, items, `${p.name}'s remains`);
    }
    p.dirty = true;
    this.send(p, { t: 'dead', by: killer && killer !== p ? killer.name : null, opts: this.respawnOptions(p), debt: c.debt, dropped: dropFrac > 0 });
    this.questEvent?.(p, 'death', {});
  },

  respawnOptions(p) {
    const o = [{ id: 'nearest', label: 'Nearest settlement' }];
    const c = p.c;
    if (c.bind && c.bind !== 'landing' && c.bind !== 'home') {
      const h = this.hearthById(c.bind);
      if (h && h.stage >= 1) o.push({ id: 'bind', label: `Bound hearth: ${h.name}` });
    }
    if (c.homestead && this.homesteads.find(x => x.id === c.homestead)) o.push({ id: 'home', label: 'Your homestead' });
    o.push({ id: 'landing', label: "Wayfarer's Landing" });
    return o;
  },
  respawnPoint(p, where) {
    const c = p.c;
    const L = this.map.landing;
    const jitter = (o) => ({ x: o.x + (Math.random() - 0.5) * 6, z: o.z + 14 + (Math.random() - 0.5) * 6 });
    if (where === 'home' && c.homestead) {
      const hs = this.homesteads.find(x => x.id === c.homestead);
      if (hs) return { x: hs.x + 4, z: hs.z + 4 };
    }
    if (where === 'bind' && c.bind) {
      const h = this.hearthById(c.bind);
      if (h && h.stage >= 1) return jitter(h);
    }
    if (where === 'landing') return jitter(L);
    let best = L, bd = Math.hypot(p.x - L.x, p.z - L.z);
    for (const h of this.hearths) {
      if (h.stage < 1) continue;
      if (h.siege && h.siege.state === 'battle' && this.siegeSideAt(p, h.id) === 'att') continue;
      const d = Math.hypot(p.x - h.x, p.z - h.z);
      if (d < bd) { bd = d; best = h; }
    }
    return jitter(best);
  },
  respawn(p, where) {
    if (!p.dead) return;
    const pt = this.respawnPoint(p, where);
    p.dead = false;
    p.hp = Math.round(p.mhp * 0.6);
    p.mp = Math.round(p.mmp * 0.6);
    p.stunUntil = 0;
    p.invulnUntil = this.now + 3000;
    this.touch(p);
    this.forceMove(p, pt.x, pt.z, false);
    p.dirty = true;
    this.send(p, { t: 'alive' });
  },

  updateEffects() { /* reserved for ground effects */ },
};
