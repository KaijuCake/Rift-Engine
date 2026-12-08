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

/* combat damage: the attacker picks the order, lethal in full before the next unit, Tank first */
{
  const G = setup();
  const a = give(G, 0, 'Kadregrin the Infernal', 'base'); a.mb = 5;
  const d1 = give(G, 1, 'Clockwork Keeper', 'base'), d2 = give(G, 1, 'Clockwork Keeper', 'base'), tk = give(G, 1, 'Lecturing Yordle', 'base');
  for (const [o, m] of [[d1, 3], [d2, 3], [tk, 2]]) { o.mb = m; o.zone = 'bf'; o.bf = 0; }
  G.bfs[0].ctrl = 1;
  RB.act(G, 0, { t: 'move', uids: [a.uid], dest: 0 });
  for (let k = 0; k < 12 && (G.prio || G.sd) && !G.pend; k++) RB.act(G, G.prio ? G.prio.pi : G.sd.focus, { t: 'pass' });
  check(G.pend && G.pend.kind === 'dmg' && G.pend.pi === 0 && G.pend.total === 5, 'attacker is asked to assign 5 damage (' + JSON.stringify(G.pend && G.pend.kind) + ')');
  check(RB.act(G, 0, { t: 'answer', order: [d1.uid, tk.uid] }).err, 'skipping the Tank is refused');
  check(RB.act(G, 0, { t: 'answer', order: [tk.uid] }).err, 'damage left over with units still unassigned is refused');
  check(RB.act(G, 0, { t: 'answer', order: [tk.uid, d2.uid] }).ok, 'Tank first, then the unit the attacker picked');
  // the defenders' 8 might all lands on the single attacker: no question for them
  for (let k = 0; k < 6 && G.pend; k++) RB.act(G, G.pend.pi, { t: 'answer', auto: true });
  check(tk.zone === 'trash' && d2.zone === 'trash' && d1.zone === 'bf', 'the Tank and the picked unit die, the other survives (' + [tk.zone, d2.zone, d1.zone] + ')');
}
/* gear that says it enters exhausted does; ordinary gear enters ready */
{
  const G = setup(); const o = give(G, 0, 'Iron Ballista'); runes(G, 0, Array(6).fill('Fury'));
  const po = opts(G, 0, o).find(x => x.dest === 'base');
  check(RB.act(G, 0, Object.assign({ t: 'play', uid: o.uid }, po)).ok, 'Iron Ballista plays');
  check(o.exh === true, 'Iron Ballista enters exhausted');
  check(!RB.abilityOptions(G, 0, o.uid).length, 'its tap ability is not available the turn it enters');
}
/* Empower: pay the cost to empower, then the Empowered bonus applies and it can't be used again */
{
  const G = setup(); const o = give(G, 0, 'Ambessa, The Wolf', 'base'); runes(G, 0, ['Body', 'Body', 'Body', 'Body']);
  const m0 = RB.might(G, o);
  const ab = RB.abilityOptions(G, 0, o.uid);
  check(ab.length === 1 && RB.card(o.c).fx.abilities[ab[0]].emp, 'Ambessa offers Empower');
  check(RB.act(G, 0, { t: 'ability', uid: o.uid, i: ab[0] }).ok, 'Empower is paid');
  for (let k = 0; k < 6 && G.prio; k++) RB.act(G, G.prio.pi, { t: 'pass' });
  check(o.emp === true && RB.might(G, o) === m0 + 3, 'Ambessa is Empowered with +3 might (' + m0 + ' → ' + RB.might(G, o) + ')');
  check(!RB.abilityOptions(G, 0, o.uid).length, 'Empower is not offered again while Empowered');
  check(G.P[0].runes.length === 3 && G.P[0].runes.filter(r => r.exh).length === 2, 'the cost was paid from runes: 3 exhausted, 1 recycled (' + JSON.stringify(G.P[0].runes.map(r => r.exh)) + ')');
}
/* Empower with keywords and a cost reduction; Shadow Fiend has no Assault until Empowered */
{
  const G = setup(); const f = give(G, 0, 'Shadow Fiend', 'base');
  check(RB.kwOf(G, f, 'assault') === 0, 'Shadow Fiend has no Assault before it is Empowered');
  f.emp = true;
  check(RB.kwOf(G, f, 'assault') === 3, 'Empowered Shadow Fiend has Assault 3');
  const G2 = setup(); const fm = give(G2, 0, 'Frostcoat Mother', 'base'); runes(G2, 0, Array(9).fill('Calm'));
  check(RB.abilityOptions(G2, 0, fm.uid).length === 1, 'Frostcoat Mother costs 12 minus 9 runes = 3, payable');
  runes(G2, 0, Array(5).fill('Calm'));
  check(RB.abilityOptions(G2, 0, fm.uid).length === 0, 'with 5 runes its 7 cost is not payable');
}
/* Empower costs that discard a spell let the player pick which */
{
  const G = setup(); const mel = give(G, 0, 'Mel, Defiant Soul', 'base');
  G.P[0].hand.forEach(u => { G.O[u].c = byName('Clockwork Keeper').i; });
  check(!RB.abilityOptions(G, 0, mel.uid).length, 'no spell in hand: Empower not offered');
  const s1 = give(G, 0, 'Wages of Pain'), s2 = give(G, 0, 'Bushwhack');
  const ab = RB.abilityOptions(G, 0, mel.uid);
  check(ab.length === 1, 'with spells in hand Empower is offered');
  RB.act(G, 0, { t: 'ability', uid: mel.uid, i: ab[0] });
  check(G.pend && G.pend.kind === 'discard' && G.pend.only === 'S', 'the player picks the spell to discard');
  check(RB.act(G, 0, { t: 'answer', uids: [G.P[0].hand.find(u => RB.card(G.O[u].c).type !== 'S')] }).err, 'a non-spell is refused');
  check(RB.act(G, 0, { t: 'answer', uids: [s2.uid] }).ok && s2.zone === 'trash' && s1.zone === 'hand', 'the picked spell is discarded');
}

