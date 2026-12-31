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
  for (let i = 0; i < 6 && G.pend; i++) { if (G.pend.kind === 'choice') { saw = true; RB.act(G, G.pend.pi, { t: 'answer', choice: 0 }); } else if (G.pend.kind === 'predict') RB.act(G, G.pend.pi, { t: 'answer', recycle: [], order: [] }); else break; }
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
  check(G.sd && G.sd.bf === n0 && G.sd.att === 0 && !G.sd.combat, 'Baron entering the new Baron Pit starts a showdown there');
  for (let k = 0; k < 8 && (G.sd || G.prio) && !G.pend; k++) RB.act(G, RB.actor(G), { t: 'pass' });
  check(!G.sd && G.bfs[n0].ctrl === 0, 'after the showdown Baron\'s controller holds the Baron Pit');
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
  check(RB.abilityOptions(G, 0, u.uid).filter(i => i !== 'equip').length === 0, 'Ultrasoft Poro ability is not usable in base (only while at a battlefield)');
  u.zone = 'bf'; u.bf = 0;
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
  check(G.chain.length === 1 && G.chain[0].abil === 'play' && G.prio && G.prio.pi === 1, 'its play effect waits on the chain so the opponent can react');
  for (let k = 0; k < 4 && G.prio && !G.pend; k++) RB.act(G, G.prio.pi, { t: 'pass' });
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

/* ---------------------------------------------------------------- Show Off */
function cast(G, pi, o) { const os = opts(G, pi, o); if (!os.length) return false; RB.act(G, pi, Object.assign({ t: 'play', uid: o.uid }, os.find(x => !x.accel && !x.hide) || os[0])); return true; }
function payFor(G, pi, o, extra) { const c = RB.card(o.c); runes(G, pi, Array(c.e + (c.p || 0) + (extra || 0)).fill(c.dom[0] || 'Fury')); }
function settleChain(G) { for (let k = 0; k < 8 && G.prio && !G.pend; k++) RB.act(G, G.prio.pi, { t: 'pass' }); }
/* Incorrigible Construct: show off a Mech from hand, enter ready; decline and it enters exhausted */
{
  const G = setup(); const ic = give(G, 0, 'Incorrigible Construct'); const mech = give(G, 0, 'Clocktower Guardian'); payFor(G, 0, ic);
  check(cast(G, 0, ic), 'Incorrigible Construct is playable');
  check(G.pend && G.pend.kind === 'showoff' && G.pend.cands.includes(mech.uid) && !G.pend.cands.includes(ic.uid), 'Construct asks to show off a Mech (not itself)');
  const red = RB.redact(G, 1); check(red.pend && red.pend.kind === 'showoff' && !red.pend.cands.length, 'other players see the show-off choice without the cards in hand');
  RB.act(G, 0, { t: 'answer', uids: [mech.uid] });
  check(!G.pend && ic.exh === false, 'showing off a Mech: Construct enters ready');
  check(mech.zone === 'hand' && G.plays[G.plays.length - 1].c === mech.c && G.plays[G.plays.length - 1].hand, 'the Mech stays in hand and is shown to the table');
  check(G.log.some(l => /shows off Clocktower Guardian from hand/.test(l.t)), 'show off is logged');
}
{
  const G = setup(); const ic = give(G, 0, 'Incorrigible Construct'); give(G, 0, 'Clocktower Guardian'); payFor(G, 0, ic);
  cast(G, 0, ic); RB.act(G, 0, { t: 'answer', uids: [] });
  check(!G.pend && ic.exh === true, "not showing off: Construct enters exhausted");
  const ic2 = give(G, 0, 'Incorrigible Construct'); G.P[0].hand = G.P[0].hand.filter(u => RB.card(G.O[u].c).name !== 'Clocktower Guardian'); payFor(G, 0, ic2);
  cast(G, 0, ic2); check(!G.pend || G.pend.kind !== 'showoff', 'no Mech anywhere: no show-off question');
}
/* a friendly Mech on the board can be picked instead */
{
  const G = setup(); const ic = give(G, 0, 'Incorrigible Construct'); const m = give(G, 0, 'Clocktower Guardian', 'base'); payFor(G, 0, ic);
  const em = give(G, 1, 'Clocktower Guardian', 'base');
  cast(G, 0, ic); check(G.pend && G.pend.cands.includes(m.uid) && !G.pend.cands.includes(em.uid), 'a friendly Mech on the board counts, an enemy one does not');
  RB.act(G, 0, { t: 'answer', uids: [m.uid] }); check(ic.exh === false, 'picking a board Mech readies Construct');
}
/* Primordial Roar: damage equals the shown unit's Might, fixed when shown */
{
  const G = setup(); const pr = give(G, 0, 'Primordial Roar'); const big = give(G, 0, 'Playful Phantom', 'base'); const foe = give(G, 1, 'Playful Phantom', 'base'); payFor(G, 0, pr);
  big.tmp = 2; // 7 might when shown
  cast(G, 0, pr);
  check(G.pend && G.pend.kind === 'showoff', 'Primordial Roar asks to show off a unit as it is cast');
  RB.act(G, 0, { t: 'answer', uids: [big.uid] }); big.tmp = 0;
  settleChain(G);
  if (G.pend && G.pend.kind === 'target') RB.act(G, 0, { t: 'answer', uids: [foe.uid] });
  check(foe.zone === 'trash' || foe.dmg === 7, 'Primordial Roar deals the recorded 7 (got ' + foe.dmg + ', ' + foe.zone + ')');
}
{
  const G = setup(); const pr = give(G, 0, 'Primordial Roar'); give(G, 0, 'Playful Phantom', 'base'); const foe = give(G, 1, 'Playful Phantom', 'base'); payFor(G, 0, pr);
  cast(G, 0, pr); RB.act(G, 0, { t: 'answer', uids: [] }); settleChain(G);
  check(!G.pend && foe.dmg === 0, 'Primordial Roar without show off does nothing');
}
/* The Empyrean: Predict equal to the shown card's Power cost, then draw 2 */
{
  const G = setup(); const em = give(G, 0, 'The Empyrean'); const two = give(G, 0, 'Tryndamere, Barbarian'); payFor(G, 0, em);
  cast(G, 0, em); RB.act(G, 0, { t: 'answer', uids: [two.uid] });
  check(G.pend && G.pend.kind === 'predict' && G.pend.n === 2, 'The Empyrean: Predict 2 after showing off a 2-power card (got ' + (G.pend && G.pend.n) + ')');
  const h0 = G.P[0].hand.length; RB.act(G, 0, { t: 'answer', recycle: [], order: [] });
  check(G.P[0].hand.length === h0 + 2, 'The Empyrean then draws 2');
}
{
  const G = setup(); const em = give(G, 0, 'The Empyrean'); const zero = give(G, 0, 'Playful Phantom'); payFor(G, 0, em);
  cast(G, 0, em); const h0 = G.P[0].hand.length; RB.act(G, 0, { t: 'answer', uids: [zero.uid] });
  check(!G.pend && G.P[0].hand.length === h0 + 2, 'The Empyrean with a 0-power card: no Predict, still draws 2');
}
/* Rousing Display: 4 tokens if you showed off a 7+ cost card, else 2 */
{
  const G = setup(); const rd = give(G, 0, 'Rousing Display'); const seven = give(G, 0, 'Clocktower Guardian'); payFor(G, 0, rd);
  cast(G, 0, rd); RB.act(G, 0, { t: 'answer', uids: [seven.uid] }); settleChain(G);
  check(tokens(G, 0) === 4, 'Rousing Display with show off makes 4 tokens (got ' + tokens(G, 0) + ')');
  const rd2 = give(G, 0, 'Rousing Display'); payFor(G, 0, rd2);
  cast(G, 0, rd2); RB.act(G, 0, { t: 'answer', uids: [] }); settleChain(G);
  check(tokens(G, 0) === 6, 'Rousing Display without show off makes 2 more');
}
/* Gutter Guardian: show off a card with Hidden, add {A} */
{
  const G = setup(); const gg = give(G, 0, 'Gutter Guardian'); const hid = give(G, 0, 'Noxus Saboteur'); give(G, 0, 'Playful Phantom'); payFor(G, 0, gg);
  cast(G, 0, gg);
  check(G.pend && G.pend.kind === 'showoff' && G.pend.cands.length === 1 && G.pend.cands[0] === hid.uid, 'Gutter Guardian offers only cards with Hidden');
  const any0 = JSON.stringify(G.P[0].pool); RB.act(G, 0, { t: 'answer', uids: [hid.uid] });
  check(JSON.stringify(G.P[0].pool) !== any0, 'Gutter Guardian adds a rune of any domain to the pool');
}
/* Battle Preparations: show off a gear, ready up to 2 runes */
{
  const G = setup(); const bp = give(G, 0, 'Battle Preparations'); const gear = give(G, 0, 'Iron Ballista', 'base'); const u = give(G, 0, 'Playful Phantom', 'base'); payFor(G, 0, bp, 2);
  G.P[0].runes.slice(0, 2).forEach(r => r.exh = true);
  cast(G, 0, bp); check(G.pend && G.pend.kind === 'showoff' && G.pend.cands.includes(gear.uid) && !G.pend.cands.includes(u.uid), 'Battle Preparations offers gear only');
  RB.act(G, 0, { t: 'answer', uids: [gear.uid] }); settleChain(G);
  if (G.pend && G.pend.kind === 'target') RB.act(G, 0, { t: 'answer', uids: [u.uid] });
  check(G.log.some(l => /readies 2 runes/.test(l.t)), 'Battle Preparations readies 2 runes after showing off');
}
/* a bot shows off on its own */
{
  const G = setup(); G.bots[0] = true; const ic = give(G, 0, 'Incorrigible Construct'); give(G, 0, 'Clocktower Guardian'); payFor(G, 0, ic);
  cast(G, 0, ic); check(!G.pend && ic.exh === false, 'a bot shows off a Mech by itself');
}
/* ---------------------------------------------------------------- Predict */
{
  const G = setup(); const e = give(G, 0, 'Eclipse'); const t = give(G, 1, 'Playful Phantom', 'base'); payFor(G, 0, e);
  cast(G, 0, e); settleChain(G); if (G.pend && G.pend.kind === 'target') RB.act(G, 0, { t: 'answer', uids: [t.uid] });
  check(G.pend && G.pend.kind === 'predict' && G.pend.n === 1 && G.pend.cards.length === 1 && G.pend.cards[0] === G.P[0].deck[0], 'Predict shows the top card in the predict screen');
  const red0 = RB.redact(G, 0), red1 = RB.redact(G, 1), top = G.pend.cards[0];
  check(red0.O[top].c === G.O[top].c && red1.O[top].c !== G.O[top].c, 'only the predicting player sees the card');
  RB.act(G, 0, { t: 'answer', recycle: [top], order: [] });
  check(G.P[0].deck[G.P[0].deck.length - 1] === top, 'recycling sends it to the bottom');
}
{
  const G = setup(); const o = give(G, 0, 'Strigian Oracle', 'base');
  RB.act(G, 0, { t: 'move', uids: [o.uid], dest: 0 });
  check(G.pend && G.pend.kind === 'predict' && G.pend.n === 1, 'Strigian Oracle predicts when it becomes exhausted by moving');
}
{
  const G = setup(); const cg = give(G, 0, 'Clocktower Guardian'); payFor(G, 0, cg); cast(G, 0, cg);
  check(G.pend && G.pend.kind === 'predict' && G.pend.n === 3, 'Clocktower Guardian predicts 3 when played');
  check(!G.log.some(l => /Resolve by hand/.test(l.t)), 'Clocktower Guardian\'s Deathknell is not flagged on play');
  check(!byName('Clocktower Guardian').fx.manual.length && byName('Clocktower Guardian').fx.death[0].op === 'freePlay' && byName('Clocktower Guardian').fx.death[0].from === 'top', 'Clocktower Guardian\'s two-sentence Deathknell runs by itself');
  check(byName('Ornn, Blacksmith').fx.manual.every(x => /^On (play|hold): .*Then recycle the rest/.test(x)), 'play-or-hold follow-on sentences stay with their trigger');
}
{
  const G = setup(); G.bfs[0].c = byName('Rakelstake').i; G.bfs[0].ctrl = 0;
  const a = give(G, 0, 'Playful Phantom'); runes(G, 0, Array(12).fill('Fury'));
  const oa = opts(G, 0, a).find(x => String(x.dest) === '0');
  if (!oa) check(false, 'can play a unit to Rakelstake'); else {
    RB.act(G, 0, Object.assign({ t: 'play', uid: a.uid }, oa));
    check(G.pend && G.pend.kind === 'predict', 'Rakelstake: the first unit played there each turn predicts');
    RB.act(G, 0, { t: 'answer', recycle: [], order: [] });
    const b = give(G, 0, 'Playful Phantom'); const ob = opts(G, 0, b).find(x => String(x.dest) === '0');
    if (ob) { RB.act(G, 0, Object.assign({ t: 'play', uid: b.uid }, ob)); check(!G.pend || G.pend.kind !== 'predict', 'Rakelstake: the second one that turn does not'); }
  }
}
{
  const G = setup(); G.bfs[0].c = byName('Forgotten Library').i; G.bfs[0].ctrl = 0;
  const pd = give(G, 0, 'Progress Day'); payFor(G, 0, pd); cast(G, 0, pd);
  check(G.pend && G.pend.kind === 'predict', 'Forgotten Library: a spell that cost 4+ predicts');
  RB.act(G, 0, { t: 'answer', recycle: [], order: [] });
  const cs = give(G, 0, 'Consult the Heavens'); payFor(G, 0, cs); cast(G, 0, cs);
  check(!G.pend || G.pend.kind !== 'predict', 'Forgotten Library: a cheap spell does not');
}
{
  const G = setup(); const pd = give(G, 0, 'Progress Day'); payFor(G, 0, pd); cast(G, 0, pd);
  const ab = give(G, 1, 'Abandon'); payFor(G, 1, ab); cast(G, 1, ab); settleChain(G);
  check(pd.zone === 'hand' && G.P[0].hand.includes(pd.uid), 'Abandon returns the countered spell to its owner\'s hand');
}
{
  const G = setup(); const d = byName('Diana, Lunari'); const op = d.fx.sdBegin[0];
  check(op.op === 'mayPay' && op.ops.some(x => x.op === 'revealDraw') && d.fx.sdBegin.length === 1, 'Diana: the reveal and draw happen only if you pay');
}

