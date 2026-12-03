// Riftlands server: static file host + WebSocket game server + persistence.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { World, TICK_MS } from './world.js';
import { ARCHETYPES } from '../shared/data.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA = process.env.DATA_DIR || path.join(ROOT, 'data');
const PORT = +process.env.PORT || 3000;
const DEV = !!process.env.DEV;
fs.mkdirSync(DATA, { recursive: true });

// ---------------------------------------------------------------- persistence
function readJson(file, def) {
  try { return JSON.parse(fs.readFileSync(path.join(DATA, file), 'utf8')); } catch { return def; }
}
function writeJson(file, obj) {
  const tmp = path.join(DATA, file + '.tmp');
  fs.writeFileSync(tmp, JSON.stringify(obj));
  fs.renameSync(tmp, path.join(DATA, file));
}
const accounts = new Map(Object.entries(readJson('accounts.json', {})));
const state = readJson('world.json', {});

const cfg = {};
if (process.env.HEARTH_XP_MUL) cfg.hearthXpMul = +process.env.HEARTH_XP_MUL;
if (process.env.TERM_MINUTES) cfg.termMinutes = +process.env.TERM_MINUTES;
if (process.env.SIEGE_WARMUP) cfg.siegeWarmup = +process.env.SIEGE_WARMUP;
if (process.env.SIEGE_DURATION) cfg.siegeDuration = +process.env.SIEGE_DURATION;
const world = new World({ seed: state.seed ?? 7331, accounts, state, dev: DEV, cfg });

function save() {
  for (const p of world.players.values()) world.saveChar(p);
  writeJson('accounts.json', Object.fromEntries(accounts));
  writeJson('world.json', {
    seed: world.seed, dayTime: world.dayTime, hearths: world.serializeHearths(), homesteads: world.homesteads,
    guilds: world.guilds, landingMarket: world.landingMarket, nextListing: world.nextListing, nextHome: world.state.nextHome || 0,
  });
}

// ---------------------------------------------------------------- http
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };
const ROUTES = [
  ['/shared/', path.join(ROOT, 'shared')],
  ['/vendor/three/', path.join(ROOT, 'node_modules/three/build')],
  ['/', path.join(ROOT, 'client')],
];
const server = http.createServer((req, res) => {
  let url = decodeURIComponent((req.url || '/').split('?')[0]);
  if (url === '/') url = '/index.html';
  if (url === '/health') { res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ ok: true, online: world.players.size })); }
  for (const [prefix, dir] of ROUTES) {
    if (!url.startsWith(prefix)) continue;
    const file = path.resolve(dir, url.slice(prefix.length));
    if (!file.startsWith(dir + path.sep)) break;
    fs.readFile(file, (err, buf) => {
      if (err) { res.writeHead(404); return res.end('Not found'); }
      res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-cache' });
      res.end(buf);
    });
    return;
  }
  res.writeHead(404); res.end('Not found');
});

// ---------------------------------------------------------------- websocket
const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 64 * 1024 });
const hash = (pass, salt) => crypto.scryptSync(pass, salt, 32).toString('hex');

wss.on('connection', ws => {
  let acct = null;
  let player = null;
  const reply = m => ws.readyState === 1 && ws.send(JSON.stringify(m));
  ws.on('message', raw => {
    let m;
    try { m = JSON.parse(raw); } catch { return; }
    if (player) {
      try { world.handle(player, m); } catch (e) { console.error('handle error', m?.t, e); }
      return;
    }
    if (m.t === 'auth') {
      const name = String(m.name || '').trim();
      const pass = String(m.pass || '');
      if (!/^[A-Za-z][A-Za-z0-9]{2,15}$/.test(name)) return reply({ t: 'auth_err', msg: 'Names are 3-16 letters/digits and start with a letter.' });
      if (pass.length < 4) return reply({ t: 'auth_err', msg: 'Password must be at least 4 characters.' });
      const key = name.toLowerCase();
      let a = accounts.get(key);
      if (a) {
        if (hash(pass, a.salt) !== a.hash) return reply({ t: 'auth_err', msg: 'Wrong password for that name (or the name is taken).' });
      } else {
        const salt = crypto.randomBytes(12).toString('hex');
        a = { name, salt, hash: hash(pass, salt), char: null, created: Date.now() };
        accounts.set(key, a);
      }
      acct = a;
      if (!a.char) return reply({ t: 'need_char', name: a.name });
      return join();
    }
    if (m.t === 'create' && acct && !acct.char) {
      if (!ARCHETYPES[m.arch] || !ARCHETYPES[m.sec]) return reply({ t: 'auth_err', msg: 'Pick a primary and secondary archetype.' });
      const color = /^#[0-9a-fA-F]{6}$/.test(m.color) ? m.color : '#c0a080';
      acct.char = world.defaultChar(acct.name, m.arch, m.sec, color);
      return join();
    }
  });
  function join() {
    // one session per account
    const existing = world.byName.get(acct.name.toLowerCase());
    if (existing) {
      try { existing.ws.close(4000, 'Logged in elsewhere'); } catch { /* ignore */ }
      world.playerLeave(existing);
    }
    player = world.playerJoin(acct, ws);
  }
  ws.on('close', () => { if (player) { world.playerLeave(player); player = null; } });
  ws.on('error', () => {});
});

// ---------------------------------------------------------------- loop
setInterval(() => {
  try { world.tick(); } catch (e) { console.error('tick error', e); }
}, TICK_MS);
setInterval(() => { try { save(); } catch (e) { console.error('save error', e); } }, 30000);
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { try { save(); } catch (e) { console.error(e); } process.exit(0); });

server.listen(PORT, () => console.log(`Riftlands server listening on http://localhost:${PORT}${DEV ? ' (DEV mode)' : ''}`));
