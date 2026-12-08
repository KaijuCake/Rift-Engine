// Targeted rules checks: auto-pay, additional costs, Repeat, triggers, hand-tool limits. Usage: node test/rules.js
const RB = require('../engine.js'); RB.loadDB(require('../cards.json'));
let fails = 0, n = 0;
function check(cond, msg) { n++; if (!cond) { fails++; console.log('FAIL:', msg); } }
const byName = name => { const c = RB.cards().find(x => x.name === name); if (!c) throw new Error('no card ' + name); return c; };
const runeOf = d => RB.cards().find(c => c.type === 'R' && c.dom[0] === d).i;
const legends = RB.cards().filter(c => c.type === 'L');
// a 2-player game in the main phase, seat 0 to act, both humans with auto-pass off
function setup(opts) {
  opts = opts || {};
  const G = RB.newGame([RB.buildStarter(legends[0].i, 1), RB.buildStarter(legends[1].i, 2)], { seed: 11, bots: [false, false], first: 0 });
  G.auto = [false, false];
  RB.act(G, 0, { t: 'answer', uids: [] }); RB.act(G, 1, { t: 'answer', uids: [] });
  return G;
}
function give(G, pi, name, zone) {
  // turn a card from pi's deck into `name` and put it in `zone` (hand / base)
  const p = G.P[pi], u = p.deck.pop(), o = G.O[u];
  o.c = byName(name).i; o.zone = zone || 'hand'; o.own = pi; o.ctl = pi; o.exh = false;
  if (o.zone === 'hand') p.hand.push(u);
  return o;
}
function runes(G, pi, list) { G.P[pi].runes = list.map(d => ({ c: runeOf(d), exh: false })); }
const opts = (G, pi, o) => RB.playOptions(G, pi, o.uid);
const tokens = (G, pi) => Object.values(G.O).filter(o => o.tok && o.ctl === pi && (o.zone === 'base' || o.zone === 'bf')).length;

/* auto-pay: a rune can exhaust for energy and recycle for power in one payment */
{
  const G = setup(); runes(G, 0, Array(6).fill('Fury'));
  const plan = RB.planPay(G, 0, { e: 6, reqs: [{ doms: ['Fury'], n: 1 }] });
  check(plan && plan.exhaust.length === 6 && plan.recycle.length === 1, '6 energy + 1 power payable with 6 runes');
  check(!RB.planPay(G, 0, { e: 7, reqs: [] }), '7 energy not payable with 6 runes');
  G.P[0].runes[0].exh = true;
  const plan2 = RB.planPay(G, 0, { e: 5, reqs: [{ doms: ['Fury'], n: 1 }] });
  check(plan2 && plan2.recycle[0] === 0, 'power recycles an exhausted rune first');
}
/* optional resource additional cost with a paid effect */
{
  const G = setup(); const o = give(G, 0, 'Clockwork Keeper'); const c = RB.card(o.c);
  runes(G, 0, Array(c.e + 2).fill('Calm'));
  const os = opts(G, 0, o);
  check(os.some(x => x.addl) && os.some(x => !x.addl), 'Clockwork Keeper offers play with and without the additional cost');
  const h0 = G.P[0].hand.length;
  const r = RB.act(G, 0, Object.assign({ t: 'play', uid: o.uid }, os.find(x => x.addl && x.dest === 'base')));
  check(r.ok, 'Clockwork Keeper with additional cost plays: ' + r.err);
  check(G.P[0].hand.length === h0, 'paid Clockwork Keeper draws 1 (hand back to ' + h0 + ', got ' + G.P[0].hand.length + ')');
}
/* mandatory additional cost: Cruel Patron needs a friendly unit to kill */
{
  const G = setup(); const o = give(G, 0, 'Cruel Patron'); runes(G, 0, Array(8).fill(RB.card(o.c).dom[0]));
  check(opts(G, 0, o).length === 0, 'Cruel Patron unplayable with no friendly unit');
  const victim = give(G, 0, 'Clockwork Keeper', 'base');
  const os = opts(G, 0, o);
  check(os.length && os.every(x => x.addl), 'Cruel Patron only offers the additional-cost play');
  RB.act(G, 0, Object.assign({ t: 'play', uid: o.uid }, os[0]));
  if (G.pend && G.pend.kind === 'target') RB.act(G, 0, { t: 'answer', uids: [victim.uid] });
  check(victim.zone === 'trash', 'Cruel Patron killed the friendly unit (zone ' + victim.zone + ')');
}
/* Repeat: Desert's Call makes two tokens */
{
  const G = setup(); const o = give(G, 0, "Desert's Call"); const c = RB.card(o.c);
  runes(G, 0, Array(c.e + 4).fill(c.dom[0] || 'Fury'));
  const os = opts(G, 0, o);
  check(os.some(x => x.repeat), "Desert's Call offers Repeat");
  RB.act(G, 0, Object.assign({ t: 'play', uid: o.uid }, os.find(x => x.repeat)));
  RB.act(G, 1, { t: 'pass' });
  check(tokens(G, 0) === 2, "Repeat Desert's Call makes 2 tokens (got " + tokens(G, 0) + ')');
}
/* "instead": Ruthless Strike deals 5 when the discard is paid */
{
  const G = setup(); const o = give(G, 0, 'Ruthless Strike'); const c = RB.card(o.c);
  runes(G, 0, Array(c.e + 2).fill(c.dom[0]));
  const foe = give(G, 1, 'Cruel Patron', 'base'); foe.zone = 'bf'; foe.bf = 0; foe.mb = 9;
  const os = opts(G, 0, o).filter(x => x.addl);
  check(os.length === 1, 'Ruthless Strike has an additional-cost play');
  RB.act(G, 0, Object.assign({ t: 'play', uid: o.uid }, os[0]));
  if (G.pend && G.pend.kind === 'discard') RB.act(G, 0, { t: 'answer', uids: [G.P[0].hand[0]] });
  RB.act(G, 1, { t: 'pass' });
  if (G.pend && G.pend.kind === 'target') RB.act(G, 0, { t: 'answer', uids: [foe.uid] });
  check(foe.dmg === 5, 'paid Ruthless Strike deals 5 (got ' + foe.dmg + ')');
}

