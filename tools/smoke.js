// Headless smoke test: connects bots, exercises combat/gathering/crafting/hearth/caravan flows.
import WebSocket from 'ws';
const URL = process.env.URL || 'ws://localhost:3000/ws';
const sleep = ms => new Promise(r => setTimeout(r, ms));

export function bot(name, arch = 'warrior', sec = 'cleric') {
  const ws = new WebSocket(URL);
  const b = { ws, name, ents: new Map(), defs: new Map(), msgs: [], me: null, id: 0, toasts: [], posSeq: 0 };
  b.send = m => ws.send(JSON.stringify(m));
  ws.on('message', raw => {
    const m = JSON.parse(raw);
    b.msgs.push(m.t);
    if (m.t === 'need_char') b.send({ t: 'create', arch, sec, color: '#aa8866' });
    if (m.t === 'welcome') b.id = m.id;
    if (m.t === 'me') b.me = m;
    if (m.t === 'toast') b.toasts.push(m.text);
    if (m.t === 'pos') { b.x = m.x; b.z = m.z; b.posSeq = m.seq || b.posSeq; }
    if (m.t === 'auth_err') console.log(name, 'AUTH ERR', m.msg);
    if (m.t === 's') {
      for (const [id, d] of Object.entries(m.d)) b.defs.set(+id, d);
      for (const e of m.e) b.ents.set(e[0], { id: e[0], x: e[1], z: e[2], hp: e[4], mhp: e[5], fl: e[6] });
      for (const id of m.g) { b.ents.delete(id); b.defs.delete(id); }
      const self = b.ents.get(b.id);
      if (self && b.x == null) { b.x = self.x; b.z = self.z; }
      b.hp = m.me[0];
    }
    if (m.t === 'hinfo') b.hinfo = m;
    if (m.t === 'mkt') b.mkt = m;
  });
  b.ready = new Promise(r => ws.on('open', () => { b.send({ t: 'auth', name, pass: 'test1234' }); r(); }));
  b.moveTo = async (x, z, speed = 6.5) => {
    for (let i = 0; i < 400; i++) {
      const dx = x - b.x, dz = z - b.z, d = Math.hypot(dx, dz);
      if (d < 1) return true;
      const step = Math.min(d, speed * 0.1);
      b.x += dx / d * step; b.z += dz / d * step;
      b.send({ t: 'mv', x: b.x, z: b.z, r: Math.atan2(dx, dz), ps: b.posSeq });
      await sleep(100);
    }
    return false;
  };
  return b;
}

if (process.argv[1].endsWith('smoke.js')) {
  const b = bot('Smoke' + Math.floor(Math.random() * 1000));
  await b.ready; await sleep(1500);
  console.log('me', b.me?.name, b.me?.cls, 'lvl', b.me?.lvl, 'hp', b.hp, 'pos', b.x?.toFixed(1), b.z?.toFixed(1));
  console.log('entities seen', b.ents.size, 'defs', b.defs.size);
  const kinds = {}; for (const d of b.defs.values()) kinds[d.k] = (kinds[d.k] || 0) + 1; console.log(kinds);
  // gather nearest resource
  const res = [...b.defs.entries()].filter(([, d]) => d.k === 'r' && d.av).map(([id]) => id);
  console.log('resources visible', res.length);
  // find nearest mob
  const mobs = [...b.ents.values()].filter(e => b.defs.get(e.id)?.k === 'm' && b.defs.get(e.id).fa === 'wild' && !(e.fl & 1));
  mobs.sort((a, c) => Math.hypot(a.x - b.x, a.z - b.z) - Math.hypot(c.x - b.x, c.z - b.z));
  console.log('mobs visible', mobs.length);
  if (mobs[0]) {
    const m = mobs[0];
    console.log('target', b.defs.get(m.id).n, 'lvl', b.defs.get(m.id).l, 'dist', Math.hypot(m.x - b.x, m.z - b.z).toFixed(1));
    await b.moveTo(m.x + 2, m.z + 2);
    b.send({ t: 'attack', id: m.id });
    b.send({ t: 'ab', ab: 'cleave', tgt: m.id });
    for (let i = 0; i < 40; i++) {
      await sleep(250);
      const e = b.ents.get(m.id);
      const mm = b.ents.get(m.id);
      if (mm && Math.hypot(mm.x - b.x, mm.z - b.z) > 3) { b.x = mm.x + 1.5; b.z = mm.z + 1.5; b.send({ t: 'mv', x: b.x, z: b.z, r: 0, ps: b.posSeq }); }
      if (i % 8 === 0) b.send({ t: 'ab', ab: 'cleave', tgt: m.id });
      if (!e || e.fl & 1) { console.log('mob died after', (i + 1) * 0.25, 's'); break; }
    }
  }
  await sleep(600);
  console.log('xp', b.me?.xp, 'gold', b.me?.gold, 'hp', b.hp, 'tut', b.me?.tut);
  b.send({ t: 'hearth', a: 'info', h: 'landing' });
  await sleep(300);
  console.log('toasts', b.toasts.slice(-6));
  console.log('msg types', [...new Set(b.msgs)].join(','));
  b.ws.close();
  await sleep(200);
  process.exit(0);
}
