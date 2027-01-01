// Live hints: the button, the panel and its marks, the setting, and online the agreement every player has to give first.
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
  const w = mk('solo'); await until(() => w.__rift, 10000); await wait(300);
  const R = w.__rift, S = R.S, RB = w.RB, RR = w.RiftReview, HT = w.RiftHints, doc = w.document, L = RB.cards().filter(c => c.type === 'L');
  const box = () => { const b = doc.querySelector('#hintbox'); return b && !b.hidden ? b.textContent.replace(/\s+/g, ' ').trim() : ''; }, live = () => doc.querySelector('#hintlive').textContent;
  const done = () => until(() => HT.state() && HT.state().state !== 'think', 60000);
  /* the words */
  const rep = (o) => HT.read(Object.assign({ grade: 'best', win: 0.58, sure: 'clear', why: [], notes: [], sug: { t: 'Play Stupefy', a: { t: 'pass' } }, opts: [{ t: 'Play Stupefy', win: 0.58, final: true, best: true }, { t: 'End turn', win: 0.56, final: true }, { t: 'Move Jinx to Zaun', win: 0.3, final: true }] }, o));
  ok(rep({}).head === 'Try: Play Stupefy' && rep({}).win === 'about 58% to win' && rep({}).sure === 'clear', 'a clear result reads "Try: Play Stupefy", clear, about 58% to win');
  ok(rep({ sure: 'lean' }).sure === 'leaning', 'a smaller lead reads as leaning');
  ok(rep({ sure: 'close' }).head === 'Too close to call' && /“Play Stupefy” and “End turn” did about as well/.test(rep({ sure: 'close' }).body) && !/Jinx/.test(rep({ sure: 'close' }).body), 'plays that did about as well are named together (' + rep({ sure: 'close' }).body + ')');
  ok(rep({ grade: 'only' }).head === 'Only one play here' && rep({ sug: null }) === null, 'one legal play, and no result');
  { const W = w.RVW, G = { bfs: [{ c: RB.cards().findIndex(c => c.type === 'B') }], P: [{}, {}] }, keys = ['iWin', 'theyWin', 'myPts', 'opPts', 'hold0', 'myM', 'opM', 'myH', 'opH']; let bad = [];
    for (const k of keys) for (const [a, b] of [[0.6, 0.2], [0.2, 0.6]]) for (const t of W.why(G, 0, { [k]: { a, b, z: 5 } }, true)) { const x = HT.ahead(t); if (/after your play\b|\b(?:won|kept|scored|held|had|ended)\b/.test(x)) bad.push(x); }
    ok(!bad.length, 'every reason is worded for a play you have not made yet' + (bad.length ? ': ' + bad.join(' / ') : '')); }
  /* a game against the bot */
  S.speed = 5; S.anim = false; S.turnSec = 0; S.hints = 'ask'; w.localStorage.removeItem('rift.hints');
  const deck = RB.buildStarter(L[0].i, 1), mine = () => S.G.win === null && RB.actor(S.G) === 0 && S.G.noResp !== 0;
  const begin = () => R.startGame([deck, RB.buildStarter(L[1].i, 2)], ['You', 'Bot'], [false, true], 'duel', { first: 0, pickBfs: false });
  begin(); await wait(20);
  ok(S.G.pend.kind === 'mull' && doc.querySelector('.cover [data-act="hint"]') && !box() && FakeWorker.jobs.length === 0, 'the opening hand screen has a Hint button, and nothing is worked out until it is pressed');
  FakeWorker.delay = 60; click(w, '.cover [data-act="hint"]');
  ok(/Playing out your options…/.test(box()) && doc.querySelector('#hintbox [data-act="hintstop"]') && doc.querySelector('#hintbox').classList.contains('over') && doc.body.classList.contains('hintcover'), 'pressing it shows "Playing out your options…" with Stop, over the opening hand');
  click(w, '#hintbox [data-act="hintstop"]'); await wait(200); ok(!box() && !HT.state(), 'Stop puts it away and no answer turns up later');
  click(w, '.cover [data-act="hint"]'); await done();
  ok(/to win/.test(box()) && /(Try: |Too close to call)/.test(box()) && /A quick look, so it is rougher than the review after the game\./.test(box()), 'then the suggestion: ' + box());
  ok(/^Hint\. /.test(live()) && doc.querySelector('#hintlive').getAttribute('role') === 'status', 'and it is read out once, politely');
  { const V = FakeWorker.jobs[FakeWorker.jobs.length - 1], X = JSON.parse(V.V), hid = RB.hiddenIdx(); ok(V.seat === 0 && !Object.entries(X.O).some(([u, o]) => o.c !== hid && (o.zone === 'deck' || (o.zone === 'hand' && o.own === 1))) && X.rs === undefined, 'the hint worked from your own view: no deck card and no card in the bot\'s hand'); }
  S.picks = [S.G.P[0].hand[0]]; R.renderGame(); ok(!!box(), 'picking a card keeps the hint up');
  click(w, '#hintbox [data-act="hintshow"]'); ok(doc.querySelectorAll('.cover .hintmark .hintlab').length >= 1 || /no spot/.test(box()), 'Show on the table marks it with an outline and a label (' + [...doc.querySelectorAll('.hintlab')].map(x => x.textContent).join(', ') + ')');
  S.picks = []; R.renderGame(); ok(doc.querySelectorAll('.hintmark').length >= 1, 'the marks stay through a redraw');
  R.doAct({ t: 'answer', uids: [] }); await wait(20); ok(!box() && !doc.querySelector('.hintmark') && !live(), 'the panel and the marks go when the position changes');
  await until(() => mine() && S.G.phase === 'main' && !S.G.pend); R.renderGame();
  ok(!!doc.querySelector('.bar .bar-utilities [data-act="hint"]') && !/Hint/.test((click(w, '.bar [data-act="matchmenu"]'), text(w, '.match-menu'))), 'on your turn the Hint button is in the main controls, not in the match menu'); click(w, '#sheet [data-act="close"]');
  const before = JSON.stringify(S.G); click(w, '.bar [data-act="hint"]'); await done(); ok(JSON.stringify(S.G) === before && !!box(), 'a hint never makes the play (' + box().slice(0, 130) + ')');
  { const jobs0 = FakeWorker.jobs.length; click(w, '#hintbox [data-act="hintx"]'); ok(!box(), 'Close puts it away'); click(w, '.bar [data-act="hint"]'); await wait(10); ok(!!box() && FakeWorker.jobs.length === jobs0, 'asking again at the same spot shows the same answer without thinking twice'); }
  doc.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); ok(!box(), 'Escape closes it');
  // marks for each kind of play
  { const real = RR.hint, first = 'You score about 1.7 points at Minefield by the start of your next turn, against 0 with the next best play.'; HT.clear();
    RR.hint = () => ({ promise: Promise.resolve({ grade: 'best', sure: 'clear', win: .6, lead: 12, why: [first], notes: [], opts: [], vs: 'End turn', because: { first, sets: ['You can also play Viktor this turn: that happens about 90% of the time.'], stops: [], short: ['It doesn’t take Minefield this turn.'], clear: true, other: 'End turn' }, sug: { t: 'Move Jinx to Minefield', a: null } }), cancel() {} });
    click(w, '#app [data-act="hint"]'); await done(); const b = () => doc.querySelector('#hintbox [data-act="hintwhy"]');
    ok(box().includes(first) && b() && b().getAttribute('aria-expanded') === 'false' === !/Viktor/.test(box()), 'a hint gives the one-line answer first, with "More on why" for the rest');
    if (b().getAttribute('aria-expanded') === 'false') click(w, b()); ok(b().getAttribute('aria-expanded') === 'true' && b().textContent === 'Less' && /Sets up ?You can also play Viktor/.test(box()) && /Why not “End turn”\? ?It doesn’t take Minefield/.test(box()) && !/Stops/.test(box()), 'which says what it sets up and why not the next best play: ' + box());
    click(w, b()); ok(!/Viktor/.test(box()), 'and folds away again'); RR.hint = real; click(w, '#hintbox [data-act="hintx"]'); HT.clear(); await wait(20); }
  { const G = S.G, u = G.P[0].hand[0], real = RR.hint; const fake = a => { RR.hint = () => ({ promise: Promise.resolve({ grade: 'best', sure: 'clear', win: .6, why: [], notes: [], opts: [], sug: { t: 'Test', a } }), cancel() {} }); };
    const seen = []; for (const [a, want] of [[{ t: 'play', uid: u, dest: 'base' }, 'Play this|Here'], [{ t: 'play', uid: u, dest: 0, hide: true }, 'Hide this|Here'], [{ t: 'end' }, 'This one'], [{ t: 'bfAbility', bf: 1 }, 'Use this']]) {
      HT.clear(); fake(a); click(w, '.bar [data-act="hint"]'); await wait(10); click(w, '#hintbox [data-act="hintshow"]'); const got = [...doc.querySelectorAll('.hintlab')].map(x => x.textContent).sort().join('|'); seen.push(got === want.split('|').sort().join('|') ? 1 : got); }
    ok(seen.every(x => x === 1), 'cards, places and buttons are each marked with a word (' + seen.join(',') + ')');
    ok(HT.state().mini && /Test/.test(box()), 'on smaller screens the panel shrinks to one line so the marks can be seen'); click(w, '#hintbox [data-act="hintmore"]'); ok(!HT.state().mini, 'and opens again');
    // no answer, and no workers
    HT.clear(); RR.hint = () => ({ promise: Promise.resolve(null), cancel() {} }); click(w, '.bar [data-act="hint"]'); await wait(10); ok(/No hint this time/.test(box()) && doc.querySelector('#hintbox [data-act="hintagain"]'), 'if it fails it says so and offers to try again');
    HT.clear(); RR.hint = () => { throw new Error('x'); }; click(w, '.bar [data-act="hint"]'); await wait(10); ok(/No hint this time/.test(box()), 'even if the thinking cannot start');
    HT.clear(); const Wk = w.Worker; w.Worker = undefined; click(w, '.bar [data-act="hint"]'); await wait(10); ok(/not available here/.test(box()), 'without workers it says hints are not available here'); w.Worker = Wk; RR.hint = real; HT.clear(); }
  // Settings
  const openSet = () => { click(w, '.bar [data-act="matchmenu"]'); click(w, '#sheet [data-act="settings"]'); click(w, '#tab-play'); };
  const setPref = v => { openSet(); click(w, `#sheet [data-act="hintpref"][data-v="${v}"]`); ok(doc.querySelector(`#sheet [data-act="hintpref"][data-v="${v}"]`).getAttribute('aria-pressed') === 'true' && JSON.parse(w.localStorage.getItem('rift.hints')) === v, 'Settings: Hints ' + v); click(w, '#sheet [data-act="close"]'); };
  setPref('off'); ok(!doc.querySelector('#app [data-act="hint"]'), 'with hints off the button is gone');
  setPref('always'); const f0 = doc.activeElement; await until(() => HT.state() && HT.state().state === 'done', 60000);
  ok(HT.state() && HT.state().state === 'done' && doc.activeElement === f0, 'Always show: the hint comes by itself and leaves the focus alone'); 
  { const G = S.G; R.doAct({ t: 'end' }); ok(!box(), 'and goes as soon as you play'); await until(() => mine() && S.G !== null && S.G.turn === 0 && S.G.tn > 1, 30000); let k = 0; while (!(await until(() => HT.state() && HT.state().state === 'done', 5000)) && k++ < 6) { if (mine()) R.doAct(RB.botAction(S.G, 0)); await until(mine); } ok(!!HT.state(), 'and comes again at your next decision'); }
  setPref('ask'); await until(() => mine() && !S.G.pend, 5000);
  // quick changes while it is thinking: the old answer never shows up
  { FakeWorker.delay = 150; HT.clear(); R.renderGame(); let quits = 0; const q = RR.quit; RR.quit = () => { quits++; q(); }; click(w, '#app [data-act="hint"]'); const th = HT.state() && HT.state().state; const key = HT.state().key; if (S.G.pend) R.doAct({ t: 'answer', auto: true }); else R.doAct({ t: S.G.prio || S.G.sd ? 'pass' : 'end' }); await wait(400); ok(th !== 'think' || (quits > 0 && (!HT.state() || HT.state().key !== key)), 'playing on while it thinks stops the thinking and drops its answer'); RR.quit = q; FakeWorker.delay = 30; }
  // autopilot and the end of the game
  await until(mine, 5000); S.G.bots[0] = true; R.renderGame(); ok(!doc.querySelector('#app [data-act="hint"]'), 'no Hint button while autopilot plays'); S.mode = 'watch'; R.nav('play'); ok(!box(), 'nothing left on screen outside the game');
  // pass and play: a hint is for the person holding the device
  S.mode = 'hot'; R.startGame([RB.buildStarter(L[2].i, 1), RB.buildStarter(L[3].i, 2)], ['Player 1', 'Player 2'], [false, false], 'duel', { first: 0, pickBfs: false }); S.cover = true; R.renderGame();
  ok(!doc.querySelector('#app .cover [data-act="hint"]'), 'pass and play: no hint while the device changes hands'); S.cover = false; R.renderGame(); click(w, '.cover [data-act="hint"]'); await done(); ok(!!box(), 'then Player 1 can ask'); R.doAct({ t: 'answer', uids: [] }); ok(!box(), 'and it is gone before Player 2 looks'); S.mode = 'watch'; R.nav('play');

  /* ---------------------------------------------------------------- online: only if everyone agrees */
  const [H, A, B, V] = await pages('Hana', 'Ari', 'Bo', 'Vee'), all = [H, A, B, V], HS = H.__rift.S, AS = A.__rift.S;
  for (const x of all) Object.assign(x.__rift.S, { anim: false, turnSec: 0, pickBfs: false, speed: 5, endMin: 10, hints: 'ask' });
  H.__rift.render(); click(H, '[data-act="host"]'); await until(() => HS.net && HS.net.ep); click(H, '[data-fmt="ffa3"]'); const code = HS.net.code;
  for (const x of [A, B]) { x.__rift.S.joinCode = code; x.__rift.render(); click(x, '[data-act="join"]'); await wait(60); }
  V.__rift.S.joinCode = code; V.__rift.render(); V.document.querySelector('#spec').checked = true; click(V, '[data-act="join"]'); await wait(60);
  H.__rift.render(); click(H, '[data-act="hoststart"]'); await until(() => all.every(x => x.__rift.S.G && x.__rift.S.view === 'game')); await wait(50);
  const pill = x => { const p = x.document.querySelector('.hintpill'); return p ? p.textContent : ''; }, hb = x => { const b = x.document.querySelector('#hintbox'); return b && !b.hidden ? b.textContent.replace(/\s+/g, ' ').trim() : ''; };
  const menu = x => { click(x, '.bar [data-act="matchmenu"]'); const t = text(x, '.match-menu'); return t; }, shut = x => { if (x.__rift.S.sheet) click(x, '#sheet [data-act="close"]'); };
  const actorPage = () => [H, A, B][H.RB.actor(HS.G)];
  const canAsk = () => all.filter(x => x.document.querySelector('#app [data-act="hint"]')).length;
  // get everyone past setup: the opening rolls and hands
  const drive = async f => { for (let k = 0; k < 400 && !f(); k++) { const G = HS.G, a = H.RB.actor(G), P = [H, A, B][a]; if (a < 0 || G.bots[a]) { await wait(10); continue; } if (G.noResp === a) { H.RB.act(G, a, { t: 'pass' }); H.__rift.afterChange(); } else { const x = H.RB.botAction(G, a); if (!x || !P.__rift.doAct(x)) P.__rift.doAct(G.pend ? { t: 'answer', auto: true } : { t: 'pass' }); } await wait(15); } };
  await drive(() => HS.G.phase === 'mull'); await wait(40);
  ok(all.every(x => pill(x) === 'Hints: off') && canAsk() === 0, 'an online game starts with hints off on every page, and nobody has a Hint button');
  FakeWorker.jobs.length = 0; const P0 = actorPage(); P0.RiftHints.act('hint'); await wait(30); ok(FakeWorker.jobs.length === 0 && !P0.RiftHints.state(), 'calling for one anyway does nothing before everyone agrees');
  ok(/Ask to allow hints/.test(menu(A)), 'the match menu offers to ask'); click(A, '#sheet [data-act="hintask"]'); await wait(60);
  ok(!hb(A) && /Ari asks to allow hints/.test(hb(H)) && /Ari asks to allow hints/.test(hb(B)) && /Allow hints for everyone/.test(hb(B)) && /No thanks/.test(hb(B)) && !hb(V), 'the other players get a small prompt with both answers; the asker and the spectator do not (' + hb(B) + ')');
  ok(/Waiting for Hana and Bo to agree/.test(menu(A)), 'the asker sees who it waits on'); shut(A);
  click(H, '#hintbox [data-act="hintyes"]'); await wait(60);
  ok(!hb(H) && !!hb(B) && all.every(x => pill(x) === 'Hints: off') && canAsk() === 0, 'one yes of two is not enough');
  // a message can only speak for the seat its connection holds
  A.__rift.S.net.ep.send({ t: 'hints', v: 'yes', seat: 2 }, A.__rift.S.net.hostPeer); V.__rift.S.net.ep.send({ t: 'hints', v: 'yes', seat: 2 }, V.__rift.S.net.hostPeer); A.__rift.S.net.ep.send({ t: 'hints', v: { x: 1 } }, A.__rift.S.net.hostPeer); await wait(60);
  ok(pill(H) === 'Hints: off' && !HS.net.hintAgree.agree.includes(2), 'nobody can say yes for someone else, and a spectator has no say');
  click(B, '#hintbox [data-act="hintyes"]'); await wait(80);
  ok(all.every(x => pill(x) === 'Hints: on') && !hb(B), 'everyone agreed: hints are on, and every page says so, the spectator\'s too');
  ok(canAsk() === 1 && !!actorPage().document.querySelector('[data-act="hint"]'), 'the player who has to decide has the button, the others do not');
  const secret = /"(sug|why|sure|lead|opts|nopt|playedWin)"\s*:|Try: |to win|Play out|hintAgree/; const n0 = wire.length;
  for (const want of [H, A, B]) { await drive(() => actorPage() === want && HS.G.noResp === null); await until(() => want.document.querySelector('#app [data-act="hint"]'), 2000); if (want !== actorPage()) { ok(false, 'turn order'); continue; } const wires = wire.length; FakeWorker.jobs.length = 0; click(want, '#app [data-act="hint"]'); await until(() => want.RiftHints.state() && want.RiftHints.state().state !== 'think', 60000); await wait(40);
    const j = FakeWorker.jobs[FakeWorker.jobs.length - 1], seat = [H, A, B].indexOf(want), X = j && JSON.parse(j.V), hid = H.RB.hiddenIdx(); ok(/to win|Only one play/.test(hb(want)) && [H, A, B].filter(x => x !== want).every(x => !hb(x)), `seat ${seat} gets a hint on their own page only (${hb(want).slice(0, 90)})`);
    ok(!j || (j.seat === seat && !Object.values(X.O).some(o => o.c !== hid && (o.zone === 'deck' || (o.zone === 'hand' && o.own !== seat)))), '  worked out from what that seat can see');
    ok(wire.slice(wires).every(m => /"t":"ack"/.test(m.s)), '  and asking sent nothing to anyone'); want.RiftHints.close(); const a = HS.G; await drive(() => HS.G !== a || H.RB.actor(HS.G) !== seat || HS.G.pend === null && false); }
  ok(wire.slice(n0).every(m => !secret.test(m.s)), 'no message on the network carries anything of a hint (' + (wire.length - n0) + ' messages)');
  { const st = JSON.parse(wire.filter(m => /"t":"state"/.test(m.s)).pop().s); ok(JSON.stringify(st.h) === '{"agree":[1,0,2],"by":1,"off":false,"need":[0,1,2]}', 'the state only says who agreed (' + JSON.stringify(st.h) + ')'); }
  // a different person takes a dropped seat: everyone has to agree again
  B.__rift.S.net.ep.close(); await wait(40); const [C] = await pages('Cy'); C.__rift.S.joinCode = code; C.__rift.render(); click(C, '[data-act="join"]'); await until(() => C.__rift.S.G, 3000); await wait(60);
  ok(C.__rift.S.net.seat === 2 && [H, A, C, V].every(x => pill(x) === 'Hints: off') && ![H, A, C, V].some(hb), 'someone new in a dropped seat turns hints off until everyone agrees again');
  click(H, '.bar [data-act="matchmenu"]'); click(H, '#sheet [data-act="hintask"]'); await wait(60); click(C, '#hintbox [data-act="hintyes"]'); await wait(40); click(A, '#hintbox [data-act="hintlater"]'); ok(!hb(A) && /Allow hints for everyone/.test(menu(A)), 'a prompt can wait: the answers are in the match menu too'); click(A, '#sheet [data-act="hintyes"]'); await wait(60);
  ok([H, A, C, V].every(x => pill(x) === 'Hints: on'), 'and then they can be on again');
  // the same person coming back keeps it
  A.__rift.S.net.ep.close(); await wait(40); A.__rift.S.net = null; A.__rift.S.G = null; A.__rift.S.joinCode = code; A.__rift.nav('play'); click(A, '[data-act="join"]'); await until(() => A.__rift.S.G, 3000); await wait(60);
  ok([H, A, C, V].every(x => pill(x) === 'Hints: on'), 'a player who drops and comes back changes nothing');
  // anyone turns them off, for good
  const PP = [H, A, C][H.RB.actor(HS.G)]; const other = PP === C ? A : C; if (PP.document.querySelector('#app [data-act="hint"]')) click(PP, '#app [data-act="hint"]'); await wait(5);
  menu(other); click(other, '#sheet [data-act="hintoff"]'); await until(() => [H, A, C, V].every(x => pill(x) === 'Hints: off'), 4000); await wait(80);
  ok([H, A, C, V].every(x => pill(x) === 'Hints: off') && ![H, A, C, V].some(hb) && ![H, A, C].some(x => x.document.querySelector('#app [data-act="hint"]')), 'one player turning them off ends them for everyone, open hints too');
  ok(/off for the rest of this game/.test(menu(H)) && !H.document.querySelector('#sheet [data-act="hintask"]'), 'and nobody can ask again in this game'); shut(H);
  A.__rift.S.net.ep.send({ t: 'hints', v: 'ask' }, A.__rift.S.net.hostPeer); await wait(40); ok(pill(H) === 'Hints: off' && !hb(H) && HS.net.hintAgree.off, 'not even by sending the message');
  // a new game starts afresh, and a "No thanks" ends the asking
  HS.G.win = 0; H.__rift.afterChange(); await wait(60); H.document.querySelector('.bar [data-act="rematch"]') ? click(H, '.bar [data-act="rematch"]') : click(H, '[data-act="rematch"]'); await until(() => AS.G.gid === HS.G.gid && HS.G.win === null, 3000); await wait(60);
  ok([H, A, C].every(x => pill(x) === 'Hints: off') && !HS.net.hintAgree.off && /Ask to allow hints/.test(menu(C)), 'a rematch starts with hints off, and they can be asked for again'); click(C, '#sheet [data-act="hintask"]'); await wait(60);
  click(A, '#hintbox [data-act="hintno"]'); await wait(60); ok([H, A, C].every(x => pill(x) === 'Hints: off') && !hb(H) && !hb(A) && /off for the rest of this game/.test(menu(C)), 'a "No thanks" ends the asking for that game'); shut(C);
  // the host's page reloads: what was decided is still decided
  { const rec = JSON.parse(H.localStorage.getItem('rift.hostroom')); ok(rec && rec.hintAgree && rec.hintAgree.off === true, 'the saved room remembers it'); }
  console.log((fails ? fails + ' FAILED' : 'all passed') + ' · ERRORS ' + errs.length); errs.slice(0, 6).forEach(e => console.log(e));
  process.exit(fails || errs.length ? 1 : 0);
})().catch(e => { console.log('CRASH', e.stack); process.exit(1); });
