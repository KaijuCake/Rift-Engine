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
// Dec 31: Tricksy Tentacles moves any number of enemy units (one controller, 8 might or less in all) to one place.
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
(async () => {
  const W = mk('tent');
  for (let i = 0; i < 80 && !W.__rift; i++) await wait(100);
  await wait(400);
  const R = W.__rift, RB = W.RB, S = R.S, L = RB.cards().filter(c => c.type === 'L'), doc = W.document, $ = s => doc.querySelector(s);
  S.pickBfs = false;
  R.startGame([RB.buildStarter(L[0].i, 1), RB.buildStarter(L[1].i, 2)], ['You', 'Bot'], [false, true], 'duel');
  const G = S.G; for (let k = 0; k < 60 && G.pend; k++) { const P = G.pend; RB.act(G, P.pi, P.kind === 'mull' ? { t: 'answer', uids: [] } : RB.botAction(G, P.pi) || { t: 'answer', auto: true }); }
  G.bots = [false, false]; S.cover = false; S.rollUntil = 0; G.pend = null; G.prio = null; G.sd = null; G.turn = 0; G.phase = 'main';
  const plain = m => RB.cards().find(c => c.type === 'U' && c.m === m && !(c.text || '').trim());
  const give = (pi, name, zone, bf) => { const p = G.P[pi], u = p.deck.pop(), o = G.O[u]; o.c = RB.cards().find(c => c.name === name).i; o.zone = zone; o.own = pi; o.ctl = pi; o.exh = false; if (zone === 'bf') o.bf = bf; if (zone === 'hand') p.hand.push(u); return o; };
  const e = [give(1, plain(2).name, 'bf', 0), give(1, plain(3).name, 'bf', 0), give(1, plain(2).name, 'bf', 0), give(1, plain(5).name, 'bf', 0)];
  G.P[0].runes = ['Calm', 'Calm', 'Calm', 'Calm'].map(d => ({ c: RB.cards().find(c => c.type === 'R' && c.dom.includes(d)).i, exh: false }));
  const sp = give(0, 'Tricksy Tentacles', 'hand');
  const os = RB.playOptions(G, 0, sp.uid); RB.act(G, 0, Object.assign({ t: 'play', uid: sp.uid }, os.find(x => !x.hide && !x.accel) || os[0]));
  for (let k = 0; k < 6 && G.prio && !G.pend; k++) RB.act(G, G.prio.pi, { t: 'pass' });
  R.renderGame(); await wait(30);
  ok(G.pend && G.pend.kind === 'target', 'Tricksy Tentacles asks for targets');
  const tap = o => { const el = $(`#app .cd[data-u="${o.uid}"]`); el && el.dispatchEvent(new W.MouseEvent('click', { bubbles: true })); };
  for (const o of e.slice(0, 3)) { tap(o); await wait(20); }
  const bar = () => ($('#app .tbar, #app .bar') || doc.body).textContent.replace(/\s+/g, ' ');
  ok(S.picks.length === 3 && /3 chosen/.test(bar()) && /total might 7\/8/.test(bar()), `three picked, the bar shows the count and total (${(bar().match(/\d+ chosen[^A-Z]*/) || [''])[0].trim()})`);
  tap(e[3]); await wait(20);
  ok(S.picks.length === 3 && /over 8/.test($('#toast').textContent), `a fourth unit that would go over 8 is refused with a reason (${$('#toast').textContent})`);
  $('#app [data-act="confirm"]').dispatchEvent(new W.MouseEvent('click', { bubbles: true })); await wait(40);
  for (let k = 0; k < 6 && G.prio && !G.pend; k++) { RB.act(G, G.prio.pi, { t: 'pass' }); } R.renderGame(); await wait(30);
  ok(G.pend && G.pend.kind === 'dest' && (G.pend.uids || []).length === 3, 'then one question asks where all three go');
  const moving = e.slice(0, 3).every(o => $(`#app .cd[data-u="${o.uid}"]`) && $(`#app .cd[data-u="${o.uid}"]`).classList.contains('pick'));
  ok(moving, 'all three moving units are highlighted');
  const go = $('#app .bf[data-bfi="1"] [data-act="destc"]') || [...doc.querySelectorAll('#app [data-act="destc"]')].find(b => b.dataset.v === '1');
  ok(go && /Move 3 units here/.test(go.textContent) || [...doc.querySelectorAll('#app [data-act="destc"]')].some(b => /Move 3 units here/.test(b.textContent)), `the board button says Move 3 units here`);
  const b1 = [...doc.querySelectorAll('#app [data-act="destc"]')].find(b => (b.dataset.v === '1' || b.dataset.dest === '1'));
  (b1 || go).dispatchEvent(new W.MouseEvent('click', { bubbles: true })); await wait(40);
  ok(e.slice(0, 3).every(o => o.zone === 'bf' && o.bf === 1) && e[3].bf === 0, `all three moved to the other battlefield (${e.map(o => o.zone + o.bf).join(', ')})`);
  ok(!errs.length, 'no page errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' || ') : ''));
  console.log(fails ? fails + ' failed · ERRORS ' + errs.length : 'all passed · ERRORS ' + errs.length);
  process.exit(fails ? 1 : 0);
})();
