// The home page picture (sky.js): follows the clock, only on the Play page, one picture loaded at a time, and the plain page when it can't load.
const { JSDOM, VirtualConsole } = require('jsdom'); const fs = require('fs'); const path = require('path').resolve(__dirname, '../..') + '/';
const errs = [], html = fs.readFileSync(path + 'index.html', 'utf8').replace(/<script src="([\w-]+\.js)(?:\?[^"]*)?"><\/script>/g, (m, f) => `<script>${fs.readFileSync(path + f, 'utf8')}</script>`);
const wait = ms => new Promise(r => setTimeout(r, ms)); let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const boot = async ({ hour = 12, saved, reduce, size = [1440, 900], broken } = {}) => {
  const asked = [], vc = new VirtualConsole(); vc.on('jsdomError', e => errs.push((e.stack || e.message).split('\n').slice(0, 3).join(' | ')));
  const dom = new JSDOM(html, { url: 'https://rift.test/?debug#play', runScripts: 'dangerously', pretendToBeVisual: true, virtualConsole: vc, beforeParse(w) {
    if (saved) for (const k in saved) w.localStorage.setItem('rift.' + k, JSON.stringify(saved[k]));
    w.innerWidth = size[0]; w.innerHeight = size[1]; w.testHour = hour; w.Date.prototype.getHours = () => w.testHour;
    const Real = w.Image; w.Image = function () { const im = new Real(); let src = ''; Object.defineProperty(im, 'src', { get: () => src, set(v) { src = v; if (/img\/sky/.test(v)) { asked.push(v.replace('img/sky/', '').replace('.webp', '')); setTimeout(() => broken ? im.onerror && im.onerror() : im.onload && im.onload(), 0); } } }); return im; };
    w.scrollTo = () => {}; w.HTMLCanvasElement.prototype.getContext = () => null; w.fetch = async () => ({ ok: true, body: null, text: async () => fs.readFileSync(path + 'cards.json', 'utf8') });
    w.matchMedia = q => ({ matches: !!reduce && /reduced-motion/.test(q), addEventListener() {} }); w.HTMLElement.prototype.scrollIntoView = () => {}; w.Element.prototype.animate = () => ({ finished: Promise.resolve(), cancel() {} }); } });
  for (let i = 0; i < 50 && !dom.window.__rift; i++) await wait(100); await wait(300); dom.window.asked = asked; return dom.window;
};
(async () => {
  const kinds = ['dawn', 'day', 'dusk', 'night'], miss = kinds.flatMap(t => ['wide', 'tall'].flatMap(s => [`${s}-${t}`, `${s}-${t}-glow`])).concat('thumbs').filter(f => !fs.existsSync(path + `img/sky/${f}.webp`)); ok(!miss.length, 'every picture is on disk' + (miss.length ? ': missing ' + miss : ''));
  let w = await boot({ hour: 13 }), doc = w.document; const Sky = w.eval('RiftSky'), time = () => doc.body.dataset.sky, at = h => { const d = new Date(2027, 0, 5, 12); d.getHours = () => h; return Sky.at(d); };
  ok([0, 4, 5, 8, 9, 16, 17, 19, 20, 23].map(at).join() === 'night,night,dawn,dawn,day,day,dusk,dusk,night,night', 'dawn from 5, day from 9, dusk from 5 PM, night from 8 PM');
  ok(time() === 'day' && doc.body.classList.contains('skyed') && doc.querySelector('.sky').getAttribute('aria-hidden') === 'true' && w.asked.join() === 'wide-day,wide-day-glow', 'the Play page shows the current time of day and loads only that picture');
  w.testHour = 21; doc.dispatchEvent(new w.Event('visibilitychange')); await wait(30); ok(time() === 'night', 'it changes with the clock while the page stays open');
  const click = s => { const x = doc.querySelector(s); if (!x) throw new Error('missing ' + s); x.dispatchEvent(new w.MouseEvent('click', { bubbles: true })); }, pick = v => { const r = doc.querySelector(`input[name="sky"][value="${v}"]`); r.checked = true; r.dispatchEvent(new w.Event('change', { bubbles: true })); };
  click('.nav [data-nav="decks"]'); ok(!doc.querySelector('.sky') && !doc.body.classList.contains('skyed'), 'other pages keep the plain background'); click('.nav [data-nav="play"]'); await wait(30); ok(time() === 'night', 'and it is back on Play');
  click('.nav .gear'); click('#tab-theme'); ok(doc.querySelectorAll('input[name="sky"]').length === 6 && doc.querySelector('input[name="sky"]:checked').value === 'auto', 'Settings offers the clock, each time of day, or none');
  pick('dusk'); await wait(30); ok(time() === 'dusk' && w.localStorage.getItem('rift.sky') === '"dusk"', 'a picked time stays, whatever the clock says'); pick('off'); ok(!doc.querySelector('.sky') && !doc.body.classList.contains('skyed'), 'None removes it'); pick('auto'); await wait(30); ok(time() === 'night', 'back to the clock');
  const S = w.__rift.S, L = w.RB.cards().filter(c => c.type === 'L'); w.__rift.startGame([w.RB.buildStarter(L[0].i, 1), w.RB.buildStarter(L[3].i, 2)], ['You', 'Bot'], [false, true], 'duel', { first: 0, pickBfs: false }); await wait(30); ok(S.view === 'game' && !doc.querySelector('.sky'), 'a game never has it behind the table'); w.close();
  w = await boot({ hour: 7, size: [390, 844], reduce: true }); ok(w.asked.join() === 'tall-dawn' && w.document.querySelector('.sky.still') && !w.document.querySelector('.sky-glow'), 'a phone gets the tall picture, and less motion means one still picture'); w.close();
  w = await boot({ saved: { sky: 'off' } }); ok(!w.asked.length && !w.document.querySelector('.sky'), 'None loads nothing'); w.close();
  w = await boot({ broken: true }); ok(!w.document.querySelector('.sky') && !w.document.body.classList.contains('skyed') && w.document.querySelector('.arena-lobby'), 'if the picture can’t load, the page stays as it was'); w.close();
  console.log(fails ? fails + ' FAILED' : 'all passed', '· ERRORS', errs.length); errs.slice(0, 5).forEach(e => console.log(e)); process.exit(fails || errs.length ? 1 : 0);
})().catch(e => { console.log('CRASH', e); process.exit(1); });
