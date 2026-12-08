/* ============================================================ RULES ENGINE */
/* Seats & teams. Formats: 'duel' (2 players), 'ffa' (3-4 players: Skirmish / War), '2v2' (Magma Chamber, 4 players,
   seats alternate teams: 0 & 2 are team 0, 1 & 3 are team 1). Battlefield control and personal points belong to a seat;
   victory is checked on team scores (G.teamPts, indexed by team id; in duel/ffa team id = seat). */
function meta(G) {
  // fills in multiplayer fields on states created before they existed (2-player duel)
  if (G.n === undefined) G.n = G.P.length;
  if (!G.format) G.format = G.n === 2 ? 'duel' : 'ffa';
  if (!G.teams) G.teams = G.P.map((p, i) => (G.format === '2v2' ? i % 2 : i));
  if (!G.target) G.target = G.format === '2v2' ? 11 : WIN;
  if (!G.teamPts) G.teamPts = G.format === '2v2' ? [0, 1].map(t => G.P.filter((p, i) => G.teams[i] === t).reduce((s, p) => s + p.pts, 0)) : G.P.map(p => p.pts);
  if (!G.auto || G.auto.length < G.n) G.auto = G.P.map((p, i) => (G.auto && G.auto[i] !== undefined ? G.auto[i] : true));
  if (G.winTeam === undefined) G.winTeam = G.win === null ? null : G.teams[G.win];
  return G;
}
const nSeats = G => G.n || G.P.length;
const teamOf = (G, pi) => (G.teams ? G.teams[pi] : pi);
const nextSeat = (G, pi) => (pi + 1) % nSeats(G);
/* the other seats in turn order, starting after pi */
const seatsAfter = (G, pi) => { const r = []; for (let k = 1; k < nSeats(G); k++) r.push((pi + k) % nSeats(G)); return r; };
const isEnemy = (G, a, b) => teamOf(G, a) !== teamOf(G, b);
const isFriend = (G, a, b) => !isEnemy(G, a, b);
const opponents = (G, pi) => seatsAfter(G, pi).filter(q => isEnemy(G, pi, q));
const allies = (G, pi) => seatsAfter(G, pi).filter(q => !isEnemy(G, pi, q));
const teamScore = (G, pi) => (G.teamPts ? G.teamPts[teamOf(G, pi)] : G.P[pi].pts) || 0;
const lastSeat = G => (G.first + nSeats(G) - 1) % nSeats(G);
const C = o => CARDS[o.c];
const inPlay = o => o && (o.zone === 'base' || o.zone === 'bf');
const isUnit = o => C(o).type === 'U' && !o.fd;
const all = (G, f) => Object.values(G.O).filter(f);
const unitsAt = (G, bf, pi) => all(G, o => o.zone === 'bf' && o.bf === bf && isUnit(o) && (pi === undefined || o.ctl === pi));
/* units at a battlefield controlled by pi's enemies / by pi or pi's teammates */
const enemyUnitsAt = (G, bf, pi) => unitsAt(G, bf).filter(o => isEnemy(G, pi, o.ctl));
const sideUnitsAt = (G, bf, pi) => unitsAt(G, bf).filter(o => isFriend(G, pi, o.ctl));
/* 2v2: a seat may not move or deploy onto a battlefield its teammate controls or occupies */
const allyBlocked = (G, pi, bf) => allies(G, pi).some(a => G.bfs[bf].ctrl === a || unitsAt(G, bf, a).length > 0);
const baseUnits = (G, pi) => all(G, o => o.zone === 'base' && isUnit(o) && o.ctl === pi);
function log(G, t, pi) { G.log.push({ t, pi: pi === undefined ? -1 : pi, n: G.tn }); if (G.log.length > 400) G.log.splice(0, 100); }
function nm(o) { return o.fd ? 'a face-down card' : C(o).name.split(',')[0]; }

function mkObj(G, c, own, zone) {
  const uid = 'o' + (G.nid++);
  G.O[uid] = { uid, c, own, ctl: own, zone, bf: -1, exh: false, dmg: 0, buff: 0, tmp: 0, stun: false, grant: {}, tok: false, fd: false, att: null, moved: false, eq: 0 };
  return G.O[uid];
}
function resetObj(o) { Object.assign(o, { by: undefined, bf: -1, exh: false, dmg: 0, buff: 0, tmp: 0, stun: false, grant: {}, fd: false, att: null, moved: false, ctl: o.own, mb: undefined }); }

function newGame(decks, opts) {
  const n = decks.length;
  if (n < 2 || n > 4) throw new Error('A game needs 2 to 4 decks.');
  const dn = ['You', ...Array.from({ length: n - 1 }, (x, i) => (n === 2 ? 'Bot' : 'Bot ' + (i + 1)))];
  opts = Object.assign({ seed: (Math.random() * 2 ** 31) | 0, names: dn, bots: dn.map((x, i) => i > 0), first: -1 }, opts || {});
  const format = opts.format || (n === 2 ? 'duel' : 'ffa');
  if (format === 'duel' && n !== 2) throw new Error('Duel needs 2 decks.');
  if (format === 'ffa' && n < 3) throw new Error('Free-for-all needs 3 or 4 decks.');
  if (format === '2v2' && n !== 4) throw new Error('2v2 needs 4 decks.');
  if (!['duel', 'ffa', '2v2'].includes(format)) throw new Error('Unknown format: ' + format);
  const names = Array.from({ length: n }, (x, i) => (opts.names && opts.names[i] !== undefined ? opts.names[i] : dn[i]));
  const bots = Array.from({ length: n }, (x, i) => (opts.bots && opts.bots[i] !== undefined ? !!opts.bots[i] : i > 0));
  const teams = Array.from({ length: n }, (x, i) => (format === '2v2' ? i % 2 : i));
  const G = { v: 1, gid: opts.seed >>> 0, rs: opts.seed >>> 0, O: {}, nid: 1, P: [], bfs: [], tn: 0, turn: 0, phase: 'mull', chain: [], prio: null, sd: null,
    pend: null, q: [], log: [], win: null, winTeam: null, names, bots, first: -1, auto: Array(n).fill(true),
    n, format, teams, target: format === '2v2' ? 11 : WIN, teamPts: Array(format === '2v2' ? 2 : n).fill(0) };
  for (let pi = 0; pi < n; pi++) {
    const d = decks[pi];
    const p = { pts: 0, deck: [], runeDeck: [], runes: [], hand: [], trash: [], pool: { e: 0, p: {}, any: 0 }, xp: 0, played: 0, scored: [], started: false, legend: null, champ: null, mullDone: false };
    G.P.push(p);
    if (d.legend >= 0) { const L = mkObj(G, d.legend, pi, 'legend'); p.legend = L.uid; }
    if (d.champ >= 0) { const ch = mkObj(G, d.champ, pi, 'champ'); p.champ = ch.uid; }
    // shuffle the card list before creating objects, so object ids carry no information about the hidden deck order
    for (const c of shuffle(G, d.main.slice())) p.deck.push(mkObj(G, c, pi, 'deck').uid);
    const runes = d.runes.length ? d.runes.slice() : [];
    while (runes.length < 12) { const L = CARDS[d.legend]; const dn = L ? L.dom[runes.length % L.dom.length] : 'Fury'; runes.push(CARDS.find(c => c.type === 'R' && c.dom[0] === dn).i); }
    p.runeDeck = shuffle(G, runes.slice(0, 12));
  }
  // every seat puts one of its battlefields into play at random (in War / 2v2 the first player's is removed in setFirst)
  for (let pi = 0; pi < n; pi++) {
    const pool = decks[pi].bfs.length ? decks[pi].bfs : CARDS.filter(c => c.type === 'B' && c.sup !== 'Token').map(c => c.i);
    let c = pool[Math.floor(rnd(G) * pool.length)];
    if (n > 2) for (let k = 0; k < 20 && G.bfs.some(b => b.c === c); k++) c = pool[Math.floor(rnd(G) * pool.length)];
    G.bfs.push({ c, owner: pi, ctrl: null });
  }
  G.firstOpt = opts.first >= 0 ? opts.first : -1;
  G.chooserOpt = opts.chooser >= 0 ? opts.chooser : -1;
  // optional: each player picks which of their deck's battlefields to use, in seat order (bots pick at random)
  if (opts.pickBfs) {
    G.bfChoices = decks.map(d => Array.from(new Set(d.bfs)).filter(c => CARDS[c] && CARDS[c].type === 'B'));
    G.bfPicked = G.bfs.map(() => false);
    if (nextBfPick(G, -1)) return G;
  }
  return beginRoll(G);
}
/* battlefield choice: the next seat after `after` with more than one battlefield to choose from, else start */
function nextBfPick(G, after) {
  for (let pi = after + 1; pi < G.bfs.length; pi++) {
    const ch = G.bfChoices[pi];
    if (ch.length > 1 && !G.bfPicked[pi]) {
      // no two players use the same battlefield: leave out ones already fixed for another seat, when anything else is left
      const taken = new Set(G.bfs.map((b, j) => j !== pi && (G.bfPicked[j] || G.bfChoices[j].length <= 1) ? CARDS[b.c].name : null).filter(Boolean));
      let opts = ch.filter(c => !taken.has(CARDS[c].name)); if (!opts.length) opts = ch.slice();
      if (G.bots[pi] || opts.length === 1) { G.bfs[pi].c = opts[Math.floor(rnd(G) * opts.length)]; G.bfPicked[pi] = true; continue; }
      G.phase = 'bfpick'; G.pend = { pi, kind: 'bfpick', options: opts, label: 'Choose your battlefield' };
      return true;
    }
  }
  return false;
}
function beginRoll(G) {
  const n = nSeats(G);
  const bn = G.bfs.map(b => CARDS[b.c].name);
  log(G, `Battlefields: ${bn.length > 2 ? bn.slice(0, -1).join(', ') + ' and ' + bn[bn.length - 1] : bn.join(' and ')}.`);
  if (G.firstOpt >= 0) { setFirst(G, G.firstOpt); return G; }
  // later games of a match: the loser of the previous game chooses who goes first, no roll
  if (G.chooserOpt >= 0) {
    const w = G.chooserOpt;
    G.roll = { r: [], w, rerolls: 0, chosen: true }; G.phase = 'roll';
    log(G, `${G.names[w]} lost the last game and chooses who goes first.`, w);
    G.pend = { pi: w, kind: 'first' };
    return G;
  }
  // roll for turn order: each player rolls a d20; if the highest roll is tied, everyone re-rolls; the high roller chooses
  let r = [], tries = 0;
  const roll = () => Array.from({ length: n }, () => 1 + Math.floor(rnd(G) * 20));
  const tied = a => a.filter(x => x === Math.max(...a)).length > 1;
  do { r = roll(); } while (tied(r) && ++tries < 50);
  const w = r.indexOf(Math.max(...r));
  G.roll = { r, w, rerolls: tries };
  G.phase = 'roll';
  log(G, `Roll for turn order: ${r.map((x, i) => `${G.names[i]} rolls ${x}`).join(', ')}${tries ? ' (after ' + tries + ' tie' + (tries > 1 ? 's' : '') + ')' : ''}. ${G.names[w]} chooses.`, w);
  G.pend = { pi: w, kind: 'first' };
  return G;
}
function setFirst(G, pi) {
  G.first = pi; G.turn = pi; G.phase = 'mull';
  log(G, `${G.names[pi]} goes first.`, pi);
  // War (4-player FFA) and 2v2: the first player's battlefield is removed
  if (G.n === 4 && G.bfs.length === 4) {
    const k = G.bfs.findIndex(b => b.owner === pi);
    if (k >= 0) { const b = G.bfs.splice(k, 1)[0]; log(G, `${G.names[pi]}'s battlefield ${CARDS[b.c].name} is removed (first player).`, pi); }
  }
  for (let q = 0; q < nSeats(G); q++) draw(G, q, 4, true);
  G.pend = { pi, kind: 'mull', n: 2 };
}

