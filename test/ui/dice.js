// Dec 31: the Dec 26 live work is present: illustrated terrain per battlefield and 3D d20 dice in the opening roll
const { JSDOM, VirtualConsole } = require('jsdom'); const fs = require('fs'); const path = require('path').resolve(__dirname, '../..') + '/';
const errs = [];
const vc = new VirtualConsole(); vc.on('jsdomError', e => errs.push('jsdom: ' + (e.stack || e.message).split('\n').slice(0, 3).join(' | '))); vc.on('error', e => errs.push('console.error: ' + e));
const html = fs.readFileSync(path + 'index.html', 'utf8').replace(/<script src="([\w-]+\.js)(?:\?[^"]*)?"><\/script>/g, (m, f) => `<script>${fs.readFileSync(path + f, 'utf8')}</script>`);
const dom = new JSDOM(html, { url: 'https://rift.test/?debug#play', runScripts: 'dangerously', pretendToBeVisual: true, virtualConsole: vc,
  beforeParse(w) { w.fetch = async () => ({ ok: true, body: null, text: async () => fs.readFileSync(path + 'cards.json', 'utf8'), json: async () => JSON.parse(fs.readFileSync(path + 'cards.json', 'utf8')) });
    w.scrollTo = () => {}; w.HTMLCanvasElement.prototype.getContext = () => null; w.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} }); w.HTMLElement.prototype.scrollIntoView = () => {}; w.Element.prototype.animate = () => ({ finished: Promise.resolve(), cancel() {}, onfinish: null, addEventListener() {} }); } });
const w = dom.window;
const wait = ms => new Promise(r => setTimeout(r, ms));
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
(async () => {
  for (let i = 0; i < 50 && !w.__rift; i++) await wait(100);
  await wait(400);
  const R = w.__rift, RB = w.RB, L = RB.cards().filter(c => c.type === 'L');
  ok(typeof w.RiftDice === 'object' || /data-d20/.test(fs.readFileSync(path + 'app.js', 'utf8')), 'the 3D dice script is loaded');
  R.S.pickBfs = false; R.startGame([RB.buildStarter(L[0].i, 1), RB.buildStarter(L[1].i, 2)], ['You', 'Bot'], [false, true], 'duel');
  await wait(80);
  const d20 = w.document.querySelectorAll('canvas[data-d20]').length, well = w.document.querySelector('.die-well');
  ok(d20 >= 2 && well, 'the opening roll shows a d20 for each player in its well (' + d20 + ' dice)');
  const G = R.S.G; for (let k = 0; k < 40 && G.pend; k++) { const P = G.pend; RB.act(G, P.pi, P.kind === 'mull' ? { t: 'answer', uids: [] } : RB.botAction(G, P.pi) || { t: 'answer', auto: true }); }
  R.S.cover = false; R.S.rollUntil = 0; R.S.art = true; R.renderGame(); await wait(40);
  const scenes = w.document.querySelectorAll('#app .bf .terrain-scene').length, bfs = w.document.querySelectorAll('#app .arena .bf').length;
  ok(bfs >= 2 && scenes === bfs, 'every battlefield draws its illustrated terrain (' + scenes + ' of ' + bfs + ')');
  console.log((fails ? fails + ' failed' : 'all passed') + ' · ERRORS ' + errs.length); if (errs.length) console.log(errs.slice(0, 5).join('\n'));
  process.exit(fails || errs.length ? 1 : 0);
})();
