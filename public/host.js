const app = document.getElementById('app'), controls = document.getElementById('controls');
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = v => '$' + v.toLocaleString('en-US', { minimumFractionDigits: v % 1 ? 2 : 0, maximumFractionDigits: 2 });
const post = async (url, data) => { const r = await fetch(url, { method: 'POST', body: JSON.stringify(data) }); const j = await r.json(); if (!r.ok) throw new Error(j.error); return j; };
let game = null, state = null, shown = '', muted = false, audio, anim = 0;
try { game = JSON.parse(sessionStorage.getItem('hostGame')); } catch {}

function tone(freq, at = 0, len = .12, type = 'square') {
  if (muted || !audio) return;
  const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + at;
  o.type = type; o.frequency.value = freq; g.gain.setValueAtTime(.08, t); g.gain.exponentialRampToValueAtTime(.001, t + len);
  o.connect(g).connect(audio.destination); o.start(t); o.stop(t + len);
}
const fanfare = () => [523, 659, 784, 1047].forEach((f, i) => tone(f, i * .12, .25));
function confetti(n = 60) {
  for (let i = 0; i < n; i++) {
    const e = document.createElement('span'); e.className = 'confetti'; e.textContent = ['💵', '⭐', '🎉', '🪙'][i % 4];
    e.style.left = Math.random() * 100 + 'vw'; e.style.animationDuration = 2 + Math.random() * 2 + 's'; e.style.animationDelay = Math.random() + 's';
    document.body.append(e); setTimeout(() => e.remove(), 5500);
  }
}
async function setup() {
  const { needsPassword } = await (await fetch('/config')).json();
  app.innerHTML = `<div class="marquee"><h1>HIGHER or LOWER<br><span class="gold">SHOWDOWN</span></h1></div><h2>Teacher setup</h2>
    ${needsPassword ? '<input id="pw" type="password" placeholder="Teacher password">' : ''}
    <select id="secs"><option value="15">15 seconds to answer</option><option value="20" selected>20 seconds to answer</option><option value="30">30 seconds to answer</option><option value="45">45 seconds to answer</option></select>
    <button id="go">Open the studio</button><p id="err"></p>`;
  document.getElementById('go').onclick = async () => {
    audio = new AudioContext();
    try {
      game = await post('/api/create', { password: document.getElementById('pw')?.value, seconds: +document.getElementById('secs').value });
      sessionStorage.setItem('hostGame', JSON.stringify(game)); connect();
    } catch (e) { document.getElementById('err').textContent = e.message; }
  };
}
function connect() {
  const es = new EventSource(`/events?code=${game.code}&key=${game.key}`);
  es.onmessage = e => { state = JSON.parse(e.data); state.endsAt = performance.now() + state.msLeft; render(); };
  es.onerror = () => { if (es.readyState === 2) { sessionStorage.removeItem('hostGame'); setup(); } };
}
const act = (action, extra) => post('/api/host', { code: game.code, key: game.key, action, ...extra }).catch(e => alert(e.message));

