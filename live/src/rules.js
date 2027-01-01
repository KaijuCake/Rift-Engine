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
const isUnit = o => (C(o).type === 'U' || !!o.oriU) && !o.fd; // round 26: Orianna, Lady of Clockwork makes a gear a unit
/* The objects that aren't in a deck, in creation order. Nothing on the board ever asks about cards still in a deck, and
   walking all 100+ objects for every lookup was most of the engine's time. The list is kept until a deck changes (its
   size, top or bottom card) or an object is created, so it can never go stale: a card enters or leaves a deck only by
   moving through that deck's list. */
let LV = null, LVk = null;
function live(G) {
  const P = G.P, n = P.length;
  if (LV !== null && LVk.O === G.O && LVk.nid === G.nid && LVk.k.length === 3 * n) {
    let ok = true; const k = LVk.k;
    for (let i = 0; i < n; i++) { const d = P[i].deck, L = d.length; if (k[3 * i] !== L || k[3 * i + 1] !== d[0] || k[3 * i + 2] !== d[L - 1]) { ok = false; break; } }
    if (ok) return LV;
  }
  const k = [], inDeck = new Set();
  for (let i = 0; i < n; i++) { const d = P[i].deck; k.push(d.length, d[0], d[d.length - 1]); for (const u of d) inDeck.add(u); }
  const out = []; for (const u in G.O) if (!inDeck.has(u)) out.push(G.O[u]);
  LV = out; LVk = { O: G.O, nid: G.nid, k }; return out;
}
const all = (G, f) => live(G).filter(f);
const unitsAt = (G, bf, pi) => all(G, o => o.zone === 'bf' && o.bf === bf && isUnit(o) && (pi === undefined || o.ctl === pi));
/* units at a battlefield controlled by pi's enemies / by pi or pi's teammates */
const enemyUnitsAt = (G, bf, pi) => unitsAt(G, bf).filter(o => isEnemy(G, pi, o.ctl));
const sideUnitsAt = (G, bf, pi) => unitsAt(G, bf).filter(o => isFriend(G, pi, o.ctl));
/* 2v2: a seat may not move or deploy onto a battlefield its teammate controls or occupies */
const allyBlocked = (G, pi, bf) => allies(G, pi).some(a => G.bfs[bf].ctrl === a || unitsAt(G, bf, a).length > 0);
const baseUnits = (G, pi) => all(G, o => o.zone === 'base' && isUnit(o) && o.ctl === pi);
function log(G, t, pi, note) { G.log.push(Object.assign({ t, pi: pi === undefined ? -1 : pi, n: G.tn }, note ? { note: 1 } : {})); if (G.log.length > 400) G.log.splice(0, 100);
  // Dec 31: while a chain resolves, each line also goes under the item that caused it, for the "what happened, in order" recap
  const R = G.cRec, st = R && R.steps[R.steps.length - 1]; if (R && R.skip) { R.skip = 0; return; } if (st && st.lines.length < 8 && !note) st.lines.push({ t, pi: pi === undefined ? -1 : pi }); }
function recStep(G, t, by) { const R = G.cRec || (G.cRec = { id: (G.recN = (G.recN || 0) + 1), tn: G.tn, steps: [] }); if (R.steps.length < 16) R.steps.push({ t, by, lines: [] }); R.skip = 1; } // the step's own "resolves" line isn't repeated under it
function nm(o) { return o.fd ? 'a face-down card' : C(o).name.split(',')[0]; }

function mkObj(G, c, own, zone) {
  const uid = 'o' + (G.nid++);
  G.O[uid] = { uid, c, own, ctl: own, zone, bf: -1, exh: false, dmg: 0, buff: 0, tmp: 0, stun: false, grant: {}, tok: false, fd: false, att: null, moved: false, eq: 0 };
  return G.O[uid];
}
/* tokens: unit tokens (Recruit, Mech, Sprite, Bird, Sand Soldier, Tentacle, Shadow Clone, Reflection) and gear tokens
   (Gold, Bomb). Statics that change them: Heimerdinger (a 3-might Mech instead), Zilean (one more, once a turn),
   Renata Glasc and "Your units enter ready" (ready), Bushwhack (this turn), Lillia (+1 might per token played),
   Azir ([Weaponmaster] Sand Soldiers get its equip as they're played). Returns the new objects. */
function makeUnitTokens(G, pi, spec) {
  let name = spec.name, n = spec.n || 1, m = spec.m, kw = spec.kw || null;
  const here = spec.here >= 0 ? spec.here : -1, srcs = friendlySrcs(G, pi);
  const atBf = k => srcs.filter(x => x.zone === 'bf' && isUnit(x) && C(x).fx.statics.some(s => s.k === k));
  const hm = atBf('tokMech');
  if (hm.length && !(name === 'Mech' && m >= 3) && (m === undefined || m < 3)) { log(G, `${nm(hm[0])}: a 3-might Mech is played instead of the ${name}.`, pi); name = 'Mech'; m = 3; kw = null; }
  const zl = atBf('tokDouble');
  if (zl.length && G.P[pi].tokDbl !== G.tn) { G.P[pi].tokDbl = G.tn; n += 1; log(G, `${nm(zl[0])}: ${G.names[pi]} plays an extra copy.`, pi); }
  let ti = findToken(name); if (ti < 0) { ti = findToken('Recruit'); }
  const ready = !!spec.ready || G.P[pi].allReady === G.tn || srcs.some(x => C(x).fx.statics.some(s => s.k === 'tokReady' || s.k === 'enterReady' || (s.k === 'enterReadyBf' && here >= 0)));
  const made = [];
  for (let k = 0; k < n; k++) {
    const o = mkObj(G, ti, pi, here >= 0 ? 'bf' : 'base'); o.bf = here; o.tok = true; o.exh = !ready;
    if (m !== undefined && m !== null && m !== CARDS[ti].m) o.mb = m;
    if (kw) { o.tkw = { [kw]: 1 }; if (kw === 'temporary') o.temp = true; }
    if (spec.temp) o.temp = true;
    made.push(o);
  }
  const mm = m !== undefined && m !== null ? m : CARDS[ti].m;
  log(G, `${spec.sn ? spec.sn + ': ' : ''}${G.names[pi]} plays ${n} ${mm}-might ${name} token${n > 1 ? 's' : ''}${ready ? ' (ready)' : ''} to ${here >= 0 ? CARDS[G.bfs[here].c].name : 'base'}.`, pi);
  for (const x of srcs) if (isUnit(x)) for (const s of C(x).fx.statics) if (s.k === 'tokPlayM') { x.tmp += s.n * made.length; log(G, `${nm(x)} gets +${s.n * made.length} might this turn.`, pi); }
  for (const o of made) if (kwOf(G, o, 'weaponmaster')) queueOps(G, [{ op: 'moveEq', from: 'any', to: 'self', may: true, wm: true }], o, pi);
  // tokens played to a battlefield with enemy units there start a showdown once the current effects finish
  if (here >= 0 && !G.sd && G.phase === 'main' && enemyUnitsAt(G, here, pi).length) G.sdQ = { bf: here, att: pi };
  G.lastTok = made.map(o => o.uid);
  return made;
}
function makeGearTokens(G, pi, name, n, ready, here, sn) {
  const ti = findToken(name); if (ti < 0) return [];
  const at = here >= 0 ? here : -1, made = [];
  for (let k = 0; k < n; k++) { const o = mkObj(G, ti, pi, at >= 0 ? 'bf' : 'base'); o.bf = at; o.tok = true; o.exh = !ready; made.push(o); }
  log(G, `${sn ? sn + ': ' : ''}${G.names[pi]} plays ${n} ${name} gear token${n > 1 ? 's' : ''}${at >= 0 ? ' to ' + CARDS[G.bfs[at].c].name : ready ? '' : ' (exhausted)'}.`, pi);
  return made;
}
/* battlefields a gear token with [Deploy] can be played to: ones you control or nobody controls */
function deployBfs(G, pi) { return G.bfs.map((b, i) => i).filter(i => G.bfs[i].ctrl === pi || (G.bfs[i].ctrl === null && !allyBlocked(G, pi, i))); }
function resetObj(o) { if (o.origC !== undefined) { o.c = o.origC; o.origC = undefined; o.specG = undefined; } Object.assign(o, { oriU: false, zdB: undefined, nkTok: undefined, emp: false, eq: 0, eqB: undefined, by: undefined, bf: -1, exh: false, dmg: 0, buff: 0, tmp: 0, stun: false, grant: {}, fd: false, att: null, rivenReforged: undefined, moved: false, ctl: o.own, mb: undefined, so: undefined, tkw: undefined, flour: undefined, noMoveTn: undefined, dblTn: undefined, grimTn: undefined, shroudTn: undefined, mvTn: undefined, mvN: 0, decTn: undefined, swTn: undefined, banTn: undefined, guilTn: undefined, hurtTn: undefined }); }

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
    pend: null, q: [], log: [], win: null, winTeam: null, names, bots, first: -1, auto: Array(n).fill(true), autoHold: (opts && opts.autoHold) || false, noResp: null,
    n, format, teams, target: Math.max(4, Math.min(20, +opts.target || (format === '2v2' ? 11 : WIN))), teamPts: Array(format === '2v2' ? 2 : n).fill(0) };
  for (let pi = 0; pi < n; pi++) {
    const d = decks[pi];
    const p = { pts: 0, deck: [], runeDeck: [], runes: [], hand: [], trash: [], pool: { e: 0, p: {}, any: 0, lim: [] }, xp: 0, played: 0, scored: [], started: false, legend: null, champ: null, mullDone: false };
    G.P.push(p);
    if (d.legend >= 0) { const L = mkObj(G, d.legend, pi, 'legend'); p.legend = L.uid; }
    p.neekoL = neekoLegends(d); p.xLeg = []; // round 28: Neeko, Blending In's registered legends
    if (d.champ >= 0) { const ch = mkObj(G, d.champ, pi, 'champ'); p.champ = ch.uid; }
    // shuffle the card list before creating objects, so object ids carry no information about the hidden deck order
    for (const c of shuffle(G, d.main.slice())) p.deck.push(mkObj(G, c, pi, 'deck').uid);
    const runes = d.runes.length ? d.runes.slice() : [];
    while (runes.length < 12) { const L = CARDS[d.legend]; const dn = L ? L.dom[runes.length % L.dom.length] : 'Fury'; runes.push(CARDS.find(c => c.type === 'R' && c.dom[0] === dn).i); }
    p.runeDeck = shuffle(G, runes.slice(0, 12));
  }
  G.usedBfs = Array.isArray(opts.usedBfs) ? opts.usedBfs.map(l => Array.isArray(l) ? l.slice() : []) : null;
  // every seat puts one of its battlefields into play at random (in War / 2v2 the first player's is removed in setFirst)
  for (let pi = 0; pi < n; pi++) {
    const pool = freshBfs(G, pi, decks[pi].bfs.length ? decks[pi].bfs : CARDS.filter(c => c.type === 'B' && c.sup !== 'Token').map(c => c.i));
    let c = pool[Math.floor(rnd(G) * pool.length)];
    for (let k = 0; k < 20 && G.bfs.some(b => b.c === c); k++) c = pool[Math.floor(rnd(G) * pool.length)];
    G.bfs.push({ c, owner: pi, ctrl: null });
  }
  G.firstOpt = opts.first >= 0 ? opts.first : -1;
  G.chooserOpt = opts.chooser >= 0 ? opts.chooser : -1;
  // optional: each player picks which of their deck's battlefields to use, in seat order (bots pick at random)
  if (opts.pickBfs) {
    G.bfChoices = decks.map((d, pi) => freshBfs(G, pi, Array.from(new Set(d.bfs)).filter(c => CARDS[c] && CARDS[c].type === 'B')));
    G.bfPicked = G.bfs.map(() => false);
    if (nextBfPick(G, -1)) return G;
  }
  return beginRoll(G);
}
/* best of 3: a player can't use a battlefield again that they used in an earlier game of the match (by name, so another
   printing of the same battlefield counts too). If every one of theirs was used, the whole list comes back. */
function freshBfs(G, pi, list) {
  const used = new Set(((G.usedBfs || [])[pi] || []).map(x => typeof x === 'number' ? (CARDS[x] && CARDS[x].name) : x).filter(Boolean));
  if (!used.size) return list;
  const left = list.filter(c => CARDS[c] && !used.has(CARDS[c].name));
  return left.length ? left : list;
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
const GEAR_KW = ['tank', 'ganking', 'assault', 'shield', 'deflect', 'backline'];
/* [Shield] and [Assault] are cumulative: every instance a unit has adds up (Shield 2 from a spell on a unit with
   Shield 3 is Shield 5). Other keywords are on or off, or take the biggest value. */
const STACK_KW = ['shield', 'assault'];
function kwSum(G, o, k) {
  const c = C(o), num = x => (typeof x === 'number' ? x : x ? 1 : 0), unitIn = G && G.O && isUnit(o) && inPlay(o);
  let v = 0;
  if (o.grant && o.grant[k]) v += num(o.grant[k]);
  if (o.tkw && o.tkw[k]) v += num(o.tkw[k]);
  if (unitIn) for (const x of friendlySrcs(G, o.ctl)) for (const s of C(x).fx.statics) {
    if (s.k === 'tagKw' && s.kw === k && hasTag(G, o, s.tag)) v += 1;
    if (s.k === 'hereKw' && s.kw === k && o.zone === 'bf' && x.zone === 'bf' && x.bf === o.bf && (s.eqHere ? !!x.att : !x.att) && !(s.other && x.uid === o.uid)) v += s.n;
    if (s.k === 'allKw' && s.kw === k && !(s.other && x.uid === o.uid)) v += s.n;
    if (s.k === 'buffedKw' && s.kw === k && o.buff) v += s.n;
  }
  if (G && G.bfs && o.zone === 'bf') for (const s of bfStat(G, o.bf, 'bfKw')) if (s.kw === k && (!s.f || (s.f === 'temporary' && (c.kw.temporary || o.temp)))) v += 1;
  // the card's own keyword; a conditional "I have [X]" only counts while its condition holds
  const cond = G && G.P && c.fx.statics.filter(s => s.k === 'selfKw' && s.kws.includes(k));
  let own = 0;
  if (cond && cond.length) { if (unitIn && cond.some(s => selfWhen(G, o, s.when))) own = num(c.kw[k]) || 1; }
  else own = num(c.kw[k]);
  v += own * (1 + (unitIn ? svN(G, o) : 0)); // round 28: Svellsongur copies the printed keyword
  if (G && G.P && c.fx.statics.some(s => s.k === 'spentPBoost' && s.kw === k && spentP(G, o.ctl) >= s.n)) v += 1;
  if (k === 'assault' && o.ksTn !== undefined && G && o.ksTn === G.tn) v += kwSum(G, o, 'shield');
  if (k === 'assault' && unitIn && friendlySrcs(G, o.ctl).some(x => C(x).fx.statics.some(s => s.k === 'eqAssault'))) v += live(G).filter(x => x.att === o.uid && isEquip(x)).length;
  if (k === 'shield' && o.zone === 'bf' && G && G.bfs) for (const s of c.fx.statics) if (s.k === 'pairShield' && unitsAt(G, o.bf, o.ctl).filter(u => u.uid !== o.uid).length === 1) v += s.n;
  if (k === 'assault' && G && G.O && inPlay(o)) for (const s of c.fx.statics) if (s.k === 'assaultPer') v += s.per === 'gear' ? all(G, x => inPlay(x) && !x.fd && x.ctl === o.ctl && C(x).type === 'G').length : o.zone === 'bf' ? all(G, x => inPlay(x) && isUnit(x) && x.zone === 'bf' && x.bf === o.bf && isEnemy(G, x.ctl, o.ctl)).length : 0;
  if (o.emp && c.fx.empKw && c.fx.empKw[k]) v += num(c.fx.empKw[k]);
  if (k === 'deflect' && o.emp && (o.empN || 1) >= 3 && isKayle(o)) v += 3;
  if (c.type === 'U' && G && G.O) for (const x of live(G)) { if (x.att === o.uid) v += num(C(x).kw[k]) + num((C(x).eqKw || {})[k]); }
  return v;
}
/* round 28: [Deflect] instances from different sources add up (riftjudge #4629, verified); several copies of the same
   aura (two Spirit's Refuge) still give one */
function deflectOf(G, o) {
  const c = C(o), num = x => (typeof x === 'number' ? x : x ? 1 : 0), unitIn = G && G.O && isUnit(o) && inPlay(o);
  if (G && G.bfs && o.zone === 'bf' && bfStat(G, o.bf, 'noDeflectHere').length) return 0; // Heisho, Shell of the World
  let v = 0; const seen = new Set(), once = (x, tag) => { const key = C(x).name + '|' + tag; if (seen.has(key)) return false; seen.add(key); return true; };
  if (o.grant && o.grant.deflect) v += num(o.grant.deflect);
  if (o.tkw && o.tkw.deflect) v += num(o.tkw.deflect);
  if (c.type === 'G' && G && G.O && inPlay(o) && !o.fd) for (const x of friendlySrcs(G, o.ctl)) if (C(x).fx.statics.some(s => s.k === 'gearDeflect') && once(x, 'gear')) v += 1; // Watchful Curator
  if (unitIn) for (const x of friendlySrcs(G, o.ctl)) for (const s of C(x).fx.statics) {
    if (s.kw !== 'deflect') continue;
    if (s.k === 'tagKw' && hasTag(G, o, s.tag) && once(x, 'tag')) v += 1;
    if (s.k === 'hereKw' && o.zone === 'bf' && x.zone === 'bf' && x.bf === o.bf && (s.eqHere ? !!x.att : !x.att) && !(s.other && x.uid === o.uid) && once(x, 'here')) v += s.n;
    if (s.k === 'allKw' && !(s.other && x.uid === o.uid) && once(x, 'all')) v += s.n;
    if (s.k === 'buffedKw' && o.buff && once(x, 'buffed')) v += s.n;
  }
  if (G && G.bfs && o.zone === 'bf') for (const s of bfStat(G, o.bf, 'bfKw')) if (s.kw === 'deflect' && (!s.f || (s.f === 'temporary' && (c.kw.temporary || o.temp)))) { v += 1; break; }
  const cond = G && G.P && c.fx.statics.filter(s => s.k === 'selfKw' && s.kws.includes('deflect'));
  let own = 0;
  if (cond && cond.length) { if (unitIn && cond.some(s => selfWhen(G, o, s.when))) own = num(c.kw.deflect) || 1; }
  else own = num(c.kw.deflect);
  v += own * (1 + (unitIn ? svN(G, o) : 0)); // Svellsongur's copy is another instance
  if (G && G.P && c.fx.statics.some(s => s.k === 'spentPBoost' && s.kw === 'deflect' && spentP(G, o.ctl) >= s.n)) v += 1;
  if (o.emp && c.fx.empKw && c.fx.empKw.deflect) v += num(c.fx.empKw.deflect);
  if (c.type === 'U' && G && G.O) for (const x of live(G)) { if (x.att === o.uid) v += num(C(x).kw.deflect) + num((C(x).eqKw || {}).deflect); }
  if (o.emp && (o.empN || 1) >= 3 && isKayle(o)) v = Math.max(3, v); // Kayle, at 3 Empowers
  return v;
}
function kwOf(G, o, k) {
  if (k === 'deflect') return deflectOf(G, o);
  if (STACK_KW.includes(k)) return kwSum(G, o, k);
  const c = C(o);
  if (k === 'temporary' && o.att && c.name === 'Spinning Axe') return 0;
  // round 9: Watchful Curator ("Your gear have [Deflect].")
  if (k === 'deflect' && G && G.bfs && o.zone === 'bf' && bfStat(G, o.bf, 'noDeflectHere').length) return 0; // round 13: Heisho, Shell of the World
  if (k === 'deflect' && c.type === 'G' && G && G.O && inPlay(o) && !o.fd && friendlySrcs(G, o.ctl).some(x => C(x).fx.statics.some(s => s.k === 'gearDeflect'))) return Math.max(1, c.kw.deflect || 0);
  if (o.grant && o.grant[k]) return o.grant[k];
  if (o.tkw && o.tkw[k]) return o.tkw[k];
  if (G && G.O && isUnit(o) && inPlay(o)) for (const x of friendlySrcs(G, o.ctl)) for (const s of C(x).fx.statics) {
    if (k === 'tank' && s.k === 'tokTank' && o.tok) return 1;
    if (s.k === 'tagKw' && s.kw === k && hasTag(G, o, s.tag)) return 1;
  }
  if (G && G.bfs && o.zone === 'bf') for (const s of bfStat(G, o.bf, 'bfKw')) if (s.kw === k && (!s.f || (s.f === 'temporary' && (c.kw.temporary || o.temp)))) return 1;
  if (k === 'backline' && c.fx.statics.some(s => s.k === 'backline')) return 1;
  // round 6: "While I'm buffed, I have [Ganking]" (Bilgewater Bully), Raging Soul, Fiora Victorious, Mosstomper ...
  if (G && G.P && isUnit(o) && inPlay(o)) for (const s of c.fx.statics) if (s.k === 'selfKw' && s.kws.includes(k) && selfWhen(G, o, s.when)) return 1;
  // Hunting Blind / Portable Portal: "Friendly units here have ..."; Spirit's Refuge: "Friendly buffed units have [Deflect]"
  if (G && G.O && isUnit(o) && inPlay(o)) { let a = 0; for (const x of friendlySrcs(G, o.ctl)) for (const s of C(x).fx.statics) {
    if (s.k === 'hereKw' && s.kw === k && o.zone === 'bf' && x.zone === 'bf' && x.bf === o.bf && (s.eqHere ? !!x.att : !x.att) && !(s.other && x.uid === o.uid)) a = Math.max(a, s.n);
    if (s.k === 'allKw' && s.kw === k && !(s.other && x.uid === o.uid)) a = Math.max(a, s.n); // Petricite Monument, Gemcraft Seer
    if (s.k === 'buffedKw' && s.kw === k && o.buff) a = Math.max(a, s.n);
  } if (a) { if (k === 'shield') { const own = c.kw[k] || 0; return (typeof own === 'number' ? own : 0) + a; } return a; } }
  // Sivir, Mercenary: "If you've spent at least {A}{A} this turn, I have ... [Ganking]."
  if (G && G.P && c.fx.statics.some(s => s.k === 'spentPBoost' && s.kw === k && spentP(G, o.ctl) >= s.n)) return 1;
  // a conditional "I have [X]" (round 6) puts X in the card's keyword list; it only counts while its condition holds
  const offKw = G && G.P && c.fx.statics.some(s => s.k === 'selfKw' && s.kws.includes(k));
  let v = offKw ? 0 : c.kw[k] || 0;
  if (k === 'assault' && o.ksTn !== undefined && G && o.ksTn === G.tn) { const t = o.ksTn; o.ksTn = undefined; v += kwOf(G, o, 'shield'); o.ksTn = t; }
  // Lucian, Purifier: "Your Equipment each give [Assault]."
  if (k === 'assault' && G && G.O && isUnit(o) && inPlay(o) && friendlySrcs(G, o.ctl).some(x => C(x).fx.statics.some(s => s.k === 'eqAssault'))) v += live(G).filter(x => x.att === o.uid && isEquip(x)).length;
  // Disciple of Shen: [Shield N] while at a battlefield with exactly one other unit its controller controls
  if (k === 'shield' && o.zone === 'bf' && G && G.bfs) for (const s of c.fx.statics) if (s.k === 'pairShield' && unitsAt(G, o.bf, o.ctl).filter(u => u.uid !== o.uid).length === 1) v += s.n;
  // Ancient Warmonger / Repair Specialist: "I have [Assault] equal to ..."
  if (k === 'assault' && G && G.O && inPlay(o)) for (const s of c.fx.statics) if (s.k === 'assaultPer') v = (typeof v === 'number' ? v : 0) + (s.per === 'gear' ? all(G, x => inPlay(x) && !x.fd && x.ctl === o.ctl && C(x).type === 'G').length : o.zone === 'bf' ? all(G, x => inPlay(x) && isUnit(x) && x.zone === 'bf' && x.bf === o.bf && isEnemy(G, x.ctl, o.ctl)).length : 0);
  if (o.emp && c.fx.empKw && c.fx.empKw[k]) v = Math.max(c.fx.empKw[k], v);
  if (o.emp && (o.empN || 1) >= 3 && isKayle(o)) { if (k === 'ganking') v = true; if (k === 'deflect') v = Math.max(3, typeof v === 'number' ? v : 0); }
  // equipment's own keywords ([Tank], [Ganking], [Assault] ...) belong to the unit it is attached to
  if (c.type === 'U' && GEAR_KW.includes(k) && G && G.O) for (const x of live(G)) { if (x.att === o.uid) { const gk = C(x).kw[k] || (C(x).eqKw || {})[k] || 0; v = typeof gk === 'number' && typeof v === 'number' ? v + gk : (v || gk); } }
  return v;
}
function isKayle(o) { return C(o).fx.statics.some(s => s.k === 'kayle'); }
/* a unit is alone when no other friendly unit is at its location */
function aloneAt(G, o) {
  return !all(G, x => x.uid !== o.uid && inPlay(x) && isUnit(x) && x.zone === o.zone && (o.zone === 'bf' ? x.bf === o.bf : true) && isFriend(G, x.ctl, o.ctl)).length;
}
/* round 6: conditions on "While I'm ... / If ..., I have ..." statics */
function selfWhen(G, o, w) {
  const p = G.P[o.ctl];
  if (w === 'always') return true;
  if (w === 'discarded') return p.discTn === G.tn;
  if (w === 'buffed') return !!o.buff;
  if (w === 'runes8') return p.runes.length >= 8;
  if (w === 'lv3') return (p.xp || 0) >= 3;
  if (w === 'lv6') return (p.xp || 0) >= 6;
  if (w === 'otherHere') return all(G, x => inPlay(x) && isUnit(x) && !x.fd && x.uid !== o.uid && x.ctl === o.ctl && x.zone === o.zone && (o.zone !== 'bf' || x.bf === o.bf)).length > 0;
  if (w === 'spell4') return p.spell4Tn === G.tn;
  if (w === 'xpTurn') return (p.xp || 0) > (p.xpAt === undefined ? p.xp || 0 : p.xpAt);
  if (w === 'mighty') { if (o._sw) return false; o._sw = true; try { return might(G, o) >= 5; } finally { o._sw = false; } }
  if (w === 'others2Here') return o.zone === 'bf' && all(G, x => inPlay(x) && !x.fd && !x.att && x.ctl === o.ctl && x.uid !== o.uid && x.zone === 'bf' && x.bf === o.bf && (isUnit(x) || C(x).type === 'G')).length >= 2;
  // round 9: Crimson Pigeons ("while I'm attacking with another unit")
  if (w === 'attackPair') { const k = G.sd || G.cmb; return !!(k && o.zone === 'bf' && o.bf === k.bf && isFriend(G, o.ctl, k.att) && all(G, x => inPlay(x) && isUnit(x) && !x.fd && x.uid !== o.uid && x.zone === 'bf' && x.bf === o.bf && isFriend(G, x.ctl, k.att)).length); }
  if (w === 'deployHere') return o.zone === 'bf' && all(G, x => inPlay(x) && !x.fd && x.ctl === o.ctl && x.zone === 'bf' && x.bf === o.bf && C(x).type === 'G' && C(x).kw.deploy).length > 0;
  return false;
}
function might(G, o, role) {
  if (!isUnit(o)) return 0;
  const c = C(o), p = G.P[o.ctl];
  const copies = svN(G, o), selfStats = printedStatics(G, o, copies);
  let m = (o.mb !== undefined ? o.mb : c.type !== 'U' && o.oriU ? (c.e || 0) : c.m) + (o.buff ? (c.fx.statics.some(s => s.k === 'anyBuffs') ? o.buff : 1) + (G && G.P && G.P[o.ctl] && G.P[o.ctl].buffPlusTn === G.tn ? 1 : 0) : 0) + o.eq;
  // Brutalizer: the unit it was attached to this turn has +2 Might on top of the Equipment's +1
  if (o.eq) m += 2 * brutal(G, o);
  if (o.eq) m += eqMight(G, o); // Soul Sword, Hand Hammer
  if (o.eq && c.fx.statics.some(s => s.k === 'eqDouble')) m += o.eq; // round 13: Gearhead
  for (const s of selfStats) if (s.k === 'level' && p.xp >= s.lv) m += s.n;
  if (o.emp && c.fx.empM) m += c.fx.empM * (1 + copies);
  if (o.emp && isKayle(o)) m += 2 * (o.empN || 1); // round 22: Kayle, Justified
  const srcs = friendlySrcs(G, o.ctl);
  for (const x of srcs) for (const s of C(x).fx.statics) {
    if (s.k === 'allM') m += s.empN && x.emp ? s.empN : s.n;
    else if (s.k === 'lvAllM' && p.xp >= s.lv) m += s.n; // Master Yi, Wuju Master
    else if (s.k === 'tokM' && o.tok) m += s.n;
    else if (s.k === 'tagM' && hasTag(G, o, s.tag)) m += s.n;
    else if (s.k === 'empAllEmpM' && x.emp && o.emp) m += s.n;
    else if (s.k === 'otherM' && x.uid !== o.uid) m += s.n;
    else if (s.k === 'hereM' && x.uid !== o.uid && x.zone === o.zone && x.bf === o.bf) m += s.n;
    else if (s.k === 'buffedHereOtherM' && x.uid !== o.uid && o.buff && o.zone === 'bf' && x.zone === 'bf' && x.bf === o.bf) m += s.n; // Lee Sin, Centered
    else if (role === 'att' && s.k === 'hereAssault' && x.uid !== o.uid && o.zone === 'bf' && x.zone === 'bf' && x.bf === o.bf) m += 1;
    else if (role === 'def' && s.k === 'hereShield' && x.uid !== o.uid && o.zone === 'bf' && x.zone === 'bf' && x.bf === o.bf) m += 1;
  }
  // Illaoi: +1 for each token unit you control; Seraphine: +1 for each other exhausted unit you control
  for (const s of selfStats) {
    if (s.k === 'ptsM') m += p.pts || 0; // Draven, Showboat
    if (s.k === 'selfM' && selfWhen(G, o, s.when)) m += s.n; // round 6: Wizened Elder, Master Yi Meditative, Mosstomper ...
    if (s.k === 'trashM') m += p.trash.length; // Dr. Mundo, Expert
    if (s.k === 'perGearM') m += s.n * all(G, x => inPlay(x) && !x.fd && x.ctl === o.ctl && C(x).type === 'G').length; // Ornn, Forge God
    if (s.k === 'tempHereM' && o.zone === 'bf') m += s.n * all(G, x => inPlay(x) && isUnit(x) && x.ctl === o.ctl && x.zone === 'bf' && x.bf === o.bf && (C(x).kw.temporary || x.temp)).length; // Petal Pixie
    if (s.k === 'nameHereM') m += s.n * all(G, x => inPlay(x) && isUnit(x) && !x.fd && x.uid !== o.uid && x.ctl === o.ctl && C(x).name === c.name && x.zone === o.zone && (o.zone !== 'bf' || x.bf === o.bf)).length; // Spiderling
    if (s.k === 'buffedHereM') m += s.n * all(G, x => inPlay(x) && isUnit(x) && x.buff && x.ctl === o.ctl && x.zone === o.zone && (o.zone !== 'bf' || x.bf === o.bf)).length; // Sett, Kingpin
    if (s.k === 'spentPBoost' && spentP(G, o.ctl) >= s.n) m += s.m; // Sivir, Mercenary
    if (s.k === 'perTokM') m += s.n * all(G, x => inPlay(x) && isUnit(x) && x.tok && x.ctl === o.ctl).length;
    if (s.k === 'perExhM') m += s.n * all(G, x => inPlay(x) && isUnit(x) && x.exh && x.uid !== o.uid && x.ctl === o.ctl).length;
  }
  // Kennen: "While there's a stunned enemy unit here, I have +2"
  for (const s of selfStats) if (s.k === 'stunHereSelfM' && all(G, x => inPlay(x) && isUnit(x) && x.stun && isEnemy(G, x.ctl, o.ctl) && x.zone === o.zone && (o.zone === 'bf' ? x.bf === o.bf : x.ctl === o.ctl)).length) m += s.n;
  // battlefield might (Trifarian War Camp, Packed Amphitheater, Kinkou Temple, Brush)
  if (o.zone === 'bf') for (const s of bfStat(G, o.bf, 'bfM')) {
    if (!s.f || (s.f === 'champion' && c.sup === 'Champion') || (s.f === 'tank' && kwOf(G, o, 'tank')) || (s.f === 'tags' && ((c.tags || []).some(t => ['Bird', 'Cat', 'Dog', 'Poro'].includes(t)) || /^Ivern/.test(c.name)))) m += s.n;
  }
  // attacking or defending alone: Wielder of Water, Master Yi (legend), Forbidding Waste (battlefield)
  if (role && o.zone === 'bf' && aloneAt(G, o)) {
    for (const s of selfStats) if (s.k === 'aloneSelfM') m += s.n;
    if (role === 'def') {
      for (const x of srcs) for (const s of C(x).fx.statics) if (s.k === 'defAloneM') m += s.n;
      const bc = G.bfs[o.bf] && CARDS[G.bfs[o.bf].c];
      if (bc) for (const s of bc.fx.statics) if (s.k === 'bfDefAloneM') m += s.n;
    }
  }
  if (role === 'att') m += kwOf(G, o, 'assault');
  if (role === 'def') m += kwOf(G, o, 'shield');
  const base = m;
  m += o.tmp;
  if (o.tmp < 0 && base >= 1) m = Math.max(1, m);
  // Leona, Zealot: "Stunned enemy units here have -8, to a minimum of 1"
  if (o.stun && o.zone === 'bf') for (const x of all(G, x => inPlay(x) && !x.fd && x.zone === 'bf' && x.bf === o.bf && isEnemy(G, x.ctl, o.ctl))) for (const s of C(x).fx.statics) if (s.k === 'stunnedEnemyHereM' && m > 1) m = Math.max(1, m - s.n);
  // Fiora, Peerless: "When I attack or defend one on one, double my Might this combat."
  if (role && o.zone === 'bf' && c.fx.statics.some(s => s.k === 'duelDouble') && aloneAt(G, o) && all(G, x => inPlay(x) && isUnit(x) && x.zone === 'bf' && x.bf === o.bf && isEnemy(G, x.ctl, o.ctl)).length === 1) m *= 2 ** (1 + copies);
  return Math.max(0, m);
}

/* ------------------------------------------------------------ resources */
function zpiCheck(G, pi) { const p = G.P[pi]; if (p.hand.length < 9) return; const z = all(G, x => inPlay(x) && !x.fd && x.ctl === pi && C(x).fx.statics.some(st => st.k === 'zpi'))[0]; if (!z) return;
  log(G, `Zero Point Inflection: ${G.names[pi]} draws with 9 or more cards in hand, discards their hand and an opponent scores 1.`, pi); for (const u of p.hand.slice()) discardCard(G, pi, u); die(G, z); G.q.push({ op: 'pickPlayer', sub: 'score', opp: true, src: null, ctl: pi, here: -1, via: 'Zero Point Inflection' }); }
function draw(G, pi, n, silent) {
  const p = G.P[pi]; const zp = n > 0 && p.hand.length >= 9;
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
    const u = p.deck.shift();
    for (const viewer of G.P) {
      const shown = viewer.revealedHands?.[pi];
      if (shown) delete shown[u];
    }
    G.O[u].zone = 'hand'; p.hand.push(u);
    // round 9: Frigid Jewel ("When you draw your second card each turn, give a friendly unit +2 {M} this turn.")
    if (!p.drN || p.drN.tn !== G.tn) p.drN = { tn: G.tn, n: 0 };
    if (++p.drN.n === 2 && G.O) for (const x of all(G, y => inPlay(y) && !y.fd && y.ctl === pi && C(y).fx.statics.some(st => st.k === 'draw2Might'))) { log(G, `${nm(x)}: ${G.names[pi]} drew a second card this turn.`, pi); G.q.push({ op: 'might', n: 2, t: TG('friend', ['U']), src: x.uid, ctl: pi, here: -1, label: `${nm(x)}: give a friendly unit +2 might this turn` }); }
  }
  if (!silent) log(G, `${G.names[pi]} draws ${n}.`, pi);
  if (zp && G.O) zpiCheck(G, pi); // round 17: Zero Point Inflection
}
/* burn out: the leading opponent scores (ties -> the earliest opponent in turn order after pi) */
function burnTarget(G, pi) {
  let best = -1;
  for (const q of opponents(G, pi)) if (best < 0 || teamScore(G, q) > teamScore(G, best)) best = q;
  return best;
}
function channel(G, pi, n, exh, noPlus) {
  const p = G.P[pi]; let got = 0;
  for (let k = 0; k < n && p.runeDeck.length; k++) { p.runes.push({ c: p.runeDeck.shift(), exh: !!exh }); got++; }
  // round 9: Seraphic Wyvern ("If you would channel runes, channel that many runes plus 1 exhausted rune instead.")
  if (got && !noPlus && G.O) for (const x of friendlySrcs(G, pi)) if (x.ctl === pi && isUnit(x) && C(x).fx.statics.some(s => s.k === 'channelPlus') && p.runeDeck.length) { p.runes.push({ c: p.runeDeck.shift(), exh: true }); got++; log(G, `${nm(x)}: ${G.names[pi]} channels 1 more rune exhausted.`, pi); }
  return got;
}
function poolAdd(G, pi, cost, lim) {
  const pool = G.P[pi].pool;
  // restricted resources ("Use only to play spells", "Spend this Power only to play units or gear") sit apart and
  // are only spent on what they're for
  if (lim) { (pool.lim = pool.lim || []).push({ e: cost.e || 0, any: cost.any || 0, p: Object.assign({}, cost.p), for: lim }); return; }
  pool.e += cost.e; pool.any += cost.any;
  for (const d in cost.p) pool.p[d] = (pool.p[d] || 0) + cost.p[d];
}
const LIM_TEXT = { spell: 'spells only', gear: 'gear only', unitgear: 'units or gear only', unit: 'units only' };
/* can restricted pool resources pay this cost? cost.kind is the type of card being played, cost.abil the type of card
   whose ability is being used */
function limOk(l, cost) {
  const k = cost.abil ? null : cost.kind, a = cost.abil || null;
  if (l.for === 'spell') return k === 'S';
  if (l.for === 'gear') return k === 'G' || a === 'G';
  if (l.for === 'unitgear') return k === 'U' || k === 'G';
  if (l.for === 'unit') return k === 'U' || a === 'U';
  return false;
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
    runeRecycled(G, pi);
  } else return { err: 'Unknown rune action.' };
}
/* Sivir, Battle Mistress: "When you recycle a rune, you may exhaust me to play a Gold gear token exhausted." */
function runeRecycled(G, pi) {
  for (const L of legendsOf(G, pi)) { if (L.exh || G.q.some(x => x.src === L.uid && x.op === 'mayExhaust')) continue;
  for (const st of C(L).fx.statics) if (st.k === 'recycleRuneExh') queueOps(G, st.ops, L, pi); }
}
/* "an opponent's score is within N points of the Victory Score" */
function oppNear(G, pi, n) { return G.P.some((q, qi) => isEnemy(G, qi, pi) && teamScore(G, qi) >= G.target - n); }
function trashToHand(G, pi, u, sn) { const o = G.O[u], q = G.P[o.own]; q.trash.splice(q.trash.indexOf(u), 1); resetObj(o); o.zone = 'hand'; q.hand.push(u); log(G, `${sn}: ${G.names[pi]} returns ${C(o).name} from the trash to hand.`, pi); }
/* power spent this turn (Sivir, Mercenary) */
function spentP(G, pi) { const p = G.P[pi]; return p && p.spentP && p.spentP.tn === G.tn ? p.spentP.n : 0; }
function recycleFromTrash(G, u, sn) { const o = G.O[u], q = G.P[o.own]; q.trash.splice(q.trash.indexOf(u), 1); resetObj(o); o.zone = 'deck'; q.deck.push(u); log(G, `${sn}: ${C(o).name} is recycled to the bottom of ${G.names[o.own] === 'You' ? 'your' : G.names[o.own] + "'s"} deck.`, o.own); }
function emptyPool(G, pi) { G.P[pi].pool = { e: 0, p: {}, any: 0, lim: [] }; }
/* Dec 31: mana from your own cards. When the pool and runes can't pay, or would have to recycle a rune for power,
   auto-pay also uses the simple mana sources on your board: an ability that only exhausts (and maybe kills) its card to
   [Add] resources, such as the Seals, Energy Conduit, Honeyfruit, Platewyrm Egg, Gold and legends like Kai'Sa. Gear and
   legends come first, Gold only when nothing else will do (it's used up), and units are never exhausted for it, since an
   exhausted unit can't move. The plan lists the sources it needs in plan.srcs and doPay uses them first. */
function manaSrcs(G, pi) {
  if (G._msrc || !G.O) return [];
  G._msrc = true;
  try {
    const out = [];
    for (const o of all(G, x => (x.zone === 'legend' || inPlay(x)) && x.ctl === pi && !x.fd && !x.exh && !isUnit(x))) {
      const ab = abilsOf(G, o);
      for (const i of abilityOptions(G, pi, o.uid)) {
        if (String(i).startsWith('equip')) continue;
        const a = ab[i]; if (!a || !a.ops.length || (a.manual || []).length || !a.ops.every(x => x.op === 'add' && !x.cond && !x.t)) continue;
        const k = a.cost || {}; if (!k.tap || k.e || k.any || Object.values(k.p || {}).some(n => n) || k.discard || k.xp || k.killFriend || k.banTrash || k.exhFriend) continue;
        out.push({ uid: o.uid, i, add: a.ops.map(x => ({ cost: x.empCost && o.emp ? x.empCost : x.cost, lim: x.lim })), rank: k.killThis ? 2 : o.zone === 'legend' ? 1 : 0 });
        break; // every such ability exhausts its card, so one per card
      }
    }
    return out.sort((a, b) => a.rank - b.rank);
  } finally { G._msrc = false; }
}
function planPay(G, pi, cost) {
  const base = planPay0(G, pi, cost);
  if ((base && !base.recycle.length) || !G || !G.P || !G.O || G._msrc) return base;
  const srcs = manaSrcs(G, pi); if (!srcs.length) return base;
  const p = G.P[pi], save = JSON.stringify(p.pool);
  const tryWith = list => { p.pool = JSON.parse(save); p.pool.lim = p.pool.lim || []; for (const s of list) for (const x of s.add) poolAdd(G, pi, x.cost, x.lim); const pl = planPay0(G, pi, cost); p.pool = JSON.parse(save); return pl; };
  const better = (a, b) => a && (!b || a.recycle.length < b.recycle.length);
  try {
    let best = base, use = null;
    for (let k = 1; k <= srcs.length; k++) {
      if (base && srcs[k - 1].rank === 2) break; // Gold only when the runes can't pay at all
      const pl = tryWith(srcs.slice(0, k));
      if (better(pl, best)) { best = pl; use = srcs.slice(0, k); if (!pl.recycle.length) break; }
      else if (!base && pl) { best = pl; use = srcs.slice(0, k); break; }
    }
    if (!use) return base;
    // drop sources the payment doesn't need (a Calm Seal when only Fury was missing)
    for (let j = use.length - 1; j >= 0; j--) { const less = use.filter((x, q) => q !== j), pl = tryWith(less); if (pl && pl.recycle.length <= best.recycle.length) { use = less; best = pl; } }
    if (use.length) best.srcs = use.map(s => ({ uid: s.uid, i: s.i }));
    return best;
  } finally { p.pool = JSON.parse(save); }
}
function planPay0(G, pi, cost) {
  const p = G.P[pi], pool = { e: p.pool.e, p: Object.assign({}, p.pool.p), any: p.pool.any };
  const runes = p.runes.map((r, i) => ({ i, d: CARDS[r.c].dom[0], exh: r.exh, used: false }));
  const plan = { recycle: [], exhaust: [], pool: { e: 0, p: {}, any: 0 }, lim: {} };
  const lims = (p.pool.lim || []).map((l, i) => ({ i, e: l.e, any: l.any, p: Object.assign({}, l.p) })).filter((l, i) => limOk(p.pool.lim[i], cost));
  const useLim = (l, k, d) => { const r = plan.lim[l.i] = plan.lim[l.i] || { e: 0, any: 0, p: {} }; if (k === 'p') { l.p[d]--; r.p[d] = (r.p[d] || 0) + 1; } else { l[k]--; r[k]++; } };
  const reqs = cost.reqs.map(r => ({ doms: r.doms, n: r.n })).sort((a, b) => a.doms.length - b.doms.length);
  for (const r of reqs) {
    while (r.n > 0) {
      let l = null, d0 = null;
      for (const x of lims) { d0 = r.doms.find(y => x.p[y] > 0); if (d0) { l = x; break; } }
      if (l) { useLim(l, 'p', d0); r.n--; continue; }
      l = lims.find(x => x.any > 0);
      if (l) { useLim(l, 'any'); r.n--; continue; }
      const d = r.doms.find(x => pool.p[x] > 0);
      if (d) { pool.p[d]--; plan.pool.p[d] = (plan.pool.p[d] || 0) + 1; r.n--; continue; }
      if (pool.any > 0) { pool.any--; plan.pool.any++; r.n--; continue; }
      break;
    }
  }
  let eLeft = cost.e;
  for (const l of lims) while (eLeft > 0 && l.e > 0) { useLim(l, 'e'); eLeft--; }
  let eNeed = Math.max(0, eLeft - pool.e); plan.pool.e = Math.min(eLeft, pool.e);
  // Power: choose which runes to recycle. Every power slot needs a rune of an allowed domain. Among the ways to do it,
  // keep as many ready runes as possible (a recycled ready rune can still be exhausted for energy in the same payment),
  // then keep the domains your other cards in hand still need, then thin out domains you have plenty of.
  const slots = []; for (const r of reqs) for (let k = 0; k < r.n; k++) slots.push(r.doms);
  if (slots.length) {
    const groups = []; // {d, exh, idx:[rune indexes]}
    for (const x of runes) { let g = groups.find(y => y.d === x.d && y.exh === x.exh); if (!g) groups.push(g = { d: x.d, exh: x.exh, idx: [] }); g.idx.push(x.i); }
    const demand = {}; for (const u of p.hand) { const c = CARDS[G.O[u].c]; if (!c || !c.p) continue; const ds = c.dom.length ? c.dom : DOMAINS; for (const d of ds) demand[d] = (demand[d] || 0) + c.p / ds.length; }
    const have = {}; for (const x of runes) have[x.d] = (have[x.d] || 0) + 1;
    const ready0 = runes.filter(x => !x.exh).length;
    const take = groups.map(() => 0); let best = null, bestScore = null, tries = 0;
    const score = () => {
      let rr = 0, pen = 0; const left = Object.assign({}, have);
      groups.forEach((g, k) => { if (!take[k]) return; if (!g.exh) rr += take[k]; left[g.d] -= take[k]; });
      for (const d in left) if (have[d] !== left[d]) pen += (demand[d] || 0) * (have[d] - left[d]) / (left[d] + 1) + (have[d] - left[d]) / have[d];
      return [Math.max(eNeed, rr) > ready0 ? 1 : 0, Math.max(eNeed, rr), pen, rr];
    };
    const rec = (si, minG) => {
      if (++tries > 20000) return;
      if (si === slots.length) { const sc = score(); if (!bestScore || sc[0] < bestScore[0] || (sc[0] === bestScore[0] && (sc[1] < bestScore[1] || (sc[1] === bestScore[1] && (sc[2] < bestScore[2] - 1e-9 || (Math.abs(sc[2] - bestScore[2]) < 1e-9 && sc[3] < bestScore[3])))))) { bestScore = sc; best = take.slice(); } return; }
      // identical slots in a row may take groups in non-decreasing order only (avoids trying the same set twice)
      const same = si > 0 && slots[si] === slots[si - 1];
      for (let k = same ? minG : 0; k < groups.length; k++) {
        const g = groups[k]; if (take[k] >= g.idx.length || !slots[si].includes(g.d)) continue;
        take[k]++; rec(si + 1, k); take[k]--;
      }
    };
    rec(0, 0);
    if (!best) return null;
    groups.forEach((g, k) => { for (let j = 0; j < best[k]; j++) { const i = g.idx[j]; runes.find(x => x.i === i).used = true; plan.recycle.push(i); } });
  }
  // Energy: exhaust ready runes, the ones being recycled anyway first
  const ready = runes.filter(x => !x.exh).sort((a, b) => (b.used - a.used));
  for (const x of ready) { if (eNeed <= 0) break; plan.exhaust.push(x.i); eNeed--; }
  if (eNeed > 0) return null;
  return plan;
}
function doPay(G, pi, plan) {
  // mana from cards first: each source is used like its own ability (it exhausts, logs, and adds to the pool)
  if (plan.srcs) for (const x of plan.srcs) {
    if (!G.O[x.uid] || !abilityOptions(G, pi, x.uid).includes(x.i)) continue;
    const n0 = G.q.length; useAbility(G, pi, x.uid, x.i);
    // its Add resolves now, before the payment takes from the pool; anything else it set off stays queued
    const mine = G.q.slice(n0).filter(q => q.op === 'add' && q.src === x.uid); G.q = G.q.filter(q => !mine.includes(q));
    for (const q of mine) runOp(G, q);
  }
  const p = G.P[pi], pool = p.pool;
  pool.e -= plan.pool.e; pool.any -= plan.pool.any;
  for (const d in plan.pool.p) pool.p[d] -= plan.pool.p[d];
  if (plan.lim && pool.lim) {
    for (const i in plan.lim) { const l = pool.lim[i], u = plan.lim[i]; if (!l) continue; l.e -= u.e; l.any -= u.any; for (const d in u.p) l.p[d] -= u.p[d]; }
    pool.lim = pool.lim.filter(l => l.e > 0 || l.any > 0 || Object.values(l.p).some(n => n > 0));
  }
  for (const i of plan.exhaust) p.runes[i].exh = true;
  { const pw = (plan.pool.any || 0) + Object.values(plan.pool.p || {}).reduce((a, b) => a + b, 0) + plan.recycle.length; if (pw) { if (!p.spentP || p.spentP.tn !== G.tn) p.spentP = { tn: G.tn, n: 0 }; p.spentP.n += pw; } }
  const rec = plan.recycle.slice().sort((a, b) => b - a);
  for (const i of rec) { const r = p.runes.splice(i, 1)[0]; p.runeDeck.push(r.c); }
  if (rec.length) runeRecycled(G, pi);
  const parts = [];
  if (plan.exhaust.length) parts.push(`exhausted ${plan.exhaust.length} rune${plan.exhaust.length > 1 ? 's' : ''}`);
  if (plan.recycle.length) parts.push(`recycled ${plan.recycle.length}`);
  return parts.join(', ');
}
/* your units, gear and legend on the board whose static abilities apply */
/* round 28: Neeko's extra legends from the deck: up to 3 legends, names all different and not the starting legend's */
function neekoLegends(d) { const out = [], names = new Set(d.legend >= 0 && CARDS[d.legend] ? [CARDS[d.legend].name] : []);
  for (const i of d.extra || []) { const c = CARDS[i]; if (!c || c.type !== 'L' || names.has(c.name) || out.length >= 3) continue; names.add(c.name); out.push(i); }
  return out; }
/* round 28: every legend a player has: the starting one, plus any Neeko, Blending In added to the Legend Zone */
function legendsOf(G, pi) { const p = G.P[pi]; if (!p) return []; return [p.legend, ...(p.xLeg || [])].map(u => u != null && G.O[u]).filter(x => x && x.zone === 'legend'); }
function friendlySrcs(G, pi) { const p = G.P[pi], a = all(G, x => inPlay(x) && x.ctl === pi && !x.fd); const out = a.concat(legendsOf(G, pi));
  if (anySv(G)) for (const x of a) { const n = svN(G, x); for (let k = 0; k < n; k++) out.push(x); } // round 28: Svellsongur's copy of the unit's text counts again
  return out; }
/* round 28: how many Svellsongurs are attached to this unit, each holding a copy of its printed text */
function printedStatics(G, o, copies = svN(G, o)) {
  const stats = C(o).fx.statics;
  return copies ? Array.from({ length: copies + 1 }, () => stats).flat() : stats;
}
/* is any Svellsongur attached to anything? Almost always no, and then there's nothing to look up per unit */
let SVC = null, SVD = null;
function isSv(c) { if (SVD !== CARDS || SVC.length !== CARDS.length) { SVD = CARDS; SVC = CARDS.map(x => !!(x.fx && x.fx.statics && x.fx.statics.some(s => s.k === 'svCopy'))); } return SVC[c]; }
function anySv(G) { const L = live(G); for (let i = 0; i < L.length; i++) if (L[i].att && !L[i].fd && isSv(L[i].c)) return true; return false; }
function svN(G, o) { if (!G || !G.O || !o || C(o).type !== 'U' || o.zone === 'gone') return 0; let n = 0; const L = live(G); for (let i = 0; i < L.length; i++) { const x = L[i]; if (x.att === o.uid && !x.fd && isSv(x.c)) n++; } return n; }
/* [Flow] COST: a spell in your trash can be played for its Flow cost, then it's banished. Kennen gives one Flow equal to its cost for a turn. */
function flowCost(G, o) {
  const c = C(o); if (!c) return null;
  if (G.P[o.own] && o.zone === 'trash' && hasSt(G, o.own, 'riches') && ['U', 'S', 'G'].includes(c.type)) return { e: c.e || 0, p: {}, any: 0, dom: true }; // round 26: Endless Riches
  if (c.type === 'U') { const st = c.fx.statics.find(s => s.k === 'trashLegion'); return st && G.P[o.own] && G.P[o.own].played > 0 ? Object.assign({}, st.cost, { p: Object.assign({}, st.cost.p) }) : null; } // round 20: Undying Legion
  if (c.type !== 'S') return null;
  if (c.kw.flow) return c.kw.flow;
  if (o.flowTn === G.tn) return { e: c.e || 0, p: {}, any: 0, dom: true };
  return null;
}
function costReqs(c) { return c.p ? [{ doms: c.dom.length ? c.dom : DOMAINS, n: c.p }] : []; }
function playCost(G, pi, o, accel, hide, addl, repeat, x) {
  const c = C(o), p = G.P[pi], A = c.fx.addl;
  // Teemo, Swift Scout: "You may pay {1} to hide a card with [Hidden] instead of {A}."
  if (hide && p.hideFreeTn === G.tn) return { e: 0, reqs: [], kind: 'hide' }; // Guerilla Warfare
  if (hide) return x && x.hideE ? { e: 1, reqs: [], kind: 'hide' } : { e: 0, reqs: [{ doms: DOMAINS, n: 1 }], kind: 'hide' };
  const flow = o.zone === 'trash' ? flowCost(G, o) : null;
  let e = flow ? flow.e : c.e;
  if (c.fx.legionCost && p.played > 0) e = Math.max(0, e - c.fx.legionCost);
  // Herald of Scales ("Your Dragons' Energy costs are reduced by {2}, to a minimum of {1}") and Stargazer (Flow from the trash)
  const cut = (n, min) => { if (e > min) e = Math.max(min, e - n); };
  for (const x of friendlySrcs(G, pi)) for (const s of C(x).fx.statics) {
    if (s.k === 'tagDiscount' && x.uid !== o.uid && (c.tags || []).includes(s.tag)) cut(s.n, s.min);
    if (s.k === 'flowDiscount' && flow) cut(s.n, s.min);
  }
  for (const s of c.fx.statics) if (s.k === 'stunDiscount' && stunnedEnemyOf(G, pi)) e = Math.max(0, e - s.n);
  // round 6: Rhasa, Party Crasher, Bloodscent Swarm ("I cost {N} less for each ..."); Spoils of War, Hold 'Em ("This costs {2} less if ...")
  for (const s of c.fx.statics) if (s.k === 'costPer') { const k = s.per === 'trash' ? p.trash.length : s.per === 'exhUnits' ? all(G, y => inPlay(y) && isUnit(y) && y.exh && y.ctl === pi).length : s.per === 'played' ? p.played || 0 : s.per === 'mighty' ? all(G, y => inPlay(y) && isUnit(y) && y.ctl === pi && might(G, y) >= 5).length : s.per === 'gear' ? all(G, y => inPlay(y) && !y.fd && y.ctl === pi && C(y).type === 'G').length : s.per === 'nameTrash' ? p.trash.filter(u => G.O[u] && C(G.O[u]).name === c.name).length : s.per === 'maxMight' ? Math.max(0, ...all(G, y => inPlay(y) && isUnit(y) && !y.fd && y.ctl === pi).map(y => might(G, y))) : s.per === 'tags4' ? (() => { const t = new Set(); for (const y of all(G, y => inPlay(y) && isUnit(y) && !y.fd && y.ctl === pi)) for (const g of C(y).tags || []) t.add(g); return ['Bird', 'Cat', 'Dog', 'Poro'].filter(g => t.has(g)).length; })() : (p.conq && p.conq.tn === G.tn ? p.conq.n : 0); if (e > (s.min || 0)) e = Math.max(s.min || 0, e - s.n * k); }
  for (const s of c.fx.statics) if (s.k === 'costIf' && (s.when === 'enemyDied' ? p.enemyDiedTn === G.tn : s.when === 'notHand' ? o.zone !== 'hand' : p.bfPlayTn === G.tn)) e = Math.max(0, e - s.n);
  // Concentrate: "[Level 6] This costs {2} less. [Level 11] This costs {4} less instead."
  for (const s of c.fx.statics) if (s.k === 'costLv') { const xp = p.xp || 0; e = Math.max(0, e - (xp >= 11 ? s.n11 : xp >= 6 ? s.n6 : 0)); }
  // Raging Firebrand: "the next spell you play this turn costs {5} less"
  if (c.type === 'S' && p.nsCut && p.nsCut.tn === G.tn) e = Math.max(0, e - p.nsCut.n);
  // Shock Blast: "This costs {2} less if you control something that's [Empowered]."
  for (const s of c.fx.statics) if (s.k === 'empSelfCut' && friendlySrcs(G, pi).some(x => x.emp)) e = Math.max(0, e - s.n);
  for (const s of c.fx.statics) if (s.k === 'cutIfNear' && oppNear(G, pi, s.n)) e = Math.max(0, e - s.e);
  // Production Surge: "This costs {2} less if you control a Mech."
  for (const s of c.fx.statics) if (s.k === 'selfCutTag' && all(G, x => inPlay(x) && !x.fd && x.ctl === pi && ((C(x).tags || []).includes(s.tag) || C(x).name.split(' (')[0] === s.tag)).length) e = Math.max(0, e - s.n);
  // Ornn's Forge: "While you control this battlefield, the first friendly non-token gear played each turn costs {1} less."
  if (c.type === 'G' && !o.tok && p.forgeTn !== G.tn) G.bfs.forEach((b, i) => { if (b.ctrl === pi) for (const s of bfStat(G, i, 'firstGearCut')) e = Math.max(0, e - s.n); });
  let powCut = 0, powAdd = 0;
  if (c.type === 'S' && !hide) {
    // Applied Researchers (while Empowered): "Your spells cost {1}{A} less, to a minimum of {1}."
    for (const x of friendlySrcs(G, pi)) for (const s of C(x).fx.statics) if (s.k === 'empSpellCut' && x.emp) { cut(s.e, s.min); powCut += s.any; }
    // Eager Apprentice: "While I'm at a battlefield, the Energy costs for spells you play is reduced by {1}, to a minimum of {1}."
    for (const x of friendlySrcs(G, pi)) for (const s of C(x).fx.statics) if (s.k === 'bfSpellCut' && x.zone === 'bf') cut(s.n, s.min);
    // Helm of Suppression: "Opponents' spells cost {1} more. If this is [Empowered], they cost {1}{A} more instead."
    for (const x of all(G, y => (inPlay(y) || y.zone === 'legend') && !y.fd && isEnemy(G, y.ctl, pi))) for (const s of C(x).fx.statics) if (s.k === 'oppSpellTax') { e += s.e; if (x.emp) powAdd += s.empAny; }
  }
  if (p.vaults === G.tn && c.type === 'U' && !o.tok) e += 1;
  if (p.ekko === G.tn && c.type === 'U' && !hide) { e = Math.max(0, e - 2); powCut += 1; }
  // round 10: Keeper of Law ("I cost {2}{Order} less if you control a battlefield with exactly two units there.")
  for (const s of c.fx.statics) if (s.k === 'cutBfTwo' && G.bfs.some((b, i) => b.ctrl !== null && isFriend(G, b.ctrl, pi) && all(G, y => inPlay(y) && isUnit(y) && y.zone === 'bf' && y.bf === i).length === 2)) { e = Math.max(0, e - s.e); powCut += s.any; }
  // Seraphine, Starry-Eyed Songstress: exhaust her and three friendly units to reduce the spell's cost by {2}
  if (x && x.sera && c.type === 'S') { const st = seraSt(G, pi); if (st) e = Math.max(0, e - st.n); }
  // round 19: Hunters' Circle, Astral Heron
  if (x && x.dest !== undefined && x.dest !== 'base' && +x.dest >= 0 && G.turn === pi && (c.type === 'U' || c.type === 'G') && !hide && G.bfs[+x.dest] && bfStat(G, +x.dest, 'huntCircle').length && !(p.hcTn && p.hcTn[x.dest] === G.tn)) e = Math.max(0, e - 1);
  if (p.heronTn === G.tn && p.played === 1 && !hide) { e = Math.max(0, e - 2); powCut += 2; }
  // round 18: Orianna, Mechanical Marvel (once each turn, a gear costs {1}{A} less while she's at a battlefield), Mystic Vortex, Vex, Cheerless
  if (c.type === 'G' && !hide && oriOk(G, pi)) { e = Math.max(0, e - 1); powCut += 1; }
  if (c.kw.reaction && G.sd && bfStat(G, G.sd.bf, 'vortex').length) powAdd += 1;
  if (c.type === 'S' && !hide && G.sd && G.sd.combat) for (const v of all(G, y => inPlay(y) && !y.fd && y.zone === 'bf' && y.bf === G.sd.bf && C(y).fx.statics.some(s => s.k === 'vex'))) { if (isEnemy(G, v.ctl, pi)) { e += 1; powAdd += 1; } else { cut(1, 1); powCut += 1; } }
  // Ezreal, Prodigy: "Optional additional costs you pay cost {1} or {A} less."
  const ez = ezN(G, pi), ezCut = k => { if (!ez) return; const de = Math.min(ez, k.e || 0); e -= de; if (de < ez && ((k.any || 0) + Object.values(k.p || {}).reduce((a, b) => a + b, 0))) powCut += ez - de; };
  let reqs = flow && flow.dom ? costReqs(c) : flow ? Object.keys(flow.p).map(d => ({ doms: [d], n: flow.p[d] })).concat(flow.any ? [{ doms: DOMAINS, n: flow.any }] : []) : costReqs(c);
  for (const st of c.fx.statics) if (st.k === 'yiLv') { const xp = p.xp || 0, k = xp >= 11 ? 3 : xp >= 6 ? 2 : xp >= 3 ? 1 : 0; e = Math.max(0, e - 2 * k); let q = k; for (const r of reqs) while (q > 0 && r.n > 0 && r.doms.includes('Calm')) { r.n--; q--; } } // Master Yi, Unstoppable
  for (const st of c.fx.statics) if (st.k === 'holdCut' && p.holdPts && p.holdPts.tn === G.tn) { let k = p.holdPts.n; e = Math.max(0, e - 2 * k); for (const r of reqs) while (k > 0 && r.n > 0 && r.doms.includes(st.dom)) { r.n--; k--; } reqs = reqs.filter(r => r.n > 0); } // Needlessly Large Yordle
  if (c.fx.statics.some(s => s.k === 'jhinAlt') && p.bigSpTn === G.tn && e + reqs.reduce((a, q) => a + q.n, 0) > 1) { e = 0; reqs = [{ doms: ['Mind'], n: 1 }]; } // Jhin, Meticulous Killer
  if (addl && A) {
    if (A.free) { e = 0; reqs = []; }
    if (A.reduce) {
      e = Math.max(0, e - A.reduce.e);
      for (const d in A.reduce.p) { let k = A.reduce.p[d]; for (const r of reqs) while (k > 0 && r.n > 0 && r.doms.includes(d)) { r.n--; k--; } }
      reqs = reqs.filter(r => r.n > 0);
    }
    if (A.cost) { addCost(A.cost); if (A.opt) ezCut(A.cost); }
  }
  const rk = repeat && repCost(G, pi, o);
  if (rk) { addCost(rk); ezCut(rk); G.bfs.forEach((b, i) => { if (b.ctrl === pi) for (const st of bfStat(G, i, 'repeatCut')) e = Math.max(0, e - st.n); }); } // Marai Spire
  if (accel) { e += 1; reqs.push({ doms: c.dom.length ? [c.dom[0]] : DOMAINS, n: 1 }); ezCut({ e: 1, p: { x: 1 } }); }
  // round 25: Sandswept Tomb ("Each spell that chooses one or more units here that are friendly to it costs {A} less."): a spell that can choose a friendly unit, played while you have a unit there
  if (c.type === 'S' && G.bfs.some((b, i) => bfStat(G, i, 'sandTomb').length && unitsAt(G, i, pi).length) && (c.fx.play || []).some(q => q.t && q.t.kinds && q.t.kinds.includes('U') && (q.t.side === 'friend' || q.t.side === 'any') && !q.t.self && q.t.where !== 'base')) powCut += 1;
  // round 22: variable additional costs
  const VC = c.fx.vc;
  if (VC && x && x.vk) { if (VC.kind === 'powerX') reqs.push({ doms: DOMAINS, n: +x.vk }); else if (VC.kind === 'repN') { for (const k of VC.costs.slice(0, +x.vk)) addCost(k); } else powCut += +x.vk; }
  if (VC && x && x.vu && !VC.noCut && G.O[x.vu]) { const vc = C(G.O[x.vu]); e = Math.max(0, e - (vc.e || 0)); powCut += vc.p || 0; }
  if (powAdd) reqs.push({ doms: DOMAINS, n: powAdd });
  if (x && x.roost) reqs.push({ doms: DOMAINS, n: 2 }); // round 20: Dragon Roost
  while (powCut > 0 && reqs.some(r => r.n > 0)) { const r = reqs.find(q => q.n > 0 && q.doms.length === DOMAINS.length) || reqs.find(q => q.n > 0); r.n--; powCut--; }
  reqs = reqs.filter(r => r.n > 0);
  return { e: Math.max(0, e), reqs, kind: c.type };
  function addCost(k) { e += k.e; for (const d in k.p) reqs.push({ doms: [d], n: k.p[d] }); if (k.any) reqs.push({ doms: DOMAINS, n: k.any }); }
}
function hideCap(G, pi, d) { return 1 + (bfStat(G, d, 'hideExtra').length ? 1 : 0) + (all(G, x => inPlay(x) && !x.fd && x.zone === 'bf' && x.bf === d && C(x).fx.statics.some(s => s.k === 'hideExtraGear')).length && G.bfs[d].ctrl !== null && isFriend(G, G.bfs[d].ctrl, pi) ? 1 : 0); }
function melOn(G, pi) { return all(G, x => inPlay(x) && !x.fd && x.emp && x.ctl === pi && C(x).fx.statics.some(s => s.k === 'melEmp')).length > 0; }
function oriOk(G, pi) { return G.P[pi].oriTn !== G.tn && friendlySrcs(G, pi).some(x => x.zone === 'bf' && C(x).fx.statics.some(s => s.k === 'oriMM')); }
/* [Repeat]: the card's own, or one given by Temporal Portal / The Academy ("equal to its cost") or Syndra, Transcendent */
function repCost(G, pi, o) {
  const c = C(o), p = G.P[pi]; if (c.kw.repeat) return c.kw.repeat; if (c.type !== 'S') return null;
  if (p.repNext === G.tn) return { e: c.e || 0, p: c.p && c.dom.length === 1 ? { [c.dom[0]]: c.p } : {}, any: c.p && c.dom.length !== 1 ? c.p : 0 };
  if (G.sd) { const sy = all(G, x => inPlay(x) && !x.fd && x.ctl === pi && x.zone === 'bf' && x.bf === G.sd.bf && C(x).fx.statics.some(s => s.k === 'syndraRep'))[0]; if (sy) return C(sy).fx.statics.find(s => s.k === 'syndraRep').cost; }
  return null;
}
function ezN(G, pi) { return friendlySrcs(G, pi).filter(x => C(x).fx.statics.some(s => s.k === 'ezAddl')).length; }
function hasSt(G, pi, k) { return friendlySrcs(G, pi).some(x => C(x).fx.statics.some(s => s.k === k)); }
/* Seraphine, Starry-Eyed Songstress: her static, if she's ready and three other friendly units are ready */
function seraSt(G, pi) {
  const L = legendsOf(G, pi).find(x => !x.exh && C(x).fx.statics.some(s => s.k === 'sera')); if (!L) return null;
  const st = C(L).fx.statics.find(s => s.k === 'sera');
  return all(G, x => inPlay(x) && isUnit(x) && x.ctl === pi && !x.exh).length >= st.units ? st : null;
}
/* [Accelerate] alone ({1} and one power of the card's first domain), for a unit played from face down with Rek'Sai, Breacher */
function accelCost(G, pi, c) { const ez = Math.min(1, ezN(G, pi)); return { e: 1 - ez, reqs: [{ doms: c.dom.length ? [c.dom[0]] : DOMAINS, n: 1 }], kind: 'U' }; }
/* can pi pay the non-resource part of a card's additional cost (discard, XP, exhaust / kill / return a friendly card, spend a buff)? */
function addlOk(G, pi, o) {
  const A = C(o).fx.addl, p = G.P[pi]; if (!A) return false;
  const w = A.what;
  if (A.cond === 'spell' && p.spTn !== G.tn) return false; // Crescent Guardian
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
function abilCost(a, G, pi, o) {
  const reqs = Object.keys(a.cost.p).map(d => ({ doms: [d], n: a.cost.p[d] }));
  if (a.cost.any) reqs.push({ doms: DOMAINS, n: a.cost.any });
  let e = a.cost.e;
  if (a.reduce && G) {
    const runes = G.P[pi].runes.length;
    if (a.reduce.each) e -= a.reduce.n * runes;
    else if (a.reduce.perTemp) e -= a.reduce.perTemp * all(G, x => inPlay(x) && isUnit(x) && x.ctl === pi && (x.temp || kwOf(G, x).temporary)).length;
    else if (a.reduce.max === null || runes <= a.reduce.max) e -= a.reduce.n;
  }
  if (G && o && pi !== undefined && pi !== null) {
    // round 20: Piltovan Forge ("the first friendly gear activated ability played each turn costs {1} less")
    if (C(o).type === 'G' && G.P[pi].pfTn !== G.tn && G.bfs.some((b, i) => b.ctrl === pi && bfStat(G, i, 'pForge').length)) e -= 1;
    // Risen Altar ("[Empower] costs of your units here cost {1} or {A} less")
    if (o.zone === 'bf' && a.ops && a.ops.some(x => x.op === 'empower') && bfStat(G, o.bf, 'risenAltar').length) { if (e > 0) e -= 1; else { const r = reqs.find(q => q.n > 0); if (r) r.n -= 1; } }
  }
  return { e: Math.max(0, e), reqs: reqs.filter(q => q.n > 0), abil: o ? C(o).type : null };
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
/* round 22: candidates for a variable additional cost (units to kill, buffed units, units Chronobreak can banish) */
function vcCands(G, pi, o) {
  const V = C(o).fx.vc; if (!V) return [];
  if (V.kind === 'repN') return V.costs.map((x, i) => i);
  let us = all(G, x => inPlay(x) && isUnit(x) && !x.fd && x.ctl === pi && x.uid !== o.uid);
  if (V.kind === 'buffN') us = us.filter(x => x.buff > 0);
  if (V.tags) us = us.filter(x => (C(x).tags || []).some(t => V.tags.includes(t)));
  if (V.kind === 'killOne') us = us.sort((x, y) => V.noCut ? might(G, x) - might(G, y) : ((C(y).e || 0) + (C(y).p || 0)) - ((C(x).e || 0) + (C(x).p || 0))).slice(0, 4);
  return us.map(x => x.uid);
}
function playOptions(G, pi, uid) {
  const o = G.O[uid], p = G.P[pi], win = window_(G, pi);
  if (!o || !win || o.own !== pi) return [];
  const c = C(o), out = [];
  // round 8: Brynhir Thundersong ("opponents can't play cards this turn"), Cataclysm / Lilting Lullaby (no spells this turn)
  if (p.noCards === G.tn || (c.type === 'S' && p.noSpells === G.tn)) return [];
  // Ol' Poro: "I can't be played on your first, second, or third turns."
  if (c.fx.statics.some(s => s.k === 'notEarly') && G.turn === pi && (p.tc || 0) <= 3) return [];
  const fromTrash = o.zone === 'trash' && p.trash.includes(uid) && !!flowCost(G, o);
  const fromBan = o.zone === 'banish' && o.bpPi === pi && (p.banish || []).includes(uid); // round 20: "Until your next Ending Phase, you may play that card."
  const fromHand = o.zone === 'hand' || (o.zone === 'champ' && p.champ === uid) || fromTrash || fromBan;
  const fdReveal = o.fd && o.zone === 'bf' && o.ctl === pi && o.hidTurn < G.tn && !all(G, x => inPlay(x) && !x.fd && x.zone === 'bf' && x.bf === o.bf && isEnemy(G, x.ctl, pi) && C(x).fx.statics.some(st => st.k === 'noReveal')).length; // Noxus Saboteur
  if (!fromHand && !fdReveal) return [];
  const myBfs = G.bfs.map((b, i) => i).filter(i => G.bfs[i].ctrl === pi);
  if (fdReveal) {
    if (win === 'main' || true) out.push({ dest: c.type === 'U' ? o.bf : -1, reveal: true });
    // Rek'Sai, Breacher: "Friendly units played from anywhere other than a player's hand have [Accelerate]."
    if (c.type === 'U' && hasSt(G, pi, 'breacher') && planPay(G, pi, accelCost(G, pi, c))) out.push({ dest: o.bf, reveal: true, accel: true });
    return out;
  }
  const ambush = c.kw.ambush && (win !== 'main');
  // Jarvan IV, Martial Paragon: "Your gear with [Deploy] have [Action]."
  const depAct = c.type === 'G' && c.kw.deploy && win === 'action' && hasSt(G, pi, 'deployAction');
  // Kai'Sa, Rebel: "While I'm in a showdown, your spells have [Reaction]."
  const ksR = c.type === 'S' && !!G.sd && all(G, x => inPlay(x) && !x.fd && x.ctl === pi && x.zone === 'bf' && x.bf === G.sd.bf && C(x).fx.statics.some(s => s.k === 'sdReaction')).length > 0;
  // round 15: Rengar, Pouncing ("I can be played to a battlefield you're attacking."), Jax, Unmatched (your Equipment have [Quick-Draw])
  const pounce = c.type === 'U' && !!G.sd && G.sd.att === pi && c.fx.statics.some(s => s.k === 'pounce');
  const jaxQD = c.type === 'G' && c.kw.equipCost !== undefined && hasSt(G, pi, 'jaxQD');
  if (!speedOk(win, c, ambush || depAct || ksR || pounce || jaxQD)) return [];
  if (c.type === 'S' && all(G, x => inPlay(x) && !x.fd && x.zone === 'bf' && isEnemy(G, x.ctl, pi) && x.feline === c.name).length) return []; // Fallen Feline
  const A = c.fx.addl, aOk = A ? addlOk(G, pi, o) : false;
  // additional-cost variants: an optional cost adds a variant, a mandatory one replaces the plain play; Repeat adds a variant
  const vars = (A && !A.opt ? [true] : [false].concat(A && aOk ? [true] : [])).filter(x => !x || aOk);
  const rk0 = repCost(G, pi, o), reps = [false].concat(rk0 && (!rk0.discard || p.hand.filter(u => u !== uid).length >= rk0.discard) ? [true] : []); // Square Up: [Repeat] — Discard 1
  const can = (accel, hide, addl, repeat, x) => !!planPay(G, pi, playCost(G, pi, o, accel, hide, addl, repeat, x));
  // round 22: variable additional costs (Commander Ledros, Kraken Hunter, Atakhan, Stalking Wolf, Chronobreak)
  const VC = c.fx.vc, vcC = VC ? vcCands(G, pi, o) : [];
  const vcV = !VC ? [{}] : (VC.kind === 'killOne' ? (VC.must ? [] : [{}]).concat(vcC.map(u => ({ vu: u }))) : [{}].concat(Array.from({ length: Math.min(VC.max || 99, vcC.length) }, (z, k) => ({ vk: k + 1 }))));
  const push0 = (base, accel, x) => { for (const ad of vars) for (const rp of reps) if (can(accel, false, ad, rp, Object.assign({}, base, x || {}))) out.push(Object.assign({}, base, accel ? { accel: true } : {}, ad ? { addl: true } : {}, rp ? { repeat: true } : {}, x || {})); };
  const push = (base, accel, x) => { if (base.vu !== undefined || base.vk !== undefined) return push0(base, accel, x); for (const vv of vcV) push0(Object.assign({}, base, vv), accel, x); };
  if (c.type === 'U') {
    const trophy = c.fx.statics.some(s => s.k === 'ambushEnemy'); // Rengar, Trophy Hunter
    const dests = win === 'main' ? ['base', ...myBfs] : (ambush ? G.bfs.map((b, i) => i).filter(i => unitsAt(G, i, pi).length || (trophy && enemyUnitsAt(G, i, pi).length)) : ['base', ...myBfs]);
    if (pounce && !dests.includes(G.sd.bf)) dests.push(G.sd.bf);
    // "You may play me to an open battlefield" (Sai Scout, Sneaky Deckhand, Ocean Drake; Miss Fortune, Buccaneer for every friendly unit)
    // and "to an occupied enemy battlefield" (Dauntless Vanguard, Deadbloom Predator): open = nobody controls it and nobody's there
    if (win === 'main') {
      const st = k => c.fx.statics.some(s => s.k === k), open = st('playOpen') || friendlySrcs(G, pi).some(x => C(x).fx.statics.some(s => s.k === 'allPlayOpen'));
      G.bfs.forEach((b, i) => {
        if (dests.includes(i)) return;
        if (open && b.ctrl === null && !all(G, x => x.zone === 'bf' && x.bf === i && isUnit(x)).length) dests.push(i);
        else if (st('playOccEnemy') && b.ctrl !== null && isEnemy(G, pi, b.ctrl) && enemyUnitsAt(G, i, pi).length) dests.push(i);
        else if (p.caressTn === G.tn) dests.push(i); // Last Caress
        else if (hasSt(G, pi, 'arachAll') && enemyUnitsAt(G, i, pi).length === 1 && all(G, x => inPlay(x) && isUnit(x) && x.zone === 'bf' && x.bf === i).length === 1) dests.push(i); // Arachnoid Horror
      });
    }
    const warden = all(G, x => inPlay(x) && !x.fd && x.zone === 'bf' && isEnemy(G, x.ctl, pi) && C(x).fx.statics.some(s => s.k === 'wardenBase')).length > 0;
    for (const d of dests) {
      if (d !== 'base' && bfStat(G, d, 'noPlayHere').length) continue;
      if (d !== 'base' && warden) continue; // Mageseeker Warden
      if (c.fx.statics.some(s => s.k === 'onlyConq') && !(d !== 'base' && p.cqBf && p.cqBf.tn === G.tn && p.cqBf.list.includes(d))) continue; // Perched Grimwyrm
      push({ dest: d }, false);
      if (c.kw.accelerate || p.accelTn === G.tn) push({ dest: d }, true);
    }
    // round 20: Dragon Roost ("Any player may pay {A}{A} as an additional cost to play a Dragon. If they do, they play it to this battlefield.")
    if (win === 'main' && (c.tags || []).includes('Dragon')) G.bfs.forEach((b, i) => { if (dests.includes(i) || !bfStat(G, i, 'roost').length || warden) return; push({ dest: i, roost: true }, false); if (c.kw.accelerate || p.accelTn === G.tn) push({ dest: i, roost: true }, true); });
  } else if (c.type === 'G') {
    if (c.kw.deploy) { for (const d of G.bfs.map((b, i) => i).filter(i => G.bfs[i].ctrl === pi || (G.bfs[i].ctrl === null && !allyBlocked(G, pi, i)))) push({ dest: d }, false); }
    else push({ dest: 'base' }, false);
  } else if (c.type === 'S') {
    push({ dest: -1 }, false);
    if (seraSt(G, pi)) push({ dest: -1 }, false, { sera: true });
  }
  if (c.kw.hidden && win === 'main' && !fromTrash) for (const d of myBfs) {
    if (all(G, x => x.fd && x.zone === 'bf' && x.bf === d && x.ctl === pi).length >= hideCap(G, pi, d)) continue; // one hidden card per battlefield (round 19)
    if (can(false, true)) out.push({ dest: d, hide: true });
    if (hasSt(G, pi, 'hideE') && can(false, true, false, false, { hideE: true })) out.push({ dest: d, hide: true, hideE: true });
  }
  if (fromTrash) for (const x of out) x.flow = true;
  if (fromBan) for (const x of out) x.ban = true;
  return out;
}
/* extra ability costs: recycle cards from your trash, kill a friendly unit or gear, exhaust a friendly unit */
function gearCostT(o, cost) {
  if (cost.killFriend) return { side: 'friend', where: 'any', kinds: cost.killFriend === 'UG' ? ['U', 'G'] : [cost.killFriend], all: false, n: 1, upTo: false, notSelf: true };
  if (cost.exhFriend) return { side: 'friend', where: 'any', kinds: ['U'], all: false, n: 1, upTo: false, notExh: true, mighty: !!cost.exhFriend.mighty };
  return null;
}
function recTrashCands(G, pi, cost) { const r = cost.recTrash; return G.P[pi].trash.filter(u => G.O[u] && (!r.kind || C(G.O[u]).type === r.kind)); }
function banTrashCands(G, pi, cost) { const r = cost.banTrash; return G.P[pi].trash.filter(u => G.O[u] && r.kinds.includes(C(G.O[u]).type)); }
function equipCostOk(G, pi, o, ec) {
  if (ec.xp && (G.P[pi].xp || 0) < ec.xp) return false;
  if (!gearCostOk(G, pi, o, ec)) return false;
  if (ec.killFriend && all(G, x => inPlay(x) && isUnit(x) && x.ctl === pi).length < 2) return false; // one to kill, one to carry it
  if (C(o).kw.eqMightCut) return eqCands(G, pi, o, ec).length > 0;
  return !!planPay(G, pi, abilCost({ cost: ec }, G, pi, o));
}
function eqCut(G, pi, o, ec, u) { const k = abilCost({ cost: ec }, G, pi, o); return Object.assign({}, k, { e: Math.max(0, (k.e || 0) - Math.max(0, might(G, G.O[u]))) }); }
function eqCands(G, pi, o, ec) { return all(G, x => inPlay(x) && isUnit(x) && x.ctl === pi).map(x => x.uid).filter(u => planPay(G, pi, eqCut(G, pi, o, ec, u))); }
function gearCostOk(G, pi, o, cost) {
  if (cost.recTrash && recTrashCands(G, pi, cost).length < cost.recTrash.n) return false;
  if (cost.banTrash && banTrashCands(G, pi, cost).length < cost.banTrash.n) return false;
  const t = gearCostT(o, cost);
  if (t && !cands(G, { t, src: o.uid, ctl: pi, here: -1 }).length) return false;
  return true;
}
/* which cards to recycle from the trash to pay a cost: keep spells you could still cast with Flow and your champion,
   then the cheapest and oldest go first */
function pickRecycle(G, pi, cost) {
  const val = u => { const o = G.O[u], c = C(o); return (c.kw && c.kw.flow ? 100 : 0) + (c.sup === 'Champion' ? 50 : 0) + (c.e || 0) + (c.p || 0); };
  return recTrashCands(G, pi, cost).map((u, i) => ({ u, i, v: val(u) })).sort((a, b) => a.v - b.v || a.i - b.i).slice(0, cost.recTrash.n).map(x => x.u);
}
/* round 19: abilities a card has from other cards (Heartening Soul, Forge of the Fluft, Heimerdinger, Inventor, Dominus) */
const SOUL_AB = { cost: { e: 0, p: {}, any: 0, tap: true }, ops: [{ op: 'might', n: 3, t: { side: 'any', kinds: ['U'], where: 'any', n: 1 } }], manual: [], text: '{T}: Give a unit +3 {M} this turn. (Heartening Soul)' };
const FLUFT_AB = { cost: { e: 0, p: {}, any: 0, tap: true }, ops: [{ op: 'fluftAttach' }], manual: [], text: '{T}: Attach an Equipment you control to a unit you control. (Forge of the Fluft)' };
const DOM_AB = { cost: { e: 0, p: {}, any: 2 }, ops: [{ op: 'ready', t: { self: true } }], manual: [], text: '{A}{A}: Ready me. (Dominus)' };
// Each ability with where it comes from (null for the card's own), so a borrowed one can be named after its card (Dec 31: Heimerdinger)
function abilsInfo(G, o) {
  const own = C(o).fx.abilities, ex = [], from = [];
  if (o.zone === 'legend') {
    if (all(G, x => inPlay(x) && !x.fd && x.ctl === o.ctl && C(x).fx.statics.some(s => s.k === 'soulLegend')).length) { ex.push(SOUL_AB); from.push('Heartening Soul'); }
    if (G.bfs.some((b, i) => b.ctrl === o.ctl && bfStat(G, i, 'fluft').length)) { ex.push(FLUFT_AB); from.push('Forge of the Fluft'); }
  }
  if (inPlay(o) && C(o).fx.statics.some(s => s.k === 'heimer')) for (const x of all(G, y => y.uid !== o.uid && y.ctl === o.ctl && !y.fd && (inPlay(y) || y.zone === 'legend'))) for (const a of C(x).fx.abilities) if (a.cost.tap && !ex.includes(a) && !own.includes(a)) { ex.push(a); from.push(C(x).name); }
  if (o.domTn === G.tn) { ex.push(DOM_AB); from.push('Dominus'); }
  return { list: ex.length ? own.concat(ex) : own, from: own.map(() => null).concat(from) };
}
function abilsOf(G, o) { return abilsInfo(G, o).list; }
// what the app shows for ability i of a card: its text, and the card it's borrowed from (null for its own)
function abilityInfo(G, uid, i) { const o = G.O[uid]; if (!o || String(i).startsWith('equip')) return null; const x = abilsInfo(G, o), a = x.list[i]; if (!a) return null; return { text: String(a.text || '').replace(/\s*\((Heartening Soul|Forge of the Fluft|Dominus)\)\s*$/, ''), from: x.from[i], emp: !!a.emp }; }
function abilityOptions(G, pi, uid) {
  const o = G.O[uid], win = window_(G, pi);
  if (!o || !win || o.ctl !== pi || o.fd) return [];
  if (!(o.zone === 'legend' || inPlay(o))) return [];
  const p = G.P[pi], res = [];
  abilsOf(G, o).forEach((a, i) => {
    if (a.cost.tap && o.exh) return;
    if (a.emp && o.emp && !(isKayle(o) && (o.empN || 1) < 3)) return;
    if (a.empOnly && !o.emp) return;
    if (a.cost.disemp && !o.emp) return;
    if (a.cost.unbuffSelf && !o.buff) return;
    if (a.cost.discardType && !p.hand.some(u => C(G.O[u]).type === a.cost.discardType)) return;
    const fast = a.speed || a.ops.some(x => x.op === 'add');
    if (win !== 'main' && !fast) return;
    if (win === 'reaction' && a.speed === 'action') return;
    if (a.cost.discard && p.hand.length < a.cost.discard) return;
    if (a.cost.xp && p.xp < a.cost.xp) return;
    if (!gearCostOk(G, pi, o, a.cost)) return;
    if (a.legion && !p.played) return;
    if (/only if you've played an Equipment this turn/i.test(a.restrict || '') && p.equipmentPlayTn !== G.tn &&
        !(G.plays || []).some(play => !play.so && !play.hand && play.pi === pi && play.tn === G.tn && isEquip({ c: play.c }))) return;
    if (a.minXp && p.xp < a.minXp) return;
    if (a.restrict && /Legion|played (?:a|another) card/i.test(a.restrict + a.text) && !p.played) return;
    if (a.restrict && /only during showdowns/i.test(a.restrict) && !G.sd) return;
    if (a.restrict && /only while I'm at a battlefield/i.test(a.restrict) && o.zone !== 'bf') return;
    if (a.restrict && /only once each turn/i.test(a.restrict) && o.abTn && o.abTn[i] === G.tn) return; // round 16
    if (a.restrict && /only if unattached/i.test(a.restrict) && o.att) return; // round 27: The Zero Drive
    if (!planPay(G, pi, abilCost(a, G, pi, o))) return;
    res.push(i);
  });
  if (C(o).kw.equipCost && inPlay(o) && !o.oriU && win === 'main' && // round 28: a unit can't be attached, so Equip on Orianna's gear-unit would do nothing (riftboundfaq, Lady of Clockwork)
     baseUnits(G, pi).concat(all(G, x => x.zone === 'bf' && x.ctl === pi && isUnit(x))).length) {
    // round 23: equip costs with extras (exhaust or kill a friendly unit, recycle, XP), a second way to pay (Blade of the Exile),
    // and Hextech Gauntlets ("This ability's Energy cost is reduced by the Might of the unit you choose")
    for (const [id, ec] of [['equip', C(o).kw.equipCost], ['equip2', C(o).kw.equipAlt]]) if (ec && equipCostOk(G, pi, o, ec)) res.push(id);
  }
  return res;
}
/* battlefield abilities a player can use now: [{ bf, uid?, label }] (Black Market: pay {A}{A} to draw 1 once per turn;
   Gardens of Becoming: exhaust a unit of yours there to gain 1 XP) */
function bfAbilOptions(G, pi) {
  const out = [];
  if (window_(G, pi) !== 'main' || G.turn !== pi) return out;
  G.bfs.forEach((b, i) => {
    const A = CARDS[b.c].fx.bfAbil; if (!A) return;
    if (!A.anyone && !A.tapUnit && b.ctrl !== pi) return;
    if (A.once && G.P[pi].bfUsed && G.P[pi].bfUsed[i] === G.tn) return;
    if (A.cost && !planPay(G, pi, abilCost({ cost: A.cost }))) return;
    if (A.tapUnit) { for (const o of unitsAt(G, i, pi)) if (!o.exh) out.push({ bf: i, uid: o.uid, label: `Exhaust ${nm(o)}: ${A.text.split(': ')[1]}` }); return; }
    out.push({ bf: i, label: A.text });
  });
  return out;
}
function useBfAbil(G, pi, bf, uid) {
  const ok = bfAbilOptions(G, pi).find(x => x.bf === bf && (x.uid === undefined || x.uid === uid));
  if (!ok) return { err: 'That battlefield ability isn\'t available.' };
  const A = CARDS[G.bfs[bf].c].fx.bfAbil, p = G.P[pi];
  let paid = '';
  if (A.cost) { const plan = planPay(G, pi, abilCost({ cost: A.cost })); paid = doPay(G, pi, plan); }
  if (A.tapUnit) exhaustObj(G, G.O[uid]);
  if (A.once) { p.bfUsed = p.bfUsed || {}; p.bfUsed[bf] = G.tn; }
  log(G, `${G.names[pi]} uses ${CARDS[G.bfs[bf].c].name}${paid ? ' (' + paid + ')' : ''}.`, pi);
  queueBf(G, bf, A.ops, pi);
}
function moveOptions(G, pi, uid) {
  const o = G.O[uid];
  if (window_(G, pi) !== 'main' || !o || o.ctl !== pi || !inPlay(o) || !isUnit(o) || o.exh || o.stunMove) return [];
  if (o.noMoveTn === G.tn) return []; // Hunker Down: "It can't move this turn."
  if (o.zone === 'base') return G.bfs.map((b, i) => i).filter(i => !allyBlocked(G, pi, i));
  const r = bfStat(G, o.bf, 'noBaseMove').length || noBaseMove(G, o) ? [] : ['base'];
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
  return ab.some(o => abilityOptions(G, pi, o.uid).some(i => !String(i).startsWith('equip') && !abilsOf(G, o)[i].ops.every(x => x.op === 'add')));
}

/* ------------------------------------------------------------ actions */
function act(G, pi, a) {
  try {
    meta(G); karmaSnap(G); richesSnap(G);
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
    case 'bfAbility': return useBfAbil(G, pi, a.bf, a.uid);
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
    const ok = u => p.hand.includes(u) && (!P.only || C(G.O[u]).type === P.only);
    let pick = a.auto ? botDiscard(G, pi, P.n, P.only) : (a.uids || []).filter(ok);
    if (pick.length !== Math.min(P.n, p.hand.filter(ok).length)) return { err: `Choose ${P.n} ${P.only === 'S' ? 'spell' : 'card'}${P.n > 1 ? 's' : ''} to discard.` };
    for (const u of pick) discardCard(G, pi, u);
    G.pend = null; return;
  }
  if (P.kind === 'target' && P.what === 'settPick') return settAnswer(G, pi, P, a.auto ? settBest(G, P) : (a.uids || []).filter(u => P.cands.includes(u)).slice(0, 1));
  if (P.kind === 'target') {
    let pick = a.uids || [];
    if (a.auto) pick = botTargets(G, pi, P);
    pick = pick.filter(u => P.cands.includes(u));
    if (!pick.length && !P.upTo) return { err: 'Choose a target.' };
    if (pick.length > P.n) pick = pick.slice(0, P.n);
    if (P.sameLocation && (new Set(pick).size !== pick.length || pick.some(u => !sameLocation(G.O[u], G.O[pick[0]])))) return { err: 'Choose distinct units at the same location.' };
    if (P.sameCtl && pick.some(u => G.O[u].ctl !== G.O[pick[0]].ctl)) return { err: 'Choose units with the same controller.' };
    if (P.maxTotM !== undefined && pick.reduce((s, u) => s + might(G, G.O[u]), 0) > P.maxTotM) return { err: `Their total might must be ${P.maxTotM} or less.` };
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
  if (P.kind === 'showoff') {
    const u = a.auto ? botShowOff(G, pi, P) : (a.uids || [])[0];
    if (u !== undefined && u !== null && !P.cands.includes(u)) return { err: 'Choose one of the highlighted cards, or don\'t show off.' };
    G.pend = null; resolveShowOff(G, pi, P, u); return;
  }
  if (P.kind === 'handpick') {
    const u = a.auto ? botHandPick(G, pi, P) : (a.uids || [])[0];
    if (u !== undefined && u !== null && !P.ok.includes(u)) return { err: 'Choose one of the highlighted cards.' };
    if ((u === undefined || u === null) && P.ok.length && !P.may && !a.auto) return { err: 'Choose a card from their hand.' };
    G.pend = null; resolveHandPick(G, pi, P, u); return;
  }
  if (P.kind === 'predict') {
    const ans = a.auto ? botPredict(G, pi, P) : { recycle: Array.isArray(a.recycle) ? a.recycle : [], order: Array.isArray(a.order) ? a.order : [] };
    G.pend = null; resolvePredict(G, pi, P, ans); return;
  }
  if (P.kind === 'dmg') {
    let res;
    if (a.auto || !a.order) res = Object.fromEntries(assign(G, P.total, P.cands.map(u => G.O[u]).filter(Boolean), P.role, P.exec));
    else { const r = dmgCheck(P, a.order); if (r.err) return r; res = r.res; }
    const T = Object.entries(res).filter(([u, n]) => n > 0).map(([u, n]) => `${n} to ${nm(G.O[u])}`);
    log(G, `${G.names[pi]} assigns ${T.join(', ')}.`, pi);
    G.cmb[P.key] = res; G.pend = null; combatStep(G); return;
  }
  if (P.kind === 'dest') {
    const d = P.dests.find(x => String(x) === String(a.auto ? botDest(G, pi, G.O[P.uid], P.dests) : a.dest));
    if (d === undefined) return { err: 'Choose one of the highlighted places.' };
    G.pend = null;
    for (const u of P.uids || [P.uid]) { const o = G.O[u]; if (o && inPlay(o)) moveUnitBy(G, pi, o, d, P.src && G.O[P.src] ? nm(G.O[P.src]) : 'Effect'); }
    return;
  }
  if (P.kind === 'moveEq') return resolveMoveEq(G, pi, P, a.auto ? botMoveEq(G, pi, P) : a);
  if (P.kind === 'equip') {
    const u = (a.uids || [])[0]; if (!P.cands.includes(u)) return { err: 'Choose a unit.' };
    if (P.ecPay) { const g = G.O[P.gear], ec = P.ecPay === 'equip2' ? C(g).kw.equipAlt : C(g).kw.equipCost, plan = planPay(G, pi, eqCut(G, pi, g, ec, u)); if (!plan) return { err: 'You can\'t pay for that unit.' }; const paid = doPay(G, pi, plan); G.P[pi].pfTn = G.tn; if (paid) log(G, `${G.names[pi]} pays ${paid} to equip ${C(g).name}.`, pi); }
    attach(G, P.gear, u); G.pend = null; return;
  }
  return { err: 'Unknown choice.' };
}
/* banish a card that isn't on the board (from the chain, trash or hand): it goes to its owner's banished pile */
function banishCard(G, o, why) {
  const p = G.P[o.own];
  for (const k of ['hand', 'trash', 'deck']) { const a = p[k] || [], j = a.indexOf(o.uid); if (j >= 0) a.splice(j, 1); }
  o.flowed = false; o.flowTn = undefined; o.zone = 'banish'; (p.banish = p.banish || []).push(o.uid);
  log(G, `${C(o).name} is banished${why ? ` (${why})` : ''}.`, o.own);
  // Zed, Master of Shadows: "When you banish a card you own, empower me."
  for (const x of friendlySrcs(G, o.own)) if (!x.emp && C(x).fx.statics.some(s => s.k === 'banishEmp')) empower(G, x, o.own);
}
function discardCard(G, pi, u) {
  const p = G.P[pi]; p.hand.splice(p.hand.indexOf(u), 1);
  const o = G.O[u]; resetObj(o); o.zone = 'trash'; p.trash.push(u); p.discTn = G.tn; G.lastDisc = u;
  log(G, `${G.names[pi]} discards ${nm(o)}.`, pi);
  // round 9: Jinx, Rebel ("When you discard one or more cards, ready me and give me +1 {M} this turn.")
  if (G.O) for (const x of all(G, y => inPlay(y) && !y.fd && isUnit(y) && y.ctl === pi && C(y).fx.statics.some(st => st.k === 'discardReady'))) if (!G.q.some(q => q.op === 'jinx' && q.src === x.uid)) G.q.unshift({ op: 'jinx', src: x.uid, ctl: pi, here: -1 });
  // round 8: "When you discard me ..." (Mask Mother), "When this is ... discarded ..." (Scrapheap)
  const dops = C(o).fx.discard; if (dops && dops.length) { const n0 = G.q.length; queueOps(G, withUid(dops, u), null, pi, -1); for (let k = n0; k < G.q.length; k++) G.q[k].via = C(o).name; }
}

function play(G, pi, a) {
  const o = G.O[a.uid];
  const opts = playOptions(G, pi, a.uid);
  const opt = opts.find(x => String(x.dest) === String(a.dest) && !!x.accel === !!a.accel && !!x.hide === !!a.hide && !!x.reveal === !!a.reveal && !!x.addl === !!a.addl && !!x.repeat === !!a.repeat && !!x.sera === !!a.sera && !!x.hideE === !!a.hideE && String(x.vk) === String(a.vk) && String(x.vu) === String(a.vu));
  const flowed = !!(opt && opt.flow);
  if (!opt) return { err: 'You can\'t play that right now.' };
  const p = G.P[pi], c = C(o), win = window_(G, pi);
  let paid = '', spent = 0;
  o.so = undefined;
  if (!opt.reveal) {
    const cost = playCost(G, pi, o, opt.accel, opt.hide, opt.addl, opt.repeat, opt); spent = cost.e || 0; if (c.type === 'S' && spent >= 4) p.bigSpTn = G.tn; // Jhin, Meticulous Killer
    const plan = planPay(G, pi, cost);
    paid = doPay(G, pi, plan);
    if (opt.sera) {
      const L = legendsOf(G, pi).find(x => !x.exh && C(x).fx.statics.some(s => s.k === 'sera')), st = seraSt(G, pi); exhaustObj(G, L);
      const us = all(G, x => inPlay(x) && isUnit(x) && x.ctl === pi && !x.exh).sort((x, y) => (x.zone === 'base' ? 0 : 1) - (y.zone === 'base' ? 0 : 1) || might(G, x) - might(G, y)).slice(0, st.units);
      for (const u of us) exhaustObj(G, u);
      log(G, `${G.names[pi]} exhausts ${C(L).name.split(',')[0]} and ${us.map(nm).join(', ')} to make ${c.name} cost ${st.n} less.`, pi);
    }
    if (o.zone === 'hand') p.hand.splice(p.hand.indexOf(o.uid), 1);
    else if (flowed) { p.trash.splice(p.trash.indexOf(o.uid), 1); }
    else if (opt.ban) { p.banish.splice(p.banish.indexOf(o.uid), 1); o.bpPi = undefined; }
    if (opt.addl) payAddl(G, pi, o);
    if (c.fx.vc && (opt.vk || opt.vu)) payVc(G, pi, o, opt);
    if (opt.repeat) { const rk = repCost(G, pi, o); if (rk && rk.discard) G.q.push({ op: 'discard', n: rk.discard, src: o.uid, ctl: pi, here: -1 }); } // round 21: Square Up
  } else if (opt.accel) {
    const ac = doPay(G, pi, planPay(G, pi, accelCost(G, pi, c)));
    log(G, `${G.names[pi]} pays to accelerate ${c.name} (Rek'Sai)${ac ? ' (' + ac + ')' : ''}.`, pi);
  }
  const legionOn = p.played > 0; o.legOn = legionOn;
  if (c.type === 'S' && !opt.hide) {
    o.tomeB = 0; if (p.tomeTn === G.tn && p.tomeN) { o.tomeB = p.tomeN; p.tomeN = 0; log(G, `Ravenborn Tome: ${c.name} deals ${o.tomeB} Bonus Damage.`, pi); }
    if (p.spTn !== G.tn) { p.spTn = G.tn; p.spN = 0; } p.spN++; // Crumbling Sands
    if (p.repNext === G.tn) p.repNext = undefined; // Temporal Portal, The Academy
    G.bfs.forEach((b, i) => { if (bfStat(G, i, 'hallSpell').length && unitsAt(G, i, pi).length) G.q.push({ op: 'mayDo', label: `Abandoned Hall: give a unit you control there +1 might this turn?`, yes: 'Give +1', ops: [{ op: 'might', n: 1, t: { side: 'friend', where: 'here', kinds: ['U'], all: false, n: 1, upTo: false } }], src: null, ctl: pi, here: i, via: 'Abandoned Hall' }); });
  }
  if (!opt.hide && opt.dest !== undefined && opt.dest !== 'base' && +opt.dest >= 0 && (c.type === 'U' || c.type === 'G') && G.bfs[+opt.dest] && bfStat(G, +opt.dest, 'huntCircle').length && G.turn === pi) (p.hcTn = p.hcTn || {})[opt.dest] = G.tn; // Hunters' Circle
  p.played++; playedHooks(G, pi, o, opt.hide ? null : opt.dest);
  if (p.played === 1 && all(G, x => x.uid !== o.uid && inPlay(x) && !x.fd && x.ctl === pi && x.zone === 'bf' && C(x).fx.statics.some(s => s.k === 'heron')).length) { p.heronTn = G.tn; log(G, `Astral Heron: the next card ${G.names[pi]} plays this turn costs {2}{A}{A} less.`, pi); } else if (p.played > 1 && p.heronTn === G.tn) p.heronTn = undefined; // Astral Heron
  if (all(G, x => inPlay(x) && !x.fd && x.ctl === pi && C(x).fx.statics.some(st => st.k === 'zpi')).length) for (const z of all(G, x => x.uid !== o.uid && inPlay(x) && !x.fd && x.ctl === pi && C(x).fx.statics.some(st => st.k === 'zpi'))) G.q.push({ op: 'draw', n: 2, src: z.uid, ctl: pi, here: -1, via: C(z).name }); // Zero Point Inflection
  for (const gb of all(G, x => x.uid !== o.uid && inPlay(x) && !x.fd && x.ctl === pi && C(x).fx.statics.some(st => st.k === 'guidebot'))) if ((c.e || 0) > (gb.mb !== undefined ? gb.mb : C(gb).m)) { if (gb.mbTn !== G.tn) gb.mbPrev = gb.mb; gb.mb = c.e || 0; gb.mbTn = G.tn; log(G, `${nm(gb)}'s base might becomes ${gb.mb} this turn.`, pi); } // round 16: Piltovan Guidebot
  if (!opt.hide && (c.e || 0) >= 7) for (const u of p.trash.slice()) { const x = G.O[u]; for (const st of C(x).fx.statics) if (st.k === 'big7') G.q.push({ op: 'mayPay', cost: st.cost, ops: [{ op: 'playThis', uid: u, after: st.after }], src: u, ctl: pi, here: -1, via: C(x).name }); } // round 15
  if (opt.hide) {
    o.zone = 'bf'; o.bf = opt.dest; o.fd = true; o.hidTurn = G.tn; o.ctl = pi;
    log(G, `${G.names[pi]} hides a card at ${CARDS[G.bfs[opt.dest].c].name}${paid ? ' (' + paid + ')' : ''}.`, pi);
    // Bandle Scouts' Academy: "When you hide a card here, play a Gold gear token exhausted."
    for (const s of bfStat(G, opt.dest, 'bfHide')) queueBf(G, opt.dest, s.ops, pi);
    // round 9: Katarina, Reckless ("When you hide a card, ready me.")
    for (const x of all(G, y => inPlay(y) && !y.fd && y.exh && y.ctl === pi && C(y).fx.statics.some(st => st.k === 'hideReady'))) { x.exh = false; log(G, `${nm(x)}: ${G.names[pi]} hid a card, so it readies.`, pi); }
    return;
  }
  const wasFd = o.fd; if (wasFd) { o.fd = false; } o.wasFd = !!wasFd;
  if (c.type === 'G' && !o.tok) p.forgeTn = G.tn;
  if (wasFd || flowed || opt.ban) notHandPlayed(G, pi);
  // every card played face up is shown to the table; the list lets players re-read recent plays
  G.plays = G.plays || []; G.plays.push({ id: (G.playN = (G.playN || 0) + 1), c: o.c, pi, tn: G.tn }); if (G.plays.length > 24) G.plays.shift();
  const tail = (flowed ? (c.type === 'U' ? ' from the trash' : ' from the trash with Flow') : opt.ban ? ' from banishment' : '') + (paid ? ` (${paid})` : wasFd ? ' from face down, free' : '');
  playWatch(G, pi, o, wasFd);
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
    const ready = !c.fx.entersExh && (opt.accel || selfEntersReady(G, pi, o) || (opt.addl && c.fx.addl.ready));
    o.exh = !ready; if (p.accelTn === G.tn) p.accelTn = undefined; // Firelights' Hideout
    if (p.caressTn === G.tn) { p.caressTn = undefined; G.q.push({ op: 'buff', t: { self: true }, src: o.uid, ctl: pi, here: -1, via: 'Last Caress' }); } // Last Caress
    if (p.namiTn === G.tn) { p.namiTn = undefined; o.exh = false; G.q.push({ op: 'buff', t: { self: true }, src: o.uid, ctl: pi, here: -1, via: 'Nami, Headstrong' }); log(G, `Nami, Headstrong: ${nm(o)} enters ready and is buffed.`, pi); } // round 17
    if (p.ekko === G.tn) { p.ekko = null; o.ekkoKill = G.tn; log(G, `${c.name} will die at the end of the turn (Ekko).`, pi); }
    if (p.nextReady === G.tn) { p.nextReady = null; if (ready) log(G, `${c.name} enters ready (Sun Disc).`, pi); }
    log(G, `${G.names[pi]} plays ${c.name}${opt.accel ? ' (accelerated)' : ''} to ${o.zone === 'base' ? 'base' : CARDS[G.bfs[o.bf].c].name}${tail}.`, pi);
    starSpring(G, pi, o);
    if (c.fx.statics.some(s => s.k === 'anyDmgKills')) vfx(G, { k: 'elder', uid: o.uid, by: pi });
    else if ((c.tags || []).includes('Dragon')) vfx(G, { k: 'dragon', uid: o.uid, by: pi }); // every other Dragon swoops in (screens draw it in its card's colors)
    if (c.fx.showOff) queueOps(G, [{ op: 'showoff' }], o, pi);
    let chained = false;
    if (c.fx.play && (!c.fx.legion || legionOn)) chained = playTrigger(G, pi, o, c.fx.play) || chained;
    if (c.fx.addl) queueOps(G, opt.addl ? c.fx.addl.paid : c.fx.addl.unpaid, o, pi);
    // [Weaponmaster]: you may Equip one of your Equipment to me for {A} less, even if it's already attached
    if ((c.kwl || []).includes('Weaponmaster')) queueOps(G, [{ op: 'moveEq', from: 'any', to: 'self', may: true, wm: true }], o, pi);
    manualNote(G, o, 'play');
    playedTag(G, pi, o);
    unitPlayedWatch(G, pi, o);
    legendFirst(G, o);
    bfPlayed(G, pi, o);
    // a unit played into a combat that's on (Ambush) joins it as an attacker or defender, so its "When I attack" or
    // "When I defend" triggers (Vi, Peacekeeper) fire (riftjudge #10034)
    if (o.zone === 'bf' && G.sd && G.sd.combat && G.sd.bf === o.bf) lateJoin(G, o);
    // Vex, Apathetic: "When an opponent plays a unit while I'm at a battlefield, stun it. They can't move it this turn."
    for (const x of all(G, x => inPlay(x) && !x.fd && x.zone === 'bf' && isEnemy(G, x.ctl, pi) && C(x).fx.statics.some(s => s.k === 'stunPlayed'))) { stunObj(G, o, x.ctl, C(x).name, false); o.stunMove = true; }
    // a unit played into an ongoing showdown joins it; a unit played to a contested battlefield outside one starts one
    if (o.zone === 'bf' && !G.sd && G.phase === 'main' && enemyUnitsAt(G, o.bf, pi).length) { if (chained) G.sdQ = { bf: o.bf, att: pi }; else startShowdown(G, o.bf, pi); }
    // played to an open battlefield: nobody holds it, so the arrival is answered like a move there (and conquers if unanswered)
    else if (o.zone === 'bf' && !G.sd && G.phase === 'main' && G.bfs[o.bf].ctrl === null && !c.fx.addBf) { if (chained) G.sdQ = { bf: o.bf, att: pi }; else startShowdown(G, o.bf, pi); }
    // Baron Nashor entering the new Baron Pit contests it: that stages a showdown there (riftboundfaq, Baron Nashor rulings)
    else if (o.zone === 'bf' && c.fx.addBf && G.phase === 'main' && G.bfs[o.bf].ctrl === null) { log(G, `${c.name} contests ${CARDS[G.bfs[o.bf].c].name}: a showdown starts there.`, pi); if (chained || G.sd) G.sdQ = { bf: o.bf, att: pi }; else startShowdown(G, o.bf, pi); }
  } else if (c.type === 'G') {
    o.zone = opt.dest === 'base' ? 'base' : 'bf'; o.bf = opt.dest === 'base' ? -1 : +opt.dest; o.ctl = pi; o.exh = !!c.fx.entersExh;
    log(G, `${G.names[pi]} plays ${c.name}${c.fx.entersExh ? ' (it enters exhausted)' : ''}${tail}.`, pi);
    if (!o.tok && oriOk(G, pi)) G.P[pi].oriTn = G.tn; // Orianna, Mechanical Marvel
    // round 18: Ravenbloom Prefect ("When an opponent plays a gear, you may banish me to banish it.")
    for (const x of all(G, y => inPlay(y) && !y.fd && isEnemy(G, y.ctl, pi) && C(y).fx.statics.some(s => s.k === 'prefect'))) G.q.push({ op: 'mayDo', label: `banish Ravenbloom Prefect to banish ${c.name}?`, yes: 'Banish both', ops: [{ op: 'prefect', uid: o.uid }], src: x.uid, ctl: x.ctl, here: -1, botIf: (c.e || 0) >= 3 });
    if (c.fx.showOff) queueOps(G, [{ op: 'showoff' }], o, pi);
    if (c.fx.play) playTrigger(G, pi, o, c.fx.play);
    if (c.fx.addl) queueOps(G, opt.addl ? c.fx.addl.paid : c.fx.addl.unpaid, o, pi);
    if (c.kw.quickdraw || (wasFd && c.fx.statics.some(s => s.k === 'fdAttach')) || (c.kw.equipCost !== undefined && hasSt(G, pi, 'jaxQD'))) beginEquip(G, pi, o);
    manualNote(G, o, 'play');
    bfPlayed(G, pi, o);
    bigPlayWatch(G, pi, o, 'gear');
    // Jarvan IV, Exemplar of Demacia: "When you play a gear with [Deploy], you may exhaust me and pay {A} to move a friendly unit to that battlefield."
    if (c.kw.deploy && o.zone === 'bf') for (const x of friendlySrcs(G, pi)) if (!x.exh && C(x).fx.statics.some(s => s.k === 'deployMove')) G.q.push({ op: 'mayExhaust', what: `move a friendly unit to ${CARDS[G.bfs[o.bf].c].name}`, cost: { e: 0, p: {}, any: 1 }, ops: [{ op: 'moveToHere', t: { side: 'friend', where: 'any', kinds: ['U'], all: false, n: 1, upTo: false, notHere: true } }], src: x.uid, ctl: pi, here: o.bf });
  } else {
    o.zone = 'chain'; o.ctl = pi; o.fromHand = !wasFd && !flowed && !opt.ban; o.flowed = flowed;
    G.chain.push({ uid: o.uid, ctl: pi, here: wasFd ? o.bf : -1, addl: !!opt.addl, repeat: !!opt.repeat }); castPickQ(G);
    if (!G.chainStart && G.chainStart !== 0) G.chainStart = pi;
    log(G, `${G.names[pi]} casts ${c.name}${opt.repeat ? ' with Repeat' : ''}${tail}.`, pi);
    // Jhin, Virtuoso: "When you play a spell, if you spent {4} or more, you may banish it." (it's banished as it resolves)
    o.jhin = spent >= 4 && !flowed && hasSt(G, pi, 'jhin'); o.irelCut = false;
    if (spent >= 4) p.spell4Tn = G.tn; // Prepared Neophyte
    if (p.nsCut && p.nsCut.tn === G.tn) p.nsCut = null; // Raging Firebrand's cut is used up
    for (const x of friendlySrcs(G, pi)) for (const s of C(x).fx.statics) if (s.k === 'spellSpent' && spent >= s.min) { log(G, `${nm(x)}: ${G.names[pi]} spent ${spent} on a spell.`, pi); queueOps(G, s.ops, x, pi); } // Revna
    if (isEnemy(G, G.turn, pi)) gearWatch(G, pi, 'spellOppTurn', o);
    // Lux, Lady of Luminosity: "When you play a spell that costs {5} or more, draw 1."
    for (const x of friendlySrcs(G, pi)) for (const s of C(x).fx.statics) if (s.k === 'spellMin' && (c.e || 0) >= s.min) { log(G, `${nm(x)}: ${G.names[pi]} played a spell that costs ${s.min} or more.`, pi); queueOps(G, s.ops, x, pi); }
    // [Show Off] is chosen as the spell is played, before anyone can respond; what was shown is fixed from then on
    if (c.fx.showOff) G.q.push({ op: 'showoff', src: o.uid, ctl: pi, here: -1 });
    // Forgotten Library: "While you control this battlefield, when you play a spell, if you spent {4} or more, [Predict]."
    G.bfs.forEach((b, i) => { const f = CARDS[b.c].fx.bfSpell; if (f && b.ctrl === pi && spent >= f.min) { log(G, `${CARDS[b.c].name}: ${G.names[pi]} spent ${spent}, so they predict.`, pi); queueOps(G, f.ops, null, pi, i); for (let k = G.q.length - f.ops.length; k < G.q.length; k++) G.q[k].via = CARDS[b.c].name; } });
    G.prio = { pi: nextSeat(G, pi), top: pi, passes: 0 };
  }
}
/* round 6: Darius Trifarian (second card in a turn), Pit Crew (a gear), Cithria (another unit), Hold 'Em (played to a battlefield) */
function playedHooks(G, pi, o, dest) {
  const p = G.P[pi], c = C(o);
  if (dest != null && isEquip(o)) p.equipmentPlayTn = G.tn;
  if ((c.type === 'U' || c.type === 'G') && dest !== null && dest !== undefined && dest !== 'base') p.bfPlayTn = G.tn;
  for (const x of friendlySrcs(G, pi)) if (x.uid !== o.uid) for (const s of C(x).fx.statics) {
    if (s.k === 'secondCard' && p.played === 2) { log(G, `${nm(x)}: ${G.names[pi]} played a second card this turn.`, pi); queueOps(G, s.ops, x, pi); }
    if (s.k === 'gearReadyMe' && c.type === 'G' && isUnit(x) && x.exh) queueOps(G, [{ op: 'ready', t: { self: true } }], x, pi);
    if (s.k === 'playUnitBuffMe' && c.type === 'U' && isUnit(x)) queueOps(G, [{ op: 'buff', t: { self: true } }], x, pi);
    if (s.k === 'playCardMin' && (s.e ? (c.e || 0) >= s.e : (c.p || 0) >= s.p)) { log(G, `${nm(x)}: ${G.names[pi]} played ${c.name}.`, pi); queueOps(G, s.ops, x, pi); } // Sanctum Conservator, Yordle Explorer
  }
}
/* Viktor, Innovator: "When you play a card on an opponent's turn ..."; Black Market Broker, Evelynn, Katarina:
   "When you play a card from face down ..." */
function playWatch(G, pi, o, wasFd) {
  const p = G.P[pi], k = C(o).type;
  // Swain, Visionary: "if you've played a non-token unit, a non-token gear, and a spell this turn"
  if (!o.tok) { if (!p.kinds || p.kinds.tn !== G.tn) p.kinds = { tn: G.tn }; p.kinds[k] = true; }
  // Jayce, Brilliant Inventor: "the first time you play a non-token gear each turn, you may ready something besides me that's exhausted"
  if (k === 'G' && !o.tok && p.jayceTn !== G.tn) { p.jayceTn = G.tn; for (const x of all(G, y => inPlay(y) && !y.fd && y.ctl === pi && C(y).fx.statics.some(s => s.k === 'jayce'))) queueOps(G, JAYCE, x, pi); }
  for (const x of friendlySrcs(G, pi)) for (const s of C(x).fx.statics) {
    if (s.k === 'oppTurnPlay' && isEnemy(G, G.turn, pi)) { log(G, `${nm(x)}: ${G.names[pi]} played a card on an opponent's turn.`, pi); queueOps(G, s.ops, x, pi); }
    if (s.k === 'fdPlay' && wasFd && !(s.once && x.fdOnce === G.tn)) { if (s.once) x.fdOnce = G.tn; log(G, `${nm(x)}: ${G.names[pi]} played a card from face down.`, pi); queueOps(G, s.ops, x, pi); }
  }
}
const JAYCE = [{ op: 'ready', t: { side: 'friend', where: 'any', kinds: ['U', 'G'], all: false, n: 1, upTo: true, notSelf: true, exhausted: true } }];
/* Star Spring: "The first time a player plays a non-token unit here each turn, they may move another unit they control here to its base." */
function starSpring(G, pi, o) {
  if (o.zone !== 'bf' || o.tok) return;
  const b = G.bfs[o.bf]; if (!bfStat(G, o.bf, 'starSpring').length) return;
  b.ss = b.ss || {}; if (b.ss[pi] === G.tn) return; b.ss[pi] = G.tn;
  if (!unitsAt(G, o.bf, pi).some(x => x.uid !== o.uid)) return;
  G.q.push({ op: 'mayDo', label: 'Move another unit of yours here to base?', yes: 'Move one', ops: [{ op: 'recall', t: { side: 'friend', where: 'here', kinds: ['U'], all: false, n: 1, upTo: false, notUid: o.uid } }], src: null, via: CARDS[b.c].name, ctl: pi, here: o.bf });
}
/* "When this leaves the board" (Treasure Trove): the effect also happens when it's returned to hand or banished */
/* Fae Dragon: "When you spend a buff, play a Gold gear token exhausted." */
function spentBuff(G, pi) { for (const x of friendlySrcs(G, pi)) for (const s of C(x).fx.statics) if (s.k === 'spendBuff') queueOps(G, s.ops, x, pi); }
function leftBoard(G, o, ctl) {
  const c = C(o); if (!/leaves the board/i.test(c.text || '') || !(c.fx.death || []).length) return;
  log(G, `${c.name} left the board.`, ctl); queueOps(G, c.fx.death, null, ctl, -1);
  for (let k = G.q.length - c.fx.death.length; k < G.q.length; k++) G.q[k].via = c.name;
}
/* gear that may exhaust when something happens (Titanic Shrine, Fresh Beans, Chemtech Cask, Mistfall), and Blood Rose */
function gearWatch(G, pi, when, o) {
  for (const x of all(G, x => inPlay(x) && !x.fd && !x.exh && x.ctl === pi)) for (const s of C(x).fx.statics) {
    if (s.k !== 'mayExh' || s.when !== when) continue;
    const ops = s.ops.map(y => y.op === 'readyIt' ? Object.assign({}, y, { uid: o.uid }) : JSON.parse(JSON.stringify(y)));
    if (when === 'buff' && !(o && o.exh)) continue; // readying a ready unit does nothing
    G.q.push({ op: 'mayExhaust', what: when === 'buff' ? `ready ${nm(o)}` : s.what.charAt(0).toLowerCase() + s.what.slice(1), ops, cost: s.cost, src: x.uid, ctl: pi, here: -1 });
  }
}
function unitPlayedWatch(G, pi, o) {
  if (G.sd) gearWatch(G, pi, 'playSd', o);
  const m = might(G, o); if (all(G, x => inPlay(x) && isUnit(x) && x.uid !== o.uid && !x.fd).every(x => might(G, x) < m)) gearWatch(G, pi, 'playBiggest', o);
  for (const x of friendlySrcs(G, pi)) for (const s of C(x).fx.statics) {
    if (s.k === 'playUnitPay') G.q.push({ op: 'mayPay', cost: s.cost, ops: s.ops, src: x.uid, ctl: pi, here: -1 });
    // Rengar, Pridestalker: "When you play a unit, give a unit +1 {M} this turn."
    if (s.k === 'playUnitOps' && !(s.other && x.uid === o.uid)) { log(G, `${nm(x)}: ${G.names[pi]} played a unit.`, pi); queueOps(G, s.ops, x, pi); }
  }
  // [Vision]: "When you play me, look at the top card of your Main Deck. You may recycle it." (Gemcraft Seer and Forecaster grant it)
  if (kwOf(G, o, 'vision') && G.P[pi].deck.length) { log(G, `${nm(o)} has Vision.`, pi); G.q.push({ op: 'predict', n: 1, src: o.uid, ctl: pi, here: -1 }); }
  bigPlayWatch(G, pi, o, 'unit');
  // round 9: Rally the Troops ("When a friendly unit is played this turn, buff it."), Fanfare ("The next three times you play a unit this turn, draw 1.")
  const pp = G.P[pi];
  if (pp.rallyTn === G.tn) G.q.push({ op: 'buffUid', uid: o.uid, src: null, ctl: pi, here: -1, via: 'Rally the Troops' });
  if (pp.fanfare && pp.fanfare.tn === G.tn && pp.fanfare.n > 0) { pp.fanfare.n--; log(G, `Fanfare: ${G.names[pi]} played a unit, so they draw 1.`, pi); draw(G, pi, 1); }
}
/* Both triggers come from the same play, and their controller orders them: a legend's "you may exhaust me" trigger
   (Nasus, Curator of the Sands) resolves before the played card's "ready a friendly legend" (Heartening Soul), so the
   legend can exhaust for its effect and then be readied again. */
function legendFirst(G, o) {
  const r = G.q.findIndex(x => x.op === 'readyLegend' && x.src === o.uid); if (r < 0) return;
  const lg = G.q.filter((x, k) => k > r && x.op === 'mayExhaust' && G.O[x.src] && G.O[x.src].zone === 'legend');
  if (!lg.length) return;
  for (const x of lg) G.q.splice(G.q.indexOf(x), 1);
  G.q.splice(r, 0, ...lg);
}
/* Volibear, Relentless Storm ("When you play a [Mighty] unit, you may exhaust me to ..."), Nasus, Curator of the Sands
   ("When you play a unit, gear, or activated ability with Energy cost {7} or more, you may exhaust me to ...") */
function bigPlayWatch(G, pi, o, kind, e) {
  for (const x of friendlySrcs(G, pi)) for (const s of C(x).fx.statics) {
    if (s.k !== 'playUnitExh' || x.exh) continue;
    if (kind === 'gear' && !s.gear) continue;
    if (kind === 'abil' && !s.abil) continue;
    if (s.minM && !(kind === 'unit' && might(G, o) >= s.minM)) continue;
    if (s.minE && !((kind === 'abil' ? e : C(o).e) >= s.minE)) continue;
    G.q.push({ op: 'mayExhaust', what: s.what, ops: JSON.parse(JSON.stringify(s.ops)), src: x.uid, ctl: pi, here: -1 });
  }
}
/* A "When you play me" trigger that reaches other players' cards (Elder Dragon's 1 damage to each enemy) goes on the chain
   like an activated ability, so anyone can answer it with Reactions before it resolves. Triggers that only touch your
   own side resolve at once. Returns true when it went on the chain. */
function reachesOpp(ops) { return /"side":"(?:enemy|any)"|"op":"(?:handPick|revealHand|oppDiscard|burn)"/.test(JSON.stringify(ops)); }
function playTrigger(G, pi, o, ops) {
  const c = C(o);
  if (c.fx.showOff || !reachesOpp(ops)) { queueOps(G, ops, o, pi); return false; }
  G.chain.push({ uid: o.uid, ctl: pi, here: o.zone === 'bf' ? o.bf : -1, abil: 'play', ops }); castPickQ(G);
  if (!G.chainStart && G.chainStart !== 0) G.chainStart = pi;
  G.prio = { pi: nextSeat(G, pi), top: pi, passes: 0 };
  log(G, `${c.name}'s play effect goes on the chain. Players can respond with Reactions.`, pi);
  return true;
}
/* "When you play me or another Dragon, ...": your other cards on the board that watch for a tag */
function playedTag(G, pi, o) {
  const tags = C(o).tags || []; if (!tags.length) return;
  for (const x of friendlySrcs(G, pi)) if (x.uid !== o.uid) for (const s of C(x).fx.statics) if (s.k === 'playTag' && tags.includes(s.tag)) {
    log(G, `${C(x).name}: ${G.names[pi]} played another ${s.tag}.`, pi); queueOps(G, s.ops, x, pi);
  }
}
/* Rakelstake: "For each player, the first time they play a unit or gear here each turn, they [Predict]." */
function bfPlayed(G, pi, o) {
  if (o.zone !== 'bf' || !G.bfs[o.bf]) return;
  if (isUnit(o) && bfStat(G, o.bf, 'playBuff').length) queueBf(G, o.bf, [{ op: 'mayPay', cost: { e: 1, p: {}, any: 0 }, ops: [{ op: 'buffUid', uid: o.uid }] }], pi);
  const b = G.bfs[o.bf], f = CARDS[b.c].fx.bfPlayFirst; if (!f) return;
  G.bfFirst = G.bfFirst || {}; const k = o.bf + ':' + pi;
  if (G.bfFirst[k] === G.tn) return;
  G.bfFirst[k] = G.tn;
  queueOps(G, f, null, pi, o.bf); for (let k2 = G.q.length - f.length; k2 < G.q.length; k2++) G.q[k2].via = CARDS[b.c].name;
}
/* [Show Off]: the cards that can be shown off for src. A matching card in hand, or another friendly object on the board
   (not face down, not in the champion zone). Picking one isn't choosing a target. */
function soCands(G, pi, src) {
  const so = C(src).fx.showOff; if (!so) return [];
  const f = so.f || {}, p = G.P[pi];
  const ok = o => { const c = C(o); if (!c) return false;
    if (f.kinds && !f.kinds.includes(c.type)) return false;
    if (f.tag && !(c.tags || []).includes(f.tag)) return false;
    if (f.kw && !(c.kw && c.kw[f.kw])) return false;
    if (f.minE !== undefined && !((c.e || 0) >= f.minE)) return false;
    return true; };
  const hand = p.hand.filter(u => u !== src.uid && ok(G.O[u]));
  const board = all(G, o => (inPlay(o) || o.zone === 'legend') && !o.fd && !isEnemy(G, o.ctl, pi) && o.uid !== src.uid && ok(o)).map(o => o.uid);
  return hand.concat(board);
}
function soMight(G, o) { const c = C(o); return o.zone !== 'hand' && isUnit(o) ? might(G, o) : (c.m || 0); }
function resolveShowOff(G, pi, P, u) {
  const src = G.O[P.src]; if (!src) return;
  if (!u || !P.cands.includes(u)) { log(G, `${G.names[pi]} doesn't show off for ${C(src).name}.`, pi); return; }
  const o = G.O[u], c = C(o), hand = o.zone === 'hand';
  const so = { c: o.c, m: soMight(G, o), p: c.p || 0, e: c.e || 0, hand, uid: u };
  src.so = so;
  for (const q of G.q) if (q.src === src.uid && q.op === 'ifSo') q.so = so;
  log(G, `${G.names[pi]} shows off ${c.name}${hand ? ' from hand' : ''} for ${C(src).name}.`, pi);
  G.plays = G.plays || []; G.plays.push({ id: (G.playN = (G.playN || 0) + 1), c: o.c, pi, tn: G.tn, so: src.c, hand }); if (G.plays.length > 24) G.plays.shift();
  vfx(G, { k: 'showoff', uid: u, c: o.c, by: pi, src: src.uid, hand });
  if (C(src).fx.showOff.ready && inPlay(src) && isUnit(src) && src.exh) { src.exh = false; log(G, `${C(src).name} enters ready.`, pi); }
}
function botShowOff(G, pi, P) {
  const src = G.O[P.src], txt = JSON.stringify(C(src).fx);
  const val = u => { const o = G.O[u], c = C(o); let v = o.zone !== 'hand' ? 1 : 0;
    if (/soM/.test(txt)) v += 10 * soMight(G, o); if (/soP/.test(txt)) v += 10 * (c.p || 0); return v; };
  return P.cands.slice().sort((a, b) => val(b) - val(a))[0];
}
/* "When I become exhausted": every way a unit gets exhausted on the board goes through here */
function exhaustObj(G, o) {
  if (!o) return; const was = o.exh; o.exh = true;
  if (!was && inPlay(o) && !o.fd && C(o).fx.exhausted) { queueOps(G, C(o).fx.exhausted, o, o.ctl); manualNote(G, o, 'exhausted'); }
  if (!was && inPlay(o) && isUnit(o)) for (const r of all(G, x => x.uid !== o.uid && inPlay(x) && !x.fd && x.ctl === o.ctl && C(x).fx.statics.some(st => st.k === 'rivenD'))) { r.tmp += 1; log(G, `${nm(r)} gets +1 might this turn.`, r.ctl); } // round 16: Riven, Deserter
}
function selfEntersReady(G, pi, o) {
  const c = C(o), p = G.P[pi];
  if (c.type === 'U' && all(G, x => x.uid !== o.uid && inPlay(x) && !x.fd && C(x).fx.statics.some(st => st.k === 'noAwaken')).length) return true; // round 16: Firebrand Raider ("Other units enter ready.")
  if (p.nextReady === G.tn && c.type === 'U') return true;
  if (p.allReady === G.tn && c.type === 'U') return true;
  // Breakneck Mech: "I enter ready if you control another Mech."
  for (const s of c.fx.statics) if (s.k === 'readyIfTag' && all(G, x => inPlay(x) && isUnit(x) && x.ctl === pi && x.uid !== o.uid && (C(x).tags || []).includes(s.tag)).length) return true;
  // round 6: Disposal Expert, Lingering Animus, Vayne Hunter
  if (c.fx.statics.some(s => s.k === 'readyIf' && s.when === 'begDied') && p.begDiedTn === G.tn) return true; // round 17: Shadow Watcher
  for (const s of c.fx.statics) if (s.k === 'readyIf' && (s.when === 'noOtherUnits' ? !all(G, x => inPlay(x) && isUnit(x) && x.ctl === pi && x.uid !== o.uid).length : s.when === 'friendDied' ? p.friendDiedTn === G.tn : s.when === 'hand2' ? p.hand.filter(u => u !== o.uid).length <= 2 : s.when === 'base2' ? all(G, x => inPlay(x) && isUnit(x) && x.ctl === pi && x.uid !== o.uid && x.zone === 'base').length >= 2 : s.when === 'anyDied' ? G.unitDiedTn === G.tn : s.when === 'nameInTrash' ? p.trash.some(u => G.O[u] && C(G.O[u]).name === c.name) : s.when === 'atBf' ? o.zone === 'bf' : s.when === 'lv3' ? (p.xp || 0) >= 3 : G.bfs.some(b => b.ctrl !== null && b.ctrl !== undefined && isEnemy(G, b.ctrl, pi)))) return true;
  if (c.fx.statics.some(s => s.k === 'readyIfNear' && (s.who === 'opp' ? oppNear(G, pi, s.n) : teamScore(G, pi) < G.target - s.n))) return true;
  if (c.fx.statics.some(s => s.k === 'selfReady' || (s.k === 'level' && s.ready && p.xp >= s.lv) || (s.k === 'stunDiscount' && stunnedEnemyOf(G, pi)))) return true;
  const srcs = all(G, x => inPlay(x) && x.ctl === pi && x.uid !== o.uid && !x.fd).concat(legendsOf(G, pi));
  return srcs.some(x => C(x).fx.statics.some(s => s.k === 'enterReady' || (s.k === 'enterReadyBf' && o.zone === 'bf') || (s.k === 'lvReady' && c.type === 'U' && p.xp >= s.lv)));
}
function payAddl(G, pi, o) {
  const A = C(o).fx.addl, w = A.what, p = G.P[pi];
  log(G, `${G.names[pi]} pays the additional cost: ${addlText(C(o))}.`, pi);
  if (w.k === 'xp') p.xp -= w.n;
  else if (w.k === 'legend') G.O[p.legend].exh = true;
  else if (w.k === 'discard') G.q.push({ op: 'discard', n: w.n, src: o.uid, ctl: pi, here: -1 });
  else if (w.t) G.q.push({ op: w.k === 'unbuff' ? 'unbuff' : w.k, t: Object.assign({}, w.t), src: o.uid, ctl: pi, here: -1, cost: true, label: 'Additional cost: ' + addlText(C(o)) });
}
/* round 24: Not So Fast / Repulse: a guarded spell or ability that chooses the wrong thing is countered: its other effects are dropped */
/* round 25: cards that react to being looked at or revealed from the top of a deck (Undertitan, Nocturne, Horrifying) */
const REVEAL_OPS = ['revealSpell', 'revealDraw', 'revealMighty', 'revealIf', 'revealPlay', 'teemoS', 'reksai'];
/* cards revealed to every player (Trifarian Captain's pick, "reveal the top card", a revealed hand): G.revs keeps the
   card ids, which redact() leaves alone, so every screen, online too, can show them to the players who didn't reveal them */
function showCards(G, pi, uids, why, showToRevealer = false) {
  const cs = uids.map(u => G.O[u] && G.O[u].c).filter(c => c !== undefined && c !== HIDDEN); if (!cs.length) return;
  G.revs = G.revs || []; G.revs.push({ id: (G.revN = (G.revN || 0) + 1), cs: cs.slice(0, 12), pi, tn: G.tn, why: why || '', showToRevealer }); if (G.revs.length > 12) G.revs.shift();
}
function seenTop(G, uids, look) {
  if (!look) { const last = G.log.length ? G.log[G.log.length - 1].t : '', lw = /^([^:]{2,40}):/.exec(last), why = seenTop.sn ? [0, seenTop.sn] : lw; const by = {};
    for (const u of uids) { const o = G.O[u]; if (o) (by[o.own] = by[o.own] || []).push(u); }
    for (const q in by) showCards(G, +q, by[q], why ? why[1] : ''); }
  for (const u of uids) { const o = G.O[u]; if (!o) continue; const c = C(o), q = o.own;
    if (!look && c.fx.statics.some(s => s.k === 'undertitan')) { G.P[q].pool.e += 2; log(G, `${c.name} is revealed: ${G.names[q]} adds {2}.`, q); }
    if (c.fx.statics.some(s => s.k === 'nocturne')) G.q.unshift({ op: 'nocOffer', uid: u, src: u, ctl: q, here: -1 });
  }
}
/* Targets are chosen as a spell or ability is played (before anyone responds), so the other players can see what it
   chose and answer it (Not So Fast, Repulse). castOps lists the item's effects that choose; a 'castPick' op asks for each
   one in turn, and the choices go on the chain item as it.tgs. At resolve, a target that's no longer legal is dropped. */
function castOps(G, it) {
  const o = G.O[it.uid]; if (!o) return [];
  let ops;
  if (it.abil !== undefined) ops = it.ops || [];
  else { const c = C(o), A = c.fx.addl; ops = ((it.addl && A && A.playPaid ? A.playPaid : c.fx.play) || []).concat(A ? ((it.addl ? A.paid : A.unpaid) || []) : []); }
  return ops.map((x, j) => ({ j, x })).filter(({ x }) => x && x.t && !x.t.self && !x.t.key && !x.t.prev && !x.t.eachLoc && !(x.t.all && !x.t.upTo));
}
function castPickQ(G) { const it = G.chain[G.chain.length - 1]; if (!it || it.tgs) return; it.cid = (G.cidN = (G.cidN || 0) + 1); it.tgs = {}; if (castOps(G, it).length) G.q.push({ op: 'castPick', cid: it.cid, src: it.uid, ctl: it.ctl, here: -1 }); }
function castTgOp(G, it, x) { const o = G.O[it.uid]; return Object.assign(JSON.parse(JSON.stringify(x)), { src: it.uid, ctl: it.ctl, here: it.here >= 0 ? it.here : (o && o.zone === 'bf' ? o.bf : -1) }); }
function itemName(G, it) { const o = G.O[it.uid]; return it.lbl ? it.lbl : !o ? 'It' : it.abil !== undefined ? `${C(o).name.split(',')[0]}'s ${it.abil === 'play' ? 'play effect' : 'ability'}` : C(o).name; }
function itemTargets(G, it) { return Object.values(it.tgs || {}).filter(Array.isArray).flat(); }
/* counter one chain item (a spell goes to its owner's trash, an ability is just removed) */
function counterItem(G, k, pi, sn) {
  const it = G.chain[k]; if (!it) return false; const o = G.O[it.uid];
  if (it.abil === undefined && o && (melOn(G, it.ctl) || C(o).fx.statics.some(st => st.k === 'noCounter'))) { log(G, `${C(o).name} can't be countered.`, pi); return false; }
  G.chain.splice(k, 1);
  log(G, `${sn}: ${itemName(G, it)} is countered.`, pi);
  if (it.abil === undefined && o && o.zone === 'chain') { resetObj(o); if (o.flowed) banishCard(G, o, 'Flow'); else { o.zone = 'trash'; G.P[o.own].trash.push(o.uid); } }
  return true;
}
function guardHit(G, op) {
  const T = op.tg.map(u => G.O[u]).filter(Boolean);
  const g = op.guard.find(g => g.mode === 'any' ? T.some(x => (isUnit(x) || C(x).type === 'G') && inPlay(x) && isFriend(G, x.ctl, g.pi)) : T.some(x => x.uid === g.uid) && !T.some(x => x.uid !== g.uid && isUnit(x) && inPlay(x) && isFriend(G, x.ctl, g.pi)));
  if (!g) return false;
  const s = op.src && G.O[op.src];
  if (s && C(s).type === 'S' && (melOn(G, op.ctl) || C(s).fx.statics.some(st => st.k === 'noCounter'))) { log(G, `${C(s).name} can't be countered.`, op.ctl); return false; }
  G.q = G.q.filter(x => x.rid !== op.rid);
  log(G, `${g.sn}: ${s ? C(s).name.split(',')[0] : 'It'} chose ${T.map(nm).join(', ')}, so it is countered.`, g.pi);
  return true;
}
function payVc(G, pi, o, opt) {
  const V = C(o).fx.vc, k = +opt.vk || 0, sn = C(o).name;
  if (V.kind === 'powerX') { o.xk = k; log(G, `${G.names[pi]} pays ${k} extra Power for ${sn}.`, pi); return; }
  if (V.kind === 'repN') { o.xk = k; log(G, `${G.names[pi]} pays to repeat ${sn} ${k} time${k > 1 ? 's' : ''}.`, pi); return; }
  if (V.kind === 'killOne') { G.q.push({ op: 'kill', t: { side: 'friend', kinds: ['U'], where: 'any', n: 1 }, tg: [opt.vu], src: o.uid, ctl: pi, here: -1, cost: true, label: `Additional cost for ${sn}` }); log(G, `${G.names[pi]} kills ${nm(G.O[opt.vu])} as an additional cost for ${sn}.`, pi); return; }
  const buff = V.kind === 'buffN';
  log(G, `${G.names[pi]} ${buff ? 'spends ' + k + ' buff' + (k > 1 ? 's' : '') : 'kills ' + k + ' friendly unit' + (k > 1 ? 's' : '')} as an additional cost for ${sn}.`, pi);
  G.q.push({ op: buff ? 'unbuff' : 'kill', t: Object.assign({ side: 'friend', kinds: ['U'], where: 'any', n: k, notSelf: true }, buff ? { buffed: true } : {}), src: o.uid, ctl: pi, here: -1, cost: true, label: `Additional cost for ${sn}: ${buff ? 'spend ' + k + ' buff' + (k > 1 ? 's' : '') : 'kill ' + k + ' friendly unit' + (k > 1 ? 's' : '')}` });
}
function manualNote(G, o, k) {
  const c = C(o), m = c.fx.manual.filter(x => k === 'play' ? !/^(On conquer|On hold|Deathknell|On attack|On defend|Beginning|End of turn|When you conquer|When you hold|Conquer here|Hold here|On move|Ability|Showdown begins|While Empowered|When Empowered|When exhausted)/.test(x) : x.startsWith(labelTrig(k)));
  if (m.length && (k !== 'play' || c.type !== 'L')) {
    log(G, `✋ Resolve by hand — ${c.name}: ${m.join(' ')}`, o.ctl); G.manualFlag = (G.manualFlag || 0) + 1;
    // a by-hand effect that reaches other players' cards lets its controller use hand tools on them until their next action
    if (/enem|opponent|any |each |all |a unit|units|gear|player/i.test(m.join(' '))) { G.handAllow = G.handAllow || {}; G.handAllow[o.ctl] = c.name; }
  }
}
/* an Empowered-only trigger ("[Empowered] [>] When I conquer, ...") */
function empT(o, k) { const t = o.emp && C(o).fx.empTrig; return t && t[k] && t[k].length ? t[k] : null; }
function empower(G, o, pi) {
  if (!o || !inPlay(o) && o.zone !== 'legend') return;
  // round 22: Kayle, Justified ("I can be [Empowered] up to three times.")
  if (o.emp && isKayle(o) && (o.empN || 1) < 3) { o.empN = (o.empN || 1) + 1; log(G, `${nm(o)} is Empowered again (${o.empN} times).`, o.ctl); return; }
  if (o.emp) return;
  o.emp = true; o.empN = 1; const c = C(o);
  log(G, `${nm(o)} is Empowered.`, o.ctl);
  if (c.fx.becomeEmp && c.fx.becomeEmp.length) queueOps(G, c.fx.becomeEmp, o, o.ctl);
  // Mel, Soul's Reflection and Ambessa, Matriarch of War: "When you empower something else, empower me."
  const by = pi !== undefined ? pi : o.ctl;
  for (const x of friendlySrcs(G, by)) if (x.uid !== o.uid && !x.emp && C(x).fx.statics.some(s => s.k === 'empEcho')) empower(G, x, by);
  const m = c.fx.manual.filter(x => /^(While|When) Empowered: /.test(x));
  if (m.length) { log(G, `✋ Resolve by hand — ${c.name}: ${m.join(' ')}`, o.ctl); G.manualFlag = (G.manualFlag || 0) + 1; }
}
function useAbility(G, pi, uid, i) {
  const o = G.O[uid];
  if (!abilityOptions(G, pi, uid).includes(i)) return { err: 'That ability isn\'t available.' };
  if (i === 'equip' || i === 'equip2') {
    const ec = i === 'equip2' ? C(o).kw.equipAlt : C(o).kw.equipCost, p = G.P[pi];
    if (C(o).kw.eqMightCut) { // Hextech Gauntlets: choose the unit first, then pay
      const cands = eqCands(G, pi, o, ec);
      if (G.bots[pi] || cands.length === 1) { const u = cands.slice().sort((a, b) => might(G, G.O[b]) - might(G, G.O[a]))[0]; doPay(G, pi, planPay(G, pi, eqCut(G, pi, o, ec, u))); p.pfTn = G.tn; attach(G, o.uid, u); return; }
      G.pend = { pi, kind: 'equip', gear: o.uid, cands, ecPay: i, label: `Attach ${C(o).name} to a unit (its Energy cost drops by that unit's Might)` }; return;
    }
    const plan = planPay(G, pi, abilCost({ cost: ec }, G, pi, o)); const paid = doPay(G, pi, plan); if (C(o).type === 'G') p.pfTn = G.tn;
    if (ec.xp) { p.xp -= ec.xp; log(G, `${G.names[pi]} spends ${ec.xp} XP to equip ${C(o).name}.`, pi); }
    if (ec.recTrash) { const us = pickRecycle(G, pi, ec); for (const u of us) { const x = G.O[u]; p.trash.splice(p.trash.indexOf(u), 1); resetObj(x); x.zone = 'deck'; p.deck.push(u); } log(G, `${G.names[pi]} recycles ${us.map(u => C(G.O[u]).name).join(', ')} from the trash to equip ${C(o).name}.`, pi); }
    const gt = gearCostT(o, ec);
    if (gt) { G.q.push({ op: ec.killFriend ? 'kill' : 'exhaust', t: gt, src: o.uid, ctl: pi, here: -1, cost: true, label: `Cost to equip ${C(o).name}: ${ec.killFriend ? 'kill' : 'exhaust'} a friendly unit` }, { op: 'beginEq', gear: o.uid, src: o.uid, ctl: pi, here: -1 }); return; }
    beginEquip(G, pi, o); return;
  }
  (o.abTn = o.abTn || {})[i] = G.tn;
  const ai = abilsInfo(G, o), a = ai.list[i], aFrom = ai.from[i], p = G.P[pi];
  const plan = planPay(G, pi, abilCost(a, G, pi, o)); const paid = doPay(G, pi, plan); if (C(o).type === 'G') p.pfTn = G.tn; // Piltovan Forge
  if (a.cost.tap) exhaustObj(G, o);
  if (a.cost.xp) p.xp -= a.cost.xp;
  if (a.cost.disemp) { o.emp = false; log(G, `${nm(o)} is disempowered.`, pi); }
  if (a.cost.unbuffSelf) { o.buff = 0; log(G, `${G.names[pi]} spends ${nm(o)}'s buff.`, pi); spentBuff(G, pi); }
  if (a.cost.recTrash) {
    const us = pickRecycle(G, pi, a.cost);
    for (const u of us) { const x = G.O[u]; p.trash.splice(p.trash.indexOf(u), 1); resetObj(x); x.zone = 'deck'; p.deck.push(u); }
    log(G, `${G.names[pi]} recycles ${us.map(u => C(G.O[u]).name).join(', ')} from the trash to pay for ${C(o).name.split(',')[0]}.`, pi);
  }
  if (a.cost.banTrash) {
    // Mordekaiser, Iron Revenant: banish a unit or gear from your trash (the cheapest one, champions last)
    const us = banTrashCands(G, pi, a.cost).sort((x, y) => (C(G.O[x]).sup === 'Champion') - (C(G.O[y]).sup === 'Champion') || (C(G.O[x]).e || 0) - (C(G.O[y]).e || 0)).slice(0, a.cost.banTrash.n);
    for (const u of us) banishCard(G, G.O[u], `to pay for ${C(o).name.split(',')[0]}`);
  }
  const gt = gearCostT(o, a.cost);
  if (gt) G.q.push({ op: a.cost.killFriend ? 'kill' : 'exhaust', t: gt, src: o.uid, ctl: pi, here: -1, cost: true, markPaid: !!a.cost.exhFriend,
    label: `Cost for ${C(o).name.split(',')[0]}: ${a.cost.killFriend ? `kill a friendly ${a.cost.killFriend === 'U' ? 'unit' : a.cost.killFriend === 'UG' ? 'unit or gear' : 'gear'}` : `exhaust a friendly ${a.cost.exhFriend.mighty ? 'Mighty ' : ''}unit`}` });
  let discardAsk = null;
  if (a.cost.discard) {
    const only = a.cost.discardType || null, pool = p.hand.filter(u => !only || C(G.O[u]).type === only);
    if (G.bots[pi] || pool.length <= a.cost.discard) { const ds = botDiscard(G, pi, a.cost.discard, only); for (const u of ds) discardCard(G, pi, u); }
    else discardAsk = { pi, kind: 'discard', n: a.cost.discard, only, label: `Discard ${only === 'S' ? 'a spell' : a.cost.discard} to pay for ${C(o).name.split(',')[0]}` };
  }
  const addOnly = a.ops.length && a.ops.every(x => x.op === 'add');
  if (addOnly) log(G, `${G.names[pi]} uses ${C(o).name.split(',')[0]} to add ${a.ops.map(x => addWords(x.empCost && o.emp ? x.empCost : x.cost)).join(' and ')}${a.cost.killThis ? ' (it is used up)' : ''}.`, pi);
  else log(G, `${G.names[pi]} uses ${C(o).name.split(',')[0]}${aFrom ? ` (${aFrom.split(',')[0]}'s ability)` : ''}: ${a.text.replace(/\{[^}]+\}[, ]*/g, '').replace(/^[:\s]+/, '')}${paid ? ' (' + paid + ')' : ''}`, pi);
  const here = o.zone === 'bf' ? o.bf : -1;
  bigPlayWatch(G, pi, o, 'abil', a.cost.e || 0);
  if (C(o).type === 'G') for (const x of all(G, y => inPlay(y) && isUnit(y) && !y.fd && y.ctl === pi && C(y).fx.statics.some(st => st.k === 'gearAbilM'))) { x.tmp += 1; log(G, `${nm(x)} gets +1 might this turn (a gear ability was used).`, pi); } // Prize of Progress
  if (a.cost.killThis) die(G, o);
  if (a.manual.length) { log(G, `✋ Resolve by hand — ${a.manual.join(' ')}`, pi); G.manualFlag = (G.manualFlag || 0) + 1; }
  // Abilities go on the chain like spells, so other players get a chance to react.
  // Abilities that only add resources can't be reacted to and resolve at once.
  if (!a.ops.length || a.ops.every(x => x.op === 'add')) { queueOps(G, a.ops.map(x => Object.assign({}, x, { via: C(o).name, tokSrc: !!o.tok })), o, pi, here); if (discardAsk) G.pend = discardAsk; return; }
  G.chain.push({ uid: o.uid, ctl: pi, here, abil: i, ops: a.ops }); castPickQ(G);
  if (!G.chainStart && G.chainStart !== 0) G.chainStart = pi;
  G.prio = { pi: nextSeat(G, pi), top: pi, passes: 0 };
  if (discardAsk) G.pend = discardAsk;
}
function beginEquip(G, pi, gear) {
  const cands = all(G, x => inPlay(x) && isUnit(x) && x.ctl === pi).map(x => x.uid);
  if (!cands.length) return;
  if (cands.length === 1) return attach(G, gear.uid, cands[0]);
  G.pend = { pi, kind: 'equip', gear: gear.uid, cands, label: `Attach ${C(gear).name} to a unit` };
}
/* Equipment effect text the equipped unit has (core.js EQT): trigger ops from attached gear, queued with the unit as
   their source, so "me" is the unit and "here" is its location */
function eqGears(G, o) { const out = []; if (!G || !G.O || !o) return out; for (const x of live(G)) { if (x.att === o.uid && !x.fd) out.push(x); } return out; }
function eqHas(G, o, name) { return eqGears(G, o).some(x => C(x).name === name); }
// The ultimate visual lasts for this unit's time in play, independent of where the Equipment goes next.
function rivenReforged(G, o) {
  return !!(inPlay(o) && isUnit(o) && C(o).name.startsWith('Riven,') &&
    (o.rivenReforged || eqHas(G, o, 'Blade of the Exile')));
}
function qEq(G, o, k, ctl, here) {
  if (!isUnit(o)) return;
  for (const x of eqGears(G, o)) { const e = C(x).fx.eq; if (!e || !e[k]) continue;
    log(G, `${C(x).name} (on ${nm(o)}): its ${k === 'moveBf' ? 'move' : k} effect triggers.`, ctl);
    const n0 = G.q.length; queueOps(G, e[k], o, ctl, here); for (let j = n0; j < G.q.length; j++) G.q[j].via = G.q[j].via || C(x).name; }
}
/* "When I conquer" and "When I hold" effects together; Skyfall of Areion makes each also the other */
function qCqHold(G, o, k, pi, bf) {
  const ks = eqHas(G, o, 'Skyfall of Areion') ? [k, k === 'conquer' ? 'hold' : 'conquer'] : [k];
  ks.forEach((h, j) => {
    if (j) log(G, `Skyfall of Areion: ${nm(o)}'s ${h} effects are also ${k} effects.`, pi);
    if (C(o).fx[h]) queueOps(G, C(o).fx[h], o, pi, bf);
    if (empT(o, h)) queueOps(G, empT(o, h), o, pi, bf);
    qEq(G, o, h, pi, bf);
  });
}
function huntOf(G, o) { let n = C(o).kw.hunt || 0; for (const x of eqGears(G, o)) n += (C(x).eqKw || {}).hunt || 0; return n; }
/* Soul Sword, Hand Hammer: conditional might on the equipped unit */
function eqMight(G, o) { let m = 0; for (const x of eqGears(G, o)) { const n = C(x).name;
  if (n === 'Soul Sword' && (G.P[o.ctl].xp || 0) >= 3) m += 1;
  if (n === 'Hand Hammer' && o.zone === 'bf' && unitsAt(G, o.bf, o.ctl).filter(u => u.uid !== o.uid).length === 1) m += 2; } return m; }
/* printed tags, a granted tag (o.xtag), and Experimental Hexplate ("I am a Mech.") */
function hasTag(G, o, t) { return (C(o).tags || []).includes(t) || o.xtag === t || (t === 'Mech' && isUnit(o) && eqHas(G, o, 'Experimental Hexplate')); }
function brutal(G, o) { return all(G, x => x.att === o.uid && x.attTn === G.tn && C(x).name === 'Brutalizer').length; }
function attach(G, gid, uid) {
  const g = G.O[gid], u = G.O[uid], from = g.att && G.O[g.att];
  if (from) { from.eq -= (g.eqB || 0); unSpec(G, from, gid); }
  g.att = uid; g.zone = u.zone; g.bf = u.bf;
  if (C(g).name === 'Blade of the Exile' && rivenReforged(G, u)) u.rivenReforged = true;
  // (round 28: Orianna's gear-unit can't be attached; Equip isn't offered on it)
  // round 23: Shady Spectacles ("As this is attached to a unit, choose another friendly unit. The equipped unit becomes a copy of that unit")
  if (G.phase !== 'over' && C(g).fx.statics.some(s => s.k === 'spectacles') && all(G, x => inPlay(x) && isUnit(x) && !x.fd && x.ctl === u.ctl && x.uid !== uid).length) G.q.unshift({ op: 'specCopy', t: { side: 'friend', kinds: ['U'], where: 'any', n: 1, notSelf: true }, src: uid, unit: uid, gear: gid, ctl: u.ctl, here: -1, label: `${C(g).name}: choose another friendly unit for ${nm(u)} to copy` });
  if (g.eqB === undefined) g.eqB = C(g).m || 0;
  u.eq += g.eqB; g.attTn = G.tn;
  // Jax, Unrelenting: "When you attach an Equipment to me, you may pay {1} to draw 1."
  if (G.phase !== 'over') for (const s of printedStatics(G, u)) if (s.k === 'attachDraw' && u.ctl === g.ctl) G.q.push({ op: 'mayPay', cost: s.cost, ops: s.ops, src: u.uid, ctl: u.ctl, here: -1 });
  // Aphelios, Exalted: "When you attach an Equipment to me, choose one that hasn't been chosen this turn"
  if (G.phase !== 'over' && u.ctl === g.ctl && C(u).fx.statics.some(s => s.k === 'attachModal')) for (let k = 0, n = 1 + svN(G, u); k < n; k++) G.q.push({ op: 'aphelios', src: u.uid, ctl: u.ctl, here: -1 }); // round 28: twice with Svellsongur (riftjudge #1975)
  if (C(g).name === 'Brutalizer') log(G, `Brutalizer: ${nm(u)} gets +2 might this turn.`, g.ctl);
  log(G, from ? `${C(g).name} moves from ${nm(from)} to ${nm(u)}.` : `${C(g).name} is attached to ${nm(u)}.`, g.ctl);
}
// detached Equipment goes back to its controller's base, as when its unit leaves play
function unSpec(G, u, gid) { if (u && u.specG === gid && u.origC !== undefined) { const was = C(u).name; u.c = u.origC; u.origC = undefined; u.specG = undefined; log(G, `${C(u).name} is no longer a copy of ${was}.`, u.ctl); } }
function detach(G, gid) {
  const g = G.O[gid], from = g.att && G.O[g.att];
  if (!from) return;
  from.eq -= (g.eqB || 0); unSpec(G, from, gid);
  g.att = null; g.zone = 'base'; g.bf = -1;
  log(G, `${C(g).name} is detached from ${nm(from)}.`, g.ctl);
}
/* moving units by card effects (Charm, Irresistible Faefolk, Shadow Dash...): any location but where it is, unless the
   card names one. A battlefield that ends up with units from opposing sides gets a showdown once the chain settles. */
function queueMoveText(G, o, from) {
  if (o.fd) return;
  const ops = C(o).fx.move;
  if (!ops) return;
  const start = G.q.length;
  queueOps(G, ops, o, o.ctl);
  for (const op of G.q.splice(start)) {
    if (op.t?.movedThrough) op.moveFrom = from;
    // A standalone movement resource ability resolves immediately.
    if (ops.length === 1 && op.op === 'add' && !op.cond && !op.t) runOp(G, op);
    else G.q.push(op);
  }
}
function relocate(G, o, dest, triggersHandled = false) {
  const from = o.zone === 'bf' ? o.bf : -1;
  if (dest === 'base') { o.zone = 'base'; o.bf = -1; } else { o.zone = 'bf'; o.bf = +dest; }
  for (const g of all(G, x => x.att === o.uid)) { g.zone = o.zone; g.bf = o.bf; }
  if (!triggersHandled && from !== o.bf && isUnit(o)) queueMoveText(G, o, from);
}
/* round 9: Determined Sentry ("I can't move to base"), Minotaur Reckoner ("Units can't move to base") */
function noBaseMove(G, o) { return C(o).fx.statics.some(s => s.k === 'noBaseSelf') || all(G, x => inPlay(x) && !x.fd && C(x).fx.statics.some(s => s.k === 'noBaseAll')).length > 0; }
function moveDests(G, op, o) { const d = moveDests_(G, op, o); return noBaseMove(G, o) ? d.filter(x => x !== 'base') : d; }
function moveDests_(G, op, o) {
  const pi = op.ctl, here = o.zone === 'bf' ? o.bf : -1, bfs = G.bfs.map((b, i) => i).filter(i => i !== here);
  const others = (q, i) => all(G, x => inPlay(x) && isUnit(x) && x.uid !== o.uid && x.ctl === q && (i === 'base' ? x.zone === 'base' : x.zone === 'bf' && x.bf === i)).length > 0;
  if (op.dest === 'here') return op.here >= 0 && op.here !== here ? [op.here] : [];
  if (op.dest === 'base') return here >= 0 ? ['base'] : []; // Flash, Ezreal Dashing, Stare Down
  if (op.dest === 'paid') { const s = G.O[op.src], x = s && G.O[s.paidU]; if (!x || !inPlay(x)) return []; const d = x.zone === 'base' ? 'base' : x.bf; return (d === 'base' ? o.zone === 'base' : d === here) ? [] : [d]; }
  if (op.dest === 'mine') return bfs.filter(i => G.bfs[i].ctrl === pi); // Call to Battle
  if (op.dest === 'open') return bfs.filter(i => G.bfs[i].ctrl === null && !unitsAt(G, i).some(x => x.uid !== o.uid)); // Bard, Mercurial: an open battlefield
  if (op.dest === 'youHave') return bfs.filter(i => unitsAt(G, i, pi).some(x => x.uid !== o.uid));
  if (op.dest === 'withCtl') return (here >= 0 && others(o.ctl, 'base') ? ['base'] : []).concat(bfs.filter(i => others(o.ctl, i)));
  return (here >= 0 ? ['base'] : []).concat(bfs);
}
/* round 9: moves this turn (Yasuo Windrider, Kayn Unleashed, Miss Fortune Captain, Blade Twirler, Siren's Song) */
function markMove(G, o) {
  if (o.mvTn !== G.tn) { o.mvTn = G.tn; o.mvN = 0; }
  o.mvN++;
  const st = C(o).fx.statics;
  if (o.mvN === 3 && st.some(s => s.k === 'thirdMoveScore')) { log(G, `${nm(o)} moved for the third time this turn.`, o.ctl); G.q.push({ op: 'score', n: 1, src: o.uid, ctl: o.ctl, here: -1 }); }
  if (st.some(s => s.k === 'akaliBrash') && G.phase !== 'over') { // round 20: Akali, Brash
    if (o.mvN === 1) { poolAdd(G, o.ctl, { e: 1, p: {}, any: 1 }); log(G, `${nm(o)} moved for the first time this turn: ${G.names[o.ctl]} adds {1}{A}.`, o.ctl); }
    if (o.mvN === 2) G.q.push({ op: 'banTop', src: o.uid, ctl: o.ctl, here: -1 });
  }
  if (o.mvN === 1) for (const s of st) if (s.k === 'firstMoveOps') { log(G, `${nm(o)} moved for the first time this turn.`, o.ctl); queueOps(G, s.ops, o, o.ctl); }
}
function destName(G, d, o) { return d === 'base' ? `${G.names[o.ctl] === 'You' ? 'your' : G.names[o.ctl] + "'s"} base` : CARDS[G.bfs[d].c].name; }
function moveUnitBy(G, pi, o, d, sn) {
  if (isEnemy(G, pi, o.ctl) && eqHas(G, o, 'Jagged Cutlass')) { log(G, `${nm(o)} can't be moved by enemy spells and abilities (Jagged Cutlass).`, pi); return; }
  if (o.zone === 'bf') for (const st of bfStat(G, o.bf, 'leaveM')) { o.tmp += st.n; log(G, `${CARDS[G.bfs[o.bf].c].name}: ${nm(o)} gets +${st.n} might this turn.`, pi); }
  const from = o.zone === 'bf' ? o.bf : -1;
  relocate(G, o, d, true); o.moved = true;
  log(G, `${sn} moves ${nm(o)} to ${destName(G, d, o)}.`, pi);
  pursue(G, o, from, d);
  markMove(G, o);
  // "When I move from a location" (Lillia, Fae Fawn): "there" is where I left
  if (C(o).fx.moveFrom) queueOps(G, C(o).fx.moveFrom, o, o.ctl, from);
  // Blast Cone: "When you move an enemy unit, you may exhaust this to stun it."
  if (isEnemy(G, o.ctl, pi)) for (const g of all(G, x => inPlay(x) && !x.fd && !x.exh && x.ctl === pi && C(x).fx.statics.some(s => s.k === 'moveStun'))) G.q.unshift({ op: 'mayExhaust', what: `stun ${nm(o)}`, ops: [{ op: 'stun', tg: [o.uid] }], src: g.uid, ctl: pi, here: -1 });
  queueMoveText(G, o, from);
  qEq(G, o, 'move', o.ctl); if (d !== 'base') qEq(G, o, 'moveBf', o.ctl); // Eye of the Herald, Pendulum Blade
  if (empT(o, 'move')) queueOps(G, empT(o, 'move'), o, o.ctl);
  manualNote(G, o, 'move');
  if (d !== 'base') {
    const i = +d;
    if (G.sd && G.sd.bf === i) { if (!G.sd.inv.includes(o.ctl)) G.sd.inv.push(o.ctl); }
    else if (G.phase === 'main' && (enemyUnitsAt(G, i, o.ctl).length || ((G.sd || sn === 'Ride The Wind') && G.bfs[i].ctrl === null))) {
      const c = G.bfs[i].ctrl, att = c !== null && !isEnemy(G, pi, c) && o.ctl !== pi ? o.ctl : unitsAt(G, i, pi).length ? pi : o.ctl;
      G.sdQ = { bf: i, att };
    }
  }
}
/* round 18: Stealthy Pursuer ("When a friendly unit moves from my location, I may be moved with it.") — it always follows */
function pursue(G, o, from, d, skip) {
  for (const x of all(G, y => y.uid !== o.uid && inPlay(y) && !y.fd && isUnit(y) && y.ctl === o.ctl && !(skip || []).includes(y) && (from === -1 ? y.zone === 'base' : y.zone === 'bf' && y.bf === from) && C(y).fx.statics.some(s => s.k === 'pursuer'))) {
    relocate(G, x, d); x.moved = true; markMove(G, x); log(G, `Stealthy Pursuer: ${nm(x)} moves with ${nm(o)}.`, x.ctl);
  }
}
function moveTax(G, pi, dest, n) {
  if (dest === 'base') return null; const i = +dest; let e = 0, any = 0; const who = [];
  for (const x of all(G, y => inPlay(y) && !y.fd && y.zone === 'bf' && y.bf === i && isEnemy(G, y.ctl, pi))) for (const s of C(x).fx.statics) {
    if (s.k === 'gravity') { e += 1; any += 1; who.push(C(x).name); }
    if (s.k === 'investigator' && n > 1) { any += n - 1; who.push(C(x).name); }
  }
  if (!e && !any) return null;
  return { cost: { e, reqs: any ? [{ doms: DOMAINS, n: any }] : [] }, why: costText({ e, p: {}, any }), who: who.join(', ') };
}
function botDest(G, pi, o, ds) {
  if (isEnemy(G, o.ctl, pi)) return ds.includes('base') ? 'base' : ds.slice().sort((a, b) => unitsAt(G, b, pi).length - unitsAt(G, a, pi).length)[0];
  return ds.find(d => d !== 'base' && !unitsAt(G, d, pi).length) || ds[0];
}
function isEquip(o) { const c = C(o); return c.type === 'G' && !!(c.kw.equip || (c.tags || []).includes('Equipment')); }
// [Weaponmaster] equips for {A} less: one power off the Equip cost
function wmCost(g) {
  const c = JSON.parse(JSON.stringify(C(g).kw.equipCost || { e: 0, p: {}, any: 0 }));
  if (c.any > 0) c.any--; else { const d = Object.keys(c.p || {}).find(k => c.p[k] > 0); if (d) c.p[d]--; }
  return c;
}
// legal equipment moves for a moveEq op: { gear uid: [unit uids it can go to] }
function eqMoves(G, op) {
  const pi = op.ctl, res = {};
  const gears = all(G, g => inPlay(g) && !g.fd && isEquip(g) && (op.side === 'any' || g.ctl === pi)
    && (op.from === 'attached' ? !!g.att : op.from === 'detached' ? !g.att : true));
  for (const g of gears) {
    if (op.wm && !planPay(G, pi, abilCost({ cost: wmCost(g) }))) continue;
    let us = op.to === 'self' ? [op.src] : all(G, u => inPlay(u) && isUnit(u) && !u.fd && u.ctl === g.ctl).map(u => u.uid);
    us = us.filter(u => u !== g.att && G.O[u] && inPlay(G.O[u]) && isUnit(G.O[u]));
    if (us.length || (op.detach && g.att)) res[g.uid] = us;
  }
  return res;
}
function botMoveEq(G, pi, P) {
  let best = null;
  for (const [gid, us] of Object.entries(P.opts)) {
    const g = G.O[gid], host = g.att && G.O[g.att];
    if (g.ctl !== pi) continue;
    for (const u of us) {
      const gain = unitValue(G, G.O[u]) - (host ? unitValue(G, host) : -5) + (g.eqB || C(g).m || 0);
      if (!best || gain > best.gain) best = { gain, gear: gid, unit: u };
    }
  }
  if (!best || (P.may && best.gain <= 0)) return P.may ? { skip: true } : (best ? { gear: best.gear, unit: best.unit } : { skip: true });
  return { gear: best.gear, unit: best.unit };
}
function resolveMoveEq(G, pi, P, a) {
  if (a.skip) { if (!P.may && Object.keys(P.opts).length) return { err: 'Choose an Equipment to move.' }; G.pend = null; log(G, `${G.names[pi]} doesn't move any Equipment.`, pi); return; }
  const gid = a.gear, us = P.opts[gid]; if (!us) return { err: 'Choose one of the highlighted Equipment.' };
  const g = G.O[gid]; if (!g || !inPlay(g)) return { err: 'That Equipment is gone.' };
  if (a.detach) { if (!P.detach || !g.att) return { err: 'That can’t be detached.' }; G.pend = null; detach(G, gid); return; }
  const u = a.unit; if (!us.includes(u)) return { err: 'Choose one of the highlighted units.' };
  if (P.wm) { const plan = planPay(G, pi, abilCost({ cost: wmCost(g) })); if (!plan) return { err: 'You can’t pay to equip that.' }; doPay(G, pi, plan); }
  G.pend = null; attach(G, gid, u);
}

function move(G, pi, uids, dest) {
  if (!uids || !uids.length) return { err: 'Pick units to move.' };
  for (const u of uids) if (!moveOptions(G, pi, u).map(String).includes(String(dest))) return { err: `${nm(G.O[u])} can't move there.` };
  const os = uids.map(u => G.O[u]);
  // round 19: Gravity Field ({1}{A} to move units there) and Mageseeker Investigator ({A} per unit beyond the first)
  const tax = moveTax(G, pi, dest, os.length);
  if (tax) { const plan = planPay(G, pi, tax.cost); if (!plan) return { err: `Moving there costs ${tax.why}, and you can't pay.` }; const pd = doPay(G, pi, plan); log(G, `${G.names[pi]} pays ${pd} to move there (${tax.who}).`, pi); }
  const fresh = os.filter(o => !o.exh), from = os.map(o => (o.zone === 'bf' ? o.bf : -1));
  for (const o of os) {
    // Back-Alley Bar: "When a unit moves from here, give it +1 {M} this turn."
    if (o.zone === 'bf') for (const st of bfStat(G, o.bf, 'leaveM')) { o.tmp += st.n; log(G, `${CARDS[G.bfs[o.bf].c].name}: ${nm(o)} gets +${st.n} might this turn.`, pi); }
    o.exh = true; o.moved = true;
    if (dest === 'base') { o.zone = 'base'; o.bf = -1; } else { o.zone = 'bf'; o.bf = +dest; }
    for (const g of all(G, x => x.att === o.uid)) { g.zone = o.zone; g.bf = o.bf; }
  }
  log(G, `${G.names[pi]} moves ${os.map(nm).join(', ')} to ${dest === 'base' ? 'base' : CARDS[G.bfs[dest].c].name}.`, pi);
  os.forEach((o, k) => pursue(G, o, from[k], dest, os));
  for (const o of os) markMove(G, o);
  // round 9: Volibear, Imposing ("When an opponent moves to a battlefield other than mine, draw 1.")
  if (dest !== 'base') for (const x of all(G, y => inPlay(y) && !y.fd && isUnit(y) && isEnemy(G, y.ctl, pi) && C(y).fx.statics.some(st => st.k === 'oppMoveDraw') && !(y.zone === 'bf' && y.bf === +dest))) { log(G, `${nm(x)}: an opponent moved to another battlefield.`, x.ctl); G.q.push({ op: 'draw', n: 1, src: x.uid, ctl: x.ctl, here: -1 }); }
  os.forEach((o, k) => { if (C(o).fx.moveFrom) queueOps(G, C(o).fx.moveFrom, o, o.ctl, from[k]); });
  for (const [index, o] of os.entries()) { queueMoveText(G, o, from[index]); qEq(G, o, 'move', pi); if (dest !== 'base') qEq(G, o, 'moveBf', pi); if (empT(o, 'move')) queueOps(G, empT(o, 'move'), o, pi); manualNote(G, o, 'move'); }
  for (const o of fresh) { o.exh = false; exhaustObj(G, o); }
  if (fresh.length >= 3 && G.P[pi].seraTn !== G.tn && all(G, x => inPlay(x) && !x.fd && x.ctl === pi && C(x).fx.statics.some(s => s.k === 'seraThree')).length) { G.P[pi].seraTn = G.tn; log(G, `Seraphine, Inspiring: ${G.names[pi]} exhausted three or more units at once and draws 1.`, pi); draw(G, pi, 1); }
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
  if (combat) {
    const fighters = unitsAt(G, bf, att).concat(D).map(o => {
      const { uid, c, ctl } = o;
      return rivenReforged(G, o) ? { uid, c, ctl, rivenReforged: true } : { uid, c, ctl };
    });
    vfx(G, { k: 'clash', bf, att, fighters });
  }
  for (const o of unitsAt(G, bf)) { if (C(o).fx.sdBegin) queueOps(G, C(o).fx.sdBegin, o, o.ctl); manualNote(G, o, 'sdBegin'); }
  if (combat) {
    for (const q of [...new Set(D.map(o => o.ctl))]) for (const x of all(G, y => inPlay(y) && isUnit(y) && !y.fd && y.ctl === q && !(y.zone === 'bf' && y.bf === bf) && C(y).fx.statics.some(st => st.k === 'pupMove'))) G.q.push({ op: 'mayDo', label: `move ${nm(x)} to the defence?`, yes: 'Move it', ops: [{ op: 'moveToHere', t: { self: true } }], src: x.uid, ctl: q, here: bf, via: C(x).name }); // round 15: Loyal Pup
    for (const o of D) { if (C(o).fx.defend) queueOps(G, C(o).fx.defend, o, o.ctl); qEq(G, o, 'defend', o.ctl); if (empT(o, 'defend')) queueOps(G, empT(o, 'defend'), o, o.ctl); manualNote(G, o, 'defend'); }
    // battlefield: "When you defend here" for the defending seat, "When combat starts here" for both sides
    { const f = CARDS[G.bfs[bf].c].fx, dq = G.bfs[bf].ctrl !== null && D.some(o => o.ctl === G.bfs[bf].ctrl) ? G.bfs[bf].ctrl : D[0].ctl;
      if (f.bfDefend) queueBf(G, bf, f.bfDefend, dq);
      if (f.bfCombat) { queueBf(G, bf, f.bfCombat, att); queueBf(G, bf, f.bfCombat, dq); } }
    // Mask of Foresight: "When a friendly unit attacks or defends alone, give it +1 {M} this turn."
    for (const o of unitsAt(G, bf)) if (aloneAt(G, o)) for (const x of all(G, x => inPlay(x) && !x.fd && x.ctl === o.ctl)) for (const s of C(x).fx.statics) if (s.k === 'aloneTmpM') { o.tmp += s.n; log(G, `${C(x).name}: ${C(o).name.split(',')[0]} fights alone, +${s.n} might this turn.`, o.ctl); }
    // Ahri, Nine-Tailed Fox: "When an enemy unit attacks a battlefield you control, give it -1 {M} this turn, to a minimum of 1."
    { const q = G.bfs[bf].ctrl; if (q !== null && q !== undefined && isEnemy(G, att, q)) for (const x of friendlySrcs(G, q)) for (const s of C(x).fx.statics) if (s.k === 'ahri') for (const o of unitsAt(G, bf, att)) { o.tmp -= s.n; log(G, `${nm(x)}: ${nm(o)} gets -${s.n} might this turn.`, q); } }
    for (const g of all(G, x => inPlay(x) && !x.fd && x.ctl === att && x.zone === 'bf' && x.bf === bf && C(x).fx.statics.some(st => st.k === 'standard'))) queueOps(G, [{ op: 'might', n: 2, t: { side: 'friend', where: 'here', kinds: ['U'], n: 1 } }], g, att, bf); // round 15: Demacian Standard
    if (all(G, x => inPlay(x) && !x.fd && x.ctl === att && C(x).fx.statics.some(st => st.k === 'mechDisarm')).length) for (const o of unitsAt(G, bf, att)) if ((C(o).tags || []).includes('Mech')) queueOps(G, [{ op: 'might', n: -1, t: { side: 'enemy', where: 'here', kinds: ['U'], n: 1 } }], o, att, bf); // Clanging Sentry
    for (const o of unitsAt(G, bf, att)) { if (C(o).fx.attack) queueOps(G, C(o).fx.attack, o, o.ctl); qEq(G, o, 'attack', o.ctl); if (empT(o, 'attack')) queueOps(G, empT(o, 'attack'), o, o.ctl); manualNote(G, o, 'attack'); }
  }
}
function lateJoin(G, o) {
  const k = isFriend(G, G.sd.att, o.ctl) ? 'attack' : 'defend', f = C(o).fx[k];
  if (f) { log(G, `${nm(o)} joins the combat as ${k === 'attack' ? 'an attacker' : 'a defender'}.`, o.ctl); queueOps(G, f, o, o.ctl); }
  qEq(G, o, k, o.ctl); if (empT(o, k)) queueOps(G, empT(o, k), o, o.ctl);
}
/* is this unit fighting right now, and on which side? 'att' / 'def' while its battlefield has a combat or showdown on,
   so Assault and Shield show on the unit for everyone */
function combatRole(G, o) {
  if (!o || o.zone !== 'bf') return undefined;
  const x = G.sd || G.cmb; if (!x || x.bf !== o.bf) return undefined;
  if (G.sd && !G.sd.combat && !enemyUnitsAt(G, o.bf, G.sd.att).length) return undefined;
  return isFriend(G, x.att, o.ctl) ? 'att' : 'def';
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
  const q0 = G.q.length, rid = it.guard ? (G.ridN = (G.ridN || 0) + 1) : 0, tagG = () => { if (it.guard) for (const x of G.q.slice(q0)) if (x.op !== '_toTrash') { x.guard = it.guard; x.rid = rid; } };
  if (it.abil !== undefined) {
    recStep(G, it.lbl || `${o ? C(o).name.split(',')[0] : 'An'}${o ? '’s' : ''} ability`, it.ctl);
    log(G, it.lbl ? `${it.lbl} resolves.` : `${o ? C(o).name.split(',')[0] : 'An'} ability resolves.`, it.ctl);
    queueOps(G, it.ops, o, it.ctl, it.here); applyTgs(G, it, q0); tagG();
    G.prio = null; G.resolving = true;
    if (!G.q.length) afterChain(G);
    return;
  }
  if (!o || o.zone !== 'chain') { if (o) { recStep(G, C(o).name, it.ctl); G.cRec.skip = 0; log(G, `${C(o).name} is no longer on the chain, so it does nothing.`, it.ctl); } afterChain(G); return; }
  recStep(G, C(o).name, it.ctl);
  log(G, `${C(o).name} resolves.`, it.ctl);
  const c = C(o);
  if (c.type === 'S') { G.spRes = o.uid; G.spFired = false; } // screens play this spell's own animation as its effects land
  o.zone = 'resolving';
  const A = c.fx.addl;
  const times = it.repeat ? 2 : 1;
  for (let k = 0; k < times; k++) {
    const base = it.addl && A && A.playPaid ? A.playPaid : c.fx.play;
    if (base) queueOps(G, base, o, it.ctl, it.here);
    if (A) queueOps(G, (it.addl ? A.paid : A.unpaid) || [], o, it.ctl, it.here);
    if (k === 0) applyTgs(G, it, q0);
  }
  tagG();
  manualNote(G, o, 'play');
  G.q.push({ op: '_toTrash', src: o.uid, ctl: it.ctl });
  G.prio = null; G.resolving = true;
}
/* the targets chosen as it was played, on the effects it just queued; ones no longer legal are dropped */
function applyTgs(G, it, q0) {
  if (!it.tgs) return;
  for (const j in it.tgs) {
    const v = it.tgs[j], x = G.q[q0 + +j]; if (!Array.isArray(v) || !x || !x.t) continue;
    const ok = cands(G, x), keep = v.filter(u => ok.includes(u));
    if (keep.length < v.length) { const gone = v.filter(u => !keep.includes(u)).map(u => G.O[u]).filter(Boolean); if (gone.length) log(G, `${gone.map(nm).join(', ')} ${gone.length > 1 ? 'are' : 'is'} no longer a legal target.`, it.ctl); }
    x.tg = keep;
  }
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
function assign(G, total, targets, role, exec, noTank) {
  const res = new Map(); let left = total;
  const order = targets.slice().sort((a, b) => {
    const ta = kwOf(G, a, 'tank') && !noTank ? 0 : kwOf(G, a, 'backline') ? 2 : 1, tb = kwOf(G, b, 'tank') && !noTank ? 0 : kwOf(G, b, 'backline') ? 2 : 1;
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
   defenders as one side; attacker damage is assigned across all defending units, defender might is pooled.
   Damage assignment (core rules 467.2.c): starting with the attacker, each side assigns its total might among the other
   side's units. A unit must be assigned lethal damage in full before another unit gets any, no unit gets more than
   lethal unless every unit already has lethal, [Tank] units first and [Backline] units last. A player picks the order;
   bots and forced cases assign automatically. */
/* does this unit add its Might to combat damage? Stunned units don't (rule 424), nor Galio / Graves / Ezreal
   ("I don't deal combat damage"), Orianna without a friendly gear here, Sacred Protector unless exactly one other friendly
   unit is with it, and enemy units with less Might than a Vilemaw at their battlefield. */
function dealsCombat(G, o, role) {
  if (o.stun) return false;
  const c = C(o);
  for (const s of c.fx.statics) {
    if (s.k !== 'noCombat') continue;
    if (!s.unless) return false;
    const here = all(G, x => inPlay(x) && x.uid !== o.uid && x.ctl === o.ctl && x.zone === o.zone && x.bf === o.bf);
    if (s.unless === 'gearHere' && !here.some(x => C(x).type === 'G')) return false;
    if (s.unless === 'oneOther' && !(o.zone === 'bf' && here.filter(x => isUnit(x)).length === 1)) return false;
  }
  if (o.zone === 'bf') {
    const m = might(G, o, role);
    for (const v of unitsAtAll(G, o.bf)) if (isEnemy(G, v.ctl, o.ctl) && C(v).fx.statics.some(s => s.k === 'smallNoCombat') && m < might(G, v, combatRole(G, v) || 'def')) return false;
  }
  return true;
}
function unitsAtAll(G, bf) { return all(G, x => inPlay(x) && x.zone === 'bf' && x.bf === bf && isUnit(x)); }
function combatTotal(G, units, role) { return units.filter(o => dealsCombat(G, o, role)).reduce((s, o) => s + might(G, o, role), 0); }
function combat(G, bf, att, A, D) {
  const aTot = combatTotal(G, A, 'att');
  const dTot = combatTotal(G, D, 'def');
  const quiet = A.concat(D).filter(o => !o.stun && !dealsCombat(G, o, A.includes(o) ? 'att' : 'def'));
  if (quiet.length) log(G, `${quiet.map(nm).join(', ')} ${quiet.length > 1 ? "don't" : "doesn't"} deal combat damage.`);
  const dSeats = [...new Set(D.map(o => o.ctl))];
  const dSeat = G.bfs[bf].ctrl !== null && dSeats.includes(G.bfs[bf].ctrl) ? G.bfs[bf].ctrl : seatsAfter(G, att).find(q => dSeats.includes(q));
  log(G, `${G.names[att]} attacks with ${aTot} might into ${dTot}${dSeats.length > 1 ? ' (' + dSeats.map(q => G.names[q]).join(' and ') + ')' : ''}.`);
  G.cmb = { bf, att, dSeat, A: A.map(o => o.uid), D: D.map(o => o.uid), aTot, dTot, aExec: A.some(o => hasExecute(G, o.ctl)), dExec: D.some(o => hasExecute(G, o.ctl)), toD: null, toA: null };
  combatStep(G);
}
function dmgNeed(G, o, role, exec) { return (exec ? 1 : Math.max(1, might(G, o, role) - o.dmg)) + prevLeft(G, o); }
function dmgTier(G, o) { return kwOf(G, o, 'tank') ? 0 : kwOf(G, o, 'backline') ? 2 : 1; }
/* split a side's damage by the order the player picked: lethal to each unit in turn, any surplus on the last one */
function dmgSplit(P, order) {
  const res = {}; let left = P.total;
  for (const u of order) { if (left <= 0) break; const g = Math.min(left, P.need[u]); res[u] = g; left -= g; }
  if (left > 0 && order.length) res[order[order.length - 1]] = (res[order[order.length - 1]] || 0) + left;
  return { res, left };
}
function dmgCheck(P, order) {
  order = [...new Set(order)].filter(u => P.cands.includes(u));
  const { res, left } = dmgSplit(P, order);
  if (left > 0 && order.length < P.cands.length) return { err: 'Assign all the damage: pick more units.' };
  const used = order.filter(u => res[u] > 0);
  if (used.reduce((s, u) => s + res[u], 0) !== P.total) return { err: 'Assign all the damage: pick more units.' };
  for (const u of used) {
    const before = order.slice(0, order.indexOf(u));
    const skip = P.cands.find(c => P.tier[c] < P.tier[u] && !before.includes(c));
    if (skip !== undefined) return { err: P.tier[skip] === 0 ? 'Units with Tank must be assigned lethal damage first.' : 'Units with Backline must be assigned damage last.' };
  }
  return { res };
}
function combatStep(G) {
  const c = G.cmb; if (!c) return;
  if (!c.toD && askDmg(G, c.att, c.aTot, c.D, 'def', c.aExec, 'toD')) return;
  if (!c.toA && askDmg(G, c.dSeat, c.dTot, c.A, 'att', c.dExec, 'toA')) return;
  combatFinish(G);
}
function askDmg(G, pi, total, uids, role, exec, key) {
  const T = uids.map(u => G.O[u]).filter(o => o && inPlay(o));
  const need = {}, tier = {};
  const noTank = !!G.cmb && all(G, x => inPlay(x) && !x.fd && x.ctl === pi && x.zone === 'bf' && x.bf === G.cmb.bf && C(x).fx.statics.some(s => s.k === 'ignoreTank')).length > 0; // Dune Surfer
  for (const o of T) { need[o.uid] = dmgNeed(G, o, role, exec); tier[o.uid] = noTank ? (kwOf(G, o, 'backline') ? 2 : 1) : dmgTier(G, o); }
  const sum = Object.values(need).reduce((s, n) => s + n, 0);
  // no real choice: nothing to deal, one unit, or enough to kill everything
  if (total <= 0 || T.length < 2 || total >= sum || G.bots[pi] || pi === undefined) {
    G.cmb[key] = Object.fromEntries(assign(G, total, T, role, exec, noTank)); return false;
  }
  G.pend = { pi, kind: 'dmg', key, role, exec, total, cands: T.map(o => o.uid), need, tier, bf: G.cmb.bf,
    label: `Assign ${total} damage at ${CARDS[G.bfs[G.cmb.bf].c].name}` };
  return true;
}
function combatFinish(G, R) {
  if (R) return combatDeaths(G, R);
  const c = G.cmb; G.cmb = null;
  const { bf, att } = c;
  const A = c.A.map(u => G.O[u]).filter(o => o && inPlay(o)), D = c.D.map(u => G.O[u]).filter(o => o && inPlay(o));
  // Mournful Witness: "When a combat that I was in ends, empower me." (checked after the damage, below)
  const witnesses = A.concat(D).filter(o => C(o).fx.statics.some(s => s.k === 'combatEndEmp'));
  const aSeats = [...new Set(A.map(o => o.ctl))], dSeats0 = [...new Set(D.map(o => o.ctl))];
  // Yeti Brawler, Trapping Grounds: "if you assigned 3 or more excess damage" (damage past what was lethal)
  let xs = 0; for (const [u, n] of Object.entries(c.toD || {})) { const o = G.O[u]; if (o && inPlay(o)) xs += Math.max(0, n - Math.max(0, might(G, o, 'def') - (o.dmg || 0))); }
  G.excess = { pi: att, bf, n: xs, tn: G.tn };
  for (const [u, n] of Object.entries(c.toD || {})) { const o = G.O[u]; if (!o || !inPlay(o)) continue; if (hurt(G, o, n, { combat: true }) > 0) for (const q of aSeats) hitBy(o, q); }
  for (const [u, n] of Object.entries(c.toA || {})) { const o = G.O[u]; if (!o || !inPlay(o)) continue; if (hurt(G, o, n, { combat: true }) > 0) for (const q of dSeats0) hitBy(o, q); }
  const dead = [...A.filter(o => o.dmg > 0 && (o.dmg >= might(G, o, 'att') || executed(G, o) || o.decTn === G.tn)), ...D.filter(o => o.dmg > 0 && (o.dmg >= might(G, o, 'def') || executed(G, o) || o.decTn === G.tn))];
  const st = { c, bf, att, aSeats, dSeats0, A: A.map(o => o.uid), D: D.map(o => o.uid), W: witnesses.map(o => o.uid), dead: dead.map(o => o.uid) };
  // Sett, The Boss: the player picks which dying buffed unit to save, if any, before anything dies
  if (settAsk(G, dead, st)) { G.cmb = c; return; }
  combatDeaths(G, st);
}
function combatDeaths(G, st) {
  G.cmb = null;
  const { c, bf, att, aSeats, dSeats0 } = st;
  const live = l => l.map(u => G.O[u]).filter(o => o && inPlay(o));
  const A = live(st.A), D = live(st.D), witnesses = st.W.map(u => G.O[u]).filter(Boolean), dead = live(st.dead);
  G._inCmb = true; try { dieBatch(G, dead, o => (A.includes(o) ? 'att' : 'def')); } finally { G._inCmb = false; }
  for (const o of all(G, x => x.zone === 'bf' && x.bf === bf)) { o.dmg = 0; o.by = undefined; }
  const A2 = sideUnitsAt(G, bf, att), D2 = enemyUnitsAt(G, bf, att);
  // "When I win a combat" (Draven Vanquisher, Corrupt Enforcer, Nidalee Cat Form): the units left on the winning side
  const winFx = W => {
    for (const o of W) if (inPlay(o) && C(o).fx.winCombat) queueOps(G, C(o).fx.winCombat, o, o.ctl, bf);
    // round 9: Grim Resolve ("When it wins a combat this turn, gain 2 XP."), Blossoming Dreamroot ("When you win a combat here, draw 1.")
    for (const o of W) if (inPlay(o) && o.grimTn === G.tn) { G.P[o.ctl].xp += 2; log(G, `Grim Resolve: ${nm(o)} won a combat, so ${G.names[o.ctl]} gains 2 XP.`, o.ctl); }
    for (const q of [...new Set(W.map(o => o.ctl))]) for (const g of all(G, x => inPlay(x) && !x.fd && x.ctl === q && x.zone === 'bf' && x.bf === bf && C(x).fx.statics.some(st => st.k === 'winHereDraw'))) { log(G, `${nm(g)}: ${G.names[q]} won a combat here, so they draw 1.`, q); draw(G, q, 1); }
    // Kha'Zix, Voidreaver: "When you win a combat, gain 1 XP."
    for (const q of [...new Set(W.map(o => o.ctl))]) for (const x of friendlySrcs(G, q)) if (x.ctl === q) for (const st of C(x).fx.statics) if (st.k === 'youWin') queueOps(G, st.ops, x, q, bf);
  };
  if (A2.length && !D2.length) { log(G, `${G.names[att]} wins the combat.`, att); winFx(A2); if (unitsAt(G, bf, att).length) conquer(G, att, bf); }
  else if (!A2.length && D2.length) { const h = holder(G, bf, att, D2); log(G, `${G.names[h]} holds the line.`, h); G.bfs[bf].ctrl = h; winFx(D2); }
  else if (A2.length && D2.length) {
    const sol = all(G, x => inPlay(x) && !x.fd && x.ctl === att && C(x).fx.statics.some(st => st.k === 'solari')).length > 0; // round 15: Symbol of the Solari
    for (const o of sol ? A2.concat(D2) : A2) relocate(G, o, 'base');
    log(G, sol ? `Both sides survive; Symbol of the Solari recalls all units.` : `Both sides survive; the attackers fall back to base.`);
  } else log(G, `Both sides are wiped out.`);
  // "this combat" grants (Durand Memorial) end with the combat
  for (const x of G.cmbGr || []) { const o = G.O[x.uid]; if (o && o.grant && o.grant[x.k] && !x.had) delete o.grant[x.k]; }
  G.cmbGr = [];
  for (const o of witnesses) if (inPlay(o)) empower(G, o, o.ctl);
  // round 13: Affectionate Poro
  for (const o of A.concat(D)) if (inPlay(o) && o.hurtTn !== G.tn && C(o).fx.statics.some(st => st.k === 'poroDraw')) { log(G, `${nm(o)} came out of combat unhurt, so ${G.names[o.ctl]} draws 1.`, o.ctl); draw(G, o.ctl, 1); }
}
/* has pi's team already scored battlefield i this turn (or may not score it: 2v2, held by a teammate at the scoring step)? */
function cantScore(G, pi, i) {
  if (bfStat(G, i, 'scoreFrom3').length && (G.P[pi].tc || 0) < 3) return true;
  if ((G.noScore || []).includes(i) && pi === G.turn) return true;
  return G.P.some((p, q) => isFriend(G, pi, q) && p.scored.includes(i));
}
function conquer(G, pi, bf) {
  const b = G.bfs[bf], p = G.P[pi];
  p.cqOpen = b.ctrl === null; // Yone, Blademaster
  b.ctrl = pi;
  for (const o of all(G, x => x.zone === 'bf' && x.bf === bf && x.fd && x.ctl !== pi)) { trashObj(G, o); }
  log(G, `${G.names[pi]} conquers ${CARDS[b.c].name}.`, pi);
  p.conq = { tn: G.tn, n: (p.conq && p.conq.tn === G.tn ? p.conq.n : 0) + 1 }; // Bloodscent Swarm
  if (!p.cqBf || p.cqBf.tn !== G.tn) p.cqBf = { tn: G.tn, list: [] }; p.cqBf.list.push(bf); // Perched Grimwyrm
  // round 14: Super Mega Death Rocket! ("When you conquer, you may discard 1 to return this from your trash to your hand.")
  if (p.hand.length) for (const u of p.trash) { const x = G.O[u]; if (x && C(x).fx.statics.some(st => st.k === 'rocketBack')) G.q.push({ op: 'mayDo', label: `discard 1 to return ${C(x).name} from your trash to your hand?`, yes: 'Discard 1', ops: [{ op: 'discard', n: 1 }, { op: 'rocketBack', uid: u }], src: u, ctl: pi, here: -1, via: C(x).name }); }
  if (!cantScore(G, pi, bf)) {
    p.scored.push(bf);
    // final point rule: the winning point from a conquer needs every battlefield scored this turn (2v2: except those a
    // teammate held at the scoring step)
    const everyBf = G.bfs.every((x, i) => cantScore(G, pi, i));
    if (teamScore(G, pi) + 1 >= G.target && !everyBf) { log(G, `Final point rule: ${G.names[pi]} draws 1 instead of scoring.`, pi); draw(G, pi, 1, true); }
    else addPoints(G, pi, 1, 'conquer', bf);
  } else if ((G.noScore || []).includes(bf) && !p.scored.includes(bf)) log(G, `${G.names[pi]}'s teammate held ${CARDS[b.c].name} this turn, so it can't be scored.`, pi);
  const Ls = legendsOf(G, pi);
  const cqReps = 1 + unitsAt(G, bf, pi).filter(x => !x.fd && C(x).fx.statics.some(st => st.k === 'cqExtraHere')).length; // round 17: Red Brambleback
  for (let rr = 0; rr < cqReps; rr++) {
  if (rr) log(G, `Red Brambleback: conquer effects trigger again.`, pi);
  for (const o of unitsAt(G, bf, pi)) {
    if (o.rpTn === G.tn && !rr) G.q.push({ op: 'mayDo', label: `Relentless Pursuit: move ${nm(o)} to base?`, yes: 'Move it', botIf: false, ops: [{ op: 'recall', t: { self: true } }], src: o.uid, ctl: pi, here: bf });
    qCqHold(G, o, 'conquer', pi, bf); // its own, Empowered and Equipment conquer effects (Cull, Warmog's Armor ...)
    o.cqTn = G.tn; // Blighted Battleaxe
    { const h = huntOf(G, o); if (h) { p.xp += h; log(G, `${nm(o)} has Hunt ${h}: ${G.names[o.ctl]} gains ${h} XP.`, o.ctl); } }
    manualNote(G, o, 'conquer');
  }
  // gear here: "When you play this or when you conquer here" (Pillaged Armory, Concert Poster)
  for (const g of all(G, x => x.zone === 'bf' && x.bf === bf && x.ctl === pi && C(x).type === 'G' && C(x).fx.gearConquer)) queueOps(G, C(g).fx.gearConquer, g, pi, bf);
  const bc = CARDS[b.c];
  if (bc.fx.bfConquer) queueBf(G, bf, bc.fx.bfConquer, pi);
  if (bc.fx.manual.some(x => x.startsWith('Conquer here'))) log(G, `✋ ${bc.name}: ${bc.fx.manual.join(' ')}`, pi);
  for (const L of Ls) if (C(L).fx.youConquer) queueOps(G, C(L).fx.youConquer, L, pi, bf);
  for (const x of all(G, y => inPlay(y) && !y.fd && y.ctl === pi && C(y).fx.youConquer)) queueOps(G, C(x).fx.youConquer, x, pi, bf);
  }
  for (const L of Ls) manualNote(G, L, 'youConquer');
}
/* points go to the seat and to its team total; the team wins at >= target and strictly more than every other team */
function addPoints(G, pi, n, why, bf) {
  meta(G);
  // Otterpus: "If a player would score 1 point from conquering or holding during their first or second turn, they draw 1 instead."
  if (n === 1 && (why === 'conquer' || why === 'hold') && G.turn === pi && (G.P[pi].tc || 0) <= 2 && all(G, x => inPlay(x) && !x.fd && C(x).fx.statics.some(s => s.k === 'otterpus')).length) { log(G, `Otterpus: it's ${G.names[pi]}'s turn ${G.P[pi].tc || 1}, so they draw 1 instead of scoring.`, pi); draw(G, pi, 1); return; }
  // round 9: Tianna Crownguard ("While I'm at a battlefield, opponents can't gain points.")
  if (n > 0) { const ti = all(G, y => inPlay(y) && !y.fd && isUnit(y) && y.zone === 'bf' && isEnemy(G, y.ctl, pi) && C(y).fx.statics.some(st => st.k === 'noOppPoints'))[0]; if (ti) { log(G, `${nm(ti)} is at a battlefield, so ${G.names[pi]} can't gain points.`, ti.ctl); return; } }
  if (why === 'hold' && n > 0) { const q = G.P[pi]; if (!q.holdPts || q.holdPts.tn !== G.tn) q.holdPts = { tn: G.tn, n: 0 }; q.holdPts.n += n; }
  // Dec 31: for the end screen, where each player's points came from and how the last one was scored
  if (n > 0) { const q = G.P[pi], k = why === 'conquer' || why === 'hold' ? why : 'other'; q.ptsBy = q.ptsBy || {}; q.ptsBy[k] = (q.ptsBy[k] || 0) + n; G.lastPt = { pi, n, why, tn: G.tn, bf: bf === undefined ? -1 : bf }; }
  G.P[pi].pts += n; G.teamPts[teamOf(G, pi)] += n;
  log(G, `${G.names[pi]} scores ${n} (${why}) → ${teamScore(G, pi)}${G.format === '2v2' ? ' for the team' : ''}.`, pi);
  checkWin(G, pi, true);
  // Sumpworks Map: "When an opponent scores, draw 1."
  if (G.win === null && n > 0) for (const x of all(G, y => inPlay(y) && !y.fd && isEnemy(G, y.ctl, pi) && C(y).fx.statics.some(st => st.k === 'oppScores'))) { log(G, `${nm(x)}: an opponent scored, so ${G.names[x.ctl]} draws 1.`, x.ctl); draw(G, x.ctl, 1); }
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
  if (o.att && G.O[o.att]) { G.O[o.att].eq -= (o.eqB || 0); unSpec(G, G.O[o.att], o.uid); }
  for (const g of all(G, x => x.akshan === o.uid && inPlay(x))) { if (g.att) detach(G, g.uid); g.akshan = undefined; g.ctl = g.own; g.zone = 'base'; g.bf = -1; log(G, `${C(g).name} returns to ${G.names[g.own]}.`, g.own); } // round 25: Akshan, Mischievous
  resetObj(o);
  if (o.tok) { o.zone = 'gone'; delete G.O[o.uid]; return; }
  o.zone = 'trash'; p.trash.push(o.uid);
}
/* Stun (rule 424): a stunned unit adds no Might to combat damage, can't be stunned again, and recovers in the end-of-turn
   cleanup. chosen: a spell or ability chose it (Gangplank's Empowered shield). Returns true if it became stunned. */
function stunObj(G, o, pi, sn, chosen) {
  if (!o || !inPlay(o) || !isUnit(o)) return false;
  const c = C(o);
  if (chosen && o.emp && c.fx.empNoHarm && isEnemy(G, o.ctl, pi)) { o.tmp += c.fx.empNoHarm; log(G, `${nm(o)} shrugs off the stun and gets +${c.fx.empNoHarm} might this turn.`, o.ctl); return false; }
  if (o.stun) { log(G, `${nm(o)} is already stunned.`, pi); return false; }
  o.stun = true; log(G, `${sn ? sn + ' stuns ' + nm(o) : nm(o) + ' is stunned'}.`, pi);
  vfx(G, { k: 'stun', uid: o.uid, by: pi });
  if (isEnemy(G, o.ctl, pi)) {
    for (const x of all(G, x => (inPlay(x) || x.zone === 'legend') && !x.fd && x.ctl === pi)) {
      const fx = C(x).fx;
      if (fx.onStun) queueOps(G, fx.onStun, x, pi);
      if (o.zone === 'bf' && isUnit(x) && inPlay(x) && fx.statics.some(s => s.k === 'onStunMoveMe') && !(x.zone === 'bf' && x.bf === o.bf)) G.q.push({ op: 'mayMoveMe', to: o.bf, src: x.uid, ctl: pi, here: -1 });
    }
  }
  return true;
}
function stunnedEnemyOf(G, pi) { return all(G, o => inPlay(o) && isUnit(o) && o.stun && isEnemy(G, o.ctl, pi)).length > 0; }
function condOk(G, op) {
  if (op.cond === 'fdHere') return op.here >= 0 && all(G, x => x.fd && x.zone === 'bf' && x.bf === op.here && x.ctl === op.ctl).length > 0;
  if (op.cond === 'wasOpen') return !!(G.P[op.ctl] && G.P[op.ctl].cqOpen);
  // round 10
  if (op.cond === 'hasBuffedFriend') return all(G, x => inPlay(x) && isUnit(x) && x.ctl === op.ctl && x.buff && x.uid !== op.src).length > 0;
  if (op.cond === 'handAny') return G.P[op.ctl].hand.length > 0;
  if (op.cond === 'deployHere') { const o = G.O[op.src]; return !!o && o.zone === 'bf' && all(G, x => inPlay(x) && !x.fd && x.ctl === o.ctl && x.zone === 'bf' && x.bf === o.bf && C(x).type === 'G' && C(x).kw.deploy).length > 0; } // Jarvan IV, Martial Paragon
  if (op.cond === 'xp3') return (G.P[op.ctl].xp || 0) >= 3;
  if (op.cond === 'deckAny') return G.P[op.ctl].deck.length > 0;
  if (op.cond === 'tags4') { const tags = new Set(); for (const o of all(G, x => inPlay(x) && isUnit(x) && !x.fd && x.ctl === op.ctl)) for (const t of C(o).tags || []) tags.add(t); return ['Bird', 'Cat', 'Dog', 'Poro'].every(t => tags.has(t)); }
  if (op.cond === 'units4Here') return op.here >= 0 && unitsAt(G, op.here, op.ctl).length >= 4;
  if (op.cond === 'myTurn') return G.turn === op.ctl;
  if (op.cond === 'readyEnemyHere') return op.here >= 0 && all(G, x => inPlay(x) && isUnit(x) && !x.exh && x.zone === 'bf' && x.bf === op.here && isEnemy(G, x.ctl, op.ctl)).length > 0;
  if (op.cond === 'hereBf') return op.here >= 0;
  if (op.cond === 'firstConq') { const s = op.src && G.O[op.src]; if (!s || s.fcTn === G.tn) return false; s.fcTn = G.tn; return true; }
  if (op.cond === 'others5') return all(G, x => inPlay(x) && isUnit(x) && x.ctl === op.ctl && x.uid !== op.src).reduce((a, x) => a + might(G, x), 0) >= 5;
  if (op.cond === 'gear3' || op.cond === 'gear2') return all(G, x => inPlay(x) && !x.fd && x.ctl === op.ctl && C(x).type === 'G' && x.uid !== op.src).length >= (op.cond === 'gear3' ? 3 : 2);
  if (op.cond === 'fewerRunes') { const rn = q => (q.begRunes && q.begRunes.tn === G.tn ? q.begRunes.n : q.runes.length); return G.P.some((q, qi) => isEnemy(G, qi, op.ctl) && rn(q) > rn(G.P[op.ctl])); }
  if (op.cond === 'selfAtBf') { const s = op.src && G.O[op.src]; return !!(s && inPlay(s) && s.zone === 'bf'); }
  if (op.cond === 'poro') return all(G, x => inPlay(x) && !x.fd && x.ctl === op.ctl && x.uid !== op.src && ((C(x).tags || []).includes('Poro') || /Poro/.test(C(x).name))).length > 0;
  if (op.cond === 'notMyTurn') return G.turn !== op.ctl;
  // round 8
  if (op.cond === 'fdAtBf' || op.cond === 'fdCard') return all(G, x => x.fd && x.zone === 'bf' && x.ctl === op.ctl).length > 0;
  if (op.cond === 'lv6') return (G.P[op.ctl].xp || 0) >= 6;
  if (op.cond === 'runes7') return G.P[op.ctl].runes.length >= 7;
  if (op.cond === 'oneOtherHere') { const s = op.src && G.O[op.src]; if (!s || !inPlay(s) || s.zone !== 'bf') return false; return unitsAt(G, s.bf, op.ctl).filter(x => x.uid !== s.uid && !x.fd).length === 1; }
  if (op.cond === 'wasFd') { const s = op.src && G.O[op.src]; return !!(s && s.wasFd); }
  if (op.cond === 'hasGear') return all(G, x => inPlay(x) && !x.fd && C(x).type === 'G').length > 0;
  if (op.cond === 'hand1') { const q = G.P[op.ctl], b = q.begHand; return (b && b.tn === G.tn ? b.n : q.hand.length) <= 1; }
  if (op.cond === 'mightyHere') return op.here >= 0 && unitsAt(G, op.here, op.ctl).some(o => might(G, o) >= 5);
  if (op.cond === 'runesLe4') return G.P[op.ctl].runes.length <= 4;
  if (op.cond === 'runeDeckEmpty') return !G.P[op.ctl].runeDeck.length;
  if (op.cond === 'units7Here') return op.here >= 0 && unitsAt(G, op.here, op.ctl).length >= 7;
  if (op.cond === 'hasBuffed') return all(G, x => inPlay(x) && isUnit(x) && x.buff && isFriend(G, x.ctl, op.ctl)).length > 0;
  if (op.cond === 'champInTrash') { const P = G.P[op.ctl]; return !!(P.champ && G.O[P.champ] && G.O[P.champ].zone === 'trash'); }
  if (op.cond === 'enemyAloneFrom') { const b = G._fromBf; if (b === undefined || b === null) return false; return all(G, x => inPlay(x) && isUnit(x) && x.zone === 'bf' && x.bf === b && isEnemy(G, x.ctl, op.ctl)).length === 1; }
  if (op.cond === 'enemyAlone') { const s = op.src && G.O[op.src]; if (!s || s.zone !== 'bf') return false; return all(G, x => inPlay(x) && isUnit(x) && x.zone === 'bf' && x.bf === s.bf && isEnemy(G, x.ctl, s.ctl)).length === 1; }
  if (op.cond === 'ctrlHere') return op.here >= 0 && G.bfs[op.here].ctrl === op.ctl;
  // The Waters' Wage: "If it's your turn and you played this from face down"
  if (op.cond === 'fdOwnTurn' || op.cond === 'notFdOwnTurn') { const s = op.src && G.O[op.src]; const y = !!(s && s.wasFd) && G.turn === op.ctl; return op.cond === 'fdOwnTurn' ? y : !y; }
  if (/^oppNear\d+$/.test(op.cond || '')) return oppNear(G, op.ctl, +op.cond.slice(7));
  if (op.cond === 'excess5') { const x = G.excess; return !!(x && x.pi === op.ctl && x.tn === G.tn && (op.here < 0 || x.bf === op.here) && x.n >= 5); } // Tryndamere, Barbarian; Sivir, Ambitious
  if (op.cond === 'excess3') { const x = G.excess; return !!(x && x.pi === op.ctl && x.tn === G.tn && (op.here < 0 || x.bf === op.here) && x.n >= 3); }
  if (op.cond === 'swain3') { const k = G.P[op.ctl].kinds; return !!(k && k.tn === G.tn && k.U && k.G && k.S); }
  if (op.cond === 'friendGear') return all(G, x => inPlay(x) && !x.fd && x.ctl === op.ctl && C(x).type === 'G').length > 0;
  if (op.cond === 'leblanc') { const s = op.src && G.O[op.src]; return !!(s && !s.exh && G.P[op.ctl].hand.length && op.here >= 0 && all(G, x => x.zone === 'bf' && x.bf === op.here && isUnit(x) && !x.fd).length); }
  if (op.cond === 'brushOrig') return op.here >= 0 && G.bfs[op.here].orig !== undefined;
  if (op.cond === 'fromHand') { const s = op.src && G.O[op.src]; return !!(s && s.fromHand); }
  return true;
}
/* G._batch: units dying at the same moment (combat damage, lethal damage checked together, "kill all"), with where they
   stood and their Might then, so "if I died alone" counts the others that died beside me and "if I was [Mighty]" uses combat Might */
/* Counter Strike: "The next time that unit would be dealt damage this turn, prevent it." Returns the damage actually dealt. */
/* damage, after prevention: Unyielding Spirit (no spell or ability damage this turn), Esteemed Hierophant (none from enemy
   spells and abilities while its controller has 7+ runes), Counter Strike (the next hit, all of it), Ki Barrier (the next N) */
// round 13: Fretful Feline ("When I become ready, give me +2 might this turn.")
function readyHook(G, o, awaken) { if (!isUnit(o) || !inPlay(o)) return;
  if (C(o).fx.statics.some(s => s.k === 'jayceReady')) G.q.push({ op: 'modal', pick: 1, modes: [{ label: 'Assault 2', ops: [{ op: 'grant', k: 'assault', n: 2, t: { self: true } }] }, { label: 'Deflect 2', ops: [{ op: 'grant', k: 'deflect', n: 2, t: { self: true } }] }, { label: 'Ganking', ops: [{ op: 'grant', k: 'ganking', n: true, t: { self: true } }] }], src: o.uid, ctl: o.ctl, here: o.zone === 'bf' ? o.bf : -1, via: 'Jayce, Hammer in Hand' }); // round 18
 for (const st of C(o).fx.statics) if (st.k === 'readyM' || st.k === 'ireliaF') { o.tmp += st.n; log(G, `${nm(o)} becomes ready and gets +${st.n} might this turn.`, o.ctl); }
  if (!awaken) for (const x of all(G, y => inPlay(y) && !y.fd && y.ctl === o.ctl && C(y).fx.statics.some(st => st.k === 'havenM'))) { o.tmp += 1; log(G, `${nm(x)}: ${nm(o)} gets +1 might this turn.`, o.ctl); } } // Pirate's Haven
function hurt(G, o, n, src) {
  const r = hurt0(G, o, n, src);
  if (r > 0) o.hurtTn = G.tn;
  if (r > 0 && o.guilTn === G.tn && inPlay(o)) { o.guilTn = undefined; log(G, `${nm(o)} took damage: Noxian Guillotine kills it.`, o.ctl); o.dmg = Math.max(o.dmg, 999); }
  return r;
}
function hurt0(G, o, n, src) {
  if (!(n > 0)) return 0;
  // round 9: Kayn, Unleashed ("If I have moved twice this turn, I don't take damage.")
  if (o.mvTn === G.tn && o.mvN >= 2 && C(o).fx.statics.some(s => s.k === 'kaynNoDmg')) { log(G, `${nm(o)} moved twice this turn and takes no damage.`, o.ctl); vfx(G, { k: 'shield', uid: o.uid }); return 0; }
  // Ambessa, The Wolf (while Empowered): "I can't be dealt damage unless I'm in combat."
  if (o.emp && C(o).fx.statics.some(s => s.k === 'empNoDmg') && !(src && src.combat) && !(G.sd && G.sd.combat && o.zone === 'bf' && o.bf === G.sd.bf)) { log(G, `${nm(o)} can't be dealt damage outside combat.`, o.ctl); vfx(G, { k: 'shield', uid: o.uid }); return 0; }
  // Void Gate: "Spells and abilities deal 1 Bonus Damage to units here."
  if (src && src.sa && o.zone === 'bf') for (const st of bfStat(G, o.bf, 'voidGate')) n += st.n;
  // Annie, Fiery: "Your spells and abilities deal 1 Bonus Damage."
  if (src && src.sa && src.pi !== undefined && G.P[src.pi]) for (const x of friendlySrcs(G, src.pi)) if (x.ctl === src.pi) for (const st of C(x).fx.statics) if (st.k === 'saBonus' && (st.eqOnly ? !!x.att : isUnit(x))) n += st.n; // Rabadon's Deathcrown: only while attached
  if (src && src.sa) {
    if (G.noSA === G.tn) { log(G, `${nm(o)}: the ${n} damage is prevented (no spell or ability damage this turn).`, o.ctl); vfx(G, { k: 'shield', uid: o.uid }); return 0; }
    if (src.pi !== undefined && src.pi !== o.ctl && !allies(G, src.pi).includes(o.ctl) && C(o).fx.statics.some(x => x.k === 'saWard' && G.P[o.ctl].runes.length >= x.n)) { log(G, `${nm(o)}: the ${n} damage is prevented.`, o.ctl); vfx(G, { k: 'shield', uid: o.uid }); return 0; }
  }
  if (o.dblTn === G.tn) n *= 2; // Lotus Trap: "Double all damage that would be dealt to it this turn."
  if (o.prevent === G.tn) { o.prevent = undefined; log(G, `${nm(o)}: the ${n} damage is prevented.`, o.ctl); vfx(G, { k: 'shield', uid: o.uid }); return 0; }
  if (o.prevTn === G.tn && o.prevN > 0) {
    const k = Math.min(n, o.prevN); o.prevN -= k; n -= k;
    log(G, `${nm(o)}: ${k} damage prevented${o.prevN ? ` (${o.prevN} more can be prevented this turn)` : ''}.`, o.ctl); vfx(G, { k: 'shield', uid: o.uid });
    if (!o.prevN) { o.prevN = undefined; o.prevTn = undefined; }
    if (!n) return 0;
  }
  o.dmg += n; if (G.decree === G.tn) o.decTn = G.tn; // Imperial Decree: "When any unit takes damage this turn, kill it."
  return n;
}
const prevLeft = (G, o) => (o.prevTn === G.tn && o.prevN > 0 ? o.prevN : 0);
/* Sett, The Boss ("If a buffed unit you control would die, you MAY pay {Body}, exhaust me, and spend its buff ..."):
   a human picks which of their dying buffed units to save, or none, before the deaths happen (riftboundfaq: the ability
   is optional). Bots save the first one automatically. Sett exhausts, so at most one unit is saved per use. */
function settCands(G, q, list) {
  if (!legendsOf(G, q).some(x => !x.exh && C(x).fx.statics.some(s => s.k === 'settSave'))) return [];
  if (!planPay(G, q, { e: 0, reqs: [{ doms: ['Body'], n: 1 }] })) return [];
  return list.filter(o => o && inPlay(o) && isUnit(o) && o.ctl === q && o.buff && o.settNo !== G.tn && o.settTn !== G.tn);
}
function settAsk(G, list, resume) {
  if (G.pend || G.win !== null || !list || !list.length) return false;
  for (let q = 0; q < G.P.length; q++) {
    if (G.bots[q]) continue;
    const cs = settCands(G, q, list); if (!cs.length) continue;
    const one = cs.length === 1;
    G.pend = { pi: q, kind: 'target', what: 'settPick', cands: cs.map(o => o.uid), n: 1, upTo: true, resume: resume || null,
      label: one ? `Sett, The Boss: save ${nm(cs[0])}? Pay {Body}, exhaust Sett and spend its buff to heal, exhaust and recall it`
        : `Sett, The Boss: pick one dying unit to save (pay {Body}, exhaust Sett, spend its buff), or don't save any` };
    log(G, one ? `${nm(cs[0])} would die. ${G.names[q]} may use Sett, The Boss to save it.` : `${cs.map(nm).join(', ')} would die. ${G.names[q]} may use Sett, The Boss to save one of them.`, q);
    return true;
  }
  return false;
}
function settBest(G, P) { const L = P.cands.map(u => G.O[u]).filter(o => o && inPlay(o)).sort((a, b) => unitValue(G, b) - unitValue(G, a)); return L.length ? [L[0].uid] : []; }
function settAnswer(G, pi, P, pick) {
  for (const u of P.cands) { const o = G.O[u]; if (!o) continue; if (u === pick[0]) { o.settTn = G.tn; o.settNo = undefined; } else o.settNo = G.tn; }
  if (!pick.length) log(G, `${G.names[pi]} doesn't use Sett, The Boss.`, pi);
  G.pend = null;
  if (P.resume) combatFinish(G, P.resume);
}
/* "instead of dying" replacements: Highlander and Tactical Retreat (the next time it would die this turn), Guardian Angel
   attached to it, a friendly face-up Zhonya's Hourglass. Each heals the unit, exhausts it and recalls it to base. */
function saveFromDeath(G, o) {
  if (!isUnit(o) || !inPlay(o)) return false;
  let why = null;
  if (o.saveTn === G.tn) { o.saveTn = undefined; why = o.saveBy || 'its shield'; }
  if (!why) { const ga = all(G, x => x.att === o.uid && C(x).name === 'Guardian Angel')[0]; if (ga) { why = 'Guardian Angel'; log(G, `Guardian Angel is discarded instead.`, o.ctl); trashObj(G, ga); } }
  if (!why) { const z = all(G, x => inPlay(x) && !x.fd && C(x).name === "Zhonya's Hourglass" && x.ctl === o.ctl)[0]; if (z) { why = "Zhonya's Hourglass"; log(G, `Zhonya's Hourglass is destroyed instead.`, o.ctl); trashObj(G, z); } }
  // round 16: Unlicensed Armory ("The next time it would die this turn, you may pay {Fury} to heal it, exhaust it, and recall it instead.") — paid automatically when you can
  if (!why && o.armTn === G.tn) { o.armTn = undefined; const plan = planPay(G, o.ctl, { e: 0, reqs: [{ doms: ['Fury'], n: 1 }] }); if (plan) { const paid = doPay(G, o.ctl, plan); why = `Unlicensed Armory (${G.names[o.ctl]} pays ${paid})`; } }
  // round 18: Altar of Blood ("If a unit here would die during combat, its controller may pay {A}{A}{A} to heal it, exhaust it, and recall it instead.") — paid when they can
  if (!why && o.zone === 'bf' && G.sd && G.sd.combat && bfStat(G, o.bf, 'altarBlood').length) { const plan = planPay(G, o.ctl, { e: 0, reqs: [{ doms: DOMAINS, n: 3 }] }); if (plan) { const paid = doPay(G, o.ctl, plan); why = `Altar of Blood (${G.names[o.ctl]} pays ${paid})`; } }
  // Soraka, Wanderer: "If another unit you control here would die, if it has less Might than me, instead heal it, exhaust it, and recall it."
  if (!why) { const sk = all(G, x => x.uid !== o.uid && inPlay(x) && !x.fd && x.ctl === o.ctl && C(x).fx.statics.some(st => st.k === 'sorakaSave') && x.zone === o.zone && (x.zone !== 'bf' || x.bf === o.bf) && might(G, o) < might(G, x))[0]; if (sk) why = nm(sk); }
  // Sett, The Boss: "If a buffed unit you control would die, you may pay {Body}, exhaust me, and spend its buff to heal it, exhaust it, and recall it instead."
  if (!why && o.buff && !(o.settNo === G.tn && !G.bots[o.ctl])) { o.settTn = undefined; const L = legendsOf(G, o.ctl).find(x => !x.exh && C(x).fx.statics.some(s => s.k === 'settSave'));
    if (L && !L.exh && C(L).fx.statics.some(s => s.k === 'settSave')) { const plan = planPay(G, o.ctl, { e: 0, reqs: [{ doms: ['Body'], n: 1 }] }); if (plan) { const paid = doPay(G, o.ctl, plan); exhaustObj(G, L); o.buff = C(o).fx.statics.some(s => s.k === 'anyBuffs') ? o.buff - 1 : 0; spentBuff(G, o.ctl); why = `Sett (${G.names[o.ctl]} pays {Body}${paid ? ', ' + paid : ''}, exhausts Sett and spends its buff)`; } } }
  // Mordekaiser, Twice Slain: "Once each turn, if I would die, you may kill a friendly unit to heal me, exhaust me, and recall me instead."
  if (!why && o.mordeTn !== G.tn && C(o).fx.statics.some(s => s.k === 'mordeSave')) {
    const B = (G._batch || []).map(x => x.uid), mv = unitValue(G, o);
    const vs = all(G, x => x.uid !== o.uid && inPlay(x) && isUnit(x) && !x.fd && x.ctl === o.ctl)
      .map(x => ({ x, v: B.includes(x.uid) ? -100 : x.tok ? -10 + unitValue(G, x) : unitValue(G, x) })).filter(y => y.v < mv).sort((a, b) => a.v - b.v);
    if (vs.length) { const v = vs[0].x; o.mordeTn = G.tn; log(G, `${nm(o)} would die, so ${G.names[o.ctl]} kills ${nm(v)} instead.`, o.ctl); die(G, v); why = `Mordekaiser (${nm(v)} died in his place)`; }
  }
  if (!why) return false;
  o.dmg = 0; o.exh = true; o.stun = false; relocate(G, o, 'base');
  log(G, `${nm(o)} would die, but ${why} saves it: healed, exhausted and recalled to base.`, o.ctl);
  vfx(G, { k: 'save', uid: o.uid });
  return true;
}
function dieBatch(G, list, roleOf) {
  G._batchId = 'b' + (G._seqN = (G._seqN || 0) + 1);
  G._batch = list.map(o => ({ uid: o.uid, ctl: o.ctl, zone: o.zone, bf: o.bf, m: might(G, o, roleOf ? roleOf(o) : undefined) }));
  try { for (const o of list) { if (roleOf && o.dmg < might(G, o, roleOf(o))) burnLog(G, o); die(G, o); } } finally { G._batch = null; }
}
/* round 14: Immortal Phoenix ("When you kill a unit with a spell, you may pay {1}{Fury} to play me from your trash.") */
function phoenixWatch(G, o) {
  const s = G.spRes && G.O[G.spRes]; if (!s || !isUnit(o)) return;
  const k = s.ctl; if (k === undefined || k === null || !G.P[k]) return;
  for (const u of G.P[k].trash) { const x = G.O[u]; if (x && C(x).fx.statics.some(st => st.k === 'phoenix') && x.phxSp !== G.spRes) { x.phxSp = G.spRes; G.q.push({ op: 'mayPay', cost: { e: 1, p: { Fury: 1 }, any: 0 }, ops: [{ op: 'playThis', uid: u }], src: u, ctl: k, here: -1, via: C(x).name }); } }
}
function die(G, o) {
  if (!inPlay(o)) return;
  if (saveFromDeath(G, o)) return;
  phoenixWatch(G, o);
  const c = C(o), ctl = o.ctl, at = o.bf, zone = o.zone, emp = !!o.emp;
  const B = G._batch || [], me = B.find(x => x.uid === o.uid);
  const sameLoc = x => (zone === 'bf' ? x.zone === 'bf' && x.bf === at : x.zone === 'base' && x.ctl === ctl);
  const others = all(G, x => x.uid !== o.uid && inPlay(x) && isUnit(x) && !x.fd && !isEnemy(G, x.ctl, ctl) && sameLoc(x)).length
    + B.filter(x => x.uid !== o.uid && G.O[x.uid] && !inPlay(G.O[x.uid]) && isUnit(G.O[x.uid]) && !isEnemy(G, x.ctl, ctl) && sameLoc(x)).length;
  const flags = { alone: others === 0, notAlone: others > 0, mighty: (me ? me.m : might(G, o)) >= 5, begin: G.inBegin === ctl, notBegin: G.inBegin !== ctl };
  // extra triggers: "Your [Deathknell] effects trigger an additional time" and "Friendly [Deathknell] effects here ..."
  const srcs = all(G, x => x.uid !== o.uid && inPlay(x) && !x.fd && !isEnemy(G, x.ctl, ctl));
  const extra = srcs.filter(x => C(x).fx.statics.some(s => s.k === 'dkExtra')).length
    + (zone === 'bf' ? srcs.filter(x => x.zone === 'bf' && x.bf === at && C(x).fx.statics.some(s => s.k === 'dkExtraHere')).length : 0)
    + svN(G, o); // round 28: Svellsongur's copy of the Deathknell
  log(G, `${nm(o)} dies.`, ctl);
  if (isUnit(o) && G.inBegin === ctl) { const q = G.P[ctl]; q.begDiedTn = G.tn; // round 17: Shadow Watcher, Shard of Undoing
    if (q.shardTn !== G.tn && all(G, x => x.uid !== o.uid && inPlay(x) && !x.fd && x.ctl === ctl && C(x).fx.statics.some(st => st.k === 'shard')).length) { q.shardTn = G.tn; log(G, `Shard of Undoing: each opponent must kill one of their units.`, ctl); for (let k = 0; k < nSeats(G); k++) if (isEnemy(G, k, ctl) && all(G, x => inPlay(x) && isUnit(x) && x.ctl === k).length) G.q.push({ op: 'kill', t: { side: 'friend', where: 'any', kinds: ['U'], n: 1, forced: true }, src: null, ctl: k, here: -1, via: 'Shard of Undoing' }); } }
  // round 16: Battlefield Armorer (a friendly gear at a battlefield), Altar of Memories (a friendly unit)
  if (C(o).type === 'G' && zone === 'bf' && !o.tok) for (const x of all(G, y => y.uid !== o.uid && inPlay(y) && !y.fd && y.ctl === ctl && C(y).fx.statics.some(st => st.k === 'armorer'))) G.q.push({ op: 'mayPay', cost: { e: 1, p: {}, any: 0 }, ops: [{ op: 'returnUid', uid: o.uid }], src: x.uid, ctl, here: -1, via: C(x).name });
  if (isUnit(o)) for (const x of all(G, y => y.uid !== o.uid && inPlay(y) && !y.fd && !y.exh && y.ctl === ctl && C(y).fx.statics.some(st => st.k === 'altar'))) G.q.push({ op: 'mayExhaust', what: 'draw 1, then put a card from your hand on top or bottom of your deck', ops: [{ op: 'draw', n: 1 }, { op: 'handToDeck' }], src: x.uid, ctl, here: -1, via: C(x).name });
  if (o.stun && isUnit(o)) {
    // Storm Raptor: "When a stunned enemy unit here dies, draw 1"; Solari Shrine: "When you kill a stunned enemy unit, you may exhaust this to draw 1"
    const killers = (G._killer !== undefined && G._killer !== null ? [G._killer] : []).concat(o.by || []);
    for (const x of all(G, x => inPlay(x) && !x.fd && isEnemy(G, x.ctl, ctl))) for (const s of C(x).fx.statics) {
      if (s.k === 'stunnedDiesDraw' && zone === 'bf' && x.zone === 'bf' && x.bf === at) { log(G, `${C(x).name}: a stunned enemy died here.`, x.ctl); G.q.push({ op: 'draw', n: s.n, src: x.uid, ctl: x.ctl, here: -1 }); }
      if (s.k === 'killStunnedDraw' && !x.exh && killers.includes(x.ctl)) G.q.push({ op: 'mayExhaust', what: `draw ${s.n}`, ops: [{ op: 'draw', n: s.n }], src: x.uid, ctl: x.ctl, here: -1 });
    }
  }
  const all0 = (c.fx.death || []).concat(emp && c.fx.empDeath ? c.fx.empDeath : []).concat(...(isUnit(o) ? eqGears(G, o).map(x => (C(x).fx.eq || {}).death || []) : [])); // Sacred Shears
  const deathOps = all0.filter(x => !x.if || flags[x.if]);
  // Black Rose Sanctum: "the first time each turn a non-token unit they control dies here, they play a 1 {M} Recruit unit token to their base"
  if (zone === 'bf' && !o.tok && isUnit(o) && bfStat(G, at, 'dieRecruit').length) { G.brs = G.brs || {}; const k = at + ':' + ctl; if (G.brs[k] !== G.tn) { G.brs[k] = G.tn; queueBf(G, at, [{ op: 'token', name: 'Recruit', n: 1, m: 1 }], ctl); } }
  const wasUnit = isUnit(o), wasTok = !!o.tok, flour = o.flour, banT = o.banTn === G.tn, wasBuffed = !!o.buff;
  // round 9: Draven, Audacious ("When I die in combat, choose an opponent. They score 1 point.")
  if (G._inCmb && c.fx.statics.some(s => s.k === 'dravenDie')) G.q.push({ op: 'pickPlayer', sub: 'score', opp: true, src: null, ctl, here: -1, via: c.name });
  // Deadly Flourish: "When it dies this turn, play a Gold gear token exhausted."
  if (flour && flour.tn === G.tn) makeGearTokens(G, flour.pi, 'Gold', 1, false, -1, 'Deadly Flourish');
  const zds = wasUnit && !wasTok ? all(G, g => g.att === o.uid && C(g).fx.statics.some(s => s.k === 'zeroDrive')) : []; // round 27: The Zero Drive gives "[Deathknell] — Banish me."
  trashObj(G, o);
  for (const g of zds) G.q.push({ op: 'zdBan', who: o.uid, src: g.uid, ctl, here: -1, via: C(g).name });
  if (banT && !wasTok && o.zone === 'trash') banishCard(G, o, 'Smite'); // Smite: "If it would die this turn, banish it instead."
  if (wasUnit || c.type === 'G') G.P.forEach((q, qi) => { if (!isEnemy(G, qi, ctl)) q.friendDiedTn = G.tn; }); // Lingering Animus
  if (wasUnit) { G._diedAt = zone === 'bf' ? at : -1; G._diedBuff = wasBuffed; unitDiedWatch(G, o, c, ctl, wasTok); G._diedAt = undefined; G._diedBuff = false; }
  if (all0.length && !deathOps.length) log(G, `${c.name}'s Deathknell doesn't apply (${all0[0].if === 'alone' ? 'it wasn\'t alone' : all0[0].if === 'notAlone' ? 'it died alone' : all0[0].if === 'mighty' ? 'it wasn\'t Mighty' : 'condition not met'}).`, ctl);
  if (deathOps.length) for (let k = 0; k <= extra; k++) { if (k) log(G, `${c.name}'s Deathknell triggers again.`, ctl); const n0 = G.q.length; queueOps(G, deathOps, o, ctl, zone === 'bf' ? at : -1); if (o.tok) for (let j = n0; j < G.q.length; j++) G.q[j].via = G.q[j].via || c.name; }
  const man = c.fx.manual.filter(x => x.startsWith('Deathknell') || (emp && x.startsWith('While Empowered: Deathknell')));
  if (man.length) { log(G, `✋ Resolve by hand — ${c.name}: ${man.join(' ')}`, ctl); G.manualFlag = (G.manualFlag || 0) + 1; }
}

/* Viktor, Leader: "When another non-Recruit unit you control dies ..."; Pyke, Returned: "Once each turn, when an enemy
   unit dies while I'm at a battlefield ..."; Sivir, Battle Mistress: "When one or more enemy units die, ready me." */
function unitDiedWatch(G, o, c, ctl, wasTok) {
  G.P.forEach((q, qi) => { if (isEnemy(G, qi, ctl)) q.enemyDiedTn = G.tn; }); // Spoils of War
  G.unitDiedTn = G.tn; // Towering Pairofant
  // Siphoning Strike: "When it dies this turn, channel 1 rune exhausted."
  if (o.dieCh && o.dieCh.tn === G.tn) { const k = channel(G, o.dieCh.pi, 1, true); log(G, `Siphoning Strike: ${nm(o)} died, so ${G.names[o.dieCh.pi]} channels ${k} rune${k === 1 ? '' : 's'} exhausted.`, o.dieCh.pi); o.dieCh = null; }
  // Nasus, Guardian of Knowledge: "Once each turn, when an enemy unit here dies, channel 1 rune exhausted."
  const dAt = G._diedAt; if (dAt !== undefined && dAt >= 0) for (const x of all(G, y => inPlay(y) && !y.fd && isUnit(y) && y.zone === 'bf' && y.bf === dAt && isEnemy(G, y.ctl, ctl) && C(y).fx.statics.some(st => st.k === 'enemyDiesHereCh'))) if (x.ndTn !== G.tn) { x.ndTn = G.tn; const k = channel(G, x.ctl, 1, true); log(G, `${nm(x)}: an enemy unit died here, so ${G.names[x.ctl]} channels ${k} rune${k === 1 ? '' : 's'} exhausted.`, x.ctl); }
  // round 9: Vanguard Helm ("When a buffed friendly unit dies, buff another friendly unit."), Demacian Illuminators ("When one or more friendly units die, [Buff] a friendly unit.")
  { const key = G._batch ? G._batchId : 'd' + (G._seqN = (G._seqN || 0) + 1);
    for (const x of all(G, y => inPlay(y) && !y.fd && y.uid !== o.uid && isFriend(G, y.ctl, ctl))) for (const s of C(x).fx.statics) {
      if (s.k === 'buffedDiesBuff' && G._diedBuff) { log(G, `${nm(x)}: a buffed friendly unit died.`, x.ctl); G.q.push({ op: 'buff', t: TG('friend', ['U']), src: x.uid, ctl: x.ctl, here: -1 }); }
      if (s.k === 'friendsDieBuff' && x.fdbKey !== key) { x.fdbKey = key; log(G, `${nm(x)}: a friendly unit died.`, x.ctl); G.q.push({ op: 'buff', t: TG('friend', ['U']), src: x.uid, ctl: x.ctl, here: -1 }); }
    } }
  // Wraith of Echoes: "The first time a friendly unit dies each turn, draw 1."
  for (const x of all(G, x => inPlay(x) && !x.fd && isFriend(G, x.ctl, ctl))) for (const s of C(x).fx.statics) if (s.k === 'firstFriendDies' && x.ffdTn !== G.tn) { x.ffdTn = G.tn; log(G, `${nm(x)}: the first friendly unit died this turn.`, x.ctl); queueOps(G, s.ops, x, x.ctl); }
  for (const x of all(G, x => inPlay(x) && !x.fd && x.uid !== o.uid).concat(G.P.flatMap((p, qi) => legendsOf(G, qi)))) for (const s of C(x).fx.statics) {
    if (s.k === 'otherDiesAll' && x.ctl === ctl && isUnit(x)) { log(G, `${nm(x)}: another friendly unit died.`, ctl); queueOps(G, s.ops, x, ctl); }
    if (s.k === 'otherDies' && x.ctl === ctl && isUnit(x) && c.name !== 'Recruit') { log(G, `${nm(x)}: another unit died.`, ctl); queueOps(G, s.ops, x, ctl); }
    if (s.k === 'enemyDiesOnce' && isEnemy(G, x.ctl, ctl) && x.zone === 'bf' && x.diedTn !== G.tn) { x.diedTn = G.tn; log(G, `${nm(x)}: an enemy unit died.`, x.ctl); queueOps(G, s.ops, x, x.ctl); }
    if (s.k === 'enemiesDie' && isEnemy(G, x.ctl, ctl) && x.exh) { x.exh = false; log(G, `${nm(x)} readies (an enemy unit died).`, x.ctl); }
  }
}
/* ------------------------------------------------------------ effects queue */
function queueBf(G, i, ops, ctl) {
  if (!ops || !ops.length) return;
  const n0 = G.q.length; queueOps(G, ops, null, ctl, i);
  for (let k = n0; k < G.q.length; k++) G.q[k].via = CARDS[G.bfs[i].c].name;
}
function bfStat(G, i, k) { const b = G.bfs[i]; return b ? CARDS[b.c].fx.statics.filter(s => s.k === k) : []; }
const SV_TRIG = ['sdBegin', 'winCombat', 'exhausted', 'becomeEmp', 'moveFrom', 'attack', 'conquer', 'hold', 'defend', 'move', 'begin', 'end', 'youConquer', 'youHold'];
function queueOps(G, ops, src, ctl, here) {
  // round 28: a unit's printed trigger fires once more for each Svellsongur attached to it
  if (src && ops && G.O && C(src).type === 'U' && !queueOps._sv) { const n = svN(G, src); if (n && SV_TRIG.some(k => C(src).fx[k] === ops)) { queueOps._sv = true; try { for (let k = 0; k < n; k++) { log(G, `Svellsongur: ${nm(src)}'s copied text triggers too.`, ctl); queueOps(G, ops, src, ctl, here); } } finally { queueOps._sv = false; } } }
  const at = here !== undefined && here !== null && here >= 0 ? here : (src && src.zone === 'bf' ? src.bf : -1);
  for (const op of ops) G.q.push(Object.assign(JSON.parse(JSON.stringify(op)), { src: src ? src.uid : null, ctl, here: at }));
}
function sameLocation(a, b) {
  return a.zone === b.zone && (a.zone === 'bf' ? a.bf === b.bf : a.ctl === b.ctl);
}
function cands(G, op) {
  const t = op.t, src = op.src && G.O[op.src];
  return all(G, o => {
    if (!inPlay(o) || o.fd) return false;
    const k = C(o).type; if (!t.kinds.includes(k) && !(o.oriU && t.kinds.includes('U'))) return false;
    if (t.notAtt && o.att) return false;
    if (k === 'G' && o.att) { /* attached gear still targetable */ }
    // friendly = same team (2v2 teammates included), enemy = another team
    if (t.side === 'enemy' && !isEnemy(G, o.ctl, op.ctl)) return false;
    if (t.buffed && !o.buff) return false;
    if (t.side === 'friend' && isEnemy(G, o.ctl, op.ctl)) return false;
    if (t.side === 'own' && o.ctl !== op.ctl) return false;
    if (t.notSelf && o.uid === op.src) return false;
    // round 11: Dragon's Rage ("another enemy unit at its destination"), Resonating Strike ("a unit at a different location")
    if (t.atKey) { const k = G.O[pkGet(G, op, t.atKey)]; if (!k || k.zone !== o.zone || (k.zone === 'bf' && k.bf !== o.bf) || (k.zone === 'base' && k.ctl !== o.ctl)) return false; }
    if (t.notKey && o.uid === pkGet(G, op, t.notKey)) return false;
    if (t.notHere && o.zone === 'bf' && o.bf === op.here) return false;
    if (t.notUid && o.uid === t.notUid) return false;
    if (t.hasKw && !C(o).kw[t.hasKw]) return false;
    if (t.where === 'bf' && o.zone !== 'bf') return false;
    if (t.where === 'hereBf' && (op.here < 0 || o.zone !== 'bf' || o.bf !== op.here)) return false;
    if (t.movedThrough && o.bf !== (op.moveFrom ?? op.from) && o.bf !== op.here) return false;
    if (t.where === 'base' && o.zone !== 'base') return false;
    if (t.where === 'here') { if (op.here >= 0) { if (!(o.zone === 'bf' && o.bf === op.here)) return false; } else if (o.zone !== 'base' || o.ctl !== op.ctl) return false; }
    if (t.loc) { if (t.loc.bf >= 0) { if (!(o.zone === 'bf' && o.bf === t.loc.bf)) return false; } else if (!(o.zone === 'base' && o.ctl === t.loc.base)) return false; }
    if (t.where === 'sd') { const b = G.sd ? G.sd.bf : op.here; if (!(o.zone === 'bf' && o.bf === b)) return false; }
    if (t.notKey && pkGet(G, op, t.notKey) === o.uid) return false;
    if (t.attacking && !(G.sd && o.zone === 'bf' && o.bf === G.sd.bf && isFriend(G, o.ctl, G.sd.att))) return false;
    if (t.prevLoc) { const q = G.O[(G.lastTg || [])[0]]; if (!q || !(q.zone === o.zone && (q.zone === 'bf' ? q.bf === o.bf : q.ctl === o.ctl))) return false; }
    if (t.pairEnemy && !(o.zone === 'bf' && enemyUnitsAt(G, o.bf, op.ctl).length)) return false;
    if (t.maxM !== undefined && might(G, o) > t.maxM) return false;
    if (t.dom && !C(o).dom.includes(t.dom)) return false; // Decree of Discord: enemy Order units
    if (t.maxTotM !== undefined && might(G, o) > t.maxTotM) return false; // can't fit under the total on its own
    if (t.lessKey) { const me = G.O[pkGet(G, op, t.lessKey)]; if (!me || might(G, o) >= might(G, me)) return false; } // Public Execution
    if (t.unitBf && isUnit(o) && o.zone !== 'bf') return false; // Fading Memories: a unit at a battlefield, or a gear
    if (t.notTemp && hasTemporary(o)) return false; // Shadow's Call
    if (t.lessSrc) { const me = G.O[op.src]; if (!me || might(G, o, 'def') >= might(G, me, 'att')) return false; }
    if (t.minM !== undefined && might(G, o) < t.minM) return false;
    if (t.tok && !o.tok) return false;
    if (t.maxE !== undefined && (C(o).e || 0) > t.maxE) return false;
    if (t.name && C(o).name !== t.name) return false;
    if (t.tag && !hasTag(G, o, t.tag)) return false;
    if (t.emp && !o.emp) return false; if (t.notEmp && o.emp) return false; // round 18
    if (isEnemy(G, o.ctl, op.ctl) && !t.all && C(o).fx.statics.some(st => st.k === 'yiLv') && (G.P[o.ctl].xp || 0) >= 16) return false; // Master Yi, Unstoppable [Level 16]
    if (t.decree && !((G.sd && G.sd.combat && o.zone === 'bf' && o.bf === G.sd.bf && enemyUnitsAt(G, o.bf, o.ctl).some(e => C(e).dom.includes('Fury'))) || G.chain.some(it => it.abil === undefined && isEnemy(G, it.ctl, o.ctl) && C(G.O[it.uid]).dom.includes('Fury')))) return false; // Decree of Focus
    if (t.exhausted && !o.exh) return false;
    if (t.notExh && o.exh) return false;
    if (t.mighty && might(G, o) < 5) return false;
    if (t.notPaid && src && src.paidU === o.uid) return false;
    if (t.notHere && (op.here < 0 || (o.zone === 'bf' && o.bf === op.here))) return false;
    if (t.buffed && !o.buff) return false;
    if (isEnemy(G, o.ctl, op.ctl) && !t.all && C(o).fx.statics.some(s => s.k === 'untargetable')) return false;
    if (isEnemy(G, o.ctl, op.ctl) && !t.all && o.shroudTn === G.tn) return false; // Twilight Shroud
    if (isEnemy(G, o.ctl, op.ctl) && !t.all && isUnit(o) && o.zone === 'bf' && all(G, w => w.uid !== o.uid && inPlay(w) && !w.fd && w.ctl === o.ctl && w.zone === 'bf' && w.bf === o.bf && C(w).fx.statics.some(st => st.k === 'wildclaw') && might(G, o) < might(G, w)).length) return false; // round 17: Alpha Wildclaw
    if (isEnemy(G, o.ctl, op.ctl) && !t.all && C(o).fx.statics.some(st => st.k === 'untargetNoCombat') && !(G.sd && G.sd.combat && o.zone === 'bf' && o.bf === G.sd.bf)) return false; // Akali, Silent
    if (t.moved && o.mvTn !== G.tn) return false; // Siren's Song: "an enemy unit that moved this turn"
    if (t.dom && !(C(o).dom || []).includes(t.dom)) return false; // Decree of Rage: "an enemy Calm unit"
    if (t.equipped && !all(G, g => g.att === o.uid).length) return false; // Strike Down
    if (t.forced && o.ctl !== op.ctl) return false; // each player kills one of their own
    if (isEnemy(G, o.ctl, op.ctl) && kwOf(G, o, 'deflect') && !t.all && !noDeflect(G, op)) {
      if (!planPay(G, op.ctl, { e: 0, reqs: [{ doms: DOMAINS, n: kwOf(G, o, 'deflect') }] })) return false;
    }
    return true;
  }).map(o => o.uid);
}
function noDeflect(G, op) { if (op && op.noDefl) return true; const s = op && G.O[op.src]; return !!(s && C(s).fx.statics.some(x => x.k === 'ignoreDeflect')); } // Decree of Insight
function wardenStop(G, o) { if (C(o).fx.statics.some(s => s.k === 'noReady')) return true; return all(G, x => inPlay(x) && !x.fd && x.zone === 'bf' && isEnemy(G, x.ctl, o.ctl) && C(x).fx.statics.some(s => s.k === 'wardenNoReady')).length > 0; } // Mageseeker Warden
function tuckTo(G, o, top, sn) {
  const own = o.own, pp = G.P[own]; leftBoard(G, o, o.ctl); trashObj(G, o);
  const at = pp.trash.indexOf(o.uid); if (at >= 0) pp.trash.splice(at, 1);
  o.zone = 'deck'; if (top) pp.deck.unshift(o.uid); else pp.deck.push(o.uid);
  log(G, `${sn ? sn + ': ' : ''}${G.names[own]} puts ${C(o).name} on the ${top ? 'top' : 'bottom'} of their Main Deck.`, own);
}
function shakeDo(G, op, o, pi, letDraw, sn) {
  if (letDraw) { log(G, `${sn}: ${G.names[o.ctl]} lets ${G.names[pi]} draw ${op.d}.`, pi); draw(G, pi, op.d); return; }
  log(G, `${sn}: ${G.names[o.ctl]} takes the damage.`, pi); G.lastTg = [o.uid];
  G.q.unshift({ op: 'dmg', n: op.n, t: { prev: true }, src: op.src, ctl: pi, here: -1, via: op.via });
}
function pfDo(G, pi, q, i, sn) {
  if (i === 0) { log(G, `${sn}: ${G.names[q]} chooses Cards. ${G.names[pi]} and ${G.names[q]} each draw 1.`, pi); draw(G, pi, 1); draw(G, q, 1); }
  else { log(G, `${sn}: ${G.names[q]} chooses Runes. ${G.names[pi]} and ${G.names[q]} each channel 1 rune exhausted.`, pi); channel(G, pi, 1, true); channel(G, q, 1, true); }
}
function payDeflect(G, pi, uids) {
  for (const u of uids) { const o = G.O[u]; const d = kwOf(G, o, 'deflect'); if (isEnemy(G, o.ctl, pi) && d) { const plan = planPay(G, pi, { e: 0, reqs: [{ doms: DOMAINS, n: d }] }); if (plan) { doPay(G, pi, plan); log(G, `Paid deflect for ${nm(o)}.`, pi); } } }
}
function processQ(G) {
  let guard = 0;
  if (!G.pend && G.win === null) mightyWatch(G);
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
      if (op.t.self) op.tg = op.src && G.O[op.src] && (inPlay(G.O[op.src]) || G.O[op.src].zone === 'legend') ? [op.src] : []; // a legend's own "Empower me" (Jayce, Ekko, Akali) targets the legend
      else if (op.t.key) { const u = pkGet(G, op, op.t.key); op.tg = u ? [u] : []; }
      else if (op.t.prev) op.tg = G.lastTg || [];
      else {
        const cs = cands(G, op);
        if (!cs.length) { op.tg = []; }
        else if (op.t.all && !op.t.upTo) op.tg = cs;
        else {
          const n = op.t.anyNumber ? cs.length : op.t.n || 1;
          const pi = op.ctl;
          if (cs.length <= n && !op.t.upTo && (G.bots[pi] || G.auto[pi] || cs.length === 1)) op.tg = cs;
          else if (G.bots[pi]) { op.tg = botTargets(G, pi, { op, cands: cs, n, upTo: op.t.upTo }); if (!noDeflect(G, op)) payDeflect(G, pi, op.tg); }
          else { G.pend = { pi, kind: 'target', cands: cs, n, upTo: !!op.t.upTo, sameLocation: !!op.t.sameLocation, ...(op.t.sameCtl && { sameCtl: true }), ...(op.t.maxTotM !== undefined && { maxTotM: op.t.maxTotM }), deflect: !noDeflect(G, op), label: opLabel(op), ...(op.t.movedThrough && { moveDamage: true }) }; return; }
        }
      }
    }
    G.q.shift();
    if (op.guard && op.tg && op.tg.length && op.t && !op.t.self && guardHit(G, op)) continue;
    if (op.key && op.tg) (G.pk = G.pk || {})[op.src + ':' + op.key] = op.tg[0];
    // The Dreaming Tree: "When a player chooses a friendly unit here with a spell for the first time each turn, they draw 1."
    if (op.tg && op.tg.length && op.t && !op.t.all && !op.t.self && op.src && G.O[op.src] && C(G.O[op.src]).type === 'S') {
      for (const u of op.tg) { const o = G.O[u]; if (!o || o.zone !== 'bf' || !isUnit(o) || isEnemy(G, o.ctl, op.ctl) || !bfStat(G, o.bf, 'dreamTree').length) continue;
        G.dreamT = G.dreamT || {}; if (G.dreamT[op.ctl] === G.tn) break; G.dreamT[op.ctl] = G.tn;
        log(G, `${CARDS[G.bfs[o.bf].c].name}: ${G.names[op.ctl]} chose a friendly unit here with a spell, so they draw 1.`, op.ctl); draw(G, op.ctl, 1); break; }
    }
    // round 16: Jae Medarda ("When you choose me with a spell, draw 1."), Irelia, Fervent ("When you choose or ready me"), Spirit Wheel ("When you choose a friendly unit, you may pay {1} and exhaust this to draw 1.")
    if (op.tg && op.tg.length && op.t && !op.t.all && !op.t.self && op.src && G.O[op.src]) {
      const isSp = C(G.O[op.src]).type === 'S';
      for (const u of op.tg) { const o = G.O[u]; if (!o || !inPlay(o) || o.ctl !== op.ctl || o.fd) continue;
        if (isSp && C(o).fx.statics.some(st => st.k === 'jaeDraw')) { log(G, `${nm(o)}: chosen with a spell, so ${G.names[op.ctl]} draws 1.`, op.ctl); draw(G, op.ctl, 1); }
        if (C(o).fx.statics.some(st => st.k === 'ireliaF')) { o.tmp += 1; log(G, `${nm(o)} is chosen and gets +1 might this turn.`, op.ctl); }
        if (isUnit(o)) for (const w of all(G, x => inPlay(x) && !x.fd && !x.exh && x.ctl === op.ctl && C(x).fx.statics.some(st => st.k === 'spiritWheel'))) G.q.push({ op: 'mayExhaust', cost: { e: 1, p: {}, any: 0 }, what: 'draw 1', ops: [{ op: 'draw', n: 1 }], src: w.uid, ctl: op.ctl, here: -1, via: C(w).name });
      }
    }
    // Irelia, Graceful: "Your spells that choose me cost {1} or {A} less." (the {1} comes back to the pool when the spell chooses her)
    if (op.tg && op.tg.length && op.t && !op.t.all && !op.t.self && op.src && G.O[op.src] && C(G.O[op.src]).type === 'S' && !G.O[op.src].irelCut) {
      const ir = op.tg.map(u => G.O[u]).find(x => x && inPlay(x) && x.ctl === op.ctl && C(x).fx.statics.some(s => s.k === 'ireliaCut'));
      if (ir) { G.O[op.src].irelCut = true; G.P[op.ctl].pool.e += 1; log(G, `${nm(ir)}: ${C(G.O[op.src]).name} chose her, so it costs {1} less ({1} back to the pool).`, op.ctl); }
    }
    runOp(G, op);
    cleanup(G);
    if (op.tg && op.tg.length) G.lastTg = op.tg;
    // Irelia, Blade Dancer: "When you choose a friendly unit, you may exhaust me and pay {A} to ready it."
    if (!op.settAsked && op.tg && op.tg.length && op.t && !op.t.all && !op.t.self && !op.cost && op.src && G.O[op.src] && C(G.O[op.src]).type !== 'L') chooseWatch(G, op);
    mightyWatch(G);
  }
  if (!G.q.length && G.resolving) afterChain(G);
}
function chooseWatch(G, op) {
  const pi = op.ctl, L = legendsOf(G, pi).find(x => !x.exh && C(x).fx.statics.some(s => s.k === 'chooseReady'));
  if (!L) return;
  for (const u of op.tg) { const o = G.O[u]; if (!o || !inPlay(o) || !isUnit(o) || o.ctl !== pi || !o.exh) continue;
    G.q.unshift({ op: 'mayExhaust', what: `ready ${nm(o)}`, cost: { e: 0, p: {}, any: 1 }, ops: [{ op: 'readyIt', uid: o.uid }], src: L.uid, ctl: pi, here: -1 }); break; }
}
/* Fiora, Grand Duelist: "When one of your units becomes [Mighty], you may exhaust me to channel 1 rune exhausted." */
function mightyWatch(G) {
  G.P.forEach((p, pi) => {
    const L = legendsOf(G, pi).find(x => C(x).fx.statics.some(s => s.k === 'becomeMighty')); if (!L) return; const st = C(L).fx.statics.find(s => s.k === 'becomeMighty');
    for (const o of all(G, x => inPlay(x) && isUnit(x) && x.ctl === pi && !x.fd)) {
      const m = might(G, o) >= 5;
      if (m && !o.mty) { o.mty = true; if (!L.exh && !G.q.some(q => q.op === 'mayExhaust' && q.src === L.uid)) G.q.push({ op: 'mayExhaust', what: st.what, ops: JSON.parse(JSON.stringify(st.ops)), src: L.uid, ctl: pi, here: -1 }); }
      else if (!m && o.mty) o.mty = false;
    }
  });
}
function pkGet(G, op, key) { if (key === 'self') return op.src; const u = (G.pk || {})[op.src + ':' + key]; return u && G.O[u] && inPlay(G.O[u]) ? u : null; }
function opLabel(op) {
  if (op.label) return op.label;
  const s = op.src ? '' : '';
  const v = { pick: op.harm ? 'the enemy unit to fight' : 'your unit to fight with', dmgM: 'deal damage equal to Might', dmg: `deal ${op.n}`, kill: 'kill', might: `give ${op.n > 0 ? '+' : ''}${op.n} might`, buff: 'buff', stun: 'stun', ready: 'ready', exhaust: 'exhaust', bounce: 'return to hand', recall: 'recall', heal: 'heal', grant: op.k ? `give ${op.k[0].toUpperCase() + op.k.slice(1)}${STACK_KW.includes(op.k) && op.n > 1 ? ' ' + op.n : ''}` : 'give' }[op.op] || op.op;
  return `Choose ${op.t.upTo ? 'up to ' + op.n : 'a'} target${(op.t.n || 1) > 1 ? 's' : ''}: ${v}` + s;
}
// why a battlefield's conditional trigger did nothing, said to the player
const COND_WHY = {
  mightyHere: 'none of your units here is Mighty (5+ might)', runesLe4: 'you have more than 4 runes', runeDeckEmpty: "your rune deck isn't empty",
  units7Here: 'you have fewer than 7 units here', hasBuffed: 'you have no buffed unit', champInTrash: "there's no champion in your trash",
};
function runOp(G, op0) {
  let op = op0;
  const pi = op.ctl, p = G.P[pi], src = op.src && G.O[op.src];
  const sn = src ? nm(src) : op.via || 'Effect'; seenTop.sn = sn === 'Effect' ? '' : sn;
  const T = (op.tg || []).map(u => G.O[u]).filter(o => o && (inPlay(o) || o.zone === 'legend' && op.t && op.t.self));
  if (src && op.src === G.spRes && (src.zone === 'resolving' || op.op === '_toTrash') && op.op !== 'xpKills') { // a spell's own animation: the cast on its first effect, a hit on each later one with targets
    const tg = T.map(o => o.uid);
    if (!G.spFired) { G.spFired = true; vfx(G, { k: 'spell', uid: src.uid, c: src.c, by: pi, op: op.op, n: op.n, tg }); }
    else if (tg.length && op.op !== '_toTrash' && op.op !== 'split') vfx(G, { k: 'spell', uid: src.uid, c: src.c, by: pi, op: op.op, n: op.n, tg, hit: true });
    if (op.op === '_toTrash') G.spRes = null;
  }
  if (op.markPaid && src && T[0]) src.paidU = T[0].uid; // Forgotten Signpost remembers the unit it exhausted
  if (op.cond && !condOk(G, op)) {
    if (op.cond === 'tags4') log(G, `${sn}: your units don't have all 4 tags, so no stun.`, pi);
    else if (op.via && COND_WHY[op.cond]) log(G, `${sn}: ${COND_WHY[op.cond]}, so it does nothing this time.`, pi, true); // a battlefield's trigger that didn't apply says why
    return;
  }
  // round 25: Void Hatchling ("If you would reveal cards from a deck, look at the top card first. You may recycle it. Then reveal those cards.")
  if (REVEAL_OPS.includes(op.op) && !op.vh && !op.look && op.from !== 'oppTop' && p && p.deck.length && hasSt(G, pi, 'hatchling')) { const nH = friendlySrcs(G, pi).filter(x => C(x).fx.statics.some(s => s.k === 'hatchling')).length; /* round 28: each Hatchling applies in turn (riftboundfaq) */ G.q.unshift(...Array.from({ length: nH }, () => ({ op: 'vhLook', src: op.src, ctl: pi, here: op.here, via: 'Void Hatchling' })), Object.assign({}, op, { vh: true })); return; }
  switch (op.op) {
    case 'draw': draw(G, pi, op.n); break;
    case 'buffUid': { const o = G.O[op.uid]; if (o && inPlay(o) && !o.buff) { o.buff = 1; log(G, `${nm(o)} is buffed.`, pi); if (!isEnemy(G, o.ctl, pi)) gearWatch(G, pi, 'buff', o); } break; }
    case 'mill': { const k = Math.min(op.n, p.deck.length); for (let j = 0; j < k; j++) { const u = p.deck.shift(); G.O[u].zone = 'trash'; p.trash.push(u); } log(G, `${sn}: ${G.names[pi]} puts the top ${k} card${k === 1 ? '' : 's'} of their deck into the trash.`, pi); break; }
    case 'drawPerBf': { const k = G.bfs.filter((b, i) => i !== op.here && b.ctrl !== null && isFriend(G, b.ctrl, pi)).length; if (k) draw(G, pi, k); else log(G, `${sn}: no other battlefields, so no draw.`, pi); break; }
    case 'readyLegend': { const L = p.legend && G.O[p.legend]; if (L) { L.exh = false; log(G, `${G.names[pi]} readies ${C(L).name.split(',')[0]}.`, pi); } break; }
    case 'eotReady': p.eotReady = (p.eotReady || 0) + op.n; log(G, `${sn}: ${G.names[pi]} will ready ${op.n} runes at the end of this turn.`, pi); break;
    case 'loseRune': { let i = p.runes.findIndex(r => r.exh); if (i < 0) i = p.runes.length - 1; if (i >= 0) { runeRecycled(G, pi); const r = p.runes.splice(i, 1)[0]; p.runeDeck.push(r.c); log(G, `${sn}: ${G.names[pi]} recycles a rune.`, pi); } break; }
    case 'channelEach': for (let q = 0; q < nSeats(G); q++) { const k = channel(G, q, op.n, op.exh); log(G, `${sn}: ${G.names[q]} channels ${k} rune${k === 1 ? '' : 's'}${op.exh ? ' exhausted' : ''}.`, q); } break;
    case 'win': { log(G, `${sn}: ${G.names[pi]} has 7 or more units here and wins the game!`, pi); const t = teamOf(G, pi); G.win = G.teams.indexOf(t); G.winTeam = t; G.phase = 'over'; break; }
    case 'vaults': p.vaults = G.tn; log(G, `${sn}: ${G.names[pi]}'s non-token units cost 1 more this turn.`, pi); break;
    case 'conquerFx': for (const o of unitsAt(G, op.here, pi)) if (C(o).fx.conquer) { log(G, `${sn}: ${nm(o)}'s conquer effect.`, pi); queueOps(G, C(o).fx.conquer, o, pi, op.here); } break;
    case 'tombChamp': { const o = G.O[p.champ]; if (o && o.zone === 'trash') { p.trash.splice(p.trash.indexOf(o.uid), 1); resetObj(o); o.zone = 'champ'; log(G, `${sn}: ${G.names[pi]} returns ${C(o).name} to the Champion Zone.`, pi); } break; }
    case 'revealSpell': { if (!p.deck.length) break; const top = G.O[p.deck[0]], c = C(top); log(G, `${sn}: ${G.names[pi]} reveals ${c.name}.`, pi); seenTop(G, [top.uid]); p.deck.shift(); if (c.type === 'S') { top.zone = 'hand'; p.hand.push(top.uid); log(G, `${G.names[pi]} puts it in hand.`, pi); } else { p.deck.push(top.uid); log(G, `It goes to the bottom of the deck.`, pi); } break; }
    case 'energy': p.pool.e += op.n; log(G, `${sn}: ${G.names[pi]} adds ${op.n} energy.`, pi); break;
    case 'mayDo': {
      if (G.bots[pi] && op.botIf === false) break;
      if (G.bots[pi]) { G.q.unshift(...op.ops.map(x => Object.assign(JSON.parse(JSON.stringify(x)), { src: op.src, ctl: op.ctl, here: op.here, via: op.via }))); break; }
      G.pend = { pi, kind: 'choice', label: `${sn}: ${op.label}`, options: [op.yes || 'Yes', 'No'], what: 'mayDo', op };
      break;
    }
    case 'discard': {
      if (!p.hand.length) break;
      if (p.hand.length <= op.n || G.bots[pi]) { const ds = p.hand.length <= op.n ? p.hand.slice() : botDiscard(G, pi, op.n); for (const u of ds) discardCard(G, pi, u); }
      else G.pend = { pi, kind: 'discard', n: op.n, label: `Discard ${op.n}` };
      break;
    }
    case 'dmg': if (op.empN && src && src.emp) op = Object.assign({}, op, { n: op.empN });
      // round 10: damage equal to a gear's Energy cost (Improvised Projectile), a discarded card's (Get Excited!), a [Shield] (Ntofo Strikes, Armored Tusker), my Might (Kha'Zix), +1 per copy in the trash (Consuming Curse)
      if (op.nx) { const k = op.nx; let n = op.n || 0;
        if (k.cost) { const g = G.O[pkGet(G, op, k.cost)]; n = g ? C(g).e || 0 : 0; }
        if (k.disc) { const d = G.O[G.lastDisc]; n = d && d.zone === 'trash' && d.own === pi ? C(d).e || 0 : 0; }
        if (k.shield) { const u = k.shield === 'self' ? src : G.O[pkGet(G, op, k.shield)]; n = u && inPlay(u) ? kwOf(G, u, 'shield') || 0 : 0; }
        if (k.might) n = src && inPlay(src) ? might(G, src) : 0;
        if (k.mightKey) { const u = G.O[pkGet(G, op, k.mightKey)]; n = u && inPlay(u) ? might(G, u) : 0; } // Strike Down
        if (k.excess) n = G.excess && G.excess.tn === G.tn && G.excess.pi === pi ? G.excess.n : 0; // Sivir, Ambitious
        if (n > 0 && src && C(src).type === 'S' && src.tomeB) n += src.tomeB; // Ravenborn Tome
        if (k.name && src) n += p.trash.filter(u => G.O[u] && C(G.O[u]).name === C(src).name).length;
        op = Object.assign({}, op, { n }); if (!(n > 0)) { log(G, `${sn} deals no damage.`, pi); break; } }
      if (!op.nx && src && C(src).type === 'S' && src.tomeB) op = Object.assign({}, op, { n: (op.n || 0) + src.tomeB }); // Ravenborn Tome
      // Ziggs, Short-Fused: "Abilities of friendly gear deal 1 Bonus Damage" (a Bomb's death trigger is a gear's ability)
      if (op.gearAb || (src && C(src).type === 'G' && op.abil)) { const gb = friendlySrcs(G, pi).reduce((a, x) => a + C(x).fx.statics.filter(s => s.k === 'gearBonus').reduce((b, s) => b + s.n, 0), 0); if (gb) op = Object.assign({}, op, { n: op.n + gb }); }
      // Lucian, Gunslinger (damage equal to my [Assault]) and Riven, Shattered (2 for each Equipment attached to me)
      if (op.nKw && src) op = Object.assign({}, op, { n: kwOf(G, src, op.nKw) });
      if (op.perEq && src) op = Object.assign({}, op, { n: op.perEq * live(G).filter(x => x.att === src.uid && isEquip(x)).length });
      if (!op.n && (op.nKw || op.perEq)) { log(G, `${sn} has nothing to deal damage with.`, pi); break; }
      // round 8: Monster Harpoon, Siphoning Strike ("... deal N to it instead")
      if (op.up && condOk(G, Object.assign({}, op, { cond: op.up.cond }))) op = Object.assign({}, op, { n: op.up.n });
      for (const o of T) { if (op.flourish) o.flour = { tn: G.tn, pi };
        const atk = op.atkN && G.sd && o.zone === 'bf' && o.bf === G.sd.bf && isFriend(G, o.ctl, G.sd.att); // Sudden Storm: "If it's attacking, deal 4 to it instead."
        if (op.markDie) o.dieCh = { tn: G.tn, pi };
        if (op.killDraw) G.q.unshift({ op: 'drawIfGone', uid: o.uid, n: op.killDraw, src: op.src, ctl: pi, here: -1, via: op.via });
        const d = hurt(G, o, atk ? op.atkN : op.n, { sa: true, pi }); if (!d) continue; hitBy(o, pi); log(G, `${sn} deals ${d} to ${nm(o)}.`, pi); } break;
    case 'kill': {
      if (!op.cost && !op.settAsked && settAsk(G, T)) { G.q.unshift(Object.assign({}, op, { settAsked: true })); break; }
      if (op.cost && src && T[0]) src.costKill = { e: C(T[0]).e || 0, p: C(T[0]).p || 0 }; // round 21: Heedless Resurrection
      const owners = T.map(o => o.ctl);
      for (const o of T) log(G, `${sn} kills ${nm(o)}.`, pi); G._killer = pi; try { dieBatch(G, T); } finally { G._killer = null; }
      // Detonate: "Kill a gear. Its controller draws 2." / "... plays a Gold gear token exhausted"
      T.forEach((o, k) => {
        if (inPlay(o)) return;
        if (op.ctlDraw) { draw(G, owners[k], op.ctlDraw); log(G, `${sn}: ${G.names[owners[k]]} draws ${op.ctlDraw}.`, owners[k]); }
        if (op.ctlGold) makeGearTokens(G, owners[k], 'Gold', 1, false, -1, sn);
        // Blood Money: one Gold for an enemy unit, two for a friendly one; Pickpocket: a Gold if you killed one
        if (op.goldEnemy && isEnemy(G, owners[k], pi)) makeGearTokens(G, pi, 'Gold', op.goldEnemy, false, -1, sn);
        if (op.goldFriend && !isEnemy(G, owners[k], pi)) makeGearTokens(G, pi, 'Gold', op.goldFriend, false, -1, sn);
        if (op.meGold) makeGearTokens(G, pi, 'Gold', op.meGold, false, -1, sn);
      });
      // Hexplosive Minefield: "At end of turn, play that many Bomb tokens to a single battlefield."
      if (op.mfCount) { const n = T.filter(o => !inPlay(o)).length; if (n) { (G.eotBombs = G.eotBombs || []).push({ pi, n, tn: G.tn }); log(G, `${sn}: ${n} Bomb${n > 1 ? 's' : ''} will be played at end of turn.`, pi); } }
      break;
    }
    case 'might': if (op.empN && src && src.emp) op = Object.assign({}, op, { n: op.empN });
      if (op.n < 0 && op.t && !op.t.all && !op.t.self && melOn(G, pi)) op = Object.assign({}, op, { n: op.n - 1 }); // Mel, Newly Awakened
      /* Combat Experience */ if (op.up && condOk(G, Object.assign({}, op, { cond: op.up.cond }))) op = Object.assign({}, op, { n: op.up.n }); for (const o of T) { if (op.empTN && o.emp && op.n === op0.n) { o.tmp += op.empTN; log(G, `${nm(o)} is Empowered, so it gets +${op.empTN} might this turn.`, pi); continue; } if (op.n < 0 && !(op.t && op.t.all) && o.emp && C(o).fx.empNoHarm && isEnemy(G, o.ctl, pi)) { o.tmp += C(o).fx.empNoHarm; log(G, `${nm(o)} shrugs it off and gets +${C(o).fx.empNoHarm} might this turn.`, o.ctl); continue; } o.tmp += op.n; log(G, `${nm(o)} gets ${op.n > 0 ? '+' : ''}${op.n} might this turn.`, pi); if (op.n < 0 && o.zone === 'bf' && isEnemy(G, o.ctl, pi)) for (const a of all(G, x => inPlay(x) && !x.fd && x.ctl === pi && x.zone === 'bf' && x.bf === o.bf && C(x).fx.statics.some(st => st.k === 'ahriGrow'))) { a.tmp += 1; log(G, `${nm(a)} gets +1 might this turn.`, pi); } } break;
    case 'grant': for (const o of T) { if (STACK_KW.includes(op.k)) { o.grant[op.k] = (+o.grant[op.k] || 0) + op.n; log(G, `${nm(o)} gains ${op.k[0].toUpperCase() + op.k.slice(1)} ${op.n} this turn (${op.k[0].toUpperCase() + op.k.slice(1)} ${kwOf(G, o, op.k)} in all).`, pi); } else { if (op.cmb) (G.cmbGr = G.cmbGr || []).push({ uid: o.uid, k: op.k, had: !!o.grant[op.k] }); o.grant[op.k] = op.n; log(G, `${nm(o)} gains ${op.k[0].toUpperCase() + op.k.slice(1)} this ${op.cmb ? 'combat' : 'turn'}.`, pi); } } break;
    case 'buff': for (const o of T) { if (o.buff && C(o).fx.statics.some(s => s.k === 'anyBuffs')) { o.buff++; log(G, `${nm(o)} gets another buff (${o.buff}).`, pi); continue; } if (!o.buff) { o.buff = 1; log(G, `${nm(o)} is buffed.`, pi); if (!isEnemy(G, o.ctl, pi)) gearWatch(G, pi, 'buff', o); if (o.exh && !isEnemy(G, o.ctl, pi) && C(o).fx.statics.some(s => s.k === 'buffedReady')) { o.exh = false; log(G, `${nm(o)} readies (it was buffed).`, pi); } } } break;
    case 'stun': {
      let hit = false;
      for (const o of T) {
        if (op.ifStunned && o.stun) {
          if (op.ifStunned === 'kill') { log(G, `${nm(o)} was already stunned, so ${sn} kills it.`, pi); dieBatch(G, [o]); }
          else { log(G, `${nm(o)} was already stunned, so ${sn} returns it to hand.`, pi); bounceObj(G, o); }
          continue;
        }
        if (stunObj(G, o, pi, sn, !(op.t && op.t.all))) hit = hit || isEnemy(G, o.ctl, pi);
      }
      // "When you stun one or more enemy units": once per effect
      if (hit) for (const x of all(G, x => (inPlay(x) || x.zone === 'legend') && !x.fd && x.ctl === pi && C(x).fx.onStunAny)) queueOps(G, C(x).fx.onStunAny, x, pi);
      break;
    }
    case 'pick': break;
    case 'fight': {
      // both deal damage equal to their Might to each other at the same time
      const a = G.O[pkGet(G, op, op.a)], b = G.O[pkGet(G, op, op.b)];
      if (!a || !b || a.uid === b.uid) { log(G, `${sn}: the fight doesn't happen (a unit is gone).`, pi); break; }
      const ma = might(G, a), mb = might(G, b);
      if (hurt(G, b, ma) > 0) hitBy(b, a.ctl); if (hurt(G, a, mb) > 0) hitBy(a, b.ctl);
      log(G, `${nm(a)} and ${nm(b)} fight: ${nm(a)} deals ${ma}, ${nm(b)} deals ${mb}.`, pi);
      vfx(G, { k: 'fight', a: a.uid, b: b.uid, by: pi });
      break;
    }
    case 'dmgM': {
      const f = G.O[pkGet(G, op, op.from)]; if (!f || !isUnit(f)) break;
      const n = might(G, f); for (const o of T) { const d = hurt(G, o, n, { sa: true, pi }); if (!d) continue; hitBy(o, f.ctl); log(G, `${nm(f)} deals ${d} to ${nm(o)}.`, pi); }
      break;
    }
    case 'split': { // damage equal to a unit's Might, split among the chosen targets in order: lethal to each, the rest on the last
      const f = op.n ? src : G.O[pkGet(G, op, op.from)]; if (!op.n && (!f || !isUnit(f))) { log(G, `${sn}: the striking unit is gone.`, pi); break; }
      let left = op.n || might(G, f); const hit = [];
      const tg = T.slice(0, Math.max(1, left));
      tg.forEach((o, i) => {
        if (left <= 0) return;
        const need = Math.max(1, might(G, o) - o.dmg + prevLeft(G, o));
        const give = i === tg.length - 1 ? left : Math.min(left, need); left -= give;
        const d = hurt(G, o, give, { sa: true, pi }); hit.push(o.uid);
        if (d) { hitBy(o, pi); log(G, `${f ? nm(f) : sn} deals ${d} to ${nm(o)}.`, pi); }
      });
      if (!tg.length) log(G, `${sn}: no enemy units to strike.`, pi);
      if (op.xp && hit.length) G.q.unshift({ op: 'xpKills', uids: hit, n: op.xp, ctl: pi, src: op.src });
      if (f) vfx(G, { k: 'strike', by: pi, from: f.uid, tg: hit, c: src ? src.c : undefined });
      break;
    }
    case 'xpKills': { const k = op.uids.filter(u => G.O[u] && !inPlay(G.O[u])).length; if (k) { p.xp += k * op.n; log(G, `${sn}: ${k} unit${k === 1 ? '' : 's'} killed, ${G.names[pi]} gains ${k * op.n} XP.`, pi); } break; }
    case 'ifLevel': { if (p.xp >= op.lv) G.q.unshift(...op.ops.map(x => Object.assign(JSON.parse(JSON.stringify(x)), { src: op.src, ctl: op.ctl, here: op.here }))); else log(G, `${sn}: needs Level ${op.lv} (${p.xp} XP), so that part doesn't happen.`, pi); break; }
    case 'mayExhaust': {
      // "you may exhaust this to X" (Blast Cone, Solari Shrine; legends: Renata Glasc, Sivir)
      if (!src || !(inPlay(src) || src.zone === 'legend') || src.exh) break;
      if (op.cost && !planPay(G, pi, abilCost({ cost: op.cost }))) { log(G, `${sn}: ${G.names[pi]} can't pay ${costText(op.cost)}, so it stays ready.`, pi, true); break; }
      const pay = op.cost ? `pay ${costText(op.cost)} and ` : '';
      G.pend = { pi, kind: 'choice', label: `${sn}: ${pay}exhaust it to ${op.what}?`, options: [`${pay ? 'Pay and exhaust' : 'Exhaust'} to ${op.what}`, 'Don\'t'], what: 'mayExhaust', op };
      if (G.bots[pi]) { const P = G.pend; G.pend = null; resolveChoice(G, pi, P, 0); }
      break;
    }
    case 'mayMoveMe': {
      // Vex, Mocking: "you may move me to that battlefield"
      if (!src || !inPlay(src) || (src.zone === 'bf' && src.bf === op.to)) break;
      G.pend = { pi, kind: 'choice', label: `${sn}: move it to ${CARDS[G.bfs[op.to].c].name}?`, options: ['Move it', 'Stay'], what: 'mayMoveMe', op };
      if (G.bots[pi]) { const P = G.pend; G.pend = null; resolveChoice(G, pi, P, 0); }
      break;
    }
    case 'ready': for (const o of T) { if (wardenStop(G, o)) { log(G, `Mageseeker Warden: ${nm(o)} can't be readied.`, pi); continue; } if (o.exh) readyHook(G, o); o.exh = false; log(G, `${nm(o)} readies.`, pi); } break;
    case 'exhaust': for (const o of T) { exhaustObj(G, o); log(G, `${nm(o)} is exhausted.`, pi); } break;
    case 'heal': for (const o of T) { o.dmg = 0; o.by = undefined; } break;
    case 'moveEq': {
      const opts = eqMoves(G, op);
      if (!Object.keys(opts).length) { log(G, `${sn}: no Equipment to ${op.to === 'self' ? 'equip' : 'move'}.`, pi); break; }
      const costs = op.wm ? Object.fromEntries(Object.keys(opts).map(g => [g, costText(wmCost(G.O[g]))])) : null;
      const what = op.wm ? `${sn}: Weaponmaster, equip one of your Equipment to it for one power less` : op.detach ? `${sn}: attach an Equipment to a unit with the same controller, or detach it`
        : op.from === 'detached' ? `${sn}: attach a detached Equipment to one of your units` : op.from === 'attached' ? `${sn}: move an attached Equipment to another of your units` : `${sn}: attach an Equipment to one of your units`;
      G.pend = { pi, kind: 'moveEq', opts, may: !!op.may, detach: !!op.detach, wm: !!op.wm, costs, src: op.src, label: what };
      if (G.bots[pi]) { const P = G.pend; resolveMoveEq(G, pi, P, botMoveEq(G, pi, P)); G.pend = null; }
      break;
    }
    case 'mayPay': {
      const plan = planPay(G, pi, abilCost({ cost: op.cost }));
      if (!plan) { log(G, `${sn}: ${G.names[pi]} can't pay ${costText(op.cost)} right now (no ready runes or pool left), so no effect.`, pi, true); break; }
      G.pend = { pi, kind: 'choice', label: `${sn}: pay ${costText(op.cost)}?`, options: [`Pay ${costText(op.cost)}`, 'Don\'t pay'], what: 'mayPay', op };
      if (G.bots[pi]) { const P = G.pend; G.pend = null; resolveChoice(G, pi, P, botChoice(G, pi, P)); }
      break;
    }
    case 'recycleSelf': {
      // Ekko, Recurrent: "Recycle me to ready your runes" — optional: recycling puts me on the bottom of the Main Deck
      if (!src || src.zone !== 'trash') break;
      G.pend = { pi, kind: 'choice', label: `${C(src).name}: recycle it to ready your runes?`, options: ['Recycle and ready runes', 'Keep it in the trash'], what: 'recycleSelf', op };
      if (G.bots[pi]) { const P = G.pend; G.pend = null; resolveChoice(G, pi, P, botChoice(G, pi, P)); }
      break;
    }
    case 'freePlay': {
      // Deathknell plays: a unit from hand (Rift Herald), a unit from trash (Glasc Mixologist), the banished top card (Clocktower Guardian)
      let pool;
      if (op.from === 'top') {
        if (!p.deck.length) break;
        const u = p.deck.shift(), b = G.O[u]; b.zone = 'banish'; (p.banish = p.banish || []).push(u);
        log(G, `${sn} banishes ${C(b).name} from the top of ${G.names[pi] === 'You' ? 'your' : G.names[pi] + "'s"} Main Deck.`, pi);
        if (C(b).type === 'S') { if (freePayable(G, pi, b, op.free)) castFree(G, pi, u, { free: op.free }); else log(G, `${G.names[pi]} can't pay the Power for ${C(b).name}, so it stays banished.`, pi); break; }
        pool = [u];
      } else pool = (op.from === 'trash' ? p.trash : p.hand).filter(u => (op.kind === 'any' ? ['U', 'G', 'S'].includes(C(G.O[u]).type) : op.kind === 'UG' ? ['U', 'G'].includes(C(G.O[u]).type) : C(G.O[u]).type === (op.kind || 'U')) && (!op.hidden || C(G.O[u]).kw.hidden));
      const ok = pool.filter(u => { const c = C(G.O[u]);
        if (op.maxE !== undefined && (c.e || 0) > op.maxE) return false;
        if (op.maxP !== undefined && (c.p || 0) > op.maxP) return false;
        if (op.equip && c.kw.equipCost === undefined) return false;
        if (op.lessM && !((c.m || 0) < (G.lastBounceM || 0))) return false;
        return op.free === 'all' || !!planPay(G, pi, { e: op.free === 'full' ? (c.e || 0) : 0, reqs: costReqs(c) }); }); // 'full': Last Rites ("You still pay its costs")
      if (!ok.length) { log(G, `${sn}: nothing to play.`, pi); break; }
      ok.sort((x, y) => (C(G.O[y]).e || 0) - (C(G.O[x]).e || 0));
      const opts = ok.slice(0, 8).map(u => `Play ${C(G.O[u]).name}`).concat(op.may || op.from === 'top' ? ['Don\'t play'] : []);
      G.pend = { pi, kind: 'choice', label: `${sn}: play a ${op.from === 'top' ? 'card' : op.kind === 'G' ? 'gear' : 'unit'}${op.from === 'trash' ? ' from your trash' : ''} ${op.free === 'all' ? 'for free' : op.free === 'full' ? 'paying its cost' : 'without paying its Energy cost'}`, options: opts, what: 'freePlay', uids: ok.slice(0, 8), op };
      if (G.bots[pi] || (opts.length === 1)) { const P = G.pend; G.pend = null; resolveChoice(G, pi, P, 0); }
      break;
    }
    case 'revealHand': {
      // Scuttle Crab: an opponent reveals their hand (the one with the most cards when there's a choice)
      const opp = seatsAfter(G, pi).filter(q => isEnemy(G, q, pi)).sort((a, b) => G.P[b].hand.length - G.P[a].hand.length)[0];
      if (opp === undefined) break;
      rememberRevealedHand(G, pi, opp);
      const h = G.P[opp].hand.map(u => C(G.O[u]).name);
      log(G, `${G.names[opp]} reveals their hand${h.length ? ': ' + h.join(', ') : ' (it\'s empty)'}.`, pi); showCards(G, opp, G.P[opp].hand, sn);
      // "You can look at their facedown cards this turn."
      if (op.peek !== false) { G.P[pi].peekFd = { opp, tn: G.tn }; const fd = all(G, x => inPlay(x) && x.fd && x.ctl === opp); log(G, `${sn}: ${G.names[pi]} can look at ${G.names[opp]}'s facedown cards this turn${fd.length ? ' (' + fd.length + ' now)' : ''}.`, pi); }
      break;
    }
    case 'preventN': for (const o of T) { o.prevN = prevLeft(G, o) + op.n; o.prevTn = G.tn; log(G, `${sn}: the next ${o.prevN} damage to ${nm(o)} this turn is prevented.`, pi); vfx(G, { k: 'shield', uid: o.uid }); } break;
    case 'noSA': G.noSA = G.tn; log(G, `${sn}: no spell or ability damage this turn.`, pi); break;
    case 'preventNext': for (const o of T) { o.prevent = G.tn; log(G, `${sn}: the next damage ${nm(o)} would take this turn is prevented.`, pi); } break;
    case 'saveNext': for (const o of T) { o.saveTn = G.tn; o.saveBy = sn; log(G, `${sn}: the next time ${nm(o)} would die this turn, it's recalled instead.`, pi); } break;
    case 'handPick': {
      // Sabotage, Mindsplitter, Ashe Focused, Insightful Investigator, Bone Skewer, Decree of Strength: an opponent reveals
      // their hand to the caster, who picks a card from it; the rest of the effect happens to that card
      const foes = op.opp !== undefined ? [op.opp] : seatsAfter(G, pi).filter(q => isEnemy(G, q, pi));
      if (!foes.length) break;
      if (foes.length > 1 && !G.bots[pi]) {
        G.pend = { pi, kind: 'choice', label: `${sn}: choose an opponent to reveal their hand`, options: foes.map(q => `${G.names[q]} (${G.P[q].hand.length} in hand)`), what: 'handOpp', seats: foes, op };
        break;
      }
      const opp = foes.length > 1 ? foes.slice().sort((a, b) => G.P[b].hand.length - G.P[a].hand.length)[0] : foes[0];
      startHandPick(G, pi, opp, op, sn);
      break;
    }
    case 'predict': {
      if (!p.deck.length) break;
      // Predict N: look at the top N, recycle any of them, put the rest back in any order (Predict = Predict 1)
      const n = Math.min(op.n || 1, p.deck.length);
      G.pend = { pi, kind: 'predict', n, cards: p.deck.slice(0, n), from: sn, label: n > 1 ? `${sn}: Predict ${n}, recycle any and put the rest back in any order` : `${sn}: Predict, keep the top card or recycle it` };
      if (G.bots[pi]) { const P = G.pend; G.pend = null; resolvePredict(G, pi, P, botPredict(G, pi, P)); }
      break;
    }
    case 'showoff': {
      if (!src) break;
      const cs = soCands(G, pi, src), what = C(src).fx.showOff.what;
      if (!cs.length) { log(G, `${G.names[pi]} has nothing to show off for ${sn}.`, pi); break; }
      G.pend = { pi, kind: 'showoff', cands: cs, src: src.uid, what, label: `${sn}: show off ${what}?` };
      if (G.bots[pi]) { const P = G.pend; G.pend = null; resolveShowOff(G, pi, P, botShowOff(G, pi, P)); }
      break;
    }
    case 'ifSo': {
      // "If you showed off, X": X runs only if a card was shown off as this was played, with its Might / Power cost as recorded then
      const so = op.so || (src && src.so);
      const list = so ? op.ops : (op.otherwise || []);
      const sub = list.map(x => { const y = Object.assign(JSON.parse(JSON.stringify(x)), { src: op.src, ctl: op.ctl, here: op.here });
        if (y.n === 'soP') y.n = so.p; if (y.n === 'soM') y.n = so.m; return y; })
        .filter(y => !((y.op === 'predict' || y.op === 'dmg') && !(y.n > 0)));
      if (so && list.length && !sub.length) log(G, `${sn}: the card shown off makes that 0, so nothing happens.`, pi);
      G.q.unshift(...sub);
      break;
    }
    case 'revealDraw': {
      if (!p.deck.length) break;
      const top = G.O[p.deck[0]], c = C(top);
      log(G, `${G.names[pi]} reveals ${c.name} from the top of the deck.`, pi); seenTop(G, [top.uid]);
      if (c.type === op.type) { p.deck.shift(); top.zone = 'hand'; p.hand.push(top.uid); log(G, `${G.names[pi]} draws it.`, pi); }
      break;
    }
    case 'unbuff': for (const o of T) { o.buff = o.buff > 1 && C(o).fx.statics.some(s => s.k === 'anyBuffs') ? o.buff - 1 : 0; log(G, `${G.names[pi]} spends ${nm(o)}'s buff.`, pi); spentBuff(G, pi); } break;
    case 'bounce': for (const o of T) { if (!(op.t && op.t.all) && o.emp && C(o).fx.empNoHarm && isEnemy(G, o.ctl, pi)) { o.tmp += C(o).fx.empNoHarm; log(G, `${nm(o)} stays and gets +${C(o).fx.empNoHarm} might this turn.`, o.ctl); continue; } bounceObj(G, o); } break;
    case 'recall': for (const o of T) { if (o.zone === 'bf') G._fromBf = o.bf; relocate(G, o, 'base'); log(G, `${nm(o)} is recalled.`, pi); } break;
    case 'moveU': {
      if (op.together && T.length > 1) { // Tricksy Tentacles, Bard Mercurial: all of them to one place
        const L = T.filter(inPlay), ds = L.length ? moveDests(G, op, L[0]).filter(d => L.every(o => moveDests(G, op, o).some(x => String(x) === String(d)))) : [];
        if (!ds.length) { log(G, `${sn}: there's no one place they can all move to.`, pi); break; }
        if (ds.length === 1 || G.bots[pi]) { const d = G.bots[pi] ? botDest(G, pi, L[0], ds) : ds[0]; for (const o of L) moveUnitBy(G, pi, o, d, sn); break; }
        G.pend = { pi, kind: 'dest', uid: L[0].uid, uids: L.map(o => o.uid), dests: ds, src: op.src, label: `${sn}: move ${L.length} units where?` };
        break;
      }
      for (const o of T) {
        const ds = moveDests(G, op, o);
        if (!ds.length) { log(G, `${sn}: ${nm(o)} has nowhere to move.`, pi); continue; }
        if (ds.length === 1 || G.bots[pi]) { moveUnitBy(G, pi, o, G.bots[pi] ? botDest(G, pi, o, ds) : ds[0], sn); continue; }
        G.pend = { pi, kind: 'dest', uid: o.uid, dests: ds, src: op.src, label: `${sn}: move ${nm(o)} where?` };
        break;
      }
      break;
    }
    case 'channel': { const n = channel(G, pi, op.n, op.exh); log(G, `${G.names[pi]} channels ${n} rune${n === 1 ? '' : 's'}${op.exh ? ' exhausted' : ''}.`, pi); break; }
    case 'aphelios': { // Aphelios, Exalted: one mode per attach, each mode once a turn
      const u = G.O[op.src]; if (!u) break;
      if (u.aphTn !== G.tn) { u.aphTn = G.tn; u.aphCh = []; }
      const all3 = [{ label: 'Ready 2 runes', ops: [{ op: 'readyRunes', n: 2 }] }, { label: 'Channel 1 rune exhausted', ops: [{ op: 'channel', n: 1, exh: true }] }, { label: 'Buff a friendly unit', ops: [{ op: 'buff', t: { side: 'friend', where: 'any', kinds: ['U'], all: false, n: 1, upTo: false } }] }];
      const modes = all3.map((m, i) => ({ label: m.label, ops: m.ops.concat([{ op: 'aphMark', i }]) })).filter((m, i) => !u.aphCh.includes(i));
      if (!modes.length) { log(G, `${nm(u)}: every choice was already made this turn.`, pi); break; }
      G.q.unshift({ op: 'modal', pick: 1, modes, src: op.src, ctl: pi, here: -1, via: op.via }); break;
    }
    case 'tome': if (p.tomeTn !== G.tn) { p.tomeTn = G.tn; p.tomeN = 0; } p.tomeN = (p.tomeN || 0) + (op.n || 1); log(G, `${sn}: the next spell ${G.names[pi]} plays this turn deals ${p.tomeN} Bonus Damage.`, pi); break;
    case 'detachOne': for (const o of T) { const g = live(G).find(x => x.att === o.uid && isEquip(x)); if (g) { detach(G, g.uid); log(G, `${sn}: ${C(g).name} is detached from ${nm(o)}.`, pi); } } break;
    case 'aphMark': { const u = G.O[op.src]; if (u) { if (u.aphTn !== G.tn) { u.aphTn = G.tn; u.aphCh = []; } u.aphCh.push(op.i); } break; }
    case 'readyRunes': { let k = 0; for (const r of p.runes) if (r.exh && k < op.n) { r.exh = false; k++; } log(G, `${G.names[pi]} readies ${k} rune${k === 1 ? '' : 's'}.`, pi); break; }
    case 'token': {
      let n = op.n;
      if (n === 'eq') n = all(G, x => inPlay(x) && x.ctl === pi && isEquip(x)).length;
      if (!n) { log(G, `${sn}: no tokens to play.`, pi); break; }
      const here = op.where === 'here' && op.here >= 0 ? op.here : -1;
      const owner = op.forOpp === 'pick' ? (seatsAfter(G, pi).find(q => isEnemy(G, pi, q)) ?? pi) : pi;
      makeUnitTokens(G, owner, { name: op.name, n, m: op.m, ready: op.ready, kw: op.kw, here: owner === pi ? here : -1, sn });
      break;
    }
    case 'gearToken': {
      makeGearTokens(G, pi, op.name, op.n, op.ready, op.where === 'here' && op.here >= 0 ? op.here : -1, sn);
      break;
    }
    // "Play a Bomb gear token to a battlefield": pick one you control or nobody controls, then run the inner ops there
    case 'bfPick': {
      const opts = op.f === 'occ' ? G.bfs.map((b, i) => i).filter(i => unitsAt(G, i).length) : op.f === 'occEnemy' ? G.bfs.map((b, i) => i).filter(i => enemyUnitsAt(G, i, pi).length) : op.f === 'units4' ? G.bfs.map((b, i) => i).filter(i => unitsAt(G, i).length >= 4 && enemyUnitsAt(G, i, pi).length) : op.f === 'any' ? G.bfs.map((b, i) => i) : op.f === 'mine' ? G.bfs.map((b, i) => i).filter(i => unitsAt(G, i, pi).length) : op.f === 'ctl' ? G.bfs.map((b, i) => i).filter(i => G.bfs[i].ctrl === pi) : deployBfs(G, pi);
      if (!opts.length) { log(G, `${sn}: no battlefield to choose.`, pi); break; }
      if (opts.length === 1 || G.bots[pi]) { G.q.unshift(...op.ops.map(x => Object.assign(JSON.parse(JSON.stringify(x)), { src: op.src, ctl: op.ctl, here: opts[0], via: op.via }))); break; }
      G.pend = { pi, kind: 'choice', label: `${sn}: choose ${op.label || 'a battlefield'}`, options: opts.map(i => CARDS[G.bfs[i].c].name), what: 'bfPick', bfs: opts, op };
      break;
    }
    // Guards!, Arise!: ready the token(s) just played
    case 'readyToks': { let k = 0; for (const u of G.lastTok || []) { const o = G.O[u]; if (o && inPlay(o) && o.exh && k < op.n) { o.exh = false; k++; log(G, `${sn} readies ${nm(o)}.`, pi); } } break; }
    // Bushwhack: "Friendly units enter ready this turn."
    // round 8 ops
    case 'mightX': for (const o of T) {
      const x = op.x, base = o.mb !== undefined ? o.mb : C(o).m;
      let n = 0;
      if (x === 'exhUnits') n = -all(G, y => inPlay(y) && isUnit(y) && y.exh && y.ctl === pi).length; // High Note
      else if (x === 'enemiesThere') n = 2 * (o.zone === 'bf' ? enemyUnitsAt(G, o.bf, pi).length : 0); // Against the Odds
      else if (x === 'tags4') { const tg = new Set(); for (const y of all(G, z => inPlay(z) && isUnit(z) && !z.fd && z.ctl === pi)) for (const t of C(y).tags || []) tg.add(t); n = ['Bird', 'Cat', 'Dog', 'Poro'].filter(t => tg.has(t)).length; } // Friendship
      else if (x === 'double') n = might(G, o); // Last Stand, Vi Hotheaded
      else if (x === 'base5') n = 5 - base; // Dragon Form, Herald of the Emperor
      else if (x === 'base4') n = 4 - base; // Lulu, Whimsical
      else if (x === 'enGarde') n = 1 + (all(G, y => inPlay(y) && isUnit(y) && !y.fd && y.uid !== o.uid && y.ctl === o.ctl && y.zone === o.zone && (o.zone !== 'bf' || y.bf === o.bf)).length ? 0 : 1);
      o.tmp += n; log(G, `${nm(o)} gets ${n >= 0 ? '+' : ''}${n} might this turn.`, pi);
    } break;
    case 'grantMight': for (const o of T) { const m = might(G, o); o.grant.assault = m; log(G, `${nm(o)} gets Assault ${m} this turn.`, pi); } break; // Brawl
    case 'tempIt': for (const o of T) { o.temp = true; log(G, `${nm(o)} gains Temporary.`, pi); } break;
    case 'windGhosts': for (const o of T) { if (might(G, o) <= 3) { log(G, `${sn} banishes ${nm(o)}.`, pi); leftBoard(G, o, o.ctl); trashObj(G, o); if (!o.tok) banishCard(G, o); } else bounceObj(G, o); } break; // Wind and Ghosts
    case 'drawIfGone': { const o = G.O[op.uid]; if (!o || !inPlay(o)) { log(G, `${sn} killed it, so ${G.names[pi]} draws ${op.n}.`, pi); draw(G, pi, op.n); } break; } // Disintegrate
    case 'lockOpp': for (let q = 0; q < G.P.length; q++) if (isEnemy(G, q, pi)) { if (op.what === 'cards') G.P[q].noCards = G.tn; else G.P[q].noSpells = G.tn; } log(G, `${sn}: opponents can't play ${op.what === 'cards' ? 'cards' : 'spells'} this turn.`, pi); break;
    case 'nextSpellCut': p.nsCut = { tn: G.tn, n: op.n }; log(G, `${sn}: the next spell ${G.names[pi]} plays this turn costs ${op.n} less.`, pi); break; // Raging Firebrand
    case 'channelDraw': { const k = channel(G, pi, op.n, true); log(G, `${G.names[pi]} channels ${k} rune${k === 1 ? '' : 's'} exhausted.`, pi); if (k < op.n) { log(G, `${sn}: couldn't channel ${op.n}, so ${G.names[pi]} draws 1.`, pi); draw(G, pi, 1); } break; } // Mobilize, Catalyst of Aeons
    case 'dmgMarked': for (const o of T) { const n = o.dmg || 0; if (!n) { log(G, `${nm(o)} has no damage marked.`, pi); continue; } const d = hurt(G, o, n, { sa: true, pi }); if (d) { hitBy(o, pi); log(G, `${sn} deals ${d} to ${nm(o)}.`, pi); } } break; // Morgana, Vindictive
    case 'buffOr': for (const o of T) { if (o.buff) { o.tmp += 2; log(G, `${nm(o)} is already buffed, so it gets +2 might this turn.`, pi); } else { o.buff = 1; log(G, `${nm(o)} is buffed.`, pi); if (!isEnemy(G, o.ctl, pi)) gearWatch(G, pi, 'buff', o); } } break; // Iridescent Avian
    case 'invertTl': for (let q = 0; q < G.P.length; q++) { for (const u of G.P[q].hand.slice()) discardCard(G, q, u); draw(G, q, op.n); } log(G, `${sn}: each player discarded their hand and drew ${op.n}.`, pi); break; // Invert Timelines
    case 'exhLegend': { const q = G.P.findIndex((x, qi) => isEnemy(G, qi, pi) && x.legend && G.O[x.legend] && !G.O[x.legend].exh); if (q >= 0) { G.O[G.P[q].legend].exh = true; log(G, `${sn} exhausts ${G.names[q]}'s legend.`, pi); } else log(G, `${sn}: no ready enemy legend to exhaust.`, pi); break; }
    case 'recycleMe': { if (!src || !inPlay(src)) break; const own = src.own, tok = src.tok; log(G, `${sn} is recycled.`, pi); leftBoard(G, src, src.ctl); trashObj(G, src); if (!tok) { const pp = G.P[own]; pp.trash.splice(pp.trash.indexOf(src.uid), 1); src.zone = 'deck'; pp.deck.push(src.uid); } break; } // Elnuk Herd
    case 'allReady': p.allReady = G.tn; log(G, `${sn}: ${G.names[pi]}'s units enter ready this turn.`, pi); break;
    // Card Sharp: "you and each opponent may play a Gold gear token exhausted. For each opponent who did, you play a Gold ..."
    case 'cardSharp': {
      makeGearTokens(G, pi, 'Gold', 1, false, -1, sn);
      const foes = seatsAfter(G, pi).filter(q => isEnemy(G, pi, q));
      for (const q of foes) G.q.unshift({ op: 'csAsk', opp: q, src: op.src, ctl: pi, here: -1, via: op.via });
      break;
    }
    case 'csAsk': {
      const q = op.opp;
      if (G.bots[q]) { makeGearTokens(G, q, 'Gold', 1, false, -1, sn); makeGearTokens(G, pi, 'Gold', 1, false, -1, sn); break; }
      G.pend = { pi: q, kind: 'choice', label: `${sn}: play a Gold gear token exhausted? (${G.names[pi]} also gets one)`, options: ['Take the Gold', 'No thanks'], what: 'csAsk', op };
      break;
    }
    // Mirror Image: a ready Reflection token in your base that becomes a copy of the chosen unit, with [Temporary]
    case 'reflect': for (const o of T) { const [r] = makeUnitTokens(G, pi, { name: 'Reflection', n: 1, ready: true, here: op.atHere ? op.here : -1, kw: 'temporary', sn }); if (r) { r.c = o.c; r.mb = undefined; log(G, `${sn}: the Reflection becomes a copy of ${nm(o)}.`, pi); } } break;
    // Keeper of Masks: two Reflection tokens here that become copies of it
    case 'reflectSelf': { if (!src) break; const at = src.zone === 'bf' ? src.bf : -1; for (const r of makeUnitTokens(G, pi, { name: 'Reflection', n: op.n, here: at, sn })) { r.c = src.c; r.mb = undefined; if (src.temp) r.temp = true; } log(G, `${sn}: the Reflections become copies of ${nm(src)}.`, pi); break; }
    // "Choose two —" (Encore): pick modes one at a time
    case 'neeko': { // round 28: Neeko, Blending In
      if (!src || !inPlay(src)) break; const opts = (p.neekoL || []).slice();
      if (!opts.length) { log(G, `${sn}: no extra legends were chosen for this deck.`, pi); break; }
      src.nkTok = G.nkSeq = (G.nkSeq || 0) + 1;
      G.q.unshift({ op: 'modal', pick: 1, modes: opts.map(c => ({ label: `Add ${CARDS[c].name}`, ops: [{ op: 'neekoAdd', c, nk: src.nkTok }] })), src: src.uid, ctl: pi, here: -1, via: sn });
      break;
    }
    case 'neekoAdd': {
      if (!src || !inPlay(src) || src.nkTok !== op.nk) break;
      const L = mkObj(G, op.c, pi, 'legend'); L.ctl = pi; L.exh = false; L.nkBy = src.uid; L.nkTok = op.nk; (p.xLeg = p.xLeg || []).push(L.uid);
      log(G, `${G.names[pi]} adds ${CARDS[op.c].name} to their Legend Zone while Neeko is on the board.`, pi);
      break;
    }
    case 'modal': {
      if (op.pickX) { op.pick = 1 + (src ? src.xk || 0 : 0); op.pickX = false; } // round 24: Curtain Call's paid repeats
      const left = op.modes.map((m, i) => i).filter(i => !(op.chosen || []).includes(i)), need = op.pick - (op.chosen || []).length;
      if (need <= 0 || !left.length) break;
      if (G.bots[pi]) { const ok = left.filter(i => op.modes[i].need !== 'spell' || G.chain.some(x => x.abil === undefined && x.ctl !== pi)); for (const i of (ok.length ? ok : left).slice(0, need)) G.q.splice(1, 0, ...op.modes[i].ops.map(x => Object.assign(JSON.parse(JSON.stringify(x)), { src: op.src, ctl: op.ctl, here: op.here, via: op.via }))); break; }
      G.pend = { pi, kind: 'choice', label: `${sn}: choose ${need === op.pick ? '' : 'another '}one (${need} left)`, options: left.map(i => op.modes[i].label), what: 'modal', idx: left, op };
      break;
    }
    // "Look at the top 2 cards of your Main Deck, draw 1 and recycle the other" (keeps the higher-cost card)
    case 'lookDraw': {
      const queued = G.q.length;
      seenTop(G, p.deck.slice(0, op.n), true);
      G.q.splice(G.q.length - queued, 0, { ...op, op: 'dig', f: { any: true, must: true } });
      break;
    }
    // Azir, Sovereign: "move any number of your token units to this battlefield"
    case 'moveToHere': if (op.here >= 0) for (const o of T) if (inPlay(o) && !(o.zone === 'bf' && o.bf === op.here)) moveUnitBy(G, pi, o, op.here, sn); break;
    // Bomb: "When this dies, ... kill your other Bombs here"
    case 'killBombs': {
      const L = all(G, x => inPlay(x) && x.ctl === pi && x.tok && C(x).name === 'Bomb' && (op.here >= 0 ? x.zone === 'bf' && x.bf === op.here : x.zone === 'base'));
      if (L.length) { log(G, `${sn}: the other Bombs here go off.`, pi); dieBatch(G, L); }
      break;
    }
    case 'add': {
      poolAdd(G, pi, op.empCost && src && src.emp ? op.empCost : op.cost, op.lim);
      // Renata Glasc, Chem-Baroness: "While your score is within 3 points of the Victory Score, your Gold [ADD] an additional {1}."
      if (op.tokSrc && /^Gold\b/.test(op.via || '')) {
        const L = legendsOf(G, pi).find(x => C(x).fx.statics.some(y => y.k === 'goldExtra')), st = L && C(L).fx.statics.find(x => x.k === 'goldExtra');
        if (st && teamScore(G, pi) >= G.target - st.within) { p.pool.e += st.n; log(G, `${C(L).name.split(',')[0]}: the Gold adds an extra ${st.n}.`, pi); }
      }
      log(G, `${G.names[pi]} adds resources to the pool${op.lim ? ` (${LIM_TEXT[op.lim]})` : ''}.`, pi); break;
    }
    case 'score': addPoints(G, pi, op.n, 'card effect'); break;
    case 'xp': { const n = op.per === 'friendUnits' ? op.n * all(G, x => inPlay(x) && isUnit(x) && x.ctl === pi).length : op.n; p.xp += n; log(G, `${sn}: ${G.names[pi]} gains ${n} XP.`, pi); break; }
    // "Look at the top N cards of your Main Deck. You may reveal a gear from among them and draw it. Recycle the rest."
    case 'dig': {
      const top = p.deck.slice(0, op.n); if (!top.length) break;
      const f = op.f || {}, fit = u => { const c = C(G.O[u]);
        if (f.U || f.G || f.S || f.UG) { if (!((f.U && c.type === 'U') || (f.G && c.type === 'G') || (f.S && c.type === 'S') || (f.UG && (c.type === 'U' || c.type === 'G')))) return false; } // "a unit or gear" (Trifarian Captain) never takes a spell
        if (f.minE !== undefined && (c.e || 0) < f.minE) return false;
        if (f.maxE !== undefined && (c.e || 0) > f.maxE) return false;
        if (f.maxP !== undefined && costReqs(c).reduce((a, r) => a + r.n, 0) > f.maxP) return false;
        return true; };
      const ok = top.filter(fit);
      const label = `${sn}: ${ok.length ? (f.any ? 'choose a card to draw' : 'choose a card to reveal and draw') : 'no eligible cards to draw'}`;
      const P = { pi, kind: 'choice', label, options: ok.map(u => `Draw ${C(G.O[u]).name}`).concat(f.must && ok.length ? [] : ['Draw none']), what: 'dig', uids: ok, top, op };
      if (G.bots[pi]) { const best = ok.slice().sort((a, b) => (C(G.O[b]).e || 0) - (C(G.O[a]).e || 0))[0]; resolveChoice(G, pi, P, best === undefined ? ok.length : ok.indexOf(best)); break; }
      G.pend = P; break;
    }
    case 'empower': for (const o of T) empower(G, o, pi); break;
    case 'nextReady': p.nextReady = G.tn; log(G, `${sn}: the next unit ${G.names[pi]} plays this turn enters ready.`, pi); break;
    case 'readyIt': { const o = G.O[op.uid]; if (o && inPlay(o) && o.exh) { readyHook(G, o); o.exh = false; log(G, `${sn} readies ${nm(o)}.`, pi); } break; }
    case 'disempower': for (const o of T) if (o.emp) { o.emp = false; log(G, `${nm(o)} is disempowered.`, pi); } break;
    case 'banishU': for (const o of T) { log(G, `${sn} banishes ${nm(o)}.`, pi); leftBoard(G, o, o.ctl); trashObj(G, o); if (!o.tok) { banishCard(G, o); if (op.lock && src) src.lock = o.uid; } } break;
    // Tomb-Raider Barbara: "if you control 7 or more runes, choose an enemy gear. If it's [Empowered], disempower it. Otherwise, kill it."
    case 'disempOrKill': for (const o of T) { if (o.emp) { o.emp = false; log(G, `${sn}: ${nm(o)} is disempowered.`, pi); } else { log(G, `${sn} kills ${nm(o)}.`, pi); die(G, o); } } break;
    // Lacerate: "Choose a unit. If it's [Empowered], disempower it. Then kill it if it has 3 {M} or less."
    case 'lacerate': for (const o of T) { if (o.emp) { o.emp = false; log(G, `${sn}: ${nm(o)} is disempowered.`, pi); } if (might(G, o) <= op.n) { log(G, `${sn} kills ${nm(o)}.`, pi); die(G, o); } else log(G, `${nm(o)} has more than ${op.n} might and survives.`, pi); } break;
    // Command: Attack: "Move a friendly gear with [Deploy] to a battlefield."
    case 'gearTo': { const g = G.O[pkGet(G, op, op.a)]; if (!g || op.here < 0) break; g.zone = 'bf'; g.bf = op.here; log(G, `${sn} moves ${nm(g)} to ${CARDS[G.bfs[op.here].c].name}.`, pi); break; }
    // LeBlanc, Deceiver: exhaust the legend as part of the effect
    case 'exhSelf': if (src && !src.exh) { exhaustObj(G, src); log(G, `${G.names[pi]} exhausts ${C(src).name.split(',')[0]}.`, pi); } break;
    // Ivern, Green Father: "replace that battlefield with a Brush battlefield token"; Brush: "you may replace this with the battlefield it replaced"
    case 'brush': { const b = G.bfs[op.here], ti = findCard('Brush'); if (!b || ti < 0 || b.c === ti) break; b.orig = b.c; log(G, `${sn}: ${CARDS[b.c].name} is replaced with Brush.`, pi); b.c = ti; break; }
    case 'unbrush': { const b = G.bfs[op.here]; if (!b || b.orig === undefined) break; b.c = b.orig; delete b.orig; log(G, `Brush is swapped back to ${CARDS[b.c].name}.`, pi); break; }
    // Dockside Lock-Up: "When you hold here, kill this to play the banished card, ignoring its cost."
    case 'lockPlay': {
      const u = src && src.lock, b = u && G.O[u]; if (!b || b.zone !== 'banish' || !inPlay(src)) break;
      const go = () => { const ow = G.P[b.own]; ow.banish.splice(ow.banish.indexOf(u), 1); log(G, `${G.names[pi]} kills ${C(src).name}.`, pi); die(G, src); b.zone = 'hand'; G.P[pi].hand.push(u); freePut(G, pi, u, { free: 'all' }); };
      if (G.bots[pi]) { go(); break; }
      G.pend = { pi, kind: 'choice', label: `${sn}: kill it to play ${C(b).name} for free?`, options: [`Play ${C(b).name}`, 'Not now'], what: 'lockPlay', op };
      break;
    }
    // Forge of the Future: "Recycle up to 4 cards from trashes." one card at a time
    // Annie, Stubborn: "When you play me, return a spell from your trash to your hand."
    // Akali, Rogue Assassin: "If it's your turn, move a friendly unit in a showdown to base and if I'm [Empowered], ready it."
    case 'akali': for (const o of T) { relocate(G, o, 'base'); log(G, `${sn}: ${nm(o)} goes back to base.`, pi); if (src && src.emp && o.exh) { o.exh = false; log(G, `${sn} is Empowered, so ${nm(o)} readies.`, pi); } } break;
    // Teemo, Swift Scout: "Put a Teemo unit you own into your hand from your Champion Zone or the board."
    case 'teemoHand': {
      const t = all(G, x => x.own === pi && !x.tok && C(x).type === 'U' && /^Teemo\b/.test(C(x).name) && (x.zone === 'champ' || inPlay(x))).sort((a, b) => (a.zone === 'champ' ? 0 : 1) - (b.zone === 'champ' ? 0 : 1))[0];
      if (!t) { log(G, `${sn}: no Teemo unit to take.`, pi); break; }
      if (inPlay(t)) { trashObj(G, t); const j = p.trash.indexOf(t.uid); if (j >= 0) p.trash.splice(j, 1); } else if (p.champ === t.uid) p.champ = null;
      resetObj(t); t.zone = 'hand'; p.hand.push(t.uid); log(G, `${sn}: ${G.names[pi]} puts ${C(t).name} into their hand.`, pi); break;
    }
    // Ekko, Boy Who Shattered Time: "Reduce the cost of the next unit you play this turn by {2}{A} and give it 'Kill me at end of turn.'"
    case 'ekko': p.ekko = G.tn; log(G, `${sn}: the next unit ${G.names[pi]} plays this turn costs {2}{A} less and dies at the end of the turn.`, pi); break;
    // K'Sante, Pride of Nazumah: "Give a friendly unit 'I have [Assault] equal to my [Shield]' this turn."
    case 'shieldAssault': for (const o of T) { o.ksTn = G.tn; log(G, `${sn}: ${nm(o)} has Assault equal to its Shield this turn.`, pi); } break;
    case 'trashToHand': {
      const pool = p.trash.filter(u => G.O[u] && (op.kinds ? op.kinds.includes(C(G.O[u]).type) : C(G.O[u]).type === op.kind) && (!op.hidden || C(G.O[u]).kw.hidden) && (!op.tags || (C(G.O[u]).tags || []).some(t => op.tags.includes(t))));
      const kn = op.hidden ? 'card with Hidden' : op.tags ? op.tags.join(', ').replace(/, (\w+)$/, ' or $1') : op.kinds ? 'unit or gear' : op.kind === 'U' ? 'unit' : op.kind === 'G' ? 'gear' : 'spell';
      if (!pool.length) { log(G, `${sn}: no ${kn} in ${G.names[pi]}'s trash.`, pi); break; }
      if (G.bots[pi] || pool.length === 1) { const u = pool.slice().sort((a, b) => (C(G.O[b]).e || 0) - (C(G.O[a]).e || 0))[0]; trashToHand(G, pi, u, sn); break; }
      const show = pool.slice(-12).reverse();
      G.pend = { pi, kind: 'choice', label: `${sn}: return a ${kn} from your trash to your hand`, options: show.map(u => C(G.O[u]).name), what: 'trashToHand', uids: show, op };
      break;
    }
    // Dr. Mundo, Expert: "At the start of your Beginning Phase, recycle 3 from your trash."
    case 'trashRecAuto': { const q = p.trash.filter(u => G.O[u] && !G.O[u].tok).slice(0, op.n); for (const u of q) recycleFromTrash(G, u, sn); break; }
    // Suave Negotiator: "choose an opponent. You and that player each draw 1." (the next opponent in turn order)
    case 'drawBoth': { const q = G.P.findIndex((_, qi) => isEnemy(G, qi, pi)); draw(G, pi, op.n); if (q >= 0) draw(G, q, op.n); log(G, `${sn}: ${G.names[pi]}${q >= 0 ? ' and ' + G.names[q] : ''} each draw ${op.n}.`, pi); break; }
    // Bewitching Spirit: "choose a player. They discard 1." (an opponent with cards in hand)
    case 'oppDiscard': { const q = G.P.findIndex((x, qi) => isEnemy(G, qi, pi) && x.hand.length); if (q < 0) { log(G, `${sn}: no opponent has a card to discard.`, pi); break; } log(G, `${sn}: ${G.names[q]} discards ${op.n}.`, pi); G.q.unshift({ op: 'discard', n: op.n, ctl: q, src: op.src, here: -1 }); break; }
    // Right of Conquest: "Draw 1, then draw 1 for each battlefield you or allies control."
    case 'drawCtrl': { const n = op.n + G.bfs.filter(b => b.ctrl !== null && b.ctrl !== undefined && isFriend(G, b.ctrl, pi)).length; draw(G, pi, n); log(G, `${sn}: ${G.names[pi]} draws ${n}.`, pi); break; }
    // Kadregrin the Infernal: "draw 1 for each of your [Mighty] units"
    case 'drawMighty': { const n = all(G, x => inPlay(x) && isUnit(x) && x.ctl === pi && might(G, x) >= 5).length; if (n) draw(G, pi, n); log(G, `${sn}: ${G.names[pi]} draws ${n} for ${n} Mighty unit${n === 1 ? '' : 's'}.`, pi); break; }
    // Warwick, Hunter: "When I attack, kill all damaged enemy units here."
    case 'killDamagedHere': { if (op.here < 0) break; const ks = all(G, x => inPlay(x) && isUnit(x) && x.dmg > 0 && x.zone === 'bf' && x.bf === op.here && isEnemy(G, x.ctl, pi)); if (!ks.length) { log(G, `${sn}: no damaged enemy units here.`, pi); break; } for (const x of ks) log(G, `${sn} kills ${nm(x)} (damaged).`, pi); G._killer = pi; try { dieBatch(G, ks); } finally { G._killer = null; } break; }
    case 'trashRec': {
      const left = op.n - (op.done || 0); if (left <= 0) break;
      const pool = []; G.P.forEach((q, qi) => { for (const u of q.trash) if (G.O[u] && !G.O[u].tok) pool.push(u); });
      if (!pool.length) break;
      if (G.bots[pi]) { const pick = pool.filter(u => isEnemy(G, G.O[u].own, pi)).slice(0, left); for (const u of pick) recycleFromTrash(G, u, sn); break; }
      const show = pool.slice(-12).reverse();
      G.pend = { pi, kind: 'choice', label: `${sn}: recycle a card from a trash (${left} left)`, options: show.map(u => `${C(G.O[u]).name} (${G.names[G.O[u].own]})`).concat(['Done']), what: 'trashRec', uids: show, op };
      break;
    }
    // Zed, Without a Sound: "Move me and a Shadow Clone you control to each other's locations."
    case 'swapClone': {
      const cl = T[0]; if (!src || !inPlay(src) || !cl) break;
      const a = src.zone === 'bf' ? src.bf : 'base', d = cl.zone === 'bf' ? cl.bf : 'base';
      if (a === d) { log(G, `${sn}: they're already in the same place.`, pi); break; }
      moveUnitBy(G, pi, src, d, sn); moveUnitBy(G, pi, cl, a, sn); break;
    }
    /* ---- round 9 ---- */
    case 'mark': for (const o of T) { o[op.k] = G.tn; if (op.what) log(G, `${sn}: ${nm(o)} ${op.what}.`, pi); } break; // Hunker Down, Smite, Lotus Trap, Grim Resolve, Twilight Shroud
    case 'decree': G.decree = G.tn; log(G, `${sn}: when any unit takes damage this turn, it dies.`, pi); break; // Imperial Decree
    case 'rally': p.rallyTn = G.tn; log(G, `${sn}: friendly units played this turn get buffed.`, pi); break;
    case 'fanfare': p.fanfare = { tn: G.tn, n: 3 }; log(G, `${sn}: the next three units ${G.names[pi]} plays this turn each draw 1.`, pi); break;
    case 'jinx': { const o = src; if (o && inPlay(o)) { o.exh = false; o.tmp += 1; log(G, `${nm(o)}: ${G.names[pi]} discarded, so it readies and gets +1 might this turn.`, pi); } break; }
    case 'scoreOnce': if (src && src.swTn !== G.tn) { src.swTn = G.tn; addPoints(G, pi, op.n || 1, sn); } break; // Draven, Audacious
    case 'eachKill': { // Acceptable Losses, Cull the Weak, Safety Inspector: "Each player kills one of their ..."
      const qs = []; for (let k = 0; k < G.P.length; k++) { const q = (pi + k) % G.P.length; if (!(op.others && q === pi)) qs.push(q); }
      const what = op.kinds.includes('G') ? 'gear' : 'units';
      G.q.unshift(...qs.map(q => ({ op: 'kill', t: TG('friend', op.kinds, { forced: true }), src: op.src, ctl: q, here: -1, via: op.via, label: `${sn}: ${G.names[q]} kills one of their ${what}` })));
      break;
    }
    case 'killGive': { // Deathgrip: "Kill a friendly unit. If you do, give +{M} equal to its Might to another friendly unit this turn."
      const o = T[0]; if (!o) break; const m = might(G, o); log(G, `${sn} kills ${nm(o)}.`, pi);
      G._killer = pi; try { dieBatch(G, [o]); } finally { G._killer = null; }
      if (!inPlay(o) && m > 0) G.q.unshift({ op: 'might', n: m, t: TG('friend', ['U'], { notUid: o.uid }), src: op.src, ctl: pi, here: -1, via: op.via, label: `${sn}: give another friendly unit +${m} might this turn` });
      break;
    }
    case 'revealMighty': { // Raving Witness: "reveal the top card of your Main Deck. If it's [Mighty], draw it. Otherwise, recycle it."
      if (!p.deck.length) break; const top = G.O[p.deck[0]], c = C(top); seenTop(G, [top.uid]);
      if (c.type === 'U' && (c.m || 0) >= 5) { p.deck.shift(); top.zone = 'hand'; p.hand.push(top.uid); log(G, `${sn}: ${G.names[pi]} reveals ${c.name}. It's Mighty, so they draw it.`, pi); }
      else { p.deck.push(p.deck.shift()); log(G, `${sn}: ${G.names[pi]} reveals ${c.name} and recycles it.`, pi); }
      break;
    }
    case 'ownerChannel': { const o = G.O[(G.lastTg || [])[0]]; if (!o) break; const n = channel(G, o.own, op.n || 1, true); log(G, `${sn}: ${G.names[o.own]} channels ${n} rune${n === 1 ? '' : 's'} exhausted.`, pi); break; } // Retreat
    case 'pickPlayer': { // Draven, Audacious ("choose an opponent. They score 1 point."), Blade Twirler ("choose a player. They [Burn 1].")
      const qs = G.P.map((x, q) => q).filter(q => op.opp ? isEnemy(G, q, pi) : true);
      if (!qs.length) break;
      const bot = () => op.sub === 'score' ? qs.slice().sort((a, b) => G.P[a].pts - G.P[b].pts)[0] : (qs.find(q => isEnemy(G, q, pi)) ?? qs[0]);
      if (qs.length === 1 || G.bots[pi]) { pickPlayerDo(G, pi, op, qs.length === 1 ? qs[0] : bot(), sn); break; }
      G.pend = { pi, kind: 'choice', label: `${sn}: ${op.sub === 'score' ? 'choose an opponent to score 1 point' : 'choose a player to Burn 1'}`, options: qs.map(q => G.names[q]), qs, what: 'pickPlayer', op };
      break;
    }
    /* ---- round 10 ---- */
    case 'pushWeak': { // Stare Down: "Move all enemy units at that battlefield with less Might than the chosen unit to their base."
      const me = G.O[pkGet(G, op, op.from)]; if (!me || !inPlay(me) || op.here < 0) { log(G, `${sn}: nothing moves.`, pi); break; }
      const m = might(G, me), us = enemyUnitsAt(G, op.here, pi).filter(o => might(G, o) < m);
      if (!us.length) { log(G, `${sn}: no enemy unit there has less Might than ${nm(me)}.`, pi); break; }
      for (const o of us) moveUnitBy(G, pi, o, 'base', sn); break;
    }
    case 'steal': for (const o of T) { o.ctl = pi; relocate(G, o, 'base'); log(G, `${sn}: ${G.names[pi]} takes control of ${nm(o)} and recalls it to base.`, pi); } break; // Possession
    case 'swapM': { const a = G.O[pkGet(G, op, op.from)], b = T[0]; if (!a || !b || !inPlay(a)) break; const ma = might(G, a), mb = might(G, b); a.tmp += mb - ma; b.tmp += ma - mb; log(G, `${sn}: ${nm(a)} and ${nm(b)} swap Might (${mb} and ${ma}) this turn.`, pi); break; } // Switcheroo
    case 'mightTo': { const a = G.O[pkGet(G, op, op.from)], b = T[0]; if (!a || !b || !inPlay(a)) break; const d = might(G, b) - might(G, a); if (d > 0) { a.tmp += d; log(G, `${sn}: ${nm(a)}'s Might rises to ${might(G, a)} this turn.`, pi); } else log(G, `${sn}: ${nm(a)} already has at least as much Might.`, pi); break; } // Convergent Mutation
    case 'pairBoost': { const o = G.O[(G.lastTg || [])[0]]; if (!o || o.zone !== 'bf') break; const mine = all(G, x => inPlay(x) && isUnit(x) && x.zone === 'bf' && x.bf === o.bf && x.ctl === pi); if (mine.length === 2) { for (const x of mine) x.tmp += 1; log(G, `${sn}: ${mine.map(nm).join(' and ')} each get +1 might this turn.`, pi); } break; } // Shadow Dash
    case 'eachKeep': { // Cataclysmic Duel: "Each player chooses a unit they control. Kill the rest."
      const subs = []; for (let k = 0; k < G.P.length; k++) { const q = (pi + k) % G.P.length; subs.push({ op: 'pick', key: 'keep' + q, harm: false, t: TG('friend', ['U'], { forced: true }), src: op.src, ctl: q, here: -1, label: `${sn}: ${G.names[q]} chooses a unit to keep` }); }
      subs.push({ op: 'killExcept', keys: G.P.map((x, q) => 'keep' + q), src: op.src, ctl: pi, here: -1 }); G.q.unshift(...subs); break;
    }
    case 'killExcept': { const keep = op.keys.map(k => pkGet(G, op, k)).filter(Boolean); const dead = all(G, x => inPlay(x) && isUnit(x) && !keep.includes(x.uid)); log(G, `${sn}: every other unit dies.`, pi); G._killer = pi; try { dieBatch(G, dead); } finally { G._killer = null; } break; }
    case 'blink': for (const o of T) { // Portal Rescue, Arcane Shift, Thrill of the Hunt, Temporal Breach, Ekko Revolutionary: "Banish ..., then its owner plays it ..., ignoring its cost."
      const loc = o.zone === 'bf' ? o.bf : 'base', own = o.own, tok = !!o.tok;
      log(G, `${sn} banishes ${nm(o)}.`, pi); leftBoard(G, o, o.ctl); trashObj(G, o); if (tok) { log(G, 'It was a token, so it is gone.', pi); continue; } banishCard(G, o, sn);
      let dest = op.dest === 'same' ? loc : 'base';
      if (op.dest === 'anyBf' && G.bfs.length) { if (G.bfs.length === 1 || G.bots[own]) dest = G.bfs.map((b, i) => i).sort((x, y) => (G.bfs[y].ctrl === own) - (G.bfs[x].ctrl === own))[0]; else { G.pend = { pi: own, kind: 'choice', label: `${sn}: play ${C(o).name} to which battlefield?`, options: G.bfs.map(b => CARDS[b.c].name), what: 'blinkDest', op, uid: o.uid }; continue; } }
      freePut(G, own, o.uid, { free: 'all', dest, watch: true });
    } break;
    case 'stealSp': case 'rebuttal': { // round 24: Mystic Reversal, Rebuttal
      // round 27: the card says "a spell", so any spell on the chain may be chosen, not just the newest (riftboundfaq Rebuttal rulings)
      const elig = G.chain.filter(x => x.abil === undefined && (op.maxE === undefined || (C(G.O[x.uid]).e || 0) <= op.maxE)).reverse();
      if (!elig.length) { log(G, `${sn}: there's no spell${op.maxE !== undefined ? ' costing {' + op.maxE + '} or less' : ''} to choose.`, pi); break; }
      let it = op.pick !== undefined ? elig.find(x => x.uid === op.pick) : null;
      if (!it && op.pick !== undefined) { log(G, `${sn}: the chosen spell is gone.`, pi); break; }
      if (!it && elig.length > 1 && !G.bots[pi]) { G.pend = { pi, kind: 'choice', label: `${sn}: choose a spell`, options: elig.map(x => `${C(G.O[x.uid]).name} (${G.names[x.ctl]})`), what: 'spPick', op, L: elig.map(x => x.uid) }; break; }
      if (!it) it = elig.find(x => isEnemy(G, x.ctl, pi)) || elig[0];
      const so = G.O[it.uid];
      if (op.op === 'rebuttal' && !op.paid) {
        const plan = planPay(G, pi, abilCost({ cost: { e: 0, p: {}, any: 1 } }));
        const P = { pi, kind: 'choice', label: `${sn}: pay {A} to take control of ${C(so).name}, or counter it?`, options: (plan ? ['Pay {A}: take control'] : []).concat(['Counter it']), what: 'rebut', op: Object.assign({}, op, { pick: it.uid }), k: it.uid, canPay: !!plan };
        if (G.bots[pi]) resolveChoice(G, pi, P, plan && isEnemy(G, it.ctl, pi) ? 0 : (plan ? 1 : 0)); else G.pend = P; break;
      }
      if (op.op === 'rebuttal' && op.paid && castOps(G, it).length) {
        if (it.cid == null) it.cid = G.cidN = (G.cidN || 0) + 1;
        const pick = { op: 'castPick', cid: it.cid, src: it.uid, ctl: pi, here: -1 };
        if (G.bots[pi] || !itemTargets(G, it).length) { it.tgs = {}; G.q.unshift(pick); }
        else G.pend = { pi, kind: 'choice', what: 'retarget', label: 'Choose new targets for ' + nm(so) + '?', options: ['Choose new targets', 'Keep targets'], op: pick };
      }
      if (it.ctl === pi) { log(G, `${sn}: ${G.names[pi]} already controls ${C(so).name}.`, pi); break; }
      it.ctl = pi; so.ctl = pi; log(G, `${sn}: ${G.names[pi]} gains control of ${C(so).name} and will make its choices.`, pi); break;
    }
    case 'castPick': {
      const it = G.chain.find(x => x.cid === op.cid); if (!it) break;
      it.tgs = it.tgs || {};
      if (op.j !== undefined && op.tg) it.tgs[op.j] = op.tg.slice();
      let asked = false;
      for (const { j, x } of castOps(G, it)) {
        if (it.tgs[j] !== undefined) continue;
        const q = castTgOp(G, it, x), cs = cands(G, q), n = q.t.n || 1, who = it.ctl;
        if (!cs.length) { it.tgs[j] = null; continue; } // nothing to choose now: it chooses as it resolves
        if (cs.length <= n && !q.t.upTo && (G.bots[who] || G.auto[who] || cs.length === 1)) { it.tgs[j] = cs; continue; }
        if (G.bots[who]) { it.tgs[j] = botTargets(G, who, { op: q, cands: cs, n, upTo: q.t.upTo }); if (!noDeflect(G, q)) payDeflect(G, who, it.tgs[j]); continue; }
        G.q.unshift({ op: 'castPick', cid: op.cid, j, src: it.uid, ctl: who, here: -1 });
        G.pend = { pi: who, kind: 'target', cands: cs, n, upTo: !!q.t.upTo, sameLocation: !!q.t.sameLocation, ...(q.t.sameCtl && { sameCtl: true }), ...(q.t.maxTotM !== undefined && { maxTotM: q.t.maxTotM }), deflect: !noDeflect(G, q), label: opLabel(q), cast: true };
        asked = true; break;
      }
      if (!asked) { const T2 = itemTargets(G, it).map(u => G.O[u]).filter(Boolean); if (T2.length) log(G, `${itemName(G, it)} chooses ${T2.map(nm).join(', ')}.`, it.ctl); }
      break;
    }
    case 'guard': { // round 24: Not So Fast, Repulse. Targets are chosen as spells are played, so it counters at once when it can see them
      let k = G.chain.length - 1; while (k >= 0 && !isEnemy(G, G.chain[k].ctl, pi)) k--;
      if (k < 0) { log(G, `${sn}: there's no enemy spell or ability to answer.`, pi); break; }
      if (op.mode === 'only' && !T.length) { log(G, `${sn}: no friendly unit at a battlefield was chosen.`, pi); break; }
      { const hits = it => { const TT = itemTargets(G, it).map(u => G.O[u]).filter(x => x && inPlay(x)); return op.mode === 'any' ? TT.some(x => (isUnit(x) || C(x).type === 'G') && isFriend(G, x.ctl, pi)) : TT.some(x => x.uid === T[0].uid) && !TT.some(x => x.uid !== T[0].uid && isUnit(x) && isFriend(G, x.ctl, pi)); };
        let kk = G.chain.length - 1; while (kk >= 0 && !(isEnemy(G, G.chain[kk].ctl, pi) && hits(G.chain[kk]))) kk--;
        if (kk >= 0) { counterItem(G, kk, pi, sn); break; }
        const open = G.chain.filter(it => isEnemy(G, it.ctl, pi) && Object.values(it.tgs || {}).some(v => v === null));
        if (!open.length && G.chain.some(it => isEnemy(G, it.ctl, pi) && it.tgs)) { log(G, `${sn}: no enemy spell or ability chose ${op.mode === 'any' ? `a unit or gear ${G.names[pi]} controls` : nm(T[0])}, so nothing is countered.`, pi); break; }
        if (open.length) k = G.chain.indexOf(open[open.length - 1]); }
      const it = G.chain[k]; (it.guard = it.guard || []).push({ pi, mode: op.mode, uid: T[0] ? T[0].uid : undefined, sn });
      const nmIt = it.lbl ? it.lbl : it.abil !== undefined ? `${C(G.O[it.uid]).name.split(',')[0]}'s ability` : C(G.O[it.uid]).name;
      log(G, op.mode === 'any' ? `${sn}: ${nmIt} is countered if it chooses a unit or gear ${G.names[pi]} controls.` : `${sn}: ${nmIt} is countered if it chooses ${nm(T[0])} and no other unit ${G.names[pi]} controls.`, pi); break;
    }
    case 'grenade': { // round 24: Dancing Grenade
      const u = (G.lastTg || [])[0], tgt = u && G.O[u]; if (!src) break;
      if (src.grTn !== G.tn) { src.grTn = G.tn; src.grN = 0; } src.grN = (src.grN || 0) + 1;
      if (!tgt) break; const q = inPlay(tgt) ? tgt.ctl : tgt.own; if (q === undefined || !G.P[q]) break;
      G.q.push({ op: 'mayPay', cost: { e: 0, p: {}, any: 1 }, ops: [{ op: 'grenCast', uid: src.uid }], src: src.uid, ctl: q, here: -1, via: sn, label: `${sn}: pay {A} to play it again (+${src.grN} Bonus Damage)?` }); break;
    }
    case 'grenCast': { const o = G.O[op.uid]; if (o && o.zone === 'trash') { const n = o.grN, t = o.grTn; if (castFree(G, pi, op.uid, { free: 'all' })) { o.grN = n; o.grTn = t; o.tomeB = t === G.tn ? n : 0; } } break; }
    case 'vhLook': { const u = p.deck[0]; if (u === undefined) break; const c = C(G.O[u]);
      const P = { pi, kind: 'choice', label: `Void Hatchling: the top card of your deck is ${c.name}. Recycle it before the reveal?`, options: [`Recycle ${c.name}`, 'Keep it on top'], what: 'vhLook', u };
      if (G.bots[pi]) resolveChoice(G, pi, P, (c.e || 0) > G.P[pi].runes.length ? 0 : 1); else G.pend = P; break; }
    case 'nocOffer': { const o = G.O[op.uid]; if (!o || !['deck', 'trash', 'hand'].includes(o.zone)) break; G.q.unshift({ op: 'mayPay', cost: { e: 0, p: {}, any: 1 }, ops: [{ op: 'nocPlay', uid: op.uid }], src: op.uid, ctl: pi, here: -1, via: C(o).name, label: `${C(o).name}: pay {A} to banish it and play it?` }); break; }
    case 'nocPlay': { const o = G.O[op.uid]; if (!o || !['deck', 'trash', 'hand'].includes(o.zone)) break; banishCard(G, o, 'Nocturne'); log(G, `${G.names[pi]} banishes ${C(o).name} and plays it for {A}.`, pi); castFree(G, pi, op.uid, { free: 'all' }); break; }
    // round 26/27: Divine Judgment ("Each player chooses 2 units, 2 gear, 2 runes, and 2 cards in their hands. Recycle the rest.")
    // Ruling (riftjudge #3107, verified): units, gear and runes may be anyone's, cards only from your own hand; the caster
    // chooses first, then turn order; each must choose 2 of each when able; whatever nobody chose is recycled.
    case 'divine': {
      const live = kind => all(G, x => inPlay(x) && !x.fd && (kind === 'U' ? isUnit(x) : C(x).type === 'G'));
      G.dj = { keep: [], runes: {} }; const subs = [];
      for (const kind of ['U', 'G']) if (live(kind).length <= 2) G.dj.keep.push(...live(kind).map(x => x.uid));
      for (let k = 0; k < G.P.length; k++) { const q = (pi + k) % G.P.length;
        for (const kind of ['U', 'G']) if (live(kind).length > 2) subs.push({ op: 'djKeep', kind, noDefl: true, label: `${sn}: choose 2 ${kind === 'U' ? 'units' : 'gear'} to keep (any player's; whatever nobody chooses is recycled)`, t: { side: 'any', kinds: [kind], where: 'any', n: 2 }, src: op.src, ctl: q, here: -1, via: op.via });
        subs.push({ op: 'djRest', src: op.src, ctl: q, here: -1, via: op.via }); }
      subs.push({ op: 'djEnd', src: op.src, ctl: pi, here: -1, via: op.via });
      G.q.unshift(...subs); break; }
    case 'djKeep': { if (!G.dj) break; G.dj.keep.push(...T.map(o => o.uid)); if (T.length) log(G, `${sn}: ${G.names[pi]} chooses ${T.map(nm).join(' and ')}.`, pi); break; }
    case 'djRest': { if (!G.dj) break;
      // runes: your own first (ready ones first), then other players' if you have fewer than 2
      const order = [pi].concat(G.P.map((q, i) => i).filter(i => i !== pi)); let left = 2;
      for (const q of order) { if (!left) break; const R = G.P[q].runes, got = G.dj.runes[q] = G.dj.runes[q] || [];
        for (const i of R.map((r, i) => i).sort((x, y) => (R[x].exh ? 1 : 0) - (R[y].exh ? 1 : 0))) { if (!left) break; if (!got.includes(i)) got.push(i); left--; } }
      const hv = u => (C(G.O[u]).e || 0) + (C(G.O[u]).p || 0), keepH = p.hand.slice().sort((x, y) => hv(y) - hv(x)).slice(0, 2), goneH = p.hand.filter(u => !keepH.includes(u));
      for (const u of goneH) { const o = G.O[u]; p.hand.splice(p.hand.indexOf(u), 1); resetObj(o); o.zone = 'deck'; p.deck.push(u); }
      if (goneH.length) log(G, `${sn}: ${G.names[pi]} keeps ${keepH.length} card${keepH.length === 1 ? '' : 's'} in hand and recycles ${goneH.length}.`, pi); break; }
    case 'djEnd': { const D = G.dj; G.dj = null; if (!D) break;
      const gone = all(G, x => inPlay(x) && !x.fd && (isUnit(x) || C(x).type === 'G') && !D.keep.includes(x.uid));
      for (const o of gone) { const own = G.P[o.own]; leftBoard(G, o, o.ctl); trashObj(G, o); if (!o.tok && own.trash.includes(o.uid)) { own.trash.splice(own.trash.indexOf(o.uid), 1); o.zone = 'deck'; own.deck.push(o.uid); } }
      let nr = 0; G.P.forEach((q, qi) => { const keep = D.runes[qi] || [], out = q.runes.filter((r, i) => !keep.includes(i)); q.runes = q.runes.filter((r, i) => keep.includes(i)); for (const r of out) q.runeDeck.push(r.c); nr += out.length; });
      log(G, `${sn}: ${gone.length ? gone.map(o => C(o).name).join(', ') : 'no units or gear'} and ${nr} rune${nr === 1 ? '' : 's'} are recycled.`, pi); break; }
    // round 26: Endless Riches ("When you play this, banish your hand and trash, then [Burn 7].")
    case 'riches': {
      const gone = p.hand.concat(p.trash); for (const u of gone) banishCard(G, G.O[u], sn);
      (G.rz = G.rz || {})[pi] = { d: p.deck.slice(), t: p.trash.slice() };
      G.q.unshift({ op: 'mill', n: 7, src: op.src, ctl: pi, here: -1, via: op.via }); break; }
    // round 26: Orianna, Lady of Clockwork ("you may pay {1} to choose a friendly gear. It becomes a unit gear with Might equal to its Energy cost until you choose another gear with me.")
    case 'oriStart': {
      const gs = all(G, x => inPlay(x) && !x.fd && x.ctl === pi && C(x).type === 'G'); // round 28: attached gear too (riftjudge #13598)
      const cur = G.O[p.oriG]; if (!gs.length || (G.bots[pi] && cur && inPlay(cur) && cur.oriU)) break;
      G.q.unshift({ op: 'mayPay', cost: { e: 1, p: {}, any: 0 }, ops: [{ op: 'oriPick', label: `${sn}: choose a friendly gear to become a unit`, t: { side: 'friend', forced: true, kinds: ['G'], where: 'any', n: 1 } }], src: op.src, ctl: pi, here: -1, via: op.via }); break; }
    case 'oriPick': { const o = T[0]; if (!o) break; const old = G.O[p.oriG];
      // round 28 (riftboundfaq Lady of Clockwork rulings): the old one is a gear again; Equipment on it stay attached and it goes
      // back to base (with them) unless it has [Deploy]
      if (old && old !== o && old.oriU) { old.oriU = false; old.dmg = 0; log(G, `${sn}: ${nm(old)} is a gear again.`, pi);
        if (old.zone === 'bf' && !old.att && !C(old).kw.deploy) { old.zone = 'base'; old.bf = -1; for (const x of all(G, y => y.att === old.uid)) { x.zone = 'base'; x.bf = -1; } log(G, `${nm(old)} returns to base.`, pi); } }
      // an attached gear that becomes a unit detaches but stays where its unit is (riftjudge #13598)
      if (o.att && G.O[o.att]) { const host = G.O[o.att], z = host.zone, b = host.bf; detach(G, o.uid); o.zone = z; o.bf = b; }
      o.oriU = true; p.oriG = o.uid; log(G, `${sn}: ${nm(o)} becomes a unit with ${C(o).e || 0} might.`, pi); break; }
    case 'rumbleRec': { const o = T[0]; if (!o) break; const m = Math.max(0, might(G, o)), own = G.P[o.own];
      log(G, `${sn}: ${G.names[pi]} recycles ${nm(o)}.`, pi); leftBoard(G, o, o.ctl); trashObj(G, o);
      if (!o.tok) { own.trash.splice(own.trash.indexOf(o.uid), 1); o.zone = 'deck'; own.deck.push(o.uid); }
      const ms = p.trash.filter(u => C(G.O[u]).type === 'U' && (C(G.O[u]).tags || []).includes('Mech')).sort((x, y) => (C(G.O[y]).e || 0) - (C(G.O[x]).e || 0)).slice(0, 8);
      if (!ms.length) { log(G, `${sn}: there's no Mech in the trash to play.`, pi); break; }
      const P = { pi, kind: 'choice', label: `${sn}: play a Mech from your trash for {${m}} less?`, options: ms.map(u => `Play ${C(G.O[u]).name}`).concat(['Don\'t play']), what: 'rumbleM', L: ms, m };
      if (G.bots[pi]) { const k = ms.findIndex(u => planPay(G, pi, { e: Math.max(0, (C(G.O[u]).e || 0) - m), reqs: costReqs(C(G.O[u])) })); resolveChoice(G, pi, P, k >= 0 ? k : ms.length); } else G.pend = P; break; }
    case 'azirSwap': { const u = T[0]; if (!u || !src || !inPlay(src)) break; const dA = src.zone === 'bf' ? src.bf : 'base', dU = u.zone === 'bf' ? u.bf : 'base';
      if (String(dA) !== String(dU)) { moveUnitBy(G, pi, src, dU, sn); moveUnitBy(G, pi, u, dA, sn); } else log(G, `${sn}: ${nm(u)} is already at ${nm(src).split(',')[0]}'s location.`, pi);
      const eqs = all(G, x => x.att === u.uid && isEquip(x));
      if (eqs.length) { const P = { pi, kind: 'choice', label: `${sn}: attach one of ${nm(u)}'s Equipment to ${nm(src).split(',')[0]}?`, options: eqs.map(g => `Attach ${C(g).name}`).concat(['Don\'t attach']), what: 'azirEq', L: eqs.map(g => g.uid), to: src.uid };
        if (G.bots[pi]) resolveChoice(G, pi, P, eqs.length); else G.pend = P; }
      break; }
    case 'akshan': { const g = T[0]; if (!g || !src) break; if (g.att) detach(G, g.uid); g.ctl = pi; g.akshan = src.uid; g.zone = 'base'; g.bf = -1;
      log(G, `${sn}: ${G.names[pi]} takes control of ${C(g).name} until ${nm(src).split(',')[0]} leaves the board.`, pi);
      if (isEquip(g) && inPlay(src)) attach(G, g.uid, src.uid); break; }
    case 'beginEq': { const g = G.O[op.gear]; if (g && inPlay(g)) beginEquip(G, pi, g); break; } // round 23: equip after its extra cost is paid
    case 'specCopy': { const u = G.O[op.unit], g = G.O[op.gear], t = T[0]; if (!u || !g || !t || g.att !== u.uid) break; if (u.origC === undefined) u.origC = u.c; u.c = t.c; u.specG = g.uid; log(G, `${C(g).name}: ${CARDS[u.origC].name} becomes a copy of ${C(t).name}.`, pi); break; } // Shady Spectacles
    case 'chrono': { const k = src ? (src.xk || 0) : 0; if (k > 0) G.q.unshift({ op: 'chronoB', t: { side: 'friend', kinds: ['U'], where: 'any', n: k }, src: op.src, ctl: pi, here: -1, label: `${sn}: banish ${k} unit${k > 1 ? 's' : ''} you control (they come back for free)` }); break; } // round 22: Chronobreak
    case 'chronoB': for (const o of T) { const loc = o.zone === 'bf' ? o.bf : 'base', own = o.own; log(G, `${sn} banishes ${nm(o)}.`, pi); leftBoard(G, o, o.ctl); trashObj(G, o); if (o.tok) continue; banishCard(G, o); G.P[own].played++; freePut(G, own, o.uid, { free: 'all', dest: loc, watch: true }); } break;
    // round 27: The Zero Drive
    case 'zdBan': { const u = G.O[op.who]; if (!u || u.zone !== 'trash' || !src) break; banishCard(G, u, sn); (src.zdB = src.zdB || []).push(u.uid); break; }
    case 'zdPlay': { if (!src || !inPlay(src)) break; const us = (src.zdB || []).filter(u => G.O[u] && G.O[u].zone === 'banish');
      log(G, `${sn}: ${G.names[pi]} banishes ${C(src).name}.`, pi); leftBoard(G, src, src.ctl); trashObj(G, src); if (src.zone === 'trash') banishCard(G, src); src.zdB = [];
      if (!us.length) { log(G, `${sn}: no units were banished with it.`, pi); break; }
      for (const u of us) { G.P[pi].played++; freePut(G, pi, u, { free: 'all', watch: true }); } break; }
    case 'banishMe': if (src) src.banMe = true; break; // Arcane Shift, Time Warp: "Banish this."
    case 'extraTurn': G.xt = { pi, tn: G.tn }; log(G, `${sn}: ${G.names[pi]} will take another turn after this one.`, pi); break;
    case 'recycleRunes': { const k = p.runes.length; p.runeDeck.push(...p.runes.map(r => r.c)); p.runes = []; const n = channel(G, pi, op.n || 0, true); log(G, `${sn}: ${G.names[pi]} recycles ${k} runes and channels ${n} exhausted.`, pi); break; } // Coalesced Energy
    case 'overt': { const us = all(G, x => inPlay(x) && isUnit(x) && x.ctl === pi && x.buff && x.exh); for (const x of us) { x.buff = 0; x.exh = false; spentBuff(G, pi); } if (us.length) log(G, `${sn}: ${G.names[pi]} spends buffs to ready ${us.map(nm).join(', ')}.`, pi); G.q.unshift({ op: 'buff', t: TG('friend', ['U'], { all: true }), src: op.src, ctl: pi, here: -1 }); break; } // Overt Operation
    case 'eachDiscard': { const subs = []; for (let k = 0; k < G.P.length; k++) { const q = (pi + k) % G.P.length; if (G.P[q].hand.length) subs.push({ op: 'discard', n: 1, src: op.src, ctl: q, here: -1 }); } G.q.unshift(...subs); break; } // Minah Swiftfoot
    case 'eachDraw': for (let k = 0; k < G.P.length; k++) draw(G, (pi + k) % G.P.length, op.n || 1); break;
    case 'spendXp': if (p.xp >= op.n) { p.xp -= op.n; log(G, `${sn}: ${G.names[pi]} spends ${op.n} XP.`, pi); } else { log(G, `${sn}: not enough XP.`, pi); const j = G.q.findIndex(q => q.src === op.src); if (j >= 0 && op.thenN) G.q.splice(j, op.thenN); } break;
    // round 11
    case 'revealIf': { // Pakaa Protector, Apprentice Smith: "reveal the top card of your Main Deck. If it's a unit/gear, draw it. Otherwise ..."
      if (!p.deck.length) break; seenTop(G, [p.deck[0]]); const top = G.O[p.deck[0]], c = C(top), hit = op.test === 'unit' ? c.type === 'U' : op.test === 'gear' ? c.type === 'G' : c.type === 'U' && (c.m || 0) >= 5;
      if (hit) { p.deck.shift(); top.zone = 'hand'; p.hand.push(top.uid); log(G, `${sn}: ${G.names[pi]} reveals ${c.name} and draws it.`, pi); break; }
      if (op.miss === 'trash') { p.deck.shift(); top.zone = 'trash'; p.trash.push(top.uid); log(G, `${sn}: ${G.names[pi]} reveals ${c.name} and puts it in the trash.`, pi); }
      else { p.deck.push(p.deck.shift()); log(G, `${sn}: ${G.names[pi]} reveals ${c.name} and recycles it.`, pi); }
      if (op.missOps) G.q.unshift(...op.missOps.map(x => Object.assign(JSON.parse(JSON.stringify(x)), { src: op.src, ctl: op.ctl, here: op.here, via: op.via })));
      break;
    }
    case 'tuck': for (const o of T) { // Keeper's Verdict: its owner puts it on the top or bottom of their Main Deck
      if (o.tok) { log(G, `${nm(o)} is a token and leaves play.`, pi); trashObj(G, o); continue; }
      if (G.bots[o.own] || !G.P[o.own]) { tuckTo(G, o, true, sn); continue; }
      G.pend = { pi: o.own, kind: 'choice', label: `${sn}: put ${nm(o)} on the top or the bottom of your Main Deck?`, options: ['Top', 'Bottom'], what: 'tuck', uid: o.uid, sn };
      break;
    }
    break;
    case 'guillotine': for (const o of T) { // Noxian Guillotine
      if (src && src.legOn) { log(G, `${sn} (Legion): ${nm(o)} is killed now.`, pi); G.q.unshift({ op: 'kill', t: { uid: o.uid }, src: op.src, ctl: pi, here: -1, via: op.via }); G.lastTg = [o.uid]; G.q[0].t = { prev: true }; }
      else { o.guilTn = G.tn; log(G, `${sn}: ${nm(o)} dies the next time it takes damage this turn.`, pi); }
    } break;
    case 'buffPlus': p.buffPlusTn = G.tn; log(G, `${sn}: buffs give friendly units +1 more might this turn.`, pi); break; // Stand United
    case 'spendBuffsChannel': { // Albus Ferros
      let k = 0; for (const o of T) if (o.buff) { o.buff = o.buff > 1 && C(o).fx.statics.some(x => x.k === 'anyBuffs') ? o.buff - 1 : 0; spentBuff(G, pi); k++; }
      if (!k) { log(G, `${sn}: no buffs spent.`, pi); break; }
      const n = channel(G, pi, k, true); log(G, `${sn}: ${G.names[pi]} spends ${k} buff${k === 1 ? '' : 's'} and channels ${n} rune${n === 1 ? '' : 's'} exhausted.`, pi); break;
    }
    case 'shakedown': for (const o of T) { // Shakedown: deal 6 unless its controller lets you draw 2
      const q = o.ctl;
      if (G.bots[q]) { const dies = op.n >= Math.max(1, might(G, o) - (o.dmg || 0)); shakeDo(G, op, o, pi, dies && (C(o).e || 0) >= 3, sn); continue; }
      G.pend = { pi: q, kind: 'choice', label: `${sn}: ${G.names[pi]} deals ${op.n} to ${nm(o)} unless you let them draw ${op.d}.`, options: [`Take ${op.n} damage`, `Let ${G.names[pi]} draw ${op.d}`], what: 'shakedown', uid: o.uid, op: Object.assign({}, op, { ctl: pi }), sn };
      break;
    } break;
    case 'partyFavors': { // each other player, in turn order, chooses Cards or Runes
      const others = []; for (let k = 1; k < G.P.length; k++) others.push((pi + k) % G.P.length);
      G.q.unshift(...others.map(q => ({ op: 'pfOne', q, src: op.src, ctl: pi, here: -1, via: op.via }))); break;
    }
    case 'pfOne': {
      const q = op.q; if (!G.P[q]) break;
      if (G.bots[q]) { pfDo(G, pi, q, 0, sn); break; }
      G.pend = { pi: q, kind: 'choice', label: `${sn}: ${G.names[pi]} played Party Favors. Cards: you and they each draw 1. Runes: you and they each channel 1 rune exhausted.`, options: ['Cards', 'Runes'], what: 'pf', op, sn };
      break;
    }
    case 'counter': {
      // counter the topmost spell (abilities on the chain aren't spells)
      let k = G.chain.length - 1; while (k >= 0 && G.chain[k].abil !== undefined) k--;
      // Decree of Rage: "This can't be countered."
      if (k >= 0 && melOn(G, G.chain[k].ctl)) { log(G, `Mel, Newly Awakened: ${G.names[G.chain[k].ctl]}'s spells can't be countered.`, pi); break; }
      if (k >= 0 && C(G.O[G.chain[k].uid]).fx.statics.some(st => st.k === 'noCounter')) { log(G, `${C(G.O[G.chain[k].uid]).name} can't be countered.`, pi); break; }
      // Crumbling Sands: "Counter a spell if an opponent has played another spell this turn."
      if (k >= 0 && op.ifOppSpell) { const tc = G.O[G.chain[k].uid].ctl; const ok = G.P.some((q, j) => isEnemy(G, pi, j) && q.spTn === G.tn && (q.spN || 0) - (j === tc ? 1 : 0) >= 1); if (!ok) { log(G, `${sn}: no opponent has played another spell this turn, so nothing is countered.`, pi); break; } }
      // Hard Bargain: "Counter a spell unless its controller pays {2}."
      if (k >= 0 && op.unless) { const tc = G.O[G.chain[k].uid].ctl, plan = planPay(G, tc, abilCost({ cost: op.unless })), cn = C(G.O[G.chain[k].uid]).name;
        if (plan && (G.bots[tc] || !G.P[tc])) { const pd = doPay(G, tc, plan); log(G, `${sn}: ${G.names[tc]} pays${pd ? ' (' + pd + ')' : ''}, so ${cn} isn't countered.`, pi); break; }
        if (plan) { G.pend = { pi: tc, kind: 'choice', label: `${sn}: pay {${op.unless.e}} or ${cn} is countered.`, options: [`Pay {${op.unless.e}}`, `Let it be countered`], what: 'unlessPay', op: Object.assign({}, op, { unless: null }), cost: op.unless, sn, cn }; break; }
        log(G, `${sn}: ${G.names[tc]} can't pay {${op.unless.e}}.`, pi); }
      // Hush: "Counter a spell with Power cost {A}{A} or more."
      if (k >= 0 && op.minP && (C(G.O[G.chain[k].uid]).p || 0) < op.minP) { log(G, `${C(G.O[G.chain[k].uid]).name} costs less than ${op.minP} Power, so it isn't countered.`, pi); break; }
      // Defy: "Counter a spell that costs no more than {4} and no more than {A}."
      if (k >= 0 && op.maxE !== undefined) { const cc = C(G.O[G.chain[k].uid]); if ((cc.e || 0) > op.maxE || (cc.p || 0) > op.maxP) { log(G, `${cc.name} costs too much, so it isn't countered.`, pi); break; } }
      const it = k >= 0 ? G.chain.splice(k, 1)[0] : null;
      // Riposte: "give that unit +{M} equal to that spell's Energy cost this turn"
      if (it && op.boost) { const u = G.O[pkGet(G, op, op.boost)], e = C(G.O[it.uid]).e || 0; if (u && e) { u.tmp += e; log(G, `${sn}: ${nm(u)} gets +${e} might this turn.`, pi); } }
      // Lilting Lullaby: "Its controller can't play spells this turn."
      if (it && op.lockCtl) { G.P[it.ctl].noSpells = G.tn; log(G, `${G.names[it.ctl]} can't play spells this turn.`, pi); }
      if (it && op.toHand) { const o = G.O[it.uid]; log(G, `${C(o).name} is countered and returns to its owner's hand.`, pi); resetObj(o); o.zone = 'hand'; G.P[o.own].hand.push(o.uid); }
      else if (it) { const o = G.O[it.uid]; log(G, `${C(o).name} is countered.`, pi); resetObj(o); if (o.flowed) banishCard(G, o, 'Flow'); else { o.zone = 'trash'; G.P[o.own].trash.push(o.uid); } }
      break;
    }
    case 'tempExpire': { for (const u of op.uids || []) { const o = G.O[u]; if (o && tempDies(G, o, op.ctl)) { log(G, `${nm(o)} expires (temporary).`, op.ctl); die(G, o); } } break; }
    case '_toTrash': { const o = G.O[op.src]; if (o && o.zone === 'resolving' && o.recMe) { o.recMe = false; resetObj(o); o.zone = 'deck'; G.P[o.own].deck.push(o.uid); log(G, `${C(o).name} is recycled.`, o.own); break; } if (o && o.zone === 'resolving') { const jh = o.jhin, bm = o.banMe, dfb = o.dfbMay; o.jhin = false; o.banMe = false; o.dfbMay = false; resetObj(o); if (dfb && !bm && !o.flowed) G.q.splice(1, 0, { op: 'mayPay', cost: { e: 0, p: {}, any: 1 }, ops: [{ op: 'playThis', uid: o.uid }], src: o.uid, ctl: op.ctl, here: -1, via: C(o).name }); if (o.flowed || bm) banishCard(G, o, bm ? C(o).name : 'Flow'); else { o.zone = 'trash'; G.P[o.own].trash.push(o.uid);
      if (jh) { const L = G.P[op.ctl].legend && G.O[G.P[op.ctl].legend]; G.q.unshift({ op: 'mayDo', label: `Jhin: banish ${C(o).name} with Jhin?`, yes: 'Banish it', ops: [{ op: 'jhinBan', uid: o.uid }], src: L ? L.uid : null, ctl: op.ctl, here: -1 }); } } } break; }
    case 'jhinBan': {
      // Jhin, Virtuoso: "Then, if there are four spells banished with me, put each in its trash, channel 4 runes, and draw 1."
      const o = G.O[op.uid]; if (!o || o.zone !== 'trash') break;
      banishCard(G, o, 'Jhin'); o.jhinB = true;
      const q = G.P[o.own], with4 = (q.banish || []).filter(u => G.O[u].jhinB);
      log(G, `Jhin has ${with4.length} spell${with4.length === 1 ? '' : 's'} banished with him.`, pi);
      if (with4.length >= 4) {
        for (const u of with4) { const b = G.O[u]; q.banish.splice(q.banish.indexOf(u), 1); b.jhinB = false; b.zone = 'trash'; q.trash.push(u); }
        const k = channel(G, pi, 4); draw(G, pi, 1);
        log(G, `Jhin's ${with4.length} spells go to the trash: ${G.names[pi]} channels ${k} rune${k === 1 ? '' : 's'} and draws 1.`, pi);
      }
      break;
    }
    case 'revealPlay': {
      // round 14: Blind Fury, Drakehound Packmaster, Reinforce, Promising Future, Dazzling Aurora, Baited Hook
      let seen = [];
      if (op.from === 'oppTop') { for (let q = 0; q < G.P.length; q++) if (isEnemy(G, pi, q) && G.P[q].deck.length) seen.push(G.P[q].deck[0]); }
      else if (op.until) { for (const u of p.deck) { seen.push(u); if (C(G.O[u]).type === 'U') break; } }
      else seen = p.deck.slice(0, op.n || 1);
      if (!seen.length) { log(G, `${sn}: there are no cards to reveal.`, pi); break; }
      log(G, `${sn}: ${G.names[pi]} ${op.look ? 'looks at ' + seen.length + ' cards' : 'reveals ' + seen.map(u => C(G.O[u]).name).join(', ')}.`, pi); seenTop(G, seen, !!op.look);
      let maxM = null; if (op.maxKill) { const k = (G.lastTg || []).map(u => G.O[u]).find(Boolean); maxM = (k ? C(k).m || 0 : 0) + 1; }
      const ok = seen.filter(u => { const c = C(G.O[u]);
        if (!['U', 'G', 'S'].includes(c.type)) return false;
        if (op.kind && (op.kind === 'UG' ? !['U', 'G'].includes(c.type) : c.type !== op.kind)) return false;
        if (maxM !== null && (c.m || 0) > maxM) return false;
        return freePayable(G, pi, G.O[u], op.free); });
      const P = { pi, kind: 'choice', label: `${sn}: banish ${op.kind === 'U' ? 'a unit' : 'a card'} and play it${op.free === 'all' ? ', ignoring its cost' : /^cut\d+$/.test(op.free || '') ? ` for {${op.free.slice(3)}} less` : ' without paying its Energy cost'}?`, options: ok.map(u => `Play ${C(G.O[u]).name}`).concat(op.must && ok.length ? [] : ['Play none']), what: 'revealPlay', uids: ok, seen, op };
      if (G.bots[pi] || (!op.look && (!ok.length || (op.must && ok.length === 1)))) { const best = ok.slice().sort((a, b) => (C(G.O[b]).e || 0) - (C(G.O[a]).e || 0))[0]; resolveChoice(G, pi, P, best === undefined ? ok.length : ok.indexOf(best)); break; }
      G.pend = P; break;
    }
    case 'promising': {
      // Promising Future: each player banishes one of their top 5 and plays it ignoring its Energy cost (starting with the next player)
      const seats = []; for (let k = 1; k <= G.P.length; k++) seats.push((pi + k) % G.P.length);
      G.q.unshift(...seats.map(q => ({ op: 'revealPlay', n: 5, look: true, must: true, free: 'energy', src: op.src, ctl: q, here: -1, via: sn })));
      break;
    }
    case 'trashCast': {
      // Kai'Sa, Evolutionary: "play a spell from your trash with Energy cost less than your points without paying its Energy cost. Then recycle it."
      const ok = p.trash.filter(u => { const c = C(G.O[u]); return c.type === 'S' && (op.maxE !== undefined ? (c.e || 0) <= op.maxE : (c.e || 0) < (p.pts || 0)) && freePayable(G, pi, G.O[u], 'energy'); });
      if (!ok.length) { log(G, `${sn}: no spell in the trash to play.`, pi); break; }
      const P = { pi, kind: 'choice', label: `${sn}: play a spell from your trash without paying its Energy cost (then recycle it)?`, options: ok.slice(-10).map(u => `Play ${C(G.O[u]).name}`).concat(['Play none']), what: 'trashCast', uids: ok.slice(-10), op };
      if (G.bots[pi]) { const best = P.uids.slice().sort((a, b) => (C(G.O[b]).e || 0) - (C(G.O[a]).e || 0))[0]; resolveChoice(G, pi, P, P.uids.indexOf(best)); break; }
      G.pend = P; break;
    }
    case 'playThis': { const o = G.O[op.uid]; if (o && o.zone === 'trash') castFree(G, pi, op.uid, { free: 'all', after: op.after }); break; }
    case 'hideFree': p.hideFreeTn = G.tn; log(G, `${sn}: ${G.names[pi]} can hide cards for free this turn.`, pi); break;
    case 'rocketBack': { const o = G.O[op.uid]; if (o && o.zone === 'trash' && o.own === pi) trashToHand(G, pi, op.uid, sn); break; }
    case 'bulletTime': {
      // Bullet Time: "Pay any amount of {A} to deal that much damage to all enemy units at a battlefield."
      if (!G.bfs.some((b, i) => enemyUnitsAt(G, i, pi).length)) { log(G, `${sn}: no enemy units at a battlefield.`, pi); break; }
      let n = 0; while (n < 12 && planPay(G, pi, { e: 0, reqs: [{ doms: DOMAINS, n: n + 1 }] })) n++;
      if (!n) { log(G, `${sn}: ${G.names[pi]} has no Power to pay.`, pi); break; }
      const amts = []; for (let k = n; k >= 1; k--) amts.push(k);
      const P = { pi, kind: 'choice', label: `${sn}: how much Power to pay?`, options: amts.map(k => `Pay ${k}`), what: 'bulletTime', amts, op };
      if (G.bots[pi]) { resolveChoice(G, pi, P, 0); break; }
      G.pend = P; break;
    }
    case 'handPlayCut': {
      // Here to Help: "You may play a unit from hand to a battlefield you control, reducing its cost by {3}."
      const bfs = G.bfs.map((b, i) => i).filter(i => G.bfs[i].ctrl === pi);
      const cost = o => { const k = playCost(G, pi, o, false, false, false, false); return { e: Math.max(0, (k.e || 0) - op.cut), reqs: k.reqs }; };
      const ok = p.hand.filter(u => C(G.O[u]).type === 'U' && planPay(G, pi, cost(G.O[u])));
      if (!bfs.length || !ok.length) { log(G, `${sn}: no unit to play to a battlefield you control.`, pi); break; }
      const picks = []; for (const u of ok.slice(0, 6)) for (const d of bfs) picks.push({ u, d });
      const P = { pi, kind: 'choice', label: `${sn}: play a unit from hand for {${op.cut}} less?`, options: picks.map(x => `Play ${C(G.O[x.u]).name} to ${CARDS[G.bfs[x.d].c].name}`).concat(['Play none']), what: 'handPlayCut', picks, op };
      if (G.bots[pi]) { let bi = 0; picks.forEach((x, j) => { if ((C(G.O[x.u]).e || 0) > (C(G.O[picks[bi].u]).e || 0)) bi = j; }); resolveChoice(G, pi, P, bi); break; }
      G.pend = P; break;
    }
    case 'bandit': {
      // Mechanical Bandit: each player reveals their top card; the lowest Energy cost draws, the rest are recycled
      const rev = G.P.map((q, k) => ({ k, u: q.deck[0] })).filter(x => x.u !== undefined);
      if (!rev.length) break;
      log(G, `${sn}: ${rev.map(x => `${G.names[x.k]} reveals ${C(G.O[x.u]).name}`).join(', ')}.`, pi); seenTop(G, rev.map(x => x.u));
      const low = Math.min(...rev.map(x => C(G.O[x.u]).e || 0)), mine = rev.find(x => x.k === pi);
      for (const x of rev) { const q = G.P[x.k]; q.deck.shift(); if (x === mine && (C(G.O[x.u]).e || 0) === low) { q.deck.unshift(x.u); draw(G, pi, 1); } else q.deck.push(x.u); }
      break;
    }
    case 'teemoS': {
      // Teemo, Strategist: reveal the top 5; 1 damage per card with [Hidden] to an enemy unit here; recycle them
      const top = p.deck.slice(0, 5); if (!top.length) break;
      const k = top.filter(u => C(G.O[u]).kw.hidden).length;
      log(G, `${sn}: ${G.names[pi]} reveals ${top.map(u => C(G.O[u]).name).join(', ')} (${k} with Hidden).`, pi); seenTop(G, top);
      p.deck.splice(0, top.length); p.deck.push(...top);
      if (k) G.q.unshift({ op: 'dmg', n: k, t: { side: 'enemy', where: 'here', kinds: ['U'], n: 1 }, src: op.src, ctl: op.ctl, here: op.here, via: op.via });
      break;
    }
    case 'armory': for (const o of T) { o.armTn = G.tn; log(G, `${sn}: if ${nm(o)} would die this turn, ${G.names[pi]} may pay {Fury} to save it.`, pi); } break;
    case 'angler': {
      // Angler Wyrm: "Choose an opponent. They must move a unit they control to my battlefield."
      if (!src || src.zone !== 'bf') { log(G, `${sn} isn't at a battlefield.`, pi); break; }
      const bf = src.bf, opps = G.P.map((q, k) => k).filter(k => isEnemy(G, k, pi) && all(G, x => inPlay(x) && isUnit(x) && x.ctl === k && !(x.zone === 'bf' && x.bf === bf)).length);
      if (!opps.length) { log(G, `${sn}: no opponent has a unit to move.`, pi); break; }
      const k = opps[0], L = all(G, x => inPlay(x) && isUnit(x) && x.ctl === k && !(x.zone === 'bf' && x.bf === bf));
      const P = { pi: k, kind: 'choice', label: `${sn}: move one of your units to ${CARDS[G.bfs[bf].c].name}`, options: L.map(x => nm(x)), what: 'angler', L: L.map(x => x.uid), bf, op };
      if (G.bots[k]) { let bi = 0; L.forEach((x, j) => { if (might(G, x) < might(G, L[bi])) bi = j; }); resolveChoice(G, k, P, bi); break; }
      G.pend = P; break;
    }
    case 'seatPick': {
      // Whirlwind / King's Edict: starting with the next player, each player picks a unit
      const order = []; for (let k = 1; k <= nSeats(G); k++) { const q = (pi + k) % nSeats(G); if (op.sub === 'edict' && q === pi) continue; order.push(q); }
      G._seat = { picked: [] };
      for (const q of order) G.q.splice(1 + order.indexOf(q), 0, { op: 'seatPickOne', seat: q, sub: op.sub, src: op.src, ctl: pi, here: op.here, via: op.via });
      if (op.sub === 'edict') G.q.splice(1 + order.length, 0, { op: 'seatPickEnd', src: op.src, ctl: pi, here: -1, via: op.via });
      break;
    }
    case 'seatPickOne': {
      const q = op.seat, picked = (G._seat && G._seat.picked) || [];
      const L = all(G, x => inPlay(x) && isUnit(x) && !picked.includes(x.uid) && (op.sub === 'edict' ? x.ctl !== pi : true));
      if (!L.length) break;
      const P = { pi: q, kind: 'choice', label: op.sub === 'edict' ? `${sn}: choose a unit ${G.names[pi]} doesn't control. It will be killed.` : `${sn}: you may return a unit to its owner's hand`, options: L.slice(0, 10).map(x => `${nm(x)} (${G.names[x.ctl]})`).concat(op.sub === 'edict' ? [] : ['None']), what: 'seatPick', L: L.slice(0, 10).map(x => x.uid), op };
      if (G.bots[q]) { // bots: King's Edict picks an opposing unit (the weakest of their own if they must), Whirlwind returns the opponent's best unit
        const foes = L.slice(0, 10).map((x, j) => ({ x, j })).filter(y => isEnemy(G, y.x.ctl, q)).sort((a, b) => unitValue(G, b.x) - unitValue(G, a.x));
        const mine = L.slice(0, 10).map((x, j) => ({ x, j })).sort((a, b) => unitValue(G, a.x) - unitValue(G, b.x));
        resolveChoice(G, q, P, foes.length ? foes[0].j : op.sub === 'edict' ? mine[0].j : L.slice(0, 10).length); break; }
      G.pend = P; break;
    }
    case 'seatPickEnd': { const L = ((G._seat && G._seat.picked) || []).map(u => G.O[u]).filter(x => x && inPlay(x)); G._seat = null; if (L.length) { log(G, `${sn} kills ${L.map(nm).join(', ')}.`, pi); dieBatch(G, L); } break; }
    case 'tideSwap': {
      // Tideturner: "you may choose a unit you control at another location. Move me to its location and it to my original location."
      if (!src || !inPlay(src)) break;
      const here = src.zone === 'bf' ? src.bf : 'base', L = all(G, x => inPlay(x) && isUnit(x) && x.ctl === pi && x.uid !== src.uid && (x.zone === 'bf' ? x.bf : 'base') !== here);
      if (!L.length) break;
      const P = { pi, kind: 'choice', label: `${sn}: swap places with a unit?`, options: L.map(x => `${nm(x)} (${x.zone === 'bf' ? CARDS[G.bfs[x.bf].c].name : 'base'})`).concat(['Don\'t']), what: 'tideSwap', L: L.map(x => x.uid), op };
      if (G.bots[pi]) { resolveChoice(G, pi, P, L.length); break; }
      G.pend = P; break;
    }
    case 'demonShade': for (const o of T) {
      const open = G.bfs.map((b, i) => i).filter(i => G.bfs[i].ctrl === null && !unitsAt(G, i).length);
      if (open.length) moveUnitBy(G, pi, o, open[0], sn); else { o.grant.ganking = 1; log(G, `${nm(o)} gains Ganking this turn.`, pi); }
    } break;
    case 'stealTurn': for (const o of T) { if (!isUnit(o) || o.zone !== 'bf') continue; o.steal = { from: o.ctl, tn: G.tn }; o.ctl = pi; o.exh = false; log(G, `${G.names[pi]} takes control of ${nm(o)} and readies it until the end of the turn.`, pi); } break;
    case 'returnUid': { const o = G.O[op.uid]; if (o && o.zone === 'trash') { const q = G.P[o.own]; q.trash = q.trash.filter(u => u !== o.uid); o.zone = 'hand'; q.hand.push(o.uid); log(G, `${sn}: ${C(o).name} returns to ${G.names[o.own]}'s hand.`, pi); } break; }
    case 'handToDeck': {
      if (!p.hand.length) break;
      const P = { pi, kind: 'choice', label: `${sn}: put a card from your hand on your deck`, options: p.hand.flatMap(u => [`${C(G.O[u]).name} on top`, `${C(G.O[u]).name} on the bottom`]), what: 'handToDeck', op };
      if (G.bots[pi]) { let bi = 0; p.hand.forEach((u, j) => { if ((C(G.O[u]).e || 0) < (C(G.O[p.hand[bi]]).e || 0)) bi = j; }); resolveChoice(G, pi, P, bi * 2 + 1); break; }
      G.pend = P; break;
    }
    case 'dmgUids': for (const u of op.uids || []) { const o = G.O[u]; if (o && inPlay(o) && isUnit(o)) { const r = hurt(G, o, op.n, { sa: true, pi }); if (r) { hitBy(o, pi); log(G, `${sn} deals ${r} to ${nm(o)}.`, pi); } } } break;
    case 'readyUid': { const o = G.O[op.uid]; if (o && inPlay(o) && o.exh) { o.exh = false; readyHook(G, o); log(G, `${sn} readies ${nm(o)}.`, pi); } break; }
    case 'tfRune': {
      // Twisted Fate, Gambler: reveal the top rune of your rune deck, recycle it, then an effect by its domain
      if (!p.runeDeck.length) { log(G, `${sn}: the rune deck is empty.`, pi); break; }
      const rc = p.runeDeck.shift(); p.runeDeck.push(rc); const d = (CARDS[rc].dom || [])[0];
      log(G, `${sn} reveals a ${d || 'colourless'} rune and recycles it.`, pi);
      const H = { src: op.src, ctl: pi, here: op.here, via: op.via };
      if (d === 'Fury') G.q.splice(1, 0, Object.assign({ op: 'tfFury' }, H));
      else if (d === 'Mind') G.q.splice(1, 0, Object.assign({ op: 'draw', n: 1 }, H));
      else if (d === 'Order') G.q.splice(1, 0, Object.assign({ op: 'stun', t: { side: 'enemy', where: 'any', kinds: ['U'], n: 1 } }, H));
      break;
    }
    case 'tfFury': {
      const L = op.here >= 0 ? enemyUnitsAt(G, op.here, pi) : []; if (!L.length) break;
      const P = { pi, kind: 'choice', label: `${sn}: deal 2 to which enemy unit (1 to the others)?`, options: L.map(nm), what: 'tfFury', L: L.map(x => x.uid), op };
      if (G.bots[pi] || L.length === 1) { let bi = 0; L.forEach((x, j) => { if (might(G, x) > might(G, L[bi])) bi = j; }); resolveChoice(G, pi, P, bi); break; }
      G.pend = P; break;
    }
    case 'rivenB': {
      // Riven, Broken Blade: "choose one that hasn't been chosen this turn —[Buff] me. Spend my buff to [Stun] an enemy unit. Spend my buff to ready me."
      if (!src || !inPlay(src)) break;
      if (src.rbTn !== G.tn) { src.rbTn = G.tn; src.rbCh = []; }
      const M = [{ k: 0, label: 'Buff me' }, { k: 1, label: 'Spend my buff to stun an enemy unit', need: true }, { k: 2, label: 'Spend my buff to ready me', need: true }].filter(m => !src.rbCh.includes(m.k) && (!m.need || src.buff));
      if (!M.length) break;
      const P = { pi, kind: 'choice', label: `${sn}: choose one`, options: M.map(m => m.label), what: 'rivenB', M, op };
      if (G.bots[pi]) { resolveChoice(G, pi, P, M.findIndex(m => m.k === 2) >= 0 ? M.findIndex(m => m.k === 2) : 0); break; }
      G.pend = P; break;
    }
    case 'dblShield': for (const o of T) { const n = kwOf(G, o, 'shield') || 0; if (n) { o.grant.shield = (+o.grant.shield || 0) + n; log(G, `${sn} doubles ${nm(o)}'s Shield this turn (Shield ${kwOf(G, o, 'shield')}).`, pi); } } break;
    case 'kato': for (const o of T) {
      if (!src || !inPlay(src)) break;
      const kws = ['assault', 'shield', 'deflect', 'tank', 'ganking', 'backline'].filter(k => kwOf(G, src, k));
      for (const k of kws) o.grant[k] = STACK_KW.includes(k) ? (+o.grant[k] || 0) + kwOf(G, src, k) : 1;
      const m = might(G, src); o.tmp += m; log(G, `${sn}: ${nm(o)} gets +${m} might${kws.length ? ' and ' + kws.join(', ') : ''} this turn.`, pi);
    } break;
    case 'hweiAfter': {
      const d = G.O[G.lastDisc]; if (!d || d.own !== pi) break; const types = C(d).types || [C(d).type];
      if (types.includes('S')) G.q.splice(1, 0, { op: 'draw', n: 1, src: op.src, ctl: pi, here: -1, via: op.via });
      if (types.includes('G')) { let k = 0; for (const r of p.runes) if (r.exh && k < 2) { r.exh = false; k++; } log(G, `${sn} readies ${k} rune${k === 1 ? '' : 's'}.`, pi); }
      if (types.includes('U') && src && inPlay(src)) { src.tmp += 3; log(G, `${nm(src)} gets +3 might this turn.`, pi); }
      break;
    }
    case 'defKill': {
      // Atakhan: "When I attack, the defender must kill one of their units here."
      if (op.here < 0) break;
      for (const q of [...new Set(enemyUnitsAt(G, op.here, pi).map(x => x.ctl))]) G.q.splice(1, 0, { op: 'kill', t: { side: 'friend', where: 'here', kinds: ['U'], n: 1, forced: true }, src: null, ctl: q, here: op.here, via: op.via });
      break;
    }
    case 'giveAway': {
      // Glowstone: "Choose a player. They gain control of this and recall it."
      if (!src || !inPlay(src)) break; const k = seatsAfter(G, pi).find(q => isEnemy(G, q, pi)); if (k === undefined) break;
      src.ctl = k; relocate(G, src, 'base'); log(G, `${sn}: ${G.names[k]} gains control of it and recalls it.`, pi); break;
    }
    case 'killDfb': for (const o of T) { const m = might(G, o); die(G, o); if (m <= 3 && src && C(src).type === 'S') { src.dfbMay = true; } } break;
    case 'namiNext': p.namiTn = G.tn; log(G, `${sn}: the next unit ${G.names[pi]} plays this turn enters ready and is buffed.`, pi); break;
    case 'mainLater': (p.mainQ = p.mainQ || []).push({ ops: op.ops, src: op.src, here: op.here, via: op.via }); break;
    case 'mainAdd': p.mainAdd = (p.mainAdd || 0) + (op.n || 1); log(G, `${sn}: ${G.names[pi]} will add {A} at the start of their next Main Phase.`, pi); break;
    case 'challenge': {
      // Imposing Challenger: "you may move an enemy unit here with less Might than me to a different battlefield."
      if (!src || src.zone !== 'bf') break; const m = might(G, src);
      const L = enemyUnitsAt(G, src.bf, pi).filter(x => might(G, x) < m), D = G.bfs.map((b, i) => i).filter(i => i !== src.bf);
      if (!L.length || !D.length) break;
      const picks = []; for (const x of L.slice(0, 5)) for (const d of D) picks.push({ u: x.uid, d });
      const P = { pi, kind: 'choice', label: `${sn}: move an enemy unit away?`, options: picks.map(x => `Move ${nm(G.O[x.u])} to ${CARDS[G.bfs[x.d].c].name}`).concat(['Don\'t']), what: 'challenge', picks, op };
      if (G.bots[pi]) { resolveChoice(G, pi, P, 0); break; }
      G.pend = P; break;
    }
    case 'callBattle': {
      // Call to Battle: "choose an opponent. They move a unit they control to the same battlefield."
      const mv = G.O[(G.lastTg || [])[0]]; if (!mv || mv.zone !== 'bf') break; const bf = mv.bf;
      const k = seatsAfter(G, pi).find(q => isEnemy(G, q, pi) && all(G, x => inPlay(x) && isUnit(x) && x.ctl === q && !(x.zone === 'bf' && x.bf === bf)).length); if (k === undefined) break;
      const L = all(G, x => inPlay(x) && isUnit(x) && x.ctl === k && !(x.zone === 'bf' && x.bf === bf));
      const P = { pi: k, kind: 'choice', label: `${sn}: move one of your units to ${CARDS[G.bfs[bf].c].name}`, options: L.map(x => nm(x)), what: 'angler', L: L.map(x => x.uid), bf, op };
      if (G.bots[k]) { let bi = 0; L.forEach((x, j) => { if (might(G, x) > might(G, L[bi])) bi = j; }); resolveChoice(G, k, P, bi); break; }
      G.pend = P; break;
    }
    // ---- round 19 ----
    case 'dominus': for (const o of T) { const m = might(G, o); o.tmp += m; o.domTn = G.tn; log(G, `${sn}: ${nm(o)}'s Might doubles to ${might(G, o)} and it gains "{A}{A}: Ready me" this turn.`, pi); } break;
    case 'fluftAttach': { // Forge of the Fluft: attach an Equipment you control to a unit you control
      const eq = all(G, x => inPlay(x) && x.ctl === pi && isEquip(x)), us = all(G, x => inPlay(x) && isUnit(x) && x.ctl === pi);
      if (!eq.length || !us.length) { log(G, `${sn}: nothing to attach.`, pi); break; }
      const P = { pi, kind: 'choice', label: `${sn}: attach which Equipment?`, options: eq.map(nm), what: 'fluftA', L: eq.map(x => x.uid), U: us.map(x => x.uid), op };
      if (G.bots[pi]) { resolveChoice(G, pi, P, 0); break; }
      G.pend = P; break;
    }
    case 'repNext': p.repNext = G.tn; log(G, `${sn}: ${G.names[pi]}'s next spell this turn has Repeat equal to its cost.`, pi); break;
    case 'caress': p.caressTn = G.tn; log(G, `${sn}: ${G.names[pi]}'s next unit this turn can go to any battlefield and is buffed.`, pi); break;
    case 'felineName': { // Fallen Feline: name a spell
      if (!src) break; const cnt = {};
      for (const x of Object.values(G.O)) if (isEnemy(G, x.own, pi) && C(x).type === 'S') cnt[C(x).name] = (cnt[C(x).name] || 0) + 1;
      const L = Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a] || (CARDS[findCard(b)].e || 0) - (CARDS[findCard(a)].e || 0)).slice(0, 12);
      if (!L.length) { log(G, `${sn}: opponents have no spells to name.`, pi); break; }
      const P = { pi, kind: 'choice', label: `${sn}: name a spell`, options: L, what: 'felineName', L, op };
      if (G.bots[pi] || L.length === 1) { resolveChoice(G, pi, P, 0); break; }
      G.pend = P; break;
    }
    case 'kennenFlow': { // Kennen: give a spell in your trash [Flow] equal to its cost this turn
      const L = p.trash.filter(u => C(G.O[u]).type === 'S'); if (!L.length) break;
      const P = { pi, kind: 'choice', label: `${sn}: give which spell in your trash Flow this turn?`, options: L.map(u => C(G.O[u]).name), what: 'kennenFlow', L, op };
      if (G.bots[pi] || L.length === 1) { let bi = 0; L.forEach((u, j) => { if ((C(G.O[u]).e || 0) > (C(G.O[L[bi]]).e || 0)) bi = j; }); resolveChoice(G, pi, P, bi); break; }
      G.pend = P; break;
    }
    case 'scope': { // Scrutinizing Scope: an opponent guesses a card type
      const q = seatsAfter(G, pi).find(k => isEnemy(G, k, pi)); if (q === undefined || !p.deck.length) break;
      const types = [['U', 'Unit'], ['S', 'Spell'], ['G', 'Gear']];
      const P = { pi: q, kind: 'choice', label: `${sn}: guess the type of ${G.names[pi]}'s top card`, options: types.map(t => t[1]), what: 'scope', types, owner: pi, op };
      if (G.bots[q]) { const cnt = { U: 0, S: 0, G: 0 }; for (const u of p.deck) cnt[C(G.O[u]).type] = (cnt[C(G.O[u]).type] || 0) + 1; let bi = 0; types.forEach((t, j) => { if ((cnt[t[0]] || 0) > (cnt[types[bi][0]] || 0)) bi = j; }); resolveChoice(G, q, P, bi); break; }
      G.pend = P; break;
    }
    // ---- round 20 ----
    case 'banTop': { // Akali, Brash; Runeblade Anvil: banish the top card, playable until your next Ending Phase
      if (!p.deck.length) { log(G, `${sn}: ${G.names[pi]}'s Main Deck is empty.`, pi); break; }
      const u = p.deck.shift(), b = G.O[u]; b.zone = 'banish'; (p.banish = p.banish || []).push(u); b.bpPi = pi;
      log(G, `${sn} banishes ${C(b).name} from the top of ${G.names[pi] === 'You' ? 'your' : G.names[pi] + "'s"} Main Deck. It can be played until ${G.names[pi] === 'You' ? 'your' : 'their'} next Ending Phase.`, pi);
      break;
    }
    case 'relic': { // Forgotten Relic: Burn 1, and a burned unit gives a friendly unit its Might
      if (!p.deck.length) { log(G, `${sn}: ${G.names[pi]}'s Main Deck is empty.`, pi); break; }
      const u = p.deck.shift(), b = G.O[u]; b.zone = 'trash'; p.trash.push(u);
      log(G, `${sn}: ${G.names[pi]} burns ${C(b).name}.`, pi);
      const m = C(b).type === 'U' ? (C(b).m || 0) : 0; if (m <= 0) break;
      const us = all(G, x => inPlay(x) && isUnit(x) && !x.fd && x.ctl === pi).sort((x, y) => (y.zone === 'bf' ? 1 : 0) - (x.zone === 'bf' ? 1 : 0) || might(G, y) - might(G, x)).slice(0, 8);
      if (!us.length) break;
      const P = { pi, kind: 'choice', label: `${sn}: give a friendly unit +${m} might this turn`, options: us.map(x => `${nm(x)} (${x.zone === 'bf' ? CARDS[G.bfs[x.bf].c].name : 'base'})`), what: 'relic', L: us.map(x => x.uid), n: m, sn };
      if (G.bots[pi] || us.length === 1) resolveChoice(G, pi, P, 0); else G.pend = P; break;
    }
    case 'veiled': { // Veiled Temple: ready a friendly gear, and maybe detach it
      const gs = all(G, x => inPlay(x) && !x.fd && x.ctl === pi && C(x).type === 'G' && x.exh).slice(0, 8);
      if (!gs.length) { log(G, `${sn}: no exhausted gear to ready.`, pi); break; }
      const P = { pi, kind: 'choice', label: `${sn}: ready a friendly gear?`, options: gs.map(x => `Ready ${nm(x)}`).concat(['Don\'t ready']), what: 'veiled', L: gs.map(x => x.uid), sn };
      if (G.bots[pi]) resolveChoice(G, pi, P, 0); else G.pend = P; break;
    }
    case 'kharox': { // Kharox: an opponent burns 3, then play a unit from their trash for free
      const foes = seatsAfter(G, pi).filter(k => isEnemy(G, k, pi)); if (!foes.length) break;
      if (foes.length > 1 && !G.bots[pi]) { G.pend = { pi, kind: 'choice', label: `${sn}: choose an opponent to burn 3`, options: foes.map(k => G.names[k]), what: 'kharoxQ', L: foes, sn }; break; }
      kharoxBurn(G, pi, foes[0], sn); break;
    }
    case 'dame': { // Dame the Despoiler: rise to the Might of a unit here, then +1
      if (!src || !inPlay(src) || src.zone !== 'bf') break;
      const t = all(G, x => inPlay(x) && isUnit(x) && !x.fd && x.uid !== src.uid && x.zone === 'bf' && x.bf === src.bf).sort((x, y) => might(G, y) - might(G, x))[0];
      const gain = 1 + (t && might(G, t) > might(G, src) ? might(G, t) - might(G, src) : 0);
      src.tmp += gain; log(G, `${sn}: ${nm(src)} rises to ${might(G, src)} might this turn${t ? ` (${nm(t)}'s Might plus 1)` : ''}.`, pi); break;
    }
    case 'pursuit': { // Relentless Pursuit: attach an Equipment to the moved unit; it may go home after it conquers
      const u = T[0]; if (!u || !inPlay(u) || !isUnit(u)) break;
      u.rpTn = G.tn; log(G, `${sn}: this turn ${nm(u)} may move to base when it conquers.`, pi);
      const eqs = all(G, x => inPlay(x) && isEquip(x) && x.ctl === u.ctl && x.att !== u.uid).slice(0, 8);
      if (!eqs.length || G.bots[pi]) break;
      G.pend = { pi, kind: 'choice', label: `${sn}: attach an Equipment to ${nm(u)}?`, options: eqs.map(x => `Attach ${nm(x)}`).concat(['Don\'t attach']), what: 'pursuitE', L: eqs.map(x => x.uid), uid: u.uid, sn };
      break;
    }
    // ---- round 21 ----
    case 'conscript': for (const o of T) { // Conscription: take control of it, exhaust it, and recall it
      if (!inPlay(o) || !isUnit(o)) continue;
      o.ctl = pi; o.steal = undefined; relocate(G, o, 'base'); o.exh = true; log(G, `${sn}: ${G.names[pi]} takes control of ${nm(o)}, exhausts it and recalls it.`, pi);
    } break;
    case 'heedless': { // Heedless Resurrection: a unit from your trash that costs no more than the killed unit
      const k = src && src.costKill; if (!k) { log(G, `${sn}: no unit was killed for it.`, pi); break; }
      G.q.unshift({ op: 'freePlay', from: 'trash', kind: 'U', maxE: k.e, maxP: k.p, free: 'all', src: op.src, ctl: pi, here: -1, via: op.via }); break;
    }
    case 'sarcBan': { // Cursed Sarcophagus: banish all units from your trash
      const us = p.trash.filter(u => C(G.O[u]).type === 'U' && !G.O[u].tok);
      for (const u of us) { const x = G.O[u]; banishCard(G, x, 'with Cursed Sarcophagus'); x.sarc = op.src; }
      log(G, `${sn} banishes ${us.length} unit${us.length === 1 ? '' : 's'} from ${G.names[pi] === 'You' ? 'your' : G.names[pi] + "'s"} trash.`, pi); break;
    }
    case 'sarcPlay': { // Cursed Sarcophagus: {T}: play a unit banished with this, paying its costs
      const us = (p.banish || []).filter(u => G.O[u].sarc === op.src && G.O[u].zone === 'banish' && planPay(G, pi, playCost(G, pi, G.O[u]))).sort((x, y) => (C(G.O[y]).e || 0) - (C(G.O[x]).e || 0)).slice(0, 8);
      if (!us.length) { log(G, `${sn}: no unit banished with it that ${G.names[pi]} can pay for.`, pi); break; }
      const P = { pi, kind: 'choice', label: `${sn}: play a unit banished with it (you pay its cost)`, options: us.map(u => `Play ${C(G.O[u]).name}`).concat(['Don\'t play']), what: 'sarcPlay', L: us };
      if (G.bots[pi]) resolveChoice(G, pi, P, 0); else G.pend = P; break;
    }
    // ---- round 18 ----
    case 'udyr': { // Udyr, Wildman: one mode he hasn't chosen this turn
      if (!src) break; if (src.udyrTn !== G.tn) { src.udyrTn = G.tn; src.udyrSet = []; }
      const M = [{ label: 'Deal 2 to a unit at a battlefield', ops: [{ op: 'dmg', n: 2, t: { side: 'any', kinds: ['U'], where: 'bf', n: 1 } }] }, { label: 'Stun a unit at a battlefield', ops: [{ op: 'stun', t: { side: 'any', kinds: ['U'], where: 'bf', n: 1 } }] }, { label: 'Ready me', ops: [{ op: 'ready', t: { self: true } }] }, { label: 'Give me Ganking this turn', ops: [{ op: 'grant', k: 'ganking', n: true, t: { self: true } }] }];
      const left = [0, 1, 2, 3].filter(i => !src.udyrSet.includes(i)); if (!left.length) { log(G, `${sn}: every choice is used this turn.`, pi); break; }
      G.q.splice(1, 0, { op: 'modal', pick: 1, modes: left.map(i => ({ label: M[i].label, ops: [{ op: 'udyrMark', i }].concat(M[i].ops) })), src: op.src, ctl: pi, here: op.here, via: op.via });
      break;
    }
    case 'udyrMark': if (src) (src.udyrSet = src.udyrSet || []).push(op.i); break;
    case 'gustMonk': { // banish a card from any trash to give a unit [Assault 2] this turn
      const L = []; G.P.forEach((q, qi) => q.trash.forEach(u => L.push({ u, qi })));
      if (!L.length) { log(G, `${sn}: no trash has a card to banish.`, pi); break; }
      const P = { pi, kind: 'choice', label: `${sn}: banish which card from a trash?`, options: L.map(x => `${C(G.O[x.u]).name} (${G.names[x.qi]})`), what: 'gustMonk', L: L.map(x => x.u), op };
      if (G.bots[pi] || L.length === 1) { let bi = 0; L.forEach((x, j) => { const s = (isEnemy(G, x.qi, pi) ? 100 : 0) + (C(G.O[x.u]).e || 0), sb = (isEnemy(G, L[bi].qi, pi) ? 100 : 0) + (C(G.O[L[bi].u]).e || 0); if (s > sb) bi = j; }); resolveChoice(G, pi, P, bi); break; }
      G.pend = P; break;
    }
    case 'forgeSpirit': if (src && inPlay(src) && G.lastBounceE) { src.tmp += G.lastBounceE; log(G, `${sn} gets +${G.lastBounceE} might this turn.`, pi); } break;
    case 'prefect': {
      const g = G.O[op.uid];
      for (const x of [src, g]) if (x && inPlay(x)) { log(G, `Ravenbloom Prefect banishes ${nm(x)}.`, pi); leftBoard(G, x, x.ctl); trashObj(G, x); if (!x.tok) banishCard(G, x); }
      break;
    }
    case 'maduli': { // move me to an occupied enemy battlefield if my Might is greater than the total Might of enemy units there
      if (!src || !inPlay(src)) break;
      const L = G.bfs.map((b, i) => i).filter(i => !(src.zone === 'bf' && src.bf === i) && enemyUnitsAt(G, i, pi).length && might(G, src) > enemyUnitsAt(G, i, pi).reduce((a, x) => a + might(G, x), 0));
      if (!L.length) { log(G, `${sn}: no enemy battlefield is weak enough.`, pi); break; }
      if (G.bots[pi] || L.length === 1) { moveUnitBy(G, pi, src, L[0], sn); break; }
      G.pend = { pi, kind: 'choice', label: `${sn}: move to which battlefield?`, options: L.map(i => CARDS[G.bfs[i].c].name), what: 'maduli', L, op }; break;
    }
    case 'listTag': { // The List: name a tag
      if (!src) break; const cnt = {};
      for (const x of Object.values(G.O)) if (isEnemy(G, x.own, pi)) for (const t of C(x).tags || []) cnt[t] = (cnt[t] || 0) + 1;
      const L = Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a]).slice(0, 10); if (!L.length) { log(G, `${sn}: opponents have no tags to name.`, pi); break; }
      const P = { pi, kind: 'choice', label: `${sn}: name a tag`, options: L, what: 'listTag', L, op };
      if (G.bots[pi] || L.length === 1) { resolveChoice(G, pi, P, 0); break; }
      G.pend = P; break;
    }
    case 'listHit': if (src && src.listTag) G.q.splice(1, 0, { op: 'might', n: -2, t: { side: 'any', kinds: ['U'], where: 'any', n: 1, tag: src.listTag }, src: op.src, ctl: pi, here: op.here, via: op.via }); else log(G, `${sn}: no tag was named.`, pi); break;
    case 'ivernTag': {
      if (!src) break; const L = ['Bird', 'Cat', 'Dog', 'Poro'];
      const have = new Set(); for (const x of all(G, y => inPlay(y) && isUnit(y) && y.ctl === pi && y.uid !== src.uid)) { for (const t of C(x).tags || []) have.add(t); if (x.xtag) have.add(x.xtag); }
      const P = { pi, kind: 'choice', label: `${sn}: choose a tag for him`, options: L, what: 'ivernTag', L, op };
      if (G.bots[pi]) { resolveChoice(G, pi, P, Math.max(0, L.findIndex(t => !have.has(t)))); break; }
      G.pend = P; break;
    }
    case 'ivernScore': {
      const have = new Set(); for (const x of all(G, y => inPlay(y) && isUnit(y) && y.ctl === pi)) { for (const t of C(x).tags || []) have.add(t); if (x.xtag) have.add(x.xtag); }
      if (['Bird', 'Cat', 'Dog', 'Poro'].every(t => have.has(t))) { log(G, `${sn}: your units are a Bird, a Cat, a Dog and a Poro.`, pi); addPoints(G, pi, 1, 'Ivern'); }
      break;
    }
    case 'disposal': { // Disposal Order: choose up to 3 cards from opponents' trashes; their owners recycle them
      const L = []; G.P.forEach((q, qi) => { if (isEnemy(G, qi, pi)) q.trash.forEach(u => L.push(u)); });
      if (!L.length || !(op.left > 0)) break;
      if (G.bots[pi]) { for (const u of L.sort((a, b) => (C(G.O[b]).e || 0) - (C(G.O[a]).e || 0)).slice(0, op.left)) recycleTrash(G, u, sn); break; }
      G.pend = { pi, kind: 'choice', label: `${sn}: recycle a card from an opponent's trash (${op.left} left)`, options: L.map(u => `${C(G.O[u]).name} (${G.names[G.O[u].own]})`).concat(['Done']), what: 'disposal', L, op }; break;
    }
    case 'smoke': { // Smoke and Mirrors
      if (T.length < 2) break; const [a, b] = T, la = a.zone === 'bf' ? a.bf : 'base', lb = b.zone === 'bf' ? b.bf : 'base';
      if (String(la) === String(lb)) { log(G, `${sn}: they're at the same location.`, pi); break; }
      if (![a, b].some(x => x.temp || kwOf(G, x, 'temporary'))) { log(G, `${sn}: neither has Temporary, so they don't move.`, pi); break; }
      moveUnitBy(G, pi, a, lb, sn); moveUnitBy(G, pi, b, la, sn); break;
    }
    case 'convert': { // Hextech Anomaly ({A} into Energy), Ancient Henge (Energy into {A})
      const cost = n => op.to === 'e' ? { e: 0, reqs: [{ doms: DOMAINS, n }] } : { e: n, reqs: [] };
      let mx = 0; while (mx < 12 && planPay(G, pi, cost(mx + 1))) mx++;
      if (!mx) { log(G, `${sn}: nothing to pay.`, pi); break; }
      const P = { pi, kind: 'choice', label: `${sn}: how much ${op.to === 'e' ? '{A}' : 'Energy'} to pay?`, options: Array.from({ length: mx }, (v, i) => String(i + 1)), what: 'convert', op };
      if (G.bots[pi] || mx === 1) { resolveChoice(G, pi, P, mx - 1); break; }
      G.pend = P; break;
    }
    case 'empTmp': for (const o of T) if (!o.emp) { empower(G, o, pi); if (o.emp) o.empRev = { tn: G.tn, to: false }; } break;
    case 'disempTmp': for (const o of T) if (o.emp) { o.emp = false; o.empRev = { tn: G.tn, to: true }; log(G, `${sn}: ${nm(o)} is disempowered until end of turn.`, pi); } break;
    case 'profiteer': { // disempower something you control to empower a legend, unit or gear
      const A = all(G, x => (inPlay(x) || x.zone === 'legend') && x.ctl === pi && x.emp && x.uid !== op.src);
      const B = all(G, x => (inPlay(x) || x.zone === 'legend') && x.ctl === pi && !x.emp && (isUnit(x) || C(x).type === 'G' || C(x).type === 'L'));
      if (!A.length || !B.length) break;
      const P = { pi, kind: 'choice', label: `${sn}: disempower which card? (or skip)`, options: A.map(nm).concat(['Skip']), what: 'profA', L: A.map(x => x.uid), B: B.map(x => x.uid), op };
      if (G.bots[pi]) break; // bots keep what they have
      G.pend = P; break;
    }
    case 'hideoutAcc': p.accelTn = G.tn; log(G, `${sn}: the next unit ${G.names[pi]} plays this turn has Accelerate.`, pi); break;
    case 'bottled': {
      // Bottled Constellation: "you may kill 3 other friendly units and/or gear to score 1 point."
      const L = all(G, x => inPlay(x) && x.ctl === pi && x.uid !== op.src && (isUnit(x) || C(x).type === 'G'));
      if (L.length < 3) break;
      if (G.bots[pi]) { if (L.filter(x => x.tok).length < 3 && teamScore(G, pi) + 1 < G.target) break; }
      G.q.splice(1, 0, { op: 'mayDo', label: 'kill 3 other friendly units and/or gear to score 1 point?', yes: 'Kill 3 and score', ops: [{ op: 'kill', t: { side: 'friend', where: 'any', kinds: ['U', 'G'], n: 3, notSelf: true } }, { op: 'score', n: 1 }], src: op.src, ctl: pi, here: -1, via: op.via });
      break;
    }
    case 'reksai': {
      // Rek'Sai: "reveal the top 2 cards of your Main Deck. You may banish one, then play it. [If it is a unit, you may play it here.] Recycle the rest."
      const top = p.deck.slice(0, 2); if (!top.length) break;
      log(G, `${sn}: ${G.names[pi]} reveals ${top.map(u => C(G.O[u]).name).join(' and ')}.`, pi); seenTop(G, top);
      const here = op.atk && src && inPlay(src) && src.zone === 'bf' ? src.bf : -1;
      const opts = [], picks = [];
      for (const u of top) { const b = G.O[u], c = C(b);
        if (c.type === 'S') { if (planPay(G, pi, playCost(G, pi, b, false, false, false, false))) { opts.push(`Banish ${c.name} and cast it`); picks.push({ u, dest: 'spell' }); } continue; }
        if (c.type !== 'U' && c.type !== 'G') continue;
        const dests = c.type === 'U' && here >= 0 ? [here, 'base'] : ['base'];
        for (const d of dests) for (const ac of c.type === 'U' && hasSt(G, pi, 'breacher') ? [false, true] : [false]) {
          const cost = playCost(G, pi, b, ac, false, false, false);
          if (!planPay(G, pi, cost)) continue;
          opts.push(`Banish ${c.name} and play it ${d === 'base' ? 'to base' : 'here'}${ac ? ', accelerated' : ''}`); picks.push({ u, dest: d, accel: ac });
        }
      }
      opts.push('Play neither'); picks.push(null);
      G.pend = { pi, kind: 'choice', label: `${sn}: banish one of the revealed cards and play it?`, options: opts, what: 'reksai', picks, top, op };
      if (G.bots[pi] || opts.length === 1) { const P = G.pend; G.pend = null; resolveChoice(G, pi, P, picks.findIndex(x => x && x.dest !== 'spell') >= 0 ? picks.findIndex(x => x && x.dest !== 'spell') : opts.length - 1); }
      break;
    }
  }
}
/* round 14: play any card (unit, gear or spell) from anywhere without paying its Energy cost (free 'all': no cost at all,
   'cut5': {5} less). Spells go on the chain like a normal cast, and their targets are chosen as they resolve. */
function freePayable(G, pi, o, free) {
  const c = C(o);
  if (free === 'all') return true;
  const cm = /^cut(\d+)$/.exec(free || ''); // 'cut5' (Reinforce, Wild Claw), 'cut2' (Void Rush)
  if (cm) { const k = playCost(G, pi, o, false, false, false, false); return !!planPay(G, pi, { e: Math.max(0, (k.e || 0) - +cm[1]), reqs: k.reqs }); }
  return !!planPay(G, pi, { e: 0, reqs: costReqs(c) });
}
function castFree(G, pi, u, opt) {
  opt = opt || {};
  const o = G.O[u], c = C(o), q = G.P[o.own];
  let free = opt.free;
  const cm = /^cut(\d+)$/.exec(free || '');
  if (cm) {
    const k = playCost(G, pi, o, false, false, false, false), plan = planPay(G, pi, { e: Math.max(0, (k.e || 0) - +cm[1]), reqs: k.reqs });
    if (!plan) { log(G, `${G.names[pi]} can't pay for ${c.name}.`, pi); return false; }
    const paid = doPay(G, pi, plan); if (paid) log(G, `${G.names[pi]} pays ${paid} for ${c.name} ({${cm[1]}} less).`, pi);
    free = 'all';
  }
  if (c.type !== 'S') { G.P[pi].played++; freePut(G, pi, u, { free: free === 'all' ? 'all' : undefined, dest: opt.dest, watch: true }); return true; }
  if (free !== 'all') { const plan = planPay(G, pi, { e: 0, reqs: costReqs(c) }); if (!plan) { log(G, `${G.names[pi]} can't pay the Power for ${c.name}.`, pi); return false; } doPay(G, pi, plan); }
  const fromHand = o.zone === 'hand';
  for (const k of ['hand', 'trash', 'banish', 'deck']) { const a = q[k] || [], j = a.indexOf(u); if (j >= 0) a.splice(j, 1); }
  if (!fromHand) notHandPlayed(G, pi);
  resetObj(o); o.zone = 'chain'; o.ctl = pi; o.fromHand = fromHand; o.flowed = false; o.jhin = false; o.tomeB = 0;
  if (opt.after === 'recycle') o.recMe = true;
  if (opt.after === 'banish') o.banMe = true;
  G.P[pi].played++;
  G.plays = G.plays || []; G.plays.push({ id: (G.playN = (G.playN || 0) + 1), c: o.c, pi, tn: G.tn }); if (G.plays.length > 24) G.plays.shift();
  G.chain.push({ uid: u, ctl: pi, here: -1 }); castPickQ(G);
  log(G, `${G.names[pi]} casts ${c.name} ${free === 'all' ? 'for free' : 'without paying its Energy cost'}.`, pi);
  if (!G.resolving) { if (!G.chainStart && G.chainStart !== 0) G.chainStart = pi; G.prio = { pi: nextSeat(G, pi), top: pi, passes: 0 }; }
  return true;
}
/* copy a card's ops, telling 'playThis' which card it means (Flame Chompers) */
function withUid(ops, u) { return JSON.parse(JSON.stringify(ops), (k, v) => (v && typeof v === 'object' && v.op === 'playThis' ? Object.assign(v, { uid: u }) : v)); }
/* put a unit or gear into play from hand, trash or the banished pile without paying Energy (op.free 'all': no cost at all) */
/* Kennen, Heart of the Tempest: "When you play a card from anywhere other than your hand, empower me." */
function notHandPlayed(G, pi) { for (const x of friendlySrcs(G, pi)) if (!x.emp && C(x).fx.statics.some(s => s.k === 'notHandEmp')) empower(G, x, pi); }
/* round 20: Kharox ("choose an opponent. They [Burn 3]. Then you may do this: Choose a unit in their trash and play it, ignoring its cost.") */
function kharoxBurn(G, pi, q, sn) {
  const qq = G.P[q]; if (!qq) return; const k = Math.min(3, qq.deck.length);
  for (let j = 0; j < k; j++) { const u = qq.deck.shift(); G.O[u].zone = 'trash'; qq.trash.push(u); }
  log(G, `${sn}: ${G.names[q]} burns ${k} card${k === 1 ? '' : 's'}.`, pi);
  const us = qq.trash.filter(u => C(G.O[u]).type === 'U' && !G.O[u].tok).sort((x, y) => (C(G.O[y]).e || 0) - (C(G.O[x]).e || 0)).slice(0, 8);
  if (!us.length) return;
  const P = { pi, kind: 'choice', label: `${sn}: play a unit from ${G.names[q]}'s trash for free?`, options: us.map(u => `Play ${C(G.O[u]).name}`).concat(['Don\'t play']), what: 'kharox', L: us };
  if (G.bots[pi]) resolveChoice(G, pi, P, 0); else G.pend = P;
}
function freePut(G, pi, u, op) {
  const p = G.P[pi], o = G.O[u], c = C(o);
  const fromHand = o.zone === 'hand';
  if (!fromHand) notHandPlayed(G, pi);
  if (op.free !== 'all') { const plan = planPay(G, pi, { e: op.free === 'full' ? (c.e || 0) : 0, reqs: costReqs(c) }); if (!plan) { log(G, `${G.names[pi]} can't pay ${op.free === 'full' ? '' : 'the Power '}for ${c.name}.`, pi); return; } doPay(G, pi, plan); }
  for (const k of ['hand', 'trash', 'banish', 'deck']) { const a = G.P[o.own][k] || [], j = a.indexOf(u); if (j >= 0) a.splice(j, 1); }
  resetObj(o); o.zone = 'base'; o.bf = -1; o.ctl = pi;
  if (isEquip(o)) p.equipmentPlayTn = G.tn;
  if (op.dest !== undefined && op.dest !== 'base' && op.dest >= 0) { o.zone = 'bf'; o.bf = +op.dest; } // round 10: Thrill of the Hunt, Temporal Breach
  if (c.type === 'U') o.exh = !(selfEntersReady(G, pi, o)); else o.exh = !!c.fx.entersExh;
  G.plays = G.plays || []; G.plays.push({ id: (G.playN = (G.playN || 0) + 1), c: o.c, pi, tn: G.tn }); if (G.plays.length > 24) G.plays.shift();
  log(G, `${G.names[pi]} plays ${c.name} to ${o.zone === 'bf' ? CARDS[G.bfs[o.bf].c].name : 'base'}${op.free === 'all' ? ' for free' : op.free === 'full' ? '' : ' without paying Energy'}.`, pi);
  // Rek'Sai, Breacher: units played from anywhere but a hand have [Accelerate]
  if (!fromHand && c.type === 'U' && o.exh && hasSt(G, pi, 'breacher')) { const ac = accelCost(G, pi, c); G.q.unshift({ op: 'mayPay', cost: { e: ac.e, p: c.dom.length ? { [c.dom[0]]: 1 } : {}, any: c.dom.length ? 0 : 1 }, ops: [{ op: 'readyIt', uid: o.uid }], src: o.uid, ctl: pi, here: -1, label: `Accelerate ${c.name} (Rek'Sai)?` }); }
  if (c.fx.play && !c.fx.legion) queueOps(G, c.fx.play, o, pi);
  manualNote(G, o, 'play');
  playedTag(G, pi, o);
  if (op.watch && c.type === 'U') unitPlayedWatch(G, pi, o);
}
/* Rek'Sai: play a revealed and banished unit or gear, paying its cost */
function playRevealed(G, pi, o, dest, accel) {
  const p = G.P[pi], c = C(o), plan = planPay(G, pi, playCost(G, pi, o, accel, false, false, false));
  if (!plan) { log(G, `${G.names[pi]} can't pay for ${c.name}, so it stays banished.`, pi); return; }
  const paid = doPay(G, pi, plan);
  p.banish.splice(p.banish.indexOf(o.uid), 1); resetObj(o);
  o.zone = dest === 'base' ? 'base' : 'bf'; o.bf = dest === 'base' ? -1 : +dest; o.ctl = pi;
  o.exh = c.type === 'U' ? !(accel || selfEntersReady(G, pi, o)) : !!c.fx.entersExh;
  p.played++; notHandPlayed(G, pi); playedHooks(G, pi, o, dest);
  G.plays = G.plays || []; G.plays.push({ id: (G.playN = (G.playN || 0) + 1), c: o.c, pi, tn: G.tn }); if (G.plays.length > 24) G.plays.shift();
  log(G, `${G.names[pi]} plays ${c.name}${accel ? ' (accelerated)' : ''} to ${o.zone === 'base' ? 'base' : CARDS[G.bfs[o.bf].c].name}${paid ? ` (${paid})` : ''}.`, pi);
  playWatch(G, pi, o, false);
  if (c.fx.play && !c.fx.legion) queueOps(G, c.fx.play, o, pi);
  manualNote(G, o, 'play');
  playedTag(G, pi, o);
  if (c.type === 'U') unitPlayedWatch(G, pi, o); else bigPlayWatch(G, pi, o, 'gear');
}
function bounceObj(G, o) { log(G, `${nm(o)} returns to hand.`, o.ctl); const own = o.own; G.lastBounceM = isUnit(o) ? might(G, o) : 0; G.lastBounceE = C(o).e || 0;
  // Ripper's Bay: "that player may pay {1} to channel 1 rune exhausted"
  if (o.zone === 'bf' && !o.tok && isUnit(o) && bfStat(G, o.bf, 'ripperBay').length) G.q.push({ op: 'mayPay', cost: { e: 1, p: {}, any: 0 }, ops: [{ op: 'channel', n: 1, exh: true }], src: null, ctl: own, here: o.bf, via: "Ripper's Bay" }); const tok = o.tok; leftBoard(G, o, o.ctl); trashObj(G, o); if (!tok) { const pp = G.P[own]; pp.trash.splice(pp.trash.indexOf(o.uid), 1); o.zone = 'hand'; pp.hand.push(o.uid); } }
function addWords(k) { const w = []; if (k.e) w.push(`${k.e} energy`); for (const d in k.p || {}) if (k.p[d]) w.push(`${k.p[d]} ${d} power`); if (k.any) w.push(`${k.any} power of any domain`); return w.join(' and ') || 'nothing'; }
function costText(k) { return (k.e ? `{${k.e}}` : '') + Object.entries(k.p || {}).map(([d, n]) => `{${d}}`.repeat(n)).join('') + '{A}'.repeat(k.any || 0) || '{0}'; }
const HP_ACT = { recycle: 'recycle', discard: 'make them discard', banishHold: 'banish until they hold', discardDraw: 'make them discard (they draw 1)', playStun: 'have them play it stunned' };
function hpOk(G, P, u) {
  const c = C(G.O[u]), f = P.filter || '';
  if (f === 'nonUnit') return c.type !== 'U';
  if (f === 'unit') return c.type === 'U';
  if (f.startsWith('dom:')) return (c.dom || []).includes(f.slice(4));
  return true;
}
function rememberRevealedHand(G, pi, opp) {
  const shown = G.P[pi].revealedHands ||= {};
  shown[opp] = Object.fromEntries(G.P[opp].hand.map(uid => [uid, G.O[uid].c]));
}
function startHandPick(G, pi, opp, op, sn) {
  const hand = G.P[opp].hand.slice();
  rememberRevealedHand(G, pi, opp);
  log(G, `${G.names[opp]} reveals their hand to ${G.names[pi]}${hand.length ? ` (${hand.length} card${hand.length > 1 ? 's' : ''})` : ' (it\'s empty)'}.`, pi);
  const P = { pi, kind: 'handpick', opp, cards: hand, act: op.act, filter: op.filter || '', may: !!op.may, xp: op.xp || 0, n: op.n || 0, src: op.src, here: op.here, from: sn };
  P.ok = hand.filter(u => hpOk(G, P, u));
  if (op.xp && G.P[pi].xp < op.xp) { log(G, `${sn}: ${G.names[pi]} doesn't have ${op.xp} XP to pay, so nothing more happens.`, pi); P.ok = []; }
  const what = op.filter === 'nonUnit' ? 'a non-unit card' : op.filter === 'unit' ? 'a unit' : (op.filter || '').startsWith('dom:') ? `a ${op.filter.slice(4)} card` : 'a card';
  P.label = `${sn}: ${G.names[opp] === 'You' ? 'your' : G.names[opp] + "'s"} hand. ${op.xp ? `You may pay ${op.xp} XP to choose ${what}` : `Choose ${what}`} to ${HP_ACT[op.act] || op.act}`;
  if (!P.ok.length) { if (hand.length && !(op.xp && G.P[pi].xp < op.xp)) log(G, `${sn}: there's no ${what.replace(/^an? /, '')} in it to choose.`, pi); if (!G.bots[pi] && hand.length) { P.none = true; G.pend = P; } return; }
  G.pend = P;
  if (G.bots[pi]) { G.pend = null; resolveHandPick(G, pi, P, botHandPick(G, pi, P)); }
}
function botHandPick(G, pi, P) {
  if (!P.ok.length) return null;
  if (P.act === 'playStun') return P.ok.slice().sort((a, b) => (C(G.O[a]).m || 0) - (C(G.O[b]).m || 0))[0];
  return P.ok.slice().sort((a, b) => ((C(G.O[b]).e || 0) + (C(G.O[b]).p || 0)) - ((C(G.O[a]).e || 0) + (C(G.O[a]).p || 0)))[0];
}
function resolveHandPick(G, pi, P, u) {
  const opp = P.opp, q = G.P[opp], sn = P.from || 'Effect';
  if (u === null || u === undefined || !q.hand.includes(u) || !P.ok.includes(u)) { if (P.ok.length && P.may) log(G, `${G.names[pi]} chooses nothing from ${G.names[opp]}'s hand.`, pi); return; }
  const o = G.O[u], c = C(o);
  if (P.act === 'recycle') { q.hand.splice(q.hand.indexOf(u), 1); resetObj(o); o.zone = 'deck'; q.deck.push(u); log(G, `${sn}: ${G.names[pi]} chooses ${c.name}, and ${G.names[opp]} recycles it.`, pi); }
  else if (P.act === 'discard') { log(G, `${sn}: ${G.names[pi]} chooses ${c.name}.`, pi); discardCard(G, opp, u); }
  else if (P.act === 'discardDraw') {
    G.P[pi].xp -= P.xp; log(G, `${sn}: ${G.names[pi]} pays ${P.xp} XP and chooses ${c.name}.`, pi);
    discardCard(G, opp, u); draw(G, opp, P.n || 1);
  } else if (P.act === 'banishHold') {
    q.hand.splice(q.hand.indexOf(u), 1); resetObj(o); o.zone = 'banish'; (q.banish = q.banish || []).push(u);
    (G.banHold = G.banHold || []).push({ uid: u, own: opp });
    log(G, `${sn}: ${G.names[pi]} banishes ${c.name} from ${G.names[opp]}'s hand. It returns when they hold.`, pi);
  } else if (P.act === 'playStun') {
    log(G, `${sn}: ${G.names[pi]} chooses ${c.name}.`, pi);
    const bfs = G.bfs.map((b, i) => i);
    if (bfs.length > 1 && !G.bots[pi]) { G.pend = { pi, kind: 'choice', label: `${sn}: choose a battlefield for ${c.name}`, options: bfs.map(i => CARDS[G.bfs[i].c].name), what: 'hpBf', bfs, op: { uid: u, opp, sn } }; return; }
    const bf = bfs.length > 1 ? (bfs.find(i => unitsAt(G, i, pi).length) ?? bfs[0]) : bfs[0];
    hpPlayStun(G, pi, opp, u, bf, sn);
  }
}
function hpPlayStun(G, pi, opp, u, bf, sn) {
  const o = G.O[u]; if (!o || o.zone !== 'hand') return;
  freePut(G, opp, u, { free: 'all' });
  if (!inPlay(o)) return;
  o.zone = 'bf'; o.bf = bf;
  log(G, `${C(o).name} goes to ${CARDS[G.bfs[bf].c].name}.`, opp);
  stunObj(G, o, pi, sn, false);
  if (!G.sd && enemyUnitsAt(G, bf, opp).length) G.sdQ = { bf, att: opp };
}
function pickPlayerDo(G, pi, op, q, sn) {
  if (op.sub === 'score') { log(G, `${sn}: ${G.names[pi]} chooses ${G.names[q]}, who scores 1 point.`, pi); addPoints(G, q, 1, sn); }
  else { const p = G.P[q]; if (p.deck.length) { const u = p.deck.shift(); G.O[u].zone = 'trash'; p.trash.push(u); log(G, `${sn}: ${G.names[q]} burns ${C(G.O[u]).name}.`, pi); } else log(G, `${sn}: ${G.names[q]} has no cards to burn.`, pi); }
}
function resolveChoice(G, pi, P, i) {
  const p = G.P[pi], op = P.op;
  if (P.what === 'blinkDest') { const o = G.O[P.uid]; if (o && o.zone === 'banish') freePut(G, o.own, o.uid, { free: 'all', dest: i >= 0 && i < G.bfs.length ? i : 'base', watch: true }); return; }
  if (P.what === 'pickPlayer') { const q = P.qs[i]; if (q !== undefined) pickPlayerDo(G, pi, op, q, op.via || (op.src && G.O[op.src] ? nm(G.O[op.src]) : 'Effect')); return; }
  if (P.what === 'mayDo') {
    if (i !== 0) { log(G, `${G.names[pi]} declines.`, pi); return; }
    G.q.unshift(...op.ops.map(x => Object.assign(JSON.parse(JSON.stringify(x)), { src: op.src, ctl: op.ctl, here: op.here, via: op.via })));
    return;
  }
  if (P.what === 'unlessPay') { if (i === 0) { const plan = planPay(G, P.pi, abilCost({ cost: P.cost })); if (plan) { const pd = doPay(G, P.pi, plan); log(G, `${P.sn}: ${G.names[P.pi]} pays${pd ? ' (' + pd + ')' : ''}, so ${P.cn} isn't countered.`, P.pi); return; } } G.q.unshift(P.op); return; }
  if (P.what === 'tuck') { const o = G.O[P.uid]; if (o && inPlay(o)) tuckTo(G, o, i === 0, P.sn); return; }
  if (P.what === 'shakedown') { const o = G.O[P.uid]; if (o && inPlay(o)) shakeDo(G, P.op, o, P.op.ctl, i === 1, P.sn); return; }
  if (P.what === 'pf') { pfDo(G, P.op.ctl, P.op.q, i, P.sn); return; }
  if (P.what === 'mayPay') {
    if (i !== 0) { log(G, `${G.names[pi]} doesn't pay.`, pi); return; }
    const plan = planPay(G, pi, abilCost({ cost: op.cost })); if (!plan) return;
    const paid = doPay(G, pi, plan); log(G, `${G.names[pi]} pays ${costText(op.cost)}${paid ? ' (' + paid + ')' : ''}.`, pi);
    const sub = op.ops.map(x => Object.assign(JSON.parse(JSON.stringify(x)), { src: op.src, ctl: op.ctl, here: op.here, via: op.via }));
    G.q.unshift(...sub);
  } else if (P.what === 'recycleSelf') {
    const o = G.O[op.src];
    if (i !== 0 || !o || o.zone !== 'trash') { log(G, `${G.names[pi]} keeps ${o ? C(o).name : 'it'} in the trash.`, pi); return; }
    p.trash.splice(p.trash.indexOf(o.uid), 1); o.zone = 'deck'; p.deck.push(o.uid);
    log(G, `${G.names[pi]} recycles ${C(o).name}.`, pi);
    G.q.unshift(...op.ops.map(x => Object.assign(JSON.parse(JSON.stringify(x)), { src: op.src, ctl: op.ctl, here: op.here })));
  } else if (P.what === 'mayExhaust') {
    const x = G.O[op.src]; if (i !== 0 || !x || !(inPlay(x) || x.zone === 'legend') || x.exh) return;
    if (op.cost) { const plan = planPay(G, pi, abilCost({ cost: op.cost })); if (!plan) return; const paid = doPay(G, pi, plan); log(G, `${G.names[pi]} pays ${costText(op.cost)}${paid ? ' (' + paid + ')' : ''}.`, pi); }
    exhaustObj(G, x); log(G, `${G.names[pi]} exhausts ${C(x).name}.`, pi);
    G.q.unshift(...op.ops.map(y => Object.assign(JSON.parse(JSON.stringify(y)), { src: op.src, ctl: op.ctl, here: op.here })));
  } else if (P.what === 'mayMoveMe') {
    const x = G.O[op.src]; if (i !== 0 || !x || !inPlay(x)) return;
    moveUnitBy(G, pi, x, op.to, C(x).name);
  } else if (P.what === 'handOpp') {
    const opp = P.seats[i]; if (opp === undefined) return;
    startHandPick(G, pi, opp, op, op.src && G.O[op.src] ? nm(G.O[op.src]) : 'Effect');
  } else if (P.what === 'csAsk') {
    const sn = op.via || (op.src && G.O[op.src] ? nm(G.O[op.src]) : 'Card Sharp');
    if (i !== 0) { log(G, `${G.names[pi]} declines the Gold.`, pi); return; }
    makeGearTokens(G, pi, 'Gold', 1, false, -1, sn); makeGearTokens(G, op.ctl, 'Gold', 1, false, -1, sn);
  } else if (P.what === 'vhLook') {
    const p = G.P[pi]; if (i === 0 && p.deck[0] === P.u) { p.deck.push(p.deck.shift()); log(G, `Void Hatchling: ${G.names[pi]} recycles the top card of their deck before revealing.`, pi); }
  } else if (P.what === 'rumbleM') {
    const u = P.L[i]; if (u !== undefined && G.O[u] && G.O[u].zone === 'trash') castFree(G, pi, u, { free: 'cut' + P.m });
  } else if (P.what === 'azirEq') {
    const g = P.L[i]; if (g !== undefined && G.O[g] && G.O[P.to] && inPlay(G.O[P.to])) attach(G, g, P.to);
  } else if (P.what === 'spPick') { G.q.unshift(Object.assign({}, P.op, { pick: P.L[i] }));
  } else if (P.what === 'retarget') {
    const it = G.chain.find(x => x.cid === op.cid && x.ctl === pi);
    if (it && i === 0) { it.tgs = {}; G.q.unshift(op); }
  } else if (P.what === 'rebut') {
    const it = G.chain.find(x => x.uid === P.k && x.abil === undefined);
    if (!it) return;
    if (P.canPay && i === 0) { const plan = planPay(G, pi, abilCost({ cost: { e: 0, p: {}, any: 1 } })); if (plan) { doPay(G, pi, plan); G.q.unshift(Object.assign({}, P.op, { paid: true })); return; } }
    const o = G.O[it.uid]; if (melOn(G, it.ctl) || C(o).fx.statics.some(st => st.k === 'noCounter')) { log(G, `${C(o).name} can't be countered.`, pi); return; }
    G.chain.splice(G.chain.indexOf(it), 1); log(G, `${C(o).name} is countered.`, pi); resetObj(o); if (o.flowed) banishCard(G, o, 'Flow'); else { o.zone = 'trash'; G.P[o.own].trash.push(o.uid); }
  } else if (P.what === 'modal') {
    const k = P.idx[i] ?? P.idx[0], chosen = (op.chosen || []).concat([k]);
    const sub = op.modes[k].ops.map(x => Object.assign(JSON.parse(JSON.stringify(x)), { src: op.src, ctl: op.ctl, here: op.here, via: op.via }));
    if (chosen.length < op.pick) sub.push(Object.assign({}, op, { chosen }));
    G.q.unshift(...sub);
  } else if (P.what === 'bfPick') {
    const bf = P.bfs[i] ?? P.bfs[0];
    G.q.unshift(...op.ops.map(x => Object.assign(JSON.parse(JSON.stringify(x)), { src: op.src, ctl: op.ctl, here: bf, via: op.via })));
  } else if (P.what === 'hpBf') {
    hpPlayStun(G, pi, op.opp, op.uid, P.bfs[i] ?? P.bfs[0], op.sn);
  } else if (P.what === 'dig') {
    const u = P.uids[i], top = P.top.filter(x => p.deck.slice(0, P.top.length).includes(x));
    for (const x of top) p.deck.splice(p.deck.indexOf(x), 1);
    if (u !== undefined) { const o = G.O[u]; o.zone = 'hand'; p.hand.push(u); log(G, `${G.names[pi]} ${op.f && (op.f.any || op.f.must) ? 'draws a card' : 'reveals and draws ' + C(o).name}.`, pi);
      if (!(op.f && (op.f.any || op.f.must))) showCards(G, pi, [u], op.src && G.O[op.src] ? C(G.O[op.src]).name.split(',')[0] : '', !!op.f?.pet);
      if (op.f && op.f.pet && ['Bird', 'Cat', 'Dog', 'Poro'].some(t => (C(o).tags || []).includes(t))) G.q.unshift({ op: 'buff', t: { side: 'friend', where: 'any', kinds: ['U'], all: false, n: 1, upTo: false }, src: op.src, ctl: op.ctl, here: op.here }); }
    const rest = top.filter(x => x !== u);
    if (op.f && op.f.trash) for (const x of rest) { G.O[x].zone = 'trash'; p.trash.push(x); }
    else for (const x of rest) p.deck.push(x);
    if (rest.length) log(G, `${G.names[pi]} ${op.f && op.f.trash ? 'trashes' : 'recycles'} the other ${rest.length}.`, pi);
  } else if (P.what === 'lockPlay') {
    if (i !== 0) return; const src = G.O[op.src], u = src && src.lock, b = u && G.O[u]; if (!b || b.zone !== 'banish' || !inPlay(src)) return;
    const ow = G.P[b.own]; ow.banish.splice(ow.banish.indexOf(u), 1); log(G, `${G.names[pi]} kills ${C(src).name}.`, pi); die(G, src); b.zone = 'hand'; G.P[pi].hand.push(u); freePut(G, pi, u, { free: 'all' });
  } else if (P.what === 'trashToHand') {
    const u = P.uids[i]; if (u === undefined || !G.O[u] || G.O[u].zone !== 'trash') return;
    trashToHand(G, pi, u, C(G.O[op.src] || { c: 0 }).name || 'Effect');
  } else if (P.what === 'trashRec') {
    const u = P.uids[i]; if (u === undefined || !G.O[u] || G.O[u].zone !== 'trash') return;
    recycleFromTrash(G, u, C(G.O[op.src] || { c: 0 }).name || 'Effect');
    G.q.unshift(Object.assign({}, op, { done: (op.done || 0) + 1 }));
  } else if (P.what === 'revealPlay') {
    const u = P.uids[i];
    const rest = P.seen.filter(v => v !== u);
    if (op.restDraw) { for (const v of rest) { const q = G.P[G.O[v].own], j = q.deck.indexOf(v); if (j >= 0) { q.deck.splice(j, 1); q.hand.push(v); G.O[v].zone = 'hand'; } } if (rest.length) log(G, `${G.names[pi]} draws ${rest.map(v => C(G.O[v]).name).join(', ')}.`, pi); } // Void Rush
    else {
    for (const v of rest) { const q = G.P[G.O[v].own], j = q.deck.indexOf(v); if (j >= 0) { q.deck.splice(j, 1); q.deck.push(v); } }
    if (rest.length) log(G, `${op.look ? rest.length + (rest.length === 1 ? ' card' : ' cards') : rest.map(v => C(G.O[v]).name).join(', ')} ${rest.length === 1 ? 'goes' : 'go'} to the bottom of the deck.`, pi);
    }
    if (u === undefined) { log(G, `${G.names[pi]} doesn't play anything.`, pi); return; }
    const b = G.O[u]; banishCard(G, b, op.via || 'to play it');
    castFree(G, pi, u, { free: op.free });
    if (op.empAfter && inPlay(b) && !b.emp) { if (G.bots[pi]) empower(G, b, pi); else G.pend = { pi, kind: 'choice', label: `Wild Claw: Empower ${nm(b)}?`, options: ['Empower it', 'Don\'t'], what: 'wcEmp', uid: b.uid }; } // Wild Claw
  } else if (P.what === 'trashCast') {
    const u = P.uids[i]; if (u === undefined) { log(G, `${G.names[pi]} doesn't play a spell.`, pi); return; }
    castFree(G, pi, u, { free: 'energy', after: 'recycle' });
  } else if (P.what === 'bulletTime') {
    const k = P.amts[i], plan = planPay(G, pi, { e: 0, reqs: [{ doms: DOMAINS, n: k }] }); if (!plan) return;
    const paid = doPay(G, pi, plan); log(G, `${G.names[pi]} pays ${k} Power${paid ? ' (' + paid + ')' : ''}.`, pi);
    G.q.unshift({ op: 'bfPick', f: 'occEnemy', label: 'a battlefield to hit', ops: [{ op: 'dmg', n: k, t: { side: 'enemy', where: 'here', kinds: ['U'], all: true } }], src: op.src, ctl: op.ctl, here: -1, via: op.via });
  } else if (P.what === 'angler') {
    const o = G.O[P.L[i]]; if (o && inPlay(o)) moveUnitBy(G, pi, o, P.bf, P.op.via || 'Angler Wyrm');
  } else if (P.what === 'seatPick') {
    const u = P.L[i]; if (u === undefined) { log(G, `${G.names[pi]} chooses no unit.`, pi); return; }
    const o = G.O[u]; if (P.op.sub === 'edict') { if (G._seat) G._seat.picked.push(u); log(G, `${G.names[pi]} chooses ${nm(o)}.`, pi); }
    else if (o && inPlay(o)) { if (G._seat) G._seat.picked.push(u); bounceObj(G, o); }
  } else if (P.what === 'tideSwap') {
    const o = G.O[P.L[i]], me = G.O[P.op.src]; if (!o || !me || !inPlay(o) || !inPlay(me)) return;
    const a = me.zone === 'bf' ? me.bf : 'base', b = o.zone === 'bf' ? o.bf : 'base';
    relocate(G, me, b); relocate(G, o, a); log(G, `${nm(me)} and ${nm(o)} swap places.`, pi);
  } else if (P.what === 'handToDeck') {
    const p = G.P[pi], u = p.hand[Math.floor(i / 2)]; if (u === undefined) return; p.hand = p.hand.filter(x => x !== u); const o = G.O[u]; o.zone = 'deck';
    if (i % 2) p.deck.push(u); else p.deck.unshift(u); log(G, `${G.names[pi]} puts a card ${i % 2 ? 'on the bottom of' : 'on top of'} their deck.`, pi);
  } else if (P.what === 'tfFury') {
    const t = G.O[P.L[i]]; if (!t) return; const H = { src: P.op.src, ctl: pi, here: P.op.here, via: P.op.via };
    const rest = P.L.filter(u => u !== t.uid);
    G.q.unshift(Object.assign({ op: 'dmgUids', n: 2, uids: [t.uid] }, H), Object.assign({ op: 'dmgUids', n: 1, uids: rest }, H));
  } else if (P.what === 'rivenB') {
    const m = P.M[i], o = G.O[P.op.src]; if (!m || !o) return; o.rbCh.push(m.k); const H = { src: o.uid, ctl: pi, here: -1, via: P.op.via };
    if (m.k === 0) G.q.unshift(Object.assign({ op: 'buff', t: { self: true } }, H));
    else { o.buff = Math.max(0, (o.buff || 0) - 1); log(G, `${nm(o)} spends its buff.`, pi); if (m.k === 1) G.q.unshift(Object.assign({ op: 'stun', t: { side: 'enemy', where: 'any', kinds: ['U'], n: 1 } }, H)); else { o.exh = false; log(G, `${nm(o)} readies.`, pi); } }
  } else if (P.what === 'fluftA') {
    const g = P.L[i]; if (g === undefined) return;
    if (G.bots[pi] || P.U.length === 1) { attach(G, g, P.U[0]); return; }
    G.pend = { pi, kind: 'choice', label: 'Forge of the Fluft: attach it to which unit?', options: P.U.map(u => nm(G.O[u])), what: 'fluftB', g, L: P.U, op: P.op };
  } else if (P.what === 'fluftB') {
    const u = P.L[i]; if (u !== undefined && G.O[P.g] && inPlay(G.O[P.g])) attach(G, P.g, u);
  } else if (P.what === 'felineName') {
    const s = G.O[P.op.src]; if (s) { s.feline = P.L[i]; log(G, `Fallen Feline names ${P.L[i]}.`, pi); }
  } else if (P.what === 'kennenFlow') {
    const x = G.O[P.L[i]]; if (x) { x.flowTn = G.tn; log(G, `${C(x).name} has Flow this turn.`, pi); }
  } else if (P.what === 'sarcPlay') {
    const u = P.L[i]; if (u === undefined || !G.O[u] || G.O[u].zone !== 'banish') { log(G, `${G.names[pi]} doesn't play anything.`, pi); return; }
    const plan = planPay(G, pi, playCost(G, pi, G.O[u])); if (!plan) { log(G, `${G.names[pi]} can't pay for ${C(G.O[u]).name}.`, pi); return; }
    const paid = doPay(G, pi, plan); G.O[u].sarc = undefined; G.P[pi].played++; if (paid) log(G, `${G.names[pi]} pays ${paid}.`, pi);
    freePut(G, pi, u, { free: 'all', watch: true });
  } else if (P.what === 'wcEmp') {
    const b = G.O[P.uid]; if (i === 0 && b && inPlay(b) && !b.emp) empower(G, b, pi);
  } else if (P.what === 'relic') {
    const x = G.O[P.L[i]]; if (!x || !inPlay(x)) return; x.tmp += P.n; log(G, `${P.sn}: ${nm(x)} gets +${P.n} might this turn.`, pi);
  } else if (P.what === 'veiled') {
    const x = G.O[P.L[i]]; if (!x || !inPlay(x)) { log(G, `${G.names[pi]} doesn't ready a gear.`, pi); return; }
    x.exh = false; log(G, `${P.sn}: ${G.names[pi]} readies ${nm(x)}.`, pi);
    if (x.att && !G.bots[pi]) G.pend = { pi, kind: 'choice', label: `${P.sn}: detach ${nm(x)}?`, options: ['Keep it attached', 'Detach it'], what: 'veiledD', uid: x.uid };
  } else if (P.what === 'veiledD') {
    const x = G.O[P.uid]; if (i === 1 && x && x.att) { detach(G, x.uid); log(G, `${G.names[pi]} detaches ${nm(x)}.`, pi); }
  } else if (P.what === 'kharoxQ') {
    kharoxBurn(G, pi, P.L[i], P.sn);
  } else if (P.what === 'kharox') {
    const u = P.L[i]; if (u === undefined || !G.O[u] || G.O[u].zone !== 'trash') { log(G, `${G.names[pi]} doesn't play anything.`, pi); return; }
    freePut(G, pi, u, { free: 'all' });
  } else if (P.what === 'pursuitE') {
    const g = G.O[P.L[i]], u = G.O[P.uid]; if (!g || !u || !inPlay(g) || !inPlay(u)) { log(G, `${G.names[pi]} doesn't attach anything.`, pi); return; }
    attach(G, g.uid, u.uid); log(G, `${P.sn}: ${nm(g)} is attached to ${nm(u)}.`, pi);
  } else if (P.what === 'scope') {
    const own = P.owner, q = G.P[own], t = P.types[i]; if (!t || !q.deck.length) return; const top = G.O[q.deck[0]];
    log(G, `${G.names[pi]} guesses ${t[1]}. ${G.names[own]} reveals ${C(top).name}.`, own); showCards(G, own, [top.uid]);
    if (C(top).type === t[0]) { q.deck.push(q.deck.shift()); log(G, `Right guess: ${G.names[own]} recycles it.`, own); } else draw(G, own, 1);
  } else if (P.what === 'gustMonk') {
    const x = G.O[P.L[i]]; if (!x) return; banishCard(G, x, `with ${P.op.via || 'Gust Monk'}`); log(G, `${P.op.via || 'Gust Monk'} banishes ${C(x).name} from a trash.`, pi);
    G.q.unshift({ op: 'grant', k: 'assault', n: 2, t: { side: 'friend', kinds: ['U'], where: 'any', n: 1 }, src: P.op.src, ctl: pi, here: P.op.here, via: P.op.via });
  } else if (P.what === 'maduli') {
    const s = G.O[P.op.src]; if (s && inPlay(s) && P.L[i] !== undefined) moveUnitBy(G, pi, s, P.L[i], 'Maduli the Gatekeeper');
  } else if (P.what === 'listTag') {
    const s = G.O[P.op.src]; if (s) { s.listTag = P.L[i]; log(G, `The List names ${P.L[i]}.`, pi); }
  } else if (P.what === 'ivernTag') {
    const s = G.O[P.op.src]; if (s) { s.xtag = P.L[i]; log(G, `Ivern becomes a ${P.L[i]}.`, pi); }
  } else if (P.what === 'disposal') {
    const u = P.L[i]; if (u === undefined) return; recycleTrash(G, u, 'Disposal Order');
    if (P.op.left > 1) G.q.unshift(Object.assign({}, P.op, { left: P.op.left - 1 }));
  } else if (P.what === 'convert') {
    const n = i + 1, o = P.op, plan = planPay(G, pi, o.to === 'e' ? { e: 0, reqs: [{ doms: DOMAINS, n }] } : { e: n, reqs: [] }); if (!plan) return;
    const paid = doPay(G, pi, plan); poolAdd(G, pi, o.to === 'e' ? { e: n, p: {}, any: 0 } : { e: 0, p: {}, any: n });
    log(G, `${G.names[pi]} pays ${paid} to add ${o.to === 'e' ? '{' + n + '}' : '{A}'.repeat(n)}.`, pi);
  } else if (P.what === 'profA') {
    const a = G.O[P.L[i]]; if (!a) return;
    G.pend = { pi, kind: 'choice', label: 'Profiteer: empower which card?', options: P.B.map(u => nm(G.O[u])), what: 'profB', a: a.uid, L: P.B, op: P.op };
  } else if (P.what === 'profB') {
    const a = G.O[P.a], b = G.O[P.L[i]]; if (!a || !b || !a.emp) return; a.emp = false; log(G, `Profiteer: ${nm(a)} is disempowered.`, pi); empower(G, b, pi);
  } else if (P.what === 'challenge') {
    const x = P.picks[i]; if (!x) return; const o = G.O[x.u]; if (o && inPlay(o)) moveUnitBy(G, pi, o, x.d, P.op.via || 'Imposing Challenger');
  } else if (P.what === 'handPlayCut') {
    const x = P.picks[i]; if (!x) { log(G, `${G.names[pi]} doesn't play a unit.`, pi); return; }
    const o = G.O[x.u], k = playCost(G, pi, o, false, false, false, false), plan = planPay(G, pi, { e: Math.max(0, (k.e || 0) - op.cut), reqs: k.reqs }); if (!plan) return;
    const paid = doPay(G, pi, plan); if (paid) log(G, `${G.names[pi]} pays ${paid} for ${C(o).name} ({${op.cut}} less).`, pi);
    G.P[pi].played++; freePut(G, pi, x.u, { free: 'all', dest: x.d, watch: true });
  } else if (P.what === 'reksai') {
    const pk = P.picks[i], top = P.top.filter(u => p.deck.slice(0, P.top.length).includes(u));
    for (const u of top) p.deck.splice(p.deck.indexOf(u), 1);
    const rest = top.filter(u => !pk || u !== pk.u);
    for (const u of rest) p.deck.push(u);
    if (rest.length) log(G, `${G.names[pi]} recycles ${rest.map(u => C(G.O[u]).name).join(' and ')}.`, pi);
    if (!pk) { log(G, `${G.names[pi]} plays neither.`, pi); return; }
    const b = G.O[pk.u]; b.zone = 'deck'; banishCard(G, b, "Rek'Sai");
    if (pk.dest === 'spell') { const plan = planPay(G, pi, playCost(G, pi, b, false, false, false, false)); if (!plan) { log(G, `${G.names[pi]} can't pay for ${C(b).name}, so it stays banished.`, pi); return; } const pd = doPay(G, pi, plan); if (pd) log(G, `${G.names[pi]} pays ${pd} for ${C(b).name}.`, pi); castFree(G, pi, b.uid, { free: 'all' }); return; }
    playRevealed(G, pi, b, pk.dest, pk.accel);
  } else if (P.what === 'freePlay') {
    const u = P.uids[i]; if (u === undefined) { log(G, `${G.names[pi]} doesn't play anything.`, pi); return; }
    const d = op.dest === 'here' ? (op.here >= 0 ? op.here : undefined) : op.dest;
    if (C(G.O[u]).type === 'S') castFree(G, pi, u, { free: op.free === 'all' ? 'all' : 'energy' }); else freePut(G, pi, u, Object.assign({}, op, { dest: d }));
    if (op.attachSrc && op.src && G.O[op.src] && inPlay(G.O[op.src]) && inPlay(G.O[u]) && C(G.O[u]).type === 'G') attach(G, u, op.src); // Rell, Magnetic
  } else if (P.what === 'predict') {
    if (i === 1 && p.deck.length) { const u = p.deck.shift(); p.deck.push(u); log(G, `${G.names[pi]} predicts and recycles the top card.`, pi); }
    else log(G, `${G.names[pi]} predicts and keeps the top card.`, pi);
  }
}
function resolvePredict(G, pi, P, a) {
  const p = G.P[pi], cards = P.cards.filter(u => p.deck.slice(0, P.cards.length).includes(u));
  const rec = (a.recycle || []).filter(u => cards.includes(u));
  let keep = (a.order || []).filter(u => cards.includes(u) && !rec.includes(u));
  keep = keep.concat(cards.filter(u => !rec.includes(u) && !keep.includes(u)));
  p.deck.splice(0, cards.length);
  p.deck.unshift(...keep); p.deck.push(...rec);
  log(G, `${G.names[pi]} predicts ${cards.length}: recycles ${rec.length}, puts ${keep.length} back on top.`, pi);
}
function botPredict(G, pi, P) {
  const ready = countReady(G, pi) + 2;
  const rec = P.cards.filter(u => C(G.O[u]).e > ready);
  const keep = P.cards.filter(u => !rec.includes(u)).sort((x, y) => C(G.O[x]).e - C(G.O[y]).e);
  return { recycle: rec, order: keep };
}
function botChoice(G, pi, P) {
  if (P.what === 'mayPay') return 0;
  if (P.what === 'recycleSelf' || P.what === 'freePlay' || P.what === 'mayExhaust' || P.what === 'mayMoveMe') return 0;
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
  if (G.pend && G.pend.what === 'settPick') return; // the dying units wait for the Sett answer
  for (let pass = 0; pass < 5; pass++) {
    const role = o => G.sd && G.sd.bf === o.bf && o.zone === 'bf' ? (isFriend(G, o.ctl, G.sd.att) ? 'att' : 'def') : undefined;
    const dead = all(G, o => inPlay(o) && isUnit(o) && o.dmg > 0 && (o.dmg >= might(G, o, role(o)) || executed(G, o) || o.decTn === G.tn));
    if (!dead.length) break;
    if (settAsk(G, dead)) return;
    dieBatch(G, dead, role);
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
  G.turn = pi; G.phase = 'main'; G.inBegin = pi;
  p.begHand = { tn: G.tn, n: p.hand.length }; // Jinx, Loose Cannon checks the hand as the Beginning Phase starts, before the draw
  log(G, `— Turn ${G.tn}: ${G.names[pi]} —`, pi);
  for (const r of p.runes) r.exh = false;
  const fbr = all(G, x => inPlay(x) && !x.fd && C(x).fx.statics.some(st => st.k === 'noAwaken')).length > 0; // round 16: Firebrand Raider
  if (fbr) log(G, `Firebrand Raider: units don't ready this Awaken Phase.`, pi);
  for (const o of all(G, x => (inPlay(x) || x.zone === 'legend') && x.ctl === pi)) { if (fbr && isUnit(o) && inPlay(o)) continue; if (o.exh && C(o).fx.statics.some(s => s.k === 'noReady')) continue; if (o.exh) readyHook(G, o, true); o.exh = false; }
  // Temporary (816.1.c): "at the start of its controller's Beginning Phase, before scoring, kill it". That trigger goes on the
  // chain (383.3), so players may answer it at reaction speed, e.g. with a hidden card at a battlefield only a Sprite holds
  // (811.6; riftjudge #11406, #10474). Open that window only when someone has a hidden card they could play.
  const temps = all(G, x => tempDies(G, x, pi));
  if (temps.length && G.win === null && !G.pend && G.P.some((q, j) => hiddenReady(G, j))) {
    G.begRest = pi;
    log(G, `${temps.map(nm).join(', ')} will expire (temporary). Players may play hidden cards first.`, pi);
    G.chain.push({ uid: temps[0].uid, ctl: pi, here: -1, abil: 'temp', lbl: 'Temporary expiry', ops: [{ op: 'tempExpire', uids: temps.map(o => o.uid) }] });
    G.chainStart = pi;
    G.prio = { pi, top: pi, passes: 0 };
    return;
  }
  for (const o of temps) { log(G, `${nm(o)} expires (temporary).`, pi); die(G, o); }
  beginRest(G, pi);
}
/* could seat j play one of its hidden cards if it had priority right now? */
function hiddenReady(G, j) {
  const fds = all(G, o => o.fd && o.ctl === j && o.zone === 'bf'); if (!fds.length) return false;
  const sv = G.prio; G.prio = { pi: j, top: j, passes: 0 };
  try { return fds.some(o => playOptions(G, j, o.uid).length); } finally { G.prio = sv; }
}
function hasTemporary(o) {
  return (C(o).kw.temporary || o.temp) && !(o.att && C(o).name === 'Spinning Axe');
}
function tempDies(G, x, pi) {
  return inPlay(x) && x.ctl === pi && hasTemporary(x) && !(x.zone === 'bf' && all(G, y => inPlay(y) && !y.fd && y.ctl === pi && y.zone === 'bf' && y.bf === x.bf && C(y).fx.statics.some(s => s.k === 'leblanc')).length);
}
function beginRest(G, pi) {
  const p = G.P[pi];
  const L = p.legend && G.O[p.legend];
  G.P.forEach(q => { q.begRunes = { tn: G.tn, n: q.runes.length }; }); // Forsaken Baccai, Oasis Raider: rune counts at the start of the Beginning Phase
  for (const L of legendsOf(G, pi)) if (C(L).fx.begin) queueOps(G, C(L).fx.begin, L, pi);
  for (const x of all(G, x => inPlay(x) && !x.fd && x.ctl === pi && x.uid !== (L && L.uid) && (C(x).fx.begin || []).length)) { log(G, `${nm(x)}'s Beginning Phase effect.`, pi); queueOps(G, C(x).fx.begin, x, pi); }
  // Gutter Palace: "if you have exactly 4 cards in hand and exactly 4 units at battlefields, you win the game"
  if (all(G, x => inPlay(x) && x.ctl === pi && C(x).fx.statics.some(s => s.k === 'win44')).length && p.hand.length === 4 && all(G, x => x.zone === 'bf' && isUnit(x) && x.ctl === pi).length === 4) {
    log(G, `Gutter Palace: ${G.names[pi]} has exactly 4 cards in hand and 4 units at battlefields.`, pi); const t = teamOf(G, pi); G.win = G.teams.indexOf(t); G.winTeam = t; G.phase = 'over';
  }
  for (const L2 of legendsOf(G, pi)) manualNote(G, L2, 'begin');
  // 2v2: battlefields a teammate controls or occupies at the scoring step can't be scored by this team this turn
  G.noScore = G.bfs.map((b, i) => i).filter(i => allyBlocked(G, pi, i));
  G.bfs.forEach((b, i) => {
    if (b.ctrl === pi && unitsAt(G, i, pi).length) {
      if (!p.scored.includes(i)) { p.scored.push(i); log(G, `${G.names[pi]} holds ${CARDS[b.c].name}.`, pi); addPoints(G, pi, 1, 'hold', i); }
      // Ashe, Focused: a card banished from this player's hand comes back when they hold
      if (G.banHold && G.banHold.some(x => x.own === pi)) for (const x of G.banHold.filter(x => x.own === pi)) { const bo = G.O[x.uid]; if (bo && bo.zone === 'banish') { p.banish.splice(p.banish.indexOf(x.uid), 1); bo.zone = 'hand'; p.hand.push(x.uid); log(G, `${C(bo).name} returns to ${G.names[pi]}'s hand.`, pi); } G.banHold = G.banHold.filter(y => y !== x); }
      const hReps = 1 + unitsAt(G, i, pi).filter(x => !x.fd && C(x).fx.statics.some(st => st.k === 'holdExtraHere')).length; // round 17: Blue Sentinel
      for (let rr = 0; rr < hReps; rr++) { if (rr) log(G, `Blue Sentinel: hold effects trigger again.`, pi);
      for (const o of unitsAt(G, i, pi)) { qCqHold(G, o, 'hold', pi, i); { const h = huntOf(G, o); if (h) { p.xp += h; log(G, `${nm(o)} has Hunt ${h}: ${G.names[o.ctl]} gains ${h} XP.`, o.ctl); } } manualNote(G, o, 'hold'); }
      for (const g of all(G, x => x.zone === 'bf' && x.bf === i && x.ctl === pi && C(x).type === 'G' && C(x).fx.gearHold)) queueOps(G, C(g).fx.gearHold, g, pi, i);
      if (CARDS[b.c].fx.bfHold) queueBf(G, i, CARDS[b.c].fx.bfHold, pi);
      for (const L2 of legendsOf(G, pi)) if (C(L2).fx.youHold) queueOps(G, C(L2).fx.youHold, L2, pi, i);
      // units and gear: "When you hold, X" (Poppy, Keeper of the Hammer)
      for (const x of all(G, y => inPlay(y) && !y.fd && y.ctl === pi && C(y).fx.youHold)) queueOps(G, C(x).fx.youHold, x, pi, i);
      }
      for (const g of all(G, x => x.zone === 'bf' && x.bf === i && C(x).kw.deploy && isEnemy(G, pi, x.ctl))) die(G, g);
    }
  });
  // battlefield Beginning Phase effects
  G.bfs.forEach((b, i) => {
    const f = CARDS[b.c].fx;
    if (f.eachBegin) queueBf(G, i, f.eachBegin, pi);
    if (f.firstBegin && !p.started) queueBf(G, i, f.firstBegin, pi);
    if (f.bfBegin && unitsAt(G, i, pi).length) queueBf(G, i, f.bfBegin, pi);
  });
  if (!G.climbDone) { G.climbDone = true; G.bfs.forEach((b, i) => { if (bfStat(G, i, 'climb').length) { G.target += 1; log(G, `${CARDS[b.c].name}: the game now goes to ${G.target} points.`); } }); }
  // Beginning Phase triggers (holding, "at the start of your turn") resolve before the Channel and Draw Phases,
  // so Ornn's hold look happens before the normal draw and doesn't stand in for it
  processQ(G);
  if (G.pend || G.q.length || G.prio || G.chain.length) { G.begDraw = pi; return; }
  beginDraw(G, pi);
}
function beginDraw(G, pi) {
  const p = G.P[pi];
  p.tc = (p.tc || 0) + 1;
  // the last seat in turn order channels 1 extra rune on its first turn (duel: the second player);
  // in multiplayer the first player skips its first draw
  let n = 2 + (!p.started && pi === lastSeat(G) ? 1 : 0);
  // Sandstone Chimera: "While I'm at a battlefield, players only channel 1 rune at the start of their Channel Phase."
  if (all(G, x => inPlay(x) && !x.fd && x.zone === 'bf' && C(x).fx.statics.some(s => s.k === 'channelOne')).length) { n = 1; log(G, `Sandstone Chimera: ${G.names[pi]} channels only 1 rune.`, pi); }
  channel(G, pi, n);
  if (hasSt(G, pi, 'riches')) log(G, `Endless Riches: ${G.names[pi]} skips their Draw Phase.`, pi); // round 26
  else if (!(nSeats(G) > 2 && !p.started && pi === G.first)) { draw(G, pi, 1, true); if (p.started) log(G, `${G.names[pi]} draws 1 (Draw Phase).`, pi); }
  p.started = true;
  emptyPool(G, pi);
  // round 17: "at the start of your next Main Phase" (Blue Sentinel, Iascylla) and "At the start of your Main Phase" (Bottled Constellation)
  if (p.mainAdd) { p.pool.any += p.mainAdd; log(G, `${G.names[pi]} adds {A}${p.mainAdd > 1 ? ' x' + p.mainAdd : ''} (Blue Sentinel).`, pi); p.mainAdd = 0; }
  for (const d of (p.mainQ || [])) G.q.push(...d.ops.map(x => Object.assign(JSON.parse(JSON.stringify(x)), { src: d.src, ctl: pi, here: d.here, via: d.via })));
  p.mainQ = [];
  for (const x of all(G, y => inPlay(y) && !y.fd && y.ctl === pi && C(y).fx.mainStart)) queueOps(G, C(x).fx.mainStart, x, pi);
  for (const L of legendsOf(G, pi)) if (C(L).fx.mainStart) queueOps(G, C(L).fx.mainStart, L, pi); // round 26: Orianna, Lady of Clockwork
  processQ(G);
  G.inBegin = null;
}
function endTurn(G, pi) {
  if (window_(G, pi) !== 'main') return { err: 'You can\'t end the turn right now.' };
  const p = G.P[pi], L = p.legend && G.O[p.legend];
  for (const L2 of legendsOf(G, pi)) if (C(L2).fx.end) { queueOps(G, C(L2).fx.end, L2, pi); processQ(G); }
  for (const o of all(G, x => inPlay(x) && x.ctl === pi && C(x).fx.end)) queueOps(G, C(o).fx.end, o, pi);
  for (const g of all(G, x => x.att && x.ctl === pi && !x.fd && C(x).name === 'Blighted Battleaxe')) { const h = G.O[g.att]; if (h && inPlay(h) && h.cqTn !== G.tn) { log(G, `Blighted Battleaxe: ${nm(h)} didn't conquer this turn.`, pi); detach(G, g.uid); G.q.push({ op: 'dmg', n: 4, tg: [h.uid], src: g.uid, ctl: pi, here: -1, via: 'Blighted Battleaxe' }); } }
  for (const o of all(G, x => inPlay(x) && x.ekkoKill === G.tn)) { log(G, `${nm(o)} dies at the end of the turn (Ekko).`, o.ctl); die(G, o); }
  for (const b of (G.eotBombs || []).filter(b => b.tn === G.tn)) G.q.push({ op: 'bfPick', f: 'deploy', label: 'a battlefield for the Bombs', ops: [{ op: 'gearToken', name: 'Bomb', n: b.n, ready: true, where: 'here' }], src: null, ctl: b.pi, here: -1, via: 'Hexplosive Minefield' });
  G.eotBombs = (G.eotBombs || []).filter(b => b.tn !== G.tn);
  processQ(G);
  if (G.pend) { G.endAfter = true; return; }
  finishTurn(G, pi);
}
function recycleTrash(G, u, sn) { const x = G.O[u]; if (!x) return; const q = G.P[x.own], j = q.trash.indexOf(u); if (j < 0) return; q.trash.splice(j, 1); resetObj(x); x.zone = 'deck'; q.deck.push(u); log(G, `${sn}: ${G.names[x.own]} recycles ${C(x).name}.`, x.own); }
function x_mbEnd(G, o) { if (o.mbTn !== G.tn) return false; o.mb = o.mbPrev; o.mbPrev = undefined; o.mbTn = undefined; return true; }
function finishTurn(G, pi) {
  for (const o of Object.values(G.O)) if (o.bpPi === pi) o.bpPi = undefined; // round 20: "until your next Ending Phase"
  { const p = G.P[pi]; if (p.eotReady) { let k = 0; for (const r of p.runes) if (r.exh && k < p.eotReady) { r.exh = false; k++; } log(G, `${G.names[pi]} readies ${k} rune${k === 1 ? '' : 's'} at the end of the turn.`, pi); p.eotReady = 0; } }
  for (const o of all(G, x => inPlay(x) && x.mbTn !== undefined)) x_mbEnd(G, o); // Piltovan Guidebot
  for (const o of all(G, x => (inPlay(x) || x.zone === 'legend') && x.empRev && x.empRev.tn === G.tn)) { o.emp = o.empRev.to; o.empRev = undefined; log(G, `${nm(o)} is ${o.emp ? 'Empowered' : 'disempowered'} again at end of turn.`, o.ctl); } // Sanction, Tornado Warrior
  for (const o of all(G, x => inPlay(x) && x.steal && x.steal.tn === G.tn)) { o.ctl = o.steal.from; o.steal = undefined; relocate(G, o, 'base'); log(G, `${nm(o)} goes back to ${G.names[o.ctl]} and is recalled.`, o.ctl); } // Hostile Takeover
  for (const o of all(G, x => inPlay(x))) { o.dmg = 0; o.by = undefined; o.tmp = 0; o.stun = false; o.stunMove = false; o.grant = {}; o.moved = false; }
  G.P.forEach(q => { q.xpAt = q.xp || 0; }); // Wily Newtfish: XP gained this turn
  for (let q = 0; q < nSeats(G); q++) { emptyPool(G, q); G.P[q].scored = []; G.P[q].played = 0; }
  G.endAfter = false; G.noScore = [];
  if (G.win !== null) return;
  // round 10: Time Warp ("Take a turn after this one.")
  const xt = G.xt && G.xt.pi === pi && G.xt.tn === G.tn; if (xt) { G.xt = null; log(G, `${G.names[pi]} takes another turn (Time Warp).`, pi); }
  G.tn++;
  for (const p of G.P) delete p.revealedHands;
  startTurn(G, xt ? pi : nextSeat(G, pi));
}
/* round 17: Fiora, Worthy ("When a unit you control becomes [Mighty], you may pay {Order} to ready it.") */
function fioraScan(G) {
  const fs = all(G, x => inPlay(x) && !x.fd && C(x).fx.statics.some(st => st.k === 'fioraW')); if (!fs.length) return;
  for (const f of fs) { const L = all(G, x => inPlay(x) && isUnit(x) && x.ctl === f.ctl); const seen = f.mty || (f.mty = {}); const first = !f.mtyInit; f.mtyInit = true;
    for (const x of L) { const now = might(G, x) >= 5; if (now && !seen[x.uid] && !first && x.exh) G.q.push({ op: 'mayPay', cost: { e: 0, p: { Order: 1 }, any: 0 }, ops: [{ op: 'readyUid', uid: x.uid }], src: f.uid, ctl: f.ctl, here: -1, via: C(f).name }); seen[x.uid] = now; } }
}
/* round 25: Karma, Channeler ("When you recycle one or more cards to your Main Deck, buff a friendly unit.") */
// round 26: Endless Riches: "If a card would go to your trash from anywhere other than your Main Deck, banish it instead."
function richesSnap(G) { G.rz = {}; for (let q = 0; q < G.P.length; q++) if (hasSt(G, q, 'riches')) G.rz[q] = { d: G.P[q].deck.slice(), t: G.P[q].trash.slice() }; }
/* round 28: a legend Neeko added stays only while that Neeko is on the board (a new play of her is a new legend) */
function neekoCheck(G) {
  G.P.forEach((p, pi) => { if (!p.xLeg || !p.xLeg.length) return;
    p.xLeg = p.xLeg.filter(u => { const L = G.O[u], nk = L && G.O[L.nkBy]; if (L && nk && inPlay(nk) && nk.nkTok === L.nkTok) return true;
      if (L) { log(G, `${C(L).name.split(',')[0]} leaves ${G.names[pi]}'s Legend Zone (Neeko left the board).`, pi); L.zone = 'gone'; delete G.O[u]; }
      return false; }); });
}
function richesCheck(G) {
  for (let q = 0; q < G.P.length; q++) {
    if (!hasSt(G, q, 'riches')) { if (G.rz) delete G.rz[q]; continue; }
    const prev = G.rz && G.rz[q], p = G.P[q];
    if (prev) for (const u of p.trash.slice()) if (!prev.t.includes(u) && !prev.d.includes(u)) banishCard(G, G.O[u], 'Endless Riches');
    (G.rz = G.rz || {})[q] = { d: p.deck.slice(), t: p.trash.slice() };
  }
}
function karmaSnap(G) { for (let q = 0; q < G.P.length; q++) { if (hasSt(G, q, 'karma')) (G.ks = G.ks || {})[q] = G.P[q].deck.slice(); else if (G.ks) delete G.ks[q]; } }
function karmaCheck(G) {
  let hit = false;
  for (let q = 0; q < G.P.length; q++) {
    if (!hasSt(G, q, 'karma')) { if (G.ks) delete G.ks[q]; continue; }
    const prev = G.ks && G.ks[q], d = G.P[q].deck; (G.ks = G.ks || {})[q] = d.slice();
    if (!prev || !d.some(u => !prev.includes(u))) continue;
    for (const k of all(G, x => inPlay(x) && !x.fd && x.ctl === q && C(x).fx.statics.some(s => s.k === 'karma'))) G.q.push({ op: 'buff', t: { side: 'friend', kinds: ['U'], where: 'any', all: false, n: 1, upTo: false }, src: k.uid, ctl: q, here: -1, via: C(k).name }), hit = true;
  }
  return hit;
}
function settle(G) {
  let guard = 0; G.noResp = null;
  while (guard++ < 200 && G.win === null) {
    processQ(G); cleanup(G); richesCheck(G); neekoCheck(G); if (karmaCheck(G)) continue;
    // Renekton, Brute: "When my Might becomes 10 or more, empower me."
    for (const o of all(G, x => inPlay(x) && !x.emp && !x.fd && C(x).fx.statics.some(st => st.k === 'mightEmp' && might(G, x) >= st.n))) empower(G, o, o.ctl);
    fioraScan(G);
    if (G.pend) return;
    if (G.endAfter && !G.q.length) { finishTurn(G, G.turn); continue; }
    if (G.begRest !== undefined && G.begRest !== null && !G.chain.length && !G.prio && !G.q.length && !G.resolving) { const bp = G.begRest; G.begRest = null; beginRest(G, bp); continue; }
    if (G.begDraw !== undefined && G.begDraw !== null && !G.chain.length && !G.prio && !G.q.length && !G.resolving && !G.pend) { const bp = G.begDraw; G.begDraw = null; beginDraw(G, bp); continue; }
    if (G.sdQ && !G.sd && !G.prio && !G.chain.length && !G.q.length && G.phase === 'main') {
      const s = G.sdQ; G.sdQ = null;
      if (unitsAt(G, s.bf, s.att).length && (enemyUnitsAt(G, s.bf, s.att).length || G.bfs[s.bf].ctrl === null || isEnemy(G, s.att, G.bfs[s.bf].ctrl))) { startShowdown(G, s.bf, s.att); continue; }
    }
    if (G.cRec && !G.chain.length && !G.q.length && !G.resolving && !G.prio) { G.lastChain = G.cRec; G.cRec = null; } // the whole chain is done
    const a = actor(G);
    // Dec 31: with autoHold (set by the app), a person with nothing to respond with is told so ("You can't respond to
    // X") for a moment before the pass, and the pass waits the same as anyone's would, so an opponent can't tell from
    // the speed whether they had a response. The app makes the pass. 'all' holds showdown windows too (online rooms).
    if ((G.prio || G.sd) && G.auto[a] && !G.bots[a] && !hasResponse(G, a)) { if (G.autoHold && (G.prio || G.autoHold === 'all')) { G.noResp = a; return; } pass(G, a); continue; }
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
    case 'attach': {
      // hand tool: move one of your Equipment to another of your units (for effects resolved by hand)
      const u = G.O[a.to];
      if (!o || !inPlay(o) || !isEquip(o)) return { err: 'Pick an Equipment.' };
      if (!u || !inPlay(u) || !isUnit(u) || u.ctl !== o.ctl || u.uid === o.att) return { err: 'Pick a unit with the same controller.' };
      if (!handToolsAllowed(G, pi, u)) return { err: 'Hand tools only work on your own cards.' };
      attach(G, o.uid, u.uid); break;
    }
    case 'detach': if (o && o.att) detach(G, o.uid); break;
    case 'ready': if (o) { o.exh = !o.exh; log(G, `✎ ${who}: ${nm(o)} ${o.exh ? 'exhausted' : 'readied'}.`, pi); } break;
    case 'buff': if (o) { o.buff = o.buff ? 0 : 1; log(G, `✎ ${who}: ${nm(o)} ${o.buff ? 'buffed' : 'unbuffed'}.`, pi); } break;
    case 'stun': if (o) { o.stun = !o.stun; log(G, `✎ ${who}: ${nm(o)} ${o.stun ? 'stunned' : 'unstunned'}.`, pi); } break;
    case 'hand': if (o && (inPlay(o) || o.zone === 'trash')) { const pp = G.P[o.own]; if (o.zone === 'trash') pp.trash.splice(pp.trash.indexOf(o.uid), 1); else { trashObj(G, o); if (!o.tok) pp.trash.splice(pp.trash.indexOf(o.uid), 1); } if (!o.tok) { o.zone = 'hand'; pp.hand.push(o.uid); } log(G, `✎ ${who}: ${nm(o)} to hand.`, pi); } break;
    case 'discard': if (o && o.zone === 'hand') discardCard(G, o.own, o.uid); break;
    case 'banish': if (o && (o.zone === 'trash' || o.zone === 'hand') && !o.tok) { resetObj(o); log(G, `✎ ${who} banishes ${nm(o)} from the ${o.zone}.`, pi); banishCard(G, o); } else if (o && inPlay(o) && !o.tok) { log(G, `✎ ${who} banishes ${nm(o)}.`, pi); trashObj(G, o); banishCard(G, o); } break;
    case 'unbanish': if (o && o.zone === 'banish') { const pp = G.P[o.own]; pp.banish.splice(pp.banish.indexOf(o.uid), 1); o.zone = 'trash'; pp.trash.push(o.uid); log(G, `✎ ${who}: ${nm(o)} back to the trash.`, pi); } break;
    case 'base': if (o && inPlay(o)) { relocate(G, o, 'base'); log(G, `✎ ${who}: ${nm(o)} to base.`, pi); } break;
    case 'draw': draw(G, pi, a.n || 1); log(G, `✎ manual draw`, pi); break;
    case 'point': { meta(G); const d = Math.max(0, p.pts + (a.n || 1)) - p.pts; p.pts += d; G.teamPts[teamOf(G, pi)] = Math.max(0, G.teamPts[teamOf(G, pi)] + d); log(G, `✎ ${who} adjusts score to ${teamScore(G, pi)}.`, pi); checkWin(G, pi, false); break; }
    case 'channel': channel(G, pi, a.n || 1, false, true); log(G, `✎ ${who} channels ${a.n || 1}.`, pi); break;
    case 'channelExh': { const k = channel(G, pi, a.n || 1, true, true); log(G, k ? `✎ ${who} channels ${k} rune${k === 1 ? '' : 's'} exhausted.` : `✎ ${who}: the rune deck is empty.`, pi); break; }
    case 'xp': p.xp = Math.max(0, p.xp + (a.n || 1)); log(G, `✎ ${who} XP ${p.xp}.`, pi); break;
    case 'energy': p.pool.e = Math.max(0, p.pool.e + (a.n || 1)); log(G, `✎ ${who} pool energy ${p.pool.e}.`, pi); break;
    case 'power': {
      // adjust pooled power of one domain (a.dom) or of any-domain power (a.dom 'any')
      const n = a.n || 1;
      if (a.dom === 'any') { p.pool.any = Math.max(0, p.pool.any + n); log(G, `✎ ${who} pool any-power ${p.pool.any}.`, pi); }
      else if (DOMAINS.includes(a.dom)) { p.pool.p[a.dom] = Math.max(0, (p.pool.p[a.dom] || 0) + n); log(G, `✎ ${who} pool ${a.dom} power ${p.pool.p[a.dom]}.`, pi); }
      else return { err: 'Unknown power type.' };
      break;
    }
    case 'readyRunes': {
      // a.n > 0 readies that many exhausted runes; 0 or missing readies all of them
      let k = 0; for (const r of p.runes) if (r.exh && (!a.n || k < a.n)) { r.exh = false; k++; }
      log(G, `✎ ${who} readies ${a.n ? k : 'all'} rune${k === 1 ? '' : 's'}.`, pi); break;
    }
    case 'recycleRune': {
      // recycle one rune to the bottom of the rune deck (an exhausted one first), without pooling anything
      let i = p.runes.findIndex(r => r.exh); if (i < 0) i = p.runes.length - 1;
      if (i >= 0) { const r = p.runes.splice(i, 1)[0]; p.runeDeck.push(r.c); log(G, `✎ ${who} recycles a rune.`, pi); runeRecycled(G, pi); }
      break;
    }
    case 'recycle': {
      // put a card from hand or trash on the bottom of its owner's main deck
      if (!o || !(o.zone === 'hand' || o.zone === 'trash') || o.tok) break;
      const pp = G.P[o.own]; const arr = o.zone === 'hand' ? pp.hand : pp.trash; arr.splice(arr.indexOf(o.uid), 1);
      resetObj(o); o.zone = 'deck'; pp.deck.push(o.uid); log(G, `✎ ${who}: ${o.own === pi ? nm(o) : 'a card'} recycled to the bottom of the deck.`, pi); break;
    }
    case 'token': { const ti = findToken('Recruit'); const t = mkObj(G, ti, pi, 'base'); t.tok = true; t.mb = a.n || 1; t.exh = true; log(G, `✎ ${who} makes a ${t.mb}-might token.`, pi); break; }
    case 'goldTok': { const ti = findToken('Gold'); if (ti < 0) break; const t = mkObj(G, ti, pi, 'base'); t.tok = true; t.exh = true; log(G, `✎ ${who} makes a Gold gear token (exhausted).`, pi); break; }
    case 'mechTok': { const ti = findToken('Mech'); if (ti < 0) break; const t = mkObj(G, ti, pi, 'base'); t.tok = true; t.exh = true; log(G, `✎ ${who} makes a 3-might Mech token.`, pi); break; }
    case 'skip': if (G.pend && G.pend.what === 'settPick') { settAnswer(G, pi, G.pend, []); break; } if (G.pend && G.pend.kind === 'target') { G.q.shift(); G.pend = null; log(G, `✎ ${who} skips an effect.`, pi); } break;
    default: return { err: 'Unknown tool.' };
  }
  cleanup(G);
}

/* ------------------------------------------------------------ bot */
const HARM = { dmg: 1, kill: 1, stun: 1, exhaust: 1, bounce: 1, dmgM: 1, banishU: 1, windGhosts: 1, dmgMarked: 1, killGive: 0, steal: 1 };
function unitValue(G, o) { return might(G, o) * 2 + C(o).e + (C(o).sup === 'Champion' ? 3 : 0) + (o.zone === 'bf' ? 2 : 0); }
function botTargets(G, pi, P) {
  const op = P.op || G.q[0];
  const harm = HARM[op.op] || op.harm || (op.op === 'might' && op.n < 0) || (op.op === 'mightX' && op.x === 'exhUnits') || (op.op === 'tempIt' && op.t && op.t.side !== 'friend') || (op.op === 'recall' && false);
  const vsU = op.vs && G.O[pkGet(G, op, op.vs)];
  const scored = P.cands.map(u => {
    const o = G.O[u], mine = isFriend(G, o.ctl, pi);
    let s = unitValue(G, o);
    if (op.op === 'dmg') s += (might(G, o) - o.dmg <= op.n ? 20 : -5);
    if (op.op === 'dmgM') { const f = G.O[pkGet(G, op, op.from)]; if (f) s += (might(G, o) - o.dmg <= might(G, f) ? 20 : -5); }
    if (op.op === 'pick' && vsU) s += (might(G, o) - o.dmg <= might(G, vsU) ? 20 : -5) + (might(G, vsU) - vsU.dmg > might(G, o) ? 10 : -10);
    if (op.op === 'pick' && !op.harm) s += 3 * might(G, o);
    if (op.op === 'pick' && !op.harm && G.sd && o.zone === 'bf' && o.bf === G.sd.bf) s += 15; // Block, Yuumi: help a unit in this fight
    if (op.op === 'ready' && !o.exh) s -= 30;
    if (op.op === 'oriPick') s += 5 * (C(o).e || 0);
    if (op.op === 'mightX' && /^base\d$/.test(op.x)) { const d = +op.x.slice(4) - (o.mb !== undefined ? o.mb : C(o).m); return [u, mine ? d * 10 : -d * 10]; } // Lulu: raise a small friend, shrink a big enemy
    if (op.op === 'heal' && !o.dmg) s -= 30;
    if (op.op === 'buff' && o.buff) s -= 30;
    if ((op.op === 'might' && op.n > 0) && G.sd && o.zone === 'bf' && o.bf === G.sd.bf) s += 15;
    if ((op.op === 'preventNext' || op.op === 'saveNext' || op.op === 'preventN') && G.sd && o.zone === 'bf' && o.bf === G.sd.bf) s += 25;
    return [u, (harm ? (mine ? -s - 50 : s) : (mine ? s : -s - 50))];
  }).sort((a, b) => b[1] - a[1]);
  const n = P.n || 1;
  const together = P.sameLocation || op.t?.sameLocation;
  let group = together ? scored.filter(([u]) => sameLocation(G.O[u], G.O[scored[0][0]])) : scored;
  if ((P.sameCtl || op.t?.sameCtl) && group.length) group = group.filter(([u]) => G.O[u].ctl === G.O[group[0][0]].ctl); // Tricksy Tentacles
  let pick = group.slice(0, n);
  if (P.upTo) pick = pick.filter(x => x[1] > -40);
  const cap = P.maxTotM ?? op.t?.maxTotM; // Fox-Fire, Decree of Discord: best picks that fit under the total
  if (cap !== undefined) { let tot = 0; pick = pick.filter(([u]) => { const m = might(G, G.O[u]); if (tot + m > cap) return false; tot += m; return true; }); }
  return pick.map(x => x[0]);
}
function botDiscard(G, pi, n, only) {
  const p = G.P[pi];
  const runesN = p.runes.length;
  return p.hand.filter(u => !only || C(G.O[u]).type === only).sort((a, b) => {
    const ca = C(G.O[a]), cb = C(G.O[b]);
    const va = (ca.e > runesN + 2 ? -5 : 0) + (ca.type === 'U' ? ca.m : 2) + (ca.fx.auto ? 1 : 0);
    const vb = (cb.e > runesN + 2 ? -5 : 0) + (cb.type === 'U' ? cb.m : 2) + (cb.fx.auto ? 1 : 0);
    return va - vb;
  }).slice(0, n);
}
function spellGood(G, pi, c) {
  // round 8: look inside "choose one" modes and "choose a battlefield" effects
  let ops = (c.fx.play || []).flatMap(x => x.op === 'modal' ? x.modes.flatMap(m => m.ops) : x.op === 'bfPick' ? x.ops : [x]);
  if (!ops.length) return false;
  // a helpful "choose a unit" pick, then parts that use it (Block: Shield 3 and Tank): judge each part as if it chose for itself
  { const pk = {}; ops = ops.map(x => { if (x.op === 'pick' && x.key && !x.harm && x.t && x.t.kinds) pk[x.key] = x.t; return x.t && x.t.key && pk[x.t.key] && x.op !== 'dmg' ? Object.assign({}, x, { t: pk[x.t.key] }) : x; }); }
  // Counter Strike, Highlander: only worth it to save a friendly unit in a combat it's losing
  if (ops.some(x => x.op === 'preventNext' || x.op === 'saveNext' || x.op === 'preventN')) return !!(G.sd && G.sd.combat && combatEdge(G, pi) <= 0 && all(G, x => inPlay(x) && isUnit(x) && x.ctl === pi && x.zone === 'bf' && x.bf === G.sd.bf).length);
  // round 9
  for (const op of ops) {
    if (op.op === 'eachKill') { const kinds = op.kinds, val = q => all(G, x => inPlay(x) && !x.fd && x.ctl === q && kinds.includes(C(x).type)).map(x => unitValue(G, x)); const mine = val(pi), theirs = G.P.map((x, q) => q).filter(q => isEnemy(G, q, pi)).map(val); if (theirs.every(v => v.length) && (!mine.length || Math.min(...mine) <= Math.min(...theirs.map(v => Math.min(...v))))) return true; return false; }
    if (op.op === 'decree') return !!(G.sd && G.sd.combat);
    if (op.op === 'stealSp' || op.op === 'rebuttal') return G.chain.some(x => x.abil === undefined && isEnemy(G, x.ctl, pi) && (op.maxE === undefined || (C(G.O[x.uid]).e || 0) <= op.maxE)); // round 24
    if (op.op === 'guard') return G.chain.some(x => isEnemy(G, x.ctl, pi) && (itemTargets(G, x).some(u => G.O[u] && inPlay(G.O[u]) && G.O[u].ctl === pi) || !x.tgs || Object.values(x.tgs).some(v => v === null))) && (op.mode === 'any' || all(G, x => inPlay(x) && isUnit(x) && x.ctl === pi && x.zone === 'bf').length > 0);
    // round 10
    if (op.op === 'eachKeep') { const mine = all(G, x => inPlay(x) && isUnit(x) && x.ctl === pi).length, theirs = all(G, x => inPlay(x) && isUnit(x) && isEnemy(G, x.ctl, pi)).length; return theirs - mine >= 2; }
    if (op.op === 'extraTurn' || op.op === 'overt') return !G.sd;
    if (op.op === 'blink' || op.op === 'swapM' || op.op === 'mightTo') return false; // too fiddly for bots to use well
    if (op.op === 'pick' && op.key === 'sw') return false; // Switcheroo
    if (op.op === 'pick' && op.key === 'cm') return false; // Convergent Mutation
    if (op.op === 'pick' && op.key === 'storm') return all(G, x => inPlay(x) && isUnit(x) && x.ctl === pi && x.zone === 'base').some(x => might(G, x) >= 3) && G.bfs.some((b, i) => enemyUnitsAt(G, i, pi).length);
    if (op.op === 'pick' && op.key === 'stare') return G.bfs.some((b, i) => enemyUnitsAt(G, i, pi).length);
    if (op.op === 'freePlay') return G.P[pi].trash.some(u => C(G.O[u]).type === 'U');
    if (op.op === 'rally' || op.op === 'fanfare') return !G.sd && G.P[pi].hand.some(u => C(G.O[u]).type === 'U');
    if (op.op === 'mark' && op.harm && op.t && op.t.kinds) { const es = cands(G, Object.assign({}, op, { ctl: pi, src: null, here: -1 })).filter(u => isEnemy(G, G.O[u].ctl, pi)); if (op.k === 'banTn' ? es.some(u => might(G, G.O[u]) - G.O[u].dmg <= 3) : !!(G.sd && G.sd.combat && es.some(u => G.O[u].zone === 'bf' && G.O[u].bf === G.sd.bf))) return true; return false; }
  }
  for (const op of ops) {
    if (op.op === 'pick' && op.harm) { const fake = Object.assign({}, op, { ctl: pi, src: null, here: -1 }); if (cands(G, fake).some(u => isEnemy(G, G.O[u].ctl, pi))) return true; continue; }
    if (!op.t) { if (op.op === 'draw' || op.op === 'channel' || op.op === 'channelDraw' || op.op === 'token' || op.op === 'score' || op.op === 'readyRunes' || op.op === 'invertTl') return true; continue; }
    if (!op.t.kinds) continue; // "it" / "me": follows an earlier choice
    const fake = Object.assign({}, op, { ctl: pi, src: null, here: G.sd ? G.sd.bf : -1 });
    const cs = cands(G, fake);
    const harm = HARM[op.op] || (op.op === 'might' && op.n < 0) || (op.op === 'mightX' && op.x === 'exhUnits') || (op.op === 'tempIt' && op.t.side !== 'friend');
    if (harm) {
      const enemies = cs.filter(u => isEnemy(G, G.O[u].ctl, pi));
      if (op.t.all) { if (enemies.length > cs.length - enemies.length) return true; continue; }
      if (op.op === 'dmg' && enemies.some(u => might(G, G.O[u]) - G.O[u].dmg <= op.n)) return true;
      if ((op.op === 'kill' || op.op === 'banishU' || op.op === 'windGhosts') && enemies.length) return true;
      if (op.op === 'dmgMarked' && enemies.some(u => G.O[u].dmg > 0 && might(G, G.O[u]) <= 2 * G.O[u].dmg)) return true;
      if (op.op === 'tempIt' && enemies.length) return true;
      if (op.op === 'stun' && G.sd && enemies.some(u => G.O[u].zone === 'bf' && G.O[u].bf === G.sd.bf)) return true;
      if (op.op === 'bounce' && enemies.some(u => C(G.O[u]).e >= 3)) return true;
    } else if (op.op === 'might' || op.op === 'buff' || op.op === 'grant' || op.op === 'mightX' || op.op === 'grantMight' || op.op === 'buffOr') {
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
  const mine = combatTotal(G, meAtt ? sideUnitsAt(G, bf, att) : enemyUnitsAt(G, bf, att).filter(o => isFriend(G, pi, o.ctl)), meAtt ? 'att' : 'def');
  const theirs = combatTotal(G, meAtt ? enemyUnitsAt(G, bf, att) : sideUnitsAt(G, bf, att), meAtt ? 'def' : 'att');
  return mine - theirs;
}
function botAction(G, pi) {
  if (G.win !== null) return null;
  if (G.pend && G.pend.pi === pi) {
    const P = G.pend, p = G.P[pi];
    if (P.kind === 'first') return { t: 'answer', first: true };
    if (P.kind === 'mull') return { t: 'answer', uids: p.hand.filter(u => C(G.O[u]).e >= 5).slice(0, 2) };
    if (P.kind === 'discard') return { t: 'answer', uids: botDiscard(G, pi, P.n, P.only) };
    if (P.kind === 'predict') return { t: 'answer', auto: true };
    if (P.kind === 'dmg') return { t: 'answer', auto: true };
    if (P.kind === 'target') return { t: 'answer', auto: true };
    if (P.kind === 'bfpick') return { t: 'answer', choice: P.options[0] };
    if (P.kind === 'choice') return { t: 'answer', choice: botChoice(G, pi, P) };
    if (P.kind === 'moveEq') return Object.assign({ t: 'answer' }, botMoveEq(G, pi, P));
    if (P.kind === 'dest') return { t: 'answer', auto: true };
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
      const tw = G.chain.length && G.chain[G.chain.length - 1].abil === 'temp' ? G.chain[G.chain.length - 1] : null; // start-of-turn Temporary expiry
      const keeps = tw && c.type === 'U' && unitsAt(G, o.bf, pi).every(x => (tw.ops[0].uids || []).includes(x.uid));
      if (opts.length && (c.type === 'U' ? ((G.sd && G.sd.bf === o.bf) || keeps) : spellGood(G, pi, c))) return { t: 'play', uid: o.uid, ...opts[0] };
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
  const hand = sources().concat(all(G, x => x.own === pi && ((x.zone === 'banish' && x.bpPi === pi) || (x.zone === 'trash' && C(x).type === 'U' && flowCost(G, x)))).map(x => x.uid)).map(u => G.O[u]);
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
      if (String(i).startsWith('equip')) continue;
      const a = abilsOf(G, o)[i];
      if (a.ops.length && !a.manual.length && a.ops.some(x => ['token', 'draw', 'buff', 'channel'].includes(x.op)) && !a.ops.some(x => x.op === 'add')) {
        if (a.ops.some(x => x.op === 'buff') && !all(G, u => inPlay(u) && isUnit(u) && u.ctl === pi && !u.buff).length) continue;
        return { t: 'ability', uid: o.uid, i };
      }
    }
  }
  // 3b. battlefield abilities that draw (Black Market) when the hand is low
  for (const x of bfAbilOptions(G, pi)) if (x.uid === undefined && G.P[pi].hand.length < 4) return { t: 'bfAbility', bf: x.bf };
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
    const dTot = combatTotal(G, D, 'def');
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
/* Scuttle Crab: may this seat see this facedown card's face right now? */
function canPeek(G, seat, o) { const k = G && G.P[seat] && G.P[seat].peekFd; return !!(o && o.fd && k && k.tn === G.tn && o.ctl === k.opp); }
function redact(G, seat, logN) {
  const V = JSON.parse(JSON.stringify(G));
  for (const u in V.O) {
    const o = V.O[u];
    if (o.zone === 'deck' || (o.zone === 'hand' && o.own !== seat) || (o.fd && o.own !== seat && !canPeek(G, seat, o))) o.c = HIDDEN;
  }
  if (G.pend && G.pend.kind === 'predict' && G.pend.pi === seat) for (const u of G.pend.cards) if (V.O[u]) V.O[u].c = G.O[u].c;
  if (G.pend && G.pend.kind === 'handpick' && G.pend.pi === seat) for (const u of G.pend.cards) if (V.O[u]) V.O[u].c = G.O[u].c;
  if (G.pend?.pi === seat) {
    const looked = G.pend.what === 'dig' ? G.pend.top : G.pend.what === 'revealPlay' ? G.pend.seen : [];
    for (const u of looked) if (V.O[u]) V.O[u].c = G.O[u].c;
  }
  for (const [pi, p] of V.P.entries()) {
    p.runeDeck = p.runeDeck.map(() => 0);
    if (pi !== seat) delete p.revealedHands;
  }
  if (V.noResp !== seat) V.noResp = null; // whether a player had a response is theirs alone
  if (V.pend && V.pend.pi !== seat) V.pend = { pi: V.pend.pi, kind: V.pend.kind, n: V.pend.n, cands: [], label: V.pend.what === 'dig' ? 'Looking at cards from the deck' : V.pend.label };
  if (logN) V.log = V.log.slice(-logN);
  delete V.rs;
  return V;
}
