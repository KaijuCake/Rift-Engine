// Home scenes: the illustrated place behind each base and hand, its setting (Moving, Still, Off), and that Off loads no art at all
const { JSDOM, VirtualConsole } = require('jsdom'); const fs = require('fs'); const path = require('path').resolve(__dirname, '../..') + '/';
const errs = [], asked = [];
const html = fs.readFileSync(path + 'index.html', 'utf8').replace(/<script src="(\w+\.js)(?:\?[^"]*)?"><\/script>/g, (m, f) => `<script>${fs.readFileSync(path + f, 'utf8')}</script>`);
const boot = async (reduce, saved) => {
  const vc = new VirtualConsole(); vc.on('jsdomError', e => errs.push((e.stack || e.message).split('\n').slice(0, 3).join(' | ')));
  const dom = new JSDOM(html, { url: 'https://rift.test/?debug#play', runScripts: 'dangerously', pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(w) {
      if (saved) w.localStorage.setItem('rift.home', JSON.stringify(saved));
      const ctx = new Proxy({}, { get: (t, k) => k in t ? t[k] : () => ({ addColorStop() {} }), set: (t, k, v) => (t[k] = v, true) });
      w.scrollTo = () => {}; w.HTMLCanvasElement.prototype.getContext = function () { return this.closest('.home') || this.className === 'home-lit' || this.width === 32 ? ctx : null; };
      const RealImage = w.Image; w.Image = function () { const im = new RealImage(); let src = ''; Object.defineProperty(im, 'src', { get: () => src, set(v) { src = v; if (/img\/homes/.test(v)) { asked.push(v); setTimeout(() => im.onload && im.onload(), 0); } } }); return im; };
      for (const [k, v] of [['clientWidth', 1100], ['clientHeight', 420]]) Object.defineProperty(w.HTMLElement.prototype, k, { configurable: true, get() { return v; } });
      w.fetch = async () => ({ ok: true, body: null, text: async () => fs.readFileSync(path + 'cards.json', 'utf8') });
      w.matchMedia = q => ({ matches: reduce && /reduced-motion/.test(q), addEventListener() {} }); w.HTMLElement.prototype.scrollIntoView = () => {}; w.Element.prototype.animate = () => ({ finished: Promise.resolve(), cancel() {} }); } });
  for (let i = 0; i < 50 && !dom.window.__rift; i++) await wait(100);
  await wait(300); return dom.window;
};
const wait = ms => new Promise(r => setTimeout(r, ms));
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
(async () => {
  let w = await boot(false, 'moving'), doc = w.document, R = w.__rift, S = R.S, RB = w.RB;
  const click = sel => { const x = doc.querySelector(sel); if (!x) throw new Error('missing ' + sel); x.dispatchEvent(new w.MouseEvent('click', { bubbles: true })); };
  const Homes = w.eval('RiftHomes'), leg = n => RB.cards().find(c => c.type === 'L' && c.dom.length === 2 && c.dom.includes(n[0]) && c.dom.includes(n[1]));
  ok(S.home === 'moving' && !asked.length, 'a saved Moving is kept, and the menu loads no scene');
  // every legend gets a painted place with its files on disk
  const L = RB.cards().filter(c => c.type === 'L'), bad = L.filter(c => { const p = Homes.pick(c.dom); return !['wide', 'tall'].every(s => ['base', 'glow', 'surge'].every(k => fs.existsSync(path + `img/homes/${p.place}-${s}-${k}.webp`))); });
  ok(L.length > 40 && !bad.length, `all ${L.length} legends have a scene on disk`);
  const P = (...d) => { const p = Homes.pick(d); return p.place + '/' + p.light; };
  ok(P('Fury', 'Mind') === 'fury/Mind' && P('Mind', 'Fury') === 'fury/Mind' && P('Fury', 'Chaos') === 'chaos/Fury' && P('Calm', 'Order') === 'order/Calm' && P('Calm') === 'calm/Calm' && P() === 'calm/none' && Homes.pick(undefined).place === 'calm', 'domains pick place and light in either order; one domain or none still works');
  const D = ['Fury', 'Calm', 'Mind', 'Body', 'Chaos', 'Order'], seen = {}; L.forEach(c => { const p = Homes.pick(c.dom).place; seen[p] = (seen[p] || 0) + 1; });
  ok(D.every((a, i) => D.slice(i + 1).every(b => { const p = Homes.pick([a, b]); return p.light !== 'none' && p.light.toLowerCase() !== p.place; })), 'every pair of domains uses one for the place and the other for the light');
  ok(D.every(d => seen[d.toLowerCase()] >= 6), 'all six places are used by the legends: ' + JSON.stringify(seen));
  const A = leg(['Fury', 'Body']), B = leg(['Calm', 'Mind']);
  const play = async (legs, fmt) => { R.startGame(legs.map((c, k) => RB.buildStarter(c.i, k + 1)), ['You', 'A', 'B', 'C'].slice(0, legs.length), legs.map((_, k) => k > 0), fmt, { first: 0, pickBfs: false }); await wait(30); R.doAct({ t: 'answer', uids: [] }); for (let k = 0; k < 100 && S.G.phase !== 'main'; k++) await wait(20); R.renderGame(); await wait(40); };
  await play([A, B], 'duel');
  const mine = () => doc.querySelector('.homeframe > .home.mine'), theirs = () => doc.querySelectorAll('.side.op > .home.theirs');
  ok(mine() && mine().dataset.place === 'fury' && mine().dataset.light === 'Body' && theirs().length === 1 && theirs()[0].dataset.place === 'calm' && theirs()[0].dataset.light === 'Mind', 'each player gets the place of their own legend');
  ok(mine().parentElement.querySelector('.side.me .slot.base') && mine().parentElement.querySelector('.handbar .hand') && doc.querySelectorAll('.handbar').length === 1, 'your base and hand share one scene');
  ok(mine().classList.contains('ready') && mine().classList.contains('moving') && asked.length === 4 && !asked.some(a => /surge/.test(a)), 'only the four pictures in use were loaded (' + asked.length + ')');
  const node = mine(); R.renderGame(); await wait(20); ok(mine() === node && doc.querySelectorAll('.home').length === 2 && asked.length === 4, 'the scene survives a re-render without loading again');
  // score: brighter, then the surge at one point away
  const score = n => { S.G.P[0].pts = n; if (S.G.teamPts) S.G.teamPts[S.G.teams ? S.G.teams[0] : 0] = n; R.renderGame(); };
  const glow = () => +mine().style.getPropertyValue('--glow'), g0 = glow(); score(4); await wait(10); ok(glow() > g0 && !mine().classList.contains('near'), 'the place brightens with points');
  score((S.G.target || RB.WIN) - 1); await wait(40); ok(mine().classList.contains('near') && asked.some(a => /fury-wide-surge/.test(a)), 'one point from winning brings the surge'); score(0);
  // the setting
  const open = () => { const b = doc.querySelector('.nav .gear[data-act="settings"]'); b.dispatchEvent(new w.MouseEvent('click', { bubbles: true })); }; open(); await wait(10); click('#tab-board'); await wait(5);
  ok(doc.querySelectorAll('#sheetPn [data-act="home"]').length === 3 && doc.querySelector('#sheetPn [data-act="home"][data-v="moving"]').getAttribute('aria-pressed') === 'true', 'Settings offers Moving, Still and Off');
  click('#sheetPn [data-act="home"][data-v="still"]'); await wait(20); ok(S.home === 'still' && mine().classList.contains('still') && w.localStorage.getItem('rift.home') === '"still"', 'Still is saved and stops the motion');
  click('#sheetPn [data-act="home"][data-v="off"]'); await wait(20); ok(S.home === 'off' && !doc.querySelector('.home, .homeframe, .homed') && Homes.seats.size === 0 && doc.querySelector('.table > .side.me') && doc.querySelector('.table > .handbar'), 'Off removes every scene and puts the plain table back');
  click('#sheetPn [data-act="home"][data-v="moving"]'); await wait(40); ok(!!mine() && mine().classList.contains('moving'), 'and Moving brings it back');
  // Animations off means still, whatever the setting
  S.anim = false; R.renderGame(); ok(mine().classList.contains('still'), 'Animations off shows the scene still'); S.anim = true;
  // Lanes, and three opponents
  S.layout = 'lanes'; R.renderGame(); await wait(10); ok(mine().parentElement.querySelector('.ln-row.me') && theirs().length === 1, 'the Lanes board has scenes too'); S.layout = 'classic';
  await play([A, B, L[0], L[5]], 'ffa'); ok(!!mine() && theirs().length === 3 && doc.querySelectorAll('.opps > .side').length === 3, 'four players: every seat has its own scene');
  R.nav('play'); await wait(10); ok(Homes.seats.size === 0, 'leaving the table lets go of the scenes');
  // Resetting the settings goes back to Off
  S.home = 'moving'; open(); await wait(10); click('#tab-help'); await wait(5); click('#sheetPn [data-act="setreset"]'); click('#sheetPn [data-act="setreset"]'); await wait(20); ok(S.home === 'off' && w.localStorage.getItem('rift.home') === '"off"', 'resetting the settings turns scenes off');
  // Nothing saved, a new player or one who never touched the setting: Off, no art, and Settings shows it so. Then a pick is kept
  asked.length = 0; w.close(); w = await boot(false); doc = w.document; R = w.__rift; S = R.S; RB = w.RB; await play([A, B], 'duel');
  ok(S.home === 'off' && w.localStorage.getItem('rift.home') === null && doc.querySelector('.table > .side.me') && !doc.querySelector('.home, .homeframe') && !asked.length, 'Off is the default: a whole game on the plain table loads no scene art');
  open(); await wait(10); click('#tab-board'); await wait(5); ok(doc.querySelector('#sheetPn [data-act="home"][data-v="off"]').getAttribute('aria-pressed') === 'true', 'and Settings shows Off as chosen');
  click('#sheetPn [data-act="home"][data-v="moving"]'); await wait(40); ok(doc.querySelector('.home.mine.moving') && w.localStorage.getItem('rift.home') === '"moving"', 'turning it on in Settings brings the scenes and saves the pick');
  w.close(); w = await boot(false, 'still'); ok(w.__rift.S.home === 'still', 'a saved Still is kept');
  // Off from the start: nothing is ever requested. Reduced motion: Moving is shown still
  asked.length = 0; w.close(); w = await boot(false, 'off'); doc = w.document; R = w.__rift; S = R.S; RB = w.RB; await play([A, B], 'duel');
  ok(doc.querySelector('.table') && !doc.querySelector('.home') && !asked.length, 'with Off saved, a whole game loads no scene art');
  w.close(); w = await boot(true, 'moving'); doc = w.document; R = w.__rift; S = R.S; RB = w.RB; await play([A, B], 'duel');
  ok(doc.querySelector('.home.mine.still') && !doc.querySelector('.home.moving'), 'a device that asks for less motion gets it still');
  console.log(fails ? fails + ' FAILED' : 'all passed', '· ERRORS', errs.length); errs.slice(0, 5).forEach(e => console.log(e));
  process.exit(fails || errs.length ? 1 : 0);
})();
