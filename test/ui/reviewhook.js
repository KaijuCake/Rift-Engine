// Game review wiring: recording against a bot, in pass and play and online, what a record may hold, the end screen button, the recent games list.
const { JSDOM, VirtualConsole } = require('jsdom'); const fs = require('fs'), vm = require('vm'); const path = require('path').resolve(__dirname, '../..') + '/';
const errs = [];
const read = f => fs.existsSync(path + f) ? fs.readFileSync(path + f, 'utf8') : ''; // the table has to work without the review's own files too
const html = fs.readFileSync(path + 'index.html', 'utf8').replace(/<script src="([\w-]+\.js)(?:\?[^"]*)?"><\/script>/g, (m, f) => `<script>${read(f)}</script>`);
const cardsText = fs.readFileSync(path + 'cards.json', 'utf8');
/* the review worker, run in this process: the same files, a much smaller number of test games */
let thinker = null, jobs = 0;
function think() { if (thinker) return thinker; const c = vm.createContext({ console }); vm.runInContext('var self = globalThis, window = globalThis;', c); for (const f of ['engine.js', 'review-core.js', 'review-model.js', 'review-words.js']) vm.runInContext(read(f), c); c.txt = cardsText; vm.runInContext('RB.loadDB(JSON.parse(txt)); RV.init(RB, globalThis.RVModel); RVW.init(RB, RV);', c); return thinker = c; }
class FakeWorker {
  postMessage(m) { m = JSON.parse(JSON.stringify(m)); if (m.t === 'init') { think(); setTimeout(() => this.out({ t: 'ready' }), 1); return; } if (m.t !== 'job') return; jobs++; FakeWorker.jobs.push(m.job);
    setTimeout(() => { if (this.dead) return; const c = think(); c.job = JSON.stringify(m.job.need || m.job.done ? m.job : Object.assign(m.job, { cfg: { turns: 1, look: 6, keep: 2, mid: 6, final: 20 } })); let r; try { r = { t: 'done', id: m.id, r: JSON.parse(vm.runInContext('job = JSON.parse(job); JSON.stringify(job.need ? RV.batch(job, job.need) : job.done ? RVW.words(job, job.done) : RVW.report(job))', c)) }; } catch (e) { r = { t: 'fail', id: m.id, err: String(e) }; } this.out(r); }, FakeWorker.delay); }
  out(d) { if (!this.dead && this.onmessage) this.onmessage({ data: d }); }
  terminate() { this.dead = true; }
}
FakeWorker.delay = 30; FakeWorker.jobs = [];
function mk(name) {
  const vc = new VirtualConsole(); vc.on('jsdomError', e => errs.push(name + ': ' + (e.stack || e.message).split('\n').slice(0, 3).join(' | '))); vc.on('warn', (...a) => { if (/^review/.test(String(a[0]))) errs.push(name + ' warned: ' + a.map(x => x && x.stack || x).join(' ').slice(0, 400)); });
  const dom = new JSDOM(html, { url: 'https://rift.test/?debug#play', runScripts: 'dangerously', pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(w) { w.scrollTo = () => {}; w.HTMLCanvasElement.prototype.getContext = () => null; w.fetch = async () => ({ ok: true, body: null, text: async () => cardsText });
      if (!process.env.NOWORKER) w.Worker = FakeWorker;
      w.matchMedia = () => ({ matches: false, addEventListener() {} }); w.HTMLElement.prototype.scrollIntoView = () => {}; w.Element.prototype.animate = () => ({ finished: Promise.resolve(), cancel() {} }); } });
  if (dom.window.RiftReview) dom.window.RiftReview.tune = { look: 6, lookTurns: 1, keep: 2, mid: 6, midTurns: 1, final: 20, finalTurns: 1 }; // short looks, so the test stays quick
  return dom.window;
}
const wait = ms => new Promise(r => setTimeout(r, ms));
async function until(f, ms) { for (let t = 0; t < (ms || 5000); t += 20) { let x; try { x = f(); } catch (e) {} if (x) return x; await wait(20); } return null; }
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const click = (w, sel) => { const el = typeof sel === 'string' ? w.document.querySelector(sel) : sel; if (!el) throw new Error('missing ' + sel); el.dispatchEvent(new w.MouseEvent('click', { bubbles: true })); };
const text = (w, sel) => { const el = w.document.querySelector(sel); return el ? el.textContent.replace(/\s+/g, ' ').trim() : ''; };
/* rooms over a fake network that keeps every message it carried */
const hub = new Map(), wire = []; let nid = 0;
function fakeNet(w, label) {
  w.RiftNet.available = async () => 'peer';
  w.RiftNet.open = async () => {
    const id = 'p' + (++nid) + label;
    const ep = { id, onMsg: null, onPeers: null, onStatus: null,
      send(m, to) { const s = JSON.stringify(m); wire.push({ from: label, to, s }); for (const [pid, e] of hub) if (pid !== id && (!to || to === pid)) setTimeout(() => e.onMsg && e.onMsg(JSON.parse(s), id), 3); },
      close() { hub.delete(id); for (const e of hub.values()) e.onPeers && e.onPeers({ left: [id], joined: [] }); } };
    hub.set(id, ep); return ep;
  };
}
async function pages(...names) {
  const ws = names.map(mk); for (const w of ws) await until(() => w.__rift, 10000); await wait(300);
  ws.forEach((w, i) => { fakeNet(w, names[i]); w.localStorage.setItem('rift.pid', JSON.stringify('pid' + names[i])); w.__rift.S.netKind = 'peer'; w.__rift.S.mode = 'online'; w.__rift.S.name = names[i]; });
  return ws;
}
const store = w => w.localStorage;
(async () => {
  /* ---------------------------------------------------------------- a game against the bot */
  const w = mk('solo'); await until(() => w.__rift, 10000); await wait(300);
  const R = w.__rift, S = R.S, RB = w.RB, RR = w.RiftReview, L = RB.cards().filter(c => c.type === 'L'), doc = w.document;
  if (!w.RiftReviewUI) w.RiftReviewUI = { open(id) { w.opened = id; }, close() { w.closedUI = 1; }, recentHtml: ms => ms.map(m => `<div class="rg">${m.names.join(' vs ')}<button data-act="review" data-id="${m.id}">Review</button><button data-act="reviewdel" data-id="${m.id}">Remove</button></div>`).join('') };
  const UI = w.RiftReviewUI, open0 = UI.open; UI.open = id => { w.opened = id; try { return open0(id); } catch (e) { errs.push('open: ' + e.stack); } };
  S.speed = 5; S.endMin = 10; S.anim = false; S.turnSec = 0;
  const deck = RB.buildStarter(L[0].i, 1);
  R.startGame([deck, RB.buildStarter(L[1].i, 2)], ['You', 'Bot'], [false, true], 'duel', { first: 0, pickBfs: false });
  R.doAct({ t: 'answer', uids: [] });
  const mine = () => { const G = S.G; return G.win === null && RB.actor(G) === 0 && G.noResp !== 0; };
  await until(() => mine() && S.G.phase === 'main' && !S.G.pend);
  const rec = () => RR.running(0), sent = [{ t: 'answer', uids: [] }];
  ok(rec() && rec().id === `${S.G.gid}-0` && rec().steps[0].t === 'Keep the opening hand' && rec().steps[0].mine, 'recording starts with your opening hand (' + (rec() && rec().steps[0].t) + ')');
  ok(!RR.running(1), 'nothing is recorded for the bot\'s seat');
  // an undo takes its step back out
  const n0 = rec().steps.length; R.doAct({ t: 'end' }); const had = rec().steps.some((s, i) => i >= n0 && s.t === 'End turn');
  R.doAct({ t: 'undo' }); await wait(1);
  ok(S.G.turn === 0 && had, 'you ended the turn, then used Undo');
  // previews and look-ahead on copies of the game leave no trace
  const n1 = rec().steps.length, copy = JSON.parse(JSON.stringify(S.G)); RB.act(copy, 0, { t: 'end' }); RB.botStep(copy);
  ok(rec().steps.length === n1, 'playing on in a copy of the game records nothing');
  const step = () => { const G = S.G, a = RB.botAction(G, 0); const k = rec().steps.length; if (!a || !R.doAct(a)) { R.doAct(G.pend ? { t: 'answer', auto: true } : { t: G.prio || G.sd ? 'pass' : 'end' }); return; } sent.push(a); };
  await until(mine); step();
  ok(rec().steps.filter(s => s.t === 'End turn' && s.tn === 1).length <= (sent[1].t === 'end' ? 1 : 0), 'the undone step is gone once you play on (' + rec().steps.map(s => s.t).slice(0, 6).join(' / ') + ')');
  for (let k = 0; k < 4000 && S.G.win === null; k++) { if (mine()) step(); await wait(2); }
  const G = S.G, r = rec(), id = `${G.gid}-0`;
  ok(G.win !== null && r.result === (G.win === 0 ? 'win' : 'loss') && r.steps.length > 20, `the game finished and its record has the result (${r.result}, ${r.steps.length} steps)`);
  const my = r.steps.filter(s => s.mine && s.a);
  ok(my.length >= sent.length && my.every(s => s.t && s.t.length > 2) && r.steps.every(s => s.V && !s.raw && s.t), `your ${my.length} steps all have a label and a stored view (${[...new Set(my.map(s => s.t))].slice(0, 5).join(' / ')})`);
  ok(r.list && r.list.main.length === deck.main.length && r.list.main.slice().sort().join() === deck.main.slice().sort().join(), 'the record knows your own deck list');
  await until(() => doc.querySelector('.endc [data-act="review"]'), 9000);
  const b = doc.querySelector('.endc [data-act="review"]');
  ok(b && b.dataset.id === id && b.textContent === 'Review this game' && b.previousElementSibling && b.previousElementSibling.dataset.act === 'rematch', 'the end screen has "Review this game" right after Rematch');
  click(w, '.bar [data-act="matchmenu"]');
  ok(/Review last game/.test(text(w, '.match-menu')), 'the match menu has "Review last game"');
  click(w, '#sheet [data-act="review"]'); ok(w.opened === id && !S.sheet, 'which opens the review and closes the menu'); w.opened = null;
  click(w, b); ok(w.opened === id, 'the end screen button opens the review of this game'); if (UI.close) UI.close();
  await wait(50); click(w, '.endc [data-act="leave"]'); await wait(80);
  ok(S.view === 'play' && (await RR.list()).some(m => m.id === id) && !!doc.querySelector(`#recent-games [data-act="review"]`), 'the Play screen lists the game under recent games');
  let q; let quits = 0; q = RR.quit; RR.quit = () => { quits++; return q(); };
  { const el = doc.querySelector('#recent-games [data-act="reviewdel"]'); click(w, el); await wait(20); ok((await RR.list()).length === 1 && /again/i.test(el.textContent), 'removing a game asks for a second tap');
    click(w, doc.querySelector('#recent-games [data-act="reviewdel"]')); await wait(60); ok((await RR.list()).length === 0 && !doc.querySelector('#recent-games [data-act="review"]'), 'and then it is gone from the list'); }
  /* two people on one device: a record and a button each */
  S.mode = 'hot'; R.startGame([RB.buildStarter(L[2].i, 1), RB.buildStarter(L[3].i, 2)], ['Player 1', 'Player 2'], [false, false], 'duel', { first: 0, pickBfs: false });
  ok(quits > 0, 'starting a game stops any review that is still thinking');
  for (let k = 0; k < 3000 && S.G.win === null; k++) { S.cover = false; const a = RB.actor(S.G); if (a < 0) { await wait(2); continue; } const x = RB.botAction(S.G, a); if (!x || !R.doAct(x)) R.doAct(S.G.pend ? { t: 'answer', auto: true } : { t: S.G.prio || S.G.sd ? 'pass' : 'end' }); if (k % 25 === 0) await wait(1); }
  await until(() => doc.querySelectorAll('.endc [data-act="review"]').length === 2, 9000);
  ok([...doc.querySelectorAll('.endc [data-act="review"]')].map(x => x.textContent).join('|') === 'Review for Player 1|Review for Player 2', 'pass and play: one review button for each person');
  { const hid = RB.hiddenIdx(), bad = [0, 1].map(s => RR.running(s).steps.filter(x => { const V = JSON.parse(x.V); return Object.values(V.O).some(o => o.own !== s && o.zone === 'hand' && o.c !== hid && !V.P[s].revealedHands); }).length); ok(bad.join() === '0,0', 'and neither record shows the other person\'s hand'); }
  /* "Play on from here" puts a past position back on the table, also for someone who sat in the second seat */
  for (const seat of [1, 0]) {
    const old = RR.running(seat), k = old.steps.findIndex(x => x.mine && x.a && x.head && x.tn >= 5 && x.ph === 'Main phase'); R.nav('play'); UI.openRec(old); await wait(30); click(w, `.rvw-row[data-i="${k}"]`); await wait(20); click(w, '.rvw [data-rvw="playon"]'); click(w, '.rvw [data-rvw="playgo"]'); await wait(60);
    const G2 = S.G, hid = RB.hiddenIdx();
    ok(!doc.querySelector('.rvw') && S.view === 'game' && G2.tn === old.steps[k].tn && G2.names[seat] === 'You' && G2.bots.join() === [0, 1].map(i => i !== seat).join() && !S.cover && RB.actor(G2) === seat && Object.values(G2.O).every(o => o.c !== hid), `seat ${seat}: the position from turn ${old.steps[k].tn} is on the table, with a bot on the other side`);
    for (let j = 0; j < 4000 && S.G.win === null; j++) { if (RB.actor(S.G) === seat && S.G.noResp !== seat) { const x = RB.botAction(S.G, seat); if (!x || !R.doAct(x)) R.doAct(S.G.pend ? { t: 'answer', auto: true } : { t: S.G.prio || S.G.sd ? 'pass' : 'end' }); } await wait(2); }
    const nr = RR.running(seat); ok(S.G.win !== null && nr && nr.id === `${G2.gid}-${seat}` && nr.result && (!RR.running(1 - seat) || RR.running(1 - seat).id !== `${G2.gid}-${1 - seat}`), `seat ${seat}: it plays to the end and gets a review of its own (${nr && nr.result})`);
    if (seat) { RR.reset(); S.mode = 'hot'; R.startGame([RB.buildStarter(L[2].i, 1), RB.buildStarter(L[3].i, 2)], ['Player 1', 'Player 2'], [false, false], 'duel', { first: 0, pickBfs: false }); for (let j = 0; j < 3000 && S.G.win === null; j++) { S.cover = false; const a = RB.actor(S.G); if (a < 0) { await wait(2); continue; } const x = RB.botAction(S.G, a); if (!x || !R.doAct(x)) R.doAct(S.G.pend ? { t: 'answer', auto: true } : { t: S.G.prio || S.G.sd ? 'pass' : 'end' }); if (j % 25 === 0) await wait(1); } }
  }
  /* the clock running out: the step is there, but not as the player's own pick */
  RR.reset(); S.mode = 'bot'; S.turnSec = 60; R.startGame([deck, RB.buildStarter(L[1].i, 2)], ['You', 'Bot'], [false, true], 'duel', { first: 0, pickBfs: false }); R.doAct({ t: 'answer', uids: [] }); await until(() => mine() && S.G.phase === 'main' && !S.G.pend);
  S.fxHold = 0; S.rollUntil = 0; S.G.tleft = 1; await until(() => rec().steps.some(s => s.mine && s.auto), 4000); ok(rec().steps.some(s => s.mine && s.auto && s.t === 'End turn'), 'a turn ended by the clock is not graded as your choice'); S.turnSec = 0; S.mode = 'watch'; R.nav('play');
  /* watching bots records nothing */
  RR.reset(); S.mode = 'watch'; R.startGame([RB.buildStarter(L[2].i, 1), RB.buildStarter(L[3].i, 2)], ['Bot A', 'Bot B'], [true, true], 'duel', { first: 0, pickBfs: false }); await wait(200);
  ok(!RR.running(0) && !RR.running(1), 'watching bots records nothing'); R.nav('play');
  /* a broken recorder never stops a game */
  { S.mode = 'bot'; const errs0 = errs.length, mk0 = RR.running; const RVs = w.RV.seatView, lab = w.RVW.label; w.RVW.label = () => { throw new Error('boom'); };
    R.startGame([deck, RB.buildStarter(L[1].i, 2)], ['You', 'Bot'], [false, true], 'duel', { first: 0, pickBfs: false }); R.doAct({ t: 'answer', uids: [] }); await until(() => S.G.phase === 'main' && RB.actor(S.G) === 0, 3000); const tn = S.G.tn; R.doAct({ t: 'end' }); await until(() => S.G.tn > tn, 3000);
    ok(S.G.tn > tn, 'the game goes on when the recorder fails'); w.RVW.label = lab; errs.length = errs0; S.mode = 'watch'; R.nav('play'); }

  /* ---------------------------------------------------------------- online: what each page may keep */
  const [H, A, V] = await pages('Hana', 'Ari', 'Vee'), HS = H.__rift.S, AS = A.__rift.S, VS = V.__rift.S;
  for (const x of [HS, AS, VS]) { x.endMin = 10; x.anim = false; x.turnSec = 0; x.pickBfs = false; x.speed = 5; }
  const Lh = H.RB.cards().filter(c => c.type === 'L'); HS.seat[0] = { src: 'starter', id: Lh[4].i }; AS.seat[0] = { src: 'starter', id: Lh[7].i };
  H.__rift.render(); click(H, '[data-act="host"]'); await until(() => HS.net && HS.net.ep); const code = HS.net.code;
  AS.joinCode = code; A.__rift.render(); click(A, '[data-act="join"]'); await until(() => HS.net.guests.length === 1);
  VS.joinCode = code; V.__rift.render(); V.document.querySelector('#spec').checked = true; click(V, '[data-act="join"]'); await until(() => HS.net.specs.length === 1);
  H.__rift.render(); click(H, '[data-act="hoststart"]'); await until(() => AS.G && VS.G);
  const T = HS.G, truth = []; // the host's true state before every step, by what tells positions apart
  const hidden = { 0: new Set(), 1: new Set() };
  const seats = { 0: H, 1: A }; let gsent = 0;
  for (let k = 0; k < 4000 && HS.G.win === null; k++) {
    const G = HS.G, a = H.RB.actor(G); if (a < 0) { await wait(5); continue; }
    if (G.noResp === a) { truth.push(JSON.stringify(G)); H.RB.act(G, a, { t: 'pass' }); H.__rift.afterChange(); await until(() => AS.net.lastSeq >= HS.net.sent[HS.net.guests[0].peer].seq, 3000); continue; } // what the host's timer does, without the wait
    const P = seats[a], x = H.RB.botAction(G, a); const seq = HS.net.seq;
    truth.push(JSON.stringify(G)); if (a === 1) gsent++; if (!x || !P.__rift.doAct(x)) P.__rift.doAct(G.pend ? { t: 'answer', auto: true } : { t: G.prio || G.sd ? 'pass' : 'end' });
    await until(() => HS.net.seq > seq && !AS.net.pend, 3000); await until(() => AS.net.lastSeq >= HS.net.sent[HS.net.guests[0].peer].seq, 3000);
  }
  await wait(100);
  ok(HS.G.win !== null, 'an online game finished over the fake network (turn ' + HS.G.tn + ')');
  const hr = H.RiftReview.running(0), ar = A.RiftReview.running(1);
  ok(hr && ar && hr.result && ar.result && hr.result !== ar.result, `both players have a record with their own result (${hr && hr.result} and ${ar && ar.result})`);
  ok(!H.RiftReview.running(1) && !A.RiftReview.running(0) && !V.RiftReview.running(0) && !V.RiftReview.running(1), 'each page records only its own seat, and a spectator\'s page none');
  const am = ar.steps.filter(s => s.mine && s.a);
  ok(am.length > 5 && am.every(s => s.t) && Math.abs(am.length - gsent) <= 1, `every choice the guest made is recorded with its label (${am.length} of ${gsent})`);
  ok(!!hr.list && !!ar.list, 'both know their own deck list');
  // compare with the truth: a card that was hidden from a seat never has its face in that seat's record
  const hid = H.RB.hiddenIdx(), marks = new Map(); for (const s of truth) { const G = JSON.parse(s); marks.set(H.RiftReview.mark(G), G); }
  const check = (r, seat) => {
    let seen = 0, hiddenCards = 0; const bad = [];
    for (const st of r.steps) { const V1 = JSON.parse(st.V), G = marks.get(st.m); if (!G) continue; seen++;
      const vis = H.RB.redact(G, seat, 1);
      for (const u in G.O) { const o = G.O[u]; const h = vis.O[u].c === hid && o.c !== hid; if (!h) continue; hiddenCards++; if (V1.O[u] && V1.O[u].c !== hid) bad.push(st.t + ' ' + u); if (V1.O[u] && V1.O[u].origC !== undefined) bad.push('orig ' + u); }
      G.P.forEach((p, q) => { if (q !== seat && (V1.P[q].runeDeck || []).some(x => x)) bad.push('rune deck of ' + q); });
      if (V1.rs) bad.push('the random seed');
      // hands of the other player that weren't shown to this seat
      for (const q in G.P) if (+q !== seat) for (const u of G.P[q].hand) if (V1.O[u] && V1.O[u].c !== hid && vis.O[u].c === hid) bad.push('hand ' + u); }
    return { seen, hiddenCards, bad: [...new Set(bad)] };
  };
  for (const [r, seat, who] of [[hr, 0, 'host'], [ar, 1, 'guest']]) { const c = check(r, seat); ok(c.seen > 20 && c.hiddenCards > 500 && !c.bad.length, `the ${who}'s record holds no card that was hidden from them (${c.seen} positions, ${c.hiddenCards} hidden cards checked${c.bad.length ? ', LEAKS ' + c.bad.slice(0, 4).join('; ') : ''})`); }
  ok(!!A.document.querySelector('.endc') || !!(await until(() => A.document.querySelector('.endc'), 9000)), 'the guest sees the end screen');
  A.RiftReviewUI = A.RiftReviewUI || { open() {}, recentHtml: () => '' }; A.__rift.renderGame(); ok(!!A.document.querySelector('.endc [data-act="review"]'), 'with a review button for their own game');
  ok(!V.document.querySelector('.endc [data-act="review"]'), 'a spectator has none');
  console.log((fails ? fails + ' FAILED' : 'all passed') + ' · ERRORS ' + errs.length); errs.slice(0, 6).forEach(e => console.log(e));
  process.exit(fails || errs.length ? 1 : 0);
})().catch(e => { console.log('CRASH', e.stack); process.exit(1); });
