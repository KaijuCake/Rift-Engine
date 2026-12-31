// Dec 31: Tricksy Tentacles and Bard, Mercurial move any number of units to one place.
// Tricksy: enemy units with the same controller, 8 might or less in all, to a single location.
// Bard: if you exhaust your legend as he's played, any number of your units to an open battlefield.
// Usage: node test/movemany.js
const { RB, check, setup, give, runes, settleChain, cast } = require('./cards.js');
let n0 = 0; const ok = (c, m) => { n0++; check(c, m); if (c) console.log('ok   ' + m); };
const at = (G, pi, name, bf) => { const o = give(G, pi, name, bf === 'base' ? 'base' : 'bf'); if (bf !== 'base') o.bf = bf; return o; };
const plainU = m => RB.cards().find(c => c.type === 'U' && c.m === m && !(c.text || '').trim()) || RB.cards().find(c => c.type === 'U' && c.m === m && !c.kwl.length && !(c.fx.statics || []).length);
const drain = G => { for (let k = 0; k < 20 && (G.prio || G.pend); k++) { if (G.pend) break; RB.act(G, G.prio.pi, { t: 'pass' }); } };
const where = o => o.zone === 'bf' ? 'bf' + o.bf : o.zone;
{ // Tricksy: three enemy units, 2 + 3 + 2 = 7 might, at one battlefield, all sent to one place
  const G = setup(); G.phase = 'main'; G.turn = 0; runes(G, 0, ['Calm', 'Calm', 'Calm', 'Calm']);
  const a = at(G, 1, plainU(2).name, 0), b = at(G, 1, plainU(3).name, 0), c = at(G, 1, plainU(2).name, 0), big = at(G, 1, plainU(5).name, 0);
  const sp = give(G, 0, 'Tricksy Tentacles'); cast(G, 0, sp, x => !x.hide);
  const P = G.pend;
  ok(P && P.kind === 'target' && P.n > 1 && P.upTo && P.sameCtl && P.maxTotM === 8, `Tricksy Tentacles asks for any number of enemy units, one controller, 8 might in all (n ${P && P.n}, cap ${P && P.maxTotM})`);
  const inBase = at(G, 1, plainU(1).name, 'base'); ok(P && [a, b, c, big].every(o => P.cands.includes(o.uid)), 'their units can be picked');
  const r = RB.act(G, 0, { t: 'answer', uids: [a.uid, b.uid, big.uid] });
  ok(r && r.err && G.pend, `10 might in all is refused (${r && r.err})`);
  RB.act(G, 0, { t: 'answer', uids: [a.uid, b.uid, c.uid] }); settleChain(G);
  const D = G.pend;
  ok(D && D.kind === 'dest' && (D.uids || []).length === 3, `one question asks where all three go (${D && D.kind} ${D && (D.uids || []).length})`);
  ok(D && !D.dests.includes(0) && D.dests.includes(1) && D.dests.includes('base'), `they can go to the other battlefield or base (${D && D.dests.join(',')})`);
  if (D) RB.act(G, 0, { t: 'answer', dest: 1 });
  ok([a, b, c].every(o => where(o) === 'bf1') && where(big) === 'bf0', `all three move together, the 5 stays (${[a, b, c, big].map(where).join(', ')})`);
}
{ // units at two places: the one place they share is used without asking
  const G = setup(); G.phase = 'main'; G.turn = 0; runes(G, 0, ['Calm', 'Calm', 'Calm', 'Calm']);
  const a = at(G, 1, plainU(2).name, 0), b = at(G, 1, plainU(2).name, 'base');
  const sp = give(G, 0, 'Tricksy Tentacles'); cast(G, 0, sp, x => !x.hide);
  RB.act(G, 0, { t: 'answer', uids: [a.uid, b.uid] }); settleChain(G);
  ok(!G.pend && where(a) === 'bf1' && where(b) === 'bf1', `one from a battlefield and one from base both land on the other battlefield (${where(a)}, ${where(b)})`);
}
{ // two controllers can't be mixed (3 players)
  const G = RB.newGame([0, 1, 2].map(k => RB.buildStarter(RB.cards().filter(c => c.type === 'L')[k].i, k + 1)), { seed: 5, bots: [false, false, false], first: 0, format: 'ffa' });
  G.auto = [false, false, false]; for (let k = 0; k < 3; k++) if (G.pend) RB.act(G, G.pend.pi, { t: 'answer', uids: [] });
  G.pend = null; G.prio = null; G.phase = 'main'; G.turn = 0; runes(G, 0, ['Calm', 'Calm', 'Calm', 'Calm']);
  const a = at(G, 1, plainU(2).name, 0), b = at(G, 2, plainU(2).name, 0);
  const sp = give(G, 0, 'Tricksy Tentacles'); cast(G, 0, sp, x => !x.hide);
  const r = G.pend && G.pend.kind === 'target' ? RB.act(G, 0, { t: 'answer', uids: [a.uid, b.uid] }) : null;
  ok(r && r.err, `units of two different opponents are refused (${r && r.err})`);
}
{ // a bot casting Tricksy keeps to one controller and the cap
  const G = setup(); G.phase = 'main'; G.turn = 0; G.bots = [true, false]; runes(G, 0, ['Calm', 'Calm', 'Calm', 'Calm']);
  const e0 = 0; const e = [at(G, 1, plainU(3).name, 0), at(G, 1, plainU(3).name, 0), at(G, 1, plainU(3).name, 1)];
  const sp = give(G, 0, 'Tricksy Tentacles'); cast(G, 0, sp, x => !x.hide);
  if (G.pend) RB.act(G, 0, { t: 'answer', auto: true }); settleChain(G); if (G.pend) RB.act(G, 0, { t: 'answer', auto: true });
  const moved = e.filter((o, k) => where(o) !== ['bf0', 'bf0', 'bf1'][k]); if (!moved.length) console.log('  ', e.map(where), G.pend && G.pend.kind, G.log.slice(-4).map(l => l.t || l.m || JSON.stringify(l)).join(' | '));
  ok(moved.length >= 1 && moved.reduce((s, o) => s + RB.might(G, o), 0) <= 8, `the bot moves units under the cap (${moved.length} moved)`);
}
{ // Bard, Mercurial with his extra cost: two of your units, one in base and one at a battlefield, to the open battlefield
  const G = setup(); G.phase = 'main'; G.turn = 0; runes(G, 0, ['Mind', 'Mind', 'Mind', 'Mind', 'Mind']);
  G.bfs[1].ctrl = null;
  const foe = at(G, 1, plainU(2).name, 0); G.bfs[0].ctrl = 1;
  const x = at(G, 0, plainU(2).name, 'base'), y = at(G, 0, plainU(3).name, 'base');
  const bard = give(G, 0, 'Bard, Mercurial');
  const os = RB.playOptions(G, 0, bard.uid);
  ok(os.some(o => o.addl), `Bard offers the extra cost of exhausting your legend (${os.length} ways)`);
  cast(G, 0, bard, o => o.addl); drain(G);
  const P = G.pend;
  ok(P && P.kind === 'target' && P.n > 1 && P.upTo, `Bard asks for any number of your units (${P && P.kind} n ${P && P.n})`);
  if (P) { RB.act(G, 0, { t: 'answer', uids: [x.uid, y.uid] }); drain(G); }
  if (G.pend && G.pend.kind === 'dest') RB.act(G, 0, { t: 'answer', dest: G.pend.dests[0] });
  ok(where(x) === 'bf1' && where(y) === 'bf1', `both go to the open battlefield, not the one the enemy holds (${where(x)}, ${where(y)})`);
  ok(G.O[G.P[0].legend].exh, 'the legend was exhausted to pay');
}
{ // Bard without the extra cost moves nothing
  const G = setup(); G.phase = 'main'; G.turn = 0; runes(G, 0, ['Mind', 'Mind', 'Mind', 'Mind', 'Mind']);
  const x = at(G, 0, plainU(2).name, 'base'); const bard = give(G, 0, 'Bard, Mercurial');
  cast(G, 0, bard, o => !o.addl && !o.accel && !o.hide); drain(G);
  ok(!G.pend && where(x) === 'base', 'played without exhausting the legend, nothing moves');
}
console.log(n0 + ' checks');
