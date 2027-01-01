// Game review screen: stepping, keys, grouping, table, windows on top, live results, hidden cards, wording and contrast.
// Run: node test/ui/review.js   (needs jsdom)
const { JSDOM, VirtualConsole } = require('jsdom'); const fs = require('fs'); const path = require('path').resolve(__dirname, '../..') + '/';
const read = f => fs.readFileSync(path + f, 'utf8'), errs = [];
const vc = new VirtualConsole(); vc.on('jsdomError', e => errs.push((e.stack || e.message).split('\n').slice(0, 3).join(' | '))); vc.on('error', (...a) => errs.push(a.join(' ')));
const dom = new JSDOM('<!DOCTYPE html><html lang="en"><body><div id="app"><button id="opener" data-act="review" data-id="255-0">Review</button></div></body></html>', { url: 'https://rift.test/', runScripts: 'outside-only', pretendToBeVisual: true, virtualConsole: vc });
const w = dom.window, doc = w.document;
for (const f of ['engine.js', 'review-core.js', 'review-model.js', 'review-words.js', 'review.js', 'review-ui.js']) w.eval(read(f));
const { RB, RV, RVW, RiftReview: RR, RiftReviewUI: UI } = w;
RB.loadDB(w.JSON.parse(read('cards.json')));
const model = w.RVModel || w.RVM; RV.init(RB, model); RVW.init(RB, RV);
RR.init({ RB, RV, RVW, model, tap: false, live: () => null, ctx: () => ({}), cards: () => [] });
const wait = ms => new Promise(r => setTimeout(r, ms));
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const fixture = () => w.JSON.parse(read('test/ui/review-fixture.json'));
const $ = s => doc.querySelector(s), $$ = s => [...doc.querySelectorAll(s)], r = k => $(`.rvw [data-r="${k}"]`), txt = e => (e ? e.textContent : '').replace(/\s+/g, ' ').trim();
const click = e => { if (typeof e === 'string') e = $(e); if (e.focus) e.focus(); e.dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true })); };
const key = (k, o) => { const e = new w.KeyboardEvent('keydown', Object.assign({ key: k, bubbles: true, cancelable: true }, o)); (doc.activeElement || doc.body).dispatchEvent(e); return e; };
const at = () => +txt(r('cnt')).split(' ')[0], vis = e => !!e && !e.closest('[hidden]');
const closed = [], saved = []; let analysed = 0; const real = { analyse: RR.analyse, save: RR.save, broken: RR.broken };
RR.save = x => { saved.push(x.id); return Promise.resolve(); };
UI.init({ RB, RR, RV, W: RVW, onClose: x => closed.push(x.id) });