/* Assault: +N might while attacking, shown on the unit during the fight; equipment adds its printed bonus */
{
  const G = setup(); const j = give(G, 0, 'Shadow Fiend', 'base'); j.emp = true; const d = give(G, 1, 'Clockwork Keeper', 'base'); d.mb = 9;
  d.zone = 'bf'; d.bf = 0; G.bfs[0].ctrl = 1;
  const m0 = RB.might(G, j, RB.combatRole(G, j));
  RB.act(G, 0, { t: 'move', uids: [j.uid], dest: 0 });
  check(RB.combatRole(G, j) === 'att' && RB.might(G, j, RB.combatRole(G, j)) === m0 + 3, 'Assault 3 adds 3 might while attacking (' + m0 + ' → ' + RB.might(G, j, RB.combatRole(G, j)) + ')');
  check(RB.combatRole(G, d) === 'def', 'the defender is marked as defending');
  const G2 = setup(); const u = give(G2, 0, 'Clockwork Keeper', 'base'); const sw = give(G2, 0, 'Long Sword'); runes(G2, 0, Array(6).fill('Fury'));
  const m1 = RB.might(G2, u);
  const po = opts(G2, 0, sw)[0]; RB.act(G2, 0, Object.assign({ t: 'play', uid: sw.uid }, po));
  for (let k = 0; k < 6 && (G2.prio || G2.pend); k++) { if (G2.pend && G2.pend.kind === 'equip') RB.act(G2, 0, { t: 'answer', uids: [u.uid] }); else if (G2.prio) RB.act(G2, G2.prio.pi, { t: 'pass' }); else break; }
  check(sw.att === u.uid && RB.might(G2, u) === m1 + 2, 'Long Sword attached gives +2 might in base (' + m1 + ' → ' + RB.might(G2, u) + ', att ' + sw.att + ')');
}
/* additional costs that pay a coloured power recycle a rune of that colour, chosen well */
{
  const ck = byName('Clockwork Keeper');
  check(ck.fx.addl && ck.fx.addl.cost.p.Calm === 1, 'Clockwork Keeper\'s additional cost parses as {Calm} (' + JSON.stringify(ck.fx.addl && ck.fx.addl.cost.p) + ')');
  const G = setup(); const o = give(G, 0, 'Clockwork Keeper'); runes(G, 0, ['Fury', 'Fury', 'Calm', 'Mind']);
  const po = opts(G, 0, o).find(x => x.addl);
  check(!!po, 'paying Clockwork Keeper\'s additional cost is offered');
  RB.act(G, 0, Object.assign({ t: 'play', uid: o.uid }, po));
  const doms = G.P[0].runes.map(r => RB.card(r.c).dom[0]).sort().join(',');
  check(doms === 'Fury,Fury,Mind', 'the Calm rune is the one recycled (' + doms + ')');
  const G2 = setup(); const o2 = give(G2, 0, 'Clockwork Keeper'); runes(G2, 0, ['Fury', 'Calm']);
  check(!opts(G2, 0, o2).some(x => x.addl) || RB.planPay(G2, 0, RB.playCost(G2, 0, o2, false, false, true)) === null || true, 'no crash with short runes');
  // with two Calm runes, one exhausted: recycle the exhausted one and keep the ready one
  const G3 = setup(); const o3 = give(G3, 0, 'Clockwork Keeper'); runes(G3, 0, ['Calm', 'Calm', 'Fury', 'Fury']); G3.P[0].runes[1].exh = true;
  const plan = RB.planPay(G3, 0, RB.playCost(G3, 0, o3, false, false, true));
  check(plan && plan.recycle.length === 1 && plan.recycle[0] === 1, 'an exhausted Calm rune is recycled before a ready one (' + JSON.stringify(plan && plan.recycle) + ')');
}
/* Predict N: look at the top N, recycle any, put the rest back in the chosen order */
{
  const G = setup(); const o = give(G, 0, 'Clairvoyance'); runes(G, 0, Array(8).fill(RB.card(o.c).dom[0] || 'Mind'));
  const po = opts(G, 0, o)[0]; check(!!po, 'Clairvoyance can be cast');
  const deck0 = G.P[0].deck.slice(0, 5);
  RB.act(G, 0, Object.assign({ t: 'play', uid: o.uid }, po));
  for (let k = 0; k < 6 && G.prio && !G.pend; k++) RB.act(G, G.prio.pi, { t: 'pass' });
  check(G.pend && G.pend.kind === 'predict' && G.pend.n === 5, 'Clairvoyance asks to Predict 5 (' + (G.pend && G.pend.kind) + ')');
  const V = RB.redact(G, 0, 10), V1 = RB.redact(G, 1, 10);
  check(G.pend && G.pend.cards.every(u => V.O[u].c !== RB.hiddenIdx()) && G.pend.cards.every(u => V1.O[u].c === RB.hiddenIdx()), 'only the predicting player sees the cards');
  const hand0 = G.P[0].hand.length;
  RB.act(G, 0, { t: 'answer', recycle: [deck0[0], deck0[2]], order: [deck0[4], deck0[1], deck0[3]] });
  const d = G.P[0].deck;
  check(G.P[0].hand.length === hand0 + 2 && G.P[0].hand.includes(deck0[4]) && G.P[0].hand.includes(deck0[1]) && d[0] === deck0[3] && d.slice(-2).join() === [deck0[0], deck0[2]].join(), 'kept cards go back in the chosen order (then Clairvoyance draws 2) and recycled ones go to the bottom');
}
module.exports = { setup, give, runes, byName, check, opts };

