// HUD + windows.
import {
  ITEMS, RARITY, ABILITIES, ARCHETYPES, AUGMENTS, ARCH_ORDER, className, RECIPES, STATIONS, PROF_TIER_LVL, profLevel, profXpFor,
  STAGES, STAGE_XP, HEARTH_TYPES, PROJECTS, STAGE_UNLOCKS, SLOTS, SLOT_NAMES, xpToNext, MOBS,
} from '/shared/data.js';
import { roadPath } from '/shared/world.js';

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ARCH_ICON = { guardian: '🛡️', warrior: '⚔️', rogue: '🗡️', ranger: '🏹', mage: '🔥', summoner: '👻', cleric: '☀️', bard: '🎵' };
const BUFF_ICON = { roar: '📯', warcry: '📣', evasion: '🌫️', hawk: '🦅', tempo: '🥁', harmony: '🎼', elixir: '🧉', aug_bleed: '🩸', aug_poison: '🧪', rend: '🩸', envenom: '🧪', meteor: '🔥', swarm: '🦇', sanctuary: '⛪', ballad_of_vigor: '🎶' };
const fmtT = ms => { const s = Math.max(0, Math.ceil(ms / 1000)); return s >= 60 ? `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, '0')}s` : `${s}s`; };
export { esc, ARCH_ICON };

export class UI {
  constructor(game) {
    this.G = game;
    this.wins = {};
    this.town = { tab: 'overview' };
    this.craftFilter = 'all';
    this.mktSel = null;
    this.cargo = {};
    this.lastAnnounce = 0;
    this.tipEl = $('tooltip');
    this.buildHotbar();
    this.bindHud();
  }

  // ------------------------------------------------------------ basics
  toast(text, kind = 'info') {
    const el = document.createElement('div');
    el.className = 'toast ' + kind;
    el.textContent = text;
    const box = $('toasts');
    box.appendChild(el);
    while (box.children.length > 5) box.firstChild.remove();
    setTimeout(() => el.remove(), kind === 'err' ? 2600 : 4000);
  }
  announce(text, kind = 'event') {
    const el = $('announce');
    el.textContent = text;
    el.className = 'show ' + kind;
    clearTimeout(this.annT);
    this.annT = setTimeout(() => (el.className = ''), 6000);
  }
  chat(m) {
    const log = $('chatLog');
    const d = document.createElement('div');
    d.className = 'ch-' + m.ch;
    const tag = { world: '[World] ', say: '', party: '[Party] ', guild: '[Guild] ', whisper: '', sys: '' }[m.ch] ?? '';
    d.innerHTML = m.from ? `${tag}<span class="nm">${esc(m.from)}:</span> ${esc(m.msg)}` : esc(m.msg);
    const atBottom = log.scrollTop + log.clientHeight >= log.scrollHeight - 30;
    log.appendChild(d);
    while (log.children.length > 150) log.firstChild.remove();
    if (atBottom) log.scrollTop = log.scrollHeight;
  }
  tip(el, fn) {
    el.addEventListener('mouseenter', ev => { const h = fn(); if (!h) return; this.tipEl.innerHTML = h; this.tipEl.classList.remove('hidden'); this.moveTip(ev); });
    el.addEventListener('mousemove', ev => this.moveTip(ev));
    el.addEventListener('mouseleave', () => this.tipEl.classList.add('hidden'));
  }
  moveTip(ev) {
    const t = this.tipEl;
    const x = Math.min(window.innerWidth - t.offsetWidth - 10, ev.clientX + 14);
    const y = Math.min(window.innerHeight - t.offsetHeight - 10, ev.clientY + 14);
    t.style.left = x + 'px'; t.style.top = y + 'px';
  }
  hideTip() { this.tipEl.classList.add('hidden'); }

  itemTip(it) {
    if (!it) return '';
    const d = ITEMS[it.id];
    if (!d) return esc(it.id);
    const q = it.q || 0;
    let h = `<div class="tt-name" style="color:${RARITY[q].color}">${d.icon} ${esc(d.name)}</div>`;
    if (d.type === 'gear') {
      h += `<div class="tt-sub">${RARITY[q].name} · Tier ${d.tier} · ${SLOT_NAMES[d.slot]}${d.atype ? ' · ' + d.atype : ''}${d.wtype ? ' · ' + d.wtype : ''}</div>`;
      for (const [k, v] of Object.entries(it.s || d.base)) h += `<div class="tt-stat">+${v} ${{ power: 'Power', armor: 'Armor', hp: 'Health', mana: 'Mana' }[k]}</div>`;
      if (d.wtype) {
        const me = this.G.me;
        const prof = me && ['sword', 'daggers', 'bow', 'staff', 'mace', 'lute'].includes(d.wtype) && ARCHETYPES[me.arch]?.weapon && (d.wtype === ARCHETYPES[me.arch].weapon || (d.wtype === 'staff' && me.arch === 'summoner') || (d.wtype === 'sword' && me.arch === 'guardian'));
        if (me && !prof) h += `<div class="tt-req bad">Not your weapon style: 70% effectiveness</div>`;
      }
      const bad = this.G.me && this.G.me.lvl < d.lvl;
      h += `<div class="tt-req ${bad ? 'bad' : ''}">Requires level ${d.lvl}</div>`;
    } else if (d.type === 'mat') h += `<div class="tt-sub">Material · Tier ${d.tier}</div>`;
    else if (d.type === 'use') {
      h += `<div class="tt-sub">Consumable</div>`;
      if (d.heal) h += `<div class="tt-stat">Restores ${d.heal} health</div>`;
      if (d.mana) h += `<div class="tt-stat">Restores ${d.mana} mana</div>`;
      if (d.buff) h += `<div class="tt-stat">+${Math.round(d.buff.stats.powerMul * 100)}% power for ${d.buff.dur / 60} min</div>`;
    }
    if (d.desc) h += `<div style="margin-top:4px">${esc(d.desc)}</div>`;
    h += `<div class="tt-sub" style="margin-top:4px">Value: ${d.type === 'gear' ? Math.round(d.value * (1 + q * 0.6)) : d.value}g${it.n > 1 ? ` (×${it.n})` : ''}</div>`;
    return h;
  }
  abilityTip(id) {
    const a = ABILITIES[id];
    const me = this.G.me;
    let h = `<div class="tt-name">${a.icon} ${esc(a.name)}</div><div class="tt-sub">${a.cost} mana · ${a.cd ? a.cd + 's cooldown' : 'no cooldown'}${a.range ? ` · ${a.range}m` : ''}${a.cast ? ` · ${a.cast}s cast` : ' · instant'}</div><div>${esc(a.desc)}</div>`;
    if (me) h += `<div class="tt-stat" style="margin-top:4px">${AUGMENTS[me.sec].name} augment: ${esc(AUGMENTS[me.sec].desc)}</div>`;
    if (me && me.lvl < a.lvl) h += `<div class="tt-req bad">Learned at level ${a.lvl}</div>`;
    return h;
  }

  // ------------------------------------------------------------ HUD
  buildHotbar() {
    const hb = $('hotbar');
    hb.innerHTML = '';
    this.slots = [];
    const add = (key, onClick, tipFn) => {
      const s = document.createElement('div');
      s.className = 'slot';
      s.innerHTML = `<span class="key">${key}</span><span class="ic"></span><div class="cd"></div><span class="cdt"></span><span class="cnt"></span>`;
      s.addEventListener('click', onClick);
      this.tip(s, tipFn);
      hb.appendChild(s);
      this.slots.push(s);
      return s;
    };
    for (let i = 0; i < 5; i++) add(String(i + 1), () => this.G.useSlot(i), () => this.G.abilities[i] && this.abilityTip(this.G.abilities[i]));
    const sep = document.createElement('div'); sep.className = 'slot sep'; hb.appendChild(sep);
    add('6', () => this.G.usePotion('hpot'), () => '<div class="tt-name">❤️ Healing Draught</div><div>Drinks your best healing draught.</div>');
    add('7', () => this.G.usePotion('mpot'), () => '<div class="tt-name">💙 Mana Tonic</div><div>Drinks your best mana tonic.</div>');
    const sep2 = document.createElement('div'); sep2.className = 'slot sep'; hb.appendChild(sep2);
    add('R', () => this.G.attackTarget(), () => '<div class="tt-name">⚔️ Attack</div><div>Begin auto-attacking your target.</div>');
    add('⇧', () => this.G.dodge(), () => '<div class="tt-name">💨 Dodge Roll</div><div>Roll in your movement direction, avoiding all damage briefly. 4s cooldown.</div>');
    add('Z', () => this.G.send({ t: 'mount' }), () => '<div class="tt-name">🐎 Mount</div><div>Summon your horse (+65% speed). Not usable in combat.</div>');
    add('E', () => this.G.interactNearest(), () => '<div class="tt-name">✋ Interact</div><div>Gather, loot, or speak with whatever is nearby.</div>');
  }
  setAbilities(list) {
    const icons = this.slots.slice(0, 5);
    icons.forEach((s, i) => { s.querySelector('.ic').textContent = list[i] ? ABILITIES[list[i]].icon : ''; });
    this.slots[5].querySelector('.ic').textContent = '❤️';
    this.slots[6].querySelector('.ic').textContent = '💙';
    this.slots[7].querySelector('.ic').textContent = '⚔️';
    this.slots[8].querySelector('.ic').textContent = '💨';
    this.slots[9].querySelector('.ic').textContent = '🐎';
    this.slots[10].querySelector('.ic').textContent = '✋';
  }
  bindHud() {
    document.querySelectorAll('.mm-buttons button').forEach(b => b.addEventListener('click', () => this.toggle(b.dataset.win)));
    $('targetFrame').addEventListener('click', () => {});
  }
  setBar(el, cur, max, text) {
    const pct = max ? Math.max(0, Math.min(100, (cur / max) * 100)) : 0;
    el.querySelector('.fill').style.width = pct + '%';
    el.querySelector('span').textContent = text ?? `${Math.round(cur)} / ${Math.round(max)}`;
  }

