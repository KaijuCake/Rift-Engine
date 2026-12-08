// Multiplayer checks: bot-vs-bot games of 3-player FFA (Skirmish), 4-player FFA (War) and 2v2 (Magma Chamber),
// plus rule assertions. Usage: node test/sim_multi.js [gamesPerFormat=30]
const RB = require('../engine.js'); RB.loadDB(require('../cards.json'));
const legends = RB.cards().filter(c => c.type === 'L');
const N = +process.argv[2] || 30;
const HIDDEN = RB.hiddenIdx();
let fails = 0;
function check(cond, msg) { if (!cond) { fails++; if (fails < 40) console.log('FAIL:', msg); } }
const clone = G => JSON.parse(JSON.stringify(G));
const decksFor = (n, g) => Array.from({ length: n }, (x, i) => RB.buildStarter(legends[(g * 5 + i * 7 + 1) % legends.length].i, g * 13 + i + 1));
const FORMATS = [
  { key: 'ffa3', n: 3, format: 'ffa', bfs: 3, target: 8 },
  { key: 'ffa4', n: 4, format: 'ffa', bfs: 3, target: 8 },
  { key: '2v2', n: 4, format: '2v2', bfs: 3, target: 11 },
];

/* ---------------------------------------------------------------- setup assertions */
// defaults and battlefield counts
{
  const G = RB.newGame(decksFor(2, 1), { seed: 5, bots: [true, true], first: 0 });
  check(G.format === 'duel' && G.n === 2 && G.target === 8 && G.bfs.length === 2, 'duel defaults / 2 battlefields');
  check(JSON.stringify(G.teams) === '[0,1]' && G.teamPts.length === 2, 'duel teams');
  const G3 = RB.newGame(decksFor(3, 1), { seed: 5, first: 1 });
  check(G3.format === 'ffa' && G3.n === 3 && G3.bfs.length === 3 && G3.names.length === 3 && G3.bots.length === 3, 'ffa default for 3 decks');
  let threw = false; try { RB.newGame(decksFor(3, 1), { format: '2v2' }); } catch (e) { threw = true; }
  check(threw, '2v2 with 3 decks is rejected');
}
for (const F of FORMATS) {
  for (let first = 0; first < F.n; first++) {
    const G = RB.newGame(decksFor(F.n, first + 3), { seed: 100 + first, bots: Array(F.n).fill(true), format: F.format, first });
    check(G.bfs.length === F.bfs, `${F.key}: ${F.bfs} battlefields (got ${G.bfs.length})`);
    if (F.n === 4) check(!G.bfs.some(b => b.owner === first), `${F.key}: first player's battlefield removed`);
    check(G.target === F.target, `${F.key}: victory score ${F.target}`);
    check(G.teamPts.length === (F.format === '2v2' ? 2 : F.n), `${F.key}: teamPts length`);
  }
}
// roll: n rolls, the high roller chooses, any seat can be picked
for (const F of [{ key: 'duel', n: 2, format: 'duel' }, ...FORMATS]) {
  for (let s = 0; s < 6; s++) {
    const G = RB.newGame(decksFor(F.n, s), { seed: 900 + s, bots: Array(F.n).fill(false), format: F.format });
    const r = G.roll.r, w = G.roll.w;
    check(Array.isArray(r) && r.length === F.n && r.every(x => x >= 1 && x <= 20), `${F.key}: roll has ${F.n} d20 results`);
    check(r[w] === Math.max(...r) && r.filter(x => x === r[w]).length === 1, `${F.key}: winner has the unique highest roll`);
    check(G.pend && G.pend.kind === 'first' && G.pend.pi === w && RB.actor(G) === w, `${F.key}: winner chooses`);
    for (let seat = 0; seat < F.n; seat++) {
      const H = clone(G); const res = RB.act(H, w, { t: 'answer', first: seat });
      check(res.ok && H.first === seat && H.pend && H.pend.kind === 'mull' && H.pend.pi === seat, `${F.key}: chooser picks seat ${seat}`);
    }
    let H = clone(G); RB.act(H, w, { t: 'answer', first: true }); check(H.first === w, `${F.key}: first:true = chooser`);
    H = clone(G); RB.act(H, w, { t: 'answer', first: false }); check(H.first === RB.nextSeat(H, w), `${F.key}: first:false = next seat`);
    H = clone(G); check(!!RB.act(H, w, { t: 'answer', first: F.n }).err && H.first === -1, `${F.key}: invalid seat rejected`);
  }
}
// opening turns: mulligan order, first player skips its draw (multiplayer), last player channels 3 runes
for (const F of [{ key: 'duel', n: 2, format: 'duel' }, ...FORMATS]) {
  for (const first of [0, F.n - 1]) {
    const G = RB.newGame(decksFor(F.n, 7), { seed: 77 + first, bots: Array(F.n).fill(false), format: F.format, first });
    for (let k = 0; k < F.n; k++) {
      const s = (first + k) % F.n;
      check(G.pend && G.pend.kind === 'mull' && G.pend.pi === s, `${F.key}: mulligan in turn order (seat ${s})`);
      RB.act(G, s, { t: 'answer', uids: [] });
    }
    for (let k = 0; k < F.n; k++) {
      const s = (first + k) % F.n, p = G.P[s];
      check(G.turn === s && G.tn === k + 1, `${F.key}: turn ${k + 1} is seat ${s} (got seat ${G.turn}, tn ${G.tn})`);
      const isFirst = k === 0, isLast = k === F.n - 1;
      const expHand = 4 + (F.n > 2 && isFirst ? 0 : 1);
      check(p.hand.length === expHand, `${F.key}: seat ${s} hand ${expHand} on its first turn (got ${p.hand.length})`);
      check(p.runes.length === (isLast ? 3 : 2), `${F.key}: seat ${s} channels ${isLast ? 3 : 2} runes on its first turn (got ${p.runes.length})`);
      RB.act(G, s, { t: 'end' });
    }
    check(G.turn === first && G.tn === F.n + 1, `${F.key}: rotation returns to the first player`);
  }
}
// helpers
{
  const G = RB.newGame(decksFor(4, 2), { seed: 3, format: '2v2', first: 1, bots: [true, true, true, true] });
  check(JSON.stringify(G.teams) === '[0,1,0,1]', '2v2 teams alternate');
  check(JSON.stringify(RB.opponents(G, 0)) === '[1,3]' && JSON.stringify(RB.opponents(G, 3)) === '[0,2]', '2v2 opponents in turn order');
  check(JSON.stringify(RB.allies(G, 1)) === '[3]' && JSON.stringify(RB.allies(G, 2)) === '[0]', '2v2 allies');
  check(RB.isEnemy(G, 0, 1) && !RB.isEnemy(G, 0, 2) && RB.nextSeat(G, 3) === 0, 'isEnemy / nextSeat');
  const F = RB.newGame(decksFor(4, 2), { seed: 3, format: 'ffa', first: 1 });
  check(JSON.stringify(RB.opponents(F, 2)) === '[3,0,1]' && RB.allies(F, 2).length === 0, 'ffa opponents');
}
// priority and showdown focus with 3 players (hand-built positions)
{
  const card = name => RB.cards().find(c => c.name === name).i;
  const runeC = RB.cards().find(c => c.type === 'R').i;
  const setup = () => {
    const G = RB.newGame(decksFor(3, 4), { seed: 41, bots: [false, false, false], format: 'ffa', first: 0 });
    for (let s = 0; s < 3; s++) RB.act(G, s, { t: 'answer', uids: [] });
    G.auto = [false, false, false];
    for (const p of G.P) p.runes = Array.from({ length: 6 }, () => ({ c: runeC, exh: false }));
    return G;
  };
  // the top item resolves once every other seat has passed in succession; a response restarts the round
  let G = setup();
  const sp = G.P[0].hand[0]; G.O[sp].c = card('Confront');
  const re = G.P[1].hand[0]; G.O[re].c = card('Angle Shot');
  const h0 = G.P[0].hand.length, h1 = G.P[1].hand.length;
  check(RB.act(G, 0, { t: 'play', uid: sp, dest: -1 }).ok && G.prio && G.prio.pi === 1 && G.prio.top === 0, 'cast: seat 1 gets priority');
  check(RB.act(G, 1, { t: 'play', uid: re, dest: -1 }).ok && G.chain.length === 2 && G.prio.pi === 2 && G.prio.top === 1, 'reaction: seat 2 gets priority');
  RB.act(G, 2, { t: 'pass' }); check(G.chain.length === 2 && G.prio.pi === 0, 'after seat 2 passes, seat 0 gets priority');
  RB.act(G, 0, { t: 'pass' }); check(G.chain.length === 1 && G.P[1].hand.length === h1, 'reaction resolves after both others pass');
  check(G.prio && G.prio.pi === 1 && G.prio.top === 0, 'priority round restarts for the remaining item');
  RB.act(G, 1, { t: 'pass' }); check(G.chain.length === 1, 'one pass is not enough with 3 players');
  RB.act(G, 2, { t: 'pass' }); check(G.chain.length === 0 && !G.prio && G.P[0].hand.length === h0, 'spell resolves after seats 1 and 2 pass');
  // combat: only the attacker and the defender get focus
  G = setup();
  const a = G.P[0].hand[0], d = G.P[1].hand[0];
  Object.assign(G.O[a], { c: card('Legion Rearguard'), zone: 'base', exh: false }); G.P[0].hand.splice(0, 1);
  Object.assign(G.O[d], { c: card('Legion Rearguard'), zone: 'bf', bf: 0, exh: false }); G.P[1].hand.splice(0, 1); G.bfs[0].ctrl = 1;
  check(RB.act(G, 0, { t: 'move', uids: [a], dest: 0 }).ok && G.sd && G.sd.combat && JSON.stringify(G.sd.inv) === '[0,1]', 'combat involves attacker and defender only');
  RB.act(G, 0, { t: 'pass' }); check(G.sd && G.sd.focus === 1, 'focus passes to the defender');
  RB.act(G, 1, { t: 'pass' }); check(!G.sd, 'combat resolves when both involved seats pass');
  // uncontested showdown: every opponent gets focus before the conquest
  G = setup();
  const b = G.P[0].hand[0]; Object.assign(G.O[b], { c: card('Legion Rearguard'), zone: 'base', exh: false }); G.P[0].hand.splice(0, 1);
  RB.act(G, 0, { t: 'move', uids: [b], dest: 1 });
  check(G.sd && !G.sd.combat && JSON.stringify(G.sd.inv) === '[0,1,2]', 'open showdown: all opponents involved');
  RB.act(G, 0, { t: 'pass' }); RB.act(G, 1, { t: 'pass' }); check(G.sd && G.sd.focus === 2, 'focus reaches seat 2');
  RB.act(G, 2, { t: 'pass' }); check(!G.sd && G.bfs[1].ctrl === 0 && G.P[0].pts === 1 && G.teamPts[0] === 1, 'conquer scores 1');
  // 2v2: a seat can't move onto a battlefield its teammate holds
  const T = RB.newGame(decksFor(4, 4), { seed: 43, bots: [false, false, false, false], format: '2v2', first: 0 });
  for (let s = 0; s < 4; s++) RB.act(T, s, { t: 'answer', uids: [] });
  const t0 = T.P[0].hand[0], t2 = T.P[2].hand[0];
  Object.assign(T.O[t0], { c: card('Legion Rearguard'), zone: 'base', exh: false }); T.P[0].hand.splice(0, 1);
  Object.assign(T.O[t2], { c: card('Legion Rearguard'), zone: 'bf', bf: 0, exh: false }); T.P[2].hand.splice(0, 1); T.bfs[0].ctrl = 2;
  check(!RB.moveOptions(T, 0, t0).includes(0) && RB.moveOptions(T, 0, t0).includes(1), '2v2: teammate-held battlefield is not a move option');
  check(!!RB.act(T, 0, { t: 'move', uids: [t0], dest: 0 }).err, '2v2: moving onto a teammate is rejected');
  // 2v2 burn out: an opponent's team scores
  const p1 = T.P[1]; p1.trash = p1.deck.splice(0); p1.trash.forEach(u => { T.O[u].zone = 'trash'; });
  const before = T.teamPts.slice();
  RB.act(T, 1, { t: 'manual', op: 'draw', n: 1 }); // seat 1 draws from an empty deck
  check(T.teamPts[0] === before[0] + 1 && T.teamPts[1] === before[1], '2v2: burn out gives the opposing team 1 point');
}
// redact hides hands / decks / rune decks / face-down cards of other seats (spectator: all hands)
function checkRedact(G, tag) {
  for (let seat = -1; seat < G.n; seat++) {
    const V = RB.redact(G, seat, 20);
    for (const u in G.O) {
      const o = G.O[u], v = V.O[u];
      if (o.zone === 'deck') check(v.c === HIDDEN, `${tag}: deck card visible to seat ${seat}`);
      if (o.zone === 'hand' && o.own !== seat) check(v.c === HIDDEN, `${tag}: seat ${o.own}'s hand visible to seat ${seat}`);
      if (o.zone === 'hand' && o.own === seat) check(v.c === o.c, `${tag}: own hand hidden from seat ${seat}`);
      if (o.fd && o.own !== seat) check(v.c === HIDDEN, `${tag}: face-down card visible to seat ${seat}`);
    }
    check(V.P.every(p => p.runeDeck.every(x => x === 0)), `${tag}: rune deck order visible`);
    check(V.rs === undefined && V.log.length <= 20, `${tag}: rng / log trimmed`);
  }
}

