/* Game review and hints: the thinking part. No page code here, so it runs in a Web Worker, in the page and in Node.
   Everything starts from the view one seat had (RB.redact): the hidden cards are not in it, so no estimate can lean on
   them. For each decision the engine
     1. fills the unseen cards in at random, many times over ("worlds"), from what that player could expect;
     2. tries every legal option in the same worlds, with the same shuffles;
     3. lets two bots play on, each deciding from its own side, for a few turns, and scores where that leads with a
        small model trained on bot games (review-model.js), or plays to the end where the model doesn't apply;
     4. compares the options in fresh worlds, so the luckiest option of the first look isn't mistaken for the best.
   Why it's built this way, with sources and measured accuracy: docs/GAME_REVIEW.md. */
(function (root) {
'use strict';
let RB = root.RB, MODEL = null, CS = null, HID = -1;
function init(rb, model) { RB = rb; MODEL = model || null; CS = null; }
function cards() { if (!CS) { CS = RB.cards(); HID = RB.hiddenIdx(); } return CS; }
const card = i => cards()[i] || { i, name: 'Hidden card', type: 'X', dom: [], tags: [], e: 0, p: 0, m: 0, kw: {}, fx: { statics: [], play: [] } };
const short = n => String(n).split(',')[0].replace(/ \(\d+\w*\)$/, '');
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function hash(...xs) { let h = 2166136261; for (const x of xs) { h ^= x >>> 0; h = Math.imul(h, 16777619); h ^= h >>> 13; h = Math.imul(h, 1540483477); h ^= h >>> 15; } return h >>> 0; }
function mix(r, a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); const t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
const inPlay = o => o.zone === 'base' || o.zone === 'bf';

/* ------------------------------------------------------------------ what a seat could know */
/* the view a seat has, made small enough to keep one per decision. G may already be a redacted view (an online guest). */
function seatView(G, seat) {
  const V = RB.redact(G, seat, 1);
  for (const k of ['log', 'vfx', 'revs', 'lastChain', 'cRec', 'uv', 'ucan', 'uk', 'ccan', 'plays0']) delete V[k];
  V.log = [];
  return V;
}
/* the cards a seat started with, from the full state: a player knows their own list, not an opponent's */
function listOf(G, seat) {
  const main = [], p = G.P[seat], runes = p.runeDeck.concat(p.runes.map(r => r.c));
  for (const u in G.O) { const o = G.O[u]; if (o.own === seat && !o.tok && o.zone !== 'legend' && u !== p.champ) main.push(o.origC !== undefined ? o.origC : o.c); }
  return { main, runes };
}
/* the same from a deck record, for an online guest, whose page never has the full state */
function listOfDeck(d) { return { main: d.main.slice(), runes: (d.runes || []).slice(0, 12) }; }
/* cards in a deck are all face down, so a stored view keeps only their ids (in P[q].deck) and unpack() puts them back */
function pack(V) { const W = Object.assign({}, V, { O: {} }), d = new Set(); for (const p of V.P) for (const u of p.deck) d.add(u); const seen = new Set((V.pend && V.pend.cards) || []); for (const u in V.O) if (!d.has(u) || V.O[u].c !== RB.hiddenIdx() || seen.has(u)) W.O[u] = V.O[u]; return W; }
function unpack(W) { const V = typeof W === 'string' ? JSON.parse(W) : W, c = RB.hiddenIdx(); V.P.forEach((p, q) => { for (const u of p.deck) if (!V.O[u]) V.O[u] = { uid: u, c, own: q, ctl: q, zone: 'deck', bf: -1, exh: false, dmg: 0, buff: 0, tmp: 0, stun: false, grant: {}, tok: false, fd: false, att: null, moved: false, eq: 0 }; }); return V; }
const starters = new Map();
function guessDeck(legend, seed) {
  const k = legend + ':' + seed; let d = starters.get(k);
  if (!d) { d = RB.buildStarter(legend, seed); if (starters.size > 400) starters.clear(); starters.set(k, d); }
  return d;
}
/* one possible world: every hidden card gets a face that fits what the seat has seen. know = { lists: { seat: {main, runes} } } */
function world(V, seat, know, seed) {
  cards();
  const G = unpack(typeof V === 'string' ? V : JSON.stringify(V)), r = rng(hash(seed, 77));
  G.rs = hash(seed, 1234567); G.log = []; G.autoHold = false; G.noResp = null; G.bots = G.P.map(() => true); G.sim = true;
  if (!G.auto) G.auto = G.P.map(() => true);
  const lists = (know && know.lists) || {};
  const seenHands = (G.P[seat] && G.P[seat].revealedHands) || {};
  for (const q in seenHands) for (const u in seenHands[q]) { const o = G.O[u]; if (o && o.c === HID && o.zone === 'hand') o.c = seenHands[q][u]; }
  for (let q = 0; q < G.P.length; q++) {
    const p = G.P[q], hid = [], seen = new Map();
    for (const u in G.O) {
      const o = G.O[u]; if (o.own !== q || o.tok) continue;
      if (o.c === HID) { hid.push(o); continue; }
      if (o.zone === 'legend' || u === p.champ) continue;
      const c = o.origC !== undefined ? o.origC : o.c; seen.set(c, (seen.get(c) || 0) + 1);
    }
    const L = p.legend && G.O[p.legend] ? G.O[p.legend].c : -1;
    const known = lists[q], gd = known || (L >= 0 ? guessDeck(L, 1 + Math.floor(r() * 60)) : null);
    if (hid.length) {
      const names = new Map(); for (const [c, n] of seen) { const k = card(c).name; names.set(k, (names.get(k) || 0) + n); }
      let pool = [];
      for (const c of gd ? gd.main : []) { const k = card(c).name, n = names.get(k) || 0; if (n > 0) names.set(k, n - 1); else pool.push(c); }
      mix(r, pool);
      if (!known && seen.size) { // decks run most cards in threes, so a card that has shown up most likely has copies still to come
        const more = []; for (const [c, n] of seen) { const z = r(); for (let k = n; k < (z < 0.75 ? 3 : z < 0.92 ? 2 : 1); k++) more.push(c); }
        if (more.length) { pool = mix(r, more).slice(0, hid.length).concat(pool.filter(c => !seen.has(c))).slice(0, Math.max(hid.length, 1)); mix(r, pool); }
      }
      for (let k = 0; pool.length < hid.length && k < 6; k++) pool = pool.concat(mix(r, (known ? known.main : guessDeck(L >= 0 ? L : cards().find(c => c.type === 'L').i, 61 + k).main).slice()));
      if (known && pool.length > hid.length) pool.length = Math.max(hid.length, pool.length);
      // face-down cards must have [Hidden]; then hands, then decks
      hid.sort((a, b) => (b.fd ? 2 : b.zone === 'hand' ? 1 : 0) - (a.fd ? 2 : a.zone === 'hand' ? 1 : 0));
      for (const o of hid) {
        let j = pool.length - 1;
        if (o.fd) { const k = pool.findIndex(c => card(c).kw && card(c).kw.hidden); if (k >= 0) j = k; else { const f = cards().filter(c => c.kw.hidden && c.type !== 'B' && (L < 0 || c.dom.every(d => card(L).dom.includes(d)))); if (f.length) { o.c = f[Math.floor(r() * f.length)].i; continue; } } }
        o.c = pool.splice(j, 1)[0];
      }
    }
    // rune decks: the seat's own composition is known, an opponent's is guessed from its legend
    if (p.runeDeck.length && (!known || known.runes || p.runeDeck.some(x => !x))) {
      const full = (known && known.runes ? known.runes : gd ? gd.runes : []).slice();
      for (const x of p.runes) { const i = full.indexOf(x.c); if (i >= 0) full.splice(i, 1); else full.pop(); }
      mix(r, full); while (full.length < p.runeDeck.length) full.push(p.runes.length ? p.runes[0].c : 0);
      p.runeDeck = full.slice(0, p.runeDeck.length);
    }
  }
  return G;
}

/* ------------------------------------------------------------------ the options at a decision */
const sig = (G, u) => { const o = G.O[u]; if (!o) return u; return [o.c, o.zone, o.bf, o.ctl, o.exh ? 1 : 0, o.dmg, o.buff, o.tmp, o.stun ? 1 : 0, o.fd ? u : 0, JSON.stringify(o.grant || {}), o.emp ? 1 : 0, o.att || '', inPlay(o) && all(G, x => x.att === u).length ? u : 0].join('/'); };
const all = (G, f) => RB.live(G).filter(f); // everything that isn't in a deck
function key(G, a) {
  const s = u => sig(G, u), us = a.uids ? a.uids.map(s).sort().join('+') : '';
  if (a.t === 'answer') return ['ans', us, a.auto ? 'auto' : '', a.choice, a.dest, a.first, a.order ? JSON.stringify(a.order) : '', a.recycle ? JSON.stringify(a.recycle) : ''].join('|');
  return [a.t, a.uid !== undefined ? s(a.uid) : '', us, a.dest, a.i, a.bf, ['accel', 'hide', 'addl', 'repeat', 'reveal', 'vu', 'vk', 'sera', 'hideE', 'roost', 'flow', 'ban'].map(k => a[k] ? k + (a[k] === true ? '' : a[k]) : '').join(',')].join('|');
}
function combos(xs, n, cap) {
  const out = []; const go = (i, cur) => { if (out.length >= cap) return; if (cur.length === n) { out.push(cur.slice()); return; } for (let k = i; k < xs.length; k++) { cur.push(xs[k]); go(k + 1, cur); cur.pop(); } };
  go(0, []); return out;
}
/* abilities that only make mana: the engine taps those by itself when it pays, so using one isn't a choice worth grading */
const manaOnly = (G, o, i) => { const ab = (card(o.c).fx.abilities || [])[i]; return !!ab && ab.ops.length > 0 && !ab.manual.length && ab.ops.every(x => x.op === 'add'); };
/* every legal option for the seat, with equal ones merged. played (the action really taken) is always kept. */
function options(G, seat, played) {
  cards();
  const out = [], seen = new Set();
  const add = a => { const k = key(G, a); if (seen.has(k)) return; seen.add(k); out.push(a); };
  if (played) add(played);
  const p = G.P[seat];
  if (G.pend) {
    const P = G.pend; if (P.pi !== seat) return out;
    const one = us => { for (const u of us) add({ t: 'answer', uids: [u] }); };
    if (P.kind === 'first') { add({ t: 'answer', first: true }); add({ t: 'answer', first: false }); }
    else if (P.kind === 'bfpick') for (const c of P.options) add({ t: 'answer', choice: c });
    else if (P.kind === 'mull') { add({ t: 'answer', uids: [] }); one(p.hand); for (const c of combos(p.hand, 2, 12)) add({ t: 'answer', uids: c }); }
    else if (P.kind === 'discard') { const us = p.hand.filter(u => !P.only || card(G.O[u].c).type === P.only); const n = Math.min(P.n, us.length); for (const c of combos(us, n, 24)) add({ t: 'answer', uids: c }); }
    else if (P.kind === 'choice') P.options.forEach((x, i) => add({ t: 'answer', choice: i }));
    else if (P.kind === 'target') {
      const n = Math.min(P.n || 1, P.cands.length);
      if (P.upTo) add({ t: 'answer', uids: [] });
      if (n === 1 || P.upTo) one(P.cands);
      if (n > 1) { for (const c of combos(P.cands, n, 14)) if (!P.sameLocation || c.every(u => RB.sameLocation(G.O[u], G.O[c[0]]))) add({ t: 'answer', uids: c }); if (P.sameLocation) one(P.cands); }
    } else if (P.kind === 'equip') one(P.cands);
    else if (P.kind === 'dest') for (const d of P.dests) add({ t: 'answer', dest: d });
    else if (P.kind === 'showoff') { add({ t: 'answer', uids: [] }); one(P.cands); }
    else if (P.kind === 'handpick') { if (P.may || !P.ok.length) add({ t: 'answer', uids: [] }); one(P.ok); }
    else if (P.kind === 'predict') {
      const cs = P.cards; for (let m = 0; m < 1 << Math.min(3, cs.length); m++) { const rec = cs.filter((u, i) => i < 3 && m >> i & 1); add({ t: 'answer', recycle: rec, order: cs.filter(u => !rec.includes(u)) }); }
    } else if (P.kind === 'dmg') { add({ t: 'answer', auto: true }); if (P.cands.length > 1 && P.cands.length <= 4) for (const u of P.cands) { const o = [u].concat(P.cands.filter(x => x !== u)); if (!RB.dmgCheck(P, o).err) add({ t: 'answer', order: o }); } }
    else add({ t: 'answer', auto: true });
    return out;
  }
  const win = RB.phaseWindow(G, seat); if (!win) return out;
  const src = p.hand.concat(p.champ && G.O[p.champ] && G.O[p.champ].zone === 'champ' ? [p.champ] : [])
    .concat(all(G, o => (o.fd && o.ctl === seat && o.zone === 'bf') || (o.own === seat && ((o.zone === 'banish' && o.bpPi === seat) || o.zone === 'trash'))).map(o => o.uid));
  for (const u of src) if (G.O[u].c !== HID) for (const x of RB.playOptions(G, seat, u)) add(Object.assign({ t: 'play', uid: u }, x));
  for (const o of all(G, o => (o.zone === 'legend' || inPlay(o)) && o.ctl === seat && !o.fd)) for (const i of RB.abilityOptions(G, seat, o.uid)) if (!manaOnly(G, o, i)) add({ t: 'ability', uid: o.uid, i });
  if (win === 'main') {
    for (const x of RB.bfAbilOptions(G, seat)) add(Object.assign({ t: 'bfAbility', bf: x.bf }, x.uid !== undefined ? { uid: x.uid } : {}));
    // moves: each unit alone, then groups to the same place, strongest first
    const by = new Map();
    for (const o of all(G, o => inPlay(o) && o.ctl === seat && !o.fd)) for (const d of RB.moveOptions(G, seat, o.uid)) { add({ t: 'move', uids: [o.uid], dest: d }); if (!by.has(d)) by.set(d, []); by.get(d).push(o); }
    for (const [d, os] of by) if (d !== 'base' && os.length > 1) {
      const s = os.slice().sort((a, b) => RB.might(G, b, 'att') - RB.might(G, a, 'att'));
      for (let n = 2; n <= Math.min(5, s.length); n++) add({ t: 'move', uids: s.slice(0, n).map(o => o.uid), dest: d });
      if (s.length > 2 && s.length <= 5) for (const c of combos(s.map(o => o.uid), 2, 6)) add({ t: 'move', uids: c, dest: d });
    }
    add({ t: 'end' });
  } else add({ t: 'pass' });
  return out;
}

/* ------------------------------------------------------------------ playing on */
/* what the numbers in a position are, from seat me's side; used by the trained model at the start of a turn (1v1) */
const FEATS = ['myNeed', 'opNeed', 'myNeed1', 'opNeed1', 'myNeed2', 'opNeed2', 'myBf', 'opBf', 'myBfM', 'opBfM', 'myBaseM', 'opBaseM', 'myUnits', 'opUnits', 'myRunes', 'opRunes', 'myHand', 'opHand', 'myPlay', 'opPlay', 'myHandM', 'opHandM', 'mySpell', 'opSpell', 'myGear', 'opGear', 'tn', 'myReady', 'myTake', 'opTake', 'myXp', 'opXp', 'myChamp', 'opChamp', 'myTop', 'opTop', 'myDeck', 'opDeck'];
function feats(G, me) {
  const op = 1 - me, P = G.P, need = q => Math.max(0, G.target - RB.teamScore(G, q));
  const f = { n: [need(me), need(op)], bf: [0, 0], bm: [0, 0], ba: [0, 0], u: [0, 0], g: [0, 0], top: [0, 0], rd: [0, 0] };
  const at = G.bfs.map(() => [0, 0]); const base = [[], []];
  for (const o of all(G, inPlay)) {
    const s = o.ctl === me ? 0 : 1; const c = card(o.c);
    if (o.fd) { f.g[s] += 0.7; continue; }
    if (c.type !== 'U' && !o.oriU) { f.g[s]++; continue; }
    const m = RB.might(G, o); f.u[s]++; if (m > f.top[s]) f.top[s] = m;
    if (o.zone === 'bf') { f.bm[s] += m; if (at[o.bf]) at[o.bf][s] += m; } else { f.ba[s] += m; base[s].push(m); }
  }
  G.bfs.forEach(b => { if (b.ctrl === me) f.bf[0]++; else if (b.ctrl === op) f.bf[1]++; });
  const take = s => { let n = 0; const b = base[s].reduce((x, y) => x + y, 0); at.forEach((a, i) => { if (G.bfs[i].ctrl === (s ? op : me)) return; if (base[s].length && b > a[1 - s]) n++; }); return Math.min(n, base[s].length); };
  const hand = q => { let e = 0, m = 0, sp = 0; const r = P[q].runes.length + 2; const hs = P[q].hand.concat(P[q].champ && G.O[P[q].champ] && G.O[P[q].champ].zone === 'champ' ? [P[q].champ] : []); for (const u of hs) { const c = card(G.O[u].c); if (c.type === 'S') sp++; if (c.type === 'U' && c.e <= r) { m += c.m; } if (c.e <= r) e++; } return [e, m, sp]; };
  const h0 = hand(me), h1 = hand(op), ch = q => P[q].champ && G.O[P[q].champ] && G.O[P[q].champ].zone === 'champ' ? 1 : 0;
  return [f.n[0], f.n[1], f.n[0] <= 1 ? 1 : 0, f.n[1] <= 1 ? 1 : 0, f.n[0] <= 2 ? 1 : 0, f.n[1] <= 2 ? 1 : 0, f.bf[0], f.bf[1], f.bm[0], f.bm[1], f.ba[0], f.ba[1], f.u[0], f.u[1],
    P[me].runes.length, P[op].runes.length, P[me].hand.length, P[op].hand.length, h0[0], h1[0], h0[1], h1[1], h0[2], h1[2], f.g[0], f.g[1], G.tn, P[me].runes.filter(r => !r.exh).length, take(0), take(1),
    P[me].xp || 0, P[op].xp || 0, ch(me), ch(op), f.top[0], f.top[1], P[me].deck.length, P[op].deck.length];
}
/* the model's chance that seat me (whose turn just started) wins */
function modelWin(G, me) {
  return net(MODEL, feats(G, me));
}
/* the same for games with three or four players: one seat's numbers, then its opponents (closest to winning first), then a
   teammate. Read from any seat's side at the start of anyone's turn, so it also has whose turn is how far away. */
function seatNums(G, q, from) {
  const p = G.P[q]; let bm = 0, am = 0, u = 0, top = 0, rdy = 0, bf = 0, g = 0;
  for (const o of all(G, o => inPlay(o) && o.ctl === q)) { if (o.fd || !isUnitCard(G, o)) { g++; continue; } const m = RB.might(G, o); u++; if (o.zone === 'bf') bm += m; else am += m; if (m > top) top = m; if (!o.exh) rdy += m; }
  for (const b of G.bfs) if (b.ctrl === q) bf++;
  return [needOf(G, q), bf, bm, am, u, top, rdy, p.runes.length, p.hand.length, g, (q - from + G.P.length) % G.P.length];
}
const SEATN = 11;
function featsN(G, me) {
  const from = G.turn, none = new Array(SEATN).fill(0), sn = q => seatNums(G, q, from), foe = [], pal = [];
  G.P.forEach((p, q) => { if (q !== me) (RB.isEnemy(G, q, me) ? foe : pal).push(sn(q)); });
  foe.sort((a, b) => a[0] - b[0] || (b[2] + b[3]) - (a[2] + a[3]));
  return [].concat(sn(me), foe[0] || none, foe[1] || none, foe[2] || none, pal[0] || none, [G.P.length === 4 ? 1 : 0, pal.length, G.tn]);
}
function net(M, x) {
  x = x.map((v, i) => (v - M.mean[i]) / M.sd[i]);
  for (let l = 0; l < M.W.length; l++) { const W = M.W[l], b = M.b[l], y = new Array(b.length); for (let j = 0; j < b.length; j++) { let s = b[j]; const w = W[j]; for (let i = 0; i < w.length; i++) s += w[i] * x[i]; y[j] = l < M.W.length - 1 ? Math.tanh(s) : s; } x = y; }
  return 1 / (1 + Math.exp(-(x[0] * (M.a || 1) + (M.c || 0))));
}
/* the chance that seat's side wins, at the start of anyone's turn; which model depends on the number of players */
const hasModel = G => !!MODEL && (G.P.length === 2 || !!MODEL.many);
const winAt = (G, seat) => { if (G.P.length > 2) return net(MODEL.many, featsN(G, seat)); const w = modelWin(G, G.turn); return G.turn === seat ? w : 1 - w; };
const quiet = G => G.phase === 'main' && !G.pend && !G.prio && !G.sd && !G.sdQ && !G.chain.length && !(G.q && G.q.length);
/* The table's bots play every unit to their base before they move, and never defend what they hold. Lines judged only by
   players like that come out wrong, so the simulated games also use a second style: it attacks first, plays units where the
   next attack will land, and sends spare units back to hold. It falls back on the bot for everything else. */
function threat(G, i, pi) { let m = 0, n = 0; for (const o of all(G, o => inPlay(o) && !o.fd && RB.isEnemy(G, o.ctl, pi) && (o.zone === 'base' || (o.bf !== i && RB.kwOf(G, o, 'ganking'))) && (card(o.c).type === 'U'))) { m += RB.might(G, o, 'att'); n++; } return n ? m : 0; }
function guardOf(G, i, pi) { return RB.unitsAt(G, i, pi).reduce((s, o) => s + RB.might(G, o, 'def'), 0); }
function planAttack(G, pi, spare) {
  const ready = all(G, o => o.zone === 'base' && o.ctl === pi && !o.fd && !o.exh && card(o.c).type === 'U' && RB.moveOptions(G, pi, o.uid).length).sort((a, b) => RB.might(G, b, 'att') - RB.might(G, a, 'att'));
  if (!ready.length) return null;
  const at = G.bfs.map((b, i) => i).filter(i => G.bfs[i].ctrl !== pi).map(i => { const D = RB.unitsAt(G, i).filter(o => RB.isEnemy(G, o.ctl, pi)); return { i, D, d: D.reduce((s, o) => s + RB.might(G, o, 'def'), 0), held: G.bfs[i].ctrl !== null }; }).sort((a, b) => a.d - b.d);
  for (const x of at) {
    const can = ready.filter(o => RB.moveOptions(G, pi, o.uid).includes(x.i)); if (!can.length) continue;
    if (!x.D.length) { // walk in with the smallest unit that can hold it, or just the smallest
      const t = threat(G, x.i, pi), up = can.slice().reverse(), u = up.find(o => RB.might(G, o, 'def') >= t) || up[0];
      return { t: 'move', uids: [u.uid], dest: x.i };
    }
    let sum = 0; const grp = []; for (const o of can) { grp.push(o.uid); sum += RB.might(G, o, 'att'); if (sum > x.d + spare) break; }
    if (sum > x.d) return { t: 'move', uids: grp, dest: x.i };
  }
  return null;
}
function style2(G, pi) {
  if (G.pend || G.prio || G.sd || G.turn !== pi || G.phase !== 'main') return null;
  const atk = planAttack(G, pi, 2); if (atk) return atk;
  const p = G.P[pi], held = G.bfs.map((b, i) => i).filter(i => G.bfs[i].ctrl === pi);
  const gap = i => threat(G, i, pi) - guardOf(G, i, pi);
  const x = RB.botAction(G, pi);
  if (x && x.t === 'play' && x.dest === 'base' && !x.accel && card(G.O[x.uid].c).type === 'U' && held.length) {
    const os = RB.playOptions(G, pi, x.uid).filter(o => held.includes(o.dest) && !o.hide && !o.accel && !!o.addl === !!x.addl && !o.repeat);
    const m = card(G.O[x.uid].c).m, w = os.filter(o => gap(o.dest) >= 0 && gap(o.dest) < m + 1).sort((a, b) => gap(b.dest) - gap(a.dest))[0];
    if (w) return Object.assign({ t: 'play', uid: x.uid }, w);
  }
  if (x && x.t === 'end') { // hold what we have: send a spare unit where it turns a loss into a stand
    for (const i of held) { const g = gap(i); if (g < 0) continue; const u = all(G, o => o.zone === 'base' && o.ctl === pi && !o.fd && !o.exh && card(o.c).type === 'U' && RB.moveOptions(G, pi, o.uid).includes(i)).filter(o => RB.might(G, o, 'def') > g).sort((a, b) => RB.might(G, a) - RB.might(G, b))[0]; if (u) return { t: 'move', uids: [u.uid], dest: i }; }
  }
  return x;
}
/* A third, stronger style, tuned by playing thousands of games against the other two (docs/GAME_REVIEW.md). It wins a battlefield
   with no might to spare if that's enough, sends units that can move between battlefields, piles onto a battlefield it
   holds when an attack is coming, and gambles on an attack when the other side is about to win. */
const isUnitCard = (G, o) => card(o.c).type === 'U' || !!o.oriU;
const needOf = (G, q) => G.target - RB.teamScore(G, q);
function attack3(G, pi) {
  const pool = all(G, o => inPlay(o) && o.ctl === pi && !o.fd && !o.exh && isUnitCard(G, o) && (o.zone === 'base' || RB.kwOf(G, o, 'ganking')) && RB.moveOptions(G, pi, o.uid).length).sort((a, b) => RB.might(G, b, 'att') - RB.might(G, a, 'att'));
  if (!pool.length) return null;
  const late = G.P.some((p, q) => RB.isEnemy(G, q, pi) && needOf(G, q) <= 2);
  const at = G.bfs.map((b, i) => i).filter(i => G.bfs[i].ctrl !== pi).map(i => { const D = RB.unitsAt(G, i).filter(o => RB.isEnemy(G, o.ctl, pi)); return { i, D, d: D.reduce((s, o) => s + RB.might(G, o, 'def'), 0), held: G.bfs[i].ctrl !== null }; }).sort((a, b) => a.d - b.d);
  for (const x of at) {
    const can = pool.filter(o => o.bf !== x.i && RB.moveOptions(G, pi, o.uid).includes(x.i)); if (!can.length) continue;
    if (!x.D.length) { const t = threat(G, x.i, pi), up = can.slice().reverse(), u = up.find(o => RB.might(G, o, 'def') >= t) || up[0]; return { t: 'move', uids: [u.uid], dest: x.i }; }
    let sum = 0; const grp = []; for (const o of can) { grp.push(o.uid); sum += RB.might(G, o, 'att'); if (sum > x.d) break; }
    if (sum > x.d) return { t: 'move', uids: grp, dest: x.i };
    if (late && x.held && sum >= x.d * 0.6) return { t: 'move', uids: can.map(o => o.uid), dest: x.i };
  }
  return null;
}
function style3(G, pi) {
  if (G.pend || G.prio || G.sd || G.turn !== pi || G.phase !== 'main') return null;
  const atk = attack3(G, pi); if (atk) return atk;
  const held = G.bfs.map((b, i) => i).filter(i => G.bfs[i].ctrl === pi), x = RB.botAction(G, pi); if (!held.length || !x) return x;
  const gap = i => threat(G, i, pi) - guardOf(G, i, pi);
  if (x.t === 'play' && x.dest === 'base' && !x.accel && card(G.O[x.uid].c).type === 'U') { // to where an attack is most likely to get through
    const w = RB.playOptions(G, pi, x.uid).filter(o => held.includes(o.dest) && !o.hide && !o.accel && !!o.addl === !!x.addl && !o.repeat && gap(o.dest) >= 0).sort((a, b) => gap(b.dest) - gap(a.dest))[0];
    if (w) return Object.assign({ t: 'play', uid: x.uid }, w);
  }
  if (x.t === 'end') for (const i of held.sort((a, b) => gap(b) - gap(a))) { // before the turn ends: spare units go and stand guard
    let g = gap(i); if (g < 0) continue;
    const us = all(G, o => o.zone === 'base' && o.ctl === pi && !o.fd && !o.exh && isUnitCard(G, o) && RB.moveOptions(G, pi, o.uid).includes(i)).sort((a, b) => RB.might(G, b) - RB.might(G, a)), pick = [];
    for (const u of us) { pick.push(u.uid); g -= RB.might(G, u, 'def'); if (g < 0) break; }
    if (pick.length) return { t: 'move', uids: pick, dest: i };
  }
  return x;
}
const MIX = [0.15, 0.15, 0.7]; // how often a side plays like the table's bot, the second style and the third
const STYLES = [null, style2, style3];
/* let the bots play G on. eps: how often a side strays from the bot's choice, so a line isn't judged on one exact reply */
function playOn(G, o, r) {
  const stop = o.turns && hasModel(G) ? G.tn + o.turns : Infinity, cap = o.cap || 1500;
  const sure = hasModel(G); let k = 0, seen = G.tn;
  let snap = o.snap || null, then = o.then || null; const tn0 = G.tn;
  const tr = o.tr || null;
  while (G.win === null && k++ < cap) {
    if (tr && !tr.over) tr.see(G);
    if (snap && G.tn >= snap.tn && quiet(G)) { snap.f(G); snap = null; }
    if (G.tn >= stop && quiet(G)) return { win: null, G };
    if (sure && G.tn > seen && quiet(G)) { seen = G.tn; const w = winAt(G, o.seat === undefined ? G.turn : o.seat); if (w < 0.012 || w > 0.988) return { win: null, G }; } // as good as over
    if (then && G.tn !== tn0) then = null;
    if (then && G.turn === o.seat && quiet(G)) { const x = then; then = null; if (!RB.act(G, o.seat, x).err) continue; } // the seat's own next step, when it's given
    if (G.tn > 90) break;
    if (G.log.length > 60) G.log.length = 0;
    if (o.eps && r() < o.eps) {
      const a = RB.actor(G); if (a < 0) break;
      const xs = options(G, a); if (xs.length > 1) { const x = xs[Math.floor(r() * xs.length)]; if (!RB.act(G, a, x).err) continue; }
    }
    if (o.style) { const a = RB.actor(G); if (a >= 0 && o.style[a]) { const x = STYLES[+o.style[a]](G, a); if (x && !RB.act(G, a, x).err) continue; } }
    if (!RB.botStep(G)) break;
  }
  return { win: G.win, G };
}
function worth(res, seat) {
  const G = res.G;
  if (G.win !== null) return RB.isEnemy(G, G.win, seat) ? 0 : 1;
  if (hasModel(G) && quiet(G)) return winAt(G, seat);
  // no result and no model: whoever is ahead, softly
  const mine = RB.teamScore(G, seat), best = Math.max(...G.P.map((p, q) => RB.isEnemy(G, q, seat) ? RB.teamScore(G, q) : -1));
  return 0.5 + Math.max(-0.45, Math.min(0.45, (mine - best) * 0.08));
}
/* one option in one world */
function tryOption(Vs, seat, know, a, seed, o) {
  const G = world(Vs, seat, know, seed);
  if (a) { const r = RB.act(G, seat, a); if (r && r.err) return { err: r.err }; }
  const b0 = o.measure ? [RB.teamScore(G, seat), oppScore(G, seat)] : null, s0 = o.measure ? o.from : null;
  const tr = b0 ? tracer(G, seat, o.seen, o.cut) : null; if (tr) o = Object.assign({ tr }, o);
  let x = null; const snap = b0 ? { tn: G.tn + 3, f: H => { x = measure(H, seat, s0 || b0); } } : null; // counted a few turns on, while the choice still shows
  const z = rng(hash(seed, 55)), res = playOn(G, Object.assign({ seat, style: G.P.map(() => { const k = z(), m = o.mix || MIX; return k < m[0] ? 0 : k < m[0] + m[1] ? 1 : 2; }) }, snap ? { snap } : {}, o), rng(hash(seed, 99))); // each side plays in one of the three styles, the same one for every option in this world
  if (b0 && !x) x = measure(res.G, seat, s0 || b0);
  if (tr) { tr.see(res.G); Object.assign(x, tr.done(res.G)); }
  return { v: worth(res, seat), G: res.G, x };
}
const oppScore = (G, seat) => Math.max(...G.P.map((p, q) => RB.isEnemy(G, q, seat) ? RB.teamScore(G, q) : 0));
/* what can be counted where a line ended: points gained, battlefields held, might and cards left. Used for the reasons. */
function measure(G, seat, s0) {
  const m = { myPts: RB.teamScore(G, seat) - s0[0], opPts: oppScore(G, seat) - s0[1], iWin: G.win !== null && !RB.isEnemy(G, G.win, seat) ? 1 : 0, theyWin: G.win !== null && RB.isEnemy(G, G.win, seat) ? 1 : 0, myM: 0, opM: 0, myH: G.P[seat].hand.length, opH: 0 };
  for (const o of all(G, o => inPlay(o) && !o.fd && card(o.c).type === 'U')) { if (RB.isEnemy(G, o.ctl, seat)) m.opM += RB.might(G, o); else m.myM += RB.might(G, o); }
  G.P.forEach((p, q) => { if (RB.isEnemy(G, q, seat)) m.opH += p.hand.length; });
  G.bfs.forEach((b, i) => { const at = G.win !== null && G.lastPt && G.lastPt.bf === i && !RB.isEnemy(G, G.lastPt.pi, G.win); m['wm' + i] = at && m.iWin ? 1 : 0; m['wo' + i] = at && m.theyWin ? 1 : 0; }); // where the winning point came from
  G.bfs.forEach((b, i) => { m['hold' + i] = b.ctrl !== null && !RB.isEnemy(G, b.ctrl, seat) ? 1 : 0; });
  return m;
}
/* What happens between the choice and the start of the seat's next turn, one count per thing that can be pointed at. seen is what
   the seat had in view before the choice (sight, below), so nothing hidden is ever counted by name.
     cq<i> / ho<i>  the seat scores battlefield i by taking it before its next turn, or by holding it when that turn starts
     oc<i> / oh<i>  an opponent does
     cn<i>          the seat takes battlefield i, and scores there, during its next turn
     oa<i>          an opponent attacks the seat's units at battlefield i
     ml<u> / el<u>  the seat's / an opponent's unit u is gone by then
     pl<u>          card u from the seat's hand is played before this turn ends
     myR, opR, nH   runes on each side and the seat's cards in hand by then
   ab<u> counts how often an opponent's unit u was among the attackers, for the words only. */
function sight(G, seat) {
  const p = G.P[seat], S = { tn: G.tn, my: [], en: [], hand: p.hand.concat(p.champ && G.O[p.champ] && G.O[p.champ].zone === 'champ' ? [p.champ] : []), sc: G.P.map(q => q.scored.slice()) };
  for (const o of all(G, o => inPlay(o) && !o.fd && o.c !== HID && isUnitCard(G, o))) (RB.isEnemy(G, o.ctl, seat) ? S.en : o.ctl === seat ? S.my : []).push(o.uid);
  return S;
}
/* cut: take one of these things back as soon as it has happened, to see how much of the difference it really made. 'm<i>' the
   seat's points from battlefield i, 'n<i>' the ones from taking it next turn, 'o<i>' an opponent's, 'l<u>' the loss of unit u (either side's), 'p<u>' playing card u this
   turn, 'r' the runes the seat gave up. Several at once, with spaces between, are taken back together. */
function undoOf(G0, S, seat, cut) {
  if (cut.includes(' ')) { const xs = cut.split(' ').map(c => undoOf(G0, S, seat, c)); return { points(...a) { for (const x of xs) x.points(...a); }, turnEnd(G) { for (const x of xs) x.turnEnd(G); }, back(G) { for (const x of xs) x.back(G); } }; }
  const k = cut[0], id = cut.slice(1), was = G0.O[id] ? JSON.stringify(G0.O[id]) : null, runes = G0.P[seat].runes.length;
  const drop = (G, u) => { for (const p of G.P) for (const z of ['hand', 'deck', 'trash', 'banish']) if (p[z]) { const i = p[z].indexOf(u); if (i >= 0) p[z].splice(i, 1); } };
  return {
    points(G, q, i, kk) { if (G.win === null && +id === i && (kk === 'cn' ? k === 'n' : k === 'm' && q === seat || k === 'o' && q !== seat)) { G.P[q].pts--; G.teamPts[G.teams[q]]--; } },
    turnEnd(G) {
      if (k !== 'p') return; const o = G.O[id]; if (!o || !inPlay(o)) return;
      for (const x of all(G, x => x.att === id)) x.att = null;
      Object.assign(o, { zone: 'hand', bf: -1, exh: false, dmg: 0, buff: 0, tmp: 0, stun: false, grant: {}, moved: false, att: null }); G.P[seat].hand.push(id);
    },
    back(G) {
      if (G.win !== null) return;
      if (k === 'l' && was && !(G.O[id] && inPlay(G.O[id]))) { drop(G, id); G.O[id] = Object.assign(JSON.parse(was), { zone: 'base', bf: -1, exh: false, dmg: 0, tmp: 0, stun: false, grant: {}, att: null }); }
      if (k === 'r') { const p = G.P[seat]; let n = runes + 2 - p.runes.length; while (n-- > 0 && p.runeDeck.length) p.runes.push({ c: p.runeDeck.pop(), exh: false }); }
    },
  };
}
function tracer(G0, seat, S, cut) {
  const undo = cut ? undoOf(G0, S, seat, cut) : null, mark = (G, k, q, i) => { if (!x[k + i]) { x[k + i] = 1; if (undo) undo.points(G, q, i, k); } };
  const x = {}, foe = q => RB.isEnemy(G0, q, seat); let endSeen = false, at = 0;
  G0.bfs.forEach((b, i) => { x['cq' + i] = x['ho' + i] = x['oc' + i] = x['oh' + i] = x['oa' + i] = x['cn' + i] = 0; });
  const took = (G, p, i) => !!p.cqBf && p.cqBf.tn === G.tn && p.cqBf.list.includes(i);
  const score = G => G.P.forEach((p, q) => { for (const i of p.scored) if (!(G.tn === S.tn && S.sc[q].includes(i))) { if (q === seat) mark(G, G.tn > S.tn ? 'ho' : 'cq', q, i); else if (foe(q)) mark(G, took(G, p, i) ? 'oc' : 'oh', q, i); } });
  const T = {
    over: false, x,
    see(G) {
      if (T.over) return;
      if (at) { if (G.tn === at) { const p = G.P[seat]; for (const i of p.scored) if (took(G, p, i)) mark(G, 'cn', seat, i); } if (G.tn !== at || G.win !== null) T.over = true; return; }
      if (G.tn > S.tn && !endSeen) { endSeen = true; for (const u of S.hand) x['pl' + u] = played(G, u); if (undo) undo.turnEnd(G); }
      if (G.tn > S.tn && G.turn === seat && !quiet(G) && G.win === null) return; // its Beginning Phase is still going
      score(G);
      if (G.sd && foe(G.sd.att) && RB.unitsAt(G, G.sd.bf, seat).length) { x['oa' + G.sd.bf] = 1; for (const o of RB.unitsAt(G, G.sd.bf, G.sd.att)) if (S.en.includes(o.uid)) x['ab' + o.uid] = 1; }
      if (G.win !== null || (G.tn > S.tn && G.turn === seat)) finish(G);
    },
    done(G) { if (!T.over && !at) finish(G); return x; },
  };
  const gone = (G, u) => { const o = G.O[u]; return o && inPlay(o) ? 0 : 1; };
  const played = (G, u) => { const o = G.O[u]; return o && (inPlay(o) || (o.zone === 'trash' && card(o.c).type === 'S')) ? 1 : 0; };
  function finish(G) {
    at = G.tn; if (G.win !== null) T.over = true;
    for (const u of S.my) x['ml' + u] = gone(G, u); for (const u of S.en) { x['el' + u] = gone(G, u); if (!x['ab' + u]) x['ab' + u] = 0; }
    if (!endSeen) for (const u of S.hand) x['pl' + u] = played(G, u);
    x.myR = G.P[seat].runes.length; x.opR = 0; G.P.forEach((p, q) => { if (foe(q)) x.opR += p.runes.length; }); x.nH = G.P[seat].hand.length;
    if (undo) undo.back(G);
  }
  return T;
}
/* the same counts for two options over the same worlds, with how clear each difference is (z) */
function contrast(A, B) {
  const out = {}; const ks = Object.keys(A.find(Boolean) || {});
  for (const k of ks) { const a = [], d = [], b = []; A.forEach((x, i) => { const y = B[i]; if (x && y && x[k] !== undefined && y[k] !== undefined) { a.push(x[k]); b.push(y[k]); d.push(x[k] - y[k]); } }); if (a.length < 10) continue; const s = stats(d); out[k] = { a: stats(a).m, b: stats(b).m, z: s.se > 1e-9 ? s.m / s.se : 0 }; }
  return out;
}

/* ------------------------------------------------------------------ comparing */
/* Early looks stop after a few turns and trust the trained model, which is quick; the numbers that are shown come from games
   played to the end, because stopping early was off by 2 to 9 points on the gap between two plays when we measured it
   (docs/GAME_REVIEW.md). ferr is that measured error, in points, for final looks that do stop early (hints, slow devices). */
const DEF = { eps: 0.08, look: 10, lookTurns: 3, keep: 4, mid: 20, midTurns: 6, final: 120, finalTurns: 0 };
const CUTERR = t => (!t ? 0 : t <= 2 ? 12.5 : t === 3 ? 8.7 : t <= 5 ? 5.8 : t <= 7 ? 4.3 : t <= 9 ? 2.8 : 2.4);
const Z95 = 1.96, Z90 = 1.645;
function stats(xs) { const n = xs.length; let m = 0; for (const x of xs) m += x; m /= n || 1; let s = 0; for (const x of xs) s += (x - m) * (x - m); return { n, m, se: n > 1 ? Math.sqrt(s / (n - 1) / n) : 0.5 }; }
/* the win chance that is shown. Simulated games are too sure of themselves near 0 and 100%: in 1,111 everyday and 1,333 strong
   games, sides given under 10% won more often than that. Pulling the number a little toward even made it more accurate in both
   (docs/GAME_REVIEW.md). Only the shown chance changes; grades and costs still compare the simulated games themselves. */
const FAIR = 0.75;
function fair(p, se, n) { const q = Math.min(1, Math.max(0, (p * n + 0.5) / (n + 1))), w = 1 / (1 + Math.pow((1 - q) / q, FAIR)); return { win: w, se: (se || 0) * Math.min(1.5, FAIR * w * (1 - w) / (q * (1 - q))) }; }
/* grades by win chance lost (in points, 0-100). Cut-offs follow the ones chess sites use for win chance; a grade also
   needs the low end of the likely range to back it up, or it drops to the next one down. */
const GRADES = [['blunder', 20, 10], ['mistake', 10, 5], ['inaccuracy', 5, 0]];
/* prior spread of real gaps between plausible options, in points: pulls noisy gaps toward zero (Smith & Winkler 2006) */
const PRIOR = 9;
/* verdict from the paired differences best - played, in points */
function verdict(d, opts) {
  const raw = d.m * 100, se = Math.max(0.05, d.se * 100), k = PRIOR * PRIOR / (PRIOR * PRIOR + se * se);
  const gap = raw * k, sp = se * Math.sqrt(k), lo = gap - Z95 * sp, hi = gap + Z95 * sp;
  let g = null;
  if (gap >= 5 && lo > 0) for (const [n, c, l] of GRADES) if (gap >= c && lo >= l) { g = n; break; }
  if (gap >= 5 && lo > 0 && !g) g = 'inaccuracy';
  let sure = 'close';
  if (g) sure = 'clear';
  else if (raw - Z90 * se > 0 && gap >= 2) sure = 'lean';
  else if (Math.abs(raw) + Z90 * se <= 5) sure = 'equal';
  if (!g) g = sure === 'lean' ? 'good' : gap >= 2 && sure !== 'equal' ? 'close' : 'best';
  if (opts && opts.decided && (g === 'blunder' || g === 'mistake')) g = 'inaccuracy';
  return { gap: Math.max(0, gap), lo: Math.max(0, lo), hi: Math.max(0, hi), raw, se, grade: g, sure };
}
/* look at one decision. job: { V: view (object or JSON), seat, know, played?, seed, cfg }. Runs in steps so the caller can
   spread it over time: returns a generator that yields after each batch and returns the result. */
function* study(job) {
  const cfg = Object.assign({}, DEF, job.cfg || {}), seat = job.seat, know = job.know, Vs = typeof job.V === 'string' ? job.V : JSON.stringify(job.V);
  const V0 = world(Vs, seat, know, 5); // for listing the options; everything they need is in plain sight for this seat
  V0.bots = V0.bots.map(() => true);
  const xs = options(V0, seat, job.played || null), t0 = Date.now(), base = hash(job.seed || 1, 31);
  const cut = hasModel(V0), rounds = t => t && cut ? Math.round(t * V0.P.length / 2) : 0, run = { turns: rounds(cfg.lookTurns), eps: cfg.eps };
  run.from = [RB.teamScore(V0, seat), oppScore(V0, seat)]; run.seen = sight(V0, seat);
  let O = xs.map((a, i) => ({ a, i, v: [], played: !!job.played && i === 0 }));
  let runs = 0; const many = job.far || 1; // how many workers share the games
  const out = { n: xs.length, opts: [], runs: 0 };
  if (!O.length) return Object.assign(out, { grade: 'none' });
  const take = (x, w, r) => { runs++; if (r.err) x.bad = r.err; else { x.v[w] = r.v; if (r.x) (x.x || (x.x = []))[w] = r.x; } };
  // with job.far the games are played elsewhere: the caller gets what's needed and answers with one row of results per world
  const fill = function* (list, from, to) {
    const on = list.filter(x => !x.bad);
    if (job.far) { const rows = yield { need: { as: on.map(x => x.a), from, to, base, run: Object.assign({}, run) } }; rows.forEach((row, k) => row.forEach((r, j) => { if (!on[j].bad) take(on[j], from + k, r); })); return; }
    for (let w = from; w < to; w++) { for (const x of on) if (!x.bad) take(x, w, tryOption(Vs, seat, know, x.a, hash(base, w), x.then ? Object.assign({ then: x.then }, run) : run)); yield { runs }; }
  };
  /* Which of the things that differ between two plays really made the difference? Each one that differs enough is taken back in
     both lines, in the same worlds, and the games go on from there. If the gap shrinks, that's a reason; if it doesn't, it was
     only something that happened along the way. A swap has to count both ways: scoring at one battlefield is no reason when the
     other play scores as much at another, so what the other play gets of the same kind (off) is taken back with it.
     Returns [{ k, d, eff, se, off }], the ones that matter most first; eff in points. */
  const reasons = function* (A, B, f0, done, gap, o) {
    const C = contrast((A.x || []).slice(f0, done), (B.x || []).slice(f0, done)), d = k => C[k] ? C[k].a - C[k].b : 0, sure = k => C[k] && Math.abs(C[k].z) >= Z95;
    const own = [A.a.uid, B.a.uid].concat(A.a.uids || [], B.a.uids || []), L = [];
    const put = (k, dd, w, on) => { if (dd >= (k[0] === 'p' ? 0.3 : 0.12) && on.some(sure)) L.push({ k, d: dd, w: dd * w, on }); };
    V0.bfs.forEach((b, i) => { put('m' + i, d('cq' + i) + d('ho' + i), 1, ['cq' + i, 'ho' + i]); put('n' + i, d('cn' + i), 0.9, ['cn' + i]); put('o' + i, -(d('oc' + i) + d('oh' + i)), 0.85, ['oc' + i, 'oh' + i]); });
    const m0 = u => Math.min(1.6, 0.4 + RB.might(V0, V0.O[u]) / 5);
    for (const u of run.seen.my) put('l' + u, -d('ml' + u), m0(u), ['ml' + u]);
    for (const u of run.seen.en) put('l' + u, d('el' + u), m0(u), ['el' + u]);
    for (const u of run.seen.hand) if (!own.includes(u)) put('p' + u, d('pl' + u), Math.min(1.4, 0.3 + (card(V0.O[u].c).e || 0) / 5), ['pl' + u]);
    const fam = k => k[0] === 'm' || k[0] === 'n' ? 'm' : k[0] === 'l' ? (run.seen.en.includes(k.slice(1)) ? 'e' : 'u') : k[0], swap = [];
    V0.bfs.forEach((b, i) => { swap.push({ k: 'm' + i, d: d('cq' + i) + d('ho' + i), w: 1, on: ['cq' + i, 'ho' + i] }, { k: 'n' + i, d: d('cn' + i), w: 0.9, on: ['cn' + i] }, { k: 'o' + i, d: -(d('oc' + i) + d('oh' + i)), w: 0.85, on: ['oc' + i, 'oh' + i] }); });
    for (const u of run.seen.my) swap.push({ k: 'l' + u, d: -d('ml' + u), w: m0(u), on: ['ml' + u] });
    for (const u of run.seen.en) swap.push({ k: 'l' + u, d: d('el' + u), w: m0(u), on: ['el' + u] });
    const cards = [A, B].every(x => x.a.t === 'play'); // each plays a card of its own: those two are the choice itself
    for (const u of run.seen.hand) if (!(cards && own.includes(u))) swap.push({ k: 'p' + u, d: d('pl' + u), w: Math.min(1.4, 0.3 + (card(V0.O[u].c).e || 0) / 5), on: ['pl' + u] });
    for (const c of L) {
      c.off = swap.filter(x => fam(x.k) === fam(c.k) && x.d <= -0.12).sort((x, y) => x.d - y.d);
      c.cut = [c.k].concat(c.off.map(x => x.k)).join(' '); c.all = c.on.concat(...c.off.map(x => x.on)); c.w += c.off.reduce((t, x) => t + x.d * x.w, 0);
    }
    for (let i = L.length; i--;) if (L[i].w <= 0.05) L.splice(i, 1);
    if (d('myR') >= 0.3 && sure('myR')) L.push({ k: 'r', d: d('myR'), w: 0.8 * d('myR'), on: ['myR'], all: ['myR'], off: [], cut: 'r' }); // a rune the other play gives up
    L.sort((x, y) => y.w - x.w); L.length = Math.min(L.length, o.keep);
    const r2 = { turns: rounds(4), eps: cfg.eps, measure: true, from: run.from, seen: run.seen }, n = Math.min(o.n, done - f0), base0 = [new Map(), new Map()], two = [A, B];
    const val = L.map(() => [new Map(), new Map()]), hit = (x, on, w) => x.x && x.x[w] && on.some(k => x.x[w][k]);
    let w0 = f0; const step = o.step;
    while (w0 < f0 + n && L.length) {
      const jobs = [], w1 = Math.min(f0 + n, w0 + step);
      for (let w = w0; w < w1; w++) two.forEach((x, j) => { const on = L.map((c, i) => i).filter(i => !L[i].end && hit(x, L[i].all, w)); if (on.length) { jobs.push([j, w, null]); for (const i of on) jobs.push([j, w, L[i].cut, i]); } });
      const as = two.map(x => x.a), th = two.map(x => x.then || null); let rows;
      if (!jobs.length) rows = []; else if (job.far) rows = yield { need: { as, jobs, from: 0, to: jobs.length, base, run: r2 } };
      else { rows = []; for (const q of jobs) { rows.push([one(Vs, seat, know, as, th, q, base, r2)]); yield { runs }; } }
      runs += jobs.length;
      jobs.forEach((q, k) => { const r = rows[k][0]; if (r.err) return; if (q[2] === null) base0[q[0]].set(q[1], r.v); else val[q[3]][q[0]].set(q[1], r.v); });
      w0 = w1;
      L.forEach((c, i) => {
        if (c.end) return; const e = [];
        for (let w = f0; w < w0; w++) e.push([0, 1].reduce((t, j) => { const b = base0[j].get(w), v = val[i][j].get(w); return t + (v === undefined || b === undefined ? 0 : (j ? -1 : 1) * (b - v)); }, 0));
        const z = stats(e); c.eff = 100 * z.m; c.se = 100 * z.se; c.n = e.length;
        if (e.length >= 30 && Math.abs(z.m) > 3 * z.se) c.end = true;
      });
      if (o.stop && o.stop()) break;
    }
    return { m: C, tried: L.map(c => ({ k: c.k, cut: c.cut, on: c.on, eff: c.eff, se: c.se })), L: L.filter(c => c.n && c.eff > 2.2 * c.se && c.eff >= Math.max(1, 0.12 * gap)).sort((x, y) => y.eff - x.eff).map(c => ({ k: c.k, d: c.d, eff: c.eff, se: c.se, off: c.off.map(x => x.k) })) };
  };
  const mean = (x, a, b) => { let s = 0, n = 0; for (let i = a; i < b; i++) if (x.v[i] !== undefined) { s += x.v[i]; n++; } return n ? s / n : -1; };
  if (O.length === 1) {
    yield* fill(O, 0, Math.min(cfg.final, 40)); O = O.filter(x => !x.bad);
    const s = O.length ? stats(O[0].v) : { m: 0.5, se: 0.5, n: 0 };
    return Object.assign(out, { grade: 'only', win: s.m, se: s.se, runs, opts: O.map(x => ({ a: x.a, m: s.m, se: s.se, played: x.played })), ms: Date.now() - t0 });
  }
  // 1. a quick look at everything, 2. a longer one at the most promising
  const look = Math.max(6, Math.min(cfg.look, Math.ceil(cfg.look * 12 / Math.max(6, O.length)) + 3));
  yield* fill(O, 0, look); O = O.filter(x => !x.bad);
  O.forEach(x => { x.s = mean(x, 0, look); });
  let top = O.slice().sort((a, b) => b.s - a.s).slice(0, Math.max(cfg.keep, 2)); const pl = O.find(x => x.played); if (pl && !top.includes(pl)) top.push(pl);
  run.turns = rounds(cfg.midTurns);
  let f0 = look; const lateMid = () => cfg.ms && Date.now() - t0 > cfg.ms * 0.5;
  while (f0 < look + cfg.mid && !(lateMid() && f0 >= look + 6)) { const to = Math.min(f0 + 6 * many, look + cfg.mid); yield* fill(top, f0, to); f0 = to; }
  top.forEach(x => { x.s = mean(x, look, f0); });
  top.sort((a, b) => b.s - a.s);
  // 3. fresh worlds for the numbers that are shown: the played option against the best other ones
  let others = top.filter(x => !x.played).slice(0, pl ? 2 : 3); const fin = pl ? [pl, ...others] : others;
  /* A play is only as costly as what it rules out. If the better play can still be made right after this one, the player gets
     that line too, and the higher of the two counts: a missed move is then charged to the step that gave it up, not to
     every card played before it. */
  const main = !V0.pend && !V0.prio && !V0.sd && V0.turn === seat && V0.phase === 'main';
  const then = pl && main && !['end', 'pass', 'answer'].includes(pl.a.t) ? others.filter(o => !['end', 'pass'].includes(o.a.t) && o.s > pl.s + 0.015).map(o => ({ a: pl.a, then: o.a, of: o, i: -1, v: [], played: false })) : [];
  fin.push(...then);
  let done = f0;
  const same = (x, y) => { for (let i = 0; i < x.v.length; i++) if (x.v[i] !== undefined && y.v[i] !== undefined && Math.abs(x.v[i] - y.v[i]) > 1e-9) return false; return true; };
  run.measure = true; run.turns = rounds(cfg.finalTurns); const ferr = CUTERR(run.turns ? cfg.finalTurns : 0);
  const late = () => cfg.ms && Date.now() - t0 > cfg.ms;
  const chunk = cfg.ms ? 10 * many : Math.max(20, Math.floor(cfg.final / 4));
  while (done < f0 + cfg.final) {
    const to = Math.min(done + chunk, f0 + cfg.final); yield* fill(fin, done, to); done = to;
    if (done - f0 >= 30 && late() && (done - f0 >= 60 || Date.now() - t0 > (cfg.max || cfg.ms))) break; // a slow device gets a little longer, so a clear lead can show
    // an option that has fallen clearly behind the other one needs no more games
    if (others.length > 1 && done - f0 >= 60) { const e = others.map(x => stats(x.v.slice(f0, done))), hi = e[0].m >= e[1].m ? 0 : 1, lo = others[1 - hi], d = stats(others[hi].v.slice(f0, done).map((v, i) => v - lo.v[f0 + i])); if (others.length === 2 && d.m > 1.6 * d.se && d.m > 0.02) { lo.out = done; lo.f = stats(lo.v.slice(f0, done)); others = [others[hi]]; fin.splice(fin.indexOf(lo), 1); const t = fin.findIndex(x => x.of === lo); if (t >= 0) fin.splice(t, 1); } }
    // stop early once it's settled either way
    if (pl && done - f0 >= 40) { const b = others[0]; const d = stats(b.v.slice(f0, done).map((v, i) => v - pl.v[f0 + i])); const mg = 100 * Z95 * d.se; if (100 * d.m + mg < 2 && others.every(o => { const e = stats(o.v.slice(f0, done).map((v, i) => v - pl.v[f0 + i])); return 100 * e.m + 196 * e.se < 2; })) break; }
  }
  const fs = x => stats(x.v.slice(f0, done));
  fin.forEach(x => { x.f = fs(x); });
  // the suggestion is the option that led before the fresh look, unless the other finalist clearly passes it now
  let best = others[0];
  for (const x of others.slice(1)) { const d = stats(x.v.slice(f0, done).map((v, i) => v - best.v[f0 + i])); if (d.m > 1.5 * d.se && d.m > 0.01) best = x; }
  const res = Object.assign(out, { runs, f: done - f0 });
  if (pl) {
    let you = pl; for (const x of fin) if (x.of && !x.bad && x.f.n === pl.f.n && x.f.m > you.f.m) you = x; // the played option with its best next step
    const d = stats(best.v.slice(f0, done).map((v, i) => v - you.v[f0 + i])), eq = same(best, you);
    const decided = Math.max(...fin.map(x => x.f.m)) < 0.05 || Math.min(...fin.map(x => x.f.m)) > 0.95;
    const vd = eq ? { gap: 0, lo: 0, hi: 0, raw: 0, se: 0, grade: 'best', sure: 'same' } : verdict({ m: d.m, se: Math.sqrt(d.se * d.se + ferr * ferr / 1e4) }, { decided });
    // the played option is as good as anything we found: no suggestion to make
    const mine = vd.grade === 'best' || vd.grade === 'close';
    Object.assign(res, vd, { decided, win: you.f.m + vd.gap / 100, winSe: you.f.se, playedWin: you.f.m, mine, best: best.i, after: you !== pl ? you.of.i : null, saved: 100 * (you.f.m - pl.f.m), why: mine ? null : contrast(best.x || [], you.x || []) });
    if (!mine && cfg.reasons !== 0) res.ex = yield* reasons(best, you, f0, done, vd.gap, { keep: 4, n: 80, step: 20 });
    if (you !== pl) pl.f = you.f;
  } else {
    // a hint: no played option. How sure is the first over the second?
    const b = best, second = others.filter(x => x !== best).sort((x, y) => y.f.m - x.f.m)[0];
    const d = second ? stats(b.v.slice(f0, done).map((v, i) => v - second.v[f0 + i])) : { m: 0, se: 0.5 };
    // a hint may lean on less than a grade needs: leads of 4 points or more that weren't certain yet were real 20 of 22 times (docs/GAME_REVIEW.md)
    const eq = second && same(b, second); d.se = Math.sqrt(d.se * d.se + ferr * ferr / 1e4);
    Object.assign(res, { win: b.f.m, winSe: b.f.se, best: b.i, vs: second ? second.i : null, lead: 100 * d.m, leadSe: 100 * d.se, sure: eq ? 'same' : d.m > Z95 * d.se && d.m >= 0.03 ? 'clear' : d.m > Z90 * d.se && d.m >= 0.015 || d.m > d.se && d.m >= 0.04 ? 'lean' : 'close', why: second ? contrast(best.x || [], second.x || []) : null });
    if (second && ['clear', 'lean'].includes(res.sure) && cfg.reasons !== 0) { const t1 = Date.now(); res.ex = yield* reasons(b, second, f0, done, res.lead, { keep: 3, n: 60, step: 10 * many, stop: () => cfg.ms && Date.now() - t1 > (cfg.exMs || 900) }); }
  }
  const rank = O.slice().sort((x, y) => (y.f ? y.f.m : y.s) - (x.f ? x.f.m : x.s));
  res.opts = rank.map(x => ({ a: x.a, i: x.i, played: x.played, best: x === best, m: x.f ? x.f.m : x.s, se: x.f ? x.f.se : null, final: !!x.f }));
  res.runs = runs; res.ms = Date.now() - t0;
  return res;
}
/* the games one worker plays for a study that is shared out: rows of { v, x } or { err }, one row per world */
const one = (Vs, seat, know, as, th, q, base, run) => { const r = tryOption(Vs, seat, know, as[q[0]], hash(base, q[1]), Object.assign({}, run, q[2] ? { cut: q[2] } : null, th && th[q[0]] ? { then: th[q[0]] } : null)); return r.err ? { err: r.err } : { v: r.v }; };
function batch(job, n) {
  const Vs = typeof job.V === 'string' ? job.V : JSON.stringify(job.V), out = [];
  if (n.jobs) { for (let k = n.from; k < n.to; k++) out.push([one(Vs, job.seat, job.know, n.as, null, n.jobs[k], n.base, n.run)]); return out; }
  for (let w = n.from; w < n.to; w++) out.push(n.as.map(a => { const r = tryOption(Vs, job.seat, job.know, a, hash(n.base, w), n.run); return r.err ? { err: r.err } : { v: r.v, x: r.x }; }));
  return out;
}
function studyNow(job) { const g = study(job); let r; do { r = g.next(); } while (!r.done); return r.value; }

/* the likely follow-up of an option: what the bots do next in a typical world, up to the end of the seat's own play */
function follow(job, a, n) {
  const seat = job.seat, G = world(typeof job.V === 'string' ? job.V : JSON.stringify(job.V), seat, job.know, hash(job.seed || 1, 4242)), steps = [], tn = G.tn;
  const r = RB.act(G, seat, a); if (r && r.err) return steps;
  for (let k = 0; k < 40 && steps.length < (n || 4) && G.win === null && G.tn === tn; k++) {
    const p = RB.actor(G); if (p < 0) break; const x = RB.botAction(G, p); if (!x) break;
    steps.push({ pi: p, a: x, text: job.label ? job.label(G, p, x) : null });
    if (!RB.botStep(G)) break;
  }
  return steps;
}

const API = { init, MIX, style2, style3, seatView, listOf, listOfDeck, pack, unpack, world, options, key, feats, featsN, FEATS, modelWin, playOn, worth, tryOption, study, studyNow, batch, fair, verdict, follow, contrast, stats, rng, hash, card, short, DEF, GRADES, winAt, sight, tracer, quiet, hasModel: () => !!MODEL };
if (typeof module !== 'undefined' && module.exports) module.exports = API; else root.RV = API;
})(typeof self !== 'undefined' ? self : globalThis);