  updateHUD() {
    const G = this.G, me = G.me, st = G.st;
    if (!me || !st) return;
    const pf = $('playerFrame');
    $('pfIcon').textContent = ARCH_ICON[me.arch];
    $('pfName').textContent = me.name;
    $('pfClass').textContent = `${me.cls} · ${ARCHETYPES[me.arch].name}/${ARCHETYPES[me.sec].name}`;
    $('pfLvl').textContent = me.lvl;
    const hpBar = pf.querySelector('.bar.hp');
    this.setBar(hpBar, st.hp, st.mhp);
    hpBar.querySelector('.shield').style.width = Math.min(100, (st.shield / st.mhp) * 100) + '%';
    this.setBar(pf.querySelector('.bar.mp'), st.mp, st.mmp);
    const fl = $('pfFlag');
    fl.className = 'flag ' + me.flag;
    fl.textContent = me.flag === 'outlaw' ? `☠ OUTLAW · Infamy ${me.infamy}` : me.flag === 'combat' ? '⚔ Combatant' : G.inSafe ? '🕊 Sanctuary (no PvP)' : '';
    // buffs
    const bkey = st.buffs.map(b => b[0] + Math.ceil(b[1])).join(',');
    if (bkey !== this.bkey) {
      this.bkey = bkey;
      $('buffs').innerHTML = st.buffs.map(([id, t, deb]) => `<div class="buff ${deb ? 'debuff' : ''}" title="${esc(ABILITIES[id]?.name || id)}">${BUFF_ICON[id] || ABILITIES[id]?.icon || (id.startsWith('slow') ? '🐌' : '✨')}<small>${Math.ceil(t)}</small></div>`).join('');
    }
    // xp
    const xb = $('xpbar');
    xb.querySelector('.fill').style.width = (me.xp / me.xpn) * 100 + '%';
    xb.querySelector('.debt').style.left = (me.xp / me.xpn) * 100 + '%';
    xb.querySelector('.debt').style.width = Math.min(100 - (me.xp / me.xpn) * 100, (me.debt / me.xpn) * 100) + '%';
    xb.querySelector('span').textContent = `Level ${me.lvl} · ${me.xp} / ${me.xpn} XP${me.debt ? ` · debt ${me.debt}` : ''}`;
    // target
    const tf = $('targetFrame');
    const te = G.target && G.ents.list.get(G.target);
    if (te && te.def) {
      tf.classList.remove('hidden');
      const d = te.def;
      const rel = G.ents.relation(te);
      const col = { hostile: '#ff7a5a', outlaw: '#ff4a3a', combat: '#d08cff', party: '#7ab8ff', guard: '#8ab4ff' }[rel] || '#f0e8d8';
      let name = d.n || (d.k === 'r' ? ITEMS[d.it]?.name : '');
      $('tfName').innerHTML = `<span style="color:${col}">${esc(name)}</span>`;
      $('tfLvl').textContent = d.l || '';
      $('tfLvl').style.display = d.l ? '' : 'none';
      const hpb = tf.querySelector('.bar.hp');
      if (te.mhp) { hpb.style.display = ''; this.setBar(hpb, te.hp, te.mhp, te.fl & 1 ? 'Dead' : `${Math.round(te.hp)} / ${te.mhp} (${Math.round((te.hp / te.mhp) * 100)}%)`); }
      else hpb.style.display = 'none';
      let info = '';
      if (d.k === 'p') info = `${className(d.a, d.s)}${d.g ? ` · &lt;${esc(d.g)}&gt;` : ''} · ${d.f === 'outlaw' ? '<span style="color:#ff5a4a">Outlaw</span>' : d.f === 'combat' ? '<span style="color:#d08cff">Combatant</span>' : 'Peaceful'}`;
      else if (d.k === 'm') info = `${d.b ? 'Boss' : d.e ? 'Elite' : ''} ${d.fa === 'guard' ? 'Hearth Warden' : d.fa === 'player' ? 'Companion' : MOBS[d.mt]?.model || ''}`;
      else if (d.k === 'r') info = d.av ? `Tier ${d.t} resource · press E to gather` : 'Depleted';
      else if (d.k === 'hs') info = 'The heart of a settlement. Press E for its services.';
      else if (d.k === 'c') info = `Caravan of ${esc(d.o)}`;
      else if (d.k === 'l') info = 'Press E to loot';
      if (te.tgt && G.ents.list.get(te.tgt)) { const tt = G.ents.list.get(te.tgt); info += ` · ▶ ${esc(tt.def?.n || '')}`; }
      $('tfInfo').innerHTML = info;
      const tc = $('tfCast');
      if (te.castEnd && te.castEnd > performance.now()) { tc.classList.remove('hidden'); this.setBar(tc, te.castDur - (te.castEnd - performance.now()), te.castDur, ABILITIES[te.castAb]?.name || ''); }
      else tc.classList.add('hidden');
    } else tf.classList.add('hidden');
    // cast / channel bar
    const cb = $('castbar');
    const now = performance.now();
    if (G.cast && G.cast.end > now) { cb.classList.remove('hidden'); this.setBar(cb, G.cast.dur - (G.cast.end - now), G.cast.dur, ABILITIES[G.cast.ab]?.name); }
    else if (G.chan && G.chan.end > now) { cb.classList.remove('hidden'); this.setBar(cb, G.chan.dur - (G.chan.end - now), G.chan.dur, G.chan.label); }
    else cb.classList.add('hidden');
    // hotbar cooldowns
    const cdFor = key => { const c = G.cds[key]; return c && c.end > now ? c : null; };
    this.slots.forEach((s, i) => {
      let c = null, locked = false, nomana = false, cnt = '';
      if (i < 5) {
        const ab = G.abilities[i];
        if (!ab) { locked = true; }
        else {
          const A = ABILITIES[ab];
          locked = me.lvl < A.lvl;
          nomana = st.mp < A.cost;
          c = cdFor(ab);
          const g = G.gcd > now ? { end: G.gcd, dur: 900 } : null;
          if (!c || (g && g.end > c.end)) c = g || c;
        }
      } else if (i === 5 || i === 6) {
        const k = i === 5 ? 'hpot' : 'mpot';
        c = cdFor('item:' + k);
        cnt = me.inv.reduce((n, it) => n + (it && it.id.startsWith(k) ? it.n : 0), 0) || '';
        locked = !cnt;
      } else if (i === 8) c = cdFor('dodge');
      else if (i === 9) { s.style.borderColor = me.mounted ? '#e8c170' : ''; }
      s.classList.toggle('locked', locked);
      s.classList.toggle('nomana', !locked && nomana);
      const cdEl = s.querySelector('.cd'), cdt = s.querySelector('.cdt');
      if (c) { const left = c.end - now; cdEl.style.setProperty('--p', (left / c.dur) * 100 + '%'); cdt.textContent = left > 1500 ? Math.ceil(left / 1000) : ''; }
      else { cdEl.style.setProperty('--p', '0%'); cdt.textContent = ''; }
      s.querySelector('.cnt').textContent = cnt;
    });
    // party frames
    const pm = G.pm || [];
    const pkey = JSON.stringify(pm.map(p => [p[0], p[2], p[4], p[8]]));
    if (pkey !== this.pkey) {
      this.pkey = pkey;
      $('partyFrames').innerHTML = pm.map(p => `<div class="party-member ${p[8] ? 'dead' : ''}" data-id="${p[0]}"><div class="nm"><span>${ARCH_ICON[p[7]] || ''} ${esc(p[1])}</span><span>${p[6] || ''}</span></div>
        <div class="bar hp"><div class="fill" style="width:${(p[2] / p[3]) * 100}%"></div><span></span></div><div class="bar mp"><div class="fill" style="width:${(p[4] / p[5]) * 100}%"></div><span></span></div></div>`).join('');
      $('partyFrames').querySelectorAll('.party-member').forEach(el => el.addEventListener('click', () => G.setTarget(+el.dataset.id || null)));
    }
    // clock & coords
    const t = G.world?.time ?? 0;
    const hh = Math.floor(t * 24), mm = Math.floor((t * 24 - hh) * 60);
    const night = t < 0.23 || t > 0.77;
    $('clock').textContent = `${night ? '🌙' : '☀️'} ${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')} · ${({ clear: 'Clear', rain: 'Rain', fog: 'Fog' })[G.world?.weather] || ''} · ${G.world?.online ?? 0} online`;
    const atL = Math.hypot(G.px - G.map.landing.x, G.pz - G.map.landing.z) < 90;
    if (atL !== this.atLanding) { this.atLanding = atL; if (this.zone || atL) this.updateZone(this.zone || {}); }
    $('coords').textContent = `${Math.round(G.px)}, ${Math.round(G.pz)} · Lv ${G.map.levelAt(G.px, G.pz)} lands`;
    this.updateTracker();
  }
  updateZone(z) {
    this.zone = z;
    if (this.atLanding) { $('zoneLabel').innerHTML = `<div class="zn">Wayfarer's Landing</div><div class="zs">🕊 Sanctuary · Waygate</div>`; return; }
    const h = this.G.world?.hearths.find(x => x.id === z.id);
    const s = h ? STAGES[h.stage] : z.stage;
    $('zoneLabel').innerHTML = `<div class="zn">${esc(z.name)}</div><div class="zs">${HEARTH_TYPES[z.type].icon} ${HEARTH_TYPES[z.type].name} · ${s}</div>`;
  }
  updateTracker() {
    const G = this.G, me = G.me;
    if (!me) return;
    const now = performance.now();
    if (now - (this.trackT || 0) < 500) return;
    this.trackT = now;
    let h = '';
    for (const hh of G.world?.hearths || []) {
      if (hh.siege) h += `<div class="track event"><h4>⚔ Siege of ${esc(hh.name)}</h4><p>${hh.siege.state === 'warmup' ? `Begins in ${fmtT(hh.siege.t)}` : `Battle! ${fmtT(hh.siege.t)} left · Hearthstone ${hh.hs ? Math.round((hh.hs[0] / hh.hs[1]) * 100) : 0}%`} · ${hh.siege.att} attackers / ${hh.siege.def} defenders</p></div>`;
      if (hh.warband) h += `<div class="track event"><h4>🔥 Warband: ${esc(hh.name)}</h4><p>${hh.warband.state === 'warn' ? `Assault in ${fmtT(hh.warband.t)}` : `${hh.warband.left} raiders remain · Hearthstone ${hh.hs ? Math.round((hh.hs[0] / hh.hs[1]) * 100) : 0}%`}</p></div>`;
    }
    if (G.tut && !G.tut.done) h += `<div class="track"><h4>📖 ${esc(G.tut.def.title)} ${G.tut.def.n > 1 ? `(${G.tut.n}/${G.tut.def.n})` : ''}</h4><p>${esc(G.tut.def.text)}</p></div>`;
    for (const q of me.quests) h += `<div class="track"><h4>📜 ${esc(q.title)}</h4><p>${q.item ? `${esc(ITEMS[q.item].name)}: ${Math.min(q.n, me.inv.reduce((s, it) => s + (it && it.id === q.item ? it.n : 0), 0))}/${q.n}` : `${q.have}/${q.n}`} · turn in at ${esc(q.hname)}</p></div>`;
    if (h !== this.trackH) { this.trackH = h; $('tracker').innerHTML = h; }
  }
  showDeath(m) {
    $('death').classList.remove('hidden');
    $('deathInfo').innerHTML = `${m.by ? `Slain by <b>${esc(m.by)}</b>.` : 'You have died.'} ${m.dropped ? 'Some of your materials were dropped where you fell.' : ''}<br><span class="muted">Experience debt: ${m.debt} (half of new experience repays it)</span>`;
    $('deathOpts').innerHTML = m.opts.map(o => `<button class="btn" data-w="${o.id}">${esc(o.label)}</button>`).join('');
    $('deathOpts').querySelectorAll('button').forEach(b => b.addEventListener('click', () => this.G.send({ t: 'respawn', where: b.dataset.w })));
  }
  hideDeath() { $('death').classList.add('hidden'); }
  showInvite(m) {
    const el = $('invitePrompt');
    el.classList.remove('hidden');
    el.innerHTML = `<div style="margin-bottom:8px">${esc(m.from)} invites you to ${m.type === 'guild' ? `join the guild <b>&lt;${esc(m.guild)}&gt;</b>` : 'join their party'}.</div><button class="btn green" id="invY">Accept</button> <button class="btn red" id="invN">Decline</button>`;
    const reply = ok => { this.G.send({ t: 'invite_reply', ok }); el.classList.add('hidden'); };
    $('invY').onclick = () => reply(true);
    $('invN').onclick = () => reply(false);
    clearTimeout(this.invT);
    this.invT = setTimeout(() => el.classList.add('hidden'), 55000);
  }