/* Diana Lunari: showdown-begins trigger offers to pay {1} to predict, then reveals/draws a spell */
{
  const G = setup(); const d = give(G, 0, 'Diana, Lunari', 'base'); if (!d) { check(false, 'Diana Lunari found'); } else {
  runes(G, 0, ['Calm', 'Calm', 'Calm']);
  const foe = give(G, 1, 'Clockwork Keeper', 'base'); foe.zone = 'bf'; foe.bf = 0;
  const mv = (RB.moveOptions(G, 0, d.uid).includes(0) ? { t: 'move', uids: [d.uid], dest: 0 } : null);
  check(!!mv, 'Diana can move to the occupied battlefield');
  if (mv) RB.act(G, 0, mv);
  let saw = false;
  for (let i = 0; i < 6 && G.pend; i++) { if (G.pend.kind === 'choice') { saw = true; RB.act(G, G.pend.pi, { t: 'answer', choice: 0 }); } else break; }
  check(saw, 'Diana showdown trigger asks to pay and predict');
  check(G.log.some(l => /reveals/.test(l.t)), 'Diana reveals the top card');
  } }
/* Baron Nashor: creates Baron Pit, can't be chosen by enemy spells */
{
  const G = setup(); const b = give(G, 0, 'Baron Nashor'); const c = RB.card(b.c);
  runes(G, 0, Array(c.e + 4).fill(c.dom[0] || 'Fury'));
  const n0 = G.bfs.length; const os = opts(G, 0, b);
  check(os.length > 0, 'Baron Nashor is playable');
  RB.act(G, 0, Object.assign({ t: 'play', uid: b.uid }, os[0]));
  check(G.bfs.length === n0 + 1 && RB.card(G.bfs[n0].c).name === 'Baron Pit', 'Baron Pit added to the board');
  check(b.zone === 'bf' && b.bf === n0, 'Baron enters at Baron Pit');
  const s = give(G, 1, 'Ruthless Strike'); const sc = RB.card(s.c); runes(G, 1, Array(sc.e + 2).fill(sc.dom[0]));
  const cands = RB.cands(G, { op: 'damage', t: { kinds: ['U'], side: 'enemy' }, ctl: 1, src: s.uid });
  if (cands) check(!cands.includes(b.uid), 'enemy spells cannot target Baron');
  const u = give(G, 0, 'Clockwork Keeper', 'base'); u.zone = 'bf'; u.bf = 0; u.exh = false;
  check(RB.moveOptions(G, 0, u.uid).includes(n0), 'units can move to Baron Pit from anywhere');
}
/* power pooling, hand-tool limits */
{
  const G = setup(); runes(G, 0, ['Fury', 'Calm']);
  const r1 = RB.act(G, 0, { t: 'rune', i: 0, mode: 'exh' });
  check(r1.ok && G.P[0].pool.e === 1, 'exhausting a rune adds 1 energy to the pool');
  const r2 = RB.act(G, 0, { t: 'rune', i: 1, mode: 'rec' });
  check(r2.ok && G.P[0].pool.p.Calm === 1 && G.P[0].runes.length === 1, 'recycling a rune adds its power to the pool');
  const foe = give(G, 1, 'Clockwork Keeper', 'base');
  const r3 = RB.act(G, 0, { t: 'manual', op: 'kill', uid: foe.uid });
  check(!!r3.err && foe.zone === 'base', 'hand tools refuse an opponent card');
  const mine = give(G, 0, 'Clockwork Keeper', 'base');
  check(RB.act(G, 0, { t: 'manual', op: 'dmg', uid: mine.uid, n: 1 }).ok && mine.dmg === 1, 'hand tools still work on your own card');
  G.handAllow = { 0: 'Test card' };
  check(RB.act(G, 0, { t: 'manual', op: 'dmg', uid: foe.uid, n: 1 }).ok && foe.dmg === 1, 'a by-hand effect unlocks hand tools on opponent cards');
}
/* activated abilities use the chain and open a response window */
{
  const G = setup(); const u = give(G, 0, 'Ultrasoft Poro', 'base');
  const ai = RB.abilityOptions(G, 0, u.uid).find(i => i !== 'equip');
  check(ai !== undefined, 'Ultrasoft Poro ability is usable');
  const t0 = tokens(G, 0);
  const r = RB.act(G, 0, { t: 'ability', uid: u.uid, i: ai });
  check(r.ok && G.chain.length === 1 && G.chain[0].abil === ai && !!G.prio && G.prio.pi === 1, 'the ability waits on the chain and the opponent gets priority');
  check(tokens(G, 0) === t0, 'nothing resolves before the opponent passes');
  for (let k = 0; k < 4 && G.prio; k++) RB.act(G, G.prio.pi, { t: 'pass' });
  check(!G.chain.length && tokens(G, 0) > t0, 'the ability resolves after both pass');
}
/* combat: when both sides survive, the attackers go back to base */
{
  const G = setup(); const a = give(G, 0, 'Kadregrin the Infernal', 'base'); const d = give(G, 1, 'Tryndamere, Barbarian', 'base');
  d.zone = 'bf'; d.bf = 0; G.bfs[0].ctrl = 1;
  check(RB.moveOptions(G, 0, a.uid).includes(0), 'attacker can move in');
  RB.act(G, 0, { t: 'move', uids: [a.uid], dest: 0 });
  a.stun = true; // a stunned attacker deals no damage, so both sides survive
  for (let k = 0; k < 12 && (G.prio || G.pend || G.sd); k++) { if (G.prio || !G.pend) RB.act(G, G.prio ? G.prio.pi : G.sd.focus, { t: 'pass' }); else if (G.pend.kind === 'choice') RB.act(G, G.pend.pi, { t: 'answer', choice: 0 }); else RB.act(G, G.pend.pi, { t: 'answer', uids: [] }); }
  check(a.zone === 'base' && d.zone === 'bf' && G.log.some(l => /fall back/.test(l.t)), 'surviving attackers fall back to base, defenders stay');
}
/* Elder Dragon: on play, deal 1 to up to one enemy unit per location; any damage you deal kills enemy units */
{
  const G = setup(); const ed = give(G, 0, 'Elder Dragon'); runes(G, 0, Array(12).fill('Body'));
  const big = give(G, 1, 'Kadregrin the Infernal', 'base'); const mid = give(G, 1, 'Tryndamere, Barbarian', 'base'); mid.zone = 'bf'; mid.bf = 0; G.bfs[0].ctrl = 1;
  const mine = give(G, 0, 'Clockwork Keeper', 'base');
  const po = opts(G, 0, ed).find(x => x.dest === 'base');
  check(!!po, 'Elder Dragon is playable to base');
  check(RB.act(G, 0, Object.assign({ t: 'play', uid: ed.uid }, po)).ok, 'Elder Dragon resolves its play');
  check((G.vfx || []).some(e => e.k === 'elder' && e.uid === ed.uid), 'Elder Dragon entrance event for every viewer');
  const picks = [];
  for (let k = 0; k < 6 && G.pend && G.pend.kind === 'target'; k++) { picks.push(G.pend.cands.slice()); RB.act(G, 0, { t: 'answer', uids: [G.pend.cands[0]] }); }
  check(picks.length === 2 && picks.every(c => c.length === 1), 'one target choice per location with an enemy unit (their base, the battlefield)');
  check(!picks.flat().includes(mine.uid), 'friendly units are never offered');
  check(big.zone === 'trash' && mid.zone === 'trash', 'one damage kills enemy units while Elder Dragon is in play');
  check((G.vfx || []).filter(e => e.k === 'burn').length === 2 && G.log.some(l => /Elder Dragon burns/.test(l.t)), 'each execute is logged and burns on screen');
  // damage from someone without Elder Dragon still needs to be lethal
  const G2 = setup(); const u = give(G2, 1, 'Kadregrin the Infernal', 'base'); const ed2 = give(G2, 1, 'Elder Dragon', 'base');
  G2.manualOk = true; u.dmg = 1; u.by = [0]; RB.settle && RB.settle(G2);
  check(u.zone === 'base', 'a 1-damage hit from a player without Elder Dragon does not kill');
}
module.exports = { setup, give, runes, byName, check, opts };
if (require.main === module) { console.log(`${n - fails}/${n} rules checks passed`); if (fails) process.exitCode = 1; }
