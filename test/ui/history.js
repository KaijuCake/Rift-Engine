// Where other players' cards pop up (middle or above the buttons) and the card history in the top right of the game log.
const { JSDOM, VirtualConsole } = require('jsdom'); const fs = require('fs'); const path = require('path').resolve(__dirname, '../..') + '/';
const errs = [];
const html = fs.readFileSync(path + 'index.html', 'utf8').replace(/<script src="([\w-]+\.js)(?:\?[^"]*)?"><\/script>/g, (m, f) => `<script>${fs.readFileSync(path + f, 'utf8')}</script>`);
const vc = new VirtualConsole(); vc.on('jsdomError', e => errs.push((e.stack || e.message).split('\n').slice(0, 3).join(' | ')));
const dom = new JSDOM(html, { url: 'https://rift.test/?debug#play', runScripts: 'dangerously', pretendToBeVisual: true, virtualConsole: vc,
  beforeParse(w) { w.scrollTo = () => {}; w.HTMLCanvasElement.prototype.getContext = () => null; w.fetch = async () => ({ ok: true, body: null, text: async () => fs.readFileSync(path + 'cards.json', 'utf8') });
    w.matchMedia = () => ({ matches: false, addEventListener() {} }); w.HTMLElement.prototype.scrollIntoView = () => {}; w.Element.prototype.animate = () => ({ finished: Promise.resolve(), cancel() {} }); } });
const w = dom.window, doc = w.document;
const wait = ms => new Promise(r => setTimeout(r, ms));
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const click = el => { if (typeof el === 'string') { const x = doc.querySelector(el); if (!x) throw new Error('missing ' + el); el = x; } el.dispatchEvent(new w.MouseEvent('click', { bubbles: true })); };
(async () => {
  for (let i = 0; i < 50 && !w.__rift; i++) await wait(100);
  await wait(400);
  const R = w.__rift, S = R.S, RB = w.RB;
  ok(S.revpos === 'middle' && !S.logOpen, 'defaults: cards pop up in the middle, game log folded away');
  click('.nav .gear'); await wait(10);
  click('#tab-cards'); await wait(5);
  ok(doc.querySelectorAll('#sheetPn [data-act="revpos"]').length === 2 && doc.querySelector('#sheetPn [data-act="revpos"][data-v="middle"]').getAttribute('aria-pressed') === 'true', 'Settings offers middle or above the buttons');
  click('#sheetPn [data-act="revpos"][data-v="side"]'); await wait(5);
  ok(S.revpos === 'side' && w.localStorage.getItem('rift.revpos') === '"side"' && doc.querySelector('#sheetPn [data-act="revpos"][data-v="side"]').getAttribute('aria-pressed') === 'true', 'choosing Above the buttons is saved');
  click('#sheetPn [data-act="close"]'); await wait(5);
  const L = RB.cards().filter(c => c.type === 'L');
  S.speed = 5; R.startGame([RB.buildStarter(L[0].i, 1), RB.buildStarter(L[3].i, 2)], ['You', 'Bot'], [false, true], 'duel', { first: 1, pickBfs: false });
  await wait(50); R.doAct({ t: 'answer', uids: [] }); for (let k = 0; k < 80 && S.G.phase !== 'main'; k++) await wait(20); R.renderGame();
  ok(!!doc.querySelector('.side-log .chist') && /No cards played yet/.test(doc.querySelector('.side-log .chist').textContent) && !doc.querySelector('.side-log .log-mini'), 'the side panel shows card history (no log) before anything is played');
  // let the bot play until a card shows up
  const G = S.G; let seen = null;
  for (let k = 0; k < 2000 && G.win === null && !seen; k++) { const a = RB.actor(G); if (a >= 0) { const x = RB.botAction(G, a); if (x) R.doAct(x); } R.renderGame(); seen = doc.querySelector('.playrev'); await wait(1); }
  ok(!!seen && seen.classList.contains('side') && /px/.test(seen.style.getPropertyValue('--rb')), 'an opponent\'s card pops up above the buttons');
  const last = G.plays[G.plays.length - 1];
  const lb = doc.querySelector('.side-log .chist .ch-last');
  ok(!!lb && lb.dataset.ci === String(last.c) && /Last played/.test(lb.textContent), 'the side panel shows the last played card big');
  ok(doc.querySelectorAll('.side-log .ch-list .prow').length === Math.min(59, G.plays.length - 1), 'and every earlier play under it, newest first');
  click('.side-log .ch-list .prow, .side-log .ch-last'); await wait(5);
  ok(doc.querySelector('#sheet').classList.contains('on'), 'tapping a card in the history opens it');
  click('#sheetPn [data-act="close"]'); await wait(5);
  click('.side-log .ch-tog'); await wait(5);
  ok(S.logOpen && !!doc.querySelector('.side-log .log-mini p') && w.localStorage.getItem('rift.logopen') === 'true', 'the Log button opens the game log under the history');
  R.renderGame();
  ok(!!doc.querySelector('.side-log .log-mini'), 'the log stays open across turns');
  click('.side-log .ch-tog'); await wait(5);
  ok(!S.logOpen && !doc.querySelector('.side-log .log-mini'), 'and closes again');
  click('.bar [data-act="logsheet"]'); await wait(5);
  ok(!!doc.querySelector('#sheetPn .chist .ch-last') && /History/.test(doc.querySelector('.bar [data-act="logsheet"]').textContent), 'the History sheet (phones) shows the card history');
  click('#sheetPn [data-act="close"]'); await wait(5);
  // back to the middle
  click('.bar [data-act="matchmenu"]'); await wait(5); click('.match-menu [data-act="settings"]'); await wait(5); click('#tab-cards'); await wait(5); click('#sheetPn [data-act="revpos"][data-v="middle"]'); await wait(5); click('#sheetPn [data-act="close"]'); await wait(5);
  const op = G.plays.filter(p => p.pi !== 0).pop(); doc.querySelectorAll('.playrev').forEach(x => x.remove());
  S.playSeen.id = op.id - 1; R.renderGame(); const mid = doc.querySelector('.playrev');
  ok(!!mid && !mid.classList.contains('side'), 'set back to In the middle, cards pop up in the middle again');
  click('.bar [data-act="matchmenu"]'); await wait(5); click('.match-menu [data-act="settings"]'); await wait(5); click('#tab-cards'); await wait(5); click('#sheetPn [data-act="revpos"][data-v="side"]'); await wait(5);
  click('#tab-help'); await wait(5); click('#sheetPn [data-act="setreset"]'); await wait(5); click('#sheetPn [data-act="setreset"]'); await wait(5);
  ok(S.revpos === 'middle', 'Restore default settings puts cards back in the middle');
  console.log(fails ? fails + ' FAILED' : 'all passed', '· ERRORS', errs.length); errs.slice(0, 5).forEach(e => console.log(e));
  process.exit(fails || errs.length ? 1 : 0);
})();
