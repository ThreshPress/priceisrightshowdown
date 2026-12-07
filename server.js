// Higher or Lower Showdown: live classroom game. No npm dependencies.
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const QRCode = require('./vendor/qr'), QRLevel = require('./vendor/qr/QRErrorCorrectLevel');
const ROUNDS = JSON.parse(fs.readFileSync(path.join(__dirname, 'game-data.json'), 'utf8'));
const PORT = process.env.PORT || 3000, HOST_PASSWORD = process.env.HOST_PASSWORD || '';
const SLOTS = [100, 300, 50, 500, 0, 500, 50, 300, 100], ROWS = 8;
const AVATARS = ['🦬','🐸','🦊','🐼','🐙','🦄','🐯','🐧','🦖','🐝','🦉','🐺','🐨','🦈','🐢','🦅','🐷','🦝','🐲','👾','🤖','👻','🤠','🥷'];
const BLOCKED = /(fuck|shit|bitch|cunt|nigg|penis|vagina|porn|nazi|hitler|retard)|\b(ass|asshole|dick|cock|fag|rape|sex)\b/i;
const games = new Map();
const total = ROUNDS.reduce((n, r) => n + r.pairs.length, 0);
const id = () => crypto.randomBytes(12).toString('hex');

function newGame(seconds) {
  let code; do code = String(crypto.randomInt(1000, 10000)); while (games.has(code));
  const g = { code, key: id(), seconds, phase: 'lobby', r: 0, p: 0, players: new Map(), hosts: new Set(), deadline: 0, timer: null, drops: [], paused: false, touched: Date.now() };
  games.set(code, g); return g;
}
const pair = g => ROUNDS[g.r].pairs[g.p];
const pairNo = g => ROUNDS.slice(0, g.r).reduce((n, r) => n + r.pairs.length, 0) + g.p + 1;
const isFinalPair = g => g.p === ROUNDS[g.r].pairs.length - 1;
const winner = ([a, b]) => (a.price > b.price ? 'A' : 'B');
const ranked = g => [...g.players.values()].sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
const pub = p => ({ id: p.id, name: p.name, avatar: p.avatar, score: p.score, streak: p.streak, online: p.streams.size > 0 });