  // ------------------------------------------------------------ windows
  win(name, title, w, x, y) {
    if (this.wins[name]) return this.wins[name];
    const el = document.createElement('div');
    el.className = 'win hidden';
    el.style.width = w + 'px';
    el.style.left = (x < 0 ? window.innerWidth + x - w : x) + 'px';
    el.style.top = y + 'px';
    el.innerHTML = `<div class="win-title"><span class="wt">${title}</span><span class="x">✕</span></div><div class="win-tabs"></div><div class="win-body"></div>`;
    $('windows').appendChild(el);
    el.querySelector('.x').onclick = () => this.close(name);
    const bar = el.querySelector('.win-title');
    bar.addEventListener('mousedown', ev => {
      const ox = ev.clientX - el.offsetLeft, oy = ev.clientY - el.offsetTop;
      const mv = e => { el.style.left = e.clientX - ox + 'px'; el.style.top = Math.max(0, e.clientY - oy) + 'px'; };
      const up = () => { window.removeEventListener('mousemove', mv); window.removeEventListener('mouseup', up); };
      window.addEventListener('mousemove', mv); window.addEventListener('mouseup', up);
    });
    el.addEventListener('mousedown', () => { el.style.zIndex = ++this.z || (this.z = 30); });
    this.wins[name] = { el, body: el.querySelector('.win-body'), tabs: el.querySelector('.win-tabs'), title: el.querySelector('.wt') };
    return this.wins[name];
  }
  isOpen(name) { return this.wins[name] && !this.wins[name].el.classList.contains('hidden'); }
  open(name, opts = {}) {
    const defs = { inv: ['Bags', 420, -12, 300], char: ['Character', 440, 12, 120], town: ['Settlement', 620, 270, 70], map: ['World Map', 660, 200, 40], quests: ['Quests', 420, 60, 140], social: ['Party & Guild', 380, 80, 160], help: ['Guide to the Riftlands', 640, 200, 50], home: ['Homestead', 420, 300, 140] };
    const [title, w, x, y] = defs[name];
    const W = this.win(name, title, w, x, y);
    W.el.classList.remove('hidden');
    W.el.style.zIndex = ++this.z || (this.z = 30);
    if (name === 'town') {
      if (opts.id) this.town.id = opts.id;
      if (opts.tab) this.town.tab = opts.tab;
      const id = this.town.id || this.G.town || this.G.zone;
      this.town.id = id;
      if (id) this.G.send({ t: 'hearth', a: 'info', h: id });
    }
    if (name === 'social') this.G.send({ t: 'guild', a: 'info' });
    if (name === 'map') this.G.minimap.drawBigMap();
    this.render(name);
  }
  close(name) { if (this.wins[name]) this.wins[name].el.classList.add('hidden'); this.hideTip(); }
  toggle(name, opts) { if (this.isOpen(name)) this.close(name); else this.open(name, opts); }
  closeAll() { let any = false; for (const n of Object.keys(this.wins)) if (this.isOpen(n)) { this.close(n); any = true; } return any; }
  render(name) {
    if (!this.isOpen(name)) return;
    const W = this.wins[name];
    const fn = { inv: this.renderInv, char: this.renderChar, town: this.renderTown, map: this.renderMap, quests: this.renderQuests, social: this.renderSocial, help: this.renderHelp, home: this.renderHome }[name];
    fn.call(this, W);
  }
  refresh() { for (const n of ['inv', 'char', 'quests', 'social', 'home']) this.render(n); if (this.isOpen('town') && ['vendor', 'craft', 'market', 'trade', 'board', 'civic'].includes(this.town.tab)) this.render('town'); }

