// Settings: tabs (Sound, Theme, Board, Cards, Gameplay, Help) that work by keyboard, a volume for each kind of sound; the Lanes table plays a full game.
const { JSDOM, VirtualConsole } = require('jsdom'); const fs = require('fs'); const path = require('path').resolve(__dirname, '../..') + '/';
const errs = [];
const html = fs.readFileSync(path + 'index.html', 'utf8').replace(/<script src="([\w-]+\.js)(?:\?[^"]*)?"><\/script>/g, (m, f) => `<script>${fs.readFileSync(path + f, 'utf8')}</script>`);
const vc = new VirtualConsole(); vc.on('jsdomError', e => errs.push((e.stack || e.message).split('\n').slice(0, 3).join(' | ')));
const dom = new JSDOM(html, { url: 'https://rift.test/?debug#play', runScripts: 'dangerously', pretendToBeVisual: true, virtualConsole: vc,
  beforeParse(w) { w.localStorage.setItem('rift.vol', JSON.stringify({ master: 0.6, fx: 0.4, alert: 0.2 })); w.scrollTo = () => {}; w.HTMLCanvasElement.prototype.getContext = () => null; w.fetch = async () => ({ ok: true, body: null, text: async () => fs.readFileSync(path + 'cards.json', 'utf8') });
    w.matchMedia = () => ({ matches: false, addEventListener() {} }); w.HTMLElement.prototype.scrollIntoView = () => {}; w.Element.prototype.animate = () => ({ finished: Promise.resolve(), cancel() {} }); } });
