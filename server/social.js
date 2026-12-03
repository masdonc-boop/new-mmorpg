// Chat, parties, guilds, quests (tutorial chain + hearth notice boards) and dev commands.
import { ITEMS, xpToNext, STAGES, MOBS, className } from '../shared/data.js';
import { mulberry32 } from '../shared/rng.js';

export const TUTORIAL = [
  { title: 'Into the Wilds', text: 'Slay 5 creatures beyond the Landing. Target with Left-click or Tab, attack with R or your abilities (1-5).', ev: 'kill', n: 5, gold: 25, xp: 100, items: [['hpot1', 3]] },
  { title: 'Living off the Land', text: 'Gather 5 resources — trees, ore veins or herbs. Walk up to one and press E.', ev: 'gather', n: 5, gold: 25, xp: 130, items: [['mpot1', 2]] },
  { title: "The Artisan's Path", text: 'Process raw materials at a station. Open the settlement window (H) in the Landing and use the Crafting tab (e.g. Pine Log → Pine Plank).', ev: 'craft', n: 1, gold: 30, xp: 160, items: [] },
  { title: 'Kindling the Hearths', text: 'Follow the road to any Hearth and enter its town. Hearths grow from Wilds to Metropolis as people fight, gather, craft and trade in their territory.', ev: 'visit', n: 1, gold: 40, xp: 260, items: [['recall', 2]] },
  { title: 'For the Hearth', text: "Complete a task from a Hearth's Notice Board (H → Notice Board). Every task completed helps that hearth grow.", ev: 'board', n: 1, gold: 80, xp: 420, items: [['hpot1', 5]] },
];
const BOARD_SLOT_MS = 15 * 60e3;