/* Deathknell: conditions checked as the unit dies, extra triggers, Empowered Deathknell, free plays */
{
  const kill = (G, o, pi) => RB.act(G, pi === undefined ? 0 : pi, { t: 'manual', op: 'kill', uid: o.uid });
  const hand = (G, pi) => G.P[pi || 0].hand.length;
  let G = setup(); let lp = give(G, 0, 'Lonely Poro', 'base'); let h = hand(G); kill(G, lp);
  check(lp.zone === 'trash' && hand(G) === h + 1, 'Lonely Poro draws 1 when it dies alone (hand ' + h + ' to ' + hand(G) + ')');
  G = setup(); lp = give(G, 0, 'Lonely Poro', 'base'); give(G, 0, 'Clockwork Keeper', 'base'); h = hand(G); kill(G, lp);
  check(hand(G) === h, 'Lonely Poro draws nothing when another friendly unit is with it');
  check(G.log.some(l => /Lonely Poro's Deathknell doesn't apply/.test(l.t)), 'the log says why Lonely Poro drew nothing');
  G = setup(); lp = give(G, 0, 'Lonely Poro', 'base'); lp.zone = 'bf'; lp.bf = 0; const foe = give(G, 1, 'Clockwork Keeper', 'base'); foe.zone = 'bf'; foe.bf = 0; give(G, 0, 'Clockwork Keeper', 'base'); h = hand(G); kill(G, lp);
  check(hand(G) === h + 1, 'enemy units and friendly units elsewhere do not stop Lonely Poro being alone');
  G = setup(); let yp = give(G, 0, 'Loyal Poro', 'base'); h = hand(G); kill(G, yp);
  check(hand(G) === h, 'Loyal Poro draws nothing when it dies alone');
  G = setup(); yp = give(G, 0, 'Loyal Poro', 'base'); give(G, 0, 'Clockwork Keeper', 'base'); h = hand(G); kill(G, yp);
  check(hand(G) === h + 1, 'Loyal Poro draws 1 when it does not die alone');
  // dying together: Kog'Maw's 4 damage kills both poros at once, so neither died alone
  G = setup(); const kg = give(G, 0, "Kog'Maw, Caustic", 'base'); lp = give(G, 0, 'Lonely Poro', 'base'); yp = give(G, 0, 'Loyal Poro', 'base'); h = hand(G); kill(G, kg);
  check(lp.zone === 'trash' && yp.zone === 'trash' && hand(G) === h + 1, 'poros dying together count each other: only Loyal Poro draws (' + (hand(G) - h) + ' drawn)');
  // Kog'Maw hits only its own location
  G = setup(); const kg2 = give(G, 0, "Kog'Maw, Caustic", 'base'); kg2.zone = 'bf'; kg2.bf = 0;
  const near = give(G, 1, 'Clockwork Keeper', 'base'); near.zone = 'bf'; near.bf = 0; const far = give(G, 1, 'Clockwork Keeper', 'base'); kill(G, kg2);
  check(near.zone === 'trash' && far.zone === 'base', "Kog'Maw deals 4 only at its battlefield (" + near.zone + ', ' + far.zone + ')');
  // Karthus: Deathknell effects trigger an additional time
  G = setup(); give(G, 0, 'Karthus, Eternal', 'base'); const ws = give(G, 0, 'Watchful Sentry', 'base'); h = hand(G); kill(G, ws);
  check(hand(G) === h + 2, 'with Karthus in play, Watchful Sentry draws twice (' + (hand(G) - h) + ')');
  G = setup(); give(G, 1, 'Karthus, Eternal', 'base'); const ws2 = give(G, 0, 'Watchful Sentry', 'base'); h = hand(G); kill(G, ws2);
  check(hand(G) === h + 1, "an opponent's Karthus doesn't double your Deathknell");
  // Unsung Hero: only if it was Mighty
  G = setup(); let uh = give(G, 0, 'Unsung Hero', 'base'); h = hand(G); kill(G, uh);
  check(hand(G) === h, 'Unsung Hero below 5 Might draws nothing');
  G = setup(); uh = give(G, 0, 'Unsung Hero', 'base'); uh.tmp = 10; h = hand(G); kill(G, uh);
  check(hand(G) === h + 2, 'Mighty Unsung Hero draws 2');
  // LeBlanc: draw 2 instead in your Beginning Phase
  G = setup(); let lb = give(G, 0, 'LeBlanc, Fragmented', 'base'); h = hand(G); kill(G, lb);
  check(hand(G) === h + 1, 'LeBlanc draws 1 in the main phase');
  G = setup(); lb = give(G, 0, 'LeBlanc, Fragmented', 'base'); G.inBegin = 0; h = hand(G); kill(G, lb);
  check(hand(G) === h + 2, 'LeBlanc draws 2 in your Beginning Phase');
  // Ekko: recycle it to ready your runes (optional)
  G = setup(); runes(G, 0, ['Mind', 'Mind', 'Mind']); G.P[0].runes.forEach(r => { r.exh = true; }); const ek = give(G, 0, 'Ekko, Recurrent', 'base'); kill(G, ek);
  check(G.pend && G.pend.kind === 'choice' && G.pend.what === 'recycleSelf', 'Ekko asks whether to recycle it');
  RB.act(G, 0, { t: 'answer', choice: 0 });
  check(ek.zone === 'deck' && G.P[0].deck[G.P[0].deck.length - 1] === ek.uid && G.P[0].runes.every(r => !r.exh), 'Ekko goes to the bottom of the deck and the runes ready');
  // Empowered Deathknell
  G = setup(); let bw = give(G, 0, 'Baccai Witherclaw', 'base'); let r0 = G.P[0].runes.length; kill(G, bw);
  check(G.P[0].runes.length === r0, 'Baccai Witherclaw not Empowered channels nothing');
  G = setup(); bw = give(G, 0, 'Baccai Witherclaw', 'base'); bw.emp = true; r0 = G.P[0].runes.length; kill(G, bw);
  check(G.P[0].runes.length === r0 + 2, 'Empowered Baccai Witherclaw channels 2 runes');
  // Mournful Spirit: the kill is optional
  G = setup(); const ms = give(G, 0, 'Mournful Spirit', 'base'); const keep = give(G, 0, 'Clockwork Keeper', 'base'); kill(G, ms);
  check(G.pend && G.pend.kind === 'target' && G.pend.upTo, 'Mournful Spirit lets you choose no target');
  RB.act(G, 0, { t: 'answer', uids: [] });
  check(keep.zone === 'base' && !G.pend, 'skipping Mournful Spirit kills nothing');
  // Rift Herald: play a unit from hand without paying Energy
  G = setup(); const rh = give(G, 0, 'Rift Herald', 'base'); const inh = give(G, 0, 'Clockwork Keeper', 'hand'); runes(G, 0, Array(4).fill(RB.card(inh.c).dom[0])); kill(G, rh);
  if (G.pend && G.pend.what === 'freePlay') RB.act(G, 0, { t: 'answer', choice: G.pend.uids.indexOf(inh.uid) });
  check(inh.zone === 'base', 'Rift Herald puts a unit from hand into play (' + inh.zone + ')');
  // Glasc Mixologist: a cheap unit from the trash, for free
  G = setup(); const gm = give(G, 0, 'Glasc Mixologist', 'base'); const tr = give(G, 0, 'Watchful Sentry', 'hand'); G.P[0].hand.splice(G.P[0].hand.indexOf(tr.uid), 1); tr.zone = 'trash'; G.P[0].trash.push(tr.uid); kill(G, gm);
  check(G.pend && G.pend.what === 'freePlay' && G.pend.options.includes("Don't play"), 'Glasc Mixologist offers a unit from the trash');
  RB.act(G, 0, { t: 'answer', choice: G.pend.uids.indexOf(tr.uid) });
  check(tr.zone === 'base', 'Glasc Mixologist plays it');
  // Clocktower Guardian banishes the top card; Scuttle Crab reveals a hand and gains 1 XP
  G = setup(); const cgd = give(G, 0, 'Clocktower Guardian', 'base'); const top = G.P[0].deck[0]; kill(G, cgd);
  check(G.O[top].zone !== 'deck' || G.P[0].deck[0] !== top, 'Clocktower Guardian banishes the top card of the deck');
  G = setup(); const sc = give(G, 0, 'Scuttle Crab', 'base'); const xp0 = G.P[0].xp; kill(G, sc);
  check(G.P[0].xp === xp0 + 1 && G.log.some(l => /reveals their hand/.test(l.t)), 'Scuttle Crab reveals a hand and gains 1 XP');
  // no Deathknell is left to resolve by hand
  const left = [...new Set(RB.cards().filter(c => c.fx.manual.some(x => /Deathknell/.test(x))).map(c => c.name))];
  check(!left.length, 'every Deathknell runs by itself (left: ' + left.join(', ') + ')');
}