/* --------------------------------------------------------- might & keywords */
function kwOf(G, o, k) {
  const c = C(o);
  if (o.grant && o.grant[k]) return o.grant[k];
  if (k === 'backline' && c.fx.statics.some(s => s.k === 'backline')) return 1;
  return c.kw[k] || 0;
}
function might(G, o, role) {
  if (!isUnit(o)) return 0;
  const c = C(o), p = G.P[o.ctl];
  let m = (o.mb !== undefined ? o.mb : c.m) + (o.buff ? 1 : 0) + o.eq;
  for (const s of c.fx.statics) if (s.k === 'level' && p.xp >= s.lv) m += s.n;
  const srcs = all(G, x => inPlay(x) && x.ctl === o.ctl && !x.fd).concat(p.legend ? [G.O[p.legend]] : []);
  for (const x of srcs) for (const s of C(x).fx.statics) {
    if (s.k === 'allM') m += s.n;
    else if (s.k === 'otherM' && x.uid !== o.uid) m += s.n;
    else if (s.k === 'hereM' && x.uid !== o.uid && x.zone === o.zone && x.bf === o.bf) m += s.n;
    else if (role === 'att' && s.k === 'hereAssault' && x.uid !== o.uid && o.zone === 'bf' && x.zone === 'bf' && x.bf === o.bf) m += 1;
    else if (role === 'def' && s.k === 'hereShield' && x.uid !== o.uid && o.zone === 'bf' && x.zone === 'bf' && x.bf === o.bf) m += 1;
  }
  if (role === 'att') m += kwOf(G, o, 'assault');
  if (role === 'def') m += kwOf(G, o, 'shield');
  const base = m;
  m += o.tmp;
  if (o.tmp < 0 && base >= 1) m = Math.max(1, m);
  return Math.max(0, m);
}

/* ------------------------------------------------------------ resources */
function draw(G, pi, n, silent) {
  const p = G.P[pi];
  for (let k = 0; k < n; k++) {
    if (!p.deck.length) {
      if (!p.trash.length) { log(G, `${G.names[pi]} has no cards left to draw.`, pi); return; }
      p.deck = shuffle(G, p.trash.splice(0).filter(u => !G.O[u].tok));
      p.deck.forEach(u => { G.O[u].zone = 'deck'; });
      const to = burnTarget(G, pi);
      log(G, `${G.names[pi]} burns out: trash shuffled into the deck, ${G.names[to]} scores 1.`, pi);
      addPoints(G, to, 1, 'burn out');
      if (!p.deck.length) return;
    }
    const u = p.deck.shift(); G.O[u].zone = 'hand'; p.hand.push(u);
  }
  if (!silent) log(G, `${G.names[pi]} draws ${n}.`, pi);
}
/* burn out: the leading opponent scores (ties -> the earliest opponent in turn order after pi) */
function burnTarget(G, pi) {
  let best = -1;
  for (const q of opponents(G, pi)) if (best < 0 || teamScore(G, q) > teamScore(G, best)) best = q;
  return best;
}
function channel(G, pi, n, exh) {
  const p = G.P[pi]; let got = 0;
  for (let k = 0; k < n && p.runeDeck.length; k++) { p.runes.push({ c: p.runeDeck.shift(), exh: !!exh }); got++; }
  return got;
}
function poolAdd(G, pi, cost) {
  const pool = G.P[pi].pool; pool.e += cost.e; pool.any += cost.any;
  for (const d in cost.p) pool.p[d] = (pool.p[d] || 0) + cost.p[d];
}
/* Basic rune abilities, used by hand to pool resources ahead of time:
   exhaust a ready rune for {1} energy, or recycle a rune for one power of its domain. */
function runeToPool(G, pi, i, mode) {
  const p = G.P[pi], r = p.runes[i];
  if (!r) return { err: 'No such rune.' };
  const d = C(r).dom[0];
  if (mode === 'exh') {
    if (r.exh) return { err: 'That rune is already exhausted.' };
    r.exh = true; p.pool.e++;
    log(G, `${G.names[pi]} exhausts a ${d} rune: +1 energy in the pool.`, pi);
  } else if (mode === 'rec') {
    p.runes.splice(i, 1); p.runeDeck.push(r.c); p.pool.p[d] = (p.pool.p[d] || 0) + 1;
    log(G, `${G.names[pi]} recycles a ${d} rune: +1 ${d} power in the pool.`, pi);
  } else return { err: 'Unknown rune action.' };
}
function emptyPool(G, pi) { G.P[pi].pool = { e: 0, p: {}, any: 0 }; }
/* cost = {e, reqs:[{doms:[..], n}]} -> plan or null. Pays from pool first, then recycles/exhausts runes. */
function planPay(G, pi, cost) {
  const p = G.P[pi], pool = { e: p.pool.e, p: Object.assign({}, p.pool.p), any: p.pool.any };
  const runes = p.runes.map((r, i) => ({ i, d: CARDS[r.c].dom[0], exh: r.exh, used: false }));
  const plan = { recycle: [], exhaust: [], pool: { e: 0, p: {}, any: 0 } };
  const reqs = cost.reqs.map(r => ({ doms: r.doms, n: r.n })).sort((a, b) => a.doms.length - b.doms.length);
  for (const r of reqs) {
    while (r.n > 0) {
      const d = r.doms.find(x => pool.p[x] > 0);
      if (d) { pool.p[d]--; plan.pool.p[d] = (plan.pool.p[d] || 0) + 1; r.n--; continue; }
      if (pool.any > 0) { pool.any--; plan.pool.any++; r.n--; continue; }
      break;
    }
  }
  let eNeed = Math.max(0, cost.e - pool.e); plan.pool.e = Math.min(cost.e, pool.e);
  // Power: recycle a matching rune, preferring ones already exhausted. A ready rune can be exhausted for energy and
  // then recycled for power in the same payment, so recycling a ready rune doesn't cost an energy.
  for (const r of reqs) {
    while (r.n > 0) {
      const pick = runes.find(x => !x.used && x.exh && r.doms.includes(x.d)) || runes.find(x => !x.used && !x.exh && r.doms.includes(x.d));
      if (!pick) return null;
      pick.used = true; plan.recycle.push(pick.i); r.n--;
    }
  }
  // Energy: exhaust ready runes, the ones being recycled anyway first
  const ready = runes.filter(x => !x.exh).sort((a, b) => (b.used - a.used));
  for (const x of ready) { if (eNeed <= 0) break; plan.exhaust.push(x.i); eNeed--; }
  if (eNeed > 0) return null;
  return plan;
}
function doPay(G, pi, plan) {
  const p = G.P[pi], pool = p.pool;
  pool.e -= plan.pool.e; pool.any -= plan.pool.any;
  for (const d in plan.pool.p) pool.p[d] -= plan.pool.p[d];
  for (const i of plan.exhaust) p.runes[i].exh = true;
  const rec = plan.recycle.slice().sort((a, b) => b - a);
  for (const i of rec) { const r = p.runes.splice(i, 1)[0]; p.runeDeck.push(r.c); }
  const parts = [];
  if (plan.exhaust.length) parts.push(`exhausted ${plan.exhaust.length} rune${plan.exhaust.length > 1 ? 's' : ''}`);
  if (plan.recycle.length) parts.push(`recycled ${plan.recycle.length}`);
  return parts.join(', ');
}
function costReqs(c) { return c.p ? [{ doms: c.dom.length ? c.dom : DOMAINS, n: c.p }] : []; }
function playCost(G, pi, o, accel, hide, addl, repeat) {
  const c = C(o), p = G.P[pi], A = c.fx.addl;
  if (hide) return { e: 0, reqs: [{ doms: DOMAINS, n: 1 }] };
  let e = c.e;
  if (c.fx.legionCost && p.played > 0) e = Math.max(0, e - c.fx.legionCost);
  let reqs = costReqs(c);
  if (addl && A) {
    if (A.free) { e = 0; reqs = []; }
    if (A.reduce) {
      e = Math.max(0, e - A.reduce.e);
      for (const d in A.reduce.p) { let k = A.reduce.p[d]; for (const r of reqs) while (k > 0 && r.n > 0 && r.doms.includes(d)) { r.n--; k--; } }
      reqs = reqs.filter(r => r.n > 0);
    }
    if (A.cost) addCost(A.cost);
  }
  if (repeat && c.kw.repeat) addCost(c.kw.repeat);
  if (accel) { e += 1; reqs.push({ doms: c.dom.length ? [c.dom[0]] : DOMAINS, n: 1 }); }
  return { e, reqs };
  function addCost(k) { e += k.e; for (const d in k.p) reqs.push({ doms: [d], n: k.p[d] }); if (k.any) reqs.push({ doms: DOMAINS, n: k.any }); }
}
/* can pi pay the non-resource part of a card's additional cost (discard, XP, exhaust / kill / return a friendly card, spend a buff)? */
function addlOk(G, pi, o) {
  const A = C(o).fx.addl, p = G.P[pi]; if (!A) return false;
  const w = A.what;
  if (w.k === 'pay') return true;
  if (w.k === 'discard') return p.hand.filter(u => u !== o.uid).length >= w.n;
  if (w.k === 'xp') return p.xp >= w.n;
  if (w.k === 'legend') return !!(p.legend && !G.O[p.legend].exh);
  return addlCands(G, pi, o).length > 0;
}
function addlCands(G, pi, o) {
  const w = C(o).fx.addl.what; if (!w.t) return [];
  return cands(G, { t: w.t, src: o.uid, ctl: pi, here: -1 }).filter(u => w.k !== 'exhaust' || !G.O[u].exh);
}
function addlText(c) {
  const A = c.fx && c.fx.addl; if (!A) return '';
  const w = A.what, cost = k => (k.e ? `{${k.e}}` : '') + Object.entries(k.p).map(([d, n]) => `{${d}}`.repeat(n)).join('') + '{A}'.repeat(k.any || 0);
  return ({ pay: () => 'pay ' + cost(w.cost), discard: () => `discard ${w.n}`, xp: () => `spend ${w.n} XP`, legend: () => 'exhaust your legend', exhaust: () => 'exhaust a friendly unit',
    kill: () => `kill a friendly ${w.t.kinds.join('/').replace('U', 'unit').replace('G', 'gear')}`, bounce: () => `return a friendly ${w.t.kinds[0] === 'G' ? 'gear' : 'unit'} to hand`, unbuff: () => 'spend a buff' })[w.k]();
}
function abilCost(a) {
  const reqs = Object.keys(a.cost.p).map(d => ({ doms: [d], n: a.cost.p[d] }));
  if (a.cost.any) reqs.push({ doms: DOMAINS, n: a.cost.any });
  return { e: a.cost.e, reqs };
}