  // ---- bags
  renderInv(W) {
    const me = this.G.me;
    W.tabs.innerHTML = '';
    W.body.innerHTML = `<div class="grid" id="invGrid"></div><div class="row between" style="margin-top:8px"><span class="gold">💰 ${me.gold.toLocaleString()} gold</span><span class="muted small">Right-click: use / equip / sell / store · drag to move</span></div>`;
    const grid = W.body.querySelector('#invGrid');
    me.inv.forEach((it, i) => {
      const c = document.createElement('div');
      c.className = 'cell' + (it ? ` q${it.q || 0}` : '') + (this.selSlot === i ? ' sel' : '');
      c.draggable = !!it;
      if (it) c.innerHTML = `${ITEMS[it.id]?.icon || '?'}${it.n > 1 ? `<span class="cnt">${it.n}</span>` : ''}`;
      c.addEventListener('contextmenu', ev => { ev.preventDefault(); if (it) this.itemAction(i, ev.shiftKey); });
      c.addEventListener('click', () => { this.selSlot = this.selSlot === i ? null : i; this.render('inv'); if (this.isOpen('town')) this.render('town'); });
      c.addEventListener('dragstart', ev => ev.dataTransfer.setData('text/plain', String(i)));
      c.addEventListener('dragover', ev => { ev.preventDefault(); c.classList.add('drag-over'); });
      c.addEventListener('dragleave', () => c.classList.remove('drag-over'));
      c.addEventListener('drop', ev => { ev.preventDefault(); const a = +ev.dataTransfer.getData('text/plain'); if (a !== i) this.G.send({ t: 'swap', a, b: i }); });
      this.tip(c, () => this.itemTip(it));
      grid.appendChild(c);
    });
  }
  itemAction(i, shift) {
    const G = this.G, it = G.me.inv[i];
    if (!it) return;
    const d = ITEMS[it.id];
    if (this.isOpen('home')) return G.send({ t: 'home', a: 'store', slot: i });
    if (this.isOpen('town') && this.town.tab === 'vendor' && G.town) return G.send({ t: 'sell', slot: i, n: shift ? 1 : it.n });
    if (this.isOpen('town') && this.town.tab === 'market') { this.selSlot = i; this.render('town'); return; }
    if (this.isOpen('town') && this.town.tab === 'trade' && d.type === 'mat') { this.cargo[i] = this.cargo[i] ? 0 : it.n; this.render('town'); return; }
    if (d.type === 'gear' || d.type === 'use' || d.type === 'special') G.send({ t: 'use', slot: i });
  }

  // ---- character
  renderChar(W) {
    const me = this.G.me;
    W.tabs.innerHTML = '';
    const eqRows = SLOTS.map(s => {
      const it = me.eq[s];
      return `<div class="cell ${it ? 'q' + (it.q || 0) : ''}" data-slot="${s}">${it ? ITEMS[it.id].icon : '<span class="muted small">' + SLOT_NAMES[s] + '</span>'}</div><div>${it ? `<span style="color:${RARITY[it.q || 0].color}">${esc(ITEMS[it.id].name)}</span>` : `<span class="muted">${SLOT_NAMES[s]} — empty</span>`}</div>`;
    }).join('');
    const prof = k => {
      const xp = me.prof[k], l = profLevel(xp);
      const a = profXpFor(l), b = profXpFor(l + 1);
      return `<div class="row between"><span>${{ gather: '🪓 Gathering', process: '⚗️ Processing', craft: '🔨 Crafting' }[k]}</span><span class="pill">Lv ${l}</span></div><div class="progress"><div style="width:${l >= 40 ? 100 : ((xp - a) / (b - a)) * 100}%"></div></div>`;
    };
    const cit = me.citizen && this.G.world?.hearths.find(h => h.id === me.citizen);
    W.body.innerHTML = `
      <div class="row"><span style="font-size:34px">${ARCH_ICON[me.arch]}</span><div><div style="font:600 18px Georgia,serif;color:var(--gold)">${esc(me.name)}</div><div>Level ${me.lvl} ${esc(me.cls)}</div><div class="muted small">${ARCHETYPES[me.arch].name} (${ARCHETYPES[me.arch].role}) augmented by ${ARCHETYPES[me.sec].name}</div></div></div>
      <div class="card"><b style="color:var(--gold)">${AUGMENTS[me.sec].name}:</b> ${esc(AUGMENTS[me.sec].desc)}${me.arch === me.sec ? ' <i>Pure archetype: +8% power.</i>' : ''}</div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
        <div class="equip">${eqRows}</div>
        <div>
          <div class="kv"><b>Health</b><span>${me.stats.mhp}</span><b>Mana</b><span>${me.stats.mmp}</span><b>Power</b><span>${me.stats.power}</span><b>Armor</b><span>${me.stats.armor} (−${Math.round((1 - 100 / (100 + me.stats.armor)) * 100)}% dmg)</span><b>Critical</b><span>${me.stats.crit}%</span><b>Speed</b><span>${me.stats.speed}</span></div>
          <hr style="border-color:#3a3226">
          ${prof('gather')}${prof('process')}${prof('craft')}
          <hr style="border-color:#3a3226">
          <div class="kv small"><b>Citizenship</b><span>${cit ? esc(cit.name) : 'None'}</span><b>Respawn</b><span>${me.bind === 'landing' ? "Wayfarer's Landing" : me.bind === 'home' ? 'Homestead' : esc(this.G.world?.hearths.find(h => h.id === me.bind)?.name || me.bind)}</span><b>Infamy</b><span>${me.infamy}</span><b>XP debt</b><span>${me.debt}</span><b>Kills</b><span>${me.kills.kills} creatures · ${me.kills.pk} players</span><b>Deaths</b><span>${me.kills.deaths}</span><b>Caravans</b><span>${me.kills.caravans} delivered</span>${me.guild ? `<b>Guild</b><span>&lt;${esc(me.guild)}&gt;</span>` : ''}</div>
        </div>
      </div>`;
    W.body.querySelectorAll('.cell[data-slot]').forEach(c => {
      c.addEventListener('click', () => this.G.send({ t: 'unequip', slot: c.dataset.slot }));
      c.addEventListener('contextmenu', ev => { ev.preventDefault(); this.G.send({ t: 'unequip', slot: c.dataset.slot }); });
      this.tip(c, () => this.itemTip(me.eq[c.dataset.slot]));
    });
  }

