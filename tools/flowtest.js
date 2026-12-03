// End-to-end server flow test (requires server started with DEV=1).
import { bot } from './smoke.js';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const say = (b, m) => b.send({ t: 'chat', msg: m });
const rnd = Math.floor(Math.random() * 9000);
const A = bot('Alpha' + rnd, 'mage', 'rogue');
const B = bot('Bravo' + rnd, 'cleric', 'guardian');
const errs = [];
let world = null;
for (const b of [A, B]) b.ws.on('message', raw => { const m = JSON.parse(raw); if (m.t === 'toast' && m.kind === 'err') errs.push(b.name + ': ' + m.text); if (m.t === 'world') world = m; });
await A.ready; await B.ready; await sleep(1200);
const check = (cond, label) => console.log(cond ? 'PASS' : 'FAIL', label);

// --- dev setup
say(A, '/dev lvl 12'); say(A, '/dev gold 20000'); say(A, '/dev prof 8000');
say(B, '/dev lvl 12'); say(B, '/dev gold 5000');
await sleep(500);
check(A.me.lvl === 12, 'dev level up');

// --- hearth growth: pump h0 to stage 3
say(A, '/dev hxp h0 3100');
await sleep(2500);
const h0 = world.hearths.find(h => h.id === 'h0');
check(h0.stage === 3, `h0 reached Village (stage ${h0.stage})`);
const vassals = world.hearths.filter(h => h.vassalOf === 'h0').map(h => h.id + ' cap ' + h.cap);
console.log('   vassals of h0:', vassals.join(', '));

// --- travel to h0, become citizen
say(A, '/dev tph h0'); say(B, '/dev tph h0');
await sleep(800);
A.send({ t: 'hearth', a: 'citizen' });
await sleep(400);
check(A.me.citizen === 'h0', 'citizenship');
A.send({ t: 'hearth', a: 'info', h: 'h0' });
await sleep(400);
check(A.hinfo && A.hinfo.here && A.hinfo.board.length >= 3, `hearth info with ${A.hinfo?.board?.length} board offers, vendor ${A.hinfo?.vendor?.length} items, ctier ${A.hinfo?.ctier}`);

// --- crafting: process + craft
say(A, '/dev item ore2 20'); say(A, '/dev item hide2 10'); say(A, '/dev item log2 20'); say(A, '/dev item herb2 12');
await sleep(400);
A.send({ t: 'craft', r: 'ingot2', n: 8 }); A.send({ t: 'craft', r: 'leather2', n: 4 }); A.send({ t: 'craft', r: 'plank2', n: 8 }); A.send({ t: 'craft', r: 'ext2', n: 5 });
await sleep(400);
const cnt = id => A.me.inv.reduce((s, it) => s + (it && it.id === id ? it.n : 0), 0);
check(cnt('ingot2') === 8 && cnt('plank2') === 8, `processing ingot2=${cnt('ingot2')} plank2=${cnt('plank2')} ext2=${cnt('ext2')}`);
A.send({ t: 'craft', r: 'staff_2', n: 1 });
await sleep(400);
const staff = A.me.inv.find(it => it && it.id === 'staff_2');
check(!!staff, `crafted staff_2 quality ${staff?.q} stats ${JSON.stringify(staff?.s)}`);
const slot = A.me.inv.indexOf(staff);
A.send({ t: 'equip', slot });
await sleep(300);
check(A.me.eq.weapon?.id === 'staff_2', `equipped; power now ${A.me.stats.power}`);

// --- market
say(A, '/dev item log1 30'); await sleep(300);
const ls = A.me.inv.findIndex(it => it && it.id === 'log1');
A.send({ t: 'mkt', a: 'list', slot: ls, n: 10, price: 5 });
await sleep(300);
B.send({ t: 'mkt', a: 'get' });
await sleep(300);
const lst = B.mkt?.list.find(l => l.seller === A.name);
check(!!lst, 'market listing visible to other player');
const gb = B.me.gold;
B.send({ t: 'mkt', a: 'buy', lid: lst.lid });
await sleep(400);
check(B.me.gold === gb - 50 && B.me.inv.some(it => it && it.id === 'log1'), 'market purchase');

// --- caravan from h0 to landing
const ingotSlot = A.me.inv.findIndex(it => it && it.id === 'ingot2');
A.send({ t: 'caravan', dest: 'landing', cargo: [{ slot: ingotSlot, n: 4 }], ins: true });
await sleep(800);
const cv = [...A.defs.entries()].find(([, d]) => d.k === 'c');
check(!!cv, 'caravan spawned');

// --- PvP flagging: A attacks B outside safe zone (both at h0, not same party)
B.send({ t: 'hearth', a: 'bind' });
A.send({ t: 'attack', id: B.id });
A.send({ t: 'ab', ab: 'arcane_barrage', tgt: B.id });
await sleep(500);
check(A.me.flag === 'combat', `attacker flagged ${A.me.flag}`);

// --- party
A.send({ t: 'party', a: 'invite', name: B.name });
await sleep(200);
B.send({ t: 'invite_reply', ok: true });
await sleep(400);
check(A.me.party && A.me.party.members.length === 2, 'party formed');

// --- quests
const q = A.hinfo.board[0];
A.send({ t: 'quest', a: 'accept', id: q.id });
await sleep(300);
check(A.me.quests.length === 1, 'accepted board task ' + q.title);

// --- siege (B declares siege on h0 where A is citizen)
say(B, '/dev siegefast'); say(B, '/dev item writ 1');
await sleep(400);
const ws = B.me.inv.findIndex(it => it && it.id === 'writ');
B.send({ t: 'use', slot: ws });
await sleep(1500);
let sg = world.hearths.find(h => h.id === 'h0').siege;
check(sg && sg.state === 'warmup', 'siege declared');
await sleep(21000);
sg = world.hearths.find(h => h.id === 'h0').siege;
check(sg && sg.state === 'battle', 'siege battle started');
const hs = [...B.defs.entries()].find(([, d]) => d.k === 'hs');
B.send({ t: 'attack', id: hs[0] });
await sleep(4000);
const hse = B.ents.get(hs[0]);
check(hse && hse.hp < hse.mhp, `attacker damaging hearthstone ${hse?.hp}/${hse?.mhp}`);
say(B, '/dev siegeend');

// --- warband
say(A, '/dev warband h0');
await sleep(2000);
const wb = world.hearths.find(h => h.id === 'h0').warband;
check(!wb, 'warband blocked during siege');

// --- homestead
say(A, '/dev item deed 1'); await sleep(200);
say(A, `/dev tp ${(h0x => h0x)(0)} 0`);
await sleep(300);
console.log('errors seen:', errs.slice(-8));
process.exit(0);