/* ------------------------------------------------------------ timing */
function actor(G) {
  if (G.win !== null) return -1;
  if (G.pend) return G.pend.pi;
  if (G.prio) return G.prio.pi;
  if (G.sd) return G.sd.focus;
  return G.turn;
}
function window_(G, pi) {
  if (G.win !== null || G.pend || actor(G) !== pi) return null;
  if (G.prio) return 'reaction';
  if (G.sd) return 'action';
  if (G.phase === 'main' && G.turn === pi) return 'main';
  return null;
}
function speedOk(win, c, extra) {
  if (win === 'main') return true;
  if (win === 'action') return !!(c.kw.action || c.kw.reaction || extra);
  if (win === 'reaction') return !!(c.kw.reaction || extra);
  return false;
}
/* options to play a card from hand / champion zone / face-down */
function playOptions(G, pi, uid) {
  const o = G.O[uid], p = G.P[pi], win = window_(G, pi);
  if (!o || !win || o.own !== pi) return [];
  const c = C(o), out = [];
  const fromHand = o.zone === 'hand' || (o.zone === 'champ' && p.champ === uid);
  const fdReveal = o.fd && o.zone === 'bf' && o.ctl === pi && o.hidTurn < G.tn;
  if (!fromHand && !fdReveal) return [];
  const myBfs = G.bfs.map((b, i) => i).filter(i => G.bfs[i].ctrl === pi);
  if (fdReveal) {
    if (win === 'main' || true) out.push({ dest: c.type === 'U' ? o.bf : -1, reveal: true });
    return out;
  }
  const ambush = c.kw.ambush && (win !== 'main');
  if (!speedOk(win, c, ambush)) return [];
  const A = c.fx.addl, aOk = A ? addlOk(G, pi, o) : false;
  // additional-cost variants: an optional cost adds a variant, a mandatory one replaces the plain play; Repeat adds a variant
  const vars = (A && !A.opt ? [true] : [false].concat(A && aOk ? [true] : [])).filter(x => !x || aOk);
  const reps = [false].concat(c.kw.repeat ? [true] : []);
  const can = (accel, hide, addl, repeat) => !!planPay(G, pi, playCost(G, pi, o, accel, hide, addl, repeat));
  const push = (base, accel) => { for (const ad of vars) for (const rp of reps) if (can(accel, false, ad, rp)) out.push(Object.assign({}, base, accel ? { accel: true } : {}, ad ? { addl: true } : {}, rp ? { repeat: true } : {})); };
  if (c.type === 'U') {
    const dests = win === 'main' ? ['base', ...myBfs] : (ambush ? G.bfs.map((b, i) => i).filter(i => unitsAt(G, i, pi).length) : ['base', ...myBfs]);
    for (const d of dests) {
      push({ dest: d }, false);
      if (c.kw.accelerate) push({ dest: d }, true);
    }
  } else if (c.type === 'G') {
    if (c.kw.deploy) { for (const d of G.bfs.map((b, i) => i).filter(i => G.bfs[i].ctrl === pi || (G.bfs[i].ctrl === null && !allyBlocked(G, pi, i)))) push({ dest: d }, false); }
    else push({ dest: 'base' }, false);
  } else if (c.type === 'S') {
    push({ dest: -1 }, false);
  }
  if (c.kw.hidden && win === 'main') for (const d of myBfs) if (can(false, true)) out.push({ dest: d, hide: true });
  return out;
}
function abilityOptions(G, pi, uid) {
  const o = G.O[uid], win = window_(G, pi);
  if (!o || !win || o.ctl !== pi || o.fd) return [];
  if (!(o.zone === 'legend' || inPlay(o))) return [];
  const p = G.P[pi], res = [];
  C(o).fx.abilities.forEach((a, i) => {
    if (a.cost.tap && o.exh) return;
    const fast = a.speed || a.ops.some(x => x.op === 'add');
    if (win !== 'main' && !fast) return;
    if (win === 'reaction' && a.speed === 'action') return;
    if (a.cost.discard && p.hand.length < a.cost.discard) return;
    if (a.cost.xp && p.xp < a.cost.xp) return;
    if (a.restrict && /Legion|played (?:a|another) card/i.test(a.restrict + a.text) && !p.played) return;
    if (a.restrict && /only during showdowns/i.test(a.restrict) && !G.sd) return;
    if (!planPay(G, pi, abilCost(a))) return;
    res.push(i);
  });
  if (C(o).kw.equipCost && inPlay(o) && win === 'main' && baseUnits(G, pi).concat(all(G, x => x.zone === 'bf' && x.ctl === pi && isUnit(x))).length) {
    const ec = C(o).kw.equipCost;
    if (planPay(G, pi, abilCost({ cost: ec }))) res.push('equip');
  }
  return res;
}
function moveOptions(G, pi, uid) {
  const o = G.O[uid];
  if (window_(G, pi) !== 'main' || !o || o.ctl !== pi || !inPlay(o) || !isUnit(o) || o.exh || o.stunMove) return [];
  if (o.zone === 'base') return G.bfs.map((b, i) => i).filter(i => !allyBlocked(G, pi, i));
  const r = ['base'];
  const gank = kwOf(G, o, 'ganking');
  G.bfs.forEach((b, i) => { if (i !== o.bf && !allyBlocked(G, pi, i) && (gank || C(b).fx.statics.some(s => s.k === 'moveAnywhere'))) r.push(i); });
  return r;
}
function hasResponse(G, pi) {
  const win = window_(G, pi); if (!win || win === 'main') return true;
  const p = G.P[pi];
  const srcs = p.hand.concat(p.champ && G.O[p.champ].zone === 'champ' ? [p.champ] : []).concat(all(G, o => o.fd && o.ctl === pi && o.zone === 'bf').map(o => o.uid));
  if (srcs.some(u => playOptions(G, pi, u).length)) return true;
  const ab = all(G, o => (o.zone === 'legend' || inPlay(o)) && o.ctl === pi);
  return ab.some(o => abilityOptions(G, pi, o.uid).some(i => i !== 'equip' && !C(o).fx.abilities[i].ops.every(x => x.op === 'add')));
}

/* ------------------------------------------------------------ actions */
function act(G, pi, a) {
  try {
    meta(G);
    const r = act_(G, pi, a);
    if (r && r.err) return r;
    settle(G);
    return { ok: true };
  } catch (e) { return { err: e.message || String(e) }; }
}
function act_(G, pi, a) {
  if (G.win !== null) return { err: 'Game over.' };
  if (a.t === 'manual') return manual(G, pi, a);
  if (a.t === 'rune') return runeToPool(G, pi, a.i, a.mode);
  if (G.pend) {
    if (G.pend.pi !== pi) return { err: 'Waiting for the other player.' };
    return answer(G, pi, a);
  }
  if (actor(G) !== pi) return { err: 'Not your priority.' };
  if (G.handAllow) delete G.handAllow[pi];
  switch (a.t) {
    case 'play': return play(G, pi, a);
    case 'move': return move(G, pi, a.uids, a.dest);
    case 'ability': return useAbility(G, pi, a.uid, a.i);
    case 'pass': return pass(G, pi);
    case 'end': return endTurn(G, pi);
  }
  return { err: 'Unknown action.' };
}
function answer(G, pi, a) {
  const P = G.pend, p = G.P[pi];
  if (P.kind === 'first') {
    // a.first: a seat number (that seat goes first) or a boolean (true = the chooser, false = the next seat after the chooser)
    let seat;
    if (typeof a.first === 'number') {
      if (!(a.first >= 0 && a.first < nSeats(G) && Math.floor(a.first) === a.first)) return { err: 'Pick a player to go first.' };
      seat = a.first;
    } else seat = a.first === undefined || !!a.first ? pi : nextSeat(G, pi);
    G.pend = null;
    if (seat === pi || (nSeats(G) === 2 && typeof a.first !== 'number')) log(G, `${G.names[pi]} chooses to go ${seat === pi ? 'first' : 'second'}.`, pi);
    else log(G, `${G.names[pi]} chooses ${G.names[seat]} to go first.`, pi);
    setFirst(G, seat);
    return;
  }
  if (P.kind === 'mull') {
    const pick = (a.uids || []).filter(u => p.hand.includes(u)).slice(0, 2);
    for (const u of pick) { p.hand.splice(p.hand.indexOf(u), 1); }
    draw(G, pi, pick.length, true);
    for (const u of pick) { G.O[u].zone = 'deck'; p.deck.push(u); }
    log(G, `${G.names[pi]} ${pick.length ? 'mulligans ' + pick.length : 'keeps'}.`, pi);
    p.mullDone = true;
    G.pend = null;
    const nx = seatsAfter(G, pi).find(q => !G.P[q].mullDone);
    if (nx !== undefined) G.pend = { pi: nx, kind: 'mull', n: 2 };
    else { G.phase = 'main'; G.tn = 1; startTurn(G, G.first); }
    return;
  }
  if (P.kind === 'discard') {
    let pick = (a.uids || []).filter(u => p.hand.includes(u));
    if (pick.length !== Math.min(P.n, p.hand.length)) return { err: `Choose ${P.n} card${P.n > 1 ? 's' : ''} to discard.` };
    for (const u of pick) discardCard(G, pi, u);
    G.pend = null; return;
  }
  if (P.kind === 'target') {
    let pick = a.uids || [];
    if (a.auto) pick = botTargets(G, pi, P);
    pick = pick.filter(u => P.cands.includes(u));
    if (!pick.length && !P.upTo) return { err: 'Choose a target.' };
    if (pick.length > P.n) pick = pick.slice(0, P.n);
    const op = G.q[0]; op.tg = pick;
    if (P.deflect) payDeflect(G, pi, pick);
    G.pend = null; return;
  }
  if (P.kind === 'bfpick') {
    const c = +a.choice; if (!P.options.includes(c)) return { err: 'Choose one of your battlefields.' };
    G.bfs[pi].c = c; G.bfPicked[pi] = true; G.pend = null;
    if (!nextBfPick(G, pi)) beginRoll(G);
    return;
  }
  if (P.kind === 'choice') {
    const i = +a.choice; if (!(i >= 0 && i < P.options.length)) return { err: 'Choose an option.' };
    G.pend = null; resolveChoice(G, pi, P, i); return;
  }
  if (P.kind === 'equip') {
    const u = (a.uids || [])[0]; if (!P.cands.includes(u)) return { err: 'Choose a unit.' };
    attach(G, P.gear, u); G.pend = null; return;
  }
  return { err: 'Unknown choice.' };
}
function discardCard(G, pi, u) {
  const p = G.P[pi]; p.hand.splice(p.hand.indexOf(u), 1);
  const o = G.O[u]; resetObj(o); o.zone = 'trash'; p.trash.push(u);
  log(G, `${G.names[pi]} discards ${nm(o)}.`, pi);
}