// Prices are only ever sent once a pair has been revealed.
function view(g, player) {
  const v = { code: g.code, phase: g.phase, round: g.r + 1, rounds: ROUNDS.length, roundTitle: ROUNDS[g.r].title, roundBlurb: ROUNDS[g.r].blurb, roundEmoji: ROUNDS[g.r].emoji,
    pairNo: pairNo(g), total, double: isFinalPair(g), seconds: g.seconds, msLeft: Math.max(0, g.deadline - Date.now()), paused: g.paused, count: g.players.size, slots: SLOTS, rows: ROWS };
  if (g.phase === 'question' || g.phase === 'reveal') {
    const strip = ({ emoji, name, detail, price }) => ({ emoji, name, detail, ...(g.phase === 'reveal' ? { price } : {}) });
    v.items = pair(g).map(strip);
    v.answered = [...g.players.values()].filter(p => p.choice).length;
    if (g.phase === 'reveal') {
      v.winner = winner(pair(g));
      v.tally = { A: 0, B: 0 }; for (const p of g.players.values()) if (p.choice) v.tally[p.choice]++;
    }
  }
  if (player) {
    const rank = ranked(g).indexOf(player) + 1;
    v.me = { ...pub(player), rank, choice: player.choice, risk: player.risk, last: g.phase === 'reveal' ? player.last : null,
      column: player.column, drop: g.phase === 'dropshow' ? g.drops.find(d => d.id === player.id) || null : null, chipMult: player.chipMult };
  } else {
    v.players = ranked(g).map(p => ({ ...pub(p), last: p.last, rankBefore: p.rankBefore, dropped: p.column !== null }));
    if (g.phase === 'dropshow') v.drops = g.drops;
  }
  return v;
}
const send = (res, data) => res.write(`data: ${JSON.stringify(data)}\n\n`);
function broadcast(g) {
  g.touched = Date.now();
  if (g.hosts.size) { const v = view(g); for (const res of g.hosts) send(res, v); }
  for (const p of g.players.values()) if (p.streams.size) { const v = view(g, p); for (const res of p.streams) send(res, v); }
}
function arm(g, ms) { clearTimeout(g.timer); g.deadline = Date.now() + ms; g.timer = setTimeout(() => reveal(g), ms); }
function ask(g) {
  g.phase = 'question'; g.paused = false;
  for (const p of g.players.values()) { p.choice = null; p.risk = false; p.last = null; p.ms = 0; }
  arm(g, g.seconds * 1000); broadcast(g);
}
function reveal(g) {
  if (g.phase !== 'question') return;
  clearTimeout(g.timer); g.phase = 'reveal'; g.paused = false;
  ranked(g).forEach((p, i) => (p.rankBefore = i + 1));
  const win = winner(pair(g)), base = isFinalPair(g) ? 200 : 100;
  for (const p of g.players.values()) {
    let points = 0; const correct = p.choice === win;
    if (correct) {
      p.streak++; p.roundRight++;
      points = base + Math.round(50 * p.ms / (g.seconds * 1000)) + Math.min(100, Math.max(0, p.streak - 2) * 25);
      if (p.risk) points *= 2;
    } else {
      p.streak = 0;
      if (p.choice && p.risk) points = -Math.min(p.score, base);
    }
    p.score += points; p.last = { correct, points, answered: !!p.choice, risk: p.risk };
  }
  broadcast(g);
}
function startDrop(g) {
  g.phase = 'drop'; g.drops = [];
  const n = ROUNDS[g.r].pairs.length;
  for (const p of g.players.values()) { p.column = null; p.chipMult = p.roundRight >= Math.ceil(n * 2 / 3) ? 2 : 1; }
  broadcast(g);
}
function releaseChips(g) {
  g.phase = 'dropshow';
  ranked(g).forEach((p, i) => (p.rankBefore = i + 1));
  g.drops = [...g.players.values()].map(p => {
    const start = p.column ?? crypto.randomInt(SLOTS.length);
    let x = start; const pathX = [x];
    for (let i = 0; i < ROWS; i++) { x += crypto.randomInt(2) ? 0.5 : -0.5; if (x < 0) x = 0.5; if (x > SLOTS.length - 1) x = SLOTS.length - 1.5; pathX.push(x); }
    const slot = Math.round(x + (x % 1 ? (crypto.randomInt(2) ? 0.01 : -0.01) : 0));
    pathX.push(slot);
    const points = SLOTS[slot] * p.chipMult; p.score += points;
    return { id: p.id, name: p.name, avatar: p.avatar, path: pathX, slot, points, mult: p.chipMult };
  });
  broadcast(g);
}
function next(g) {
  if (g.phase === 'lobby') { if (!g.players.size) return; g.phase = 'intro'; }
  else if (g.phase === 'intro') { for (const p of g.players.values()) p.roundRight = 0; return ask(g); }
  else if (g.phase === 'question') return reveal(g);
  else if (g.phase === 'reveal') { if (isFinalPair(g)) return startDrop(g); g.p++; return ask(g); }
  else if (g.phase === 'drop') return releaseChips(g);
  else if (g.phase === 'dropshow') g.phase = 'standings';
  else if (g.phase === 'standings') { if (g.r === ROUNDS.length - 1) g.phase = 'final'; else { g.r++; g.p = 0; g.phase = 'intro'; } }
  broadcast(g);
}
function hostAction(g, { action, playerId }) {
  if (action === 'next') next(g);
  else if (action === 'pause' && g.phase === 'question') {
    if (g.paused) { g.paused = false; arm(g, g.left); } else { g.paused = true; g.left = Math.max(1000, g.deadline - Date.now()); clearTimeout(g.timer); g.deadline = Date.now() + g.left; }
    broadcast(g);
  } else if (action === 'skipround' && g.phase !== 'lobby' && g.phase !== 'final') {
    clearTimeout(g.timer);
    if (g.r === ROUNDS.length - 1) g.phase = 'final'; else { g.r++; g.p = 0; g.phase = 'intro'; }
    broadcast(g);
  } else if (action === 'end') { clearTimeout(g.timer); g.phase = 'final'; broadcast(g); }
  else if (action === 'kick') {
    const p = g.players.get(playerId);
    if (p) { for (const res of p.streams) { send(res, { phase: 'kicked' }); res.end(); } g.players.delete(playerId); broadcast(g); }
  }
}
function join(g, name) {
  name = String(name || '').replace(/[^\p{L}\p{N} _.\-!']/gu, '').trim().slice(0, 14);
  if (!name) return { error: 'Type a name first.' };
  if (BLOCKED.test(name.replace(/[ _.\-!']/g, '')) || BLOCKED.test(name)) return { error: 'Pick a school-friendly name.' };
  if (g.players.size >= 60) return { error: 'This game is full.' };
  if ([...g.players.values()].some(p => p.name.toLowerCase() === name.toLowerCase())) return { error: 'That name is taken.' };
  const used = new Set([...g.players.values()].map(p => p.avatar)), free = AVATARS.filter(a => !used.has(a));
  const pool = free.length ? free : AVATARS;
  const p = { id: id().slice(0, 8), token: id(), name, avatar: pool[crypto.randomInt(pool.length)], score: 0, streak: 0, roundRight: 0, choice: null, risk: false, ms: 0, last: null, column: null, chipMult: 1, rankBefore: 0, streams: new Set() };
  g.players.set(p.id, p); broadcast(g);
  return { token: p.token };
}
const byToken = (g, t) => [...g.players.values()].find(p => p.token === t);
function qrSvg(text) {
  const q = new QRCode(-1, QRLevel.M); q.addData(text); q.make();
  const n = q.getModuleCount(); let d = '';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) d += `M${x + 4} ${y + 4}h1v1h-1z`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n + 8} ${n + 8}" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="#fff"/><path d="${d}" fill="#000"/></svg>`;
}
const FILES = { '/': 'play.html', '/host': 'host.html', '/style.css': 'style.css', '/play.js': 'play.js', '/host.js': 'host.js' };
const TYPES = { html: 'text/html', css: 'text/css', js: 'text/javascript' };
const json = (res, status, data) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(data)); };
function body(req) {
  return new Promise((ok, bad) => {
    let s = ''; req.on('data', c => { s += c; if (s.length > 2000) { bad(new Error('too big')); req.destroy(); } });
    req.on('end', () => { try { ok(JSON.parse(s || '{}') || {}); } catch (e) { bad(e); } });
  });
}
let failures = [];
const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://x'), q = url.searchParams;
    if (req.method === 'GET') {
      if (Object.hasOwn(FILES, url.pathname)) {
        const f = FILES[url.pathname];
        res.writeHead(200, { 'Content-Type': TYPES[f.split('.').pop()] + '; charset=utf-8' });
        return res.end(fs.readFileSync(path.join(__dirname, 'public', f)));
      }
      if (url.pathname === '/config') return json(res, 200, { needsPassword: !!HOST_PASSWORD });
      const g = games.get(q.get('code'));
      if (url.pathname === '/qr.svg' && g) {
        const proto = String(req.headers['x-forwarded-proto'] || 'http').split(',')[0];
        res.writeHead(200, { 'Content-Type': 'image/svg+xml' });
        return res.end(qrSvg(`${proto}://${req.headers.host}/?code=${g.code}`));
      }
      if (url.pathname === '/events') {
        const isHost = g && q.get('key') === g.key, p = g && !isHost ? byToken(g, q.get('token')) : null;
        if (!isHost && !p) return json(res, 404, { error: 'Game not found.' });
        res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', 'X-Accel-Buffering': 'no' });
        const set = isHost ? g.hosts : p.streams; set.add(res);
        req.on('close', () => { set.delete(res); if (p && g.players.has(p.id)) broadcast(g); });
        send(res, view(g, p)); if (p) broadcast(g);
        return;
      }
    } else if (req.method === 'POST') {
      const b = await body(req);
      if (url.pathname === '/api/create') {
        failures = failures.filter(t => Date.now() - t < 60000);
        if (failures.length >= 10) return json(res, 429, { error: 'Too many tries. Wait a minute.' });
        if (HOST_PASSWORD && b.password !== HOST_PASSWORD) { failures.push(Date.now()); return json(res, 403, { error: 'Wrong teacher password.' }); }
        if (games.size >= 50) return json(res, 503, { error: 'Too many games running.' });
        const g = newGame([15, 20, 30, 45].includes(b.seconds) ? b.seconds : 20);
        return json(res, 200, { code: g.code, key: g.key });
      }
      const g = games.get(String(b.code));
      if (!g) return json(res, 404, { error: 'No game with that code.' });
      if (url.pathname === '/api/host') {
        if (b.key !== g.key) return json(res, 403, { error: 'Not the host.' });
        hostAction(g, b); return json(res, 200, {});
      }
      if (url.pathname === '/api/join') { const out = join(g, b.name); return json(res, out.error ? 400 : 200, out); }
      const p = byToken(g, b.token);
      if (!p) return json(res, 403, { error: 'Join again.' });
      if (url.pathname === '/api/answer') {
        if (g.phase !== 'question' || g.paused || p.choice || !['A', 'B'].includes(b.choice)) return json(res, 409, { error: 'Too late.' });
        p.choice = b.choice; p.risk = !!b.risk; p.ms = Math.max(0, g.deadline - Date.now());
        broadcast(g);
        const here = [...g.players.values()].filter(x => x.streams.size);
        if (here.length && here.every(x => x.choice)) reveal(g);
        return json(res, 200, {});
      }
      if (url.pathname === '/api/drop') {
        if (g.phase !== 'drop' || !Number.isInteger(b.column) || b.column < 0 || b.column >= SLOTS.length) return json(res, 409, { error: 'Not now.' });
        p.column = b.column; broadcast(g); return json(res, 200, {});
      }
    }
    json(res, 404, { error: 'Not found' });
  } catch (e) { if (!res.headersSent) json(res, 400, { error: 'Bad request' }); }
});
setInterval(() => { for (const g of games.values()) { for (const s of [g.hosts, ...[...g.players.values()].map(p => p.streams)]) for (const r of s) r.write(': ping\n\n'); } }, 20000).unref();
setInterval(() => { for (const [c, g] of games) if (Date.now() - g.touched > 6 * 3600e3) { clearTimeout(g.timer); games.delete(c); } }, 600000).unref();
server.listen(PORT, () => console.log(`Showdown running: http://localhost:${PORT}/host`));
