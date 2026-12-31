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
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
(async () => {
  const W = mk('touch');
  for (let i = 0; i < 80 && !W.__rift; i++) await wait(100);
  await wait(400);
  const R = W.__rift, RB = W.RB, L = RB.cards().filter(c => c.type === 'L'), doc = W.document;
  R.S.pickBfs = false;
  let under = null; doc.elementFromPoint = () => under;
  const pe = (type, el, x, y, pointerType, id = 1) => { const e = new W.MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0 });
    Object.defineProperty(e, 'pointerType', { value: pointerType }); Object.defineProperty(e, 'pointerId', { value: id }); el.dispatchEvent(e); return e; };
  async function setup() {
    R.startGame([RB.buildStarter(L[0].i, 1), RB.buildStarter(L[1].i, 2)], ['You', 'Bot'], [false, true], 'duel');
    const G = R.S.G; for (let k = 0; k < 60 && G.pend; k++) { const P = G.pend; RB.act(G, P.pi, P.kind === 'mull' ? { t: 'answer', uids: [] } : RB.botAction(G, P.pi) || { t: 'answer', auto: true }); }
    G.bots = G.bots.map(() => false); R.S.cover = false; R.S.rollUntil = 0;
    G.pend = null; G.prio = null; G.sd = null; G.turn = 0; G.phase = 'main';
    // a cheap unit in hand and runes to pay for it, so it can be played to base
    const p0 = G.P[0], dom = RB.card(G.O[p0.legend].c).dom[0];
    const uc = RB.cards().find(c => c.type === 'U' && c.e <= 2 && !c.p && !(c.text || '').match(/can't be played|Hidden|Accelerate/i));
    const nu = p0.deck.pop(); G.O[nu].c = uc.i; G.O[nu].zone = 'hand'; p0.hand.push(nu);
    const runeC = RB.cards().find(c => c.type === 'R' && c.dom[0] === dom).i; p0.runes = Array(6).fill(0).map(() => ({ c: runeC, exh: false }));
    R.renderGame(); await wait(30); return G;
  }
  const playable = G => Object.values(G.O).find(o => o.own === 0 && o.zone === 'hand' && RB.playOptions(G, 0, o.uid).some(q => q.dest === 'base'));
  let G = await setup(); let u = playable(G);
  ok(!!u, 'a unit in hand can be played to your base (setup)');
  const cardEl = () => doc.querySelector(`#app .hand .cd[data-u="${u.uid}"]`), base = () => doc.querySelector('#app .slot.base[data-drop="base"]');
  // 1. a quick swipe scrolls: no drag starts and nothing is played
  pe('pointerdown', cardEl(), 100, 600, 'touch'); pe('pointermove', doc, 140, 600, 'touch'); await wait(300); under = base(); pe('pointerup', doc, 140, 600, 'touch'); await wait(30);
  ok(u.zone === 'hand' && !doc.querySelector('.dragghost'), 'a quick swipe across the hand starts no drag (the hand still scrolls)');
  // 2. press and hold, drag to somewhere that takes nothing: the card stays in hand
  under = null; pe('pointerdown', cardEl(), 100, 600, 'touch'); await wait(300);
  ok(!!doc.querySelector('.dragghost.touch') && doc.body.classList.contains('carddrag'), 'press and hold lifts the card (a ghost follows the finger)');
  ok(!!doc.querySelector('[data-drop="base"].droppable'), 'your base is marked as a place the card can go');
  pe('pointermove', doc, 300, 300, 'touch'); pe('pointerup', doc, 300, 300, 'touch'); await wait(30);
  ok(u.zone === 'hand' && !doc.querySelector('.dragghost') && !doc.querySelector('.droppable'), 'dropped somewhere it can\'t go, the card goes back to the hand');
  // 3. press, hold, drag to your base: it is played there
  await wait(400); pe('pointerdown', cardEl(), 100, 600, 'touch'); await wait(300); under = base(); pe('pointermove', doc, 200, 450, 'touch');
  ok(base().classList.contains('dropover'), 'over your base, the base lights up');
  pe('pointerup', doc, 200, 450, 'touch'); await wait(60);
  ok(u.zone === 'base', 'dropped on your base, the unit is played there (' + u.zone + ')');
  // 4. a unit at base dragged to a battlefield moves there
  G = R.S.G; G.pend = null; G.prio = null; u.ex = false; u.exh = false; R.renderGame(); await wait(20);
  const mv = RB.moveOptions(G, 0, u.uid).filter(d => d !== 'base');
  if (mv.length) {
    const bfEl = doc.querySelector(`#app .bf[data-drop="${mv[0]}"]`), el = doc.querySelector(`#app .cd[data-u="${u.uid}"]`);
    await wait(400); under = null; pe('pointerdown', el, 100, 450, 'touch'); await wait(300); under = bfEl; pe('pointermove', doc, 200, 300, 'touch'); pe('pointerup', doc, 200, 300, 'touch'); await wait(60);
    ok(u.zone === 'bf' || (G.pend && G.pend.kind), 'a unit at your base dragged onto a battlefield moves there (' + u.zone + ')');
  } else ok(true, 'unit cannot move this turn (skipped the move check)');
  // 5. a lifted card that the browser takes back (pointercancel) leaves nothing behind
  G = await setup(); const u2 = playable(G);
  if (u2) { const el = doc.querySelector(`#app .hand .cd[data-u="${u2.uid}"]`); await wait(400); pe('pointerdown', el, 100, 600, 'touch'); await wait(300); pe('pointercancel', doc, 100, 600, 'touch'); await wait(20);
    ok(u2.zone === 'hand' && !doc.querySelector('.dragghost') && !doc.body.classList.contains('carddrag'), 'if the browser cancels the touch, the card returns and the board clears'); }
  // 6. the mouse still drags as before
  if (u2) { const el = doc.querySelector(`#app .hand .cd[data-u="${u2.uid}"]`); await wait(400); under = null; pe('pointerdown', el, 100, 600, 'mouse'); pe('pointermove', doc, 130, 560, 'mouse');
    ok(!!doc.querySelector('.dragghost') && !doc.querySelector('.dragghost.touch'), 'a mouse drag starts right away, with no hold');
    under = base(); pe('pointermove', doc, 200, 450, 'mouse'); pe('pointerup', doc, 200, 450, 'mouse'); await wait(60);
    ok(u2.zone === 'base', 'a mouse drag onto your base still plays the card'); }
  ok(!errs.length, 'no page errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' || ') : ''));
  console.log(fails ? fails + ' failed · ERRORS ' + errs.length : 'all passed · ERRORS ' + errs.length);
  process.exit(fails ? 1 : 0);
})();