function play(G, pi, a) {
  const o = G.O[a.uid];
  const opts = playOptions(G, pi, a.uid);
  const opt = opts.find(x => String(x.dest) === String(a.dest) && !!x.accel === !!a.accel && !!x.hide === !!a.hide && !!x.reveal === !!a.reveal && !!x.addl === !!a.addl && !!x.repeat === !!a.repeat);
  if (!opt) return { err: 'You can\'t play that right now.' };
  const p = G.P[pi], c = C(o), win = window_(G, pi);
  let paid = '';
  if (!opt.reveal) {
    const plan = planPay(G, pi, playCost(G, pi, o, opt.accel, opt.hide, opt.addl, opt.repeat));
    paid = doPay(G, pi, plan);
    if (o.zone === 'hand') p.hand.splice(p.hand.indexOf(o.uid), 1);
    if (opt.addl) payAddl(G, pi, o);
  }
  const legionOn = p.played > 0;
  p.played++;
  if (opt.hide) {
    o.zone = 'bf'; o.bf = opt.dest; o.fd = true; o.hidTurn = G.tn; o.ctl = pi;
    log(G, `${G.names[pi]} hides a card at ${CARDS[G.bfs[opt.dest].c].name}${paid ? ' (' + paid + ')' : ''}.`, pi);
    return;
  }
  const wasFd = o.fd; if (wasFd) { o.fd = false; }
  const tail = paid ? ` (${paid})` : wasFd ? ' from face down, free' : '';
  if (c.type === 'U') {
    o.zone = opt.dest === 'base' ? 'base' : 'bf'; o.bf = opt.dest === 'base' ? -1 : +opt.dest; o.ctl = pi;
    if (c.fx.addBf) {
      // "As you play me, add the X battlefield token to the board if it's not there already. If you do, I enter there."
      const ti = findCard(c.fx.addBf);
      if (ti >= 0 && CARDS[ti].type === 'B' && !G.bfs.some(b => b.c === ti)) {
        G.bfs.push({ c: ti, owner: -1, ctrl: null, token: true }); o.zone = 'bf'; o.bf = G.bfs.length - 1;
        log(G, `${CARDS[ti].name} is added to the board.`, pi);
      }
    }
    const ready = opt.accel || selfEntersReady(G, pi, o) || (opt.addl && c.fx.addl.ready);
    o.exh = !ready;
    log(G, `${G.names[pi]} plays ${c.name}${opt.accel ? ' (accelerated)' : ''} to ${o.zone === 'base' ? 'base' : CARDS[G.bfs[o.bf].c].name}${tail}.`, pi);
    if (c.fx.statics.some(s => s.k === 'anyDmgKills')) vfx(G, { k: 'elder', uid: o.uid, by: pi });
    if (c.fx.play && (!c.fx.legion || legionOn)) queueOps(G, c.fx.play, o, pi);
    if (c.fx.addl) queueOps(G, opt.addl ? c.fx.addl.paid : c.fx.addl.unpaid, o, pi);
    manualNote(G, o, 'play');
    // a unit played into an ongoing showdown joins it; a unit played to a contested battlefield outside one starts one
    if (o.zone === 'bf' && !G.sd && G.phase === 'main' && enemyUnitsAt(G, o.bf, pi).length) startShowdown(G, o.bf, pi);
  } else if (c.type === 'G') {
    o.zone = opt.dest === 'base' ? 'base' : 'bf'; o.bf = opt.dest === 'base' ? -1 : +opt.dest; o.ctl = pi; o.exh = false;
    log(G, `${G.names[pi]} plays ${c.name}${tail}.`, pi);
    if (c.fx.play) queueOps(G, c.fx.play, o, pi);
    if (c.fx.addl) queueOps(G, opt.addl ? c.fx.addl.paid : c.fx.addl.unpaid, o, pi);
    if (c.kw.quickdraw) beginEquip(G, pi, o);
    manualNote(G, o, 'play');
  } else {
    o.zone = 'chain'; o.ctl = pi;
    G.chain.push({ uid: o.uid, ctl: pi, here: wasFd ? o.bf : -1, addl: !!opt.addl, repeat: !!opt.repeat });
    if (!G.chainStart && G.chainStart !== 0) G.chainStart = pi;
    log(G, `${G.names[pi]} casts ${c.name}${opt.repeat ? ' with Repeat' : ''}${tail}.`, pi);
    G.prio = { pi: nextSeat(G, pi), top: pi, passes: 0 };
  }
}
function selfEntersReady(G, pi, o) {
  const c = C(o), p = G.P[pi];
  if (c.fx.statics.some(s => s.k === 'selfReady' || (s.k === 'level' && s.ready && p.xp >= s.lv))) return true;
  const srcs = all(G, x => inPlay(x) && x.ctl === pi && x.uid !== o.uid && !x.fd).concat(p.legend ? [G.O[p.legend]] : []);
  return srcs.some(x => C(x).fx.statics.some(s => s.k === 'enterReady' || (s.k === 'enterReadyBf' && o.zone === 'bf')));
}
function payAddl(G, pi, o) {
  const A = C(o).fx.addl, w = A.what, p = G.P[pi];
  log(G, `${G.names[pi]} pays the additional cost: ${addlText(C(o))}.`, pi);
  if (w.k === 'xp') p.xp -= w.n;
  else if (w.k === 'legend') G.O[p.legend].exh = true;
  else if (w.k === 'discard') G.q.push({ op: 'discard', n: w.n, src: o.uid, ctl: pi, here: -1 });
  else if (w.t) G.q.push({ op: w.k === 'unbuff' ? 'unbuff' : w.k, t: Object.assign({}, w.t), src: o.uid, ctl: pi, here: -1, cost: true, label: 'Additional cost: ' + addlText(C(o)) });
}
function manualNote(G, o, k) {
  const c = C(o), m = c.fx.manual.filter(x => k === 'play' ? !/^(On conquer|On hold|Deathknell|On attack|On defend|Beginning|End of turn|When you conquer|When you hold|Conquer here|Hold here|On move|Ability|Showdown begins)/.test(x) : x.startsWith(labelTrig(k)));
  if (m.length && (k !== 'play' || c.type !== 'L')) {
    log(G, `✋ Resolve by hand — ${c.name}: ${m.join(' ')}`, o.ctl); G.manualFlag = (G.manualFlag || 0) + 1;
    // a by-hand effect that reaches other players' cards lets its controller use hand tools on them until their next action
    if (/enem|opponent|any |each |all |a unit|units|gear|player/i.test(m.join(' '))) { G.handAllow = G.handAllow || {}; G.handAllow[o.ctl] = c.name; }
  }
}
function useAbility(G, pi, uid, i) {
  const o = G.O[uid];
  if (!abilityOptions(G, pi, uid).includes(i)) return { err: 'That ability isn\'t available.' };
  if (i === 'equip') {
    const plan = planPay(G, pi, abilCost({ cost: C(o).kw.equipCost })); doPay(G, pi, plan);
    beginEquip(G, pi, o); return;
  }
  const a = C(o).fx.abilities[i], p = G.P[pi];
  const plan = planPay(G, pi, abilCost(a)); const paid = doPay(G, pi, plan);
  if (a.cost.tap) o.exh = true;
  if (a.cost.xp) p.xp -= a.cost.xp;
  if (a.cost.discard) { const ds = botDiscard(G, pi, a.cost.discard); for (const u of ds) discardCard(G, pi, u); }
  log(G, `${G.names[pi]} uses ${C(o).name.split(',')[0]}: ${a.text.replace(/\{[^}]+\}[, ]*/g, '').replace(/^[:\s]+/, '')}${paid ? ' (' + paid + ')' : ''}`, pi);
  const here = o.zone === 'bf' ? o.bf : -1;
  if (a.cost.killThis) die(G, o);
  if (a.manual.length) { log(G, `✋ Resolve by hand — ${a.manual.join(' ')}`, pi); G.manualFlag = (G.manualFlag || 0) + 1; }
  // Abilities go on the chain like spells, so other players get a chance to react.
  // Abilities that only add resources can't be reacted to and resolve at once.
  if (!a.ops.length || a.ops.every(x => x.op === 'add')) { queueOps(G, a.ops, o, pi, here); return; }
  G.chain.push({ uid: o.uid, ctl: pi, here, abil: i, ops: a.ops });
  if (!G.chainStart && G.chainStart !== 0) G.chainStart = pi;
  G.prio = { pi: nextSeat(G, pi), top: pi, passes: 0 };
}
function beginEquip(G, pi, gear) {
  const cands = all(G, x => inPlay(x) && isUnit(x) && x.ctl === pi).map(x => x.uid);
  if (!cands.length) return;
  if (cands.length === 1) return attach(G, gear.uid, cands[0]);
  G.pend = { pi, kind: 'equip', gear: gear.uid, cands, label: `Attach ${C(gear).name} to a unit` };
}
function attach(G, gid, uid) {
  const g = G.O[gid], u = G.O[uid];
  if (g.att && G.O[g.att]) G.O[g.att].eq -= (g.eqB || 0);
  g.att = uid; g.zone = u.zone; g.bf = u.bf;
  g.eqB = g.eqB || 0; u.eq += g.eqB;
  log(G, `${C(g).name} is attached to ${nm(u)}.`, g.ctl);
}

function move(G, pi, uids, dest) {
  if (!uids || !uids.length) return { err: 'Pick units to move.' };
  for (const u of uids) if (!moveOptions(G, pi, u).map(String).includes(String(dest))) return { err: `${nm(G.O[u])} can't move there.` };
  const os = uids.map(u => G.O[u]);
  for (const o of os) {
    o.exh = true; o.moved = true;
    if (dest === 'base') { o.zone = 'base'; o.bf = -1; } else { o.zone = 'bf'; o.bf = +dest; }
    for (const g of all(G, x => x.att === o.uid)) { g.zone = o.zone; g.bf = o.bf; }
  }
  log(G, `${G.names[pi]} moves ${os.map(nm).join(', ')} to ${dest === 'base' ? 'base' : CARDS[G.bfs[dest].c].name}.`, pi);
  for (const o of os) { if (C(o).fx.move) queueOps(G, C(o).fx.move, o, pi); manualNote(G, o, 'move'); }
  if (dest !== 'base') {
    const b = G.bfs[dest];
    // no showdown when moving to a battlefield held by yourself (or, defensively, by a teammate) with no enemies there
    if (enemyUnitsAt(G, dest, pi).length || (b.ctrl === null || isEnemy(G, pi, b.ctrl))) startShowdown(G, +dest, pi);
  }
}
/* Showdown: the mover is the attacker; defenders are all units there controlled by the attacker's enemies.
   Focus passes in turn order among the involved seats (attacker, seats with units there, the controller); if nobody
   else is involved, every opponent of the attacker gets focus (so an uncontested conquest can still be answered,
   exactly as in a duel). The showdown ends when all involved seats pass in succession. */
function startShowdown(G, bf, att) {
  const D = enemyUnitsAt(G, bf, att), combat = D.length > 0;
  let inv = [att, ...seatsAfter(G, att).filter(q => unitsAt(G, bf, q).length || G.bfs[bf].ctrl === q)];
  if (inv.length === 1) inv = [att, ...opponents(G, att)];
  G.sd = { bf, att, focus: att, passes: 0, combat, inv };
  log(G, `${combat ? 'Combat' : 'Showdown'} at ${CARDS[G.bfs[bf].c].name}.`);
  for (const o of unitsAt(G, bf)) { if (C(o).fx.sdBegin) queueOps(G, C(o).fx.sdBegin, o, o.ctl); manualNote(G, o, 'sdBegin'); }
  if (combat) {
    for (const o of D) { if (C(o).fx.defend) queueOps(G, C(o).fx.defend, o, o.ctl); manualNote(G, o, 'defend'); }
    for (const o of unitsAt(G, bf, att)) { if (C(o).fx.attack) queueOps(G, C(o).fx.attack, o, o.ctl); manualNote(G, o, 'attack'); }
  }
}
/* next seat after pi among the showdown's involved seats */
function nextInv(G, pi) {
  const inv = G.sd.inv || [G.sd.att, ...seatsAfter(G, G.sd.att)];
  if (inv.includes(pi)) return inv[(inv.indexOf(pi) + 1) % inv.length];
  return seatsAfter(G, pi).find(q => inv.includes(q));
}
/* Priority: after an item goes on the chain, every other seat gets a chance to respond in turn order; the top item
   resolves once everyone except its controller has passed in succession. */
function pass(G, pi) {
  if (G.prio) {
    if (pi === G.prio.top) { G.prio.pi = nextSeat(G, pi); return; }
    G.prio.passes = (G.prio.passes || 0) + 1;
    if (G.prio.passes >= nSeats(G) - 1) resolveTop(G);
    else { let q = nextSeat(G, pi); if (q === G.prio.top) q = nextSeat(G, q); G.prio.pi = q; }
    return;
  }
  if (G.sd) {
    G.sd.passes++;
    if (G.sd.passes >= (G.sd.inv ? G.sd.inv.length : 2)) endShowdown(G); else G.sd.focus = nextInv(G, pi);
    return;
  }
  return { err: 'Nothing to pass.' };
}
function resolveTop(G) {
  const it = G.chain.pop(), o = G.O[it.uid];
  if (it.abil !== undefined) {
    log(G, `${o ? C(o).name.split(',')[0] : 'An'} ability resolves.`, it.ctl);
    queueOps(G, it.ops, o, it.ctl, it.here);
    G.prio = null; G.resolving = true;
    if (!G.q.length) afterChain(G);
    return;
  }
  if (!o || o.zone !== 'chain') { afterChain(G); return; }
  log(G, `${C(o).name} resolves.`, it.ctl);
  const c = C(o);
  o.zone = 'resolving';
  const A = c.fx.addl;
  const times = it.repeat ? 2 : 1;
  for (let k = 0; k < times; k++) {
    const base = it.addl && A && A.playPaid ? A.playPaid : c.fx.play;
    if (base) queueOps(G, base, o, it.ctl, it.here);
    if (A) queueOps(G, it.addl ? A.paid : A.unpaid, o, it.ctl, it.here);
  }
  manualNote(G, o, 'play');
  G.q.push({ op: '_toTrash', src: o.uid, ctl: it.ctl });
  G.prio = null; G.resolving = true;
}
function afterChain(G) {
  G.resolving = false;
  if (G.chain.length) { const top = G.chain[G.chain.length - 1]; G.prio = { pi: nextSeat(G, top.ctl), top: top.ctl, passes: 0 }; return; }
  G.prio = null;
  if (G.sd) { G.sd.focus = nextInv(G, G.chainStart === undefined || G.chainStart === null ? G.sd.focus : G.chainStart); G.sd.passes = 0; }
  G.chainStart = null;
}
function endShowdown(G) {
  const sd = G.sd; G.sd = null;
  const bf = sd.bf, att = sd.att;
  const A = sideUnitsAt(G, bf, att), D = enemyUnitsAt(G, bf, att);
  if (A.length && D.length) return combat(G, bf, att, A, D);
  if (A.length && !D.length) { const c = G.bfs[bf].ctrl; if (unitsAt(G, bf, att).length && (c === null || c === att || isEnemy(G, att, c))) conquer(G, att, bf); }
  else if (!A.length && D.length) G.bfs[bf].ctrl = holder(G, bf, att, D);
}
/* who controls a battlefield the defenders kept: the current controller if it still has units there, else the first
   defending seat (turn order after the attacker) with units there */