/* ---------------------------------------------------------------- bot games */
const results = {};
for (const F of FORMATS) {
  const st = results[F.key] = { games: 0, winners: 0, cap: 0, stalls: 0, errors: 0, turns: 0, rounds: 0, seatWins: Array(F.n).fill(0), posWins: Array(F.n).fill(0), teamWins: Array(F.format === '2v2' ? 2 : F.n).fill(0), winScore: 0, ms: 0, combats: 0, burns: 0, multiDef: 0 };
  const cap = 60 * F.n;
  const t0 = Date.now();
  for (let g = 0; g < N; g++) {
    const G = RB.newGame(decksFor(F.n, g + 11 * F.n), { seed: g * 7919 + F.n * 31 + (F.format === '2v2' ? 5 : 0), bots: Array(F.n).fill(true), format: F.format, names: Array.from({ length: F.n }, (x, i) => 'P' + i) });
    let steps = 0, lastTn = -1; const order = [];
    try {
      while (G.win === null && steps < 40000 && G.tn < cap) {
        if (!RB.botStep(G)) { st.stalls++; console.log('stall', F.key, g, 'tn', G.tn, 'actor', RB.actor(G), JSON.stringify(G.pend), !!G.prio, !!G.sd); break; }
        steps++;
        if (G.tn !== lastTn && G.tn > 0) { order.push(G.turn); lastTn = G.tn; }
        // team scores add up / mirror personal points
        if (F.format === '2v2') check([0, 1].every(t => G.teamPts[t] === G.P.reduce((s, p, i) => s + (G.teams[i] === t ? p.pts : 0), 0)), `${F.key} g${g}: team scores add up`);
        else check(G.P.every((p, i) => G.teamPts[i] === p.pts), `${F.key} g${g}: teamPts mirror seat points`);
        // teammates never share a battlefield; nobody attacks a teammate
        G.bfs.forEach((b, i) => {
          const seats = [...new Set(RB.unitsAt(G, i).map(o => o.ctl))];
          check(!seats.some(a => seats.some(c => a !== c && !RB.isEnemy(G, a, c))), `${F.key} g${g}: teammates share battlefield ${i}`);
        });
        if (G.sd) check(G.sd.att === G.turn && !G.sd.inv.some(q => q !== G.sd.att && !RB.isEnemy(G, q, G.sd.att)), `${F.key} g${g}: showdown attacker is the turn player and no teammate is involved`);
        if (steps % 150 === 0) checkRedact(G, `${F.key} g${g} step ${steps}`);
      }
    } catch (e) { st.errors++; console.log('ERR', F.key, g, e.stack.split('\n').slice(0, 4).join(' | ')); }
    if (steps >= 40000) { st.stalls++; console.log('step cap', F.key, g); }
    st.games++; st.turns += G.tn; st.rounds += G.tn / F.n;
    st.combats += G.log.filter(l => / attacks with /.test(l.t)).length;
    st.multiDef += G.log.filter(l => / attacks with .*\(.* and .*\)\.$/.test(l.t)).length;
    st.burns += G.log.filter(l => / burns out/.test(l.t)).length;
    if (G.win !== null) {
      st.winners++; st.seatWins[G.win]++; st.teamWins[G.winTeam]++; st.posWins[(G.win - G.first + F.n) % F.n]++;
      const sc = G.teamPts[G.winTeam]; st.winScore += sc;
      check(G.teams[G.win] === G.winTeam && G.teams.indexOf(G.winTeam) === G.win, `${F.key} g${g}: win is the first seat of the winning team`);
      check(sc >= G.target && G.teamPts.every((x, t) => t === G.winTeam || x < sc), `${F.key} g${g}: winner has >= target and strictly more than every opponent`);
    } else if (G.tn >= cap) st.cap++;
    // rotation through all seats starting with the first player
    check(order.every((s, k) => s === (G.first + k) % F.n), `${F.key} g${g}: turn order rotates through seats`);
    check(new Set(order).size === F.n || G.win !== null, `${F.key} g${g}: every seat took a turn`);
    checkRedact(G, `${F.key} g${g} end`);
  }
  st.ms = Date.now() - t0;
}
for (const k in results) {
  const s = results[k];
  console.log(`${k.padEnd(5)} games ${s.games}  winners ${s.winners}  turn-cap ${s.cap}  stalls ${s.stalls}  errors ${s.errors}  avg turns ${(s.turns / s.games).toFixed(1)} (rounds ${(s.rounds / s.games).toFixed(1)})  avg winning score ${(s.winScore / Math.max(1, s.winners)).toFixed(1)}  seat wins ${JSON.stringify(s.seatWins)}  wins by turn position ${JSON.stringify(s.posWins)}  team wins ${JSON.stringify(s.teamWins)}  combats/game ${(s.combats / s.games).toFixed(1)}  multi-defender combats ${s.multiDef}  burn-outs ${s.burns}  ${s.ms}ms`);
  check(s.errors === 0 && s.stalls === 0, `${k}: no errors or stalls`);
  check(s.winners + s.cap === s.games, `${k}: every game ends with a winner or the turn cap`);
  check(s.cap <= Math.ceil(s.games * 0.1), `${k}: turn cap rarely hit`);
}
console.log(fails ? `${fails} check(s) FAILED` : 'all multiplayer checks passed');
process.exit(fails ? 1 : 0);
