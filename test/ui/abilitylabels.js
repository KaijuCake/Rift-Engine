const { JSDOM, VirtualConsole } = require('jsdom'); const fs = require('fs'); const path = require('path').resolve(__dirname, '../..') + '/';
const errs = [];
const html = fs.readFileSync(path + 'index.html', 'utf8').replace(/<script src="(\w+\.js)(?:\?[^"]*)?"><\/script>/g, (m, f) => `<script>${fs.readFileSync(path + f, 'utf8')}</script>`);
function mk(name) {
  const vc = new VirtualConsole(); vc.on('jsdomError', e => errs.push(name + ': ' + (e.stack || e.message).split('\n').slice(0, 3).join(' | ')));
  const dom = new JSDOM(html, { url: 'https://rift.test/?debug#play', runScripts: 'dangerously', pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(w) { w.scrollTo = () => {}; w.scrollBy = () => {}; w.HTMLCanvasElement.prototype.getContext = () => null; w.fetch = async () => ({ ok: true, body: null, text: async () => fs.readFileSync(path + 'cards.json', 'utf8') });
      w.matchMedia = () => ({ matches: false, addEventListener() {} }); w.HTMLElement.prototype.scrollIntoView = () => {}; w.Element.prototype.animate = () => ({ finished: Promise.resolve(), cancel() {} }); } });
  return dom.window;
}
const wait = ms => new Promise(r => setTimeout(r, ms));
// Dec 31, Ken: "allow mobile players to drag cards around". Simulated touch only: jsdom has no real finger or layout,
// so the drop spot is given to the page through elementFromPoint.
// Dec 31, Ken: "when heimerdinger can use multiple abilities, properly label which one is which"
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
(async () => {
  const W = mk('abil');
  for (let i = 0; i < 80 && !W.__rift; i++) await wait(100);
  await wait(400);
  const R = W.__rift, RB = W.RB, S = R.S, L = RB.cards().filter(c => c.type === 'L'), doc = W.document;
  S.pickBfs = false;
  R.startGame([RB.buildStarter(L[0].i, 1), RB.buildStarter(L[1].i, 2)], ['You', 'Bot'], [false, true], 'duel');
  const G = S.G; for (let k = 0; k < 60 && G.pend; k++) { const P = G.pend; RB.act(G, P.pi, P.kind === 'mull' ? { t: 'answer', uids: [] } : RB.botAction(G, P.pi) || { t: 'answer', auto: true }); }
  G.bots = [false, false]; S.cover = false; S.rollUntil = 0; G.pend = null; G.prio = null; G.sd = null; G.turn = 0; G.phase = 'main';
  const give = name => { const p = G.P[0], u = p.deck.pop(), o = G.O[u]; o.c = RB.cards().find(c => c.name === name).i; o.zone = 'base'; o.own = 0; o.ctl = 0; o.exh = false; return o; };
  const h = give('Heimerdinger, Inventor');
  const tapAb = c => c.type === 'U' && (c.fx.abilities || []).some(a => a.cost.tap && a.text) && !c.fx.statics.some(s => s.k === 'heimer');
  RB.cards().filter(tapAb).slice(0, 2).forEach(c => give(c.name));
  R.renderGame(); await wait(20); R.openCard(h.uid); await wait(20);
  const btns = [...doc.querySelectorAll('.sheet [data-act="sopt"]')].map(b => b.textContent.replace(/\s+/g, ' ').trim()).filter(t => /^Use/.test(t));
  console.log('  ' + btns.join(' | '));
  ok(btns.length >= 2, `Heimerdinger's sheet lists several abilities (${btns.length})`);
  ok(btns.every(t => /^Use [^:]+'s ability: \S/.test(t)), 'each borrowed ability says whose it is');
  ok(!btns.some(t => /Equip to a unit/.test(t)), 'none is mislabelled as Equip');
  ok(new Set(btns).size === btns.length, 'no two read the same');
  ok(!errs.length, 'no page errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' || ') : ''));
  console.log(fails ? fails + ' failed · ERRORS ' + errs.length : 'all passed · ERRORS ' + errs.length);
  process.exit(fails ? 1 : 0);
})();