function holder(G, bf, att, D) {
  const b = G.bfs[bf];
  if (b.ctrl !== null && D.some(o => o.ctl === b.ctrl)) return b.ctrl;
  return seatsAfter(G, att).find(q => D.some(o => o.ctl === q));
}
function assign(G, total, targets, role, exec) {
  const res = new Map(); let left = total;
  const order = targets.slice().sort((a, b) => {
    const ta = kwOf(G, a, 'tank') ? 0 : kwOf(G, a, 'backline') ? 2 : 1, tb = kwOf(G, b, 'tank') ? 0 : kwOf(G, b, 'backline') ? 2 : 1;
    if (ta !== tb) return ta - tb;
    const va = (C(a).e + might(G, a, role)) / Math.max(1, might(G, a, role) - a.dmg), vb = (C(b).e + might(G, b, role)) / Math.max(1, might(G, b, role) - b.dmg);
    return vb - va;
  });
  for (let k = 0; k < order.length && left > 0; k++) {
    const o = order[k], need = exec ? (o.dmg > 0 ? 0 : 1) : Math.max(0, might(G, o, role) - o.dmg);
    const give = k === order.length - 1 ? left : Math.min(left, need);
    res.set(o.uid, give); left -= give;
  }
  if (left > 0 && order.length) res.set(order[order.length - 1].uid, (res.get(order[order.length - 1].uid) || 0) + left);
  return res;
}
/* Combat with several defending seats (only possible in FFA/2v2 edge cases): the attacker's side fights the combined
   defenders as one side; attacker damage is assigned across all defending units, defender might is pooled. */
function combat(G, bf, att, A, D) {
  const aTot = A.filter(o => !o.stun).reduce((s, o) => s + might(G, o, 'att'), 0);
  const dTot = D.filter(o => !o.stun).reduce((s, o) => s + might(G, o, 'def'), 0);
  const toD = assign(G, aTot, D, 'def', A.some(o => hasExecute(G, o.ctl))), toA = assign(G, dTot, A, 'att', D.some(o => hasExecute(G, o.ctl)));
  const aSeats = [...new Set(A.map(o => o.ctl))], dSeats0 = [...new Set(D.map(o => o.ctl))];
  for (const [u, n] of toD) { G.O[u].dmg += n; if (n > 0) for (const q of aSeats) hitBy(G.O[u], q); }
  for (const [u, n] of toA) { G.O[u].dmg += n; if (n > 0) for (const q of dSeats0) hitBy(G.O[u], q); }
  const dSeats = [...new Set(D.map(o => o.ctl))];
  log(G, `${G.names[att]} attacks with ${aTot} might into ${dTot}${dSeats.length > 1 ? ' (' + dSeats.map(q => G.names[q]).join(' and ') + ')' : ''}.`);
  const dead = [...A.filter(o => o.dmg > 0 && (o.dmg >= might(G, o, 'att') || executed(G, o))), ...D.filter(o => o.dmg > 0 && (o.dmg >= might(G, o, 'def') || executed(G, o)))];
  for (const o of dead) { if (o.dmg < might(G, o, A.includes(o) ? 'att' : 'def')) burnLog(G, o); die(G, o); }
  for (const o of all(G, x => x.zone === 'bf' && x.bf === bf)) { o.dmg = 0; o.by = undefined; }
  const A2 = sideUnitsAt(G, bf, att), D2 = enemyUnitsAt(G, bf, att);
  if (A2.length && !D2.length) { log(G, `${G.names[att]} wins the combat.`, att); if (unitsAt(G, bf, att).length) conquer(G, att, bf); }
  else if (!A2.length && D2.length) { const h = holder(G, bf, att, D2); log(G, `${G.names[h]} holds the line.`, h); G.bfs[bf].ctrl = h; }
  else if (A2.length && D2.length) {
    for (const o of A2) { o.zone = 'base'; o.bf = -1; for (const g of all(G, x => x.att === o.uid)) { g.zone = 'base'; g.bf = -1; } }
    log(G, `Both sides survive; the attackers fall back to base.`);
  } else log(G, `Both sides are wiped out.`);
}
/* has pi's team already scored battlefield i this turn (or may not score it: 2v2, held by a teammate at the scoring step)? */
function cantScore(G, pi, i) {
  if ((G.noScore || []).includes(i) && pi === G.turn) return true;
  return G.P.some((p, q) => isFriend(G, pi, q) && p.scored.includes(i));
}
function conquer(G, pi, bf) {
  const b = G.bfs[bf], p = G.P[pi];
  b.ctrl = pi;
  for (const o of all(G, x => x.zone === 'bf' && x.bf === bf && x.fd && x.ctl !== pi)) { trashObj(G, o); }
  log(G, `${G.names[pi]} conquers ${CARDS[b.c].name}.`, pi);
  if (!cantScore(G, pi, bf)) {
    p.scored.push(bf);
    // final point rule: the winning point from a conquer needs every battlefield scored this turn (2v2: except those a
    // teammate held at the scoring step)
    const everyBf = G.bfs.every((x, i) => cantScore(G, pi, i));
    if (teamScore(G, pi) + 1 >= G.target && !everyBf) { log(G, `Final point rule: ${G.names[pi]} draws 1 instead of scoring.`, pi); draw(G, pi, 1, true); }
    else addPoints(G, pi, 1, 'conquer');
  } else if ((G.noScore || []).includes(bf) && !p.scored.includes(bf)) log(G, `${G.names[pi]}'s teammate held ${CARDS[b.c].name} this turn, so it can't be scored.`, pi);
  for (const o of unitsAt(G, bf, pi)) {
    if (C(o).fx.conquer) queueOps(G, C(o).fx.conquer, o, pi, bf);
    if (C(o).kw.hunt) p.xp += C(o).kw.hunt;
    manualNote(G, o, 'conquer');
  }
  const bc = CARDS[b.c];
  if (bc.fx.bfConquer) queueOps(G, bc.fx.bfConquer, null, pi, bf);
  if (bc.fx.manual.some(x => x.startsWith('Conquer here'))) log(G, `✋ ${bc.name}: ${bc.fx.manual.join(' ')}`, pi);
  const L = p.legend && G.O[p.legend];
  if (L && C(L).fx.youConquer) queueOps(G, C(L).fx.youConquer, L, pi, bf);
  if (L) manualNote(G, L, 'youConquer');
}
/* points go to the seat and to its team total; the team wins at >= target and strictly more than every other team */
function addPoints(G, pi, n, why) {
  meta(G);
  G.P[pi].pts += n; G.teamPts[teamOf(G, pi)] += n;
  log(G, `${G.names[pi]} scores ${n} (${why}) → ${teamScore(G, pi)}${G.format === '2v2' ? ' for the team' : ''}.`, pi);
  checkWin(G, pi, true);
}
function checkWin(G, pi, strict) {
  const t = teamOf(G, pi), sc = G.teamPts[t];
  if (G.win !== null || sc < G.target) return;
  if (strict && G.teamPts.some((x, k) => k !== t && x >= sc)) return;
  G.win = G.teams.indexOf(t); G.winTeam = t; G.phase = 'over';
  const mates = G.P.map((p, q) => q).filter(q => G.teams[q] === t);
  log(G, `${mates.map(q => G.names[q]).join(' and ')} win${mates.length > 1 ? '' : 's'}!`, G.win);
}
function trashObj(G, o) {
  const p = G.P[o.own];
  for (const g of all(G, x => x.att === o.uid)) { g.att = null; g.zone = 'base'; g.bf = -1; }
  if (o.att && G.O[o.att]) G.O[o.att].eq -= (o.eqB || 0);
  resetObj(o);
  if (o.tok) { o.zone = 'gone'; delete G.O[o.uid]; return; }
  o.zone = 'trash'; p.trash.push(o.uid);
}
function die(G, o) {
  if (!inPlay(o)) return;
  const c = C(o), ctl = o.ctl, at = o.bf;
  log(G, `${nm(o)} dies.`, ctl);
  const deathOps = c.fx.death;
  trashObj(G, o);
  if (deathOps) queueOps(G, deathOps, o, ctl, at);
  if (c.fx.manual.some(x => x.startsWith('Deathknell'))) { log(G, `✋ Resolve by hand — ${c.name}: ${c.fx.manual.filter(x => x.startsWith('Deathknell')).join(' ')}`, ctl); G.manualFlag = (G.manualFlag || 0) + 1; }
}