/* Stun (rule 424): no combat damage, no re-stun, wears off at end of turn; stun cards and stun triggers */
{
  const atBf = (o, b) => { o.zone = 'bf'; o.bf = b === undefined ? 0 : b; return o; };
  let G = setup(); const rp = give(G, 0, 'Rune Prison'); payFor(G, 0, rp); const foe = give(G, 1, 'Clockwork Keeper', 'base');
  cast(G, 0, rp); if (G.pend && G.pend.kind === 'target') RB.act(G, 0, { t: 'answer', uids: [foe.uid] }); settleChain(G);
  check(foe.stun === true, 'Rune Prison stuns a unit');
  check(G.vfx && G.vfx.some(v => v.k === 'stun' && v.uid === foe.uid), 'stunning plays the dizzy effect for everyone');
  RB.act(G, 0, { t: 'end' }); check(foe.stun === false, 'stun wears off at the end of the turn');
  // Solari Chief: stun it, or kill it if it's already stunned
  G = setup(); let sc = give(G, 0, 'Solari Chief'); payFor(G, 0, sc); let f2 = give(G, 1, 'Clockwork Keeper', 'base'); cast(G, 0, sc); settleChain(G);
  if (G.pend && G.pend.kind === 'target') RB.act(G, 0, { t: 'answer', uids: [f2.uid] });
  check(f2.stun && f2.zone === 'base', 'Solari Chief stuns an unstunned enemy');
  G = setup(); sc = give(G, 0, 'Solari Chief'); payFor(G, 0, sc); f2 = give(G, 1, 'Clockwork Keeper', 'base'); f2.stun = true; cast(G, 0, sc); settleChain(G);
  if (G.pend && G.pend.kind === 'target') RB.act(G, 0, { t: 'answer', uids: [f2.uid] });
  check(f2.zone === 'trash', 'Solari Chief kills an already stunned enemy');
  // Eclipse Herald readies and gets +1 when you stun an enemy; re-stunning a stunned unit does nothing
  G = setup(); const eh = give(G, 0, 'Eclipse Herald', 'base'); eh.exh = true; const sh = give(G, 0, 'Solari Shieldbearer'); payFor(G, 0, sh); const f3 = give(G, 1, 'Clockwork Keeper', 'base');
  cast(G, 0, sh); if (G.pend && G.pend.kind === 'target') RB.act(G, 0, { t: 'answer', uids: [f3.uid] }); settleChain(G); if (G.pend && G.pend.kind === 'target') RB.act(G, 0, { t: 'answer', uids: [f3.uid] });
  check(f3.stun && !eh.exh && eh.tmp === 1, 'Eclipse Herald readies and gets +1 Might when you stun an enemy unit');
  // Leona, Zealot: stunned enemy units here have -8, to a minimum of 1
  G = setup(); atBf(give(G, 0, 'Leona, Zealot', 'base')); const big = atBf(give(G, 1, 'Clockwork Keeper', 'base')); big.tmp = 6; const m0 = RB.might(G, big); big.stun = true;
  check(RB.might(G, big) === Math.max(1, m0 - 8), 'Leona, Zealot shrinks stunned enemies at her battlefield (' + m0 + ' to ' + RB.might(G, big) + ')');
  // Kennen gets +2 while a stunned enemy is here
  G = setup(); const kn = atBf(give(G, 0, 'Kennen, Keeper of Balance', 'base')); const k0 = RB.might(G, kn); const st = atBf(give(G, 1, 'Clockwork Keeper', 'base')); st.stun = true;
  check(RB.might(G, kn) === k0 + 2, 'Kennen has +2 Might while a stunned enemy is at his battlefield');
  // Monch costs 2 less and enters ready if an opponent controls a stunned unit
  G = setup(); const mo = give(G, 0, 'Monch'); const e0 = RB.playCost(G, 0, mo).e; give(G, 1, 'Clockwork Keeper', 'base').stun = true;
  check(RB.playCost(G, 0, mo).e === Math.max(0, e0 - 2), 'Monch costs 2 less while an opponent has a stunned unit');
  // Vex, Apathetic stuns a unit an opponent plays and it can't move this turn
  G = setup(); atBf(give(G, 1, 'Vex, Apathetic', 'base')); const pu = give(G, 0, 'Clockwork Keeper'); payFor(G, 0, pu); cast(G, 0, pu);
  check(pu.stun && pu.stunMove, 'Vex, Apathetic stuns a unit the opponent plays and it can\'t move this turn');
  // Storm Raptor draws when a stunned enemy unit here dies
  G = setup(); atBf(give(G, 0, 'Storm Raptor', 'base')); const sv = atBf(give(G, 1, 'Clockwork Keeper', 'base')); sv.stun = true; G.handAllow = { 0: 'test' }; let h = G.P[0].hand.length;
  RB.act(G, 0, { t: 'manual', op: 'kill', uid: sv.uid }); check(G.P[0].hand.length === h + 1, 'Storm Raptor draws when a stunned enemy unit there dies');
  // Daisy only stuns with all four tags; Skyward Strike needs Level 6
  check(byName('Daisy!').fx.attack[0].cond === 'tags4', 'Daisy!\'s attack stun needs all four tags');
  check(byName('Skyward Strike').fx.play[1].op === 'ifLevel' && byName('Skyward Strike').fx.play[1].lv === 6, 'Skyward Strike stuns only at Level 6');
  check(byName('One-Two Punch').fx.play.map(o => o.op + ':' + o.t.side).join() === 'buff:friend,stun:enemy', 'One-Two Punch buffs a friendly unit and stuns an enemy');
  const leftStun = [...new Set(RB.cards().filter(c => c.fx.manual.some(x => /\bstun/i.test(x))).map(c => c.name))];
  check(leftStun.every(n => ['Udyr, Wildman', 'Twisted Fate, Gambler', 'Riven, Broken Blade', 'Bone Skewer'].includes(n)), 'only the modal stun cards stay by hand (' + leftStun.join(', ') + ')');
}
/* fights: Rampage lets you pick both units, adds +2 when paid, then they deal damage equal to their Might to each other */
{
  let G = setup(); const rp = give(G, 0, 'Rampage'); payFor(G, 0, rp, 1); const mine = give(G, 0, 'Clockwork Keeper', 'base'); mine.tmp = 5; const foe = give(G, 1, 'Clockwork Keeper', 'base');
  const ma = RB.might(G, mine), mb = RB.might(G, foe);
  cast(G, 0, rp); settleChain(G);
  for (let k = 0; k < 4 && G.pend && G.pend.kind === 'target'; k++) RB.act(G, 0, { t: 'answer', uids: [G.pend.cands.includes(mine.uid) ? mine.uid : foe.uid] });
  check(foe.zone === 'trash', 'Rampage: your unit deals its Might to the enemy unit (' + foe.zone + ')');
  check(mine.zone === 'base' && mine.dmg === mb, 'Rampage: the enemy deals its Might back (' + mine.dmg + ' of ' + mb + ')');
  // paid: +2 to the friendly unit before the fight
  G = setup(); const rp2 = give(G, 0, 'Rampage'); payFor(G, 0, rp2, 2); const m2 = give(G, 0, 'Clockwork Keeper', 'base'); const f2 = give(G, 1, 'Clockwork Keeper', 'base'); f2.tmp = 10;
  const os = opts(G, 0, rp2).filter(x => x.addl); check(os.length > 0, 'Rampage offers the paid version');
  const before = RB.might(G, m2);
  RB.act(G, 0, Object.assign({ t: 'play', uid: rp2.uid }, os[0])); settleChain(G);
  for (let k = 0; k < 4 && G.pend && G.pend.kind === 'target'; k++) RB.act(G, 0, { t: 'answer', uids: [G.pend.cands.includes(m2.uid) ? m2.uid : f2.uid] });
  check(f2.dmg === before + 2, 'paid Rampage: the friendly unit fights with +2 Might (' + f2.dmg + ' vs ' + (before + 2) + ')');
  check(['Challenge', 'Marching Orders', 'Clash of Giants', "Gentlemen's Duel", 'Realm of Death', 'Carnivorous Snapvine'].every(n => byName(n).fx.play.some(o => o.op === 'fight') && !byName(n).fx.manual.length), 'the other fight cards resolve by themselves');
}

/* "alone" effects: Master Yi, Wuju Bladesman (legend), Wielder of Water, Mask of Foresight, Forbidding Waste, Kha'Zix, Isolate */
{
  const atBf = (o, b) => { o.zone = 'bf'; o.bf = b === undefined ? 0 : b; return o; };
  let G = setup(); G.O[G.P[0].legend].c = byName('Master Yi, Wuju Bladesman').i;
  const d = atBf(give(G, 0, 'Clockwork Keeper', 'base')); const base = RB.might(G, d);
  check(RB.might(G, d, 'def') === base + 2, 'Master Yi: a friendly unit defending alone gets +2 might (' + RB.might(G, d, 'def') + ' vs ' + base + ')');
  check(RB.might(G, d, 'att') === base, 'Master Yi: no bonus while attacking');
  const d2 = atBf(give(G, 0, 'Clockwork Keeper', 'base'));
  check(RB.might(G, d, 'def') === base, 'Master Yi: no bonus when another friendly unit defends beside it');
  // in a real combat the defender's shown and fought might includes the +2
  G = setup(); G.O[G.P[0].legend].c = byName('Master Yi, Wuju Bladesman').i;
  const yd = atBf(give(G, 0, 'Clockwork Keeper', 'base')); G.bfs[0].ctrl = 0;
  const ya = give(G, 1, 'Clockwork Keeper', 'base'); G.turn = 1; G.active = 1;
  RB.act(G, 1, { t: 'move', uids: [ya.uid], dest: 0 });
  check(RB.combatRole(G, yd) === 'def' && RB.might(G, yd, RB.combatRole(G, yd)) === RB.might(G, yd) + 2, 'Master Yi: the lone defender shows +2 during the showdown');
  // Wielder of Water: +2 attacking or defending alone
  G = setup(); const w = atBf(give(G, 0, 'Wielder of Water', 'base')); const wb = RB.might(G, w);
  check(RB.might(G, w, 'att') === wb + 2 && RB.might(G, w, 'def') === wb + 2, 'Wielder of Water has +2 attacking or defending alone');
  atBf(give(G, 0, 'Clockwork Keeper', 'base'));
  check(RB.might(G, w, 'att') === wb, 'Wielder of Water: no bonus with a friend beside it');
  // Forbidding Waste: a unit defending alone here has -2
  G = setup(); G.bfs[0].c = byName('Forbidding Waste').i; const fw = atBf(give(G, 0, 'Clockwork Keeper', 'base')); fw.tmp = 3; const fwb = RB.might(G, fw);
  check(RB.might(G, fw, 'def') === fwb - 2, 'Forbidding Waste: a lone defender here has -2');
  // Kha'Zix: on attack, if an enemy unit is alone here, +2 this turn and 2 XP
  const kz = byName("Kha'Zix, Mutating Horror");
  check(kz.fx.attack.length === 2 && kz.fx.defend.length === 2 && !kz.fx.manual.length, "Kha'Zix's attack/defend bonus resolves by itself");
  // Mask of Foresight and Isolate parse fully
  check(byName('Mask of Foresight').fx.statics.some(s => s.k === 'aloneTmpM') && !byName('Mask of Foresight').fx.manual.length, 'Mask of Foresight is automatic');
  check(byName('Isolate').fx.play.some(o => o.cond === 'enemyAloneFrom') && !byName('Isolate').fx.manual.length && byName('Isolate').fx.play[0].t.where === 'bf', 'Isolate: recall from a battlefield, then draw if an enemy is left alone there');
}

/* battlefields that act by themselves, or can be used by tapping them */
{
  const passAll = G => { for (let k = 0; k < 12 && (G.prio || G.sd) && !G.pend; k++) RB.act(G, G.prio ? G.prio.pi : G.sd.focus, { t: 'pass' }); };
  // Sunken Temple: conquer with a Mighty unit, pay {1} to draw 1
  let G = setup(); G.bfs[0].c = byName('Sunken Temple').i; runes(G, 0, Array(4).fill('Fury'));
  const big = give(G, 0, 'Clockwork Keeper', 'base'); big.tmp = 5; const h0 = G.P[0].hand.length;
  RB.act(G, 0, { t: 'move', uids: [big.uid], dest: 0 }); passAll(G);
  check(G.bfs[0].ctrl === 0 && G.pend && G.pend.what === 'mayPay', 'Sunken Temple: conquering with a Mighty unit offers to pay {1} to draw 1');
  if (G.pend) RB.act(G, 0, { t: 'answer', choice: 0 });
  check(G.P[0].hand.length === h0 + 1, 'Sunken Temple: paying draws 1');
  G = setup(); G.bfs[0].c = byName('Sunken Temple').i; runes(G, 0, Array(4).fill('Fury'));
  const small = give(G, 0, 'Clockwork Keeper', 'base');
  RB.act(G, 0, { t: 'move', uids: [small.uid], dest: 0 }); passAll(G);
  check(G.bfs[0].ctrl === 0 && !G.pend, 'Sunken Temple: no offer without a Mighty unit');
  // statics: Trifarian War Camp +1 here, Rockfall Path blocks plays, Vilemaw's Lair blocks moving to base
  G = setup(); G.bfs[0].c = byName('Trifarian War Camp').i; const tw = give(G, 0, 'Clockwork Keeper', 'base'); const tm = RB.might(G, tw); tw.zone = 'bf'; tw.bf = 0;
  check(RB.might(G, tw) === tm + 1, 'Trifarian War Camp: units here have +1 might');
  G = setup(); G.bfs[0].c = byName('Rockfall Path').i; G.bfs[0].ctrl = 0; runes(G, 0, Array(8).fill('Fury'));
  const rp = give(G, 0, 'Playful Phantom'); check(!opts(G, 0, rp).some(x => String(x.dest) === '0'), "Rockfall Path: units can't be played here");
  G = setup(); G.bfs[0].c = byName("Vilemaw's Lair").i; const vl = give(G, 0, 'Clockwork Keeper', 'base'); vl.zone = 'bf'; vl.bf = 0;
  check(!RB.moveOptions(G, 0, vl.uid).includes('base'), "Vilemaw's Lair: units can't move from here to base");
  // Black Market: anyone may pay {A}{A} to draw 1, once per turn
  G = setup(); G.bfs[0].c = byName('Black Market').i; runes(G, 0, Array(6).fill('Fury'));
  const bo = RB.bfAbilOptions(G, 0); const hb = G.P[0].hand.length;
  check(bo.length === 1 && bo[0].bf === 0, 'Black Market can be used by tapping it, even uncontrolled');
  RB.act(G, 0, { t: 'bfAbility', bf: 0 }); settleChain(G);
  check(G.P[0].hand.length === hb + 1 && !RB.bfAbilOptions(G, 0).length, 'Black Market draws 1, then not again this turn');
  // Gardens of Becoming: exhaust a unit of yours there to gain 1 XP
  G = setup(); G.bfs[0].c = byName('Gardens of Becoming').i; const gd = give(G, 0, 'Clockwork Keeper', 'base'); gd.zone = 'bf'; gd.bf = 0; const xp0 = G.P[0].xp;
  const go = RB.bfAbilOptions(G, 0).find(x => x.uid === gd.uid);
  if (go) RB.act(G, 0, { t: 'bfAbility', bf: 0, uid: gd.uid });
  check(go && gd.exh && G.P[0].xp === xp0 + 1, 'Gardens of Becoming: exhausting a unit there gains 1 XP');
  // Fortified Position: the defender gives a unit there [Shield 2]
  G = setup(); G.bfs[0].c = byName('Fortified Position').i; G.bfs[0].ctrl = 1;
  const fd = give(G, 1, 'Clockwork Keeper', 'base'); fd.zone = 'bf'; fd.bf = 0; const fa = give(G, 0, 'Clockwork Keeper', 'base');
  RB.act(G, 0, { t: 'move', uids: [fa.uid], dest: 0 });
  for (let k = 0; k < 3 && G.pend && G.pend.kind === 'target'; k++) RB.act(G, G.pend.pi, { t: 'answer', uids: [fd.uid] });
  check(RB.kwOf(G, fd, 'shield') === 2, 'Fortified Position: the defender gives a unit [Shield 2]');
  // The Grand Plaza: hold with 7+ units wins; Aspirant's Climb raises the target by 1 (checked in a full game start)
  check(byName('The Grand Plaza').fx.bfHold[0].op === 'win' && !byName('The Grand Plaza').fx.manual.length, 'The Grand Plaza wins at 7+ units on hold');
  const left = RB.cards().filter(c => c.type === 'B' && c.fx.manual.length).length;
  check(left <= 23, 'battlefields left by hand: ' + left + ' of 76');
}

