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
// Dec 31, Ken: "fix the move multiple units button sometimes it just breaks", then "audit the button"
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
(async () => {
  const W = mk('move');
  for (let i = 0; i < 80 && !W.__rift; i++) await wait(100);
  await wait(400);
  const R = W.__rift, RB = W.RB, S = R.S, L = RB.cards().filter(c => c.type === 'L'), doc = W.document;
  S.pickBfs = false;
  let under = null; doc.elementFromPoint = () => under;
  const pe = (type, el, x, y, pointerType, id = 1) => { const e = new W.MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0 });
    Object.defineProperty(e, 'pointerType', { value: pointerType }); Object.defineProperty(e, 'pointerId', { value: id }); el.dispatchEvent(e); return e; };
  const click = el => el && el.dispatchEvent(new W.MouseEvent('click', { bubbles: true, cancelable: true }));
  const $ = s => doc.querySelector(s), $$ = s => [...doc.querySelectorAll(s)];
  const ucard = RB.cards().find(c => c.type === 'U' && !(c.text || '').length && c.m >= 1) || RB.cards().find(c => c.type === 'U' && c.m >= 1 && !c.kwl.length);
  const plainBf = RB.cards().find(c => c.name === 'Packed Amphitheater'); // champions here +1 might: changes nothing about moving
  async function setup(n = 2, stack = false) {
    S.oppStack = stack;
    R.startGame(Array.from({ length: n }, (x, i) => RB.buildStarter(L[i].i, i + 1)), ['You', 'Bot 1', 'Bot 2', 'Bot 3'].slice(0, n), [false, ...Array(n - 1).fill(true)], n === 2 ? 'duel' : 'ffa');
    const G = S.G; for (let k = 0; k < 60 && G.pend; k++) { const P = G.pend; RB.act(G, P.pi, P.kind === 'mull' ? { t: 'answer', uids: [] } : RB.botAction(G, P.pi) || { t: 'answer', auto: true }); }
    G.bots = G.bots.map(() => false); S.cover = false; S.rollUntil = 0;
    G.pend = null; G.prio = null; G.sd = null; G.chain = []; G.turn = 0; G.phase = 'main';
    for (const o of Object.values(G.O)) if (o.zone === 'base' || o.zone === 'bf') { o.zone = 'deck'; o.bf = -1; }
    G.bfs.forEach(b => { b.ctrl = null; b.c = plainBf.i; }); // a battlefield with no text, so a random one can't change the moves under test
    R.renderGame(); await wait(30); return G;
  }
  const put = (G, pi, where) => { const o = Object.values(G.O).find(x => x.own === pi && x.zone === 'deck'); o.c = ucard.i; o.ctl = pi; o.exh = false; o.dmg = 0; o.moved = false;
    if (where === 'base') { o.zone = 'base'; o.bf = -1; } else { o.zone = 'bf'; o.bf = where; } G.P[pi].deck = G.P[pi].deck.filter(u => u !== o.uid); return o; };
  const unitEl = o => $(`#app .cd[data-u="${o.uid}"]`);
  const bfEl = i => $(`#app .bf[data-bfi="${i}"]`);
  const barText = () => ($('.bar') || {}).textContent || '';
  const bar = a => $(`.bar [data-act="${a}"]`);
  async function sel(...os) { if (!S.selMode) { click(bar('selmode')); await wait(10); } for (const o of os) { click(unitEl(o)); await wait(10); } }

  // 1. the basic flow: Move units, pick two, tap the battlefield itself (not only the small button)
  let G = await setup(); let a = put(G, 0, 'base'), b = put(G, 0, 'base'); R.renderGame(); await wait(20);
  ok(!!bar('selmode'), 'Move units shows when you have units that can move');
  await sel(a, b);
  ok(S.selMode && S.sel.length === 2 && unitEl(a).classList.contains('sel') && unitEl(b).classList.contains('sel'), 'two units picked and marked');
  ok(bfEl(0).classList.contains('droppable') && bfEl(1).classList.contains('droppable'), 'the battlefields they can move to are lit');
  ok(!!$('.bf[data-bfi="0"] [data-act="mvsel"]'), 'a Move 2 here button sits on each battlefield');
  click($('.bf[data-bfi="0"] .half.my-side')); await wait(30);
  ok(a.zone === 'bf' && a.bf === 0 && b.zone === 'bf' && b.bf === 0, `tapping the battlefield moves both there (a: ${a.zone} ${a.bf}, b: ${b.zone} ${b.bf}, select mode ${S.selMode})`);

  // 2. tapping the battlefield's name in select mode moves too, instead of opening its sheet
  G = await setup(); a = put(G, 0, 'base'); b = put(G, 0, 'base'); R.renderGame(); await wait(20);
  await sel(a, b); click($('.bf[data-bfi="1"] .band button[data-bf]')); await wait(30);
  ok(a.zone === 'bf' && a.bf === 1 && b.bf === 1 && !S.sheet, `tapping the battlefield's name moves them (${a.zone} ${a.bf}, sheet ${!!S.sheet})`);

  // 3. units already at a battlefield are lit and can be brought home together
  G = await setup(); a = put(G, 0, 0); b = put(G, 0, 0); G.bfs[0].ctrl = 0; R.renderGame(); await wait(20);
  click(bar('selmode')); await wait(10);
  ok(unitEl(a).classList.contains('can'), 'a unit at a battlefield is lit as one you can pick');
  await sel(a, b);
  ok(!!$('[data-act="mvsel"][data-dest="base"]') && $('#app .slot.base[data-drop="base"]').classList.contains('droppable'), 'your base is offered and lit');
  click($('#app .slot.base[data-drop="base"]')); await wait(30);
  ok(a.zone === 'base' && b.zone === 'base', `tapping your base brings them home (${a.zone}, ${b.zone})`);

  // 4. a picked unit that leaves or gets exhausted drops out instead of leaving no button at all
  G = await setup(); a = put(G, 0, 'base'); b = put(G, 0, 'base'); R.renderGame(); await wait(20);
  await sel(a, b); b.zone = 'trash'; R.renderGame(); await wait(20);
  ok(S.sel.length === 1 && /Move 1 here/.test(($('.bf[data-bfi="0"] [data-act="mvsel"]') || {}).textContent || ''), `a unit that died drops out of the pick (${S.sel.length} picked, button ${!!$('[data-act="mvsel"]')})`);
  G = await setup(); a = put(G, 0, 'base'); b = put(G, 0, 'base'); R.renderGame(); await wait(20);
  await sel(a, b); const btn = $('.bf[data-bfi="0"] [data-act="mvsel"]'); b.exh = true; click(btn); await wait(30);
  ok(a.zone === 'base' && S.selMode && S.sel.length === 1 && S.sel[0] === a.uid, `a move the rules refuse keeps your pick, less the unit that can't go (${a.zone}, mode ${S.selMode}, ${S.sel.length})`);

  // 5. units that share no destination: say so instead of showing nothing
  G = await setup(); a = put(G, 0, 'base'); b = put(G, 0, 0); G.bfs[0].ctrl = 0; R.renderGame(); await wait(20);
  await sel(a, b);
  ok(!$('[data-act="mvsel"]') && /same place|can't all/i.test(barText()), `a pick with no shared destination says why (${barText().replace(/\s+/g, ' ').slice(0, 90)})`);

  // 6. a unit you control but don't own can be picked
  G = await setup(); a = put(G, 0, 'base'); const st = put(G, 1, 'base'); st.ctl = 0; R.renderGame(); await wait(20);
  await sel(a, st);
  ok(S.sel.includes(st.uid), 'a unit you control but do not own can be picked');

  // 7. select mode ends by itself when the turn moves on or a showdown starts
  G = await setup(); a = put(G, 0, 'base'); b = put(G, 0, 'base'); R.renderGame(); await wait(20);
  await sel(a); G.turn = 1; R.renderGame(); await wait(20);
  ok(!S.selMode && !S.sel.length, 'select mode ends when it is no longer your turn');
  G.turn = 0; R.renderGame(); await wait(20);
  ok(!/Select units to move/.test(barText()) && !!bar('end'), 'your turn bar is back to normal afterwards');

  // 8. phone: a slow tap (held a moment, finger still) on a unit still picks it
  G = await setup(); a = put(G, 0, 'base'); b = put(G, 0, 'base'); R.renderGame(); await wait(20);
  click(bar('selmode')); await wait(10);
  under = $('#app .slot.base[data-drop="base"]');
  pe('pointerdown', unitEl(a), 100, 600, 'touch'); await wait(300); pe('pointerup', doc, 102, 601, 'touch'); click(unitEl(a)); await wait(20);
  ok(S.sel.includes(a.uid), `a slow tap on a unit picks it (${S.sel.length} picked)`);

  // 9. dragging one of the picked units carries the whole pick
  await wait(400); click(unitEl(b)); await wait(10);
  under = bfEl(1); pe('pointerdown', unitEl(a), 100, 600, 'touch'); await wait(300); pe('pointermove', doc, 200, 300, 'touch'); pe('pointerup', doc, 200, 300, 'touch'); await wait(40);
  ok(a.zone === 'bf' && a.bf === 1 && b.zone === 'bf' && b.bf === 1, `dragging a picked unit moves every picked unit (${a.zone} ${a.bf}, ${b.zone} ${b.bf})`);
  under = null; await wait(400); // a finished drag swallows the next tap for a moment, as on a real phone

  // 10. Cancel move and Escape still back out
  G = await setup(); a = put(G, 0, 'base'); R.renderGame(); await wait(20);
  await sel(a); const was = S.selMode && S.sel.length === 1; click(bar('cancelc')); await wait(10);
  ok(was && !S.selMode && !S.sel.length && a.zone === 'base', 'Cancel move backs out and nothing moves');

  // 11. three players with Stack opponents on: the battlefield tap works the same
  G = await setup(3, true); a = put(G, 0, 'base'); b = put(G, 0, 'base'); R.renderGame(); await wait(20);
  await sel(a, b); click($('.bf[data-bfi="0"] .half.my-side')); await wait(30);
  ok(a.bf === 0 && b.bf === 0, `three players, Stack opponents: tapping the battlefield moves both (${a.zone} ${a.bf})`);
  S.oppStack = false;

  ok(!errs.length, 'no page errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' || ') : ''));
  console.log(fails ? fails + ' failed · ERRORS ' + errs.length : 'all passed · ERRORS ' + errs.length);
  process.exit(fails ? 1 : 0);
})();