function race(players, limit = 10) {
  const max = Math.max(1, ...players.map(p => p.score));
  return `<div class="race">${players.slice(0, limit).map((p, i) => {
    const move = p.rankBefore ? p.rankBefore - (i + 1) : 0;
    return `<div class="lane"><b>${i + 1}</b><span>${esc(p.name)} ${p.streak >= 3 ? '🔥' : ''}${move > 0 ? ' ⬆️' : ''}</span><div class="track"><span class="runner" data-to="${4 + 92 * p.score / max}" style="left:4%">${p.avatar}</span></div><b class="gold">${p.score}</b></div>`;
  }).join('')}</div>`;
}
const runRace = () => setTimeout(() => document.querySelectorAll('.runner').forEach(r => (r.style.left = r.dataset.to + '%')), 50);
function scoreboard(players) {
  return `<ol class="board ${players.length > 10 ? 'many' : ''} ${players.length > 24 ? 'crowd' : ''}" style="--rows:${Math.ceil(players.length / (players.length > 24 ? 3 : players.length > 10 ? 2 : 1))}">${players.map((p, i) =>
    `<li class="${i < 3 ? 'top' : ''}"><b>${['🥇', '🥈', '🥉'][i] || i + 1}</b><span>${p.avatar} ${esc(p.name)}${p.streak >= 3 ? ' 🔥' : ''}</span><small>${p.last && p.last.points ? (p.last.points > 0 ? '+' : '') + p.last.points : ''}</small><strong>${p.score}</strong></li>`).join('')}</ol>`;
}
function versus(s) {
  return `<div class="versus">${s.items.map((it, i) => {
    const l = 'AB'[i], cls = s.phase === 'reveal' ? (s.winner === l ? 'win' : 'lose') : '';
    return `${i ? '<div class="vs">VS</div>' : ''}<div class="card ${l} ${cls}"><span class="letter">${l}</span><span class="emoji">${it.emoji}</span><h2>${esc(it.name)}</h2><p>${esc(it.detail)}</p>
      <div class="tag ${it.price === undefined ? 'hidden' : ''}" ${it.price === undefined ? '' : `data-price="${it.price}"`}>${it.price === undefined ? '$ ? ? ?' : '$0'}</div>
      ${s.tally ? `<p><b>${s.tally[l]}</b> picked ${l}</p>` : ''}</div>`;
  }).join('')}</div>`;
}
function rollPrices() {
  const tags = [...document.querySelectorAll('[data-price]')], t0 = performance.now();
  (function step(t) {
    const k = Math.min(1, (t - t0) / 1600);
    tags.forEach(el => { const v = +el.dataset.price; el.textContent = money(k < 1 ? Math.floor(v * k * k) : v); });
    if (k < 1) { if (Math.random() < .3) tone(300 + 600 * k, 0, .05); requestAnimationFrame(step); } else fanfare();
  })(t0);
}
function plinko(s) {
  const c = document.getElementById('board'); if (!c) return;
  const x = c.getContext('2d'), n = s.slots.length, w = c.width / n, top = 80, h = (c.height - top - 90) / s.rows, drops = s.drops || [];
  const run = ++anim, t0 = performance.now();
  (function frame(t) {
    if (run !== anim || !c.isConnected) return;
    x.clearRect(0, 0, c.width, c.height);
    x.fillStyle = '#fff';
    for (let r = 0; r < s.rows; r++) for (let i = 0; i <= n; i++) { x.beginPath(); x.arc((i + (r % 2 ? .5 : 0)) * w, top + r * h + h / 2, 5, 0, 7); x.fill(); }
    const landed = new Array(n).fill(0); let busy = false;
    x.textAlign = 'center'; x.textBaseline = 'middle';
    s.slots.forEach((v, i) => { x.fillStyle = v >= 500 ? '#e8456b' : v >= 300 ? '#14b8a6' : '#4b2a8a'; x.fillRect(i * w + 3, c.height - 70, w - 6, 64); x.fillStyle = '#fff'; x.font = 'bold 30px serif'; x.fillText(v, (i + .5) * w, c.height - 38); });
    drops.forEach((d, i) => {
      const k = Math.max(0, (t - t0 - (i % 12) * 220 - Math.floor(i / 12) * 500) / 330), last = d.path.length - 1;
      let px, py;
      if (k < last) {
        busy = true; const a = Math.floor(k), f = k - a;
        px = (d.path[a] + (d.path[a + 1] - d.path[a]) * f + .5) * w; py = top - 30 + a * h + h * f - Math.sin(f * Math.PI) * 22;
        if (k === 0) return;
      } else { px = (d.slot + .5) * w + (landed[d.slot] % 3 - 1) * 24; py = c.height - 95 - Math.floor(landed[d.slot] / 3) * 30; landed[d.slot]++; }
      x.font = '34px serif'; x.fillText(d.avatar, px, py);
      x.font = '13px sans-serif'; x.fillStyle = '#fff'; x.fillText(d.name, px, py - 24);
    });
    if (busy) { if (Math.random() < .12) tone(500 + Math.random() * 700, 0, .04, 'triangle'); requestAnimationFrame(frame); }
    else if (drops.length) {
      fanfare(); confetti();
      const best = [...drops].sort((a, b) => b.points - a.points).slice(0, 3);
      const el = document.getElementById('best'); if (el) el.textContent = 'Biggest drops: ' + best.map(d => `${d.avatar} ${d.name} +${d.points}`).join('   ');
    }
  })(t0);
}
function render() {
  const s = state, key = [s.phase, s.pairNo, s.round].join();
  const fresh = key !== shown; shown = key;
  const nextLabel = { lobby: 'Start the show ▶', intro: 'First pair ▶', question: 'Reveal now', reveal: 'Show scores ▶', scores: s.double ? 'Prize Drop ▶' : 'Next pair ▶', drop: 'DROP THE CHIPS ⬇', dropshow: 'Standings ▶', standings: s.round === s.rounds ? 'Crown the winner 🏆' : 'Next round ▶' }[s.phase];
  controls.innerHTML = `${nextLabel ? `<button id="next">${nextLabel}</button>` : ''}
    ${s.phase === 'question' ? `<button class="small" data-a="pause">${s.paused ? 'Resume' : 'Pause'}</button>` : ''}
    ${!['lobby', 'final'].includes(s.phase) ? '<button class="small" data-a="skipround">Skip round</button><button class="small" data-a="end">End game</button>' : ''}
    <button class="small" id="mute">${muted ? '🔇' : '🔊'}</button>${s.phase === 'final' ? '<button class="small" id="again">New game</button>' : ''}`;
  const n = document.getElementById('next'); if (n) { n.disabled = s.phase === 'lobby' && !s.count; n.onclick = () => { audio ||= new AudioContext(); n.disabled = true; act('next'); }; }
  controls.querySelectorAll('[data-a]').forEach(b => (b.onclick = () => { if (b.dataset.a === 'pause' || confirm(b.textContent + '?')) act(b.dataset.a); }));
  document.getElementById('mute').onclick = () => { muted = !muted; audio ||= new AudioContext(); render(); };
  const again = document.getElementById('again'); if (again) again.onclick = () => { sessionStorage.removeItem('hostGame'); location.reload(); };

  // Live counters update in place so animations are not restarted.
  if (!fresh && s.phase === 'question') { document.getElementById('count').textContent = `${s.answered} / ${s.count} locked in`; return; }
  if (!fresh && s.phase === 'drop') { document.getElementById('count').textContent = `${s.players.filter(p => p.dropped).length} / ${s.count} chips ready`; return; }
  if (!fresh && !['lobby', 'intro'].includes(s.phase)) return;
  const head = `<p class="gold">ROUND ${s.round}: ${esc(s.roundTitle)} • PAIR ${s.pairNo} OF ${s.total}${s.double ? ' • DOUBLE POINTS' : ''}</p>`;
  let html = '';
  if (s.phase === 'lobby') html = `<div class="marquee"><h1>COME ON DOWN!</h1></div><div class="lobby"><img class="qr" alt="QR code to join" src="/qr.svg?code=${s.code}"><div><h2>Scan, or go to<br><span class="gold">${esc(location.host)}</span></h2><div class="code">${s.code}</div></div></div>
    <h2>${s.count} contestants</h2><div class="chips">${s.players.map(p => `<button class="chip" data-kick="${p.id}" title="Remove">${p.avatar} ${esc(p.name)}</button>`).join('')}</div><p>Click a name to remove it.</p>`;
  if (s.phase === 'intro') html = `<div style="font-size:150px">${s.roundEmoji}</div><div class="marquee"><h1>ROUND ${s.round}<br><span class="gold">${esc(s.roundTitle)}</span></h1></div><h2>${esc(s.roundBlurb)}</h2><p>Join late: ${esc(location.host)} • code ${s.code}</p>`;
  if (s.phase === 'question') html = `${head}<h1>Which costs MORE?</h1>${versus(s)}<div class="timer"><i id="bar"></i></div><h2 id="count">${s.answered} / ${s.count} locked in</h2>`;
  if (s.phase === 'reveal') html = `${head}${versus(s)}`;
  if (s.phase === 'scores') html = `${head}<h1>🏆 Scoreboard</h1>${scoreboard(s.players)}`;
  if (s.phase === 'drop' || s.phase === 'dropshow') html = `<h1>💰 PRIZE DROP 💰</h1><h2 id="best">${s.phase === 'drop' ? 'Pick your drop spot on your device!' : 'Watch your chip...'}</h2><canvas id="board" width="1080" height="620"></canvas>${s.phase === 'drop' ? `<h2 id="count">${s.players.filter(p => p.dropped).length} / ${s.count} chips ready</h2>` : ''}`;
  if (s.phase === 'standings') html = `<h1>The race after round ${s.round}</h1>${race(s.players, 12)}`;
  if (s.phase === 'final') {
    const [a, b, c] = s.players, step = (p, place, h, delay) => p ? `<div class="step" style="height:${h}px;animation-delay:${delay}s"><span class="face">${p.avatar}</span><b>${esc(p.name)}</b><br>${p.score}<h1 class="gold">${place}</h1></div>` : '';
    html = `<div class="marquee"><h1>AND THE WINNER IS...</h1></div><div class="podium">${step(b, 2, 260, 1)}${step(a, 1, 330, 2)}${step(c, 3, 220, .2)}</div>${race(s.players, 60)}`;
  }
  app.innerHTML = html + '<div class="spacer"></div>';
  app.querySelectorAll('[data-kick]').forEach(b => (b.onclick = () => confirm('Remove ' + b.textContent + '?') && act('kick', { playerId: b.dataset.kick })));
  runRace();
  if (s.phase === 'reveal') rollPrices();
  if (s.phase === 'intro' && fresh) fanfare();
  if (s.phase === 'drop' || s.phase === 'dropshow') plinko(s);
  if (s.phase === 'final') { setTimeout(() => { confetti(150); fanfare(); }, 2500); }
}
(function tick() {
  const bar = document.getElementById('bar');
  if (bar && state) {
    const left = state.paused ? state.msLeft : Math.max(0, state.endsAt - performance.now());
    bar.style.width = (100 * left / (state.seconds * 1000)) + '%';
    const sec = Math.ceil(left / 1000); if (sec <= 5 && sec > 0 && sec !== tick.last && !state.paused) tone(880, 0, .08); tick.last = sec;
  }
  requestAnimationFrame(tick);
})();
game ? connect() : setup();