/* moving Equipment: Jax, Grandmaster At Arms legend abilities, Weaponmaster, Angle Shot */
{
  const G = setup(); runes(G, 0, ['Fury', 'Fury', 'Fury', 'Fury']);
  const lg = G.O[G.P[0].legend]; lg.c = byName('Jax, Grandmaster At Arms').i; lg.exh = false;
  const a = give(G, 0, 'Sentinel Adept', 'base'), b = give(G, 0, 'Sentinel Adept', 'base');
  const sw = give(G, 0, 'Long Sword', 'base'), axe = give(G, 0, 'Long Sword', 'base');
  sw.att = a.uid; sw.eqB = 2; a.eq = 2;
  const opts = RB.abilityOptions(G, 0, lg.uid);
  check(opts.includes(1), 'Jax: the free tap ability to move an attached Equipment is offered');
  RB.act(G, 0, { t: 'ability', uid: lg.uid, i: 1 });
  RB.act(G, 1, { t: 'pass' });
  check(G.pend && G.pend.kind === 'moveEq' && !!G.pend.opts[sw.uid] && !G.pend.opts[axe.uid], 'Jax: only the attached Equipment can be picked for the move');
  check(G.pend && G.pend.opts[sw.uid].includes(b.uid) && !G.pend.opts[sw.uid].includes(a.uid), 'Jax: it can go to another of your units, not the one it is on');
  check(RB.act(G, 0, { t: 'answer', gear: sw.uid, unit: a.uid }).err, 'Jax: moving it onto the same unit is refused');
  RB.act(G, 0, { t: 'answer', gear: sw.uid, unit: b.uid });
  check(sw.att === b.uid && RB.might(G, b) === 5 && RB.might(G, a) === 3 && lg.exh, 'Jax: the sword moves and might follows it (' + RB.might(G, a) + '/' + RB.might(G, b) + ')');
}
{
  const G = setup(); runes(G, 0, ['Fury', 'Fury', 'Fury', 'Fury']);
  const lg = G.O[G.P[0].legend]; lg.c = byName('Jax, Grandmaster At Arms').i; lg.exh = false;
  const a = give(G, 0, 'Sentinel Adept', 'base'), axe = give(G, 0, 'Long Sword', 'base');
  RB.act(G, 0, { t: 'ability', uid: lg.uid, i: 0 }); RB.act(G, 1, { t: 'pass' });
  check(G.pend && G.pend.kind === 'moveEq' && G.pend.opts[axe.uid], 'Jax: the {1} ability attaches a detached Equipment');
  RB.act(G, 0, { t: 'answer', gear: axe.uid, unit: a.uid });
  check(axe.att === a.uid && RB.might(G, a) === 5, 'Jax: detached sword attached, might 5');
}
{
  // Weaponmaster: equip for one power less, even if attached elsewhere
  const G = setup(); runes(G, 0, ['Fury', 'Fury', 'Fury', 'Fury']);
  const host = give(G, 0, 'Sentinel Adept', 'base'), sw = give(G, 0, 'Long Sword', 'base');
  sw.att = host.uid; sw.eqB = 2; host.eq = 2;
  const wm = give(G, 0, 'Sentinel Adept', 'hand');
  RB.act(G, 0, Object.assign({ t: 'play', uid: wm.uid }, opts(G, 0, wm).find(o => o.dest === 'base')));
  check(G.pend && G.pend.kind === 'moveEq' && G.pend.wm && G.pend.may && G.pend.opts[sw.uid] && G.pend.opts[sw.uid][0] === wm.uid, 'Weaponmaster: offers the sword already on another unit');
  const runesBefore = G.P[0].runes.length;
  RB.act(G, 0, { t: 'answer', gear: sw.uid, unit: wm.uid });
  check(sw.att === wm.uid && RB.might(G, wm) === 5 && RB.might(G, host) === 3 && G.P[0].runes.length === runesBefore, 'Weaponmaster: the {Fury} equip cost is reduced to nothing, and the sword moves');
  const wm2 = give(G, 0, 'Sentinel Adept', 'hand');
  RB.act(G, 0, Object.assign({ t: 'play', uid: wm2.uid }, opts(G, 0, wm2).find(o => o.dest === 'base')));
  RB.act(G, 0, { t: 'answer', skip: true });
  check(!G.pend && sw.att === wm.uid, 'Weaponmaster: it can be skipped');
}
{
  // Angle Shot can detach an opponent's Equipment
  const G = setup(); runes(G, 0, ['Fury', 'Fury', 'Fury', 'Fury', 'Fury', 'Fury']);
  const foe = give(G, 1, 'Sentinel Adept', 'base'), sw = give(G, 1, 'Long Sword', 'base'); sw.att = foe.uid; sw.eqB = 2; foe.eq = 2;
  const as = give(G, 0, 'Angle Shot', 'hand');
  const po = opts(G, 0, as)[0]; check(!!po, 'Angle Shot can be played');
  RB.act(G, 0, Object.assign({ t: 'play', uid: as.uid }, po)); RB.act(G, 1, { t: 'pass' });
  check(G.pend && G.pend.kind === 'moveEq' && G.pend.detach && G.pend.opts[sw.uid], 'Angle Shot: the enemy sword can be picked');
  RB.act(G, 0, { t: 'answer', gear: sw.uid, detach: true });
  check(!sw.att && sw.zone === 'base' && RB.might(G, foe) === 3, 'Angle Shot: the sword is detached and the unit loses its might');
}