/* ------------------------------------------------------------ effects queue */
function queueOps(G, ops, src, ctl, here) {
  const at = here !== undefined && here !== null && here >= 0 ? here : (src && src.zone === 'bf' ? src.bf : -1);
  for (const op of ops) G.q.push(Object.assign(JSON.parse(JSON.stringify(op)), { src: src ? src.uid : null, ctl, here: at }));
}
function cands(G, op) {
  const t = op.t, src = op.src && G.O[op.src];
  return all(G, o => {
    if (!inPlay(o) || o.fd) return false;
    const k = C(o).type; if (!t.kinds.includes(k)) return false;
    if (k === 'G' && o.att) { /* attached gear still targetable */ }
    // friendly = same team (2v2 teammates included), enemy = another team
    if (t.side === 'enemy' && !isEnemy(G, o.ctl, op.ctl)) return false;
    if (t.side === 'friend' && isEnemy(G, o.ctl, op.ctl)) return false;
    if (t.notSelf && o.uid === op.src) return false;
    if (t.where === 'bf' && o.zone !== 'bf') return false;
    if (t.where === 'base' && o.zone !== 'base') return false;
    if (t.where === 'here') { if (op.here >= 0) { if (!(o.zone === 'bf' && o.bf === op.here)) return false; } else if (o.zone !== 'base' || o.ctl !== op.ctl) return false; }
    if (t.loc) { if (t.loc.bf >= 0) { if (!(o.zone === 'bf' && o.bf === t.loc.bf)) return false; } else if (!(o.zone === 'base' && o.ctl === t.loc.base)) return false; }
    if (t.where === 'sd') { const b = G.sd ? G.sd.bf : op.here; if (!(o.zone === 'bf' && o.bf === b)) return false; }
    if (t.maxM !== undefined && might(G, o) > t.maxM) return false;
    if (t.minM !== undefined && might(G, o) < t.minM) return false;
    if (t.exhausted && !o.exh) return false;
    if (t.buffed && !o.buff) return false;
    if (isEnemy(G, o.ctl, op.ctl) && !t.all && C(o).fx.statics.some(s => s.k === 'untargetable')) return false;
    if (isEnemy(G, o.ctl, op.ctl) && kwOf(G, o, 'deflect') && !t.all) {
      if (!planPay(G, op.ctl, { e: 0, reqs: [{ doms: DOMAINS, n: kwOf(G, o, 'deflect') }] })) return false;
    }
    return true;
  }).map(o => o.uid);
}
function payDeflect(G, pi, uids) {
  for (const u of uids) { const o = G.O[u]; const d = kwOf(G, o, 'deflect'); if (isEnemy(G, o.ctl, pi) && d) { const plan = planPay(G, pi, { e: 0, reqs: [{ doms: DOMAINS, n: d }] }); if (plan) { doPay(G, pi, plan); log(G, `Paid deflect for ${nm(o)}.`, pi); } } }
}
function processQ(G) {
  let guard = 0;
  while (G.q.length && !G.pend && G.win === null && guard++ < 500) {
    const op = G.q[0];
    if (op.t && op.t.eachLoc && !op.tg) {
      // "choose up to one enemy unit at each location": one choice per battlefield and per base that has a legal target
      G.q.shift();
      const sn = op.src && G.O[op.src] ? nm(G.O[op.src]) : 'Effect';
      const locs = G.bfs.map((b, i) => ({ bf: i, name: CARDS[b.c].name })).concat(G.P.map((p, q) => ({ bf: -1, base: q, name: G.names[q] === 'You' ? 'your base' : G.names[q] + "'s base" })));
      const subs = locs.map(L => Object.assign({}, op, { t: Object.assign({}, op.t, { eachLoc: false, loc: L }), label: `${sn}: deal ${op.n} to up to one enemy unit at ${L.name}` })).filter(x => cands(G, x).length);
      G.q.unshift(...subs);
      continue;
    }
    if (op.t && !op.tg) {
      if (op.t.self) op.tg = op.src && G.O[op.src] && inPlay(G.O[op.src]) ? [op.src] : [];
      else if (op.t.prev) op.tg = G.lastTg || [];
      else {
        const cs = cands(G, op);
        if (!cs.length) { op.tg = []; }
        else if (op.t.all && !op.t.upTo) op.tg = cs;
        else {
          const n = op.t.n || 1;
          const pi = op.ctl;
          if (cs.length <= n && !op.t.upTo && (G.bots[pi] || G.auto[pi] || cs.length === 1)) op.tg = cs;
          else if (G.bots[pi]) { op.tg = botTargets(G, pi, { op, cands: cs, n, upTo: op.t.upTo }); payDeflect(G, pi, op.tg); }
          else { G.pend = { pi, kind: 'target', cands: cs, n, upTo: !!op.t.upTo, deflect: true, label: opLabel(op) }; return; }
        }
      }
    }
    G.q.shift();
    runOp(G, op);
    cleanup(G);
    if (op.tg && op.tg.length) G.lastTg = op.tg;
  }
  if (!G.q.length && G.resolving) afterChain(G);
}
function opLabel(op) {
  if (op.label) return op.label;
  const s = op.src ? '' : '';
  const v = { dmg: `deal ${op.n}`, kill: 'kill', might: `give ${op.n > 0 ? '+' : ''}${op.n} might`, buff: 'buff', stun: 'stun', ready: 'ready', exhaust: 'exhaust', bounce: 'return to hand', recall: 'recall', heal: 'heal', grant: `give ${op.k}` }[op.op] || op.op;
  return `Choose ${op.t.upTo ? 'up to ' + op.n : 'a'} target${(op.t.n || 1) > 1 ? 's' : ''}: ${v}` + s;
}
function runOp(G, op) {
  const pi = op.ctl, p = G.P[pi], src = op.src && G.O[op.src];
  const sn = src ? nm(src) : 'Effect';
  const T = (op.tg || []).map(u => G.O[u]).filter(o => o && inPlay(o));
  switch (op.op) {
    case 'draw': draw(G, pi, op.n); break;
    case 'discard': {
      if (!p.hand.length) break;
      if (p.hand.length <= op.n || G.bots[pi]) { const ds = p.hand.length <= op.n ? p.hand.slice() : botDiscard(G, pi, op.n); for (const u of ds) discardCard(G, pi, u); }
      else G.pend = { pi, kind: 'discard', n: op.n, label: `Discard ${op.n}` };
      break;
    }
    case 'dmg': for (const o of T) { o.dmg += op.n; hitBy(o, pi); log(G, `${sn} deals ${op.n} to ${nm(o)}.`, pi); } break;
    case 'kill': for (const o of T) { log(G, `${sn} kills ${nm(o)}.`, pi); die(G, o); } break;
    case 'might': for (const o of T) { o.tmp += op.n; log(G, `${nm(o)} gets ${op.n > 0 ? '+' : ''}${op.n} might this turn.`, pi); } break;
    case 'grant': for (const o of T) { o.grant[op.k] = op.n; log(G, `${nm(o)} gains ${op.k} this turn.`, pi); } break;
    case 'buff': for (const o of T) { if (!o.buff) { o.buff = 1; log(G, `${nm(o)} is buffed.`, pi); } } break;
    case 'stun': for (const o of T) { o.stun = true; log(G, `${nm(o)} is stunned.`, pi); } break;
    case 'ready': for (const o of T) { o.exh = false; log(G, `${nm(o)} readies.`, pi); } break;
    case 'exhaust': for (const o of T) { o.exh = true; log(G, `${nm(o)} is exhausted.`, pi); } break;
    case 'heal': for (const o of T) { o.dmg = 0; o.by = undefined; } break;
    case 'mayPay': {
      const plan = planPay(G, pi, abilCost({ cost: op.cost }));
      if (!plan) { log(G, `${G.names[pi]} can't pay for ${sn}'s effect.`, pi); break; }
      G.pend = { pi, kind: 'choice', label: `${sn}: pay ${costText(op.cost)}?`, options: [`Pay ${costText(op.cost)}`, 'Don\'t pay'], what: 'mayPay', op };
      if (G.bots[pi]) { const P = G.pend; G.pend = null; resolveChoice(G, pi, P, botChoice(G, pi, P)); }
      break;
    }
    case 'predict': {
      if (!p.deck.length) break;
      const top = G.O[p.deck[0]];
      G.pend = { pi, kind: 'choice', label: 'Predict: keep the top card of your deck, or recycle it?', options: [`Keep ${C(top).name} on top`, `Recycle ${C(top).name}`], what: 'predict', op };
      if (G.bots[pi]) { const P = G.pend; G.pend = null; resolveChoice(G, pi, P, botChoice(G, pi, P)); }
      break;
    }
    case 'revealDraw': {
      if (!p.deck.length) break;
      const top = G.O[p.deck[0]], c = C(top);
      log(G, `${G.names[pi]} reveals ${c.name} from the top of the deck.`, pi);
      if (c.type === op.type) { p.deck.shift(); top.zone = 'hand'; p.hand.push(top.uid); log(G, `${G.names[pi]} draws it.`, pi); }
      break;
    }
    case 'unbuff': for (const o of T) { o.buff = 0; log(G, `${G.names[pi]} spends ${nm(o)}'s buff.`, pi); } break;
    case 'bounce': for (const o of T) { log(G, `${nm(o)} returns to hand.`, pi); const own = o.own; const tok = o.tok; trashObj(G, o); if (!tok) { const pp = G.P[own]; pp.trash.splice(pp.trash.indexOf(o.uid), 1); o.zone = 'hand'; pp.hand.push(o.uid); } } break;
    case 'recall': for (const o of T) { o.zone = 'base'; o.bf = -1; log(G, `${nm(o)} is recalled.`, pi); } break;
    case 'channel': { const n = channel(G, pi, op.n, op.exh); log(G, `${G.names[pi]} channels ${n} rune${n === 1 ? '' : 's'}.`, pi); break; }
    case 'readyRunes': { let k = 0; for (const r of p.runes) if (r.exh && k < op.n) { r.exh = false; k++; } log(G, `${G.names[pi]} readies ${k} rune${k === 1 ? '' : 's'}.`, pi); break; }
    case 'token': {
      let ti = findToken(op.name); if (ti < 0) ti = findToken('Recruit');
      const here = op.where === 'here' && op.here >= 0 && G.bfs[op.here].ctrl === pi ? op.here : -1;
      for (let k = 0; k < op.n; k++) {
        const o = mkObj(G, ti, pi, here >= 0 ? 'bf' : 'base'); o.bf = here; o.tok = true; o.mb = op.m; o.exh = !op.ready;
        if (op.kw) o.grant[op.kw] = 1;
        if (op.kw === 'temporary') o.temp = true;
      }
      log(G, `${G.names[pi]} makes ${op.n} ${op.m}-might ${op.name} token${op.n > 1 ? 's' : ''}.`, pi);
      break;
    }
    case 'gearToken': {
      const ti = findToken(op.name); if (ti < 0) break;
      for (let k = 0; k < op.n; k++) { const o = mkObj(G, ti, pi, 'base'); o.tok = true; o.exh = !op.ready; }
      log(G, `${G.names[pi]} makes ${op.n} ${op.name} gear token${op.n > 1 ? 's' : ''}${op.ready ? '' : ' (exhausted)'}.`, pi);
      break;
    }
    case 'add': poolAdd(G, pi, op.cost); log(G, `${G.names[pi]} adds resources to the pool.`, pi); break;
    case 'score': addPoints(G, pi, op.n, 'card effect'); break;
    case 'xp': p.xp += op.n; break;
    case 'counter': {
      // counter the topmost spell (abilities on the chain aren't spells)
      let k = G.chain.length - 1; while (k >= 0 && G.chain[k].abil !== undefined) k--;
      const it = k >= 0 ? G.chain.splice(k, 1)[0] : null;
      if (it) { const o = G.O[it.uid]; log(G, `${C(o).name} is countered.`, pi); resetObj(o); o.zone = 'trash'; G.P[o.own].trash.push(o.uid); }
      break;
    }
    case '_toTrash': { const o = G.O[op.src]; if (o && o.zone === 'resolving') { resetObj(o); o.zone = 'trash'; G.P[o.own].trash.push(o.uid); } break; }
  }
}
function costText(k) { return (k.e ? `{${k.e}}` : '') + Object.entries(k.p || {}).map(([d, n]) => `{${d}}`.repeat(n)).join('') + '{A}'.repeat(k.any || 0) || '{0}'; }
function resolveChoice(G, pi, P, i) {
  const p = G.P[pi], op = P.op;
  if (P.what === 'mayPay') {
    if (i !== 0) { log(G, `${G.names[pi]} doesn't pay.`, pi); return; }
    const plan = planPay(G, pi, abilCost({ cost: op.cost })); if (!plan) return;
    const paid = doPay(G, pi, plan); log(G, `${G.names[pi]} pays ${costText(op.cost)}${paid ? ' (' + paid + ')' : ''}.`, pi);
    const sub = op.ops.map(x => Object.assign(JSON.parse(JSON.stringify(x)), { src: op.src, ctl: op.ctl, here: op.here }));
    G.q.unshift(...sub);
  } else if (P.what === 'predict') {
    if (i === 1 && p.deck.length) { const u = p.deck.shift(); p.deck.push(u); log(G, `${G.names[pi]} predicts and recycles the top card.`, pi); }
    else log(G, `${G.names[pi]} predicts and keeps the top card.`, pi);
  }
}
function botChoice(G, pi, P) {
  if (P.what === 'mayPay') return 0;
  if (P.what === 'predict') { const top = G.P[pi].deck[0]; const c = top !== undefined && C(G.O[top]); return c && (c.e > countReady(G, pi) + 2) ? 1 : 0; }
  return 0;
}
/* Elder Dragon: "Any amount of your damage is enough to kill enemy units." o.by lists the seats that damaged o this turn */
function hitBy(o, q) { if (!o.by) o.by = []; if (!o.by.includes(q)) o.by.push(q); }
function hasExecute(G, q) { return all(G, x => inPlay(x) && x.ctl === q && !x.fd && C(x).fx.statics.some(s => s.k === 'anyDmgKills')).length > 0; }
function executed(G, o) { return o.dmg > 0 && (o.by || []).some(q => isEnemy(G, q, o.ctl) && hasExecute(G, q)); }
function burnLog(G, o) {
  const q = (o.by || []).find(x => isEnemy(G, x, o.ctl) && hasExecute(G, x));
  const src = all(G, x => inPlay(x) && x.ctl === q && C(x).fx.statics.some(s => s.k === 'anyDmgKills'))[0];
  log(G, `${src ? C(src).name : 'Elder Dragon'} burns ${nm(o)} away.`, q);
  vfx(G, { k: 'burn', uid: o.uid, c: o.c, by: q });
}
/* visual events for every viewer (the UI plays each id once); kept short so state stays small */
function vfx(G, e) { G.vfxN = (G.vfxN || 0) + 1; G.vfx = (G.vfx || []).concat([Object.assign({ id: G.vfxN }, e)]).slice(-12); }
function cleanup(G) {
  for (let pass = 0; pass < 5; pass++) {
    const role = o => G.sd && G.sd.bf === o.bf && o.zone === 'bf' ? (isFriend(G, o.ctl, G.sd.att) ? 'att' : 'def') : undefined;
    const dead = all(G, o => inPlay(o) && isUnit(o) && o.dmg > 0 && (o.dmg >= might(G, o, role(o)) || executed(G, o)));
    if (!dead.length) break;
    for (const o of dead) { if (o.dmg < might(G, o, role(o))) burnLog(G, o); die(G, o); }
  }
  G.bfs.forEach((b, i) => {
    if (G.sd && G.sd.bf === i) return;
    if (b.ctrl !== null && !unitsAt(G, i).length) b.ctrl = null;
    for (const o of all(G, x => x.zone === 'bf' && x.bf === i && x.fd && x.ctl !== b.ctrl)) { log(G, `A hidden card at ${CARDS[b.c].name} is lost.`, o.ctl); trashObj(G, o); }
  });
}