  // ---- settlement
  setHinfo(h) {
    this.hinfo = h;
    if (this.town.id !== h.id && this.isOpen('town') && !h.here) return;
    this.town.id = h.id;
    this.render('town');
  }
  renderTown(W) {
    const G = this.G, h = this.hinfo && this.hinfo.id === this.town.id ? this.hinfo : null;
    if (!h) { W.body.innerHTML = '<div class="muted">Loading…</div>'; W.tabs.innerHTML = ''; return; }
    W.title.textContent = h.landing ? "Wayfarer's Landing" : `${h.name} — ${STAGES[h.stage]}`;
    const tabs = [['overview', 'Overview']];
    if (h.here) {
      if (h.board?.length || !h.landing) tabs.push(['board', 'Notice Board']);
      if (h.vendor?.length) tabs.push(['vendor', 'Vendor']);
      if (h.ptier || h.ctier) tabs.push(['craft', 'Crafting']);
      if (h.market) tabs.push(['market', 'Market']);
      if (h.trade) tabs.push(['trade', 'Trade Post']);
      if (!h.landing) tabs.push(['civic', 'Civic']);
      if (h.trainer) tabs.push(['trainer', 'Trainer']);
    }
    if (!h.landing && (h.siege || h.here)) tabs.push(['siege', 'Siege']);
    if (!tabs.some(t => t[0] === this.town.tab)) this.town.tab = 'overview';
    W.tabs.className = 'tabs';
    W.tabs.innerHTML = tabs.map(([k, n]) => `<div class="tab ${this.town.tab === k ? 'on' : ''}" data-t="${k}">${n}</div>`).join('');
    W.tabs.querySelectorAll('.tab').forEach(t => t.onclick = () => { this.town.tab = t.dataset.t; if (t.dataset.t === 'market') G.send({ t: 'mkt', a: 'get' }); this.render('town'); });
    const fn = { overview: this.tOverview, board: this.tBoard, vendor: this.tVendor, craft: this.tCraft, market: this.tMarket, trade: this.tTrade, civic: this.tCivic, trainer: this.tTrainer, siege: this.tSiege }[this.town.tab];
    const scroll = W.body.scrollTop;
    fn.call(this, W.body, h);
    W.body.scrollTop = scroll;
  }
  btn(el, sel, fn) { el.querySelectorAll(sel).forEach(b => b.addEventListener('click', () => fn(b))); }
  tOverview(el, h) {
    const G = this.G, me = G.me;
    if (h.landing) {
      el.innerHTML = `<p>The Waygate's anchor and the only true sanctuary in the Riftlands: <b>no player may harm another here</b>. Basic vendors, tier 1 stations, a market exchange and a trade post serve every newcomer.</p>
        <p class="muted">The Landing never grows. The Hearths do — and the world changes with them.</p>
        ${h.here ? `<button class="btn" id="bindL">Set respawn here</button>` : ''}`;
      el.querySelector('#bindL')?.addEventListener('click', () => G.send({ t: 'hearth', a: 'bind' }));
      return;
    }
    const T = HEARTH_TYPES[h.type];
    const next = STAGE_XP[h.stage + 1];
    const pct = next ? ((h.xp - STAGE_XP[h.stage]) / (next - STAGE_XP[h.stage])) * 100 : 100;
    const pips = STAGES.map((s, i) => `<span class="${i <= h.stage ? 'on' : i > h.cap ? 'cap' : ''}" title="${s}"></span>`).join('');
    const vassal = h.vassalOf ? G.world.hearths.find(x => x.id === h.vassalOf) : null;
    const vassals = G.world.hearths.filter(x => x.vassalOf === h.id);
    const isCit = me.citizen === h.id;
    el.innerHTML = `
      <div class="row"><span style="font-size:30px">${T.icon}</span><div><div style="font:600 18px Georgia,serif;color:${T.color}">${esc(h.name)} · ${T.name} Hearth</div><div class="muted small">${esc(T.desc)}</div></div></div>
      <div class="card"><div class="row between"><b>${STAGES[h.stage]}</b><span class="muted small">${Math.floor(h.xp).toLocaleString()} / ${next ? next.toLocaleString() : '—'} hearth XP</span></div>
        <div class="stage-pips">${pips}</div><div class="progress" style="margin-top:4px"><div style="width:${pct}%"></div></div>
        ${h.cap < 6 ? `<div class="small" style="color:#e08070;margin-top:4px">Vassal of ${esc(vassal?.name)}: capped at ${STAGES[h.cap]} until its overlord falls (10% of growth is tithed upward).</div>` : ''}
        ${vassals.length ? `<div class="small" style="color:#9fe0a0;margin-top:4px">Vassals: ${vassals.map(v => esc(v.name)).join(', ')}</div>` : ''}
        <div class="small muted" style="margin-top:4px">Next: ${esc(STAGE_UNLOCKS[Math.min(6, h.stage + 1)])}</div></div>
      <div class="kv"><b>Mayor</b><span>${h.mayor ? esc(h.mayor) : '<i class="muted">none</i>'}${h.termEnd != null && h.stage >= 3 ? ` <span class="muted small">(election in ${fmtT(h.termEnd)})</span>` : ''}</span>
        <b>Citizens</b><span>${h.citizens}</span><b>Treasury</b><span class="gold">${h.treasury.toLocaleString()}g</span><b>Tax rate</b><span>${h.tax}%</span>
        <b>Projects</b><span>${h.projects.length ? h.projects.map(p => PROJECTS[p].name).join(', ') : 'none'}${h.building ? ` · building ${PROJECTS[h.building.id].name} (${fmtT(h.building.left)})` : ''}</span>
        <b>Territory level</b><span>${h.lvl}</span>${h.immune ? `<b>Protected</b><span>No sieges for ${fmtT(h.immune)}</span>` : ''}</div>
      ${h.history?.length ? `<h4 style="color:var(--gold);margin:8px 0 2px">Chronicle</h4><div class="small muted">${h.history.slice(0, 6).map(x => esc(x.e)).join(' · ')}</div>` : ''}
      ${h.here ? `<div class="row" style="margin-top:10px">
        ${h.stage >= 2 ? (isCit ? `<button class="btn red" id="leaveC">Renounce citizenship</button>` : `<button class="btn green" id="joinC">Become a citizen (${40 * h.stage}g)</button>`) : '<span class="muted small">Citizenship opens at Hamlet (stage 2).</span>'}
        ${h.stage >= 1 ? `<button class="btn" id="bindH">Set respawn here</button>` : ''}
        <button class="btn" id="donate">Donate 100g</button></div>` : '<div class="muted small" style="margin-top:8px">Travel here to use its services.</div>'}`;
    el.querySelector('#joinC')?.addEventListener('click', () => G.send({ t: 'hearth', a: 'citizen' }));
    el.querySelector('#leaveC')?.addEventListener('click', () => { if (confirm('Renounce your citizenship?')) G.send({ t: 'hearth', a: 'leave' }); });
    el.querySelector('#bindH')?.addEventListener('click', () => G.send({ t: 'hearth', a: 'bind' }));
    el.querySelector('#donate')?.addEventListener('click', () => G.send({ t: 'hearth', a: 'donate', amt: 100 }));
  }
  tBoard(el, h) {
    const me = this.G.me;
    const mine = me.quests.filter(q => q.h === h.id);
    el.innerHTML = (h.board.length ? '' : '<p class="muted">No tasks are posted here.</p>') + h.board.map(o => {
      const taken = me.quests.find(q => q.id === o.id);
      return `<div class="card"><h4>${esc(o.title)}</h4><div>${esc(o.text)}</div><div class="row between small"><span class="muted">Reward: <span class="gold">${o.gold}g</span> · ${o.xp} XP · ${o.hxp} hearth XP</span>
        ${taken ? `<span class="pill">Accepted</span>` : `<button class="btn small" data-acc="${o.id}">Accept</button>`}</div></div>`;
    }).join('') + (mine.length ? `<h4 style="color:var(--gold)">Your tasks for ${esc(h.name)}</h4>` + mine.map(q => {
      const have = q.item ? me.inv.reduce((s, it) => s + (it && it.id === q.item ? it.n : 0), 0) : q.have;
      const done = have >= q.n;
      return `<div class="row between card"><span>${esc(q.title)} — ${Math.min(have, q.n)}/${q.n}</span><button class="btn small ${done ? 'green' : ''}" data-ti="${q.id}" ${done ? '' : 'disabled'}>Turn in</button></div>`;
    }).join('') : '') + '<p class="muted small">Board tasks refresh every 15 minutes. Completing them grows this hearth and (for Sanctums) earns devotion toward mayorship.</p>';
    this.btn(el, '[data-acc]', b => this.G.send({ t: 'quest', a: 'accept', id: b.dataset.acc }));
    this.btn(el, '[data-ti]', b => this.G.send({ t: 'quest', a: 'turnin', id: b.dataset.ti }));
  }
  tVendor(el, h) {
    const me = this.G.me;
    el.innerHTML = `<p class="muted small">Right-click items in your bags to sell them (Shift+right-click sells one). Prices include the local ${h.tax || 0}% tax, paid to the treasury.</p>
      <table class="list"><tr><th></th><th>Item</th><th>Price</th><th></th></tr>${h.vendor.map(([id, price]) => `<tr><td style="font-size:20px">${ITEMS[id].icon}</td><td class="vtip" data-id="${id}">${esc(ITEMS[id].name)}${ITEMS[id].lvl > 1 ? ` <span class="muted small">(lvl ${ITEMS[id].lvl})</span>` : ''}</td><td class="gold">${price}g</td>
      <td><button class="btn small" data-buy="${id}" ${me.gold < price ? 'disabled' : ''}>Buy</button>${ITEMS[id].stack > 1 ? ` <button class="btn small" data-buy5="${id}" ${me.gold < price * 5 ? 'disabled' : ''}>×5</button>` : ''}</td></tr>`).join('')}</table>`;
    this.btn(el, '[data-buy]', b => this.G.send({ t: 'buy', id: b.dataset.buy, n: 1 }));
    this.btn(el, '[data-buy5]', b => this.G.send({ t: 'buy', id: b.dataset.buy5, n: 5 }));
    el.querySelectorAll('.vtip').forEach(c => this.tip(c, () => this.itemTip({ id: c.dataset.id, n: 1, q: 0 })));
  }
  tCraft(el, h) {
    const G = this.G, me = G.me;
    const cnt = id => me.inv.reduce((s, it) => s + (it && it.id === id ? it.n : 0), 0);
    const pl = profLevel(me.prof.process), cl = profLevel(me.prof.craft);
    const home = G.atHome;
    const pt = Math.max(h.ptier || 0, home ? 2 : 0), ct = Math.max(h.ctier || 0, home ? 2 : 0);
    const filters = [['all', 'All'], ...Object.entries(STATIONS).map(([k, s]) => [k, s.name])];
    const list = Object.entries(RECIPES).filter(([, r]) => this.craftFilter === 'all' || r.st === this.craftFilter)
      .filter(([, r]) => r.tier <= Math.max(pt, ct) + 1)
      .sort((a, b) => a[1].tier - b[1].tier || a[1].st.localeCompare(b[1].st));
    el.innerHTML = `<div class="row small"><span>Stations here: processing <b>T${pt}</b> · crafting <b>T${ct}</b></span><span class="muted">(your skills: processing ${pl}, crafting ${cl})</span></div>
      <div class="row" style="flex-wrap:wrap">${filters.map(([k, n]) => `<button class="btn small" data-f="${k}" style="${this.craftFilter === k ? 'border-color:#e8c170' : ''}">${n}</button>`).join('')}</div>
      <div>${list.map(([id, r]) => {
        const out = ITEMS[r.out];
        const st = STATIONS[r.st];
        const avail = st.kind === 'process' ? pt : ct;
        const lvlReq = PROF_TIER_LVL[r.tier];
        const myL = r.skill === 'process' ? pl : cl;
        const mats = Object.entries(r.in).map(([m, k]) => `<span class="${cnt(m) >= k ? 'ok' : 'no'}">${k}× ${esc(ITEMS[m].name)} (${cnt(m)})</span>`).join(', ') + (r.gold ? `, <span class="${me.gold >= r.gold ? 'ok' : 'no'}">${r.gold}g</span>` : '');
        const maxN = Math.min(...Object.entries(r.in).map(([m, k]) => Math.floor(cnt(m) / k)), r.gold ? Math.floor(me.gold / r.gold) : 99);
        const can = avail >= r.tier && myL >= lvlReq && maxN > 0;
        const why = avail < r.tier ? `needs T${r.tier} ${st.name}` : myL < lvlReq ? `needs ${r.skill} ${lvlReq}` : '';
        return `<div class="recipe ${can ? '' : 'cant'}"><span class="ic rtip" data-id="${r.out}">${out.icon}</span><div class="rn"><div>${esc(out.name)}${r.n > 1 ? ` ×${r.n}` : ''} <span class="muted small">· ${st.name} · T${r.tier}</span> ${why ? `<span class="small" style="color:#e08070">${why}</span>` : ''}</div><div class="mats">${mats}</div></div>
          <button class="btn small" data-c="${id}" ${can ? '' : 'disabled'}>Make</button>${out.type !== 'gear' ? `<button class="btn small" data-cm="${id}" data-n="${maxN}" ${can && maxN > 1 ? '' : 'disabled'}>All (${Math.max(0, maxN)})</button>` : ''}</div>`;
      }).join('')}</div>`;
    this.btn(el, '[data-f]', b => { this.craftFilter = b.dataset.f; this.render('town'); });
    this.btn(el, '[data-c]', b => G.send({ t: 'craft', r: b.dataset.c, n: 1 }));
    this.btn(el, '[data-cm]', b => G.send({ t: 'craft', r: b.dataset.cm, n: +b.dataset.n }));
    el.querySelectorAll('.rtip').forEach(c => this.tip(c, () => this.itemTip({ id: c.dataset.id, n: 1, q: 0 })));
  }
  setMarket(m) { this.mkt = m; if (this.isOpen('town') && this.town.tab === 'market') this.render('town'); }
  tMarket(el, h) {
    const G = this.G, me = G.me, m = this.mkt;
    if (!m) { G.send({ t: 'mkt', a: 'get' }); el.innerHTML = 'Loading…'; return; }
    const sel = this.selSlot != null ? me.inv[this.selSlot] : null;
    const names = { landing: 'Landing', ...Object.fromEntries(G.world.hearths.map(x => [x.id, x.name])) };
    const priceRow = id => { const p = m.prices[id]; return p ? Object.entries(p).map(([sid, v]) => `${esc(names[sid])}: <span class="gold">${v}g</span>`).join(' · ') : '<span class="muted">no listings anywhere</span>'; };
    el.innerHTML = `<p class="muted small">Markets are <b>regional</b>: you only see what is listed in this settlement. Haul goods where they are scarce — or send them by caravan.</p>
      <table class="list"><tr><th></th><th>Item</th><th>Qty</th><th>Each</th><th>Seller</th><th></th></tr>
      ${m.list.length ? m.list.map(l => `<tr><td style="font-size:18px">${ITEMS[l.item.id].icon}</td><td class="mtip" data-l="${l.lid}" style="color:${RARITY[l.item.q || 0].color}">${esc(ITEMS[l.item.id].name)}</td><td>${l.item.n || 1}</td><td class="gold">${l.price}g</td><td>${esc(l.seller)}</td>
        <td>${l.seller === me.name ? `<button class="btn small red" data-cancel="${l.lid}">Cancel</button>` : `<button class="btn small" data-mb="${l.lid}" ${me.gold < l.price * (l.item.n || 1) ? 'disabled' : ''}>Buy all</button>${(l.item.n || 1) > 1 ? ` <button class="btn small" data-mb1="${l.lid}" ${me.gold < l.price ? 'disabled' : ''}>1</button>` : ''}`}</td></tr>`).join('') : '<tr><td colspan="6" class="muted">Nothing listed here.</td></tr>'}</table>
      <div class="card" style="margin-top:8px"><h4>Sell</h4>${sel ? `<div class="row">${ITEMS[sel.id].icon} <b>${esc(ITEMS[sel.id].name)}</b> <span class="muted">(have ${sel.n})</span></div>
        <div class="row">Qty <input class="field" id="mq" type="number" min="1" max="${sel.n}" value="${sel.n}" style="width:70px"> Price each <input class="field" id="mp" type="number" min="1" value="${Math.max(1, ITEMS[sel.id].value)}" style="width:90px"> <button class="btn" id="mlist">List (2% fee)</button></div>
        <div class="small">Prices elsewhere: ${priceRow(sel.id)}</div>` : '<span class="muted">Click (or right-click) an item in your bags to sell it here.</span>'}</div>`;
    el.querySelectorAll('.mtip').forEach(c => this.tip(c, () => { const l = m.list.find(x => x.lid === +c.dataset.l); return l && this.itemTip(l.item) + `<div class="small" style="margin-top:4px">Elsewhere: ${priceRow(l.item.id)}</div>`; }));
    this.btn(el, '[data-mb]', b => G.send({ t: 'mkt', a: 'buy', lid: +b.dataset.mb }));
    this.btn(el, '[data-mb1]', b => G.send({ t: 'mkt', a: 'buy', lid: +b.dataset.mb1, n: 1 }));
    this.btn(el, '[data-cancel]', b => G.send({ t: 'mkt', a: 'cancel', lid: +b.dataset.cancel }));
    el.querySelector('#mlist')?.addEventListener('click', () => { G.send({ t: 'mkt', a: 'list', slot: this.selSlot, n: +el.querySelector('#mq').value, price: +el.querySelector('#mp').value }); this.selSlot = null; });
  }
  tTrade(el, h) {
    const G = this.G, me = G.me;
    const dests = [{ id: 'landing', name: "Wayfarer's Landing", stage: 1 }, ...G.world.hearths].filter(d => d.id !== h.id && d.stage >= 1);
    if (!this.cargoDest || !dests.some(d => d.id === this.cargoDest)) this.cargoDest = dests[0]?.id;
    let value = 0;
    for (const [slot, n] of Object.entries(this.cargo)) { const it = me.inv[slot]; if (!it || !n || ITEMS[it.id].type !== 'mat') { delete this.cargo[slot]; continue; } value += ITEMS[it.id].value * Math.min(n, it.n); }
    const path = this.cargoDest ? roadPath(G.map, h.id, this.cargoDest) : null;
    const dh = G.world.hearths.find(x => x.id === this.cargoDest);
    const mult = path ? (1.2 + path.length / 350) * (dh?.type === 'market' ? 1.25 : 1) : 0;
    const mats = me.inv.map((it, i) => [it, i]).filter(([it]) => it && ITEMS[it.id].type === 'mat');
    el.innerHTML = `<p class="muted small">Load raw or processed materials onto a caravan and escort it along the roads. Goods are worth more the further they travel. <b>Anyone may attack your caravan</b> — if it is destroyed, its cargo spills onto the road for the taking. Stay within 45m or it halts.</p>
      <div class="row">Destination <select class="field" id="cdest">${dests.map(d => `<option value="${d.id}" ${d.id === this.cargoDest ? 'selected' : ''}>${esc(d.name)}${d.stage != null && d.id !== 'landing' ? ` (${STAGES[d.stage]})` : ''}</option>`).join('')}</select>
        <span class="muted small">${path ? `${Math.round(path.length)}m by road · ×${mult.toFixed(2)} value` : 'no road'}</span></div>
      <div class="card"><h4>Cargo (right-click materials in your bags, or tick below)</h4>
      ${mats.length ? mats.map(([it, i]) => `<label class="row small"><input type="checkbox" data-cg="${i}" ${this.cargo[i] ? 'checked' : ''}> ${ITEMS[it.id].icon} ${esc(ITEMS[it.id].name)} ×${it.n} <span class="muted">(${ITEMS[it.id].value * it.n}g)</span></label>`).join('') : '<span class="muted">You carry no materials.</span>'}</div>
      <div class="row"><label class="row small"><input type="checkbox" id="cins" ${this.cargoIns ? 'checked' : ''}> Insure (10% of value; refunds 60% if destroyed)</label></div>
      <div class="row between"><span>Cargo value <b class="gold">${value}g</b> → est. payout <b class="gold">${Math.round(value * mult)}g</b> <span class="muted small">(before destination tax)</span></span>
      <button class="btn green" id="claunch" ${value >= 30 && path && me.lvl >= 5 ? '' : 'disabled'}>Launch caravan (${10 + (this.cargoIns ? Math.ceil(value * 0.1) : 0)}g)</button></div>
      ${me.lvl < 5 ? '<div class="small" style="color:#e08070">Caravans require level 5.</div>' : ''}`;
    el.querySelector('#cdest').onchange = e => { this.cargoDest = e.target.value; this.render('town'); };
    el.querySelector('#cins').onchange = e => { this.cargoIns = e.target.checked; this.render('town'); };
    el.querySelectorAll('[data-cg]').forEach(c => c.onchange = () => { const i = +c.dataset.cg; this.cargo[i] = c.checked ? me.inv[i].n : 0; this.render('town'); });
    el.querySelector('#claunch').onclick = () => {
      G.send({ t: 'caravan', dest: this.cargoDest, ins: !!this.cargoIns, cargo: Object.entries(this.cargo).filter(([, n]) => n).map(([slot, n]) => ({ slot: +slot, n })) });
      this.cargo = {};
    };
  }
  tCivic(el, h) {
    const G = this.G, me = G.me;
    const T = HEARTH_TYPES[h.type];
    const isCit = me.citizen === h.id, isMayor = h.mayor === me.name;
    const method = { devotion: 'Devotion — the citizen who completes the most notice board tasks (and donations) here this term.', bid: 'Auction — the citizen with the highest total gold bid. Losing bids are refunded.', kills: 'Valor — the citizen with the most kills in this territory this term (outlaw bounties count triple).', vote: 'Popular vote — citizens vote among declared candidates.' }[T.election];
    let elect = '';
    if (h.stage < 3) elect = '<p class="muted">Mayors are elected once the hearth becomes a Village (stage 3).</p>';
    else {
      elect = `<div class="card"><h4>Election — ${fmtT(h.termEnd)} remaining</h4><div class="small">${method}</div>
        ${h.leaders?.length ? `<div class="small" style="margin-top:4px">Leading: ${h.leaders.map(([n, v]) => `${esc(n)} (${v})`).join(', ')}</div>` : ''}
        ${T.election === 'vote' ? `<div class="small" style="margin-top:4px">Candidates: ${h.candidates.length ? h.candidates.map(c => `${esc(c)} <b>${h.tally[c] || 0}</b> ${isCit ? `<button class="btn small" data-vote="${esc(c)}" ${h.votes === c ? 'disabled' : ''}>Vote</button>` : ''}`).join(' · ') : 'none yet'}</div>` : ''}
        ${isCit ? `<div class="row">${T.election === 'vote' && !h.candidates.includes(me.name) ? '<button class="btn small" id="run">Declare candidacy</button>' : ''}
          ${T.election === 'bid' ? `Your bid: <b class="gold">${h.myBid}g</b> <input class="field" id="bidAmt" type="number" value="100" min="1" style="width:80px"><button class="btn small" id="bid">Raise bid</button>` : ''}
          ${T.election === 'devotion' ? `Your devotion: <b>${h.myDevotion}</b>` : ''}${T.election === 'kills' ? `Your valor: <b>${h.myKills}</b>` : ''}</div>` : '<div class="small muted">Only citizens take part in elections.</div>'}</div>`;
    }
    const projects = Object.entries(PROJECTS).map(([k, p]) => `<tr><td><b>${p.name}</b><div class="small muted">${p.desc}</div></td><td class="gold">${p.cost}g</td><td>${h.projects.includes(k) ? '<span class="pill">Built</span>' : h.building?.id === k ? '<span class="pill">Building</span>' : isMayor ? `<button class="btn small" data-proj="${k}" ${h.treasury < p.cost || h.stage < p.minStage || h.building ? 'disabled' : ''}>Build</button>` : ''}</td></tr>`).join('');
    el.innerHTML = `${elect}
      ${isMayor ? `<div class="card"><h4>Mayor's Office</h4><div class="row">Tax rate <input type="range" id="tax" min="0" max="20" value="${h.tax}"> <b id="taxV">${h.tax}%</b> <button class="btn small" id="setTax">Set</button></div><div class="small muted">Taxes apply to vendor purchases, market sales and caravan deliveries here, and fund civic projects.</div></div>` : ''}
      <h4 style="color:var(--gold);margin:8px 0 4px">Civic projects ${h.stage < 3 ? '<span class="muted small">(Village+)</span>' : ''} · treasury <span class="gold">${h.treasury}g</span></h4>
      <table class="list">${projects}</table>
      <div class="card" style="margin-top:8px"><h4>Homestead deed</h4><div class="small">Own a home in the countryside of this hearth's territory: storage, tier 2 stations and a respawn point. ${h.stage >= 3 ? '' : '<span style="color:#e08070">Requires a Village (stage 3+).</span>'}</div>
        <button class="btn small" id="deed" ${h.stage >= 3 && me.gold >= 1500 && !me.homestead ? '' : 'disabled'}>Buy deed (1500g)</button>${me.homestead ? ' <span class="muted small">You already own a homestead.</span>' : ''}</div>`;
    this.btn(el, '[data-vote]', b => G.send({ t: 'hearth', a: 'vote', cand: b.dataset.vote }));
    this.btn(el, '[data-proj]', b => G.send({ t: 'hearth', a: 'project', id: b.dataset.proj }));
    el.querySelector('#run')?.addEventListener('click', () => G.send({ t: 'hearth', a: 'run' }));
    el.querySelector('#bid')?.addEventListener('click', () => G.send({ t: 'hearth', a: 'bid', amt: +el.querySelector('#bidAmt').value }));
    el.querySelector('#deed')?.addEventListener('click', () => G.send({ t: 'hearth', a: 'deed' }));
    const tax = el.querySelector('#tax');
    if (tax) { tax.oninput = () => (el.querySelector('#taxV').textContent = tax.value + '%'); el.querySelector('#setTax').onclick = () => G.send({ t: 'hearth', a: 'tax', v: +tax.value }); }
  }
  tTrainer(el) {
    const G = this.G, me = G.me;
    el.innerHTML = `<p>Your secondary archetype augments every ability you use. Retraining costs <b class="gold">${20 * me.lvl}g</b>.</p>` +
      ARCH_ORDER.map(a => `<div class="row between card"><div><b>${ARCH_ICON[a]} ${ARCHETYPES[a].name} — ${AUGMENTS[a].name}</b> <span class="muted">→ ${className(me.arch, a)}</span><div class="small muted">${AUGMENTS[a].desc}</div></div>
        ${a === me.sec ? '<span class="pill">Current</span>' : `<button class="btn small" data-sec="${a}">Retrain</button>`}</div>`).join('');
    this.btn(el, '[data-sec]', b => G.send({ t: 'hearth', a: 'trainer', sec: b.dataset.sec }));
  }
  tSiege(el, h) {
    const G = this.G, me = G.me;
    const s = h.siege;
    el.innerHTML = s ? `<div class="card"><h4>⚔ Siege declared by ${esc(s.by)}</h4><div>${s.state === 'warmup' ? `The battle begins in <b>${fmtT(s.t)}</b>.` : `Battle in progress — <b>${fmtT(s.t)}</b> remain. Hearthstone: ${h.hs ? `${h.hs[0]} / ${h.hs[1]}` : '?'}`}</div>
      <div>${s.att} attackers · ${s.def} defenders</div>
      <div class="row" style="margin-top:6px"><button class="btn red" id="jatt" ${me.citizen === h.id ? 'disabled' : ''}>Join attackers</button><button class="btn green" id="jdef">Join defenders</button></div>
      <div class="small muted">Inside the battlefield (130m) attackers and defenders may fight freely without gaining infamy. Attackers win by shattering the Hearthstone: the hearth is razed to the Wilds and its treasury plundered. Defenders win by holding until time runs out.</div></div>`
      : `<p>${esc(h.name)} is at peace.</p><p class="small muted">To besiege a hearth of stage 2 or higher, craft a <b>Siege Writ</b> (Workbench, tier 2) and use it inside the target hearth. A warning goes out to the whole world; the battle begins ${Math.round((G.cfg?.siegeWarmup || 180) / 60)} minutes later. ${h.immune ? `<br>This hearth is protected for ${fmtT(h.immune)}.` : ''}</p>`;
    el.querySelector('#jatt')?.addEventListener('click', () => G.send({ t: 'hearth', a: 'siege_join', side: 'att', h: h.id }));
    el.querySelector('#jdef')?.addEventListener('click', () => G.send({ t: 'hearth', a: 'siege_join', side: 'def', h: h.id }));
  }

  // ---- map
  renderMap(W) {
    W.tabs.innerHTML = '';
    if (!W.body.querySelector('#mapCanvas')) {
      W.body.innerHTML = `<canvas id="mapCanvas" width="640" height="640"></canvas><div class="legend"><span><i style="background:#fff"></i>You</span><span><i style="background:#7ab8ff"></i>Party</span><span><i style="background:#ff4a3a"></i>Outlaw (Bastion citizens)</span><span><i style="background:#f0d070"></i>Sanctum</span><span><i style="background:#60e090"></i>Market</span><span><i style="background:#ff6050"></i>Bastion</span><span><i style="background:#70a0ff"></i>Athenaeum</span><span>🏡 Homestead</span><span>Click a hearth for details</span></div>`;
      W.body.querySelector('#mapCanvas').addEventListener('click', ev => this.G.minimap.mapClick(ev));
    }
    this.G.minimap.drawBigMap();
  }

  // ---- quests
  renderQuests(W) {
    const G = this.G, me = G.me;
    W.tabs.innerHTML = '';
    const tut = G.tut && !G.tut.done ? `<div class="card"><h4>📖 ${esc(G.tut.def.title)}</h4><div>${esc(G.tut.def.text)}</div><div class="small muted">Progress ${G.tut.n}/${G.tut.def.n} · Reward ${G.tut.def.gold}g, ${G.tut.def.xp} XP</div></div>` : '';
    W.body.innerHTML = tut + (me.quests.length ? me.quests.map(q => `<div class="card"><h4>📜 ${esc(q.title)}</h4><div>${esc(q.text)}</div><div class="row between small"><span class="muted">${q.item ? '' : `Progress ${q.have}/${q.n} · `}Turn in at ${esc(q.hname)} · ${q.gold}g · ${q.xp} XP</span><button class="btn small red" data-ab="${q.id}">Abandon</button></div></div>`).join('') : '<p class="muted">No notice board tasks. Visit any Hearth (stage 0+) and open its Notice Board.</p>');
    this.btn(W.body, '[data-ab]', b => G.send({ t: 'quest', a: 'abandon', id: b.dataset.ab }));
  }

  // ---- social
  setGuild(g) { this.guildInfo = g; this.render('social'); }
  renderSocial(W) {
    const G = this.G, me = G.me;
    W.tabs.innerHTML = '';
    const p = me.party;
    const gi = this.guildInfo?.g;
    W.body.innerHTML = `<div class="card"><h4>Party</h4>${p ? p.members.map(m => `<div class="row between"><span>${ARCH_ICON[m.arch] || ''} ${esc(m.name)} ${m.name === p.leader ? '👑' : ''} <span class="muted small">${m.lvl ? 'lvl ' + m.lvl : 'offline'}</span></span>${p.leader === me.name && m.name !== me.name ? `<button class="btn small red" data-kick="${esc(m.name)}">Kick</button>` : ''}</div>`).join('') + '<button class="btn small red" id="pleave">Leave party</button>' : '<div class="muted">You are not in a party. Party members share experience, kill credit and group buffs, and can\'t harm each other.</div>'}
      <div class="row"><input class="field" id="pinv" placeholder="Player name" style="flex:1"><button class="btn small" id="pinvB">Invite</button></div></div>
      <div class="card"><h4>Guild</h4>${me.guild && gi ? `<div><b>&lt;${esc(me.guild)}&gt;</b> · leader ${esc(gi.leader)}</div><div class="small muted">${esc(gi.motd || '')}</div>
        <div class="small" style="margin:4px 0">${gi.members.map(m => `<span style="color:${m.on ? '#6fe08a' : '#777'}">${esc(m.n)}</span>`).join(', ')}</div>
        ${gi.leader === me.name ? `<div class="row"><input class="field" id="ginv" placeholder="Player name" style="flex:1"><button class="btn small" id="ginvB">Invite</button></div><div class="row"><input class="field" id="gmotd" placeholder="Message of the day" style="flex:1"><button class="btn small" id="gmotdB">Set</button></div>` : ''}
        <button class="btn small red" id="gleave">Leave guild</button>`
        : `<div class="muted small">Guild members are allies everywhere and auto-join each other's sieges.</div><div class="row"><input class="field" id="gname" placeholder="Guild name" style="flex:1"><button class="btn small" id="gcreate">Found (100g)</button></div>`}</div>`;
    const v = id => W.body.querySelector(id)?.value;
    W.body.querySelector('#pinvB').onclick = () => G.send({ t: 'party', a: 'invite', name: v('#pinv') });
    W.body.querySelector('#pleave')?.addEventListener('click', () => G.send({ t: 'party', a: 'leave' }));
    this.btn(W.body, '[data-kick]', b => G.send({ t: 'party', a: 'kick', name: b.dataset.kick }));
    W.body.querySelector('#gcreate')?.addEventListener('click', () => { G.send({ t: 'guild', a: 'create', name: v('#gname') }); setTimeout(() => G.send({ t: 'guild', a: 'info' }), 300); });
    W.body.querySelector('#ginvB')?.addEventListener('click', () => G.send({ t: 'guild', a: 'invite', name: v('#ginv') }));
    W.body.querySelector('#gmotdB')?.addEventListener('click', () => G.send({ t: 'guild', a: 'motd', msg: v('#gmotd') }));
    W.body.querySelector('#gleave')?.addEventListener('click', () => { if (confirm('Leave your guild?')) { G.send({ t: 'guild', a: 'leave' }); setTimeout(() => G.send({ t: 'guild', a: 'info' }), 300); } });
  }

  // ---- homestead
  setHome(m) { this.homeInfo = m; this.open('home'); }
  renderHome(W) {
    const G = this.G, m = this.homeInfo;
    W.tabs.innerHTML = '';
    if (!m) return;
    W.body.innerHTML = `<div class="small muted">Homestead in the lands of ${esc(m.hearth)} ${m.active ? '' : '<span style="color:#e08070">(dormant: the hearth has fallen below Village)</span>'}. Right-click items in your bags to store them; click stored items to take them.</div>
      <div class="grid" id="homeGrid" style="margin-top:6px"></div><div class="row" style="margin-top:8px"><button class="btn small" id="hbind">Recall here</button><button class="btn small" id="hcraft">Use workshop (T2)</button><button class="btn small red" id="habandon">Abandon</button></div>`;
    const grid = W.body.querySelector('#homeGrid');
    m.storage.forEach((it, i) => {
      const c = document.createElement('div');
      c.className = 'cell' + (it ? ` q${it.q || 0}` : '');
      if (it) c.innerHTML = `${ITEMS[it.id].icon}${it.n > 1 ? `<span class="cnt">${it.n}</span>` : ''}`;
      c.onclick = () => it && G.send({ t: 'home', a: 'take', slot: i });
      this.tip(c, () => this.itemTip(it));
      grid.appendChild(c);
    });
    W.body.querySelector('#hbind').onclick = () => G.send({ t: 'home', a: 'bind' });
    W.body.querySelector('#hcraft').onclick = () => { this.hinfo = { id: 'home', here: true, landing: false, ptier: 2, ctier: 2, name: 'Homestead', stage: 0, type: 'market', projects: [] }; this.town.id = 'home'; this.town.tab = 'craft'; const T = this.win('town', 'Settlement', 620, 270, 70); T.el.classList.remove('hidden'); this.tCraftOnly(); };
    W.body.querySelector('#habandon').onclick = () => { if (confirm('Abandon your homestead forever?')) G.send({ t: 'home', a: 'abandon' }); };
  }
  tCraftOnly() {
    const W = this.wins.town;
    W.title.textContent = 'Homestead Workshop';
    W.tabs.innerHTML = '';
    this.tCraft(W.body, this.hinfo);
  }

  // ---- help
  renderHelp(W) {
    W.tabs.innerHTML = '';
    W.body.innerHTML = `<div class="help">
      <h3>Controls</h3>
      <p><kbd>W A S D</kbd> move · <kbd>Mouse drag</kbd> turn camera · <kbd>Wheel</kbd> zoom · <kbd>Left-click</kbd> select · <kbd>Right-click</kbd> attack / interact · <kbd>Tab</kbd> next enemy · <kbd>Esc</kbd> clear target / close windows</p>
      <p><kbd>1</kbd>–<kbd>5</kbd> abilities · <kbd>6</kbd>/<kbd>7</kbd> potions · <kbd>R</kbd> auto-attack · <kbd>Shift</kbd> dodge roll · <kbd>Space</kbd> jump · <kbd>Z</kbd> mount · <kbd>E</kbd>/<kbd>F</kbd> interact</p>
      <p><kbd>I</kbd> bags · <kbd>C</kbd> character · <kbd>H</kbd> settlement · <kbd>M</kbd> map · <kbd>L</kbd> quests · <kbd>O</kbd> party & guild · <kbd>Enter</kbd> chat · <kbd>F1</kbd> this guide</p>
      <h3>Hearths: the living world</h3>
      <p>Every corner of the map belongs to one of eleven Hearths. Everything players do in a hearth's territory (killing monsters, gathering, crafting, completing its notice board tasks, delivering caravans) feeds its growth through seven stages: <b>Wilds → Encampment → Hamlet → Village → Town → City → Metropolis</b>. Each stage raises new buildings, unlocks vendors, stations, markets and citizenship, and changes the land: Hollows with Rift Shard bosses open at Village, and an Emberwyrm lairs near every City.</p>
      <p><b>Vassalage:</b> when a hearth reaches Village or higher, its road-neighbours become its vassals and cannot grow past one stage below it. The only way to free them is to raze the overlord, so where a city rises is a choice the server makes for everyone.</p>
      <p><b>Types:</b> Sanctums (devotion), Markets (trade), Bastions (war) and Athenaeums (knowledge) give citizens different bonuses and elect mayors differently. Mayors set taxes and spend the treasury on civic projects.</p>
      <h3>Sieges & warbands</h3>
      <p>Use a crafted <b>Siege Writ</b> inside a hearth (Hamlet or larger) to declare war. After a warning period, attackers and defenders clash; if the Hearthstone shatters, the hearth is razed to the Wilds and its treasury plundered. Monster warbands also assault Villages and greater; if they win, the hearth drops a stage.</p>
      <h3>Outlaws</h3>
      <p>Attacking another player flags you a <span style="color:#d08cff">Combatant</span> for 60s. Killing a player who did not fight back makes you an <span style="color:#ff5a4a">Outlaw</span>: you gain infamy, deal less damage, wardens hunt you, vendors refuse you, Bastion citizens can track you on their map, and you can drop gear on death. Burn off infamy by slaying monsters. Combatants who die drop fewer materials than peaceful players; the Landing is a strict sanctuary.</p>
      <h3>Artisanship & trade</h3>
      <p>Gather raw materials, process them at stations (Sawmill, Smelter, Tannery, Alchemy Lab), then craft gear at the Forge or Workbench. Higher tiers need higher-stage hearths. Skill above a recipe's requirement improves crafted quality. Markets are regional, so goods are worth more where they are scarce; caravans multiply cargo value with distance, but they can be ambushed.</p>
      <h3>Classes</h3>
      <p>Choose a primary archetype (your abilities) and a secondary archetype (an augment that changes all of them): 64 combinations. Retrain your secondary at any Hamlet's trainer.</p>
      ${this.G.dev ? '<h3>Developer mode</h3><p>Type <kbd>/dev</kbd> in chat for test commands (level, gold, items, hearth XP, warbands…).</p>' : ''}
    </div>`;
  }
}