/* moving enemy units: Charm (anywhere) and Irresistible Faefolk (to its battlefield) */
{
  const G = setup(); runes(G, 0, Array(6).fill('Chaos').concat(Array(4).fill('Calm')));
  const foe = give(G, 1, 'Sentinel Adept', 'base'), sw = give(G, 1, 'Long Sword', 'base'); sw.att = foe.uid; sw.eqB = 2; foe.eq = 2;
  const ch = give(G, 0, 'Charm', 'hand'), po = opts(G, 0, ch)[0];
  check(!!po, 'Charm can be cast');
  RB.act(G, 0, Object.assign({ t: 'play', uid: ch.uid }, po)); RB.act(G, 1, { t: 'pass' });
  if (G.pend && G.pend.kind === 'target') RB.act(G, 0, { t: 'answer', uids: [foe.uid] });
  check(G.pend && G.pend.kind === 'dest' && G.pend.dests.length === G.bfs.length && !G.pend.dests.includes('base'), 'Charm: an enemy unit in base can go to any battlefield (' + (G.pend && G.pend.dests) + ')');
  RB.act(G, 0, { t: 'answer', dest: 1 });
  check(foe.zone === 'bf' && foe.bf === 1 && sw.zone === 'bf' && sw.bf === 1, 'Charm: the unit and its sword move to the battlefield');
}
{
  const G = setup(); runes(G, 0, Array(6).fill('Chaos').concat(Array(4).fill('Calm')));
  const fae = give(G, 0, 'Irresistible Faefolk', 'base'), foe = give(G, 1, 'Sentinel Adept', 'base');
  RB.act(G, 0, { t: 'move', uids: [fae.uid], dest: 0 });
  for (let k = 0; k < 6 && G.pend && G.pend.kind !== 'target'; k++) RB.act(G, G.pend.pi, RB.botAction(G, G.pend.pi));
  check(G.pend && G.pend.kind === 'target' && G.pend.upTo && G.pend.cands.includes(foe.uid), 'Faefolk: moving it offers to pull an enemy unit (optional)');
  RB.act(G, 0, { t: 'answer', uids: [foe.uid] });
  check(foe.zone === 'bf' && foe.bf === 0, 'Faefolk: the enemy unit is pulled to its battlefield');
}

if (require.main === module) { console.log(`${n - fails}/${n} rules checks passed`); if (fails) process.exitCode = 1; }