/* ------------------------------------------------------------ turn flow */
function startTurn(G, pi) {
  const p = G.P[pi];
  G.turn = pi; G.phase = 'main';
  log(G, `— Turn ${G.tn}: ${G.names[pi]} —`, pi);
  for (const r of p.runes) r.exh = false;
  for (const o of all(G, x => (inPlay(x) || x.zone === 'legend') && x.ctl === pi)) o.exh = false;
  for (const o of all(G, x => inPlay(x) && x.ctl === pi && (C(x).kw.temporary || x.temp))) { log(G, `${nm(o)} expires (temporary).`, pi); die(G, o); }
  const L = p.legend && G.O[p.legend];
  if (L && C(L).fx.begin) queueOps(G, C(L).fx.begin, L, pi);
  if (L) manualNote(G, L, 'begin');
  // 2v2: battlefields a teammate controls or occupies at the scoring step can't be scored by this team this turn
  G.noScore = G.bfs.map((b, i) => i).filter(i => allyBlocked(G, pi, i));
  G.bfs.forEach((b, i) => {
    if (b.ctrl === pi && unitsAt(G, i, pi).length) {
      if (!p.scored.includes(i)) { p.scored.push(i); log(G, `${G.names[pi]} holds ${CARDS[b.c].name}.`, pi); addPoints(G, pi, 1, 'hold'); }
      for (const o of unitsAt(G, i, pi)) { if (C(o).fx.hold) queueOps(G, C(o).fx.hold, o, pi, i); if (C(o).kw.hunt) p.xp += C(o).kw.hunt; manualNote(G, o, 'hold'); }
      if (CARDS[b.c].fx.bfHold) queueOps(G, CARDS[b.c].fx.bfHold, null, pi, i);
      if (L && C(L).fx.youHold) queueOps(G, C(L).fx.youHold, L, pi, i);
      for (const g of all(G, x => x.zone === 'bf' && x.bf === i && C(x).kw.deploy && isEnemy(G, pi, x.ctl))) die(G, g);
    }
  });
  // the last seat in turn order channels 1 extra rune on its first turn (duel: the second player);
  // in multiplayer the first player skips its first draw
  const n = 2 + (!p.started && pi === lastSeat(G) ? 1 : 0);
  channel(G, pi, n);
  if (!(nSeats(G) > 2 && !p.started && pi === G.first)) draw(G, pi, 1, true);
  p.started = true;
  emptyPool(G, pi);
  processQ(G);
}
function endTurn(G, pi) {
  if (window_(G, pi) !== 'main') return { err: 'You can\'t end the turn right now.' };
  const p = G.P[pi], L = p.legend && G.O[p.legend];
  if (L && C(L).fx.end) { queueOps(G, C(L).fx.end, L, pi); processQ(G); }
  for (const o of all(G, x => inPlay(x) && x.ctl === pi && C(x).fx.end)) queueOps(G, C(o).fx.end, o, pi);
  processQ(G);
  if (G.pend) { G.endAfter = true; return; }
  finishTurn(G, pi);
}
function finishTurn(G, pi) {
  for (const o of all(G, x => inPlay(x))) { o.dmg = 0; o.by = undefined; o.tmp = 0; o.stun = false; o.grant = {}; o.moved = false; }
  for (let q = 0; q < nSeats(G); q++) { emptyPool(G, q); G.P[q].scored = []; G.P[q].played = 0; }
  G.endAfter = false; G.noScore = [];
  if (G.win !== null) return;
  G.tn++;
  startTurn(G, nextSeat(G, pi));
}
function settle(G) {
  let guard = 0;
  while (guard++ < 200 && G.win === null) {
    processQ(G); cleanup(G);
    if (G.pend) return;
    if (G.endAfter && !G.q.length) { finishTurn(G, G.turn); continue; }
    const a = actor(G);
    if ((G.prio || G.sd) && G.auto[a] && !G.bots[a] && !hasResponse(G, a)) { pass(G, a); continue; }
    if ((G.prio || G.sd) && G.bots[a] && !hasResponse(G, a)) { pass(G, a); continue; }
    return;
  }
}

/* ------------------------------------------------------------ manual tools */
function handToolsAllowed(G, pi, o) {
  if (!o) return true;
  const owner = inPlay(o) ? o.ctl : o.own;
  return !isEnemy(G, pi, owner) || !!(G.handAllow && G.handAllow[pi]);
}
function manual(G, pi, a) {
  const o = a.uid && G.O[a.uid], p = G.P[pi];
  const who = G.names[pi];
  if (o && !handToolsAllowed(G, pi, o)) return { err: 'Hand tools only work on your own cards, unless a card you’re resolving by hand lets you affect theirs.' };
  switch (a.op) {
    case 'dmg': if (!o) break; o.dmg = Math.max(0, o.dmg + (a.n || 1)); log(G, `✎ ${who}: ${nm(o)} damage ${o.dmg}.`, pi); break;
    case 'might': if (!o) break; o.tmp += (a.n || 1); log(G, `✎ ${who}: ${nm(o)} ${a.n > 0 ? '+' : ''}${a.n} might this turn.`, pi); break;
    case 'perm': if (!o) break; o.mb = (o.mb !== undefined ? o.mb : C(o).m) + (a.n || 1); log(G, `✎ ${who}: ${nm(o)} base might ${o.mb}.`, pi); break;
    case 'eqb': if (!o) break; { const d = (a.n || 1); o.eqB = (o.eqB || 0) + d; if (o.att && G.O[o.att]) G.O[o.att].eq += d; log(G, `✎ ${who}: ${nm(o)} equipment bonus ${o.eqB}.`, pi); } break;
    case 'kill': if (o && inPlay(o)) { log(G, `✎ ${who} kills ${nm(o)}.`, pi); die(G, o); } break;
    case 'ready': if (o) { o.exh = !o.exh; log(G, `✎ ${who}: ${nm(o)} ${o.exh ? 'exhausted' : 'readied'}.`, pi); } break;
    case 'buff': if (o) { o.buff = o.buff ? 0 : 1; log(G, `✎ ${who}: ${nm(o)} ${o.buff ? 'buffed' : 'unbuffed'}.`, pi); } break;
    case 'stun': if (o) { o.stun = !o.stun; log(G, `✎ ${who}: ${nm(o)} ${o.stun ? 'stunned' : 'unstunned'}.`, pi); } break;
    case 'hand': if (o && (inPlay(o) || o.zone === 'trash')) { const pp = G.P[o.own]; if (o.zone === 'trash') pp.trash.splice(pp.trash.indexOf(o.uid), 1); else { trashObj(G, o); if (!o.tok) pp.trash.splice(pp.trash.indexOf(o.uid), 1); } if (!o.tok) { o.zone = 'hand'; pp.hand.push(o.uid); } log(G, `✎ ${who}: ${nm(o)} to hand.`, pi); } break;
    case 'discard': if (o && o.zone === 'hand') discardCard(G, o.own, o.uid); break;
    case 'base': if (o && inPlay(o)) { o.zone = 'base'; o.bf = -1; log(G, `✎ ${who}: ${nm(o)} to base.`, pi); } break;
    case 'draw': draw(G, pi, a.n || 1); log(G, `✎ manual draw`, pi); break;
    case 'point': { meta(G); const d = Math.max(0, p.pts + (a.n || 1)) - p.pts; p.pts += d; G.teamPts[teamOf(G, pi)] = Math.max(0, G.teamPts[teamOf(G, pi)] + d); log(G, `✎ ${who} adjusts score to ${teamScore(G, pi)}.`, pi); checkWin(G, pi, false); break; }
    case 'channel': channel(G, pi, a.n || 1, false); log(G, `✎ ${who} channels ${a.n || 1}.`, pi); break;
    case 'xp': p.xp = Math.max(0, p.xp + (a.n || 1)); log(G, `✎ ${who} XP ${p.xp}.`, pi); break;
    case 'energy': p.pool.e = Math.max(0, p.pool.e + (a.n || 1)); log(G, `✎ ${who} pool energy ${p.pool.e}.`, pi); break;
    case 'readyRunes': {
      // a.n > 0 readies that many exhausted runes; 0 or missing readies all of them
      let k = 0; for (const r of p.runes) if (r.exh && (!a.n || k < a.n)) { r.exh = false; k++; }
      log(G, `✎ ${who} readies ${a.n ? k : 'all'} rune${k === 1 ? '' : 's'}.`, pi); break;
    }
    case 'recycleRune': {
      // recycle one rune to the bottom of the rune deck (an exhausted one first), without pooling anything
      let i = p.runes.findIndex(r => r.exh); if (i < 0) i = p.runes.length - 1;
      if (i >= 0) { const r = p.runes.splice(i, 1)[0]; p.runeDeck.push(r.c); log(G, `✎ ${who} recycles a rune.`, pi); }
      break;
    }
    case 'recycle': {
      // put a card from hand or trash on the bottom of its owner's main deck
      if (!o || !(o.zone === 'hand' || o.zone === 'trash') || o.tok) break;
      const pp = G.P[o.own]; const arr = o.zone === 'hand' ? pp.hand : pp.trash; arr.splice(arr.indexOf(o.uid), 1);
      resetObj(o); o.zone = 'deck'; pp.deck.push(o.uid); log(G, `✎ ${who}: ${o.own === pi ? nm(o) : 'a card'} recycled to the bottom of the deck.`, pi); break;
    }
    case 'token': { const ti = findToken('Recruit'); const t = mkObj(G, ti, pi, 'base'); t.tok = true; t.mb = a.n || 1; t.exh = true; log(G, `✎ ${who} makes a ${t.mb}-might token.`, pi); break; }
    case 'skip': if (G.pend && G.pend.kind === 'target') { G.q.shift(); G.pend = null; log(G, `✎ ${who} skips an effect.`, pi); } break;
    default: return { err: 'Unknown tool.' };
  }
  cleanup(G);
}