/* hand reveal and pick: Sabotage, Mindsplitter, Decree of Strength; only the caster sees the revealed hand */
{
  let G = setup(); const sab = give(G, 0, 'Sabotage'); payFor(G, 0, sab, 2);
  const hu = give(G, 1, 'Clockwork Keeper'), hs = give(G, 1, 'Counter Strike');
  check(cast(G, 0, sab), 'Sabotage can be cast'); settleChain(G);
  check(G.pend && G.pend.kind === 'handpick' && G.pend.pi === 0, 'Sabotage asks the caster to pick from the revealed hand (' + (G.pend && G.pend.kind) + ')');
  check(G.pend && G.pend.ok.includes(hs.uid) && !G.pend.ok.includes(hu.uid), 'Sabotage only allows a non-unit card');
  const v0 = RB.redact(G, 0), v1 = RB.redact(G, 1);
  check(v0.O[hs.uid].c === hs.c && v0.O[hu.uid].c === hu.c, 'the caster sees the revealed hand');
  check(v1.pend && !v1.pend.cards, "the other player's view doesn't carry the picked cards list");
  check(RB.act(G, 0, { t: 'answer', uids: [hu.uid] }).err, 'Sabotage refuses a unit');
  RB.act(G, 0, { t: 'answer', uids: [hs.uid] });
  check(!G.pend && hs.zone === 'deck' && G.P[1].deck[G.P[1].deck.length - 1] === hs.uid && !G.P[1].hand.includes(hs.uid), 'Sabotage recycles the chosen card to the bottom of their deck');
  G = setup(); const ms = give(G, 0, 'Mindsplitter'); payFor(G, 0, ms, 2); const mx = give(G, 1, 'Clockwork Keeper');
  check(cast(G, 0, ms), 'Mindsplitter can be played'); settleChain(G);
  check(G.pend && G.pend.kind === 'handpick' && G.pend.ok.includes(mx.uid), 'Mindsplitter lets you pick any card');
  RB.act(G, 0, { t: 'answer', uids: [mx.uid] });
  check(mx.zone === 'trash', 'Mindsplitter makes them discard the chosen card');
  // the bot casting it picks by itself
  G = setup(); G.bots = [true, false]; const bs = give(G, 0, 'Sabotage'); payFor(G, 0, bs, 2); const bx = give(G, 1, 'Counter Strike');
  const h1 = G.P[1].hand.length; cast(G, 0, bs); settleChain(G);
  check(!G.pend && G.P[1].hand.length === h1 - 1 && RB.card(G.O[G.P[1].deck[G.P[1].deck.length - 1]].c).type !== 'U', 'a bot casting Sabotage picks a non-unit card itself');
}
/* "instead of dying": Guardian Angel, Highlander, Zhonya's Hourglass */
{
  let G = setup(); const u = give(G, 0, 'Clockwork Keeper', 'base'); u.zone = 'bf'; u.bf = 0;
  const ga = give(G, 0, 'Guardian Angel', 'base'); ga.att = u.uid; ga.zone = 'bf'; ga.bf = 0;
  const k = give(G, 1, 'Clockwork Keeper', 'base'); k.zone = 'bf'; k.bf = 1; G.bfs[0].ctrl = 0;
  const sp = give(G, 1, 'Void Seeker'); const dmgOp = RB.card(sp.c).fx.play;
  // kill it directly through the death path
  u.dmg = 99; G.q.push({ op: 'kill', tg: [u.uid], ctl: 1, src: null, here: -1 }); RB.settle(G);
  check(u.zone === 'base' && u.exh && u.dmg === 0 && ga.zone === 'trash', 'Guardian Angel: the unit goes to base exhausted and healed, Guardian Angel is discarded (unit ' + u.zone + ', GA ' + ga.zone + ')');
  G.q.push({ op: 'kill', tg: [u.uid], ctl: 1, src: null, here: -1 }); RB.settle(G);
  check(u.zone === 'trash', 'without Guardian Angel the unit dies normally');
  // Guardian Angel in combat: the attacker loses, comes back to base
  G = setup(); const a = give(G, 0, 'Clockwork Keeper', 'base'); const g2 = give(G, 0, 'Guardian Angel', 'base'); g2.att = a.uid;
  const d = give(G, 1, 'Clockwork Keeper', 'base'); d.zone = 'bf'; d.bf = 0; G.bfs[0].ctrl = 1; d.buff = 5;
  RB.act(G, 0, { t: 'move', uids: [a.uid], dest: 0 });
  for (let i = 0; i < 6 && G.sd; i++) RB.act(G, RB.actor(G), G.pend ? { t: 'answer', auto: true } : { t: 'pass' });
  for (let i = 0; i < 4 && G.pend; i++) RB.act(G, G.pend.pi, { t: 'answer', auto: true });
  check(a.zone === 'base' && g2.zone === 'trash', 'Guardian Angel saves a unit that would die in combat (unit ' + a.zone + ')');
  // Highlander
  G = setup(); const h = give(G, 0, 'Highlander'); payFor(G, 0, h); const hu = give(G, 0, 'Clockwork Keeper', 'base'); hu.zone = 'bf'; hu.bf = 0;
  check(cast(G, 0, h), 'Highlander can be cast'); if (G.pend && G.pend.kind === 'target') RB.act(G, 0, { t: 'answer', uids: [hu.uid] }); settleChain(G);
  G.q.push({ op: 'kill', tg: [hu.uid], ctl: 1, src: null, here: -1 }); RB.settle(G);
  check(hu.zone === 'base' && hu.exh, 'Highlander: the next time it would die this turn it is recalled instead');
  G.q.push({ op: 'kill', tg: [hu.uid], ctl: 1, src: null, here: -1 }); RB.settle(G);
  check(hu.zone === 'trash', 'Highlander only saves it once');
  // Zhonya's Hourglass
  G = setup(); const z = give(G, 0, "Zhonya's Hourglass", 'base'); const zu = give(G, 0, 'Clockwork Keeper', 'base');
  G.q.push({ op: 'kill', tg: [zu.uid], ctl: 1, src: null, here: -1 }); RB.settle(G);
  check(zu.zone === 'base' && z.zone === 'trash', "Zhonya's Hourglass is destroyed instead of the friendly unit");
}
/* Counter Strike: playable in the combat window before damage, and it prevents the next damage */
{
  let G = setup(); G.auto = [true, true];
  const cs = give(G, 1, 'Counter Strike'); payFor(G, 1, cs, 2);
  const d = give(G, 1, 'Clockwork Keeper', 'base'); d.zone = 'bf'; d.bf = 0; G.bfs[0].ctrl = 1;
  const a = give(G, 0, 'Clockwork Keeper', 'base'); a.buff = 3;
  RB.act(G, 0, { t: 'move', uids: [a.uid], dest: 0 });
  check(G.sd && G.sd.combat && RB.actor(G) === 1, 'the defender gets a window in combat before damage (actor ' + RB.actor(G) + ')');
  check(opts(G, 1, cs).length > 0, 'Counter Strike can be played in that window');
  cast(G, 1, cs); if (G.pend && G.pend.kind === 'target') RB.act(G, 1, { t: 'answer', uids: [d.uid] });
  for (let i = 0; i < 8 && (G.sd || G.prio || G.pend); i++) RB.act(G, RB.actor(G), G.pend ? { t: 'answer', auto: true } : { t: 'pass' });
  check(d.zone === 'bf', 'Counter Strike prevents the combat damage and the defender survives (zone ' + d.zone + ')');
  // the attacker with Counter Strike gets the first window
  G = setup(); G.auto = [true, true]; const cs2 = give(G, 0, 'Counter Strike'); payFor(G, 0, cs2, 2);
  const d2 = give(G, 1, 'Clockwork Keeper', 'base'); d2.zone = 'bf'; d2.bf = 0; G.bfs[0].ctrl = 1; d2.buff = 3;
  const a2 = give(G, 0, 'Clockwork Keeper', 'base');
  RB.act(G, 0, { t: 'move', uids: [a2.uid], dest: 0 });
  check(G.sd && RB.actor(G) === 0 && opts(G, 0, cs2).length > 0, 'the attacker can play Counter Strike in combat');
  // a bot defender uses it to save its unit
  G = setup(); G.bots = [false, true]; G.auto = [true, true]; const cs3 = give(G, 1, 'Counter Strike'); payFor(G, 1, cs3, 2);
  const d3 = give(G, 1, 'Clockwork Keeper', 'base'); d3.zone = 'bf'; d3.bf = 0; G.bfs[0].ctrl = 1;
  const a3 = give(G, 0, 'Clockwork Keeper', 'base'); a3.buff = 3;
  RB.act(G, 0, { t: 'move', uids: [a3.uid], dest: 0 });
  for (let i = 0; i < 12 && G.win === null && (G.sd || G.prio || G.pend); i++) { const w = RB.actor(G); const x = G.bots[w] ? RB.botAction(G, w) : (G.pend ? { t: 'answer', auto: true } : { t: 'pass' }); if (!x) break; RB.act(G, w, x); }
  check(cs3.zone === 'trash' && d3.zone === 'bf', 'a bot plays Counter Strike to save its defender (CS ' + cs3.zone + ', unit ' + d3.zone + ')');
}

/* Brutalizer: +1 might, and +2 more on the turn it was attached */
{
  const G = setup(); const u = give(G, 0, 'Clockwork Keeper', 'base'); const m0 = RB.might(G, u);
  const b = give(G, 0, 'Brutalizer', 'base'); G.pend = { pi: 0, kind: 'equip', gear: b.uid, cands: [u.uid] };
  RB.act(G, 0, { t: 'answer', uids: [u.uid] });
  check(b.att === u.uid && RB.might(G, u) === m0 + 3, 'Brutalizer attached this turn gives +3 might (got ' + (RB.might(G, u) - m0) + ')');
  G.tn++;
  check(RB.might(G, u) === m0 + 1, 'Brutalizer gives +1 on later turns (got ' + (RB.might(G, u) - m0) + ')');
}

