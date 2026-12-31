const { JSDOM, VirtualConsole } = require('jsdom'); const fs = require('fs'); const path = require('path').resolve(__dirname, '../..') + '/';
const errs = [];
const html = fs.readFileSync(path + 'index.html', 'utf8').replace(/<script src="(\w+\.js)(?:\?[^"]*)?"><\/script>/g, (m, f) => `<script>${fs.readFileSync(path + f, 'utf8')}</script>`);
function mk(name) {
  const vc = new VirtualConsole(); vc.on('jsdomError', e => errs.push(name + ': ' + (e.stack || e.message).split('\n').slice(0, 3).join(' | ')));
  const dom = new JSDOM(html, { url: 'https://rift.test/?debug#play', runScripts: 'dangerously', pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(w) { w.scrollTo = () => {}; w.HTMLCanvasElement.prototype.getContext = () => null; w.fetch = async () => ({ ok: true, body: null, text: async () => fs.readFileSync(path + 'cards.json', 'utf8') });
      w.matchMedia = () => ({ matches: false, addEventListener() {} }); w.HTMLElement.prototype.scrollIntoView = () => {}; w.Element.prototype.animate = () => ({ finished: Promise.resolve(), cancel() {} }); } });
  return dom.window;
}
const wait = ms => new Promise(r => setTimeout(r, ms));
// Dec 31, Ken: "add total might for base also": each base shows the total might of its units, like a battlefield does
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
(async () => {
  const W = mk('local');
  for (let i = 0; i < 80 && !W.__rift; i++) await wait(100);
  await wait(400);
  const R = W.__rift, RB = W.RB, L = RB.cards().filter(c => c.type === 'L'), doc = W.document;
  R.S.pickBfs = false;
  async function game(n) {
    R.startGame(Array.from({ length: n }, (x, i) => RB.buildStarter(L[i].i, i + 1)), ['You', 'Bot 1', 'Bot 2', 'Bot 3'].slice(0, n), [false, ...Array(n - 1).fill(true)], n === 2 ? 'duel' : 'ffa');
    const G = R.S.G; for (let k = 0; k < 60 && G.pend; k++) { const P = G.pend; RB.act(G, P.pi, P.kind === 'mull' ? { t: 'answer', uids: [] } : RB.botAction(G, P.pi) || { t: 'answer', auto: true }); }
    G.bots = G.bots.map(() => false); R.S.cover = false; R.S.rollUntil = 0; R.renderGame(); await wait(30); return G;
  }
  const label = pi => doc.querySelector(`#app .slot.base[data-lane="base${pi}"] > label`);
  const put = (G, pi, k) => { const us = Object.values(G.O).filter(o => o.own === pi && o.zone === 'deck' && RB.card(o.c).type === 'U').slice(0, k); us.forEach(u => { u.zone = 'base'; u.ctl = pi; }); return us; };
  for (const n of [2, 3]) {
    const G = await game(n);
    for (const o of Object.values(G.O)) if (o.zone === 'base') o.zone = 'deck';
    R.renderGame(); await wait(20);
    ok([...Array(n).keys()].every(pi => label(pi) && !label(pi).querySelector('.btot')), `${n} players: an empty base shows no total`);
    const mine = put(G, 0, 2), theirs = put(G, 1, 1); R.renderGame(); await wait(20);
    const want = us => us.reduce((s, o) => s + RB.might(G, o), 0);
    const t0 = label(0).querySelector('.btot'), t1 = label(1).querySelector('.btot');
    ok(t0 && t0.textContent.includes(want(mine) + ' might') && /^Your base/.test(label(0).textContent), `${n} players: your base shows its total (${t0 && t0.textContent.trim()})`);
    ok(t1 && t1.textContent.includes(want(theirs) + ' might'), `${n} players: an opponent's base shows its total (${t1 && t1.textContent.trim()})`);
    mine[0].buff = 1; R.renderGame(); await wait(20);
    ok(label(0).querySelector('.btot').textContent.includes(want(mine) + ' might'), `${n} players: the total follows a change in might (${label(0).querySelector('.btot').textContent.trim()})`);
  }
  ok(!errs.length, 'no page errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' || ') : ''));
  console.log(fails ? fails + ' failed · ERRORS ' + errs.length : 'all passed · ERRORS ' + errs.length);
  process.exit(fails ? 1 : 0);
})();