const w = dom.window, doc = w.document;
const wait = ms => new Promise(r => setTimeout(r, ms));
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const inGame = async () => { click('.bar [data-act="matchmenu"]'); await wait(5); click('.match-menu [data-act="settings"]'); await wait(5); }, tab = async k => { click('#tab-' + k); await wait(5); }, key = (el, k, o) => el.dispatchEvent(new w.KeyboardEvent('keydown', Object.assign({ key: k, bubbles: true, cancelable: true }, o)));
const click = el => { if (typeof el === 'string') { const x = doc.querySelector(el); if (!x) throw new Error('missing ' + el); el = x; } el.dispatchEvent(new w.MouseEvent('click', { bubbles: true })); };
(async () => {
  for (let i = 0; i < 50 && !w.__rift; i++) await wait(100);
  await wait(400);
  const R = w.__rift, S = R.S, RB = w.RB;
  ok(S.layout === 'classic' && S.vol.master === 0.6 && ['dragon', 'spell', 'score', 'dice'].every(k => S.vol[k] === 0.4) && S.vol.turn === 0.2 && S.vol.tick === 0.2, 'volumes saved before the split carry over to the new sliders');
  ok(!!doc.querySelector('.nav .gear[data-act="settings"]'), 'Settings gear in the top bar');
  click('.nav .gear'); await wait(10);
  const pn = doc.querySelector('#sheetPn');
  ok(doc.querySelector('#sheet').classList.contains('on') && /Settings/.test(pn.textContent), 'the gear opens Settings');
  const tabs = [...pn.querySelectorAll('[role=tab]')], body = () => pn.querySelector('[role=tabpanel]');
  ok(tabs.map(t => t.textContent.trim()).join() === 'Sound,Theme,Board,Cards,Gameplay,Help' && tabs.filter(t => t.getAttribute('aria-selected') === 'true').length === 1, 'six tabs, one selected');
  ok(doc.activeElement === tabs[0] && pn.getAttribute('aria-labelledby') === 'setTitle' && body().getAttribute('aria-labelledby') === 'tab-sound', 'the keyboard starts on the selected tab, and the panel is named after it');
  // every control is in one tab, and has a name a screen reader can read out
  const has = { sound: ['soundpref', 'vmaster', 'vdragon', 'vspell', 'vscore', 'vdice', 'vturn', 'vtick'], theme: ['wheel', 'thmHue', 'thmStr', 'thmHex'], board: ['tiltpref', 'oppstackpref'], cards: ['artpref', 'animpref'], play: ['setpass', 'setspeed', 'coachpref'], help: [] };
  for (const k in has) {
    await tab(k); ok(has[k].every(id => !!pn.querySelector('#' + id)), `${k}: ${has[k].join(', ') || 'opens'}`);
    const named = e => { const l = e.getAttribute('aria-labelledby'); return (e.getAttribute('aria-label') || (l && doc.getElementById(l) || {}).textContent || (e.labels && e.labels[0] || {}).textContent || e.textContent || '').trim(); };
    const bare = [...pn.querySelectorAll('button,input,select,[role=radiogroup],[role=group]')].filter(e => !named(e)); ok(!bare.length, `${k}: every control has a name${bare.length ? ': ' + bare[0].outerHTML.slice(0, 90) : ''}`);
  }
  await tab('play'); { const ids = [...doc.querySelectorAll('[id]')].map(e => e.id), twice = ids.filter((x, i) => ids.indexOf(x) !== i); ok(!twice.length, 'no id is used twice, so a label always works its own control' + (twice.length ? ': ' + twice : '')); const v = S.autoPass; click(pn.querySelector('label[for="setpass"] .setl')); ok(S.autoPass === !v && pn.querySelector('#setpass').checked === !v && doc.querySelector('#app #autopass').checked === !v, 'tapping a setting’s name switches it, on the setup screen too'); click(pn.querySelector('label[for="setpass"] .setl')); }
  await tab('sound'); key(doc.activeElement, 'ArrowDown'); ok(S.setTab === 'theme' && doc.activeElement.id === 'tab-theme', 'arrow keys move between tabs'); key(doc.activeElement, 'End'); ok(S.setTab === 'help', 'End goes to the last tab'); key(doc.activeElement, 'ArrowRight'); ok(S.setTab === 'sound', 'and it wraps around');
  { const f = [...pn.querySelectorAll('button,input,[tabindex="0"]')].filter(x => !x.disabled && x.tabIndex >= 0); f[f.length - 1].focus(); key(doc.activeElement, 'Tab'); ok(doc.activeElement === f[0], 'Tab stays inside Settings'); key(doc.activeElement, 'Tab', { shiftKey: true }); ok(doc.activeElement === f[f.length - 1], 'and backward too'); }
  await tab('board'); ok(pn.querySelectorAll('input[name="layout"]').length === 2, 'layout choice is on Board'); await tab('cards'); ok(pn.querySelectorAll('[data-act="csz"]').length === 3, 'card size is on Cards');
  { const b = pn.querySelector('[data-act="revpos"][data-v="side"]'); b.focus(); click(b); ok(doc.activeElement !== b && doc.activeElement.dataset.act === 'revpos' && doc.activeElement.dataset.v === 'side' && doc.activeElement.getAttribute('aria-pressed') === 'true', 'choosing something keeps the keyboard on it'); click('[data-act="revpos"][data-v="middle"]'); }
  await tab('sound');
  // volume slider saves and shows its value
  const vm = pn.querySelector('#vmaster'); vm.value = '40'; vm.dispatchEvent(new w.Event('input', { bubbles: true }));
  ok(Math.abs(S.vol.master - 0.4) < 1e-9 && JSON.parse(w.localStorage.getItem('rift.vol')).master === 0.4 && pn.querySelector('[data-out="vmaster"]').textContent === '40%' && vm.getAttribute('aria-valuetext') === '40 percent', 'master volume slider saves (40%)');
  const vf = pn.querySelector('#vspell'); vf.value = '0'; vf.dispatchEvent(new w.Event('input', { bubbles: true }));
  ok(S.vol.spell === 0 && S.vol.dragon === 0.4, 'one kind of sound can be muted on its own');
  // sound off greys out the sliders
  const sp = pn.querySelector('#soundpref'); sp.checked = false; sp.dispatchEvent(new w.Event('change', { bubbles: true })); await wait(5);
  ok(!S.sound && doc.querySelector('#sheetPn #vmaster').disabled, 'turning sound off disables the volume sliders');
  const sp2 = doc.querySelector('#sheetPn #soundpref'); sp2.checked = true; sp2.dispatchEvent(new w.Event('change', { bubbles: true })); await wait(5);
  ok(S.sound && !doc.querySelector('#sheetPn #vmaster').disabled, 'and back on');
  // layout: Lanes
  await tab('board'); const lr = doc.querySelector('#sheetPn input[name="layout"][value="lanes"]'); lr.checked = true; lr.dispatchEvent(new w.Event('change', { bubbles: true })); await wait(5);
  ok(S.layout === 'lanes' && w.localStorage.getItem('rift.layout') === '"lanes"' && !doc.querySelector('#sheetPn #tiltpref').disabled, 'Lanes layout is saved, and its tilt switch turns on');
  click('#sheetPn [data-act="close"]'); await wait(5); ok(doc.activeElement === doc.querySelector('.nav .gear'), 'closing gives the keyboard back to the button that opened it');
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
  click('.bar [data-act="matchmenu"]'); await wait(5); ok(!!doc.querySelector('.match-menu [data-act="settings"]'), 'Settings is in the match menu'); click('#sheetPn [data-act="close"]');
  // card size
  await inGame(); await tab('cards'); click('#sheetPn [data-act="csz"][data-v="1.14"]'); await wait(5);
  ok(S.csz === 1.14 && /--csz:1.14/.test(doc.querySelector('.table').getAttribute('style') || ''), 'Large cards apply to the table');
  // tilt off
  await tab('board'); const tp = doc.querySelector('#sheetPn #tiltpref'); tp.checked = false; tp.dispatchEvent(new w.Event('change', { bubbles: true })); await wait(5);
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
  await inGame(); await tab('help');
  click('#sheetPn [data-act="setreset"]'); await wait(5); ok(S.layout === 'lanes', 'restore asks for a second tap');
  click('#sheetPn [data-act="setreset"]'); await wait(5);
  ok(S.layout === 'classic' && S.csz === 1 && S.vol.master === 0.85 && S.vol.spell === 1 && !doc.querySelector('.table.lanes'), 'Restore default settings brings back Classic and full volume');
  console.log(fails ? fails + ' FAILED' : 'all passed', '· ERRORS', errs.length); errs.slice(0, 5).forEach(e => console.log(e));
  process.exit(fails || errs.length ? 1 : 0);
})();