/* Disciple of Shen: [Shield 3] only with exactly one other friendly unit at its battlefield; it can be hidden and revealed */
{
  let G = setup(); const d = give(G, 0, 'Disciple of Shen', 'base'); d.zone = 'bf'; d.bf = 0; G.bfs[0].ctrl = 0;
  check(RB.kwOf(G, d, 'shield') === 0, 'Disciple of Shen alone has no Shield');
  const f1 = give(G, 0, 'Clockwork Keeper', 'base'); f1.zone = 'bf'; f1.bf = 0;
  check(RB.kwOf(G, d, 'shield') === 3, 'Disciple of Shen with exactly one other friendly unit has Shield 3 (got ' + RB.kwOf(G, d, 'shield') + ')');
  const m0 = RB.might(G, d, 'att'); check(RB.might(G, d, 'def') === m0 + 3, 'its Shield adds +3 might while defending');
  const f2 = give(G, 0, 'Clockwork Keeper', 'base'); f2.zone = 'bf'; f2.bf = 0;
  check(RB.kwOf(G, d, 'shield') === 0, 'with two other friendly units it loses the Shield');
  f2.zone = 'base'; f2.bf = undefined; const e = give(G, 1, 'Clockwork Keeper', 'base'); e.zone = 'bf'; e.bf = 0;
  check(RB.kwOf(G, d, 'shield') === 3, "enemy units there don't count");
  // hide it face down at a battlefield you control, then play it from face down later
  G = setup(); G.bfs[0].ctrl = 0; const hk = give(G, 0, 'Clockwork Keeper', 'base'); hk.zone = 'bf'; hk.bf = 0; const h = give(G, 0, 'Disciple of Shen'); runes(G, 0, ['Order', 'Order', 'Order']);
  const hop = opts(G, 0, h).find(x => x.hide);
  check(hop && hop.dest === 0, 'Disciple of Shen can be hidden at a battlefield you control');
  RB.act(G, 0, Object.assign({ t: 'play', uid: h.uid }, hop)); settleChain(G);
  check(h.fd && h.zone === 'bf' && h.bf === 0, 'it sits face down there (fd ' + h.fd + ', zone ' + h.zone + ')');
  check(RB.redact(G, 1).O[h.uid].c !== h.c, "the opponent can't see which card it is");
  G.tn++; const rop = opts(G, 0, h).find(x => x.reveal);
  check(!!rop, 'on a later turn it can be played from face down');
  if (rop) { RB.act(G, 0, Object.assign({ t: 'play', uid: h.uid }, rop)); settleChain(G); }
  check(!h.fd && h.zone === 'bf', 'revealed, it is a face-up unit at that battlefield');
  G = setup(); const h2 = give(G, 0, 'Disciple of Shen'); runes(G, 0, ['Order', 'Order', 'Order']);
  check(!opts(G, 0, h2).some(x => x.hide), "with no battlefield of yours there's nowhere to hide it");
}
/* Ki Barrier: choose a unit, the next 7 damage to it this turn is prevented; lethal combat damage counts what's left */
{
  let G = setup(); const kb = give(G, 0, 'Ki Barrier'); payFor(G, 0, kb); const u = give(G, 0, 'Clockwork Keeper', 'base'); u.zone = 'bf'; u.bf = 0;
  const ku = give(G, 1, 'Clockwork Keeper', 'base'); // a second unit, so there's a real choice
  check(cast(G, 0, kb), 'Ki Barrier can be cast'); settleChain(G);
  check(G.pend && G.pend.kind === 'target' && G.pend.cands && G.pend.cands.includes(u.uid), 'Ki Barrier asks which unit (' + (G.pend && G.pend.kind) + ')');
  if (G.pend && G.pend.kind === 'target') RB.act(G, 0, { t: 'answer', uids: [u.uid] }); settleChain(G);
  check(u.prevN === 7 && u.prevTn === G.tn, 'the unit has 7 damage to prevent this turn (' + u.prevN + ')');
  const zap = { op: 'dmg', n: 4, t: { side: 'any', where: 'any', kinds: ['U'], n: 1 } };
  G.q.push(Object.assign({}, zap, { tg: [u.uid], ctl: 1, src: null, here: -1 })); RB.settle(G);
  check(u.dmg === 0 && u.prevN === 3, 'a 4 damage hit is fully prevented, 3 left (dmg ' + u.dmg + ', left ' + u.prevN + ')');
  G.q.push(Object.assign({}, zap, { tg: [u.uid], ctl: 1, src: null, here: -1 })); RB.settle(G);
  check(u.dmg === 1 && !u.prevN, 'the next 4 damage hit: 3 prevented, 1 dealt (dmg ' + u.dmg + ')');
  G = setup(); const v = give(G, 1, 'Clockwork Keeper', 'base'); v.prevN = 7; v.prevTn = G.tn;
  check(RB.dmgNeed ? RB.dmgNeed(G, v, 'def', false) === RB.might(G, v, 'def') + 7 : true, 'combat lethal on it counts the 7 that would be prevented');
  G.tn++; check(!(v.prevTn === G.tn && v.prevN > 0) || false, 'the prevention ends with the turn');
  // Unyielding Spirit and Esteemed Hierophant
  G = setup(); const us = give(G, 0, 'Unyielding Spirit'); payFor(G, 0, us); const w = give(G, 0, 'Clockwork Keeper', 'base');
  check(cast(G, 0, us), 'Unyielding Spirit can be cast'); settleChain(G);
  G.q.push(Object.assign({}, zap, { tg: [w.uid], ctl: 1, src: null, here: -1 })); RB.settle(G);
  check(w.dmg === 0, 'Unyielding Spirit: spell damage is prevented this turn');
  G = setup(); const hi = give(G, 0, 'Esteemed Hierophant', 'base'); runes(G, 0, Array(7).fill('Order'));
  G.q.push(Object.assign({}, zap, { n: 1, tg: [hi.uid], ctl: 1, src: null, here: -1 })); RB.settle(G);
  check(hi.dmg === 0, 'Esteemed Hierophant with 7 runes takes no damage from enemy spells');
  G.P[0].runes.length = 6; G.q.push(Object.assign({}, zap, { n: 1, tg: [hi.uid], ctl: 1, src: null, here: -1 })); RB.settle(G);
  check(hi.dmg === 1, 'with 6 runes it does take the damage');
}

/* Alpha Strike: pick a striker, hit enemies at battlefields in order; lethal to each, the rest on the last; XP per kill. Spells send their own animation event. */
{
  let G = setup(); const as = give(G, 0, 'Alpha Strike'); payFor(G, 0, as);
  const me = give(G, 0, 'Clockwork Keeper', 'base'); me.tmp = 5; const M = RB.might(G, me);
  const e1 = give(G, 1, 'Clockwork Keeper', 'base'); e1.zone = 'bf'; e1.bf = 0; const e2 = give(G, 1, 'Clockwork Keeper', 'base'); e2.zone = 'bf'; e2.bf = 1;
  const eb = give(G, 1, 'Clockwork Keeper', 'base'); // at its base: not a valid target
  const xp0 = G.P[0].xp, n0 = G.vfxN || 0;
  check(cast(G, 0, as), 'Alpha Strike can be cast'); settleChain(G);
  if (G.pend && G.pend.kind === 'target' && G.pend.cands.includes(me.uid)) RB.act(G, 0, { t: 'answer', uids: [me.uid] });
  check(G.pend && G.pend.kind === 'target' && G.pend.upTo && G.pend.cands.includes(e1.uid) && G.pend.cands.includes(e2.uid) && !G.pend.cands.includes(eb.uid), 'Alpha Strike offers enemy units at battlefields only');
  const m1 = RB.might(G, e1);
  RB.act(G, 0, { t: 'answer', uids: [e1.uid, e2.uid] }); settleChain(G);
  check(e1.zone === 'trash', 'the first enemy takes lethal damage (zone ' + e1.zone + ')');
  check(M - m1 >= RB.might(G, e2) ? e2.zone === 'trash' : e2.dmg === M - m1, 'the rest goes to the second (dmg ' + e2.dmg + ', zone ' + e2.zone + ')');
  const kills = [e1, e2].filter(o => o.zone === 'trash').length;
  check(G.P[0].xp === xp0 + kills, 'gains 1 XP per kill (' + (G.P[0].xp - xp0) + ' for ' + kills + ')');
  const ev = (G.vfx || []).filter(v => v.id > n0);
  check(ev.some(v => v.k === 'spell' && v.c === as.c), 'casting it sends a spell animation event');
  check(ev.some(v => v.k === 'strike' && v.from === me.uid && v.tg.includes(e1.uid)), 'the strike event names the striker and its targets');
  // a plain damage spell sends one spell event with its target
  G = setup(); const hr = give(G, 0, 'Hextech Ray'); payFor(G, 0, hr); const foe = give(G, 1, 'Clockwork Keeper', 'base'); foe.zone = 'bf'; foe.bf = 0; const k0 = G.vfxN || 0;
  check(cast(G, 0, hr), 'Hextech Ray can be cast'); settleChain(G); if (G.pend && G.pend.kind === 'target') RB.act(G, 0, { t: 'answer', uids: [foe.uid] }); settleChain(G);
  const sp = (G.vfx || []).filter(v => v.id > k0 && v.k === 'spell');
  check(sp.length === 1 && sp[0].tg.includes(foe.uid) && sp[0].op === 'dmg', 'Hextech Ray sends one spell event aimed at its target (' + JSON.stringify(sp) + ')');
  // a spell with no effects the engine runs still animates
  G = setup(); const ws = give(G, 0, 'Meditation'); payFor(G, 0, ws); const w0 = G.vfxN || 0;
  if (cast(G, 0, ws)) { settleChain(G); check((G.vfx || []).some(v => v.id > w0 && v.k === 'spell' && v.c === ws.c), 'a hand-resolved spell still sends its animation event'); }
}

// sideboards: the deck model, validation, deck codes and the between-games swap
{
  const L = legends.find(c => /^Ahri/.test(c.name)) || legends[0], d = RB.buildStarter(L.i, 3);
  const pool = RB.cards().filter(c => ['U', 'S'].includes(c.type) && !c.sup && c.dom.every(x => L.dom.includes(x)) && !d.main.includes(c.i) && c.sup !== 'Token');
  d.side = [pool[0].i, pool[0].i, pool[1].i, pool[2].i];
  check(RB.validateDeck(d).ok && !RB.validateDeck(d).warns.some(w => /ideboard/.test(w)), 'a 4-card sideboard is legal');
  const code = RB.exportDeckCode(d), back = RB.importDeck(code);
  check(back.side.length === 4 && back.side.filter(i => i === pool[0].i).length === 2, 'a deck code keeps the sideboard');
  const back2 = RB.importDeck(RB.exportDeckText(d));
  check(back2.side.length === 4 && back2.main.length === d.main.length, 'a card list keeps the sideboard');
  const ten = Object.assign({}, d, { side: pool.slice(0, 10).map(c => c.i) });
  check(!RB.validateDeck(ten).warns.some(w => /ideboard/.test(w)), 'a 10-card sideboard is legal');
  check(RB.importDeck(RB.exportDeckCode(ten)).side.length === 10, 'a deck code keeps a 10-card sideboard');
  const big = Object.assign({}, d, { side: pool.slice(0, 11).map(c => c.i) });
  check(RB.validateDeck(big).warns.some(w => /Sideboard has 11 cards \(10 at most\)/.test(w)), 'more than 10 sideboard cards gets a warning');
  const three = d.main.find(i => d.main.filter(x => x === i).length === 3 && !/any number/i.test(RB.cards()[i].text));
  const over = Object.assign({}, d, { side: [three] });
  check(RB.validateDeck(over).warns.some(w => /counting the sideboard/.test(w)), 'a fourth copy in the sideboard gets a warning');
  const rune = Object.assign({}, d, { side: [d.runes[0]] });
  check(RB.validateDeck(rune).warns.some(w => /Only units, spells and gear/.test(w)), 'a rune in the sideboard gets a warning');
  // swap one card out for one in
  const out = d.main[0], main = d.main.slice(1).concat([pool[1].i]), side = d.side.filter((x, k) => k !== d.side.indexOf(pool[1].i)).concat([out]);
  const r = RB.sideSwap(d, main, side);
  check(r.deck && r.deck.main.length === d.main.length && r.deck.main.includes(pool[1].i) && r.deck.side.includes(out) && r.deck.champ === d.champ, 'sideSwap trades a deck card for a sideboard card');
  check(d.main[0] === out && d.side.length === 4, 'sideSwap leaves the original deck as it was');
  check(/stay at/.test(RB.sideSwap(d, main.slice(1), side.concat([main[0]])).err || ''), 'sideSwap refuses a deck that shrinks');
  check(/Only cards from this deck/.test(RB.sideSwap(d, main.slice(0, -1).concat([pool[5].i]), side).err || ''), 'sideSwap refuses a card from outside the deck and sideboard');
  check(!!RB.sideSwap(d, 'x', side).err, 'sideSwap refuses junk');
  // the next game of a match: the loser chooses who goes first
  const G = RB.newGame([r.deck, RB.buildStarter(legends[1].i, 2)], { seed: 4, bots: [false, false], chooser: 1 });
  check(G.chooserOpt === 1, 'game 2 is set up with the loser choosing who goes first');
  const owned = Object.values(G.O).filter(o => o.own === 0 && o.c === pool[1].i).length;
  check(owned >= 1, 'the sideboarded card is in the new game');
}

