const app = document.getElementById('app');
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let me = null, state = null, risk = false, riskPair = 0;
try { me = JSON.parse(localStorage.getItem('showdown')); } catch {}
const save = () => { try { localStorage.setItem('showdown', JSON.stringify(me)); } catch {} };
const forget = () => { me = null; try { localStorage.removeItem('showdown'); } catch {} };
const post = async (url, data) => { const r = await fetch(url, { method: 'POST', body: JSON.stringify(data) }); const j = await r.json(); if (!r.ok) throw new Error(j.error); return j; };
const codeInUrl = new URLSearchParams(location.search).get('code');
if (me && codeInUrl && me.code !== codeInUrl) forget();

async function joinScreen(msg = '') {
  const { avatars } = await (await fetch('/config')).json();
  let avatar = avatars[Math.floor(Math.random() * avatars.length)];
  app.innerHTML = `<div class="marquee"><h1>HIGHER or LOWER<br><span class="gold">SHOWDOWN</span></h1></div>
    <input id="code" inputmode="numeric" maxlength="4" placeholder="Game code" value="${esc(codeInUrl || '')}">
    <input id="name" maxlength="14" placeholder="Your first name">
    <h2>Pick your character</h2><div class="avatars">${avatars.map(a => `<button type="button" data-av="${a}" aria-pressed="${a === avatar}">${a}</button>`).join('')}</div><button id="join">Come on down!</button><p id="err">${esc(msg)}</p>`;
  app.querySelectorAll('[data-av]').forEach(b => (b.onclick = () => {
    avatar = b.dataset.av;
    app.querySelectorAll('[data-av]').forEach(x => x.setAttribute('aria-pressed', x === b));
  }));
  document.getElementById('join').onclick = async () => {
    const code = document.getElementById('code').value.trim();
    try { const { token } = await post('/api/join', { code, name: document.getElementById('name').value, avatar }); me = { code, token }; save(); connect(); }
    catch (e) { document.getElementById('err').textContent = e.message; }
  };
}
function connect() {
  const es = new EventSource(`/events?code=${me.code}&token=${me.token}`);
  es.onmessage = e => {
    state = JSON.parse(e.data);
    if (state.phase === 'kicked') { es.close(); forget(); return joinScreen('The teacher removed that name.'); }
    render();
  };
  es.onerror = () => { if (es.readyState === 2) { forget(); joinScreen('That game has ended. Join the new one.'); } };
}
function render() {
  const s = state, m = s.me;
  if (riskPair !== s.pairNo) { risk = false; riskPair = s.pairNo; }
  const head = `<h2>${m.avatar} ${esc(m.name)}</h2><p><b class="gold">${m.score}</b> points • #${m.rank} of ${s.count} ${m.streak >= 3 ? `• 🔥 ${m.streak} in a row` : ''}</p>`;
  let body = '';
  if (s.phase === 'lobby') body = `<div style="font-size:130px">${m.avatar}</div><h1>You're in!</h1><p>Look for your character on the big screen.</p>`;
  if (s.phase === 'intro') body = `<div style="font-size:110px">${s.roundEmoji}</div><h1>${esc(s.roundTitle)}</h1><p>Eyes up front.</p>`;
  if (s.phase === 'question') {
    body = `<h2>Which costs MORE?</h2><div class="picks">${s.items.map((it, i) => { const l = 'AB'[i]; return `<button class="pick ${l} ${m.choice === l ? 'chosen' : ''}" data-c="${l}" ${m.choice || s.paused ? 'disabled' : ''}><b>${it.emoji}</b>${l}: ${esc(it.name)}<small>${esc(it.detail)}</small></button>`; }).join('')}</div>
      ${m.choice ? `<h2>Locked in ${m.risk ? '🎲 DOUBLE OR NOTHING' : '🔒'}</h2>` : `<button class="risk ${risk ? 'on' : ''}" id="risk">🎲 Double or Nothing: ${risk ? 'ON' : 'off'}</button><p>Tap this first if you're sure. Right = 2x. Wrong = lose points.</p>`}`;
  }
  if (s.phase === 'reveal') {
    const r = m.last || { points: 0 };
    body = `<div style="font-size:120px">${r.correct ? '🎉' : r.answered ? '😬' : '😴'}</div><h1>${r.correct ? 'CORRECT!' : r.answered ? 'Not this time' : 'No answer'}</h1><h1 class="gold">${r.points >= 0 ? '+' : ''}${r.points}</h1>`;
  }
  if (s.phase === 'drop') body = `<h1>💰 Prize Drop</h1><p>${m.chipMult === 2 ? 'Great round! Your chip is worth <b class="gold">DOUBLE</b>.' : 'Get 2 out of 3 right in a round for a double chip.'}</p><h2>Where should your chip drop?</h2>
    <div class="columns">${s.slots.map((_, i) => `<button data-col="${i}" ${m.column === i ? 'style="outline:6px solid #fff"' : ''}>${m.column === i ? m.avatar : '⬇ ' + (i + 1)}</button>`).join('')}</div><p>1 is far left, ${s.slots.length} is far right.</p>`;
  if (s.phase === 'scores') body = `<div style="font-size:120px">${m.avatar}</div><h1>You're #${m.rank}</h1><h2>${m.score} points</h2><p>See the scoreboard on the big screen.</p>`;
  if (s.phase === 'dropshow') body = `<div style="font-size:120px">👀</div><h1>Watch the big screen!</h1>`;
  if (s.phase === 'standings') body = `<div style="font-size:120px">${m.rank <= 3 ? '🏆' : '🏃'}</div><h1>You're #${m.rank}</h1>`;
  if (s.phase === 'final') body = `<div style="font-size:120px">${['🥇', '🥈', '🥉'][m.rank - 1] || '🎉'}</div><h1>You finished #${m.rank}</h1><h2>${m.score} points</h2>`;
  app.innerHTML = head + body;
  const rb = document.getElementById('risk'); if (rb) rb.onclick = () => { risk = !risk; render(); };
  app.querySelectorAll('[data-c]').forEach(b => (b.onclick = () => { navigator.vibrate?.(60); post('/api/answer', { ...me, choice: b.dataset.c, risk }).catch(() => {}); }));
  app.querySelectorAll('[data-col]').forEach(b => (b.onclick = () => post('/api/drop', { ...me, column: +b.dataset.col }).catch(() => {})));
}
me ? connect() : joinScreen();