(async () => {
  const rec = fixture(), N = rec.steps.length + 1;
  RR.analyse = () => { analysed++; return { stop() {} }; };
  $('#opener').focus(); UI.openRec(rec); await wait(60);
  /* frame */
  const el = $('.rvw');
  ok(el && el.parentNode === doc.body && el.getAttribute('role') === 'dialog' && txt(doc.getElementById(el.getAttribute('aria-labelledby'))) === 'Game review', 'opens as a labelled screen on the page body');
  ok(doc.activeElement === el && $('#app').hasAttribute('inert'), 'focus moves in, the page behind is out of reach');
  ok(analysed === 0, 'a finished review is not analysed again');
  ok(txt($('.rvw-head p')).startsWith('You lost 3 to 8 against Bot.'), 'header says the result in words: ' + txt($('.rvw-head p')));
  ok(at() === 1 && txt(r('cnt')) === `1 of ${N}`, 'counter starts at 1 of ' + N);
  /* summary */
  ok(txt(r('sumT')) === '2 plays to look at' && $$('.rvw-jumps li').filter(vis).length === 2, 'summary names the two costliest plays');
  ok(txt(r('sumOk')) === 'For 15 of 18 graded plays, nothing we tried did clearly better.', txt(r('sumOk')));
  ok(txt(r('counts').querySelector('[data-g="best"]')) === 'Best 14' && $$('.rvw-counts .rvw-i').length === 6, 'count per grade, each with its own shape');
  ok(!/accuracy %|\d+% accuracy/i.test(txt(el)), 'no single accuracy percentage');
  click('.rvw-jump'); ok(at() === 21 && txt(r('play')).startsWith('Play Sea Monkey'), 'a summary button jumps to its play');
  /* the decision */
  ok(txt(r('grade')) === 'Mistake' && !!r('grade').querySelector('svg path'), 'grade is a word plus a shape');
  ok(txt(r('sug')) === 'Suggested play Play Ziggs', 'suggested play is shown');
  ok(txt(r('cost')) === 'Cost: about 13 points of win chance (likely 12 to 15)', txt(r('cost')));
  ok(txt(r('winN')) === '24%' && /^likely 23 to 25/.test(txt(r('winR'))), `win chance ${txt(r('winN'))}, ${txt(r('winR'))}`);
  ok($$('.rvw-c.hit').length === 1 && /played in this step/.test($('.rvw-c.hit').getAttribute('aria-label')) && $$('.rvw-c.sug').length === 1, 'the played and the suggested card are marked on the board, in words too');
  /* timeline */
  const tl = r('tl'), cur = () => $$('.rvw-tl [aria-current="step"]');
  ok(tl.tagName === 'OL' && $$('.rvw-row').length === N, 'timeline lists every step');
  ok(cur().length === 1 && +cur()[0].dataset.i === 20, 'one row is the current step');
  const fold = $('.rvw-x[aria-expanded="true"]'), kids = $('#' + fold.getAttribute('aria-controls'));
  ok(vis(kids) && kids.querySelector('[data-i="21"]') && $$('.rvw-x[aria-expanded="true"]').length === 1, 'the group with the current step opens by itself');
  const other = $('.rvw-x[aria-expanded="false"]'); click(other); ok(other.getAttribute('aria-expanded') === 'true' && vis($('#' + other.getAttribute('aria-controls'))), 'another group opens with its button');
  click(r('next')); click(r('next')); click(r('next')); ok(at() === 24 && other.getAttribute('aria-expanded') === 'true', 'and stays open while stepping');
  ok($$('.rvw-tl h4').some(h => txt(h) === 'Turn 6, your turn') && $$('.rvw-tl h4').some(h => txt(h) === 'Turn 7, Bot’s turn'), 'turn headings say whose turn it is');
  /* keys */
  key('ArrowLeft'); ok(at() === 23, 'Left goes back a step'); key('ArrowRight'); ok(at() === 24, 'Right goes on a step');
  key('ArrowRight', { shiftKey: true }); ok(at() === 27, 'Shift and Right goes to the next turn'); key('ArrowLeft', { shiftKey: true }); ok(at() === 21, 'Shift and Left goes to the previous turn');
  key('ArrowDown', { shiftKey: true }); ok(at() === 27, 'Shift and Down too'); key('ArrowUp', { shiftKey: true }); ok(at() === 21, 'Shift and Up too');
  key('Home'); ok(at() === 1, 'Home'); key('End'); ok(at() === N && txt(r('when')) === 'Game over' && txt(r('winN')) === 'You lost', 'End shows the final position');
  key('m'); ok(at() === 16 && txt(r('grade')) === 'Inaccuracy', 'M goes to the next play to look at'); key('m'); ok(at() === 21, 'and on to the one after it');
  key('ArrowRight', { ctrlKey: true }); ok(at() === 21, 'browser shortcuts are left alone');
  let leaked = 0; const spy = () => leaked++; doc.addEventListener('keydown', spy); key('ArrowRight'); doc.removeEventListener('keydown', spy); ok(!leaked, 'the table under the screen never sees the keys');
  for (const [k, n] of [['pturn', 'Previous turn'], ['nturn', 'Next turn'], ['prev', 'Previous'], ['next', 'Next'], ['nbad', 'Next play to look at']]) ok(txt(r(k)).replace(/[←→]/g, '').trim() === n, `button: ${n}`);
  key('Home'); ok(r('prev').getAttribute('aria-disabled') === 'true' && r('pturn').getAttribute('aria-disabled') === 'true', 'nothing before the first step'); click(r('prev')); ok(at() === 1 && doc.activeElement === r('prev'), 'and focus stays on the button');
  click(r('nbad')); await wait(260); ok(txt(r('live')) === `Step 16 of ${N}. Turn 4. Move Jinx to Trifarian War Camp. Inaccuracy.`, 'live message: ' + txt(r('live')));
  ok($$('.rvw [aria-live]').every(e => e.getAttribute('aria-live') === 'polite'), 'live messages are polite');
  /* focus on a card survives a step */
  const cd = $('.rvw-p.me .rvw-slot button'); cd.focus(); const u = cd.dataset.u; key('ArrowRight'); ok(doc.activeElement.dataset.u === u && doc.activeElement.isConnected, 'focus stays on a card while stepping');
  /* graph */
  const g = r('graph'); ok(g.getAttribute('role') === 'slider' && g.getAttribute('aria-valuenow') === '17' && +g.getAttribute('aria-valuemax') === N, 'graph works as one slider'); g.focus(); key('ArrowRight'); ok(at() === 18 && /Turn 4/.test(g.getAttribute('aria-valuetext')), 'and moves with the arrow keys: ' + g.getAttribute('aria-valuetext'));
  ok(g.querySelectorAll('.pt').length === 2 && g.querySelector('.pt.g-mistake path.s').getAttribute('d') !== g.querySelector('.pt.g-inaccuracy path.s').getAttribute('d') && /Even/.test(g.textContent), 'marked plays use different shapes, and the halfway line is labelled');
  g.getBoundingClientRect = () => ({ left: 0, top: 0, width: 340, height: 128 }); g.dispatchEvent(new w.MouseEvent('click', { bubbles: true, clientX: 44 + 286 * 20 / 42 })); ok(at() === 21, 'clicking the graph goes to that play');
  /* table */
  click(r('tabBtn')); const tb = r('tbl'); ok(vis(tb) && !vis(g) && r('tabBtn').getAttribute('aria-expanded') === 'true' && txt(r('tabBtn')) === 'Show as graph', 'graph switches to a table');
  ok(tb.querySelectorAll('thead th[scope="col"]').length === 4 && tb.querySelectorAll('tbody tr').length === 19 && !!tb.querySelector('caption'), 'a real table with a row per graded play');
  ok(txt(tb.querySelector('tr[aria-current]')) === '6Play Sea Monkey (with the extra cost)24%Mistake', 'the current row: ' + txt(tb.querySelector('tr[aria-current]')));
  click(tb.querySelector('button[data-i="15"]')); ok(at() === 16 && +tb.querySelector('tr[aria-current]').dataset.i === 15, 'a table row goes to its play'); click(r('tabBtn')); ok(vis(g), 'and back to the graph');
  /* full decision */
  key('m'); click(r('full')); let d = $('.rvw-dlg'); const D = () => txt($('.rvw-dlg'));
  ok(d.getAttribute('aria-modal') === 'true' && txt(doc.getElementById(d.getAttribute('aria-labelledby'))) === 'Full decision' && d.contains(doc.activeElement), 'full decision opens on top with focus in it');
  ok($('.rvw-scroll').hasAttribute('inert') && $('.rvw-nav').hasAttribute('inert'), 'the screen under it is out of reach');
  ok(/Wins 10% of simulated games/.test(D()) && /Wins 24% of simulated games/.test(D()), 'both lines with whole percents');
  ok(/One way it can go/.test(D()) && /Bot: Reveal Pakaa Cub/.test(D()) && /You: End turn/.test(D()) && /Cards you couldn’t see are guesses/.test(D()), 'follow-up steps say who does each, and that they are guesses');
  ok($$('.rvw-opts li').length === 8 && $$('.rvw-opts .obar').length === 8 && $$('.rvw-opts .rvw-pill').filter(x => txt(x) === 'Quick look').length === 5, 'every option with bar and number, quick looks marked');
  ok(/Clear: the gap held up in 320 simulated games per play\./.test(D()) && /bots playing each line out\. They can miss long-term plans, bluffs and reads on your opponent/.test(D()), 'how sure, and what the bots can miss');
  ok($$('.rvw-dlg .why li').length === 2, 'all reasons listed');
  const bs = [...d.querySelectorAll('button')]; bs[bs.length - 1].focus(); ok(key('Tab').defaultPrevented && doc.activeElement === bs[0], 'Tab wraps to the start'); ok(key('Tab', { shiftKey: true }).defaultPrevented && doc.activeElement === bs[bs.length - 1], 'Shift and Tab wraps to the end');
  key('ArrowRight'); ok(at() === 21, 'arrow keys do not step the game behind it');
  click(bs[bs.length - 1]); ok($$('.rvw-dlg').length === 2 && /Grade guide/.test(txt($$('.rvw-dlg')[1])), 'the grade guide opens over it');
  key('Escape'); ok($$('.rvw-dlg').length === 1 && doc.activeElement === bs[bs.length - 1], 'Esc closes only the top one, focus returns');
  key('Escape'); ok(!$('.rvw-dlg') && doc.activeElement === r('full') && !$('.rvw-scroll').hasAttribute('inert') && $('.rvw'), 'Esc again returns to the Full decision button');
  /* the fuller why, on a play that has one */
  { const was = at(), i = rec.steps.findIndex(x => x.r && x.r.sug), q = rec.steps[i].r; q.because = { first: 'You score about 1.8 points at Minefield by the start of your next turn, against 0 after your play.', sets: ['You can also play Viktor this turn: that happens 92% of the time.'], stops: [], short: ['It doesn’t take Minefield this turn.'], clear: true, tested: true }; q.why = [q.because.first];
    key('Home'); for (let k = 0; k < i; k++) click(r('next')); const more = r('more');
    ok(vis(more) && !more.open && txt(r('say')).startsWith('You score about 1.8 points') && txt(more.querySelector('summary')) === 'More on why', 'the one-line answer shows first, the rest is folded under "More on why"');
    ok(txt(r('moreB')) === 'What it sets upYou can also play Viktor this turn: that happens 92% of the time.Why your play fell shortIt doesn’t take Minefield this turn.', 'with a heading for each part, and none for an empty one: ' + txt(r('moreB')));
    click(r('full')); ok(/Why the suggested play did better ?You score about 1\.8 points/.test(D()) && /What it sets up/.test(D()) && /Checked by playing on without what’s named here/.test(D()), 'the full decision has all of it, and how it was checked'); key('Escape');
    click(r('next')); ok(!vis(more) || txt(r('moreB')) !== '', 'and it goes with the play it belongs to');
    key('Home'); while (at() < was) click(r('next')); }
  /* guide */
  const gb = $('.rvw-head [data-rvw="guide"]'); click(gb); const gt = D();
  ok($$('.rvw-dlg tbody tr').length === 6 && /5 to 10/.test(gt) && /10 to 20/.test(gt) && /20 or more/.test(gt) && /what you could see/.test(gt) && /hidden cards stay hidden/.test(gt) && /clear evidence/.test(gt) && /only one option/.test(gt) && /estimate/.test(gt), 'grade guide has the cut-offs and the limits'); key('Escape'); ok(doc.activeElement === gb, 'focus returns to Grade guide');
  /* card details */
  const lg = $('.rvw-p.me .rvw-slot button'); click(lg); ok(/^Jinx|Legend/.test(D()) && /Legend/.test(D()), 'a card opens its text'); key('Escape'); ok(doc.activeElement.dataset.u === lg.dataset.u, 'focus returns to the card');
  click('.rvw-bf h4 button'); ok(/Battlefield/.test(D()), 'a battlefield opens its text'); key('Escape');
  click('[data-rvw="trash"]'); ok(/trash/.test(D()) && $$('.rvw-tr li').length > 0, 'trash lists its cards'); key('Escape');
  /* a picture that won't load */
  { const im = $('.rvw-board img'), b = im.closest('button'); im.dispatchEvent(new w.Event('error')); im.dispatchEvent(new w.Event('error')); ok(!b.querySelector('img') && txt(b.querySelector('.n')).length > 0, 'a missing picture leaves the card name'); }
  /* every step: no broken words, nothing of the opponent's hand */
  const bad = /undefined|NaN|\[object|null|\{[A-Z]\}|\bpp\b|\bEV\b|rollout|\bSE\b|[–—]/, hid = RB.hiddenIdx(); let odd = [], hands = 0, names = 0; key('Home');
  for (let i = 0; i < N; i++) {
    const G = RV.unpack(i < rec.steps.length ? rec.steps[i].V : rec.endV), own = txt(r('board')) + ' ' + $$('.rvw-board [aria-label]').map(e => e.getAttribute('aria-label')).join(' ');
    const t = $$('.rvw-head,.rvw-sum,.rvw-win,.rvw-dec,.rvw-time,.rvw-nav').map(txt).join(' ') + own.replace(/[–—]/g, ''); if (bad.test(t)) odd.push(i + ': ' + bad.exec(t)[0]);
    const hb = $('.rvw-p.op .rvw-piles'); if (!txt(hb).startsWith(`Hand ${G.P[1].hand.length}`) || hb.querySelectorAll('img').length) hands++;
    if (G.P[1].hand.some(x => G.O[x].c !== hid) || $$('.rvw-board [data-u]').some(b => G.P[1].hand.includes(b.dataset.u))) names++;
    if (at() !== i + 1) odd.push('counter ' + i); if (!r('full').hidden && [20, 13, 2].includes(i)) { click(r('full')); if (bad.test(D())) odd.push('full ' + i + ' ' + bad.exec(D())[0]); key('Escape'); }
    key('ArrowRight');
  }
  ok(!odd.length, `all ${N} steps read cleanly ${odd.join(', ')}`); ok(!hands && !names, 'the opponent’s hand is a count and card backs at every step');
  { const seen = $$('.rvw-row:not(.mine)').map(b => [+b.dataset.i, b.querySelector('img')]).filter(x => x[1]); ok(seen.length >= 10 && seen.every(([i, im]) => { const c = RB.cards().find(c => c.img && im.dataset.raw === RB.imgUrl(c)); return rec.steps[i].t.includes(c.name) || rec.steps[i].t.includes(RV.short(c.name)); }), `card pictures on other players' steps only show cards the log names (${seen.length})`); }
  key('Home'); key('ArrowRight'); ok(txt(r('play')) === 'Bot mulligans 1' && !txt(r('grade')) && r('full').hidden, 'someone else’s step has no grade');
  const uns = $$('.rvw button,.rvw [role="slider"],.rvw [role="dialog"]').filter(b => !txt(b) && !b.getAttribute('aria-label') && !b.getAttribute('aria-labelledby') && vis(b)); ok(!uns.length, 'every control has a name'); ok($$('.rvw img').every(i => i.hasAttribute('alt')), 'every picture has an alt');
  const ids = $$('[id]').map(e => e.id); ok(new Set(ids).size === ids.length, 'no id is used twice'); ok(!$('.rvw .btn[data-act],.rvw [data-act]'), 'no control the page’s own click handler would pick up');
  /* close */
  key('Escape'); ok(!$('.rvw') && doc.activeElement.id === 'opener' && !$('#app').hasAttribute('inert') && closed.length === 1 && !doc.documentElement.classList.contains('rvw-open'), 'Esc closes the review and focus returns to its button'); ok(!saved.length, 'an unchanged review is not saved again');

  /* live results */
  const lv = fixture(), full = fixture(); for (const s of lv.steps) delete s.r; delete lv.done; delete lv.sum; let tick, stopped = 0; const todo = full.steps.map((s, i) => s.r ? i : -1).filter(i => i >= 0);
  RR.analyse = (x, cb) => { tick = cb; return { stop() { stopped++; } }; };
  UI.openRec(lv); await wait(40); let done = 0; const T = todo.length, send = n => { while (done < n) { const i = todo[done++]; lv.steps[i].r = full.steps[i].r; } if (done === T) lv.done = true; tick({ total: T, left: T - done, second: 0, done, over: done === T }); };
  send(0); ok(vis(r('prog')) && r('progB').max === T && txt(r('progT')) === `Looking at your plays: 0 of ${T}` && r('prog').querySelector('label').htmlFor === r('progB').id, 'progress has words and a real progress bar'); ok(/Looking at 18 plays/.test(txt(r('live2'))), 'start is announced');
  while (at() < 21) key('ArrowRight'); ok(/Not looked at yet/.test(txt(r('say'))) && r('full').hidden, 'a play still waiting says so');
  const row = $('.rvw-row[data-i="20"]'); r('next').focus(); $('.rvw-scroll').scrollTop = 40; const said = txt(r('live2')); send(4); ok(txt(r('live2')) === said, 'single results are not announced');
  send(12); ok(/halfway/.test(txt(r('live2'))), 'halfway is announced'); ok(txt(r('grade')) === 'Mistake' && txt(row.querySelector('.g')) === 'Mistake' && $('.rvw-row[data-i="20"]') === row, 'results fill in where you are, in place');
  ok(doc.activeElement === r('next') && at() === 21 && $('.rvw-scroll').scrollTop === 40, 'focus, step and scroll stay put');
  click(r('full')); lv.steps[20].r = Object.assign({}, full.steps[20].r, { gap: 9, lo: 7, hi: 11 }); tick({ total: T, left: 6, second: 1, done, over: false }); ok(/about 9 points/.test(D()) && $('.rvw-dlg').contains(doc.activeElement), 'an open full decision updates too'); key('Escape');
  UI.close(); ok(stopped === 1 && saved.length === 1, 'closing stops the analysis and keeps what it found');
  UI.openRec(lv); await wait(40); send(T); ok(!vis(r('prog')) && /Review done\. 2 plays to look at/.test(txt(r('live2'))), 'the end is announced: ' + txt(r('live2'))); UI.close();
  /* it can't run here */
  const br = fixture(); for (const s of br.steps) delete s.r; delete br.done; delete br.sum; RR.broken = () => true; UI.openRec(br); await wait(40);
  ok(/couldn’t run on this device/.test(txt(r('sumMsg'))) && vis(r('sumMsg')) && !vis(r('prog')), 'says plainly when the review can’t run'); key('End'); ok(at() === N, 'and the replay still works'); UI.close(); RR.broken = real.broken;
  const er = fixture(); const dead = er.steps.filter(s => s.r); for (const s of dead) delete s.r; delete er.done; RR.analyse = (x, cb) => { for (const s of dead) s.err = 'x'; setTimeout(() => cb({ total: T, left: 0, second: 0, done: T, over: true }), 0); return { stop() {} }; }; UI.openRec(er); await wait(40); ok(/couldn’t run on this device/.test(txt(r('sumMsg'))), 'and when every play failed'); UI.close();

  /* three and four players */
  for (const n of [3, 4]) {
    const L = RB.cards().filter(c => c.type === 'L'), ds = Array.from({ length: n }, (x, k) => RB.buildStarter(L[k * 5].i, k + 1)), nm = ['Ken', 'Ann', 'Bo', 'Cy'].slice(0, n);
    const G = RB.newGame(ds, { seed: 77, names: nm, bots: nm.map(() => true), first: 1, format: n === 4 ? '2v2' : 'ffa' }), sts = [], one = () => w.JSON.stringify(RV.pack(RV.seatView(G, 1)));
    for (let k = 0; k < 90 && G.win === null; k++) { const V = one(), pi = RB.actor(G), tn = G.tn; RB.botStep(G); sts.push({ pi, mine: pi === 1, tn, ph: 'Main phase', t: `${nm[pi]} takes a step`, c: -1, head: k % 3 === 0, auto: pi === 1, lines: [], V, opts: 0 }); }
    const rc = { id: '9-1', when: 1, seat: 1, names: nm, n, format: G.format, target: G.target, legends: G.P.map(p => G.O[p.legend].c), steps: sts, win: null, result: 'win', pts: nm.map((x, k) => n === 4 ? [3, 9][k % 2] : k + 2), turns: G.tn, endV: one(), done: true };
    UI.openRec(rc); await wait(30); key('End'); const mats = $$('.rvw-ops .rvw-p').length, b = txt(r('board')); let od = 0; for (let k = 0; k < 90; k++) { if (bad.test(txt($('.rvw')).replace(/[–—]/g, ''))) od++; key('ArrowLeft'); }
    ok(mats === n - 1 && !od && !/Ann/.test(txt($('.rvw-ops'))) && /You/.test(b), `${n} players: every other player has a side (${txt($('.rvw-head p b'))})`); UI.close();
  }
  /* what the costly plays have in common, playing on from a position, and the phone's back button */
  { const tick = () => wait(40); let got = null; UI.close(); await tick(); UI.init({ RB, RR, RV, W: RVW, onClose: x => closed.push(x.id), onPlay: (G, rc) => { got = { G, rc }; }, unfinished: () => true });
    const x = fixture(), len0 = w.history.length; UI.openRec(x); await tick();
    ok(vis(r('hab')) && r('habL').children.length > 0 && [...r('habL').children].every(li => /^You|^The right card|^Your opening|^Choices/.test(txt(li)) && /\(\d+ plays?/.test(txt(li))), 'the summary says where the cost came from: ' + [...r('habL').children].map(txt).join(' / '));
    ok(!vis(r('playon')), 'no "Play on from here" at the setup step'); click('.rvw-jump'); ok(vis(r('playon')), 'a play of yours has "Play on from here"');
    click(r('playon')); ok(/dealt again at random/.test(txt($('.rvw-dlg'))) && /replaces your unfinished game/.test(txt($('.rvw-dlg'))), 'it says what happens first, and that an unfinished game is replaced');
    w.history.back(); await tick(); await tick(); ok(!$('.rvw-dlg') && !!$('.rvw'), 'Back closes the window on top first'); w.history.back(); await tick(); await tick(); ok(!$('.rvw'), 'and then the review');
    UI.openRec(fixture()); await tick(); click($('.rvw-hb [data-rvw="close"]')); await tick(); await tick(); ok(!$('.rvw') && w.history.length <= len0 + 1, 'Close takes the history entry out again'); w.dispatchEvent(new w.PopStateEvent('popstate')); await tick(); ok(!$('.rvw'), 'a later Back does nothing here');
    UI.openRec(fixture()); await tick(); click('.rvw-jump'); const before = x.steps[at() - 1]; click(r('playon')); click('[data-rvw="playgo"]'); await tick();
    const hid = RB.hiddenIdx(), V = RV.unpack(before.V); ok(got && !$('.rvw') && got.G.tn === before.tn && RB.actor(got.G) === got.rc.seat && Object.values(got.G.O).every(o => o.c !== hid), 'Start hands over a full game at that turn, with every hidden card dealt');
    ok(got && Object.keys(V.O).every(u => V.O[u].c === hid || got.G.O[u].c === V.O[u].c) && !RB.act(got.G, got.rc.seat, before.a).err, 'the cards you saw are where they were, and your play is legal there');
    UI.init({ RB, RR, RV, W: RVW, onClose: x => closed.push(x.id) }); UI.openRec(fixture()); await tick(); }
  /* a phone: the verdict sits over the board, and goes back beside it on a wide screen */
  { const mm = w.matchMedia, set = on => { w.matchMedia = q => ({ matches: on && /max-width:759px/.test(q), addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }); };
    set(true); UI.openRec(fixture()); await wait(30); ok(r('dec').nextElementSibling === r('boardS'), 'phone: your play and the better one come before the board'); key('m'); ok(txt(r('grade')), 'phone: the grade still fills in'); UI.close();
    set(false); UI.openRec(fixture()); await wait(30); ok(r('dec').parentNode === r('panel') && r('dec').nextElementSibling === r('time'), 'wide: they stay in the side panel'); UI.close(); w.matchMedia = mm; }
  /* 300 steps */
  { const big = fixture(), one = big.steps; big.steps = []; while (big.steps.length < 300) big.steps.push(...one.slice(3, 42).map(s => Object.assign({}, s, { tn: s.tn + big.steps.length }))); const t0 = Date.now(); UI.openRec(big); const t1 = Date.now(); await wait(30); const r0 = $$('.rvw-row')[5]; const t2 = Date.now(); for (let i = 0; i < 40; i++) key('ArrowRight'); const t3 = Date.now(); ok(t1 - t0 < 4000 && (t3 - t2) / 40 < 120 && $$('.rvw-row')[5] === r0, `300 steps: opens in ${t1 - t0} ms, ${Math.round((t3 - t2) / 40)} ms a step here`); UI.close(); }

  /* opening by id, and the list of recent games */
  RR.load = async id => id === '255-0' ? fixture() : null; ok(await UI.open('nope') === false && !$('.rvw'), 'an unknown game opens nothing'); await UI.open('255-0'); ok(!!$('.rvw'), 'opens by id'); UI.close();
  ok(UI.recentHtml([]) === '' && UI.recentHtml(null) === '', 'no recent games, no list');
  { const f = fixture(), box = doc.createElement('div'); box.innerHTML = UI.recentHtml([{ id: f.id, when: Date.now(), seat: 0, names: ['You', '<b>Bo</b>'], legends: f.legends, n: 2, format: 'duel', result: 'loss', pts: f.pts, turns: 11, sum: f.sum }]); const t = txt(box);
    ok(/Loss 3 to 8 against/.test(t) && /11 turns, today at/.test(t) && /2 plays to look at/.test(t) && !box.querySelector('p b b') && t.includes('<b>Bo</b>'), 'recent game: ' + t); ok(box.querySelector('[data-act="review"]').dataset.id === f.id && box.querySelector('[data-act="reviewdel"]').getAttribute('aria-label').startsWith('Delete'), 'with Review and Delete buttons'); }

  /* contrast, from the real style sheets, in both themes */
  const vars = {}; for (const src of [/:root\{color-scheme[\s\S]*?--hex/.exec(read('index.html'))[0], /\.rvw,\.rvw-recent\{[\s\S]*?\}/.exec(read('review.css'))[0]]) for (const m of src.matchAll(/--([\w-]+):(light-dark\((#\w+),(#\w+)\)|#\w+|var\(--[\w-]+\))/g)) vars[m[1]] = m[3] ? [m[3], m[4]] : m[2].startsWith('var') ? m[2].slice(6, -1) : [m[2], m[2]];
  const rgb = h => { h = h.slice(1); if (h.length === 3) h = [...h].map(x => x + x).join(''); return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)); }, col = (n, t) => { const v = vars[n]; if (!v) throw new Error('no colour ' + n); return typeof v === 'string' ? col(v, t) : rgb(v[t]); };
  const lum = c => { const [a, b, d] = c.map(v => (v /= 255) <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * a + .7152 * b + .0722 * d; }, con = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); }, mixc = (a, b, p) => a.map((v, i) => v * p + b[i] * (1 - p));
  for (const t of [0, 1]) {
    const th = t ? 'dark' : 'light', P = col('panel', t), A = col('rvw-act', t), low = [], need = (n, a, b, min) => { const c = con(a, b); if (c < min) low.push(`${n} ${c.toFixed(2)}`); return c; }, now = mixc(A, P, .14); let least = 99;
    for (const g of ['best', 'close', 'good', 'inaccuracy', 'mistake', 'blunder', 'only']) { const c = col('rvw-' + g, t); least = Math.min(least, need(g + ' badge', c, mixc(c, P, .12), 4.5), need(g + ' on panel', c, P, 4.5), need(g + ' on the current row', c, now, 4.5)); }
    for (const bg of ['panel', 'panel2', 'bg', 'felt']) { need('text on ' + bg, col('ink', t), col(bg, t), 4.5); need('quiet text on ' + bg, col('mute', t), col(bg, t), 4.5); }
    need('quiet text on the current row', col('mute', t), now, 4.5); need('accent text', A, P, 4.5); need('accent text on pill', A, col('panel2', t), 4.5); need('marked card tag', P, A, 4.5); need('graph line', A, P, 3); need('graph line on its fill', A, mixc(A, P, .2), 3); need('halfway line on the fill', col('mute', t), mixc(A, P, .2), 3); need('focus ring on page', A, col('bg', t), 3); need('focus ring on side', A, col('felt', t), 3); need('opponent edge', col('Fury', t), P, 3);
    ok(!low.length, `contrast, ${th}: lowest grade colour ${least.toFixed(2)} ${low.join(', ')}`);
  }
  { const css = read('review.css'); ok(!/transition|animation:/.test(css), 'nothing moves by itself'); const small = [...css.matchAll(/font(?:-size)?:[^;}]*?(\d+)px/g)].map(m => +m[1]).filter(x => x < 12); ok(!small.length, 'no text under 12px'); ok(css.split('{').length === css.split('}').length, 'style sheet braces match'); }
  ok(!errs.length, 'no script errors ' + errs.slice(0, 3).join(' || '));
  console.log(fails ? `${fails} FAILED` : 'All review screen checks passed'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('FAIL ' + (e.stack || e)); process.exit(1); });