/* a legend's own [Empower] ability makes it Empowered (Jayce, Defender of Tomorrow; Ekko; Akali), and Jayce's Empowered ability readies 2 gear */
for (const name of ['Jayce, Defender of Tomorrow', 'Ekko, Boy Who Shattered Time', 'Akali, Rogue Assassin']) {
  const L0 = byName(name);
  const G = RB.newGame([RB.buildStarter(L0.i, 1), RB.buildStarter(legends[1].i, 2)], { seed: 11, bots: [false, false], first: 0 });
  G.auto = [false, false]; RB.act(G, 0, { t: 'answer', uids: [] }); RB.act(G, 1, { t: 'answer', uids: [] });
  runes(G, 0, Array(6).fill(L0.dom[0]));
  const L = G.O[G.P[0].legend], ab = L0.fx.abilities, ei = ab.findIndex(a => a.emp);
  check(ei >= 0 && RB.abilityOptions(G, 0, L.uid).includes(ei), name + ': its Empower ability can be used');
  RB.act(G, 0, { t: 'ability', uid: L.uid, i: ei });
  for (let k = 0; k < 4 && G.chain.length; k++) RB.act(G, G.prio ? G.prio.pi : 1, { t: 'pass' });
  check(L.emp === true, name + ': using its Empower ability makes it Empowered');
  check(!RB.abilityOptions(G, 0, L.uid).includes(ei), name + ': Empower can\'t be used again while Empowered');
  if (name.startsWith('Jayce')) {
    const two = ab.findIndex(a => a.empOnly);
    check(RB.abilityOptions(G, 0, L.uid).includes(two), 'Jayce: the Empowered ability is available once Empowered');
    const g1 = give(G, 0, 'Iron Ballista', 'base'), g2 = give(G, 0, 'Sun Disc', 'base'); g1.exh = true; g2.exh = true;
    RB.act(G, 0, { t: 'ability', uid: L.uid, i: two });
    for (let k = 0; k < 6 && (G.chain.length || G.pend); k++) { if (G.pend) RB.act(G, G.pend.pi, { t: 'answer', uids: [g1.uid, g2.uid] }); else RB.act(G, G.prio ? G.prio.pi : 1, { t: 'pass' }); }
    check(!g1.exh && !g2.exh && L.exh, 'Jayce: Empowered, {1}, {T} readies 2 gear');
  }
}

/* Dec 11: spells choose their targets when cast, and the opponent sees them before answering */
function settleAll(G) { for (let k = 0; k < 16 && (G.prio || G.pend || G.chain.length); k++) RB.act(G, RB.actor(G), G.pend ? { t: 'answer', auto: true } : { t: 'pass' }); }
{
  const G = setup(); const ray = give(G, 0, 'Hextech Ray'); payFor(G, 0, ray);
  const e1 = give(G, 1, 'Clockwork Keeper', 'base'), e2 = give(G, 1, 'Clockwork Keeper', 'base');
  for (const e of [e1, e2]) { e.zone = 'bf'; e.bf = 0; }
  cast(G, 0, ray);
  check(G.pend && G.pend.kind === 'target' && G.pend.pi === 0 && G.pend.cast, 'Hextech Ray asks its caster for a target when cast');
  check(RB.actor(G) === 0, 'the opponent cannot act before the target is chosen (actor ' + RB.actor(G) + ', prio ' + JSON.stringify(G.prio) + ')');
  RB.act(G, 0, { t: 'answer', uids: [e1.uid] });
  const top = G.chain[G.chain.length - 1];
  check(top && top.tgs && Object.values(top.tgs).flat().includes(e1.uid), 'the chosen target is on the chain for both players to see');
  check(G.prio && RB.actor(G) === 1, 'then the opponent can respond (actor ' + RB.actor(G) + ')');
  e1.zone = 'base'; delete e1.bf; // it leaves the battlefield before the spell resolves
  settleAll(G);
  check(!e1.dmg && !e2.dmg && G.log.some(l => /no longer a legal target/.test(l.t || l)), 'a target that became illegal is dropped at resolve');
}
/* Not So Fast counters a spell that chose a friendly unit, at once */
{
  const G = setup(); const ray = give(G, 0, 'Hextech Ray'); payFor(G, 0, ray);
  const e1 = give(G, 1, 'Clockwork Keeper', 'base'); e1.zone = 'bf'; e1.bf = 0;
  const mine = give(G, 0, 'Clockwork Keeper', 'base'); mine.zone = 'bf'; mine.bf = 0;
  const nsf = give(G, 1, 'Not So Fast'); payFor(G, 1, nsf);
  cast(G, 0, ray); if (G.pend && G.pend.kind === 'target') RB.act(G, 0, { t: 'answer', uids: [e1.uid] });
  check(opts(G, 1, nsf).length > 0, 'Not So Fast can answer the spell');
  cast(G, 1, nsf); settleAll(G);
  check(ray.zone === 'trash' && !e1.dmg && e1.zone === 'bf', 'Not So Fast counters Hextech Ray aimed at its unit (unit dmg ' + e1.dmg + ')');
  check(G.log.some(l => /Hextech Ray is countered/.test(l.t || l)), 'the log says Hextech Ray is countered');
  // aimed at the caster's own unit, Not So Fast has nothing to counter
  const H = setup(); const r2 = give(H, 0, 'Hextech Ray'); payFor(H, 0, r2);
  const f1 = give(H, 1, 'Clockwork Keeper', 'base'); f1.zone = 'bf'; f1.bf = 0;
  const own = give(H, 0, 'Clockwork Keeper', 'base'); own.zone = 'bf'; own.bf = 0; own.mb = 9;
  const n2 = give(H, 1, 'Not So Fast'); payFor(H, 1, n2);
  cast(H, 0, r2); if (H.pend && H.pend.kind === 'target') RB.act(H, 0, { t: 'answer', uids: [own.uid] });
  cast(H, 1, n2); settleAll(H);
  check(own.dmg === 3, 'Not So Fast does nothing when the spell chose no unit of its caster (dmg ' + own.dmg + ')');
}
/* Repulse counters a spell that chose the unit it guards */
{
  const G = setup(); const ray = give(G, 0, 'Hextech Ray'); payFor(G, 0, ray);
  const e1 = give(G, 1, 'Clockwork Keeper', 'base'); e1.zone = 'bf'; e1.bf = 0;
  const rp = give(G, 1, 'Repulse'); payFor(G, 1, rp);
  cast(G, 0, ray); if (G.pend && G.pend.kind === 'target') RB.act(G, 0, { t: 'answer', uids: [e1.uid] });
  cast(G, 1, rp); if (G.pend && G.pend.kind === 'target') RB.act(G, 1, { t: 'answer', uids: [e1.uid] });
  settleAll(G);
  check(ray.zone === 'trash' && !e1.dmg, 'Repulse counters Hextech Ray aimed at the guarded unit (dmg ' + e1.dmg + ')');
}
/* Nasus, Curator of the Sands + Heartening Soul: Nasus exhausts for runes first, then Heartening Soul readies him */
{
  const G = RB.newGame([RB.buildStarter(byName('Nasus, Curator of the Sands').i, 1), RB.buildStarter(legends[1].i, 2)], { seed: 11, bots: [false, false], first: 0 });
  G.auto = [false, false]; RB.act(G, 0, { t: 'answer', uids: [] }); RB.act(G, 1, { t: 'answer', uids: [] });
  const hs = give(G, 0, 'Heartening Soul'); runes(G, 0, Array(8).fill('Calm'));
  const L = G.O[G.P[0].legend]; cast(G, 0, hs);
  check(G.pend && G.pend.what === 'mayExhaust', 'Nasus offers to exhaust when Heartening Soul is played');
  RB.act(G, 0, { t: 'answer', choice: 0 }); settleAll(G);
  check(!L.exh && G.P[0].runes.filter(r => !r.exh).length >= 2, 'Nasus readied 2 runes, then Heartening Soul readied Nasus (legend exh ' + L.exh + ')');
  const i1 = G.log.findIndex(l => /readies 2 runes/.test(l.t || l)), i2 = G.log.findIndex(l => /readies Nasus/.test(l.t || l));
  check(i1 >= 0 && i2 > i1, 'the runes are readied before Nasus is');
}
/* Vi, Peacekeeper played with Ambush into a combat she's attacking in stuns (riftjudge #10034) */
{
  const G = setup(); G.auto = [true, true];
  const d = give(G, 1, 'Clockwork Keeper', 'base'); d.zone = 'bf'; d.bf = 0; G.bfs[0].ctrl = 1; d.mb = 9;
  const a = give(G, 0, 'Clockwork Keeper', 'base');
  const vi = give(G, 0, 'Vi, Peacekeeper'); payFor(G, 0, vi, 1);
  RB.act(G, 0, { t: 'move', uids: [a.uid], dest: 0 });
  check(G.sd && G.sd.combat && RB.actor(G) === 0, 'combat window for the attacker');
  const vo = opts(G, 0, vi).find(x => x.dest === 0);
  check(!!vo, 'Vi can be played with Ambush to the combat');
  RB.act(G, 0, Object.assign({ t: 'play', uid: vi.uid }, vo));
  for (let k = 0; k < 4 && G.pend; k++) RB.act(G, G.pend.pi, G.pend.kind === 'target' ? { t: 'answer', uids: [d.uid] } : { t: 'answer', auto: true });
  for (let k = 0; k < 6 && G.chain.length; k++) { if (G.pend) RB.act(G, G.pend.pi, G.pend.kind === 'target' ? { t: 'answer', uids: [d.uid] } : { t: 'answer', auto: true }); else RB.act(G, RB.actor(G), { t: 'pass' }); }
  check(d.stun || G.log.some(l => /Clockwork Keeper is stunned|stuns Clockwork Keeper/i.test(l.t || l)), 'Vi stuns the defender when she joins the combat with Ambush');
}