/* ------------------------------------------------------------ bot */
const HARM = { dmg: 1, kill: 1, stun: 1, exhaust: 1, bounce: 1 };
function unitValue(G, o) { return might(G, o) * 2 + C(o).e + (C(o).sup === 'Champion' ? 3 : 0) + (o.zone === 'bf' ? 2 : 0); }
function botTargets(G, pi, P) {
  const op = P.op || G.q[0];
  const harm = HARM[op.op] || (op.op === 'might' && op.n < 0) || (op.op === 'recall' && false);
  const scored = P.cands.map(u => {
    const o = G.O[u], mine = isFriend(G, o.ctl, pi);
    let s = unitValue(G, o);
    if (op.op === 'dmg') s += (might(G, o) - o.dmg <= op.n ? 20 : -5);
    if (op.op === 'ready' && !o.exh) s -= 30;
    if (op.op === 'heal' && !o.dmg) s -= 30;
    if (op.op === 'buff' && o.buff) s -= 30;
    if ((op.op === 'might' && op.n > 0) && G.sd && o.zone === 'bf' && o.bf === G.sd.bf) s += 15;
    return [u, (harm ? (mine ? -s - 50 : s) : (mine ? s : -s - 50))];
  }).sort((a, b) => b[1] - a[1]);
  const n = P.n || 1;
  let pick = scored.slice(0, n);
  if (P.upTo) pick = pick.filter(x => x[1] > -40);
  return pick.map(x => x[0]);
}
function botDiscard(G, pi, n) {
  const p = G.P[pi];
  const runesN = p.runes.length;
  return p.hand.slice().sort((a, b) => {
    const ca = C(G.O[a]), cb = C(G.O[b]);
    const va = (ca.e > runesN + 2 ? -5 : 0) + (ca.type === 'U' ? ca.m : 2) + (ca.fx.auto ? 1 : 0);
    const vb = (cb.e > runesN + 2 ? -5 : 0) + (cb.type === 'U' ? cb.m : 2) + (cb.fx.auto ? 1 : 0);
    return va - vb;
  }).slice(0, n);
}
function spellGood(G, pi, c) {
  const ops = c.fx.play || [];
  if (!ops.length) return false;
  for (const op of ops) {
    if (!op.t) { if (op.op === 'draw' || op.op === 'channel' || op.op === 'token' || op.op === 'score' || op.op === 'readyRunes') return true; continue; }
    const fake = Object.assign({}, op, { ctl: pi, src: null, here: G.sd ? G.sd.bf : -1 });
    const cs = cands(G, fake);
    const harm = HARM[op.op] || (op.op === 'might' && op.n < 0);
    if (harm) {
      const enemies = cs.filter(u => isEnemy(G, G.O[u].ctl, pi));
      if (op.t.all) { if (enemies.length > cs.length - enemies.length) return true; continue; }
      if (op.op === 'dmg' && enemies.some(u => might(G, G.O[u]) - G.O[u].dmg <= op.n)) return true;
      if (op.op === 'kill' && enemies.length) return true;
      if (op.op === 'stun' && G.sd && enemies.some(u => G.O[u].zone === 'bf' && G.O[u].bf === G.sd.bf)) return true;
      if (op.op === 'bounce' && enemies.some(u => C(G.O[u]).e >= 3)) return true;
    } else if (op.op === 'might' || op.op === 'buff' || op.op === 'grant') {
      if (G.sd && G.sd.combat && cs.some(u => G.O[u].ctl === pi && G.O[u].zone === 'bf' && G.O[u].bf === G.sd.bf)) return true;
      if (op.op === 'buff' && cs.some(u => G.O[u].ctl === pi && !G.O[u].buff)) return true;
    } else if (op.op === 'ready') {
      if (cs.some(u => G.O[u].ctl === pi && G.O[u].exh)) return true;
    }
  }
  return false;
}
function combatEdge(G, pi) {
  if (!G.sd || !G.sd.combat) return 0;
  const bf = G.sd.bf, att = G.sd.att;
  const meAtt = isFriend(G, pi, att);
  const mine = (meAtt ? sideUnitsAt(G, bf, att) : enemyUnitsAt(G, bf, att).filter(o => isFriend(G, pi, o.ctl))).filter(o => !o.stun).reduce((s, o) => s + might(G, o, meAtt ? 'att' : 'def'), 0);
  const theirs = (meAtt ? enemyUnitsAt(G, bf, att) : sideUnitsAt(G, bf, att)).filter(o => !o.stun).reduce((s, o) => s + might(G, o, meAtt ? 'def' : 'att'), 0);
  return mine - theirs;
}
function botAction(G, pi) {
  if (G.win !== null) return null;
  if (G.pend && G.pend.pi === pi) {
    const P = G.pend, p = G.P[pi];
    if (P.kind === 'first') return { t: 'answer', first: true };
    if (P.kind === 'mull') return { t: 'answer', uids: p.hand.filter(u => C(G.O[u]).e >= 5).slice(0, 2) };
    if (P.kind === 'discard') return { t: 'answer', uids: botDiscard(G, pi, P.n) };
    if (P.kind === 'target') return { t: 'answer', auto: true };
    if (P.kind === 'bfpick') return { t: 'answer', choice: P.options[0] };
    if (P.kind === 'choice') return { t: 'answer', choice: botChoice(G, pi, P) };
    if (P.kind === 'equip') return { t: 'answer', uids: [P.cands.slice().sort((a, b) => unitValue(G, G.O[b]) - unitValue(G, G.O[a]))[0]] };
  }
  const win = window_(G, pi);
  if (!win) return null;
  const p = G.P[pi];
  const sources = () => p.hand.concat(p.champ && G.O[p.champ].zone === 'champ' ? [p.champ] : []);
  if (win === 'reaction' || win === 'action') {
    // reveal hidden cards that help, use good fast spells, otherwise pass
    for (const o of all(G, x => x.fd && x.ctl === pi && x.zone === 'bf')) {
      const opts = playOptions(G, pi, o.uid); const c = C(o);
      if (opts.length && (c.type === 'U' ? (G.sd && G.sd.bf === o.bf) : spellGood(G, pi, c))) return { t: 'play', uid: o.uid, ...opts[0] };
    }
    if (win === 'action' || (G.prio && G.chain.length && G.chain[G.chain.length - 1].ctl !== pi)) {
      const edge = combatEdge(G, pi);
      for (const u of sources()) {
        const c = C(G.O[u]); const opts = playOptions(G, pi, u);
        if (!opts.length) continue;
        if (c.type === 'S' && spellGood(G, pi, c) && (edge <= 0 || !G.sd || !(c.fx.play || []).every(x => x.op === 'might'))) return { t: 'play', uid: u, ...opts[0] };
        if (c.type === 'U' && c.kw.ambush && G.sd && G.sd.combat && edge <= 0) { const o2 = opts.find(x => x.dest === G.sd.bf); if (o2) return { t: 'play', uid: u, ...o2 }; }
      }
    }
    return { t: 'pass' };
  }
  // main phase
  G.botSteps = (G.botTurn === G.tn ? G.botSteps : 0) + 1; G.botTurn = G.tn;
  if (G.botSteps > 80) return { t: 'end' };
  const hand = sources().map(u => G.O[u]);
  // 1. units (biggest first)
  const units = hand.filter(o => C(o).type === 'U').sort((a, b) => C(b).e - C(a).e);
  for (const o of units) {
    const opts = playOptions(G, pi, o.uid); if (!opts.length) continue;
    const acc = opts.find(x => x.accel && x.dest === 'base');
    const plain = opts.find(x => !x.accel && x.dest === 'base') || opts.find(x => !x.accel);
    const pick = acc && countReady(G, pi) >= playCost(G, pi, o, true).e + 1 ? acc : plain || acc;
    if (pick) return { t: 'play', uid: o.uid, ...pick };
  }
  // 2. useful spells & gear
  for (const o of hand.filter(o => C(o).type === 'S').sort((a, b) => C(b).e - C(a).e)) {
    const opts = playOptions(G, pi, o.uid).filter(x => !x.hide); if (opts.length && spellGood(G, pi, C(o)) && C(o).fx.auto) return { t: 'play', uid: o.uid, ...opts[0] };
  }
  for (const o of hand.filter(o => C(o).type === 'G')) {
    const opts = playOptions(G, pi, o.uid).filter(x => !x.hide); if (opts.length && (C(o).fx.auto || C(o).fx.statics.length)) return { t: 'play', uid: o.uid, ...opts[0] };
  }
  // 3. abilities that make tokens / draw / buff
  for (const o of all(G, x => (x.zone === 'legend' || inPlay(x)) && x.ctl === pi)) {
    for (const i of abilityOptions(G, pi, o.uid)) {
      if (i === 'equip') continue;
      const a = C(o).fx.abilities[i];
      if (a.ops.length && !a.manual.length && a.ops.some(x => ['token', 'draw', 'buff', 'channel'].includes(x.op)) && !a.ops.some(x => x.op === 'add')) {
        if (a.ops.some(x => x.op === 'buff') && !all(G, u => inPlay(u) && isUnit(u) && u.ctl === pi && !u.buff).length) continue;
        return { t: 'ability', uid: o.uid, i };
      }
    }
  }
  // 4. hide a card if there is spare power
  // 5. moves
  const mv = botMove(G, pi);
  if (mv) return mv;
  return { t: 'end' };
}
function countReady(G, pi) { return G.P[pi].runes.filter(r => !r.exh).length; }
function botMove(G, pi) {
  const ready = baseUnits(G, pi).filter(o => !o.exh && moveOptions(G, pi, o.uid).length).sort((a, b) => might(G, b, 'att') - might(G, a, 'att'));
  const gankers = all(G, o => o.zone === 'bf' && o.ctl === pi && isUnit(o) && !o.exh && kwOf(G, o, 'ganking'));
  // enemy-held battlefields first (the leading enemy's first), then open ones; never a teammate's
  const key = i => { const c = G.bfs[i].ctrl; return c !== null && isEnemy(G, pi, c) ? -1 - teamScore(G, c) / 100 : 0; };
  const order = G.bfs.map((b, i) => i).sort((a, b) => key(a) - key(b));
  for (const i of order) {
    const b = G.bfs[i];
    if (allyBlocked(G, pi, i)) continue;
    if (b.ctrl === pi && !enemyUnitsAt(G, i, pi).length) continue;
    const D = enemyUnitsAt(G, i, pi);
    const pool = ready.concat(gankers.filter(o => o.bf !== i));
    if (!pool.length) continue;
    if (!D.length) {
      const small = pool.slice().sort((a, b) => might(G, a) - might(G, b))[0];
      const keep = D.length ? null : small;
      if (keep && keep.zone === 'base') return { t: 'move', uids: [keep.uid], dest: i };
      continue;
    }
    const dTot = D.filter(o => !o.stun).reduce((s, o) => s + might(G, o, 'def'), 0);
    const lethal = D.reduce((s, o) => s + Math.max(0, might(G, o, 'def') - o.dmg), 0);
    const grp = []; let aTot = 0;
    for (const o of pool.filter(x => x.zone === 'base')) { grp.push(o); aTot += might(G, o, 'att'); if (aTot > dTot && aTot >= lethal) break; }
    if (aTot > dTot && aTot >= lethal) return { t: 'move', uids: grp.map(o => o.uid), dest: i };
  }
  return null;
}
function botStep(G) {
  const a = actor(G);
  if (a < 0) return false;
  if (!G.bots[a]) return false;
  const x = botAction(G, a);
  if (!x) return false;
  let r = act(G, a, x.t === 'answer' ? Object.assign({}, x, { t: 'answer' }) : x);
  if (r.err) { r = act(G, a, G.pend ? { t: 'answer', auto: true, uids: [] } : (G.prio || G.sd) ? { t: 'pass' } : { t: 'end' }); if (r.err && G.pend) { G.q.shift(); G.pend = null; settle(G); } }
  return true;
}
function suggest(G, pi) { return botAction(G, pi); }
function view(G, pi) {
  // what player pi may see: hide opponent hand & deck order, face-down identities
  const V = JSON.parse(JSON.stringify(G));
  return V;
}
/* ------------------------------------------------------------ hidden information */
function redact(G, seat, logN) {
  const V = JSON.parse(JSON.stringify(G));
  for (const u in V.O) {
    const o = V.O[u];
    if (o.zone === 'deck' || (o.zone === 'hand' && o.own !== seat) || (o.fd && o.own !== seat)) o.c = HIDDEN;
  }
  for (const p of V.P) p.runeDeck = p.runeDeck.map(() => 0);
  if (V.pend && V.pend.pi !== seat) V.pend = { pi: V.pend.pi, kind: V.pend.kind, n: V.pend.n, cands: [], label: V.pend.label };
  if (logN) V.log = V.log.slice(-logN);
  delete V.rs;
  return V;
}
