// Unfinished matches on the Play page: under the mode buttons, with a way back in and a way out that asks first.
const { JSDOM, VirtualConsole } = require('jsdom'); const fs = require('fs'); const path = require('path').resolve(__dirname, '../..') + '/';
const errs = [], html = fs.readFileSync(path + 'index.html', 'utf8').replace(/<script src="([\w-]+\.js)(?:\?[^"]*)?"><\/script>/g, (m, f) => `<script>${fs.readFileSync(path + f, 'utf8')}</script>`);
const wait = ms => new Promise(r => setTimeout(r, ms)); let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const boot = async saved => {
  const vc = new VirtualConsole(); vc.on('jsdomError', e => errs.push((e.stack || e.message).split('\n').slice(0, 3).join(' | ')));
  const dom = new JSDOM(html, { url: 'https://rift.test/?debug#play', runScripts: 'dangerously', pretendToBeVisual: true, virtualConsole: vc, beforeParse(w) {
    if (saved) for (const k in saved) w.localStorage.setItem('rift.' + k, JSON.stringify(saved[k]));
    w.scrollTo = () => {}; w.HTMLCanvasElement.prototype.getContext = () => null; w.fetch = async () => ({ ok: true, body: null, text: async () => fs.readFileSync(path + 'cards.json', 'utf8') });
    w.matchMedia = () => ({ matches: false, addEventListener() {} }); w.HTMLElement.prototype.scrollIntoView = () => {}; w.Element.prototype.animate = () => ({ finished: Promise.resolve(), cancel() {} }); } });
  for (let i = 0; i < 80 && !dom.window.__rift; i++) await wait(100); await wait(300);
  const w = dom.window; w.q = s => w.document.querySelector(s); w.tap = s => { const x = w.q(s); if (!x) throw new Error('missing ' + s); x.dispatchEvent(new w.MouseEvent('click', { bubbles: true })); };
  w.kept = k => JSON.parse(w.localStorage.getItem('rift.' + k)); return w;
};
(async () => {
  let w = await boot(); ok(!w.q('.saved-match'), 'nothing shows when no match is unfinished');
  const deal = m => { const L = w.RB.cards().filter(c => c.type === 'L'); w.__rift.S.mode = m; w.__rift.startGame([w.RB.buildStarter(L[0].i, 1), w.RB.buildStarter(L[3].i, 2)], ['You', 'Bot'], [m === 'watch', m !== 'hot'], 'duel', { first: 0, pickBfs: false }); };
  for (const [m, label] of [['bot', 'Vs Bot'], ['hot', 'Same Device'], ['watch', 'Watch Bots']]) {
    deal(m); await wait(30); w.__rift.nav('play'); await wait(30);
    ok(w.q('.modes').nextElementSibling.id === 'open-matches' && w.q('#open-matches .saved-match small').textContent.startsWith(label), `a ${label} match sits right under the mode buttons and says what kind it is`);
    w.tap('[data-act="endmatch"]'); ok(w.q('#sheet').classList.contains('on') && w.kept('game') && /can’t pick it up again/.test(w.q('#sheetPn').textContent) && w.document.activeElement.textContent === 'Keep match', 'ending asks first, with Keep match ready');
    w.tap('#sheetPn [data-act="close"]'); ok(w.kept('game') && w.q('.saved-match') && w.document.activeElement.dataset.act === 'endmatch', 'Keep match changes nothing');
    w.tap('[data-act="endmatch"]'); w.tap('#sheetPn [data-confirm="1"]'); await wait(1200); ok(!w.kept('game') && !w.q('.saved-match') && !w.__rift.S.G && !w.q('#sheet').classList.contains('on') && w.document.activeElement.dataset.mode === m, 'End match throws it away for good');
  }
  deal('hot'); await wait(30); w.__rift.nav('play'); w.__rift.S.mode = 'bot'; w.tap('[data-act="resume"]'); await wait(30); ok(w.__rift.S.view === 'game' && w.__rift.S.mode === 'hot', 'Resume still picks the match up'); const G = w.kept('game').G; w.close();
  w = await boot({ game: { G, mode: 'hot' }, mode: 'bot', hostroom: { code: 'ABCDE', G, format: 'duel', guests: [], t: Date.now() }, room: { code: 'ABCDE', role: 'guest', t: Date.now() } }); const S = w.__rift.S; S.netKind = 'peer'; w.__rift.render();
  ok([...w.document.querySelectorAll('.saved-match strong')].map(x => x.textContent.slice(0, 9)).length === 2 && w.q('[data-act="resumehost"]') && !w.q('[data-act="rejoin"]'), 'a paused room shows beside the saved match, whatever mode is picked');
  w.tap('[data-act="endmatch"][data-k="host"]'); ok(/ends the game for everyone/.test(w.q('#sheetPn').textContent), 'a host is told it ends for everyone'); w.tap('#sheetPn [data-confirm="1"]'); ok(!w.kept('hostroom') && !w.kept('room') && w.kept('game') && w.document.querySelectorAll('.saved-match').length === 1, 'ending the room keeps the other match');
  w.localStorage.setItem('rift.room', JSON.stringify({ code: 'QWERT', role: 'guest', t: Date.now() })); w.__rift.render(); w.tap('[data-act="endmatch"][data-k="room"]'); ok(/Leave this room\?/.test(w.q('#sheetPn').textContent) && /QWERT/.test(w.q('#sheetPn').textContent), 'a guest leaves the room, and is told the code still works'); w.tap('#sheetPn [data-confirm="1"]'); ok(!w.kept('room') && w.kept('game'), 'and only that room goes'); w.close();
  console.log(fails ? fails + ' FAILED' : 'all passed', '· ERRORS', errs.length); errs.slice(0, 5).forEach(e => console.log(e)); process.exit(fails || errs.length ? 1 : 0);
})().catch(e => { console.log('CRASH', e); process.exit(1); });