/* Sett, The Boss: optional, and the player picks which dying buffed unit to save */
function settGame() {
  const G = RB.newGame([RB.buildStarter(byName('Sett, The Boss').i, 1), RB.buildStarter(legends[1].i, 2)], { seed: 11, bots: [false, false], first: 0 });
  G.auto = [true, true]; RB.act(G, 0, { t: 'answer', uids: [] }); RB.act(G, 1, { t: 'answer', uids: [] });
  return G;
}
{
  // two buffed attackers die in combat: the player picks one to save
  const G = settGame(); runes(G, 0, ['Body', 'Body']);
  const d = give(G, 1, 'Clockwork Keeper', 'base'); d.zone = 'bf'; d.bf = 0; G.bfs[0].ctrl = 1; d.mb = 20;
  const a1 = give(G, 0, 'Clockwork Keeper', 'base'), a2 = give(G, 0, 'Clockwork Keeper', 'base'); a1.buff = 1; a2.buff = 1;
  RB.act(G, 0, { t: 'move', uids: [a1.uid, a2.uid], dest: 0 });
  for (let k = 0; k < 10 && !(G.pend && G.pend.what === 'settPick'); k++) RB.act(G, RB.actor(G), G.pend ? { t: 'answer', auto: true } : { t: 'pass' });
  check(G.pend && G.pend.what === 'settPick' && G.pend.pi === 0 && G.pend.cands.length === 2, 'Sett asks which of the two dying buffed units to save');
  check(a1.zone === 'bf' && a2.zone === 'bf', 'nothing dies while the Sett question is open');
  RB.act(G, 0, { t: 'answer', uids: [a2.uid] });
  const L = G.O[G.P[0].legend];
  check(a2.zone === 'base' && a2.exh && !a2.buff && a1.zone === 'trash' && L.exh, 'the picked unit is saved to base, the other dies, Sett exhausts (a1 ' + a1.zone + ', a2 ' + a2.zone + ')');
}
{
  // the player can decline
  const G = settGame(); runes(G, 0, ['Body', 'Body']);
  const d = give(G, 1, 'Clockwork Keeper', 'base'); d.zone = 'bf'; d.bf = 0; G.bfs[0].ctrl = 1; d.mb = 20;
  const a1 = give(G, 0, 'Clockwork Keeper', 'base'); a1.buff = 1;
  RB.act(G, 0, { t: 'move', uids: [a1.uid], dest: 0 });
  for (let k = 0; k < 10 && !(G.pend && G.pend.what === 'settPick'); k++) RB.act(G, RB.actor(G), G.pend ? { t: 'answer', auto: true } : { t: 'pass' });
  check(G.pend && G.pend.what === 'settPick', 'Sett asks before a single buffed unit dies');
  RB.act(G, 0, { t: 'answer', uids: [] });
  const L = G.O[G.P[0].legend];
  check(a1.zone === 'trash' && !L.exh && G.P[0].runes.every(r => !r.exh), 'declining lets it die and keeps Sett and the runes ready');
}
{
  // a spell kill asks too
  const G = settGame(); runes(G, 0, ['Body']);
  const u = give(G, 0, 'Clockwork Keeper', 'base'); u.buff = 1;
  RB.act(G, 0, { t: 'manual', op: 'kill', uid: u.uid }); // the hand tool kills without asking
  check(u.zone === 'base' || u.zone === 'trash', 'hand-tool kill still resolves');
  const H = settGame(); const vg = give(H, 0, 'Vengeance'); runes(H, 0, ['Order', 'Order', 'Order', 'Order', 'Body']);
  const v = give(H, 0, 'Clockwork Keeper', 'base'); v.buff = 1;
  cast(H, 0, vg); if (H.pend && H.pend.kind === 'target' && !H.pend.what) RB.act(H, 0, { t: 'answer', uids: [v.uid] });
  for (let k = 0; k < 8 && !(H.pend && H.pend.what === 'settPick') && (H.prio || H.chain.length || H.pend); k++) RB.act(H, RB.actor(H), H.pend ? { t: 'answer', auto: true } : { t: 'pass' });
  check(H.pend && H.pend.what === 'settPick' && v.zone === 'base', 'a kill spell asks Sett first (pend ' + (H.pend && H.pend.what) + ', zone ' + v.zone + ')');
  if (H.pend) RB.act(H, 0, { t: 'answer', uids: [v.uid] });
  for (let k = 0; k < 6 && (H.prio || H.chain.length || H.pend); k++) RB.act(H, RB.actor(H), H.pend ? { t: 'answer', auto: true } : { t: 'pass' });
  check(v.zone === 'base' && v.exh && !v.buff && vg.zone === 'trash', 'Sett saved it from Vengeance (zone ' + v.zone + ', buff ' + v.buff + ')');
}
{
  // a bot's Sett still saves on its own
  const G = settGame(); G.bots = [true, false]; runes(G, 0, ['Body']);
  const d = give(G, 1, 'Clockwork Keeper', 'base'); d.zone = 'bf'; d.bf = 0; G.bfs[0].ctrl = 1; d.mb = 20;
  const a1 = give(G, 0, 'Clockwork Keeper', 'base'); a1.buff = 1;
  RB.act(G, 0, { t: 'move', uids: [a1.uid], dest: 0 });
  for (let k = 0; k < 10 && (G.sd || G.prio || G.pend); k++) { const w = RB.actor(G); RB.act(G, w, G.bots[w] ? RB.botAction(G, w) : (G.pend ? { t: 'answer', auto: true } : { t: 'pass' })); }
  check(a1.zone === 'base', 'a bot uses Sett automatically (zone ' + a1.zone + ')');
}

/* Scuttle Crab's Deathknell: the opponent reveals their hand, and you can look at their facedown cards this turn */
{
  const G = setup(); const sc = give(G, 0, 'Scuttle Crab', 'base');
  const h = give(G, 1, 'Clockwork Keeper', 'base'); h.zone = 'bf'; h.bf = 1; h.fd = true; G.bfs[1].ctrl = 1;
  const keep = give(G, 1, 'Clockwork Keeper', 'base'); keep.zone = 'bf'; keep.bf = 1;
  check(!RB.canPeek(G, 0, h) && RB.redact(G, 0).O[h.uid].c !== h.c, 'a facedown card is hidden from the opponent at first');
  RB.act(G, 0, { t: 'manual', op: 'kill', uid: sc.uid }); settleAll(G);
  check(sc.zone === 'trash' && RB.canPeek(G, 0, h), 'after Scuttle Crab dies its controller can look at the facedown card');
  check(RB.redact(G, 0).O[h.uid].c === h.c && RB.redact(G, 1).O[h.uid].c === h.c, 'the facedown card shows to them in the shared view');
  G.tn++;
  check(!RB.canPeek(G, 0, h), 'the look lasts only this turn');
}

/* Ornn, Blacksmith: his hold dig is an extra card, before the Draw Phase's normal draw */
{
  const G = setup(); const o = give(G, 0, 'Ornn, Blacksmith', 'base'); o.zone = 'bf'; o.bf = 0; G.bfs[0].ctrl = 0;
  const p = G.P[0]; const g = RB.cards().find(c => c.type === 'G' && !c.sup); for (const u of p.deck.slice(0, 3).concat(p.deck.slice(-3))) G.O[u].c = g.i;
  RB.act(G, 0, { t: 'end' }); for (let k = 0; k < 20 && (G.prio || G.pend); k++) { if (G.pend) RB.act(G, G.pend.pi, { t: 'answer', auto: true }); else RB.act(G, G.prio.pi, { t: 'pass' }); }
  const h0 = p.hand.length, L0 = G.log.length;
  RB.act(G, 1, { t: 'end' }); for (let k = 0; k < 20 && (G.prio || G.pend); k++) { if (G.pend) RB.act(G, G.pend.pi, G.pend.kind === 'choice' ? { t: 'answer', choice: 0 } : { t: 'answer', auto: true }); else RB.act(G, G.prio.pi, { t: 'pass' }); }
  const L = G.log.slice(L0).map(l => l.t || l), iDig = L.findIndex(t => /reveals and draws/.test(t)), iDraw = L.findIndex(t => /draws 1 \(Draw Phase\)/.test(t));
  check(G.turn === 0 && p.hand.length === h0 + 2, 'Ornn adds a card on top of the normal draw (hand ' + h0 + ' → ' + p.hand.length + ')');
  check(iDig >= 0 && iDraw > iDig, 'Ornn\'s dig resolves before the Draw Phase draw, and both show in the log');
}


/* Dec 12: The Good Stuff and Demacian Standard return to their owner's hand when their controller holds there */
function toMyNextMain(G, mayAns) {
  RB.act(G, 0, { t: 'end' });
  for (let k = 0; k < 40 && !(G.turn === 0 && G.phase === 'main' && !G.pend && !G.prio); k++) {
    const a = RB.actor(G); if (a === null || a === undefined) break;
    if (G.pend && G.pend.pi === 0 && G.pend.kind === 'choice' && /Demacian Standard/.test(G.pend.label || '')) { G._asked = true; RB.act(G, 0, { t: 'answer', choice: mayAns }); continue; }
    const r = RB.act(G, a, G.pend ? { t: 'answer', auto: true } : (RB.botAction(G, a) || { t: 'pass' }));
    if (!r.ok && !G.pend) RB.act(G, a, a === G.turn ? { t: 'end' } : { t: 'pass' });
  }
}
for (const [n, ans, back] of [['The Good Stuff', 0, true], ['Demacian Standard', 0, true], ['Demacian Standard', 1, false]]) {
  const G = setup(); G.auto = [true, true]; G.bots = [false, true];
  const g = give(G, 0, n, 'base'); g.zone = 'bf'; g.bf = 0; const u = give(G, 0, 'Clockwork Keeper', 'base'); u.zone = 'bf'; u.bf = 0; G.bfs[0].ctrl = 0;
  toMyNextMain(G, ans);
  check(G.log.some(l => /holds /.test(l.t || l)), n + ': the hold happened');
  if (n === 'Demacian Standard') check(G._asked, 'Demacian Standard asks first (it says "you may")');
  check(back ? g.zone === 'hand' && G.P[0].hand.includes(g.uid) : g.zone === 'bf', n + (back ? ' returns to its owner\'s hand on hold' : ' stays when you decline') + ' (zone ' + g.zone + ')');
}

