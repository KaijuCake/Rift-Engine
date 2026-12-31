// Settings: one menu for sound and volume, board layout (Classic or Lanes), card size, images, animations and gameplay; the Lanes table plays a full game.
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
  ok(S.layout === 'classic' && S.vol.master > 0 && S.vol.fx === 1 && S.vol.alert === 1, 'defaults: Classic layout, volume up');
  ok(!!doc.querySelector('.nav .gear[data-act="settings"]'), 'Settings gear in the top bar');
  click('.nav .gear'); await wait(10);
  const pn = doc.querySelector('#sheetPn');
  ok(doc.querySelector('#sheet').classList.contains('on') && /Settings/.test(pn.textContent), 'the gear opens Settings');
  for (const id of ['soundpref', 'vmaster', 'vfx', 'valert', 'artpref', 'animpref', 'tiltpref', 'autopass', 'speed', 'coachpref']) ok(!!pn.querySelector('#' + id), 'Settings has #' + id);
  ok(pn.querySelectorAll('input[name="layout"]').length === 2 && pn.querySelectorAll('[data-act="csz"]').length === 3, 'layout choice and card size chips');
  // volume slider saves and shows its value
  const vm = pn.querySelector('#vmaster'); vm.value = '40'; vm.dispatchEvent(new w.Event('input', { bubbles: true }));
  ok(Math.abs(S.vol.master - 0.4) < 1e-9 && JSON.parse(w.localStorage.getItem('rift.vol')).master === 0.4 && pn.querySelector('[data-out="vmaster"]').textContent === '40%', 'master volume slider saves (40%)');
  const vf = pn.querySelector('#vfx'); vf.value = '0'; vf.dispatchEvent(new w.Event('input', { bubbles: true }));
  ok(S.vol.fx === 0, 'card effects volume can go to 0');
  // sound off greys out the sliders
  const sp = pn.querySelector('#soundpref'); sp.checked = false; sp.dispatchEvent(new w.Event('change', { bubbles: true })); await wait(5);
  ok(!S.sound && doc.querySelector('#sheetPn #vmaster').disabled, 'turning sound off disables the volume sliders');
  const sp2 = doc.querySelector('#sheetPn #soundpref'); sp2.checked = true; sp2.dispatchEvent(new w.Event('change', { bubbles: true })); await wait(5);
  ok(S.sound && !doc.querySelector('#sheetPn #vmaster').disabled, 'and back on');
  // layout: Lanes
  const lr = doc.querySelector('#sheetPn input[name="layout"][value="lanes"]'); lr.checked = true; lr.dispatchEvent(new w.Event('change', { bubbles: true })); await wait(5);
  ok(S.layout === 'lanes' && w.localStorage.getItem('rift.layout') === '"lanes"' && !doc.querySelector('#sheetPn #tiltpref').disabled, 'Lanes layout is saved, and its tilt switch turns on');
  click('#sheetPn [data-act="close"]'); await wait(5);
  // the setup screen links to Settings instead of repeating the toggles
  ok(!!doc.querySelector('.setlink [data-act="settings"]') && !doc.querySelector('#app #artpref'), 'setup screen points to Settings');
  // a 1v1 game on the Lanes table
  const L = RB.cards().filter(c => c.type === 'L');
  S.speed = 5; R.startGame([RB.buildStarter(L[0].i, 1), RB.buildStarter(L[3].i, 2)], ['You', 'Bot'], [false, true], 'duel', { first: 0, pickBfs: false });
  await wait(50); R.doAct({ t: 'answer', uids: [] }); for (let k = 0; k < 80 && S.G.phase !== 'main'; k++) await wait(20); R.renderGame();
  ok(!!doc.querySelector('.table.lanes.tilt'), 'the table uses the Lanes layout, tilted');
  ok(doc.querySelectorAll('.ln-hero').length === 2 && !!doc.querySelector('.ln-row.op .ln-hero') && !!doc.querySelector('.ln-row.me .ln-hero'), 'a hero panel for each player');
  ok(doc.querySelectorAll('.ln-arena .bf').length === S.G.bfs.length && doc.querySelectorAll('.ln-arena .lslot').length >= 2, 'every battlefield is a lane, with empty unit slots');
  ok(!!doc.querySelector('.ln-row.me .slot.base[data-drop="base"]') && !!doc.querySelector('.ln-row.me [data-pile="deck0"]') && !!doc.querySelector('.ln-row.op [data-pile="trash1"]'), 'bases, decks and trash piles are all on the table');
  ok(!!doc.querySelector('.bar [data-act="settings"]'), 'Settings is on the game bar');
  // card size
  click('.bar [data-act="settings"]'); await wait(5); click('#sheetPn [data-act="csz"][data-v="1.14"]'); await wait(5);
  ok(S.csz === 1.14 && /--csz:1.14/.test(doc.querySelector('.table').getAttribute('style') || ''), 'Large cards apply to the table');
  // tilt off
  const tp = doc.querySelector('#sheetPn #tiltpref'); tp.checked = false; tp.dispatchEvent(new w.Event('change', { bubbles: true })); await wait(5);
  ok(!doc.querySelector('.table.tilt') && !!doc.querySelector('.table.lanes'), 'tilt can be turned off');
  click('#sheetPn [data-act="close"]'); await wait(5);
  // play the whole game on the Lanes table with the bot on both sides
  const G = S.G; G.bots[0] = true;
  for (let k = 0; k < 3000 && G.win === null; k++) { const a = RB.actor(G); if (a >= 0) { const x = RB.botAction(G, a); if (x) R.doAct(x); else break; } if (k % 10 === 0) R.renderGame(); await wait(1); }
  R.renderGame();
  ok(G.win !== null, 'a full game finishes on the Lanes table (turn ' + G.tn + ')');
  // multiplayer on Lanes
  R.startGame([0, 1, 2, 3].map(k => RB.buildStarter(L[k].i, 10 + k)), ['You', 'A', 'B', 'C'], [true, true, true, true], 'ffa', { first: 0, pickBfs: false });
  for (let k = 0; k < 400 && S.G.win === null && S.G.tn < 6; k++) { const a = RB.actor(S.G); if (a >= 0) { const x = RB.botAction(S.G, a); if (x) R.doAct(x); } if (k % 10 === 0) R.renderGame(); await wait(1); }
  R.renderGame();
  ok(!!doc.querySelector('.table.lanes.multi') && doc.querySelectorAll('.ln-arena .bf').length === S.G.bfs.length && doc.querySelectorAll('.opps .side').length === 3, '4-player game on Lanes: 3 opponents above, lanes in the middle');
  // restore defaults (two taps)
  click('.bar [data-act="settings"]'); await wait(5);
  click('#sheetPn [data-act="setreset"]'); await wait(5); ok(S.layout === 'lanes', 'restore asks for a second tap');
  click('#sheetPn [data-act="setreset"]'); await wait(5);
  ok(S.layout === 'classic' && S.csz === 1 && S.vol.master === 0.85 && S.vol.fx === 1 && !doc.querySelector('.table.lanes'), 'Restore default settings brings back Classic and full volume');
  console.log(fails ? fails + ' FAILED' : 'all passed', '· ERRORS', errs.length); errs.slice(0, 5).forEach(e => console.log(e));
  process.exit(fails || errs.length ? 1 : 0);
})();
