/* Game review: recording a game, keeping it on this device, and running the analysis in workers.
   The screen is in review-ui.js, the thinking in review-core.js, the words in review-words.js.
   A record holds only what its player could see: every position is stored as that seat's view, with the hidden cards
   already taken out, so neither the review nor a saved file can show an opponent's hand or a deck's order. */
(function (root) {
'use strict';
const KEEP = 12; // games kept on this device
let RB, RV, W, H = {}; // H: the page's hooks { live(): the running game, ctx(): { seats, online, list, mode } }
let recs = {}, last = null; // running records by seat
const clone = x => JSON.parse(JSON.stringify(x));

/* ------------------------------------------------------------------ recording */
/* what tells two positions apart, whoever looks: used to notice an undo and to drop the steps it took back */
function mark(G) {
  let h = 7; const add = x => { h = Math.imul(h ^ (x | 0), 16777619) >>> 0; h ^= h >>> 13; };
  add(G.tn); add(G.turn); add(G.nid); add(G.pend ? G.pend.pi * 31 + G.pend.kind.length + (G.pend.cands || []).length * 7 : -1); add(G.prio ? G.prio.pi + 5 * G.prio.passes : -1); add(G.sd ? G.sd.focus + 9 * (G.sd.passes || 0) + 3 : -1); add(G.chain.length);
  for (const p of G.P) { add(p.pts); add(p.hand.length); add(p.deck.length); add(p.trash.length); add(p.runes.length); for (const r of p.runes) add(r.exh ? 3 : 1); }
  for (const u in G.O) { const o = G.O[u]; if (o.zone !== 'base' && o.zone !== 'bf') continue; add(+u.slice(1)); add(o.zone === 'bf' ? o.bf + 2 : 1); add(o.exh ? 1 : 0); add(o.dmg); add(o.tmp); add(o.buff ? 1 : 0); add(o.ctl); }
  return h;
}
function begin(G, seat, ctx) {
  const r = { id: `${G.gid}-${seat}`, v: 1, when: Date.now(), seat, names: G.names.slice(), n: G.P.length, format: G.format, target: G.target, online: !!ctx.online, mode: ctx.mode || '',
    legends: G.P.map(p => (p.legend && G.O[p.legend] ? G.O[p.legend].c : -1)), list: ctx.list ? ctx.list(seat) : null, steps: [], win: null, result: null };
  // the page was reloaded in the middle of this game: pick up the steps saved before that
  if (G.tn > 0 || G.phase !== 'mull') stored(r.id).then(o => { if (o && !o.result && o.steps && o.steps.length) { r.steps = o.steps.concat(r.steps); r.when = o.when; r.list = r.list || o.list; } }).catch(() => {});
  return r;
}
/* called with the position before a step and what's about to happen. auto: the bot plays for this seat (autopilot) */
function before(G, pi, a, auto) {
  if (G.win !== null) return;
  const ctx = H.ctx(), seats = ctx.seats || []; if (!seats.length) { last = null; return; }
  const m = mark(G), raw = JSON.stringify(Object.assign({}, G, { log: [], vfx: [], revs: null, lastChain: null })), tail = G.log[G.log.length - 1];
  for (const s of seats) {
    let r = recs[s]; if (!r || r.id !== `${G.gid}-${s}`) r = recs[s] = begin(G, s, ctx);
    if (!r.list && ctx.list) r.list = ctx.list(s);
    const n = r.steps.length;
    if (n && r.steps[n - 1].after !== undefined && r.steps[n - 1].after !== m) { for (let k = n - 1; k >= 0 && k > n - 90; k--) if (r.steps[k].m === m) { r.steps.length = k; break; } } // an undo took steps back
    r.steps.push(stepOf(G, s, pi, a, auto, m, raw));
  }
  last = { tail, n: G.log.length };
}
function stepOf(G, s, pi, a, auto, m, raw) {
  const mine = pi === s, st = { pi, mine, tn: G.tn, ph: W.phase(G), m, raw, lines: [] };
  st.head = !G.pend && !G.prio && !G.sd && !G.chain.length || (G.pend && ['first', 'bfpick', 'mull'].includes(G.pend.kind)); // follow-up steps fold under the one that started them
  if (mine && a && !auto) { st.a = clone(a); st.t = W.label(G, pi, a); st.c = W.face(G, a); if (st.c === RB.hiddenIdx()) st.c = -1; }
  else if (mine) st.auto = true;
  return st;
}
function after(G, ok) {
  for (const s in recs) {
    const r = recs[s]; if (r.id !== `${G.gid}-${s}` || !r.steps.length || !last) continue;
    const st = r.steps[r.steps.length - 1]; if (st.after !== undefined) continue;
    if (!ok) { r.steps.pop(); continue; }
    st.after = mark(G); st.lines = newLines(G, last.tail); finish(G, r, st);
  }
  last = null;
}
function newLines(G, tail) { let i = tail ? G.log.lastIndexOf(tail) : -1; if (i < 0 && tail) for (let k = G.log.length - 1; k >= 0; k--) if (G.log[k].t === tail.t && G.log[k].n === tail.n) { i = k; break; } return G.log.slice(i + 1).slice(0, 14).map(l => ({ t: l.t, pi: l.pi })); }
function finish(G, r, st) {
  if (st.t === undefined) { // someone else's step, in the words of the game log, which everyone can read
    const nm = G.names[st.pi], you = nm === 'You', l = st.lines.find(l => l.pi === st.pi && l.t.startsWith(nm + ' ') && /^\s*(?:plays?|moves?|hides?|uses?|reveals?|equips?|chooses?|mulligans?|keeps?|assigns?|discards?|shows?|attach\w*)\b/.test(l.t.slice(nm.length)));
    st.t = l ? l.t.replace(/ \((?:exhausted|recycled|free|uses)[^()]*\)/g, '').replace(/\.$/, '') : G.tn !== st.tn || (G.win !== null && st.ph === 'Main phase') ? `${nm} end${you ? '' : 's'} the turn` : `${nm} pass${you ? '' : 'es'}`;
  }
  if (G.win !== null) {
    r.win = G.win; r.result = RB.isEnemy(G, G.win, r.seat) ? 'loss' : 'win'; r.pts = G.P.map((p, q) => RB.teamScore(G, q)); r.turns = G.tn; r.end = JSON.stringify(Object.assign({}, G, { log: [], vfx: [], revs: null, lastChain: null }));
    slim(r); save(r); if (H.onEnd) H.onEnd(r);
  } else {
    const later = () => { slim(r); if (r.steps.length - (r.kept || 0) >= 10) { r.kept = r.steps.length; save(r); } }; // now and then, so a reload doesn't lose the start of the game
    if (typeof requestIdleCallback === 'function') requestIdleCallback(later); else if (typeof window === 'undefined') slim(r); else setTimeout(later, 0);
  }
}
/* swap each full position for the seat's own view of it. Done right after the step, when the page is idle. */
function slim(r) {
  for (let k = r.steps.length - 1; k >= 0 && r.steps[k].raw; k--) { const st = r.steps[k]; st.V = viewStr(JSON.parse(st.raw), r.seat); delete st.raw; }
  if (r.end) { r.endV = viewStr(JSON.parse(r.end), r.seat); delete r.end; }
}
function viewStr(G, seat) { return JSON.stringify(RV.pack(RV.seatView(G, seat))); }

/* every change to the running game goes through RB.act or RB.botStep, so the recorder sits there */
function tap() {
  const act = RB.act, bot = RB.botStep;
  RB.act = function (G, pi, a) {
    if (G !== H.live() || H.ctx().guest) return act(G, pi, a);
    guard(() => before(G, pi, a, false)); const r = act(G, pi, a); guard(() => after(G, !(r && r.err))); return r;
  };
  RB.botStep = function (G) {
    if (G !== H.live() || H.ctx().guest) return bot(G);
    guard(() => before(G, RB.actor(G), null, true)); const r = bot(G); guard(() => after(G, r !== false)); return r;
  };
}
/* the recorder must never get in the way of a game */
function guard(f) { try { f(); } catch (e) { if (root.console) console.warn('review recorder:', e); last = null; } }

/* an online guest has no engine running, only the views the host sends: a step is the change from one view to the next */
let sentAct = null;
function guestAct(G, a) { sentAct = { a, G }; }
function guestState(prev, G) {
  guard(() => {
    const ctx = H.ctx(), s = (ctx.seats || [])[0]; if (s === undefined || !G || !G.P) return;
    let r = recs[s]; if (!r || r.id !== `${G.gid}-${s}`) { r = recs[s] = begin(G, s, ctx); sentAct = null; return; }
    if (!prev || prev.win !== null || prev.gid !== G.gid) return;
    const m = mark(prev), m2 = mark(G); if (m === m2 && G.win === null) return;
    const n = r.steps.length;
    if (n && r.steps[n - 1].after !== m2) for (let k = n - 1; k >= 0 && k > n - 90; k--) if (r.steps[k].m === m2) { r.steps.length = k; sentAct = null; return; }
    const pi = RB.actor(prev), mineAct = sentAct && sentAct.G === prev && pi === s ? sentAct.a : null; sentAct = null;
    const st = stepOf(prev, s, pi, mineAct, !mineAct, m, JSON.stringify(Object.assign({}, prev, { log: [], vfx: [], revs: null })));
    st.after = m2; st.lines = newLines(G, prev.log[prev.log.length - 1]); r.steps.push(st); finish(G, r, st);
  });
}

/* ------------------------------------------------------------------ keeping games on this device (IndexedDB, gzip) */
function db() {
  return new Promise((ok, no) => { if (typeof indexedDB === 'undefined') return no(new Error('no storage')); const q = indexedDB.open('rift-review', 1); q.onupgradeneeded = () => { q.result.createObjectStore('games', { keyPath: 'id' }); q.result.createObjectStore('meta', { keyPath: 'id' }); }; q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); });
}
const run = (d, stores, mode, f) => new Promise((ok, no) => { const t = d.transaction(stores, mode), r = f(t); t.oncomplete = () => ok(r && r.result); t.onerror = () => no(t.error); });
async function zip(s) { if (typeof CompressionStream === 'undefined') return s; return new Response(new Blob([s]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer(); }
async function unzip(x) { return typeof x === 'string' ? x : new Response(new Blob([x]).stream().pipeThrough(new DecompressionStream('gzip'))).text(); }
const mem = new Map();
const metaOf = r => ({ id: r.id, when: r.when, seat: r.seat, names: r.names, legends: r.legends, format: r.format, n: r.n, online: r.online, result: r.result, pts: r.pts, turns: r.turns, steps: r.steps.length, sum: r.sum || null });
async function save(r) {
  slim(r); if (r.result) mem.set(r.id, r);
  try {
    const d = await db(), z = await zip(JSON.stringify(r));
    await run(d, ['games', 'meta'], 'readwrite', t => { t.objectStore('games').put({ id: r.id, z }); t.objectStore('meta').put(metaOf(r)); });
    const all = (await run(d, ['meta'], 'readonly', t => t.objectStore('meta').getAll())).sort((a, b) => b.when - a.when);
    for (const x of all.slice(KEEP)) await run(d, ['games', 'meta'], 'readwrite', t => { t.objectStore('games').delete(x.id); t.objectStore('meta').delete(x.id); });
    d.close(); if (H.onSaved) H.onSaved();
  } catch (e) { /* private window or full disk: the game stays available until the page closes */ }
}
async function list() {
  let out = []; try { const d = await db(); out = await run(d, ['meta'], 'readonly', t => t.objectStore('meta').getAll()); d.close(); } catch (e) {}
  for (const r of mem.values()) if (!out.some(x => x.id === r.id)) out.push(metaOf(r));
  return out.filter(x => x.result).sort((a, b) => b.when - a.when); // a game still being played isn't listed
}
async function stored(id) { try { const d = await db(), x = await run(d, ['games'], 'readonly', t => t.objectStore('games').get(id)); d.close(); return x ? JSON.parse(await unzip(x.z)) : null; } catch (e) { return null; } }
async function load(id) { if (mem.has(id)) return mem.get(id); const r = await stored(id); if (r) mem.set(id, r); return r; }
async function remove(id) { mem.delete(id); try { const d = await db(); await run(d, ['games', 'meta'], 'readwrite', t => { t.objectStore('games').delete(id); t.objectStore('meta').delete(id); }); d.close(); } catch (e) {} }

/* ------------------------------------------------------------------ the workers */
const pool = { ws: [], idle: [], q: [], n: 0, cbs: new Map(), broken: false };
function cores() { const n = (root.navigator && navigator.hardwareConcurrency) || 2; return Math.max(1, Math.min(4, n - 1)); }
function spawn() {
  const w = new Worker('review-worker.js' + (H.v || '')); w.busy = null; w.up = false;
  w.onmessage = e => {
    const m = e.data;
    if (m.t === 'ready') { w.up = true; feed(); return; }
    if (m.t === 'fail' && m.id === null) { pool.broken = true; for (const [, c] of pool.cbs) c({ err: m.err }); pool.cbs.clear(); pool.q = []; return; }
    const c = pool.cbs.get(m.id); pool.cbs.delete(m.id); w.busy = null; feed(); if (c) c(m.t === 'done' ? { r: m.r } : { err: m.err });
  };
  w.onerror = e => { if (e.preventDefault) e.preventDefault(); if (!w.up) { pool.broken = true; for (const [, c] of pool.cbs) c({ err: 'worker' }); pool.cbs.clear(); pool.q = []; } };
  w.postMessage({ t: 'init', cards: H.cards(), v: H.v || '' }); pool.ws.push(w);
}
function feed() { for (const w of pool.ws) { if (!w.up || w.busy || !pool.q.length) continue; const j = pool.q.shift(); w.busy = j.id; w.postMessage({ t: 'job', id: j.id, job: j.job }); } }
/* run one job; first: ahead of the queue. Returns { promise, cancel } */
function work(job, first) {
  const id = ++pool.n, want = cores(); let res; const promise = new Promise(ok => { res = ok; });
  pool.cbs.set(id, res); const j = { id, job }; if (first) pool.q.unshift(j); else pool.q.push(j);
  while (pool.ws.length < want && pool.ws.length < pool.q.length + pool.ws.filter(w => w.busy).length) spawn();
  feed();
  return { promise, cancel() { const i = pool.q.indexOf(j); if (i >= 0) { pool.q.splice(i, 1); pool.cbs.delete(id); res({ stopped: true }); return; }
    const k = pool.ws.findIndex(w => w.busy === id); if (k >= 0) { pool.ws[k].terminate(); pool.ws.splice(k, 1); pool.cbs.delete(id); res({ stopped: true }); if (pool.q.length) { spawn(); feed(); } } } };
}
/* give the cores back: a live game comes first */
function quit() { for (const w of pool.ws) w.terminate(); pool.ws = []; pool.q = []; for (const [, c] of pool.cbs) c({ stopped: true }); pool.cbs.clear(); }

/* ------------------------------------------------------------------ reviewing a record */
const know = r => ({ lists: r.list ? { [r.seat]: r.list } : {} });
/* steps worth grading: the player's own choices with more than one option. Setup rolls and hand tools aren't graded. */
function gradable(r) {
  return r.steps.map((s, i) => [s, i]).filter(([s]) => {
    if (!s.mine || !s.a || s.auto || s.a.t === 'manual' || s.a.t === 'rune') return false;
    if (s.opts === undefined) { const V = RV.unpack(s.V); if (V.pend && ['first', 'bfpick'].includes(V.pend.kind)) s.opts = 0; else { const G = RV.world(s.V, r.seat, know(r), 5); s.opts = RV.options(G, r.seat, s.a).length; } }
    return s.opts > 1;
  }).map(x => x[1]);
}
const seedOf = (r, i) => RV.hash(parseInt(r.id, 10) || 1, i + 1);
/* analyse a whole record: every graded step once, then a longer second look at the ones that would get a bad grade, so a
   grade below "good" never rests on one short run. cb(progress) after each result. Returns { stop }. */
function analyse(r, cb) {
  let off = false; const todo = gradable(r).filter(i => !r.steps[i].r), jobs = []; const total = gradable(r).length; let first = todo.length, second = 0;
  const cfg = r.n > 2 ? { look: 6, keep: 3, mid: 12, final: 100, finalTurns: 6, reasons: 0 } : { reasons: 0 }, deep = r.n > 2 ? { look: 6, keep: 3, mid: 16, final: 300 } : { look: 12, mid: 30, final: 450 }, sure = r.n > 2 ? deep : { look: 10, mid: 20, final: 240 }; // a play that already looks far worse needs less to settle it. The reasons are worked out in the second look, which every play with a suggestion gets
  const tell = () => { if (!off && cb) cb({ total, left: first, second, done: total - first, over: first === 0 && second === 0 }); };
  const go = (i, c, again) => {
    const s = r.steps[i], j = work({ V: s.V, seat: r.seat, know: know(r), played: s.a, seed: seedOf(r, i) + (again ? 5e6 : 0), cfg: c }); jobs.push(j);
    j.promise.then(x => {
      if (off || x.stopped) return;
      if (x.r) { s.r = Object.assign(x.r, { deep: !!again }); } else s.err = x.err || 'error';
      if (again) second--; else { first--; if (x.r && ['inaccuracy', 'mistake', 'blunder'].includes(x.r.grade) || x.r && (x.r.sure === 'lean' || x.r.grade === 'close' && x.r.gap >= 2.5)) { second++; go(i, x.r.sure === 'clear' && x.r.lo >= 10 ? sure : deep, true); } }
      if (first === 0 && second === 0) { r.sum = summary(r); r.done = true; save(r); }
      tell();
    });
  };
  for (const i of todo) go(i, cfg, false);
  if (!todo.length) { r.sum = summary(r); r.done = true; }
  setTimeout(tell, 0);
  return { stop() { off = true; for (const j of jobs) j.cancel(); } };
}
/* the whole game in numbers */
function summary(r) {
  const c = { best: 0, close: 0, good: 0, inaccuracy: 0, mistake: 0, blunder: 0 }; let lost = 0; const worst = [];
  r.steps.forEach((s, i) => { if (!s.r || c[s.r.grade] === undefined) return; c[s.r.grade]++; if (s.r.gap >= 2 && !s.r.mine) lost += s.r.gap; if (['inaccuracy', 'mistake', 'blunder'].includes(s.r.grade)) worst.push([i, s.r.gap]); });
  worst.sort((a, b) => b[1] - a[1]);
  return { c, n: c.best + c.close + c.good + c.inaccuracy + c.mistake + c.blunder, lost, worst: worst.slice(0, 3).map(x => x[0]) };
}
/* the graph: win chance before each graded step, and how the game ended */
function curve(r) { const pts = []; r.steps.forEach((s, i) => { if (s.r && s.r.win !== undefined) pts.push({ i, tn: s.tn, w: s.r.win, se: s.r.se, g: s.r.grade }); }); if (r.win !== null) pts.push({ i: r.steps.length, tn: r.turns, w: r.result === 'win' ? 1 : 0, se: 0, end: true }); return pts; }

/* ------------------------------------------------------------------ hints in a running game */
/* a quick look at the position a player is in, from their view only. The simulated games are shared between workers, so
   a device with more cores gives a surer hint in the same time. Resolves to a report (review-words.js) or null. */
function hint(G, seat, lst, ms) {
  const n = cores(), big = G.P.length > 2, job = { V: viewStr(G, seat), seat, know: { lists: lst ? { [seat]: lst } : {} }, seed: RV.hash(mark(G), 3),
    cfg: Object.assign(big ? { look: 6, keep: 3, mid: 12, midTurns: 4, final: 100 * n, finalTurns: 6, ms: ms || 3500, max: ms || 5000 } : { look: 8, keep: 4, mid: 12 + 6 * n, midTurns: 4, final: 200 * n, finalTurns: 8, ms: ms || 2200, max: ms || 4000 }, API.tune) };
  let off = false, on = [];
  const ask = x => { const j = work(x, true); on.push(j); return j.promise.then(r => { if (off || r.stopped) throw null; if (!r.r) throw new Error(r.err || 'worker'); return r.r; }); };
  const promise = (async () => {
    try {
      await up(n); if (off) return null;
      const g = RV.study(Object.assign({ far: n }, job)); let s = g.next();
      while (!s.done) {
        const q = s.value.need; if (!q) { s = g.next(); continue; }
        const per = Math.ceil((q.to - q.from) / n), cut = []; for (let a = q.from; a < q.to; a += per) cut.push([a, Math.min(q.to, a + per)]);
        on = []; const rows = await Promise.all(cut.map(([from, to]) => ask({ V: job.V, seat, know: job.know, need: Object.assign({}, q, { from, to }) })));
        s = g.next([].concat(...rows));
      }
      on = []; return await ask(Object.assign({ done: s.value }, job));
    } catch (e) { if (e && root.console) console.warn('hint:', e); return null; }
  })();
  return { promise, cancel() { off = true; for (const j of on) j.cancel(); } };
}
/* wait until the first of n workers has loaded, so the time for a hint is spent on the hint */
function up(n) {
  while (pool.ws.length < n && !pool.broken) spawn();
  return new Promise((ok, no) => { const t0 = Date.now(), look = () => { if (pool.broken) no(new Error('worker')); else if (pool.ws.some(w => w.up)) ok(); else if (Date.now() - t0 > 15000 || !pool.ws.length) no(null); else setTimeout(look, 25); }; look(); });
}

function init(o) { RB = root.RB || o.RB; RV = root.RV || o.RV; W = root.RVW || o.RVW; H = o; RV.init(RB, root.RVModel || o.model); W.init(RB, RV); if (o.tap !== false) tap(); }
const API = { init, before, after, guestAct, guestState, list, load, save, remove, analyse, gradable, summary, curve, hint, quit, work, mark, viewStr, running: s => recs[s] || null, reset: () => { recs = {}; last = null; }, broken: () => pool.broken, tune: null };
if (typeof module !== 'undefined' && module.exports) module.exports = API; else root.RiftReview = API;
})(typeof window !== 'undefined' ? window : globalThis);
