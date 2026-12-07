// Plays a whole game with a few simulated students in real browsers and saves screenshots.
const { chromium } = require(process.env.PLAYWRIGHT || 'playwright');
const { spawn } = require('child_process');
(async () => {
  const srv = spawn('node', [__dirname + '/../server.js'], { env: { ...process.env, PORT: '3199', HOST_PASSWORD: 'pw' } });
  await new Promise(r => srv.stdout.once('data', r));
  const url = 'http://localhost:3199', browser = await chromium.launch(), errors = [], out = process.env.SHOTS || '/tmp';
  const open = async (path, viewport) => { const p = await (await browser.newContext({ viewport })).newPage(); p.on('pageerror', e => errors.push(e.message)); p.on('dialog', d => d.accept()); await p.goto(url + path); return p; };
  try {
    const host = await open('/host', { width: 1366, height: 768 });
    await host.fill('#pw', 'bad'); await host.click('#go'); await host.getByText('Wrong teacher password').waitFor();
    await host.fill('#pw', 'pw'); await host.click('#go'); await host.locator('.code').waitFor();
    const code = await host.locator('.code').textContent(), students = [];
    for (const name of ['Ava', 'Ben', 'Cal', 'Dee', 'Eli', 'Fay']) {
      const s = await open('/?code=' + code, { width: 390, height: 800 });
      await s.fill('#name', name); await s.click('[data-av="🐸"]'); if (name === 'Ava') await s.screenshot({ path: out + '/join.png' }); await s.click('#join'); await s.getByText("You're in").waitFor(); students.push(s);
    }
    await host.getByText('6 contestants').waitFor(); await host.screenshot({ path: out + '/lobby.png' });
    let pairs = 0, drops = 0; const shot = new Set();
    const snap = async (name, page) => { if (!shot.has(name)) { shot.add(name); await page.screenshot({ path: `${out}/${name}.png` }); } };
    await host.click('#next');
    for (let round = 1; round <= 5; round++) {
      await host.getByRole('button', { name: 'First pair' }).click();
      while (true) {
        await students[0].locator('[data-c]').first().waitFor();
        await host.getByRole('button', { name: 'Reveal now' }).waitFor();
        if (!shot.has('question')) { await host.waitForTimeout(700); await snap('question', host); await snap('phone', students[0]); }
        for (let i = 0; i < students.length; i++) {
          if (i === 1) await students[i].click('#risk');
          await students[i].locator(`[data-c="${i % 2 ? 'B' : 'A'}"]`).click();
        }
        pairs++;
        const scores = host.getByRole('button', { name: 'Show scores' }); await scores.waitFor();
        if (!shot.has('reveal')) { await host.waitForTimeout(2500); await snap('reveal', host); }
        await scores.click(); await host.locator('.board li').nth(5).waitFor(); await snap('scores', host);
        const go = host.getByRole('button', { name: /Next pair|Prize Drop/ });
        const last = (await go.textContent()).includes('Prize'); await go.click();
        if (last) break;
        await host.getByRole('button', { name: 'Reveal now' }).waitFor();
      }
      await students[0].locator('[data-col="3"]').click();
      await host.getByRole('button', { name: 'DROP THE CHIPS' }).click(); drops++;
      if (drops === 1) { await host.waitForTimeout(5000); await snap('drop', host); }
      await host.getByRole('button', { name: 'Standings' }).click();
      const n = host.getByRole('button', { name: /Next round|Crown/ }); await n.waitFor();
      if (round === 1) { await host.waitForTimeout(2000); await snap('standings', host); }
      await n.click();
    }
    await host.getByText('AND THE WINNER').waitFor(); await host.waitForTimeout(4000); await snap('final', host);
    console.log({ pairs, drops, errors });
    if (errors.length || pairs !== 30) process.exitCode = 1;
  } finally { await browser.close(); srv.kill(); }
})().catch(e => { console.error(e); process.exit(1); });
