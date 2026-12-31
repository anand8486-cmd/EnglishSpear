// List every fixed line the Tutor can say, by opening the app and collecting them.
// Lines made up on the spot (typed phrases, free talk, words in books, documents) aren't fixed.
//
// Usage: node tools/voice_lines.js uk lines.json      (needs Playwright)
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const [accent = 'uk', out = 'lines.json'] = process.argv.slice(2);

(async () => {
  const types = { '.js': 'text/javascript', '.html': 'text/html', '.json': 'application/json' };
  const server = http.createServer((req, res) => {
    const name = decodeURIComponent(req.url.split('?')[0]);
    const file = path.join(ROOT, name === '/' ? 'index.html' : path.normalize(name));
    if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'content-type': types[path.extname(file)] || 'application/octet-stream' });
    res.end(fs.readFileSync(file));
  }).listen(0, '127.0.0.1');
  await new Promise(r => server.once('listening', r));
  const browser = await chromium.launch();
  const context = await browser.newContext({ serviceWorkers: 'block' });
  await context.addInitScript(a => localStorage.setItem('rp_accent', a), accent);
  const page = await context.newPage();
  await page.route(u => u.hostname !== '127.0.0.1', r => r.abort()); // nothing leaves this computer
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.waitForTimeout(800);
  const found = await page.evaluate(() => {
    const groups = {};
    let group = '';
    const add = (...texts) => texts.flat(9).forEach(t => {
      if (typeof t === 'string' && t.trim()) (groups[group] = groups[group] || new Set()).add(t);
    });
    // Everything in the guide: press each button and note what it would say.
    group = 'guide';
    speakBritish = t => { add(t); return Promise.resolve(); };
    playSound = (sym, word) => { if (word) add(word); return Promise.resolve(); };
    openDock = d => add(d.items.map(i => i.text));
    practiseDrill = t => add(t);
    goPage('guide');
    document.querySelectorAll('#page-guide .guide-section-header, #page-guide .guide-section-head').forEach(b => { try { b.click(); } catch (e) {} });
    document.querySelectorAll('#page-guide button, #page-guide .tappable, #page-guide .sound-card, #page-guide .ipa-key, #page-guide [onclick]').forEach(b => {
      if (!/toggle|header/i.test(b.className)) try { b.click(); } catch (e) {}
    });
    const us = accent === 'us', ax = x => us ? usExam(x) : x;
    group = 'practice'; add(PHRASES.map(p => p.text), WORDS.map(w => [w.w, w.ex]), placement().map(q => q[4]));
    group = 'levels'; LEVELS.forEach(l => l.talk || l.sessions.forEach(s => add(s.items)));
    group = 'games';
    add(soundDrills().map(d => [d.pairs || d.words, d.phrases]));
    add((us ? STRESS_WORDS_US : STRESS_WORDS).map(x => x.w), (us ? SILENT_WORDS_US : SILENT_WORDS).map(x => x.w));
    add(Object.keys(SPELL_WORDS).map(k => (us ? spellList(k) : SPELL_WORDS[k].map(([w, m, ex]) => ({ w, ex }))).map(x => [x.w, x.ex])));
    group = 'exams';
    add(IELTS_P1.map(ax).map(x => x.qs), TOEFL_INTERVIEW.map(ax).map(x => x.qs), TOEFL_REPEAT.map(ax).map(x => x.lines));
    add(IELTS_P2.map(ax).map(c => [c.card, c.p3, c.card + ' You should say: ' + c.say.join(', ') + ', ' + c.explain]));
    return Object.fromEntries(Object.entries(groups).map(([k, v]) => [k, [...v]]));
  });
  await browser.close();
  server.close();
  const lines = [...new Set(Object.values(found).flat())];
  fs.writeFileSync(out, JSON.stringify(lines, null, 1));
  console.log(Object.entries(found).map(([k, v]) => k + ' ' + v.length).join(', '), '| different lines', lines.length, '| characters', lines.join('').length);
})();
