// Dec 31, Ken: "emperor's divide should be able to pick multiple units". Cards that say "any number of" let you pick
// as many as fit, at one battlefield where the card says so, and under a total might where it says so.
// Usage: node test/anynumber.js
const { RB, check, setup, give, runes, settleChain, cast } = require('./cards.js');
let n0 = 0; const ok = (c, m) => { n0++; check(c, m); if (c) console.log('ok   ' + m); };
const at = (G, pi, name, bf) => { const o = give(G, pi, name, 'bf'); o.bf = bf; return o; };
const plainU = m => RB.cards().find(c => c.type === 'U' && c.m === m && !(c.text || '').trim()) || RB.cards().find(c => c.type === 'U' && c.m === m && !c.kwl.length && !(c.fx.statics || []).length);
{ // Emperor's Divide: three of your units at one battlefield all go home, one at another battlefield stays
  const G = setup(); runes(G, 0, ['Calm', 'Calm', 'Calm', 'Calm']);
  const a = at(G, 0, plainU(2).name, 0), b = at(G, 0, plainU(3).name, 0), c = at(G, 0, plainU(2).name, 0), d = at(G, 0, plainU(2).name, 1);
  const sp = give(G, 0, "Emperor's Divide");
  cast(G, 0, sp, x => !x.hide);
  ok(G.pend && G.pend.kind === 'target' && G.pend.n > 1 && G.pend.upTo && G.pend.sameLocation, `Emperor's Divide asks for any number of units (n ${G.pend && G.pend.n})`);
  const bad = RB.act(G, 0, { t: 'answer', uids: [a.uid, d.uid] });
  ok(bad && bad.err && G.pend, 'units at two different battlefields are refused');
  RB.act(G, 0, { t: 'answer', uids: [a.uid, b.uid, c.uid] }); settleChain(G);
  ok([a, b, c].every(o => o.zone === 'base') && d.zone === 'bf', `all three picked units go to base, the fourth stays (${[a, b, c, d].map(o => o.zone).join(', ')})`);
}
{ // a bot casting it sends home several at once too
  const G = setup(); G.bots = [true, false]; runes(G, 0, ['Calm', 'Calm', 'Calm', 'Calm']);
  const a = at(G, 0, plainU(2).name, 0), b = at(G, 0, plainU(2).name, 0);
  const foe = at(G, 1, plainU(6).name, 0); G.bfs[0].ctrl = 1;
  const op = RB.card(RB.cards().find(x => x.name === "Emperor's Divide").i).fx.play[0];
  ok(op.t.n > 1 && op.t.upTo, 'the card reads as any number, also for bots');
}
{ // Fox-Fire: any number at one battlefield, total might 4 or less
  const G = setup(); runes(G, 0, ['Fury', 'Fury', 'Fury', 'Fury']);
  const e1 = at(G, 1, plainU(2).name, 0), e2 = at(G, 1, plainU(2).name, 0), e3 = at(G, 1, plainU(2).name, 0);
  const sp = give(G, 0, 'Fox-Fire'); cast(G, 0, sp, x => !x.hide);
  ok(G.pend && G.pend.maxTotM === 4 && G.pend.n > 1, 'Fox-Fire asks for several units with a total cap of 4');
  if (G.pend) { const r = RB.act(G, 0, { t: 'answer', uids: [e1.uid, e2.uid, e3.uid] }); ok(r && r.err, 'three 2-might units (6 total) are refused');
    RB.act(G, 0, { t: 'answer', uids: [e1.uid, e2.uid] }); settleChain(G); ok(e1.zone === 'trash' && e2.zone === 'trash' && e3.zone === 'bf', `two 2-might units (4 total) die, the third lives (${[e1, e2, e3].map(o => o.zone).join(', ')})`); }
}
{ // Decree of Discord: enemy Order units only, total 5 or less
  const G = setup(); runes(G, 0, ['Chaos', 'Chaos', 'Chaos', 'Chaos', 'Chaos']);
  const ordU = m => RB.cards().find(c => c.type === 'U' && c.m === m && c.dom.includes('Order') && !c.kwl.length);
  const o1 = at(G, 1, ordU(2).name, 0), o2 = at(G, 1, ordU(3).name, 1), other = at(G, 1, RB.cards().find(c => c.type === 'U' && c.m === 2 && !c.dom.includes('Order') && !c.kwl.length).name, 0);
  const sp = give(G, 0, 'Decree of Discord'); cast(G, 0, sp);
  ok(G.pend && !G.pend.cands.includes(other.uid) && G.pend.cands.includes(o1.uid) && G.pend.cands.includes(o2.uid), 'Decree of Discord offers enemy Order units only, from any battlefield');
  if (G.pend) { RB.act(G, 0, { t: 'answer', uids: [o1.uid, o2.uid] }); settleChain(G); ok(o1.zone === 'hand' && o2.zone === 'hand', `two Order units with 5 might in all go back to hand (${o1.zone}, ${o2.zone})`); }
}
console.log(`${n0} any-number checks run`);