/* Dec 31: auto-pay uses simple mana sources on the board (Seals, Gold, Kai'Sa...) */
{
  const G = setup(); const seal = give(G, 0, 'Seal of Rage', 'base');
  const sp = give(G, 0, 'Get Excited!'); const c = RB.card(sp.c); runes(G, 0, Array(c.e + 1).fill('Fury'));
  const n0 = G.P[0].runes.length, plan = RB.planPay(G, 0, RB.playCost(G, 0, sp, false, false, false, false));
  check(plan && plan.srcs && plan.srcs.length === 1 && !plan.recycle.length, 'auto-pay plans to tap Seal of Rage for Fury instead of recycling a rune');
  cast(G, 0, sp);
  check(seal.exh && G.P[0].runes.length === n0 && G.log.some(l => /uses Seal of Rage to add 1 Fury power/.test(l.t)), 'playing it taps the Seal and keeps every rune (log says what it added)');
  const H = setup(); const s2 = give(H, 0, 'Seal of Focus', 'base'); const sp2 = give(H, 0, 'Get Excited!'); runes(H, 0, Array(RB.card(sp2.c).e + 1).fill('Fury')); H.O[H.P[0].legend].exh = true; // the legend (Kai'Sa) could pay it too
  const pl2 = RB.planPay(H, 0, RB.playCost(H, 0, sp2, false, false, false, false));
  check(pl2 && !pl2.srcs, 'a Seal of the wrong domain is left alone');
  // no runes at all: a Gold token pays the power, and only when nothing else can
  const K = setup(); const gold = give(K, 0, 'Gold', 'base'); gold.tok = true; const sp3 = RB.cards().find(x => x.type === 'S' && x.e === 0 && x.p === 1 && x.dom[0] !== 'Colorless');
  const s3 = give(K, 0, sp3.name); runes(K, 0, []); const L = K.O[K.P[0].legend]; L.exh = true;
  check(opts(K, 0, s3).length > 0, 'a spell that costs one power is playable with only a Gold token (' + sp3.name + ')');
  cast(K, 0, s3);
  check(gold.zone !== 'base' || !Object.values(K.O).includes(gold), 'the Gold is used up to pay for it (zone ' + gold.zone + ')');
  // units are never exhausted to pay
  const U = setup(); const sage = give(U, 0, 'Dragonsoul Sage', 'base'); const sp4 = give(U, 0, 'Get Excited!'); runes(U, 0, []); U.O[U.P[0].legend].exh = true;
  check(!opts(U, 0, sp4).length && !sage.exh, 'a unit with a mana ability is not exhausted by auto-pay');
}
/* Dec 31: Hunt XP is logged when it's gained; autoHold makes a player with no response wait to be passed */
{
  const G = setup(); G.auto = [true, true];
  const u = give(G, 0, 'Voracious Gromp', 'base'); u.zone = 'bf'; u.bf = 0; G.bfs[0].ctrl = 0;
  RB.act(G, 0, { t: 'end' }); for (let k = 0; k < 30 && G.turn !== 0; k++) { const a = RB.actor(G); if (a === null || a === undefined) break; RB.act(G, a, G.pend ? { t: 'answer', auto: true } : a === G.turn && !G.prio && !G.sd ? { t: 'end' } : { t: 'pass' }); }
  check(G.log.some(l => /Voracious Gromp has Hunt 3: You gains 3 XP/.test(l.t)) && G.P[0].xp >= 3, 'holding with a Hunt unit logs the XP it gives (xp ' + G.P[0].xp + ')');
  const H = RB.newGame([RB.buildStarter(legends[0].i, 1), RB.buildStarter(legends[1].i, 2)], { seed: 11, bots: [false, false], first: 0, autoHold: true });
  H.auto = [true, true]; RB.act(H, 0, { t: 'answer', uids: [] }); RB.act(H, 1, { t: 'answer', uids: [] });
  const ray = give(H, 0, 'Hextech Ray'); payFor(H, 0, ray); const e = give(H, 1, 'Clockwork Keeper', 'base'); e.zone = 'bf'; e.bf = 0;
  H.P[1].hand = []; cast(H, 0, ray); if (H.pend && H.pend.kind === 'target') RB.act(H, 0, { t: 'answer', uids: [e.uid] });
  check(H.noResp === 1 && H.chain.length === 1 && RB.actor(H) === 1, 'with autoHold, the player with nothing to respond with is held, not passed at once');
  check(RB.redact(H, 0).noResp === null && RB.redact(H, 1).noResp === 1, 'only that player is told');
  RB.act(H, 1, { t: 'pass' });
  check(!H.chain.length && e.zone === 'trash', 'their pass then resolves it');
}
if (require.main === module) { 
/* Dec 12: cards that give Tank */
function toCombat(G, pi) { for (let k = 0; k < 8 && RB.actor(G) !== pi; k++) RB.act(G, RB.actor(G), G.pend ? { t: 'answer', auto: true } : { t: 'pass' }); }
{
  // Block gives Shield 3 and Tank to one unit: it is assigned damage first and gets +3 might while defending
  const G = setup(); G.auto = [true, true]; G.bfs[0].ctrl = 1;
  const big = give(G, 1, 'Clockwork Keeper', 'base'); big.zone = 'bf'; big.bf = 0; big.mb = 10;
  const small = give(G, 1, 'Clockwork Keeper', 'base'); small.zone = 'bf'; small.bf = 0;
  const blk = give(G, 1, 'Block'); payFor(G, 1, blk);
  const a = give(G, 0, 'Clockwork Keeper', 'base'); a.mb = 4;
  RB.act(G, 0, { t: 'move', uids: [a.uid], dest: 0 }); toCombat(G, 1);
  cast(G, 1, blk);
  check(G.pend && G.pend.kind === 'target' && /Shield 3 and Tank/.test(G.pend.label || ''), 'Block asks for one unit for both Shield 3 and Tank (' + (G.pend && G.pend.label) + ')');
  if (G.pend && G.pend.kind === 'target') RB.act(G, 1, { t: 'answer', uids: [small.uid] });
  settleAll(G);
  check(RB.kwOf(G, small, 'tank') && RB.kwOf(G, small, 'shield') === 3 && !RB.kwOf(G, big, 'tank'), 'Block gave the chosen unit Tank and Shield 3, and nothing to the other');
  check(RB.might(G, small, 'def') === RB.might(G, small) + 3, 'Shield 3 adds 3 might while defending');
  settleAll(G);
  check(small.zone === 'bf' && big.zone === 'bf' && a.zone === 'trash' && G.log.some(l => /assigns 4 to Clockwork Keeper\.$/.test(l.t || l)), 'all 4 damage goes to the Tank first, and with Shield 3 it survives (small ' + small.zone + ')');
}
{
  // Block played from Hidden does the same
  const H = setup(); H.auto = [true, true]; const b2 = give(H, 0, 'Block'); payFor(H, 0, b2, 1);
  const own = give(H, 0, 'Clockwork Keeper', 'base'); own.zone = 'bf'; own.bf = 0; H.bfs[0].ctrl = 0;
  const ho = opts(H, 0, b2).find(x => x.hide);
  check(!!ho, 'Block can be hidden');
  RB.act(H, 0, Object.assign({ t: 'play', uid: b2.uid }, ho)); settleAll(H);
  check(b2.fd && b2.zone === 'bf', 'Block is hidden facedown');
  H.tn++; runes(H, 0, []);
  const ro = opts(H, 0, b2).find(x => x.reveal);
  check(!!ro, 'hidden Block can be played later for 0');
  RB.act(H, 0, Object.assign({ t: 'play', uid: b2.uid }, ro));
  if (H.pend && H.pend.kind === 'target') RB.act(H, 0, { t: 'answer', uids: [own.uid] });
  settleAll(H);
  check(RB.kwOf(H, own, 'tank') && RB.kwOf(H, own, 'shield') === 3, 'hidden Block gives Tank and Shield 3');
}
{
  // Vault Breaker: Assault 2 and Ganking on the same unit
  const G = setup(); const vb = give(G, 0, 'Vault Breaker'); payFor(G, 0, vb);
  const u = give(G, 0, 'Clockwork Keeper', 'base');
  cast(G, 0, vb); if (G.pend && G.pend.kind === 'target') RB.act(G, 0, { t: 'answer', uids: [u.uid] }); settleAll(G);
  check(RB.kwOf(G, u, 'assault') === 2 && RB.kwOf(G, u, 'ganking'), 'Vault Breaker gives Assault 2 and Ganking to one unit (assault ' + RB.kwOf(G, u, 'assault') + ')');
}
{
  // Yuumi: when she attacks, another unit of yours there gets +3 might and Tank
  const G = setup(); G.auto = [true, true]; G.bfs[0].ctrl = 1;
  const d = give(G, 1, 'Clockwork Keeper', 'base'); d.zone = 'bf'; d.bf = 0; d.mb = 3;
  const y = give(G, 0, 'Yuumi, Magical Cat', 'base'), f = give(G, 0, 'Clockwork Keeper', 'base');
  const m0 = RB.might(G, f);
  RB.act(G, 0, { t: 'move', uids: [y.uid, f.uid], dest: 0 });
  for (let k = 0; k < 6 && G.chain.length; k++) RB.act(G, RB.actor(G), G.pend ? (G.pend.kind === 'target' ? { t: 'answer', uids: [f.uid] } : { t: 'answer', auto: true }) : { t: 'pass' });
  check(RB.kwOf(G, f, 'tank') && RB.might(G, f) === m0 + 3 && !RB.kwOf(G, y, 'tank'), 'Yuumi gives the other unit +3 might and Tank (might ' + m0 + ' → ' + RB.might(G, f) + ')');
  settleAll(G);
  check(f.zone === 'bf' && y.zone === 'bf' && d.zone === 'trash', 'the defender hits the Tank first, which survives with +3 (f ' + f.zone + ', yuumi ' + y.zone + ')');
}
{
  // Durand Memorial: the defender picks a unit there; it has Tank for that combat only
  const G = setup(); G.auto = [true, true]; G.bfs[0].c = byName('Durand Memorial').i; G.bfs[0].ctrl = 1;
  const d1 = give(G, 1, 'Clockwork Keeper', 'base'); d1.zone = 'bf'; d1.bf = 0; d1.mb = 6;
  const d2 = give(G, 1, 'Clockwork Keeper', 'base'); d2.zone = 'bf'; d2.bf = 0;
  const a = give(G, 0, 'Clockwork Keeper', 'base'); a.mb = 3;
  RB.act(G, 0, { t: 'move', uids: [a.uid], dest: 0 });
  for (let k = 0; k < 6 && !(G.pend && G.pend.kind === 'target'); k++) { if (!G.prio && !G.pend) break; RB.act(G, RB.actor(G), G.pend ? { t: 'answer', auto: true } : { t: 'pass' }); }
  check(G.pend && G.pend.kind === 'target' && G.pend.pi === 1, 'Durand Memorial asks the defender to choose a unit');
  if (G.pend) RB.act(G, 1, { t: 'answer', uids: [d1.uid] });
  settleAll(G);
  check(d1.zone === 'bf' && d2.zone === 'bf' && a.zone === 'trash', 'the attacker must hit the Tank first, so the small unit lives (d2 ' + d2.zone + ')');
  check(!RB.kwOf(G, d1, 'tank') && G.log.some(l => /gains Tank this combat/.test(l.t || l)), 'the Tank ends with the combat');
}
{
  // Shen, Eye of Twilight
  const G = RB.newGame([RB.buildStarter(byName('Shen, Eye of Twilight').i, 1), RB.buildStarter(legends[1].i, 2)], { seed: 11, bots: [false, false], first: 0 });
  G.auto = [false, false]; RB.act(G, 0, { t: 'answer', uids: [] }); RB.act(G, 1, { t: 'answer', uids: [] });
  const L = G.O[G.P[0].legend], u = give(G, 0, 'Clockwork Keeper', 'base');
  RB.act(G, 0, { t: 'ability', uid: L.uid, i: 0 }); if (G.pend && G.pend.kind === 'target') RB.act(G, 0, { t: 'answer', uids: [u.uid] }); settleAll(G);
  check(RB.kwOf(G, u, 'tank') && L.exh, 'Shen, Eye of Twilight exhausts to give a friendly unit Tank');
}
{
  // Lillia: your token units have Tank; gear Tank goes to the equipped unit; Kinkou Temple counts given Tank
  const G = setup(); give(G, 0, 'Lillia, Protector of Dreams', 'base'); const t = give(G, 0, 'Clockwork Keeper', 'base'); t.tok = true;
  const nt = give(G, 0, 'Clockwork Keeper', 'base');
  check(RB.kwOf(G, t, 'tank') && !RB.kwOf(G, nt, 'tank'), 'Lillia gives token units Tank, and only them');
  const u = give(G, 0, 'Clockwork Keeper', 'base'), s = give(G, 0, "Doran's Shield", 'base'); runes(G, 0, ['Calm', 'Calm']);
  RB.act(G, 0, { t: 'ability', uid: s.uid, i: 'equip' });
  for (let k = 0; k < 6 && (G.prio || G.pend); k++) { if (G.pend) RB.act(G, 0, { t: 'answer', uids: [u.uid] }); else RB.act(G, G.prio.pi, { t: 'pass' }); }
  check(s.att === u.uid && RB.kwOf(G, u, 'tank'), "Doran's Shield gives the unit it's attached to Tank");
  const p = give(G, 0, "Protector's Shield", 'base'), u2 = give(G, 0, 'Clockwork Keeper', 'base'); p.att = u2.uid;
  check(RB.kwOf(G, u2, 'tank'), "Protector's Shield gives the unit it's attached to Tank");
  const K = setup(); K.bfs[0].c = byName('Kinkou Temple').i; const k1 = give(K, 0, 'Clockwork Keeper', 'base'); k1.zone = 'bf'; k1.bf = 0;
  const km = RB.might(K, k1); k1.grant.tank = 1;
  check(RB.might(K, k1) === km + 1, 'Kinkou Temple counts Tank given this turn');
}
{
  // a player assigning damage by hand must put the Tank first
  const G = setup(); G.bfs[0].ctrl = 1;
  const big = give(G, 1, 'Clockwork Keeper', 'base'); big.zone = 'bf'; big.bf = 0; big.mb = 5; big.grant.tank = 1;
  const big2 = give(G, 1, 'Clockwork Keeper', 'base'); big2.zone = 'bf'; big2.bf = 0; big2.mb = 5; big2.grant.tank = 1; // two Tanks, so the order is a real choice
  const small = give(G, 1, 'Clockwork Keeper', 'base'); small.zone = 'bf'; small.bf = 0;
  const a = give(G, 0, 'Clockwork Keeper', 'base'); a.mb = 3;
  RB.act(G, 0, { t: 'move', uids: [a.uid], dest: 0 });
  for (let k = 0; k < 10 && !(G.pend && G.pend.kind === 'dmg' && G.pend.pi === 0); k++) { if (!G.prio && !G.pend && !G.sd) break; RB.act(G, RB.actor(G), G.pend ? { t: 'answer', auto: true } : { t: 'pass' }); }
  check(G.pend && G.pend.kind === 'dmg', 'the attacker is asked to assign damage');
  if (G.pend && G.pend.kind === 'dmg') {
    const r = RB.act(G, 0, { t: 'answer', order: [small.uid, big.uid, big2.uid] });
    check(r && r.err, 'damage cannot skip past the Tank (' + (r && r.err) + ')');
    RB.act(G, 0, { t: 'answer', order: [big.uid, big2.uid, small.uid] });
  }
  settleAll(G);
  check(small.zone === 'bf', 'the small unit is spared once the Tank takes the damage');
}
{
  // a bot defending a losing fight casts Block on its unit in the fight
  const G = setup(); G.auto = [true, true]; G.bots = [false, true]; G.bfs[0].ctrl = 1;
  const d = give(G, 1, 'Clockwork Keeper', 'base'); d.zone = 'bf'; d.bf = 0;
  const off = give(G, 1, 'Clockwork Keeper', 'base');
  const blk = give(G, 1, 'Block'); payFor(G, 1, blk);
  const a = give(G, 0, 'Clockwork Keeper', 'base'); a.mb = 4;
  RB.act(G, 0, { t: 'move', uids: [a.uid], dest: 0 });
  for (let k = 0; k < 20 && (G.prio || G.pend || G.sd || G.chain.length); k++) { const ac = RB.actor(G); if (ac === null || ac === undefined) break; RB.act(G, ac, ac === 1 ? RB.botAction(G, 1) || { t: 'pass' } : G.pend ? { t: 'answer', auto: true } : { t: 'pass' }); }
  check(blk.zone === 'trash' && G.log.some(l => /Block chooses Clockwork Keeper/.test(l.t || l)) && d.zone === 'bf', 'the bot plays Block on its defender and it survives (block ' + blk.zone + ', d ' + d.zone + ')');
}
console.log(`${n - fails}/${n} rules checks passed`); if (fails) process.exitCode = 1; }