export const social = {
  initSocial() {
    this.parties = new Map();
    this.nextParty = 1;
    this.guilds = this.state.guilds || {};
    this.invites = new Map();
  },
  onLoginSocial(p) {
    const g = p.c.guild && this.guilds[p.c.guild];
    if (p.c.guild && !g) p.c.guild = null;
    if (g?.motd) this.send(p, { t: 'chat', ch: 'guild', from: 'MOTD', msg: g.motd });
    if (p.c.mail?.length) {
      for (const it of p.c.mail) this.giveItem(p, it.id, it.n || 1, ITEMS[it.id].type === 'gear' ? it : null);
      this.toast(p, 'Returned market items were delivered to your bags.');
      p.c.mail = [];
    }
  },
  onLogoutSocial(p) {
    if (p.partyId) this.leaveParty(p, true);
  },

  // ------------------------------------------------------------ chat
  chat(p, msg) {
    msg = msg.trim();
    if (!msg) return;
    const name = p.c.name;
    if (msg[0] !== '/') return this.broadcast({ t: 'chat', ch: 'world', from: name, msg });
    const [cmd, ...rest] = msg.slice(1).split(' ');
    const arg = rest.join(' ');
    switch (cmd.toLowerCase()) {
      case 's': case 'say':
        for (const o of this.nearList(p.x, p.z, 70, e => e.kind === 'p')) this.send(o, { t: 'chat', ch: 'say', from: name, msg: arg });
        return;
      case 'p': case 'party': {
        const party = this.parties.get(p.partyId);
        if (!party) return this.err(p, 'You are not in a party.');
        for (const n of party.members) { const o = this.byName.get(n.toLowerCase()); if (o) this.send(o, { t: 'chat', ch: 'party', from: name, msg: arg }); }
        return;
      }
      case 'g': case 'guild': {
        if (!p.c.guild) return this.err(p, 'You are not in a guild.');
        for (const o of this.players.values()) if (o.c.guild === p.c.guild) this.send(o, { t: 'chat', ch: 'guild', from: name, msg: arg });
        return;
      }
      case 'w': case 't': case 'whisper': case 'tell': {
        const [to, ...m] = rest;
        const o = to && this.byName.get(to.toLowerCase());
        if (!o) return this.err(p, 'No such player online.');
        this.send(o, { t: 'chat', ch: 'whisper', from: name, msg: m.join(' ') });
        this.send(p, { t: 'chat', ch: 'whisper', from: `To ${o.c.name}`, msg: m.join(' ') });
        return;
      }
      case 'invite': return this.partyAction(p, { a: 'invite', name: arg });
      case 'leave': return this.partyAction(p, { a: 'leave' });
      case 'gcreate': return this.guildAction(p, { a: 'create', name: arg });
      case 'ginvite': return this.guildAction(p, { a: 'invite', name: arg });
      case 'gleave': return this.guildAction(p, { a: 'leave' });
      case 'gmotd': return this.guildAction(p, { a: 'motd', msg: arg });
      case 'roll': {
        const r = 1 + Math.floor(Math.random() * 100);
        for (const o of this.nearList(p.x, p.z, 70, e => e.kind === 'p')) this.send(o, { t: 'chat', ch: 'sys', msg: `${name} rolls ${r} (1-100)` });
        return;
      }
      case 'who': {
        const list = [...this.players.values()].map(o => `${o.c.name} (${o.lvl} ${className(o.c.arch, o.c.sec)})`).join(', ');
        return this.send(p, { t: 'chat', ch: 'sys', msg: `${this.players.size} online: ${list}` });
      }
      case 'stuck':
        if (this.now < p.combatUntil) return this.err(p, 'Not while in combat.');
        this.startChannel(p, 'recall', 10, () => { const pt = this.respawnPoint(p, 'nearest'); this.forceMove(p, pt.x, pt.z); }, 'Unsticking');
        return;
      case 'help':
        return this.send(p, { t: 'chat', ch: 'sys', msg: 'Chat: (default) world · /s say · /p party · /g guild · /w name msg · /invite name · /leave · /gcreate name · /ginvite name · /gleave · /gmotd text · /roll · /who · /stuck' });
      case 'dev': return this.devCommand(p, rest);
      default: return this.err(p, 'Unknown command. Type /help.');
    }
  },

  devCommand(p, args) {
    if (!this.dev) return this.err(p, 'Developer commands are disabled (start the server with DEV=1).');
    const [cmd, a, b, c2] = args;
    const c = p.c;
    switch (cmd) {
      case 'lvl': c.lvl = Math.max(1, Math.min(25, +a || 1)); c.xp = 0; this.calcStats(p); p.hp = p.mhp; p.mp = p.mmp; break;
      case 'gold': c.gold += +a || 1000; break;
      case 'item': this.giveItem(p, a, +b || 1, ITEMS[a]?.type === 'gear' ? this.makeItem(a, +c2 || 0) : null); break;
      case 'prof': for (const k of ['gather', 'process', 'craft']) c.prof[k] = +a || 5000; break;
      case 'hxp': { const h = this.hearthById(a) || this.hearthById(p.zone); if (h) this.addHearthXp(h, +b || 1000, null, true); break; }
      case 'tp': this.forceMove(p, +a, +b); break;
      case 'tph': { const h = this.hearthById(a) || this.map.landing; this.forceMove(p, h.x + 5, h.z + 18); break; }
      case 'warband': { const h = this.hearthById(a) || this.hearthById(p.zone); if (h) { h.nextWarband = this.now; h.stage < 3 && this.err(p, 'Hearth must be stage 3+.'); } break; }
      case 'siegefast': this.cfg.siegeWarmup = 20; this.cfg.siegeDuration = 120; break;
      case 'term': { const h = this.hearthById(a) || this.hearthById(p.zone); if (h) h.termEnd = this.now; break; }
      case 'time': this.dayTime = (+a || 0) % 1; break;
      case 'weather': this.weather = a || 'rain'; this.weatherUntil = this.now + 600e3; break;
      case 'heal': p.hp = p.mhp; p.mp = p.mmp; break;
      case 'infamy': c.infamy = +a || 0; this.touch(p); break;
      default: return this.err(p, 'dev: lvl n | gold n | item id n [q] | prof n | hxp hid n | tp x z | tph hid | warband hid | siegefast | term hid | time 0-1 | weather rain|fog|clear | heal | infamy n');
    }
    p.dirty = true;
    this.toast(p, 'dev: ok');
  },

  // ------------------------------------------------------------ parties
  partyInfo(p) {
    const party = this.parties.get(p.partyId);
    if (!party) return null;
    return { leader: party.leader, members: party.members.map(n => { const o = this.byName.get(n.toLowerCase()); return { name: n, id: o?.id || 0, lvl: o?.lvl || 0, arch: o?.c.arch }; }) };
  },
  partyAction(p, m) {
    const name = String(m.name || '').trim();
    if (m.a === 'invite') {
      const o = this.byName.get(name.toLowerCase());
      if (!o || o === p) return this.err(p, 'No such player online.');
      if (o.partyId) return this.err(p, `${o.c.name} is already in a party.`);
      let party = this.parties.get(p.partyId);
      if (party && party.members.length >= 8) return this.err(p, 'Your party is full.');
      if (party && party.leader !== p.c.name) return this.err(p, 'Only the party leader can invite.');
      this.invites.set(o.c.name.toLowerCase(), { type: 'party', from: p.c.name, at: this.now });
      this.send(o, { t: 'invite', type: 'party', from: p.c.name });
      this.toast(p, `Invited ${o.c.name} to your party.`);
    } else if (m.a === 'leave') this.leaveParty(p);
    else if (m.a === 'kick') {
      const party = this.parties.get(p.partyId);
      if (!party || party.leader !== p.c.name) return;
      const o = this.byName.get(name.toLowerCase());
      if (o && o.partyId === party.id) this.leaveParty(o);
    }
  },
  inviteReply(p, m) {
    const inv = this.invites.get(p.c.name.toLowerCase());
    this.invites.delete(p.c.name.toLowerCase());
    if (!inv || this.now - inv.at > 60000) return;
    const from = this.byName.get(inv.from.toLowerCase());
    if (!m.ok) { if (from) this.toast(from, `${p.c.name} declined your invitation.`); return; }
    if (!from) return this.err(p, 'The inviter is no longer online.');
    if (inv.type === 'party') {
      if (p.partyId) return;
      let party = this.parties.get(from.partyId);
      if (!party) {
        party = { id: this.nextParty++, leader: from.c.name, members: [from.c.name] };
        this.parties.set(party.id, party);
        from.partyId = party.id;
      }
      if (party.members.length >= 8) return this.err(p, 'The party is full.');
      party.members.push(p.c.name);
      p.partyId = party.id;
      this.partyChanged(party, `${p.c.name} joined the party.`);
    } else if (inv.type === 'guild') {
      const g = this.guilds[inv.guild];
      if (!g || p.c.guild) return;
      g.members.push(p.c.name);
      p.c.guild = inv.guild;
      this.touch(p); p.dirty = true;
      for (const o of this.players.values()) if (o.c.guild === inv.guild) this.send(o, { t: 'chat', ch: 'guild', from: 'Guild', msg: `${p.c.name} has joined <${inv.guild}>!` });
    }
  },
  leaveParty(p, quiet) {
    const party = this.parties.get(p.partyId);
    p.partyId = null;
    p.dirty = true;
    for (const o of this.players.values()) this.touch(o);
    if (!party) return;
    party.members = party.members.filter(n => n !== p.c.name);
    if (party.members.length <= 1) {
      for (const n of party.members) { const o = this.byName.get(n.toLowerCase()); if (o) { o.partyId = null; o.dirty = true; this.toast(o, 'Your party has disbanded.'); } }
      this.parties.delete(party.id);
      return;
    }
    if (party.leader === p.c.name) party.leader = party.members[0];
    this.partyChanged(party, `${p.c.name} left the party.`);
    if (!quiet) this.toast(p, 'You left the party.');
  },
  partyChanged(party, msg) {
    for (const n of party.members) {
      const o = this.byName.get(n.toLowerCase());
      if (o) { o.dirty = true; this.send(o, { t: 'chat', ch: 'party', from: 'Party', msg }); }
    }
    for (const o of this.players.values()) this.touch(o);
  },

  // ------------------------------------------------------------ guilds
  guildAction(p, m) {
    const c = p.c;
    if (m.a === 'create') {
      const name = String(m.name || '').trim().slice(0, 24);
      if (!/^[A-Za-z][A-Za-z ']{2,23}$/.test(name)) return this.err(p, 'Guild names: 3-24 letters.');
      if (c.guild) return this.err(p, 'Leave your current guild first.');
      if (this.guilds[name]) return this.err(p, 'That name is taken.');
      if (c.gold < 100) return this.err(p, 'Founding a guild costs 100 gold.');
      c.gold -= 100;
      this.guilds[name] = { leader: c.name, members: [c.name], created: this.now, motd: '' };
      c.guild = name;
      this.touch(p); p.dirty = true;
      this.announce(`The guild <${name}> has been founded by ${c.name}.`);
    } else if (m.a === 'invite') {
      const g = this.guilds[c.guild];
      if (!g) return this.err(p, 'You are not in a guild.');
      if (g.leader !== c.name) return this.err(p, 'Only the guild leader can invite.');
      const o = this.byName.get(String(m.name || '').toLowerCase());
      if (!o || o.c.guild) return this.err(p, 'Cannot invite that player.');
      this.invites.set(o.c.name.toLowerCase(), { type: 'guild', guild: c.guild, from: c.name, at: this.now });
      this.send(o, { t: 'invite', type: 'guild', from: c.name, guild: c.guild });
    } else if (m.a === 'leave') {
      const g = this.guilds[c.guild];
      if (!g) return;
      g.members = g.members.filter(n => n !== c.name);
      if (!g.members.length) delete this.guilds[c.guild];
      else if (g.leader === c.name) g.leader = g.members[0];
      this.toast(p, `You left <${c.guild}>.`);
      c.guild = null;
      this.touch(p); p.dirty = true;
    } else if (m.a === 'motd') {
      const g = this.guilds[c.guild];
      if (g && g.leader === c.name) { g.motd = String(m.msg || '').slice(0, 200); this.toast(p, 'Guild message updated.'); }
    } else if (m.a === 'info') {
      const g = this.guilds[c.guild];
      this.send(p, { t: 'ginfo', name: c.guild, g: g ? { leader: g.leader, motd: g.motd, members: g.members.map(n => ({ n, on: this.byName.has(n.toLowerCase()) })) } : null });
    }
  },

  // ------------------------------------------------------------ quests
  questLogin(p) {
    const c = p.c;
    c.tutN ||= 0;
    if (c.tut < TUTORIAL.length) this.send(p, { t: 'tut', step: c.tut, n: c.tutN, def: TUTORIAL[c.tut] });
  },
  tutorialEvent(p, ev, k = 1) {
    const c = p.c;
    if (c.tut >= TUTORIAL.length) return;
    const step = TUTORIAL[c.tut];
    if (step.ev !== ev) return;
    c.tutN = (c.tutN || 0) + k;
    if (c.tutN >= step.n) {
      c.gold += step.gold;
      for (const [id, n] of step.items) this.giveItem(p, id, n);
      this.gainXp(p, step.xp, 'quest');
      this.toast(p, `Quest complete: ${step.title} (+${step.gold} gold)`, 'good');
      c.tut++;
      c.tutN = 0;
    }
    p.dirty = true;
    this.send(p, c.tut < TUTORIAL.length ? { t: 'tut', step: c.tut, n: c.tutN, def: TUTORIAL[c.tut] } : { t: 'tut', step: c.tut, done: true });
  },
  boardOffers(s) {
    if (s.landing) return [];
    const h = s;
    const slot = Math.floor(this.now / BOARD_SLOT_MS);
    const rnd = mulberry32(slot * 131 + h.idx * 7919);
    const lvl = this.map.levelAt(h.x, h.z);
    const tier = lvl < 8 ? 1 : lvl < 16 ? 2 : 3;
    const gold = 15 + lvl * 6, xp = Math.round(xpToNext(lvl) * 0.12), hxp = 40 + h.stage * 15;
    const raw = ['log', 'ore', 'herb', 'hide'][Math.floor(rnd() * 4)];
    const proc = ['plank', 'ingot', 'leather', 'ext'][Math.floor(rnd() * 4)];
    const offers = [
      { kind: 'hunt', title: `Cull the Wilds of ${h.name}`, text: `Slay ${6 + Math.floor(rnd() * 5)} creatures in ${h.name}'s territory.`, n: 0 },
      { kind: 'gather', title: 'Stockpile Raw Materials', item: raw + tier, n: 8 + Math.floor(rnd() * 5) },
      { kind: 'supply', title: 'Supply the Workshops', item: proc + tier, n: 4 + Math.floor(rnd() * 3) },
    ];
    offers[0].n = +offers[0].text.match(/\d+/)[0];
    offers[1].text = `Deliver ${offers[1].n}× ${ITEMS[offers[1].item].name} to the notice board.`;
    offers[2].text = `Deliver ${offers[2].n}× ${ITEMS[offers[2].item].name} to the notice board.`;
    if (h.stage >= 1) offers.push({ kind: 'elite', title: 'A Dangerous Beast', text: `Slay any elite monster in ${h.name}'s territory.`, n: 1 });
    if (h.stage >= 1) offers.push({ kind: 'caravan', title: 'Open the Trade Roads', text: 'Deliver any caravan successfully (to or from anywhere).', n: 1 });
    return offers.map((o, i) => ({
      ...o, id: `${h.id}-${slot}-${i}`, h: h.id, hname: h.name,
      gold: Math.round(gold * (o.kind === 'elite' ? 2.5 : o.kind === 'supply' ? 1.6 : o.kind === 'caravan' ? 2 : 1)),
      xp: Math.round(xp * (o.kind === 'elite' ? 2 : o.kind === 'caravan' ? 1.5 : 1)),
      hxp: Math.round(hxp * (o.kind === 'elite' ? 2 : o.kind === 'supply' ? 1.5 : 1)),
    }));
  },
  questAction(p, m) {
    const c = p.c;
    if (m.a === 'accept') {
      const s = this.settlementAt(p);
      if (!s) return this.err(p, 'Visit the notice board in a hearth.');
      const o = this.boardOffers(s).find(x => x.id === m.id);
      if (!o) return this.err(p, 'That task is no longer posted.');
      if (c.quests.length >= 5) return this.err(p, 'You can have at most 5 board tasks.');
      if (c.quests.some(q => q.id === o.id) || (c.qdone || []).includes(o.id)) return this.err(p, 'You already took that task.');
      c.quests.push({ ...o, have: 0 });
      this.toast(p, `Task accepted: ${o.title}`);
    } else if (m.a === 'abandon') {
      c.quests = c.quests.filter(q => q.id !== m.id);
    } else if (m.a === 'turnin') {
      const q = c.quests.find(x => x.id === m.id);
      if (!q) return;
      const s = this.settlementAt(p);
      if (!s || s.id !== q.h) return this.err(p, `Return to the notice board in ${q.hname}.`);
      if (q.item) {
        if (!this.removeItem(p, q.item, q.n)) return this.err(p, `You need ${q.n}× ${ITEMS[q.item].name}.`);
      } else if (q.have < q.n) return this.err(p, 'That task is not complete.');
      c.quests = c.quests.filter(x => x !== q);
      (c.qdone ||= []).push(q.id);
      c.qdone = c.qdone.slice(-40);
      c.gold += q.gold;
      this.gainXp(p, q.xp, 'quest');
      const h = this.hearthById(q.h);
      if (h) {
        this.addHearthXp(h, q.hxp, p);
        if (c.citizen === h.id) h.devotion[c.name] = (h.devotion[c.name] || 0) + 1;
      }
      this.toast(p, `Task complete: ${q.title} (+${q.gold} gold)`, 'good');
      this.tutorialEvent(p, 'board');
      this.sendHearthInfo(p, s.id);
    }
    p.dirty = true;
  },
  questEvent(p, ev, data) {
    const c = p.c;
    if (ev === 'kill') {
      this.tutorialEvent(p, 'kill');
      const hz = this.map.nearestHearth(data.x, data.z);
      for (const q of c.quests) {
        if ((q.kind === 'hunt' || (q.kind === 'elite' && data.elite)) && q.h === hz.id && q.have < q.n) { q.have++; p.dirty = true; if (q.have === q.n) this.toast(p, `${q.title}: complete! Return to ${q.hname}.`, 'good'); }
      }
    } else if (ev === 'gather') this.tutorialEvent(p, 'gather');
    else if (ev === 'craft') this.tutorialEvent(p, 'craft');
    else if (ev === 'visit') this.tutorialEvent(p, 'visit');
    else if (ev === 'caravan') {
      for (const q of c.quests) if (q.kind === 'caravan' && q.have < q.n) { q.have++; p.dirty = true; }
    }
  },
  _unusedSocial() { return [STAGES, MOBS]; },
};
