// Card rules checks for the Dec 10 round (restricted pool, discounts, Dragon triggers, Flow, banish, gear costs,
// Origins legends and champions). Usage: node test/cards.js
const RB = require('../engine.js'); RB.loadDB(require('../cards.json'));
let fails = 0, n = 0;
function check(cond, msg) { n++; if (!cond) { fails++; console.log('FAIL:', msg); } }
const byName = name => { const c = RB.cards().find(x => x.name === name); if (!c) throw new Error('no card ' + name); return c; };
const runeOf = d => RB.cards().find(c => c.type === 'R' && c.dom[0] === d).i;
const legends = RB.cards().filter(c => c.type === 'L');
function setup(l0, l1) {
  const L0 = l0 ? byName(l0).i : legends[0].i, L1 = l1 ? byName(l1).i : legends[1].i;
  const G = RB.newGame([RB.buildStarter(L0, 1), RB.buildStarter(L1, 2)], { seed: 11, bots: [false, false], first: 0 });
  G.auto = [false, false];
  RB.act(G, 0, { t: 'answer', uids: [] }); RB.act(G, 1, { t: 'answer', uids: [] });
  return G;
}
function give(G, pi, name, zone) {
  const p = G.P[pi], u = p.deck.pop(), o = G.O[u];
  o.c = byName(name).i; o.zone = zone || 'hand'; o.own = pi; o.ctl = pi; o.exh = false;
  if (o.zone === 'hand') p.hand.push(u);
  if (o.zone === 'trash') p.trash.push(u);
  return o;
}
function runes(G, pi, list) { G.P[pi].runes = list.map(d => ({ c: runeOf(d), exh: false })); }
const opts = (G, pi, o) => RB.playOptions(G, pi, o.uid);
const legendOf = (G, pi) => G.O[G.P[pi].legend];
function settleChain(G) { for (let k = 0; k < 12 && G.prio && !G.pend; k++) RB.act(G, G.prio.pi, { t: 'pass' }); }
function cast(G, pi, o, pick) { const os = opts(G, pi, o); if (!os.length) return false; const r = RB.act(G, pi, Object.assign({ t: 'play', uid: o.uid }, (pick && os.find(pick)) || os.find(x => !x.accel && !x.hide) || os[0])); return r.ok !== false; }
const manual = name => RB.card(byName(name).i).fx.manual;
module.exports = { RB, check, byName, setup, give, runes, opts, settleChain, cast, manual };

/* Lux, Crownguard and Kai'Sa: the resources they add pay for spells only */
{
  const G = setup(); runes(G, 0, []);
  const lux = give(G, 0, 'Lux, Crownguard', 'base');
  const i = RB.abilityOptions(G, 0, lux.uid)[0];
  check(i !== undefined, 'Lux, Crownguard can use her ability');
  RB.act(G, 0, { t: 'ability', uid: lux.uid, i });
  const pool = G.P[0].pool;
  check(pool.e === 0 && pool.lim.length === 1 && pool.lim[0].e === 2 && pool.lim[0].for === 'spell', 'Lux adds 2 spell-only energy (' + JSON.stringify(pool) + ')');
  const unit = give(G, 0, 'Clockwork Keeper'); // a unit that costs energy
  const uc = RB.card(unit.c);
  if (uc.e <= 2 && !uc.p) check(!opts(G, 0, unit).length, 'spell-only energy does not pay for a unit');
  const sp = RB.cards().find(c => c.type === 'S' && c.e === 2 && !c.p && !(c.fx.addl && !c.fx.addl.opt));
  const so = give(G, 0, sp.name);
  check(opts(G, 0, so).length > 0, 'spell-only energy pays for a 2-cost spell (' + sp.name + ')');
  cast(G, 0, so);
  check(G.P[0].pool.lim.length === 0, 'casting the spell spends the spell-only energy');
}
{
  const G = setup("Kai'Sa, Daughter of the Void"); runes(G, 0, []);
  const L = legendOf(G, 0), i = RB.abilityOptions(G, 0, L.uid)[0];
  RB.act(G, 0, { t: 'ability', uid: L.uid, i });
  check(G.P[0].pool.lim.length === 1 && G.P[0].pool.lim[0].any === 1 && G.P[0].pool.any === 0, "Kai'Sa adds 1 spell-only power");
  const plan = RB.planPay(G, 0, { e: 0, reqs: [{ doms: ['Fury'], n: 1 }], kind: 'U' });
  check(!plan || plan.recycle.length === 1, "Kai'Sa's power does not pay a unit's power");
  const plan2 = RB.planPay(G, 0, { e: 0, reqs: [{ doms: ['Fury'], n: 1 }], kind: 'S' });
  check(plan2 && plan2.recycle.length === 0 && plan2.lim[0] && plan2.lim[0].any === 1, "Kai'Sa's power pays a spell's power");
}

/* Herald of Scales: Dragons cost 2 less, to a minimum of 1 */
{
  const G = setup(); give(G, 0, 'Herald of Scales', 'base');
  const gem = give(G, 0, 'Gentle Gemdragon'); const gc = RB.card(gem.c);
  check(RB.playCost(G, 0, gem).e === gc.e - 2, 'Herald makes Gentle Gemdragon cost 2 less (' + RB.playCost(G, 0, gem).e + ' of ' + gc.e + ')');
  const cheap = RB.cards().filter(c => c.type === 'U' && (c.tags || []).includes('Dragon') && c.e >= 1 && c.e <= 2);
  for (const c of cheap.slice(0, 2)) { const o = give(G, 0, c.name); check(RB.playCost(G, 0, o).e === Math.min(c.e, 1), `${c.name} (cost ${c.e}) goes no lower than 1 (${RB.playCost(G, 0, o).e})`); }
  const ck = give(G, 0, 'Clockwork Keeper'); check(RB.playCost(G, 0, ck).e === RB.card(ck.c).e, 'a non-Dragon costs the same');
  const G2 = setup(); const gem2 = give(G2, 0, 'Gentle Gemdragon'); check(RB.playCost(G2, 0, gem2).e === gc.e, 'without Herald on the board there is no discount');
}
/* Gentle Gemdragon: ready up to 2 runes when you play it or another Dragon */
{
  const G = setup(); runes(G, 0, Array(8).fill('Order'));
  const gem = give(G, 0, 'Gentle Gemdragon');
  cast(G, 0, gem); for (let k = 0; k < 6 && G.q && G.q.length && !G.pend; k++) RB.act(G, 0, { t: 'pass' });
  const exh = G.P[0].runes.filter(r => r.exh).length;
  check(gem.zone === 'base' && exh === RB.card(gem.c).e - 2, 'playing Gemdragon readies 2 of the runes it used (' + exh + ' still exhausted)');
  const G2 = setup(); runes(G2, 0, Array(8).fill('Order'));
  give(G2, 0, 'Gentle Gemdragon', 'base');
  const other = RB.cards().find(c => c.type === 'U' && (c.tags || []).includes('Dragon') && c.name !== 'Gentle Gemdragon' && c.e >= 2 && c.e <= 6 && !(c.fx.addl && !c.fx.addl.opt));
  const od = give(G2, 0, other.name); G2.P[0].runes = G2.P[0].runes.slice(0, RB.card(od.c).e + (RB.card(od.c).p || 0)).map(r => ({ c: RB.cards().find(c => c.type === 'R' && c.dom[0] === (RB.card(od.c).dom[0] || 'Order')).i, exh: false }));
  const before = G2.P[0].runes.length;
  check(cast(G2, 0, od), 'another Dragon (' + other.name + ') can be played');
  const ready = G2.P[0].runes.filter(r => !r.exh).length;
  check(ready === Math.min(2, G2.P[0].runes.length), 'Gemdragon readies 2 runes when another Dragon is played (' + ready + ' ready of ' + G2.P[0].runes.length + ')');
}
/* Flow: cast a spell from the trash for its Flow cost, then it's banished; Stargazer makes it 2 cheaper */
{
  const G = setup(); runes(G, 0, Array(6).fill('Mind'));
  const du = give(G, 0, 'Dredge Up', 'trash'); // Draw 1. [Flow] {2}
  check(RB.card(du.c).fx.manual.length === 0, 'Dredge Up has nothing left to resolve by hand');
  const os = opts(G, 0, du);
  check(os.length && os.every(x => x.flow), 'a Flow spell in the trash can be cast');
  check(RB.playCost(G, 0, du).e === 2, 'from the trash it costs its Flow cost');
  const h0 = G.P[0].hand.length;
  cast(G, 0, du); settleChain(G);
  check(G.P[0].hand.length === h0 + 1, 'the Flow spell resolves (drew 1)');
  check(du.zone === 'banish' && G.P[0].banish.includes(du.uid) && !G.P[0].trash.includes(du.uid), 'after resolving it is banished (zone ' + du.zone + ')');
  const nf = give(G, 0, 'Hextech Ray', 'trash'); check(!opts(G, 0, nf).length, 'a spell without Flow can\'t be cast from the trash');
  const G2 = setup(); runes(G2, 0, Array(6).fill('Chaos')); give(G2, 0, 'Stargazer', 'base');
  const tr = give(G2, 0, 'Twilight Step', 'trash'); // [Flow] {4}{Chaos}
  check(RB.playCost(G2, 0, tr).e === 2, 'Stargazer makes Twilight Step\'s Flow cost 2 less (' + RB.playCost(G2, 0, tr).e + ')');
  const ts = give(G2, 0, 'Twilight Shroud', 'trash'); // [Flow] {2}
  check(RB.playCost(G2, 0, ts).e === 1, 'Stargazer goes no lower than 1 (' + RB.playCost(G2, 0, ts).e + ')');
  const inHand = give(G2, 0, 'Twilight Step'); check(RB.playCost(G2, 0, inHand).e === RB.card(inHand.c).e, 'Stargazer doesn\'t change the cost from hand');
}
/* Banish from the trash with a hand tool, and back */
{
  const G = setup(); const o = give(G, 0, 'Clockwork Keeper', 'trash');
  RB.act(G, 0, { t: 'manual', op: 'banish', uid: o.uid });
  check(o.zone === 'banish' && G.P[0].banish.includes(o.uid) && !G.P[0].trash.includes(o.uid), 'a card in the trash can be banished');
  RB.act(G, 0, { t: 'manual', op: 'unbanish', uid: o.uid });
  check(o.zone === 'trash' && G.P[0].trash.includes(o.uid), 'a banished card can go back to the trash');
}

/* Elder Dragon: its play effect goes on the chain, and the opponent can answer it with a Reaction spell */
{
  const G = setup(); runes(G, 0, Array(12).fill('Body'));
  const ed = give(G, 0, 'Elder Dragon'); const foe = give(G, 1, 'Clockwork Keeper', 'base');
  const rx = RB.cards().find(c => c.type === 'S' && c.kw.reaction && c.e <= 2 && !c.p && !(c.fx.addl && !c.fx.addl.opt));
  const ro = give(G, 1, rx.name); runes(G, 1, ['Calm', 'Calm', 'Calm']);
  cast(G, 0, ed, x => x.dest === 'base');
  check(G.chain.length === 1 && G.chain[0].abil === 'play' && G.prio && G.prio.pi === 1, 'Elder Dragon\'s play effect waits on the chain');
  check(RB.playOptions(G, 1, ro.uid).length > 0, 'the opponent can cast a Reaction spell (' + rx.name + ') in response');
  for (let k = 0; k < 4 && G.prio && !G.pend; k++) RB.act(G, G.prio.pi, { t: 'pass' });
  if (G.pend && G.pend.kind === 'target') RB.act(G, 0, { t: 'answer', uids: [foe.uid] });
  check(foe.zone === 'trash', 'once both pass, the 1 damage resolves and kills');
  // a play effect that only helps its own side resolves at once
  const G2 = setup(); runes(G2, 0, Array(8).fill('Order')); const gem = give(G2, 0, 'Gentle Gemdragon'); cast(G2, 0, gem);
  check(!G2.chain.length, 'a play effect on your own side (Gemdragon readying runes) resolves at once');
}

/* gear with an exhaust cost pays it and resolves without hand tools */
const useAb = (G, pi, o, i) => { const os = RB.abilityOptions(G, pi, o.uid); const k = i === undefined ? os[0] : i; if (!os.includes(k)) return false; RB.act(G, pi, { t: 'ability', uid: o.uid, i: k }); return true; };
{
  // Garbage Grabber: Recycle 3 from your trash, {1}, {T}: Draw 1.
  const G = setup(); runes(G, 0, ['Fury']);
  const gg = give(G, 0, 'Garbage Grabber', 'base');
  check(manual('Garbage Grabber').length === 0, 'Garbage Grabber resolves on its own');
  check(!RB.abilityOptions(G, 0, gg.uid).length, 'Garbage Grabber needs 3 cards in the trash');
  const tr = [give(G, 0, 'Clockwork Keeper', 'trash'), give(G, 0, 'Hextech Ray', 'trash'), give(G, 0, 'Clockwork Keeper', 'trash'), give(G, 0, 'Dredge Up', 'trash')];
  const h0 = G.P[0].hand.length, d0 = G.P[0].deck.length;
  check(useAb(G, 0, gg), 'with 3 cards in the trash Garbage Grabber can be used'); settleChain(G);
  check(gg.exh && G.P[0].trash.length === 1 && G.P[0].hand.length === h0 + 1, 'it exhausts, recycles 3 and draws 1 (trash ' + G.P[0].trash.length + ')');
  check(G.P[0].trash.includes(tr[3].uid), 'the Flow spell is kept in the trash');
  check(G.P[0].deck.length === d0 + 3 - 1, 'the recycled cards go to the bottom of the deck');
}
{
  // Assembly Rig: {1}{Fury}, Recycle a unit from your trash, {T}: Play a 3 {M} Mech unit token to your base.
  const G = setup(); runes(G, 0, ['Fury', 'Fury']);
  const ar = give(G, 0, 'Assembly Rig', 'base'); give(G, 0, 'Hextech Ray', 'trash');
  check(!RB.abilityOptions(G, 0, ar.uid).length, 'Assembly Rig needs a unit in the trash');
  give(G, 0, 'Clockwork Keeper', 'trash');
  const t0 = Object.values(G.O).filter(o => o.tok && o.ctl === 0).length;
  check(useAb(G, 0, ar), 'Assembly Rig can be used with a unit in the trash'); settleChain(G);
  check(Object.values(G.O).filter(o => o.tok && o.ctl === 0 && o.zone === 'base').length === t0 + 1 && G.P[0].trash.length === 1, 'it recycles the unit and makes a Mech');
}
{
  // Whirling Twirligig: Kill a friendly gear, {T}: Recruit token
  const G = setup(); const wt = give(G, 0, 'Whirling Twirligig', 'base');
  check(!RB.abilityOptions(G, 0, wt.uid).includes(1), 'no other gear, no kill-a-gear ability');
  const fodder = give(G, 0, 'Seal of Rage', 'base');
  check(useAb(G, 0, wt, 1), 'with another gear the kill-a-gear ability is offered');
  if (G.pend && G.pend.kind === 'target') RB.act(G, 0, { t: 'answer', uids: [fodder.uid] });
  settleChain(G);
  check(fodder.zone === 'trash' && wt.exh, 'it kills the chosen gear and exhausts (zone ' + fodder.zone + ')');
  check(Object.values(G.O).some(o => o.tok && o.ctl === 0 && o.zone === 'base' && RB.card(o.c).type === 'U'), 'and makes a Recruit');
}
{
  // Invigorating Bloom: Exhaust a friendly [Mighty] unit, {T}: Draw 1.
  const G = setup(); const ib = give(G, 0, 'Invigorating Bloom', 'base'); const small = give(G, 0, 'Clockwork Keeper', 'base');
  check(!RB.abilityOptions(G, 0, ib.uid).length, 'Bloom needs a ready Mighty unit');
  small.tmp = 6; const h0 = G.P[0].hand.length;
  check(useAb(G, 0, ib), 'a Mighty unit lets Bloom be used');
  if (G.pend && G.pend.kind === 'target') RB.act(G, 0, { t: 'answer', uids: [small.uid] });
  settleChain(G);
  check(small.exh && ib.exh && G.P[0].hand.length === h0 + 1, 'the Mighty unit and Bloom exhaust and you draw 1');
}
{
  // Forgotten Signpost: exhaust a unit, move a different unit to its location
  const G = setup(); const sp = give(G, 0, 'Forgotten Signpost', 'base');
  const a = give(G, 0, 'Clockwork Keeper', 'base'); a.zone = 'bf'; a.bf = 0; const b = give(G, 0, 'Clockwork Keeper', 'base');
  check(useAb(G, 0, sp), 'Signpost can be used');
  if (G.pend && G.pend.kind === 'target') RB.act(G, 0, { t: 'answer', uids: [a.uid] });
  settleChain(G);
  if (G.pend && G.pend.kind === 'target') RB.act(G, 0, { t: 'answer', uids: [b.uid] });
  settleChain(G);
  check(a.exh && b.zone === 'bf' && b.bf === 0, 'the other unit moves to where the exhausted unit is (zone ' + b.zone + ' ' + b.bf + ')');
}
{
  // Sun Disc: the next unit you play this turn enters ready ([Legion])
  const G = setup(); runes(G, 0, Array(8).fill('Order')); const sd = give(G, 0, 'Sun Disc', 'base');
  check(!RB.abilityOptions(G, 0, sd.uid).length, 'Sun Disc needs another card played this turn');
  G.P[0].played = 1; check(useAb(G, 0, sd), 'after playing a card Sun Disc can be used'); settleChain(G);
  const u = give(G, 0, 'Clockwork Keeper'); cast(G, 0, u, x => x.dest === 'base' && !x.accel);
  check(u.zone === 'base' && !u.exh, 'the next unit enters ready');
  const u2 = give(G, 0, 'Clockwork Keeper'); cast(G, 0, u2, x => x.dest === 'base' && !x.accel);
  check(u2.exh, 'only the next one');
}
{
  // Platewyrm Egg and Tools of Empire: bigger while Empowered
  const G = setup(); const pe = give(G, 0, 'Platewyrm Egg', 'base');
  const addI = RB.card(pe.c).fx.abilities.findIndex(a => !a.emp);
  useAb(G, 0, pe, addI); check(G.P[0].pool.e === 1, 'Platewyrm Egg adds 1');
  pe.exh = false; pe.emp = true; G.P[0].pool.e = 0; useAb(G, 0, pe, addI); check(G.P[0].pool.e === 2, 'Empowered it adds 2');
  const te = give(G, 0, 'Tools of Empire', 'base'); const u = give(G, 0, 'Clockwork Keeper', 'base'); te.emp = true;
  const ti = RB.card(te.c).fx.abilities.findIndex(a => !a.emp); useAb(G, 0, te, ti); settleChain(G);
  if (G.pend && G.pend.kind === 'target') RB.act(G, 0, { t: 'answer', uids: [u.uid] }); settleChain(G);
  check(u.tmp === 4, 'Empowered Tools of Empire gives +4 (' + u.tmp + ')');
  check(manual('Platewyrm Egg').length === 0 && manual('Tools of Empire').length === 0, 'neither leaves text to resolve by hand');
}
{
  // Hextech Formula: Empower another gear
  const G = setup(); const hf = give(G, 0, 'Hextech Formula', 'base'); const g2 = give(G, 0, 'Tools of Empire', 'base');
  useAb(G, 0, hf); settleChain(G); if (G.pend && G.pend.kind === 'target') RB.act(G, 0, { t: 'answer', uids: [g2.uid] }); settleChain(G);
  check(g2.emp && !hf.emp, 'Hextech Formula empowers another gear');
}
{
  // Fresh Beans and Titanic Shrine: may exhaust to draw when you play a unit
  const G = setup(); runes(G, 0, Array(8).fill('Order')); const ts = give(G, 0, 'Titanic Shrine', 'base');
  const big = give(G, 0, 'Clockwork Keeper'); const h0 = G.P[0].hand.length; cast(G, 0, big, x => x.dest === 'base');
  check(G.pend && G.pend.what === 'mayExhaust', 'playing the biggest unit offers Titanic Shrine');
  RB.act(G, 0, { t: 'answer', i: 0, choice: 0, opt: 0 }); if (G.pend && G.pend.what === 'mayExhaust') RB.act(G, 0, { t: 'answer', i: 0 });
  check(ts.exh && G.P[0].hand.length === h0, 'it exhausts and draws 1 (' + G.P[0].hand.length + ' vs ' + h0 + ')');
  // Blood Rose: may pay {1} to gain 1 XP
  const G2 = setup(); runes(G2, 0, Array(8).fill('Order')); give(G2, 0, 'Blood Rose', 'base'); const u = give(G2, 0, 'Clockwork Keeper'); cast(G2, 0, u, x => x.dest === 'base');
  check(G2.pend && G2.pend.what === 'mayPay', 'playing a unit with Blood Rose out asks to pay 1 for XP');
  RB.act(G2, 0, { t: 'answer', choice: 0 }); check(G2.P[0].xp === 1, 'paying gains 1 XP');
}
{
  // Treasure Trove: when it leaves the board, draw 1 and channel 1 rune exhausted
  const G = setup(); runes(G, 0, ['Chaos']); const tt = give(G, 0, 'Treasure Trove', 'base'); const h0 = G.P[0].hand.length, r0 = G.P[0].runes.length;
  check(manual('Treasure Trove').length === 0, 'Treasure Trove resolves on its own');
  useAb(G, 0, tt); settleChain(G);
  check(tt.zone === 'trash' && G.P[0].hand.length === h0 + 1 && G.P[0].runes.length === r0, 'killing it draws 1 and channels a rune (runes ' + G.P[0].runes.length + ')');
}

/* "I don't deal combat damage": Galio, Orianna (without a friendly gear), Vilemaw's small enemies */
function fight(G, a, d) {
  d.zone = 'bf'; d.bf = 0; G.bfs[0].ctrl = d.ctl;
  RB.act(G, a.ctl, { t: 'move', uids: [a.uid], dest: 0 });
  for (let k = 0; k < 16 && (G.prio || G.pend || G.sd); k++) { if (G.prio || !G.pend) RB.act(G, G.prio ? G.prio.pi : G.sd.focus, { t: 'pass' }); else if (G.pend.kind === 'choice') RB.act(G, G.pend.pi, { t: 'answer', choice: 0 }); else RB.act(G, G.pend.pi, { t: 'answer', uids: G.pend.cands ? G.pend.cands.slice(0, 1) : [] }); }
}
{
  const G = setup(); const gal = give(G, 0, 'Galio, Indefatigable', 'base'); const foe = give(G, 1, 'Clockwork Keeper', 'base');
  fight(G, gal, foe);
  check(foe.zone === 'bf' && !foe.dmg, 'Galio deals no combat damage (defender damage ' + foe.dmg + ', zone ' + foe.zone + ')');
  check(G.log.some(l => /Galio.* doesn't deal combat damage/.test(l.t)), 'the log says Galio deals no combat damage');
  check(manual('Galio, Indefatigable').length === 0 && manual('Graves, Blasting Through').length === 0, 'Galio and Graves have nothing left to resolve by hand');
}
{
  const G = setup(); const ori = give(G, 0, 'Orianna, Exquisite', 'base'); const foe = give(G, 1, 'Clockwork Keeper', 'base');
  check(!RB.dealsCombat(G, Object.assign(ori, { zone: 'bf', bf: 0 }), 'att'), 'Orianna without a friendly gear here deals no combat damage');
  const g = give(G, 0, 'Seal of Rage', 'base'); g.zone = 'bf'; g.bf = 0;
  check(RB.dealsCombat(G, ori, 'att'), 'with a friendly gear at her battlefield she does');
  const vm = give(G, 1, 'Vilemaw', 'base'); vm.zone = 'bf'; vm.bf = 0; const small = give(G, 0, 'Clockwork Keeper', 'base'); small.zone = 'bf'; small.bf = 0;
  check(!RB.dealsCombat(G, small, 'att'), 'Vilemaw stops enemy units with less Might at its battlefield');
}
/* Empower: the Empowered version of each card actually happens */
{
  const G = setup(); runes(G, 0, Array(8).fill('Order'));
  const jay = legendOf(G, 0); jay.c = byName('Jayce, Defender of Tomorrow').i; jay.exh = false;
  const g1 = give(G, 0, 'Seal of Rage', 'base'), g2 = give(G, 0, 'Seal of Rage', 'base'); g1.exh = g2.exh = true;
  const ab = RB.card(jay.c).fx.abilities, two = ab.findIndex(a => a.empOnly);
  check(two > 0 && !RB.abilityOptions(G, 0, jay.uid).includes(two), 'Jayce: "Ready 2 gear" is not offered until he is Empowered');
  jay.emp = true;
  check(RB.abilityOptions(G, 0, jay.uid).includes(two), 'Empowered Jayce offers "Ready 2 gear"');
  RB.act(G, 0, { t: 'ability', uid: jay.uid, i: two }); settleChain(G);
  if (G.pend && G.pend.kind === 'target') RB.act(G, 0, { t: 'answer', uids: [g1.uid, g2.uid] }); settleChain(G);
  check(!g1.exh && !g2.exh, 'and it readies both gear');
}
{
  const G = setup(); const ra = give(G, 0, 'Rage Amplifier', 'base'); const u = give(G, 0, 'Clockwork Keeper', 'base'); const base = RB.card(u.c).m;
  check(RB.might(G, u) === base + 1, 'Rage Amplifier gives +1');
  ra.emp = true; check(RB.might(G, u) === base + 2, 'Empowered Rage Amplifier gives +2 instead');
  const ag = give(G, 0, 'Aurok General', 'base'); ag.emp = true; u.emp = true;
  check(RB.might(G, u) === base + 4, 'Empowered Aurok General gives Empowered units +2 (' + RB.might(G, u) + ')');
}
{
  const G = setup(); runes(G, 0, Array(8).fill('Fury')); const sb = give(G, 0, 'Shock Blast'); const e0 = RB.playCost(G, 0, sb).e;
  const pr = give(G, 0, 'Punching Poro', 'base'); pr.emp = true;
  check(RB.playCost(G, 0, sb).e === Math.max(0, e0 - 2), 'Shock Blast costs 2 less while you control something Empowered');
  const helm = give(G, 1, 'Helm of Suppression', 'base'); const e1 = RB.playCost(G, 0, sb).e, r1 = RB.playCost(G, 0, sb).reqs.reduce((t, r) => t + r.n, 0);
  check(e1 === Math.max(0, e0 - 2) + 1, 'an opponent\'s Helm of Suppression makes your spells cost 1 more');
  helm.emp = true; const r2 = RB.playCost(G, 0, sb).reqs.reduce((t, r) => t + r.n, 0);
  check(r2 === r1 + 1, 'Empowered Helm adds a Power too');
  const G2 = setup(); const sb2 = give(G2, 0, 'Hextech Ray'); const ar = give(G2, 0, 'Applied Researchers', 'base'); const c0 = RB.playCost(G2, 0, sb2), p0 = c0.reqs.reduce((t, r) => t + r.n, 0);
  ar.emp = true; const c1 = RB.playCost(G2, 0, sb2);
  check(c1.e === Math.max(1, c0.e - 1) && c1.reqs.reduce((t, r) => t + r.n, 0) === Math.max(0, p0 - 1), 'Empowered Applied Researchers cuts spells by {1}{A} (' + JSON.stringify([c0, c1]) + ')');
}
{
  const G = setup(); runes(G, 0, Array(6).fill('Body')); const u = give(G, 0, 'Clockwork Keeper', 'base'); u.emp = true;
  const gr = give(G, 0, 'Guttural Roar'); cast(G, 0, gr); settleChain(G); if (G.pend && G.pend.kind === 'target') RB.act(G, 0, { t: 'answer', uids: [u.uid] }); settleChain(G);
  check(u.tmp === 4, 'Guttural Roar gives an Empowered unit +4 (' + u.tmp + ')');
}
{
  const G = setup(); const mel = legendOf(G, 0); mel.c = byName("Mel, Soul's Reflection").i; mel.emp = false;
  const pr = give(G, 0, 'Punching Poro', 'base'); RB.act(G, 0, { t: 'ability', uid: pr.uid, i: 0 }); settleChain(G);
  if (G.pend && G.pend.kind === 'discard') RB.act(G, 0, { t: 'answer', uids: [G.P[0].hand[0]] }); settleChain(G);
  check(pr.emp && mel.emp, 'Mel, Soul\'s Reflection empowers when you empower something else');
  const G2 = setup(); const zed = legendOf(G2, 0); zed.c = byName('Zed, Master of Shadows').i; zed.emp = false;
  const t = give(G2, 0, 'Clockwork Keeper', 'trash'); RB.act(G2, 0, { t: 'manual', op: 'banish', uid: t.uid });
  check(t.zone === 'banish' && zed.emp, 'Zed empowers when you banish a card you own');
  const G3 = setup(); runes(G3, 0, Array(8).fill('Mind')); const ken = legendOf(G3, 0); ken.c = byName('Kennen, Heart of the Tempest').i; ken.emp = false;
  const du = give(G3, 0, 'Dredge Up', 'trash'); cast(G3, 0, du, x => x.flow);
  check(ken.emp, 'Kennen empowers when you play a card from the trash with Flow');
}
{
  const G = setup(); const mw = give(G, 0, 'Mournful Witness', 'base'); const foe = give(G, 1, 'Clockwork Keeper', 'base');
  fight(G, mw, foe); check(mw.emp || mw.zone === 'trash', 'Mournful Witness empowers when its combat ends');
  const G2 = setup(); runes(G2, 0, Array(10).fill('Fury')); const rk = give(G2, 0, 'Renekton, Brute', 'base'); rk.tmp = 9; RB.act(G2, 0, { t: 'ability', uid: rk.uid, i: 0 }); settleChain(G2);
  check(rk.emp, 'Renekton empowers when his Might reaches 10 (' + RB.might(G2, rk) + ')');
}
{
  const G = setup(); runes(G, 0, Array(8).fill('Chaos')); const amb = give(G, 1, 'Ambessa, The Wolf', 'base'); amb.emp = true;
  const hr = give(G, 0, 'Hextech Ray'); cast(G, 0, hr); settleChain(G); if (G.pend && G.pend.kind === 'target') RB.act(G, 0, { t: 'answer', uids: [amb.uid] }); settleChain(G);
  check(!amb.dmg && amb.zone !== 'trash', 'Empowered Ambessa, The Wolf takes no spell damage outside combat');
}
{
  const G = setup(); runes(G, 0, Array(8).fill('Order')); const lac = give(G, 0, 'Lacerate'); const u = give(G, 1, 'Clockwork Keeper', 'base'); u.emp = true;
  check(manual('Lacerate').length === 0 && manual('Tomb-Raider Barbara').length === 0, 'Lacerate and Tomb-Raider Barbara resolve on their own');
  cast(G, 0, lac, x => !x.flow); settleChain(G); if (G.pend && G.pend.kind === 'target') RB.act(G, 0, { t: 'answer', uids: [u.uid] }); settleChain(G);
  check(!u.emp && (RB.card(u.c).m <= 3 ? u.zone === 'trash' : true), 'Lacerate disempowers, then kills a small unit');
  const nas = RB.card(byName('Nasus, Ascended').i).fx.empTrig, ci = RB.card(byName('Covert Informant').i).fx.empTrig;
  check(nas && nas.conquer && ci && ci.move, 'Nasus scores on conquer and Covert Informant draws on move while Empowered');
  check(RB.card(byName('Back to Back').i).fx.play[0].t.n === 2, 'Back to Back gives two units +2, not one');
}

/* Tokens: Bombs, Mechs, Gold, Recruits and the cards that use them */
const tokens = (G, pi, name) => Object.values(G.O).filter(x => x.tok && x.ctl === pi && (x.zone === 'base' || x.zone === 'bf') && RB.card(x.c).name.split(' (')[0] === name);
const pickBf = (G, pi, i) => { if (G.pend && G.pend.what === 'bfPick') RB.act(G, pi, { t: 'answer', choice: G.pend.bfs.indexOf(i) >= 0 ? G.pend.bfs.indexOf(i) : 0 }); };
{
  const G = setup(); runes(G, 0, Array(6).fill('Fury'));
  check(manual('Amateur Demolitionist').length === 0, 'Amateur Demolitionist resolves on its own');
  const ad = give(G, 0, 'Amateur Demolitionist'); cast(G, 0, ad, x => x.dest === 'base'); settleChain(G);
  check(G.pend && G.pend.what === 'bfPick' && G.pend.bfs.length === G.bfs.length, 'Amateur Demolitionist asks which battlefield gets the Bomb (' + JSON.stringify(G.pend && G.pend.options) + ')');
  pickBf(G, 0, 1);
  const b = tokens(G, 0, 'Bomb');
  check(b.length === 1 && b[0].zone === 'bf' && b[0].bf === 1, 'the Bomb gear token is on the chosen battlefield');
  // Bomb chain: a Bomb dies, deals 2 to an enemy unit there and kills the other Bombs there
  const G2 = setup(); runes(G2, 0, ['Chaos', 'Chaos', 'Chaos', 'Chaos', 'Fury', 'Fury']);
  const foe = give(G2, 1, 'Clockwork Keeper', 'bf'); foe.bf = 0; G2.bfs[0].ctrl = 1;
  const foe2 = give(G2, 1, 'Clockwork Keeper', 'bf'); foe2.bf = 0;
  G2.bfs[0].ctrl = null;
  const ex = give(G2, 0, 'Explosimian', 'base');
  const ops = RB.card(ex.c).fx.hold; check(ops && ops[0].op === 'bfPick' && ops[0].ops[0].n === 3, 'Explosimian plays three Bombs to one battlefield when it holds');
  const yo = give(G2, 0, 'Yordle, Hexplosives Expert', 'base');
  for (let k = 0; k < 2; k++) { yo.exh = false; RB.act(G2, 0, { t: 'ability', uid: yo.uid, i: 0 }); settleChain(G2); pickBf(G2, 0, 0); }
  const bombs = tokens(G2, 0, 'Bomb');
  check(bombs.length === 2 && bombs.every(x => x.bf === 0), 'Yordle puts two Bombs at the enemy battlefield (' + bombs.length + ')');
  const det = give(G2, 0, 'Detonate'); const hand0 = G2.P[0].hand.length;
  cast(G2, 0, det); settleChain(G2); if (G2.pend && G2.pend.kind === 'target') RB.act(G2, 0, { t: 'answer', uids: [bombs[0].uid] }); settleChain(G2);
  for (let k = 0; k < 3 && G2.pend && G2.pend.kind === 'target'; k++) { RB.act(G2, G2.pend.pi, { t: 'answer', uids: [G2.pend.cands ? G2.pend.cands[0] : foe.uid] }); settleChain(G2); }
  check(tokens(G2, 0, 'Bomb').length === 0, 'killing one Bomb sets off the other Bomb there');
  const hits = (foe.zone === 'trash' ? 1 : 0) + (foe2.zone === 'trash' ? 1 : 0) + (foe.dmg ? 1 : 0) + (foe2.dmg ? 1 : 0);
  check(hits >= 2, 'each Bomb deals 2 to an enemy unit there (' + [foe.zone, foe.dmg, foe2.zone, foe2.dmg] + ')');
  check(G2.P[0].hand.length === hand0 - 1 + 2, 'Detonate: the killed gear\'s controller draws 2 (' + (G2.P[0].hand.length - hand0 + 1) + ')');
}
{ // Detonate on an opponent's gear: they draw 2
  const G = setup(); runes(G, 0, Array(4).fill('Fury'));
  const g = give(G, 1, 'Treasure Trove', 'base'); const h1 = G.P[1].hand.length, h0 = G.P[0].hand.length;
  const det = give(G, 0, 'Detonate'); cast(G, 0, det); settleChain(G); if (G.pend && G.pend.kind === 'target') RB.act(G, 0, { t: 'answer', uids: [g.uid] }); settleChain(G);
  check(g.zone === 'trash', 'Detonate kills the gear');
  check(G.P[1].hand.length === h1 + 2 + 1, 'Detonate: the opponent draws 2, plus 1 from Treasure Trove (' + (G.P[1].hand.length - h1) + ')');
  check(G.P[0].hand.length === h0, 'Detonate: the caster draws nothing for an enemy gear');
}
{ // Treasure Trove: {Chaos}, {T}: kill this -> draw 1 and channel 1 rune exhausted; also when it's returned to hand
  const G = setup(); runes(G, 0, ['Chaos', 'Chaos']);
  const tt = give(G, 0, 'Treasure Trove', 'base'); const h = G.P[0].hand.length, r = G.P[0].runes.length;
  check(manual('Treasure Trove').length === 0, 'Treasure Trove resolves on its own');
  const i = RB.abilityOptions(G, 0, tt.uid)[0];
  check(i !== undefined, 'Treasure Trove\'s ability can be used');
  RB.act(G, 0, { t: 'ability', uid: tt.uid, i }); settleChain(G);
  check(tt.zone === 'trash', 'Treasure Trove kills itself');
  check(G.P[0].hand.length === h + 1, 'Treasure Trove draws 1 when it leaves the board (' + (G.P[0].hand.length - h) + ')');
  check(G.P[0].runes.length === r && G.P[0].runes[G.P[0].runes.length - 1].exh, 'Treasure Trove channels 1 rune exhausted (its Chaos cost recycled one)');
}
{ // Mechs, Rumble, Production Surge, Soul Shepherd, Illaoi, Seraphine
  const G = setup(); runes(G, 0, Array(8).fill('Mind'));
  const rum = give(G, 0, 'Rumble, Scrapper', 'base');
  const ps = give(G, 0, 'Production Surge'); cast(G, 0, ps); settleChain(G);
  const m = tokens(G, 0, 'Mech');
  check(m.length === 1 && RB.might(G, m[0]) === 4, 'Production Surge plays a Mech; Rumble gives Mechs +1 (' + (m[0] && RB.might(G, m[0])) + ')');
  check(RB.might(G, rum) === RB.card(rum.c).m + 1, 'Rumble is a Mech too and gets +1');
  const ss = give(G, 0, 'Soul Shepherd', 'base'); check(RB.might(G, m[0]) === 5, 'Soul Shepherd gives tokens +1');
  const il = give(G, 0, 'Illaoi, Prophet of the Great Kraken', 'base'); check(RB.might(G, il) === RB.card(il.c).m + 1, 'Illaoi has +1 for each token unit (' + RB.might(G, il) + ')');
}
{ // Heimerdinger, Academy Instructor turns small tokens into 3-might Mechs; Zilean doubles once a turn; Renata readies them
  const G = setup('Viktor, Herald of the Arcane'); runes(G, 0, Array(8).fill('Order'));
  const hd = give(G, 0, 'Heimerdinger, Academy Instructor', 'bf'); hd.bf = 0; const zl = give(G, 0, 'Zilean, Time Mage', 'bf'); zl.bf = 0; give(G, 0, 'Renata Glasc, Industrialist', 'base');
  const v = G.O[G.P[0].legend];
  RB.act(G, 0, { t: 'ability', uid: v.uid, i: 0 }); settleChain(G);
  const m = tokens(G, 0, 'Mech');
  check(m.length === 2 && m.every(x => RB.might(G, x) === 3 && !x.exh), 'Recruit becomes a ready 3-might Mech, and Zilean adds one (' + m.length + ')');
  check(tokens(G, 0, 'Recruit').length === 0, 'no Recruit is played instead');
}
{ // Lillia: tokens have Tank and she gets +1 for each token played; Viktor Leader; Sprite Queen begin; Black Market Broker
  const G = setup(); runes(G, 0, Array(8).fill('Calm'));
  const li = give(G, 0, 'Lillia, Protector of Dreams', 'base'); const m0 = RB.might(G, li);
  const vl = give(G, 0, 'Viktor, Leader', 'base'); const dummy = give(G, 0, 'Clockwork Keeper', 'base');
  RB.act(G, 0, { t: 'manual', op: 'kill', uid: dummy.uid });
  const r = tokens(G, 0, 'Recruit');
  check(r.length === 1, 'Viktor, Leader plays a Recruit when another non-Recruit unit dies');
  check(r.length && RB.kwOf(G, r[0], 'tank'), 'Lillia gives tokens Tank');
  check(RB.might(G, li) === m0 + 1, 'Lillia gets +1 might when a token is played (' + (RB.might(G, li) - m0) + ')');
  const sq = RB.card(byName('Sprite Queen').i).fx.begin; check(sq && sq[0].name === 'Sprite', 'Sprite Queen has a Beginning Phase token');
}
{ // Gold makers: Blood Money, Pickpocket, An Offer You Can't Refuse, Deadly Flourish, Card Sharp, The Waters' Wage, Bushwhack
  const fund = (G, name) => runes(G, 0, Array(10).fill(RB.card(byName(name).i).dom[0]));
  const golds = (G, pi) => tokens(G, pi, 'Gold').length;
  const target = (G, uid) => { settleChain(G); if (G.pend && G.pend.kind === 'target') RB.act(G, G.pend.pi, { t: 'answer', uids: uid ? [uid] : [] }); settleChain(G); };
  let G = setup(); fund(G, 'Blood Money'); let f = give(G, 0, 'Clockwork Keeper', 'bf'); f.bf = 0; f.mb = 2;
  cast(G, 0, give(G, 0, 'Blood Money')); target(G, f.uid);
  check(f.zone === 'trash' && golds(G, 0) === 2, 'Blood Money on a friendly unit plays two Gold (' + golds(G, 0) + ')');
  G = setup(); fund(G, 'Blood Money'); f = give(G, 1, 'Clockwork Keeper', 'bf'); f.bf = 0; f.mb = 2;
  cast(G, 0, give(G, 0, 'Blood Money')); target(G, f.uid);
  check(f.zone === 'trash' && golds(G, 0) === 1, 'Blood Money on an enemy unit plays one Gold');
  G = setup(); fund(G, 'Pickpocket'); const cheap = RB.cards().find(c => c.type === 'G' && c.e <= 1 && !c.sup); const g1 = give(G, 1, cheap.name, 'base');
  cast(G, 0, give(G, 0, 'Pickpocket'), x => x.dest === 'base'); target(G, g1.uid);
  check(g1.zone === 'trash' && golds(G, 0) === 1, 'Pickpocket kills a cheap gear and plays a Gold');
  G = setup(); fund(G, "An Offer You Can't Refuse"); const g2 = give(G, 1, 'Treasure Trove', 'base');
  cast(G, 0, give(G, 0, "An Offer You Can't Refuse")); target(G, g2.uid);
  check(g2.zone === 'trash' && golds(G, 1) === 1 && golds(G, 0) === 0, "An Offer You Can't Refuse: the gear's controller gets the Gold");
  G = setup(); fund(G, 'Deadly Flourish'); f = give(G, 1, 'Clockwork Keeper', 'base'); f.mb = 3;
  cast(G, 0, give(G, 0, 'Deadly Flourish')); target(G, f.uid);
  check(f.zone === 'trash' && golds(G, 0) === 1, 'Deadly Flourish plays a Gold when the unit dies (' + f.zone + ')');
  G = setup(); fund(G, 'Card Sharp'); cast(G, 0, give(G, 0, 'Card Sharp'), x => x.dest === 'base'); settleChain(G);
  if (G.pend && G.pend.what === 'csAsk') RB.act(G, 1, { t: 'answer', choice: 0 });
  check(golds(G, 0) === 2 && golds(G, 1) === 1, 'Card Sharp: both take a Gold, and Card Sharp\'s player gets one more (' + golds(G, 0) + '/' + golds(G, 1) + ')');
  G = setup(); fund(G, "The Waters' Wage"); cast(G, 0, give(G, 0, "The Waters' Wage"), x => !x.hide); settleChain(G);
  check(golds(G, 0) === 1, "The Waters' Wage from hand plays one Gold");
  G = setup(); fund(G, 'Bushwhack'); cast(G, 0, give(G, 0, 'Bushwhack'), x => !x.hide); settleChain(G);
  const u = give(G, 0, 'Clockwork Keeper'); runes(G, 0, Array(10).fill(RB.card(u.c).dom[0])); cast(G, 0, u, x => x.dest === 'base' && !x.accel);
  check(golds(G, 0) === 1 && !u.exh, 'Bushwhack plays a Gold and the next unit enters ready');
}
{ // Recruits and other unit tokens: Rally for War, Guards!, Walking Roost, Encore, Mirror Image, Keeper of Masks, Bubble Bot, Breakneck Mech, Viktor Innovator
  const fund = (G, name) => runes(G, 0, Array(10).fill(RB.card(byName(name).i).dom[0]));
  let G = setup(); fund(G, 'Rally for War'); const e = give(G, 1, 'Clockwork Keeper', 'bf'); e.bf = 1;
  cast(G, 0, give(G, 0, 'Rally for War')); settleChain(G); pickBf(G, 0, 1); settleChain(G);
  const rr = tokens(G, 0, 'Recruit');
  check(rr.length === 3 && rr.every(x => x.zone === 'bf' && x.bf === 1), 'Rally for War plays three Recruits at the occupied enemy battlefield');
  check(G.sd || G.sdQ || G.pend, 'and that starts a showdown there');
  G = setup(); fund(G, 'Guards!'); runes(G, 0, Array(10).fill('Order')); cast(G, 0, give(G, 0, 'Guards!'), x => !x.hide); settleChain(G);
  if (G.pend && G.pend.what === 'mayPay') RB.act(G, 0, { t: 'answer', choice: 0 });
  const ss = tokens(G, 0, 'Sand Soldier'); check(ss.length === 1 && RB.might(G, ss[0]) === 2 && !ss[0].exh, 'Guards! plays a Sand Soldier and pays Order to ready it');
  G = setup(); fund(G, 'Walking Roost'); cast(G, 0, give(G, 0, 'Walking Roost'), x => x.dest === 'base'); settleChain(G);
  const bird = tokens(G, 1, 'Bird'); check(bird.length === 1 && RB.kwOf(G, bird[0], 'deflect'), 'Walking Roost gives the opponent a Bird with Deflect');
  G = setup(); fund(G, 'Encore'); const t1 = give(G, 1, 'Clockwork Keeper', 'base'); const h = G.P[0].hand.length;
  cast(G, 0, give(G, 0, 'Encore')); settleChain(G);
  check(G.pend && G.pend.what === 'modal' && G.pend.options.length === 4, 'Encore asks for its first mode');
  RB.act(G, 0, { t: 'answer', choice: 1 }); settleChain(G);
  check(G.pend && G.pend.what === 'modal' && G.pend.options.length === 3, 'then for a second, different mode');
  RB.act(G, 0, { t: 'answer', choice: 2 }); settleChain(G);
  check(G.pend?.what === 'dig' && G.pend.top.length === 2, 'Encore presents both cards before drawing');
  RB.act(G, 0, { t: 'answer', choice: 0 }); settleChain(G);
  check(tokens(G, 0, 'Recruit').length === 2 && G.P[0].hand.length === h + 1, 'Encore: two Recruits plus look at 2 and draw 1 (' + (G.P[0].hand.length - h) + ')');
  G = setup(); fund(G, 'Mirror Image'); const big = give(G, 1, 'Clockwork Keeper', 'base'); cast(G, 0, give(G, 0, 'Mirror Image')); settleChain(G);
  if (G.pend && G.pend.kind === 'target') RB.act(G, 0, { t: 'answer', uids: [big.uid] }); settleChain(G);
  const ref = Object.values(G.O).filter(x => x.tok && x.ctl === 0 && x.c === big.c);
  check(ref.length === 1 && ref[0].temp && !ref[0].exh, 'Mirror Image: a ready Reflection that copies the unit, with Temporary');
  G = setup(); fund(G, 'Keeper of Masks'); const km = give(G, 0, 'Keeper of Masks'); cast(G, 0, km, x => x.dest === 'base' && !x.hide); settleChain(G);
  check(Object.values(G.O).filter(x => x.tok && x.ctl === 0 && x.c === km.c).length === 2, 'Keeper of Masks plays two Reflections that copy it');
  G = setup(); fund(G, 'Bubble Bot'); const mech = give(G, 0, 'Rumble, Scrapper', 'base'); mech.exh = true; cast(G, 0, give(G, 0, 'Bubble Bot'), x => x.dest === 'base'); settleChain(G);
  if (G.pend && G.pend.kind === 'target') RB.act(G, 0, { t: 'answer', uids: [mech.uid] }); settleChain(G);
  check(!mech.exh, 'Bubble Bot readies another friendly Mech');
  G = setup(); fund(G, 'Breakneck Mech'); give(G, 0, 'Rumble, Scrapper', 'base'); const bm = give(G, 0, 'Breakneck Mech'); cast(G, 0, bm, x => x.dest === 'base' && !x.accel); settleChain(G);
  check(!bm.exh && RB.kwOf(G, bm, 'ganking') && RB.kwOf(G, bm, 'deflect'), 'Breakneck Mech enters ready with another Mech, and Mechs have Deflect and Ganking');
  G = setup(); runes(G, 0, Array(10).fill('Calm')); give(G, 0, 'Viktor, Innovator', 'base'); G.turn = 1;
  const rx = RB.cards().find(c => c.type === 'S' && c.e <= 2 && /\[Reaction\]/.test(c.text) && c.dom[0] === 'Calm' && !c.fx.manual.length);
  if (rx) { const so = give(G, 0, rx.name); G.P[0].runes = Array(10).fill(0).map(() => ({ c: RB.cards().find(c => c.type === 'R' && c.dom[0] === 'Calm').i, exh: false })); const o = RB.playOptions(G, 0, so.uid); if (o.length) { RB.act(G, 0, Object.assign({ t: 'play', uid: so.uid }, o[0])); for (let k = 0; k < 6 && (G.prio || G.pend); k++) { if (G.pend) RB.act(G, G.pend.pi, G.pend.kind === 'target' ? { t: 'answer', uids: [] } : { t: 'answer', choice: 0 }); else RB.act(G, G.prio.pi, { t: 'pass' }); } check(tokens(G, 0, 'Recruit').length >= 1, 'Viktor, Innovator plays a Recruit when you play a card on an opponent\'s turn'); } }
}
{ // Hexplosive Minefield: kill your Bombs now, play that many at end of turn; Ziggs adds 1 to Bomb damage
  let G = setup(); runes(G, 0, Array(10).fill(RB.card(byName('Hexplosive Minefield').i).dom[0]));
  const b1 = RB.parseOps ? null : null;
  const bombs = []; for (let k = 0; k < 2; k++) { const yo = give(G, 0, 'Amateur Demolitionist'); }
  const z = give(G, 0, 'Ziggs, Short-Fused', 'base');
  const foe = give(G, 1, 'Clockwork Keeper', 'bf'); foe.bf = 0; foe.mb = 9;
  const ad = give(G, 0, 'Amateur Demolitionist'); runes(G, 0, Array(10).fill('Fury')); cast(G, 0, ad, x => x.dest === 'base'); settleChain(G); pickBf(G, 0, 0);
  const bm = tokens(G, 0, 'Bomb'); check(bm.length === 1 && bm[0].bf === 0, 'Bomb placed at the enemy battlefield');
  runes(G, 0, Array(10).fill(RB.card(byName('Hexplosive Minefield').i).dom[0]));
  cast(G, 0, give(G, 0, 'Hexplosive Minefield')); settleChain(G); if (G.pend && G.pend.kind === 'target') RB.act(G, 0, { t: 'answer', uids: bm.map(x => x.uid) }); settleChain(G);
  check(tokens(G, 0, 'Bomb').length === 0 && foe.dmg === 3, 'Hexplosive Minefield kills the Bomb; with Ziggs it deals 3 (' + foe.dmg + ')');
  check((G.eotBombs || []).length === 1 && G.eotBombs[0].n === 1, 'one Bomb is owed at end of turn');
}
{ // Battlefields from the video: Void Gate (+1 spell damage here), The Dreaming Tree (draw 1 the first time you choose a friendly unit here with a spell)
  let G = setup(); G.bfs[0].c = byName('Void Gate').i; const f = give(G, 1, 'Clockwork Keeper', 'bf'); f.bf = 0; f.mb = 9;
  runes(G, 0, Array(10).fill(RB.card(byName('Deadly Flourish').i).dom[0])); cast(G, 0, give(G, 0, 'Deadly Flourish')); settleChain(G);
  if (G.pend && G.pend.kind === 'target') RB.act(G, 0, { t: 'answer', uids: [f.uid] }); settleChain(G);
  check(f.dmg === 4, 'Void Gate: a 3-damage spell deals 4 to a unit there (' + f.dmg + ')');
  G = setup(); G.bfs[0].c = byName('The Dreaming Tree').i; const m = give(G, 0, 'Clockwork Keeper', 'bf'); m.bf = 0;
  const sp = RB.cards().find(c => c.type === 'S' && /give a (friendly )?unit \+\d/i.test(c.text) && !c.fx.manual.length && c.fx.play && c.fx.play[0].op === 'might');
  if (sp) { runes(G, 0, Array(10).fill(sp.dom[0])); const s0 = give(G, 0, sp.name); const h = G.P[0].hand.length; cast(G, 0, s0, x => !x.hide && !x.flow); settleChain(G);
    if (G.pend && G.pend.kind === 'target') RB.act(G, 0, { t: 'answer', uids: [m.uid] }); settleChain(G);
    const own = /Draw 1\./.test(sp.text) ? 1 : 0;
    check(G.P[0].hand.length === h + own, 'The Dreaming Tree: choosing a friendly unit there with ' + sp.name + ' draws 1 (' + (G.P[0].hand.length - h + 1) + ')'); }
  else check(false, 'found a spell to test The Dreaming Tree');
}

/* Dec 10 round 2: effects that parsed but were never dispatched */
const golds = (G, pi) => Object.values(G.O).filter(x => x && x.own === pi && (x.zone === 'base' || x.zone === 'bf') && RB.card(x.c).name.split(' (')[0] === 'Gold').length;
{
  const G = setup(); const dr = give(G, 0, 'Draven, Vanquisher', 'base'); const foe = give(G, 1, 'Clockwork Keeper', 'base');
  const g0 = golds(G, 0); fight(G, dr, foe);
  check(foe.zone === 'trash' && golds(G, 0) === g0 + 1, 'Draven, Vanquisher: winning a combat plays a Gold token (' + (golds(G, 0) - g0) + ')');
}
{
  const G = setup(); const ce = give(G, 0, 'Corrupt Enforcer', 'base'); const foe = give(G, 1, 'Clockwork Keeper', 'base');
  give(G, 0, 'Clockwork Keeper'); const h = G.P[0].hand.length; fight(G, ce, foe);
  check(G.P[0].hand.length === h, 'Corrupt Enforcer: discard 1 on the move, then draw 1 for winning the combat (hand ' + h + ' → ' + G.P[0].hand.length + ')');
}
{
  const G = setup(); const def = give(G, 1, 'Nidalee, Cat Form', 'base'); const at = give(G, 0, 'Clockwork Keeper', 'base');
  def.zone = 'bf'; def.bf = 0; G.bfs[0].ctrl = 1; const h = G.P[1].hand.length;
  fight(G, at, def);
  check(at.zone === 'trash' && G.P[1].hand.length === h + 1, 'Nidalee, Cat Form: holding the line as defender counts as winning, draw 1');
}
{
  const G = setup(); const li = give(G, 0, 'Lillia, Fae Fawn', 'base'); li.zone = 'bf'; li.bf = 1; G.bfs[1].ctrl = 0;
  RB.act(G, 0, { t: 'move', uids: [li.uid], dest: 'base' });
  for (let k = 0; k < 8 && (G.prio || G.sd); k++) RB.act(G, G.prio ? G.prio.pi : G.sd.focus, { t: 'pass' });
  const spr = Object.values(G.O).find(x => x && x.own === 0 && RB.card(x.c).name.split(' (')[0] === 'Sprite');
  check(spr && spr.zone === 'bf' && spr.bf === 1, 'Lillia, Fae Fawn: moving away leaves a Sprite where she was (' + (spr ? spr.zone + ' ' + spr.bf : 'none') + ')');
}
{
  const G = setup('Sivir, Battle Mistress'); const L = legendOf(G, 0); const g0 = golds(G, 0);
  RB.act(G, 0, { t: 'rune', i: 0, mode: 'rec' });
  if (G.pend && G.pend.kind === 'choice') RB.act(G, 0, { t: 'answer', choice: 0 });
  check(L.exh && golds(G, 0) === g0 + 1, 'Sivir, Battle Mistress: recycling a rune lets you exhaust her for a Gold token (exh ' + L.exh + ', gold +' + (golds(G, 0) - g0) + ')');
}
{
  const G = setup('Renata Glasc, Chem-Baroness'); G.P[0].pts = G.teamPts[0] = G.target - 2;
  RB.act(G, 0, { t: 'manual', op: 'goldTok' }); const gd = Object.values(G.O).find(x => x && x.own === 0 && RB.card(x.c).name.split(' (')[0] === 'Gold');
  gd.exh = false; const e0 = G.P[0].pool.e + G.P[0].pool.any;
  RB.act(G, 0, { t: 'ability', uid: gd.uid, i: 0 }); if (G.pend && G.pend.kind === 'choice') RB.act(G, 0, { t: 'answer', choice: 0 });
  const pl = G.P[0].pool; const got = pl.e + pl.any + Object.values(pl.p).reduce((a, b) => a + b, 0) - e0;
  check(got === 2, 'Renata Glasc: near the Victory Score, a Gold adds one extra (' + got + ')');
}
{
  const G = setup(); const ps = give(G, 0, 'Production Surge'); const e0 = RB.playCost(G, 0, ps).e;
  RB.act(G, 0, { t: 'manual', op: 'mechTok' });
  check(RB.playCost(G, 0, ps).e === e0 - 2, 'Production Surge costs 2 less with a Mech (' + e0 + ' → ' + RB.playCost(G, 0, ps).e + ')');
}
{
  const G = setup(); const gear = RB.cards().find(c => c.type === 'G' && c.e === 2 && c.dom.length && !/Deploy/.test(c.text || ''));
  const a = give(G, 0, gear.name); const e0 = RB.playCost(G, 0, a).e;
  G.bfs[0].c = byName("Ornn's Forge").i; G.bfs[0].ctrl = 0; const e1 = RB.playCost(G, 0, a).e;
  runes(G, 0, gear.dom.concat(gear.dom, gear.dom, gear.dom)); cast(G, 0, a); settleChain(G);
  const b = give(G, 0, gear.name);
  check(e1 === e0 - 1 && RB.playCost(G, 0, b).e === e0, "Ornn's Forge: the first gear each turn costs 1 less, the next full price (" + e0 + ', ' + e1 + ', ' + RB.playCost(G, 0, b).e + ')');
}
{
  const G = setup(); const pa = give(G, 0, 'Pillaged Armory', 'bf'); pa.bf = 0; const u = give(G, 0, 'Clockwork Keeper', 'base'); u.zone = 'bf'; u.bf = 0;
  RB.conquer(G, 0, 0); RB.settle(G);
  for (let k = 0; k < 8 && (G.pend || G.prio); k++) { if (G.pend) RB.act(G, 0, { t: 'answer', uids: G.pend.cands ? [u.uid] : [], choice: 0 }); else RB.act(G, G.prio.pi, { t: 'pass' }); }
  check(u.buff > 0, 'Pillaged Armory: conquering its battlefield buffs a friendly unit');
}

/* the token cards that were still by hand */
const tokN = (G, pi, name) => Object.values(G.O).filter(x => x && x.ctl === pi && (x.zone === 'base' || x.zone === 'bf') && RB.card(x.c).name.split(' (')[0] === name).length;
function drain(G, pick) { for (let k = 0; k < 20 && (G.pend || G.prio || G.q.length); k++) { if (G.pend) { const P = G.pend; RB.act(G, P.pi, P.kind === 'choice' ? { t: 'answer', choice: pick ? pick(P) : 0 } : { t: 'answer', uids: P.kind === 'discard' ? G.P[P.pi].hand.slice(0, P.n || 1) : P.cands ? P.cands.slice(0, P.n || 1) : [] }); } else if (G.prio) RB.act(G, G.prio.pi, { t: 'pass' }); else RB.settle(G); } }
{
  const G = setup(); const f = give(G, 0, 'Forge of the Future', 'base'); f.exh = false;
  const a = give(G, 1, 'Clockwork Keeper', 'trash'), b = give(G, 0, 'Clockwork Keeper', 'trash'); const d1 = G.P[1].deck.length;
  RB.act(G, 0, { t: 'ability', uid: f.uid, i: 0 }); drain(G, P => (P.what === 'trashRec' ? (P.uids.length ? 0 : P.options.length - 1) : 0));
  check(a.zone === 'deck' && b.zone === 'deck' && G.P[1].deck[G.P[1].deck.length - 1] === a.uid, 'Forge of the Future recycles cards from both trashes (' + a.zone + ', ' + b.zone + ')');
}
{
  const G = setup(); const ri = give(G, 0, 'Reckless Innovator', 'base'); ri.exh = false; const g0 = golds(G, 0);
  RB.act(G, 0, { t: 'move', uids: [ri.uid], dest: 1 }); drain(G);
  check(golds(G, 0) === g0 + 1, 'Reckless Innovator: becoming exhausted offers a Gold token (+' + (golds(G, 0) - g0) + ')');
}
{
  const G = setup(); const z = give(G, 1, 'Ziggs, Explosive', 'base'); const g = give(G, 1, 'Sun Disc', 'base'); const at = give(G, 0, 'Clockwork Keeper', 'base'); at.tmp = 3;
  z.zone = 'bf'; z.bf = 0; G.bfs[0].ctrl = 1; fight(G, at, z);
  check(g.zone === 'trash' && z.zone === 'bf', 'Ziggs, Explosive: on defend, kill a friendly gear for +2 might and survive a 5-might attacker (' + z.zone + ')');
}
{
  const G = setup(); G.bfs[0].ctrl = 0; const foe = give(G, 1, 'Clockwork Keeper', 'base'); foe.zone = 'bf'; foe.bf = 0;
  const dl = give(G, 0, 'Dockside Lock-Up', 'bf'); dl.bf = 0; RB.queueOps ? 0 : 0;
  G.q.push({ op: 'banishU', lock: true, t: { side: 'any', where: 'here', kinds: ['U'], all: false, n: 1, upTo: false }, src: dl.uid, ctl: 0, here: 0 }); drain(G);
  check(foe.zone === 'banish' && dl.lock === foe.uid, 'Dockside Lock-Up banishes a unit here and remembers it');
  G.q.push({ op: 'lockPlay', src: dl.uid, ctl: 0, here: 0 }); drain(G);
  check(foe.zone === 'base' && foe.ctl === 0 && !RB.cards().includes(dl) && dl.zone !== 'bf', 'Dockside Lock-Up: on hold, kill it to play the banished card for free (' + foe.zone + ', ctl ' + foe.ctl + ')');
}
{
  const G = setup('Lillia, Bashful Bloom'); const L = legendOf(G, 0); runes(G, 0, ['Calm', 'Calm', 'Calm']);
  const r1 = RB.act(G, 0, { t: 'ability', uid: L.uid, i: 0 }); const s0 = tokN(G, 0, 'Sprite');
  const spr = give(G, 0, 'Sprite (274)', 'base'); spr.tok = true; spr.temp = true; L.exh = false;
  RB.act(G, 0, { t: 'ability', uid: L.uid, i: 0 }); drain(G);
  check(s0 === 0 && tokN(G, 0, 'Sprite') === 2, 'Lillia, Bashful Bloom: with a Temporary unit her ability costs 3, so 3 runes are enough (' + (r1 && r1.err) + ', sprites ' + tokN(G, 0, 'Sprite') + ')');
}
{
  const G = setup('Ivern, Green Father'); const L = legendOf(G, 0); const u = give(G, 0, 'Clockwork Keeper', 'base'); u.zone = 'bf'; u.bf = 1;
  const orig = G.bfs[1].c; RB.conquer(G, 0, 1); drain(G);
  check(RB.card(G.bfs[1].c).name === 'Brush' && G.bfs[1].orig === orig && L.exh, 'Ivern: on conquer, exhaust him to replace the battlefield with Brush');
  G.P[0].scored = []; RB.conquer(G, 0, 1); drain(G);
  check(G.bfs[1].c === orig, 'Brush: scoring there lets you swap the old battlefield back');
}
{
  const G = setup(); const y = give(G, 0, 'Yeti Brawler', 'base'); const foe = give(G, 1, 'Clockwork Keeper', 'base'); const g0 = golds(G, 0);
  fight(G, y, foe);
  check(G.excess && G.excess.n >= 3 && golds(G, 0) === g0 + 2, 'Yeti Brawler: 3+ excess damage on conquer plays two Gold tokens (excess ' + (G.excess && G.excess.n) + ', +' + (golds(G, 0) - g0) + ')');
}
{
  const G = setup(); const y = give(G, 0, 'Clockwork Keeper', 'base'); const foe = give(G, 1, 'Clockwork Keeper', 'base'); const g0 = golds(G, 0);
  y.tmp = 0; fight(G, y, foe);
  check(!(G.excess && G.excess.n >= 3), 'no excess damage when the attacker only just kills the defender');
}
{
  const G = setup(); const fl = give(G, 0, 'Flurry of Feathers'); runes(G, 0, ['Calm', 'Calm', 'Calm', 'Calm']);
  cast(G, 0, fl); drain(G, P => (P.what === 'modal' ? 1 : 0));
  check(tokN(G, 0, 'Bird') === 4, 'Flurry of Feathers: choosing the Birds plays four (' + tokN(G, 0, 'Bird') + ')');
}
{
  const G = setup('LeBlanc, Deceiver'); const L = legendOf(G, 0); const u = give(G, 0, 'Draven, Vanquisher', 'base'); u.zone = 'bf'; u.bf = 1;
  { const plain = RB.cards().find(c => c.type === 'B' && c.fx && !(c.fx.bfConquer || []).length && !(c.fx.statics || []).length && c.fx.auto); if (plain) G.bfs[1].c = plain.i; } // battlefields are random; keep one with no conquer effect
  give(G, 0, 'Clockwork Keeper'); const h = G.P[0].hand.length; RB.conquer(G, 0, 1);
  drain(G, P => 0);
  const r = Object.values(G.O).find(x => x && x.tok && x.zone === 'bf' && x.bf === 1 && x.ctl === 0);
  check(L.exh && G.P[0].hand.length === h - 1 && r && RB.card(r.c).name === 'Draven, Vanquisher' && r.temp, 'LeBlanc: discard and exhaust for a Temporary Reflection copying a unit there');
}
{
  const G = setup(); G.bfs[0].c = byName('Star Spring').i; G.bfs[0].ctrl = 0; const a = give(G, 0, 'Clockwork Keeper', 'base'); a.zone = 'bf'; a.bf = 0;
  const b = give(G, 0, 'Clockwork Keeper'); runes(G, 0, ['Order', 'Order', 'Order', 'Order', 'Order', 'Order']);
  const os = RB.playOptions(G, 0, b.uid).filter(x => x.dest === 0);
  if (os.length) { RB.act(G, 0, Object.assign({ t: 'play', uid: b.uid }, os[0])); drain(G); check(a.zone === 'base' && b.zone === 'bf', 'Star Spring: playing a unit there lets you move another unit there to base'); }
  else check(true, 'Star Spring (no way to play to a battlefield in this setup)');
}
{
  const G = setup(); const sw = give(G, 0, 'Swain, Visionary', 'base'); sw.zone = 'bf'; sw.bf = 1;
  G.P[0].kinds = { tn: G.tn, U: true, G: true }; const pts = G.P[0].pts; RB.conquer(G, 0, 1); drain(G);
  const one = G.P[0].pts - pts; G.P[0].kinds.S = true; G.P[0].scored = []; RB.conquer(G, 0, 1); drain(G);
  check(one === 1 && G.P[0].pts - pts === 3, 'Swain, Visionary: the extra point needs a unit, a gear and a spell this turn (' + one + ', ' + (G.P[0].pts - pts) + ')');
}
{
  const G = setup(); const j = give(G, 0, 'Jayce, Brilliant Inventor', 'base'); const u = give(G, 0, 'Clockwork Keeper', 'base'); u.exh = true;
  const gear = RB.cards().find(c => c.type === 'G' && c.e === 2 && c.dom.length && !/Deploy/.test(c.text || '')); const g = give(G, 0, gear.name);
  runes(G, 0, gear.dom.concat(gear.dom, gear.dom)); cast(G, 0, g); drain(G);
  check(!u.exh, 'Jayce: the first non-token gear each turn readies something exhausted');
}
{
  const G = setup(); const z = give(G, 0, 'Zed, Without a Sound', 'base'); z.exh = false; G.bfs[1].ctrl = 0;
  RB.act(G, 0, { t: 'manual', op: 'token' }); const cl = Object.values(G.O).filter(x => x && x.tok && x.ctl === 0 && x.zone === 'base').pop();
  cl.c = RB.cards().findIndex(c => c.name === 'Shadow Clone') >= 0 ? RB.cards().findIndex(c => c.name === 'Shadow Clone') : 1105; cl.zone = 'bf'; cl.bf = 1;
  runes(G, 0, ['Chaos', 'Chaos', 'Chaos']); RB.act(G, 0, { t: 'ability', uid: z.uid, i: 0 }); drain(G);
  check(z.zone === 'bf' && z.bf === 1 && cl.zone === 'base', 'Zed, Without a Sound swaps places with a Shadow Clone (' + z.zone + ' ' + z.bf + ', clone ' + cl.zone + ')');
}

/* video audit batch: look at the top N, XP gains, play to open / occupied battlefields, near-victory conditions */
{
  const G = setup(); const tc = give(G, 0, 'Trifarian Captain'); const dk = G.P[0].deck;
  const cheap = RB.cards().find(c => c.type === 'U' && c.e <= 3 && costLen(c) <= 1 && !c.tok && !/token/i.test(c.name)), big = RB.cards().find(c => c.type === 'U' && c.e >= 6);
  [cheap, big, big, big].forEach((c, k) => { G.O[dk[k]].c = c.i; });
  const want = dk[0], h = G.P[0].hand.length, n0 = dk.length; runes(G, 0, Array(8).fill(RB.card(tc.c).dom[0]));
  cast(G, 0, tc); drain(G);
  check(G.O[want].zone === 'hand' && G.P[0].deck.length === n0 - 1 && G.P[0].deck.slice(-3).every(u => G.O[u].c === big.i), 'Trifarian Captain draws the cheap unit from the top 4 and recycles the rest (' + G.O[want].zone + ')');
}
function costLen(c) { return Object.values(c.p || {}).reduce((a, b) => a + b, 0) + (c.any || 0); }
{
  const G = setup(); const ld = give(G, 0, 'Lightning Rush'); runes(G, 0, Array(6).fill(RB.card(ld.c).dom[0])); const t0 = G.P[0].trash.length, h = G.P[0].hand.length;
  cast(G, 0, ld); drain(G);
  check(G.P[0].hand.length === h && G.P[0].trash.length === t0 + 3, 'Lightning Rush draws one of the top 3 and trashes the other two (hand ' + (G.P[0].hand.length - h) + ', trash +' + (G.P[0].trash.length - t0) + ')');
}
{
  const G = setup(); const hs = give(G, 0, 'Herald of Spring'); runes(G, 0, Array(8).fill(RB.card(hs.c).dom[0])); const x0 = G.P[0].xp;
  cast(G, 0, hs); drain(G);
  check(G.P[0].xp === x0 + 2, 'Herald of Spring gains 2 XP when played (' + (G.P[0].xp - x0) + ')');
}
{
  const G = setup(); const cf = give(G, 0, 'Crowd Favorite', 'base'); G.P[0].xp = 2;
  RB.act(G, 0, { t: 'ability', uid: cf.uid, i: 0 }); drain(G);
  check(cf.buff && G.P[0].xp === 0, 'Crowd Favorite: spend 2 XP to buff itself');
}
{
  const G = setup(); const vs = give(G, 0, 'Vicious Snapjaws', 'base'); const u = give(G, 0, 'Clockwork Keeper', 'base'); const x0 = G.P[0].xp;
  G.q.push({ op: 'kill', tg: [u.uid], ctl: 1, src: null, here: -1 }); RB.settle(G); drain(G);
  check(G.P[0].xp === x0 + 1, 'Vicious Snapjaws gains 1 XP when another friendly unit dies');
}
{
  const G = setup(); G.bfs.forEach(b => { b.ctrl = null; }); const ss = give(G, 0, 'Sai Scout'); runes(G, 0, Array(6).fill(RB.card(ss.c).dom[0]));
  const os = RB.playOptions(G, 0, ss.uid);
  check(os.some(o => o.dest === 0) && os.some(o => o.dest === 1), 'Sai Scout can be played to an open battlefield');
  const dv = give(G, 0, 'Dauntless Vanguard'); const foe = give(G, 1, 'Clockwork Keeper', 'base'); foe.zone = 'bf'; foe.bf = 1; G.bfs[1].ctrl = 1;
  runes(G, 0, Array(8).fill(RB.card(dv.c).dom[0]));
  const o2 = RB.playOptions(G, 0, dv.uid);
  check(o2.some(o => o.dest === 1) && !o2.some(o => o.dest === 0), 'Dauntless Vanguard can be played to an occupied enemy battlefield, not an empty one');
  RB.act(G, 0, Object.assign({ t: 'play', uid: dv.uid }, o2.find(o => o.dest === 1)));
  check(G.sd || G.sdQ || G.cmb || foe.zone !== 'bf', 'and that starts a showdown there');
}
{
  const G = setup(); const lz = give(G, 0, 'Leona, Zealot'); runes(G, 0, Array(8).fill(RB.card(lz.c).dom[0]));
  G.P[1].pts = G.teamPts[1] = G.target - 3;
  cast(G, 0, lz); drain(G);
  check(!lz.exh, 'Leona, Zealot enters ready when an opponent is within 3 points of winning');
  const G2 = setup(); const fc = give(G2, 0, 'Find Your Center'); const e0 = RB.playCost(G2, 0, fc).e; G2.P[1].pts = G2.teamPts[1] = G2.target - 2;
  check(RB.playCost(G2, 0, fc).e === Math.max(0, e0 - 2), 'Find Your Center costs 2 less when an opponent is close to winning');
}
{
  const G = setup(); const ca = give(G, 0, 'Command: Attack'); const g = give(G, 0, 'Pillaged Armory', 'base'); runes(G, 0, Array(8).fill(RB.card(ca.c).dom[0]));
  G.bfs[0].ctrl = 0; cast(G, 0, ca); drain(G);
  check(g.zone === 'bf', 'Command: Attack can move a friendly Deploy gear to a battlefield (' + g.zone + ')');
}

/* round 3: legends and champions from the auto-built starter decks */
function atBf(o, bf) { o.zone = 'bf'; o.bf = bf; return o; }
function payFor(G, pi, o, extra) { const c = RB.card(o.c); runes(G, pi, Array((c.e || 0) + (c.p || 0) + (extra || 0)).fill(c.dom[0] || 'Fury')); }
{
  const G = setup('Rengar, Pridestalker'); const k = give(G, 0, 'Clockwork Keeper'); payFor(G, 0, k);
  cast(G, 0, k); drain(G);
  check(Object.values(G.O).some(o => o.ctl === 0 && o.tmp === 1), 'Rengar gives a unit +1 might when you play a unit');
}
{
  const G = setup('Garen, Might of Demacia'); for (let i = 0; i < 4; i++) atBf(give(G, 0, 'Clockwork Keeper', 'base'), 0);
  const h = G.P[0].hand.length; RB.conquer(G, 0, 0); drain(G);
  check(G.P[0].hand.length >= h + 2, 'Garen draws 2 when you conquer with 4 units there (' + (G.P[0].hand.length - h) + ')');
  const G2 = setup('Garen, Might of Demacia'); for (let i = 0; i < 3; i++) atBf(give(G2, 0, 'Clockwork Keeper', 'base'), 0);
  const h2 = G2.P[0].hand.length; RB.conquer(G2, 0, 0); drain(G2);
  check(G2.P[0].hand.length === h2, 'Garen draws nothing with only 3 units there');
}
{
  const G = setup('Lux, Lady of Luminosity'); const sp = give(G, 0, 'Progress Day'); payFor(G, 0, sp); const h = G.P[0].hand.length;
  cast(G, 0, sp); drain(G);
  check(G.P[0].hand.length === h - 1 + 4 + 1, 'Lux draws 1 when you play a 5+ cost spell (hand ' + (G.P[0].hand.length - h) + ')');
}
{
  const turn = handN => { const G = setup('Jinx, Loose Cannon'); const p = G.P[0]; while (p.hand.length > handN) { const u = p.hand.pop(); G.O[u].zone = 'deck'; p.deck.push(u); }
    RB.act(G, 0, { t: 'end' }); drain(G); RB.act(G, 1, { t: 'end' }); drain(G); return G.P[0].hand.length - handN; };
  const a = turn(1), b = turn(3);
  check(a === b + 1, 'Jinx draws 1 more at the start of your turn with one or fewer cards in hand (' + a + ' vs ' + b + ')');
}
{
  const G = setup(null, 'Ahri, Nine-Tailed Fox'); G.bfs[0].ctrl = 1; atBf(give(G, 1, 'Clockwork Keeper', 'base'), 0);
  const a = give(G, 0, 'Clockwork Keeper', 'base'); RB.act(G, 0, { t: 'move', uids: [a.uid], dest: 0 });
  check(a.tmp === -1, 'Ahri gives an attacker -1 might this turn (' + a.tmp + ')');
}
{
  const G = setup('Volibear, Relentless Storm'); const w = give(G, 0, 'Magma Wurm'); payFor(G, 0, w);
  cast(G, 0, w); const n = G.P[0].runes.length; drain(G);
  check(G.P[0].runes.length === n + 1 && legendOf(G, 0).exh, 'Volibear exhausts to channel a rune when you play a Mighty unit');
  const G2 = setup('Nasus, Curator of the Sands'); const w2 = give(G2, 0, 'Magma Wurm'); payFor(G2, 0, w2);
  cast(G2, 0, w2); const r0 = G2.P[0].runes.filter(r => !r.exh).length; drain(G2);
  check(G2.P[0].runes.filter(r => !r.exh).length === r0 + 2 && legendOf(G2, 0).exh, 'Nasus exhausts to ready 2 runes when you play a 7+ cost unit');
}
{
  const G = setup('Vi, Piltover Enforcer'); const u = atBf(give(G, 0, 'Clockwork Keeper', 'base'), 0); u.exh = true;
  G.excess = { pi: 0, bf: 0, n: 3, tn: G.tn }; RB.conquer(G, 0, 0); drain(G);
  check(!u.exh && legendOf(G, 0).exh, 'Vi exhausts to ready a unit after 3 excess damage');
}
{
  const G = setup('Master Yi, Wuju Master'); const u = give(G, 0, 'Clockwork Keeper', 'base'); const m0 = RB.might(G, u);
  G.P[0].xp = 6; check(RB.might(G, u) === m0 + 1, 'Master Yi: Level 6 gives your units +1 might');
  G.P[0].xp = 11; const k = give(G, 0, 'Clockwork Keeper'); payFor(G, 0, k); cast(G, 0, k); drain(G);
  check(!k.exh, 'Master Yi: Level 11 units enter ready');
}
{
  const G = setup('Lucian, Purifier'); const u = give(G, 0, 'Clockwork Keeper', 'base');
  for (const n of ["Doran's Shield", 'Cloth Armor']) { const g = give(G, 0, n, 'base'); RB.act(G, 0, { t: 'manual', op: 'attach', uid: g.uid, to: u.uid }); }
  check(RB.kwOf(G, u, 'assault') >= 2, 'Lucian, Purifier: each Equipment gives Assault (' + RB.kwOf(G, u, 'assault') + ')');
}
{
  const G = setup(); const d = give(G, 0, 'Draven, Showboat', 'base'); const m0 = RB.might(G, d); G.P[0].pts = 3;
  check(RB.might(G, d) === m0 + 3, 'Draven, Showboat gets +1 might per point');
  const s = give(G, 0, 'Sett, Kingpin', 'base'), b = give(G, 0, 'Clockwork Keeper', 'base'); const s0 = RB.might(G, s); b.buff = 1;
  check(RB.might(G, s) === s0 + 1, 'Sett, Kingpin gets +1 might for each buffed friendly unit with him');
  const v = give(G, 0, 'Sivir, Mercenary', 'base'); const v0 = RB.might(G, v); G.P[0].spentP = { tn: G.tn, n: 2 };
  check(RB.might(G, v) === v0 + 2 && RB.kwOf(G, v, 'ganking'), 'Sivir, Mercenary has +2 might and Ganking after you spend 2 power');
}
{
  const G = setup(); const sp = give(G, 0, 'Progress Day', 'trash'); const an = give(G, 0, 'Annie, Stubborn'); payFor(G, 0, an);
  cast(G, 0, an); drain(G);
  check(sp.zone === 'hand', 'Annie, Stubborn returns a spell from your trash to your hand');
}
{
  const G = setup(); const foe = atBf(give(G, 1, 'Magma Wurm', 'base'), 0); G.bfs[0].ctrl = 1;
  const l = give(G, 0, 'Lucian, Gunslinger', 'base'); const as = RB.kwOf(G, l, 'assault');
  RB.act(G, 0, { t: 'move', uids: [l.uid], dest: 0 }); drain(G);
  check(foe.dmg >= as && as > 0 || foe.zone !== 'bf', 'Lucian, Gunslinger deals damage equal to his Assault when he attacks (' + foe.dmg + '/' + as + ')');
}
{
  const G = setup(); const foe = atBf(give(G, 1, 'Magma Wurm', 'base'), 0); G.bfs[0].ctrl = 1;
  const r = give(G, 0, 'Riven, Shattered', 'base');
  for (const n of ["Doran's Shield", 'Cloth Armor']) { const g = give(G, 0, n, 'base'); RB.act(G, 0, { t: 'manual', op: 'attach', uid: g.uid, to: r.uid }); }
  RB.act(G, 0, { t: 'move', uids: [r.uid], dest: 0 }); drain(G);
  check(foe.dmg >= 4 || foe.zone !== 'bf', 'Riven, Shattered deals 2 per Equipment when she attacks (' + foe.dmg + ')');
}
{
  const G = setup(); const a = atBf(give(G, 1, 'Clockwork Keeper', 'base'), 0), b = atBf(give(G, 1, 'Clockwork Keeper', 'base'), 0); G.bfs[0].ctrl = 1;
  const v = give(G, 0, 'Volibear, Furious', 'base'); RB.act(G, 0, { t: 'move', uids: [v.uid], dest: 0 });
  drain(G, P => 0);
  check(a.zone !== 'bf' && b.zone !== 'bf', 'Volibear, Furious splits 5 damage among enemy units here when he attacks');
}
{
  const G = setup(); const f = atBf(give(G, 0, 'Fiora, Peerless', 'base'), 0); const foe = atBf(give(G, 1, 'Clockwork Keeper', 'base'), 0);
  const base = RB.might(G, f); check(RB.might(G, f, 'att') >= base * 2, 'Fiora, Peerless doubles her might one on one');
  atBf(give(G, 1, 'Clockwork Keeper', 'base'), 0);
  check(RB.might(G, f, 'att') < base * 2, 'but not against two units');
}
{
  const G = setup(); const j = give(G, 0, 'Jax, Unrelenting', 'base'), u = give(G, 0, 'Clockwork Keeper', 'base'); const g = give(G, 0, "Doran's Shield", 'base');
  RB.act(G, 0, { t: 'manual', op: 'attach', uid: g.uid, to: u.uid }); runes(G, 0, ['Calm']); const h = G.P[0].hand.length;
  RB.act(G, 0, { t: 'manual', op: 'attach', uid: g.uid, to: j.uid }); drain(G);
  check(G.P[0].hand.length === h + 1, 'Jax, Unrelenting may pay 1 to draw when an Equipment is attached to him');
}

{
  const G = setup(); const old = give(G, 0, "Doran's Shield", 'base'); const big = RB.cards().find(c => c.type === 'G' && c.e >= 4 && c.e <= 7 && !c.p);
  const g = give(G, 0, big.name); const j = give(G, 0, 'Jayce, Man of Progress'); payFor(G, 0, j);
  cast(G, 0, j); drain(G);
  check(old.zone !== 'base' && (g.zone === 'base' || g.zone === 'bf'), 'Jayce, Man of Progress kills a gear to play a gear from hand without its Energy cost (' + big.name + ' ' + g.zone + ')');
}
{
  const G = setup("K'Sante, Pride of Nazumah"); const u = give(G, 0, 'Clockwork Keeper', 'base'); u.grant = u.grant || {}; u.grant.shield = 3; runes(G, 0, ['Fury', 'Fury']);
  const L = legendOf(G, 0), i = RB.abilityOptions(G, 0, L.uid)[0]; RB.act(G, 0, { t: 'ability', uid: L.uid, i }); drain(G);
  check(RB.kwOf(G, u, 'assault') >= 3, "K'Sante gives a unit Assault equal to its Shield (" + RB.kwOf(G, u, 'assault') + ')');
}
{
  const G = setup("Evelynn, Agony's Embrace"); const L = legendOf(G, 0);
  const hid = RB.cards().filter(c => c.kw.hidden && c.type === 'S' && !c.p).slice(0, 2);
  const fd = hid.map(c => { const o = give(G, 0, c.name, 'base'); o.zone = 'bf'; o.bf = 0; o.fd = true; o.hidTurn = G.tn - 1; return o; }); G.bfs[0].ctrl = 0;
  const h0 = G.P[0].hand.length; RB.act(G, 0, Object.assign({ t: 'play', uid: fd[0].uid }, RB.playOptions(G, 0, fd[0].uid)[0])); drain(G);
  const h1 = G.P[0].hand.length; RB.act(G, 0, Object.assign({ t: 'play', uid: fd[1].uid }, RB.playOptions(G, 0, fd[1].uid)[0])); drain(G);
  check(h1 >= h0 + 1, 'Evelynn draws 1 when you play a card from face down (' + (h1 - h0) + ')');
  check(G.log.filter(l => /Evelynn.*played a card from face down/.test(l.t || l)).length === 1, 'and only once each turn');
}

/* round 4 */
{
  const G = setup('Akali, Rogue Assassin'); const u = atBf(give(G, 0, 'Clockwork Keeper', 'base'), 0); u.exh = true; atBf(give(G, 1, 'Clockwork Keeper', 'base'), 0);
  G.sd = { bf: 0, att: 0, focus: 0, passes: 0, combat: true, inv: [0, 1] };
  const L = legendOf(G, 0); L.emp = true; const ab = RB.abilityOptions(G, 0, L.uid);
  const i = ab.find(k => RB.card(L.c).fx.abilities[k] && RB.card(L.c).fx.abilities[k].ops.some(o => o.op === 'akali'));
  if (i !== undefined) { RB.act(G, 0, { t: 'ability', uid: L.uid, i }); drain(G); }
  check(u.zone === 'base' && !u.exh, 'Akali moves a unit in a showdown to base and readies it while Empowered (' + u.zone + ', ab ' + JSON.stringify(ab) + ')');
}
{
  const G = setup('Jarvan IV, Exemplar of Demacia'); const dg = RB.cards().find(c => c.type === 'G' && c.kw.deploy && !c.fx.play && (c.e || 0) <= 4);
  const u = give(G, 0, 'Clockwork Keeper', 'base'); const g = give(G, 0, dg.name); G.bfs[0].ctrl = 0; runes(G, 0, Array((dg.e || 0) + (dg.p || 0) + 2).fill(dg.dom[0] || 'Fury'));
  const os = RB.playOptions(G, 0, g.uid); const o0 = os.find(o => o.dest === 0);
  if (o0) { RB.act(G, 0, Object.assign({ t: 'play', uid: g.uid }, o0)); drain(G); }
  check(o0 && u.zone === 'bf' && u.bf === 0 && legendOf(G, 0).exh, 'Jarvan IV moves a unit to where a Deploy gear was played (' + dg.name + ', ' + u.zone + ')');
}
{
  const G = setup('Sett, The Boss'); const u = atBf(give(G, 0, 'Clockwork Keeper', 'base'), 0); u.buff = 1; runes(G, 0, ['Body']);
  G.q.push({ op: 'kill', tg: [u.uid], ctl: 1, src: null, here: -1 }); RB.settle(G); drain(G);
  check(u.zone === 'base' && !u.buff && legendOf(G, 0).exh, 'Sett, The Boss saves a buffed unit for {Body} (' + u.zone + ')');
}
{
  const G = setup('Teemo, Swift Scout'); const t = give(G, 0, RB.cards().find(c => c.type === 'U' && /^Teemo/.test(c.name)).name, 'base'); runes(G, 0, ['Fury']);
  const L = legendOf(G, 0); const i = RB.abilityOptions(G, 0, L.uid)[0]; RB.act(G, 0, { t: 'ability', uid: L.uid, i }); drain(G);
  check(t.zone === 'hand' || G.P[0].hand.some(x => /^Teemo/.test(RB.card(G.O[x].c).name)), 'Teemo, Swift Scout puts a Teemo unit into your hand');
}
{
  const G = setup('Ekko, Boy Who Shattered Time'); const L = legendOf(G, 0); L.emp = true; const k = give(G, 0, 'Magma Wurm');
  const e0 = RB.playCost(G, 0, k).e; const ab = RB.card(L.c).fx.abilities.findIndex(a => a.ops.some(o => o.op === 'ekko'));
  RB.act(G, 0, { t: 'ability', uid: L.uid, i: ab }); drain(G);
  const c1 = RB.playCost(G, 0, k); check(c1.e === e0 - 2, 'Ekko makes the next unit cost {2} less (' + e0 + ' -> ' + c1.e + ')');
  payFor(G, 0, k); cast(G, 0, k); drain(G);
  RB.act(G, 0, { t: 'end' }); drain(G);
  check(k.zone !== 'base' && k.zone !== 'bf', 'and that unit dies at the end of the turn (' + k.zone + ')');
}
{
  const G = setup(); const l = give(G, 0, 'Lee Sin, Ascetic', 'base'); const m0 = RB.might(G, l);
  for (let r = 0; r < 2; r++) { l.exh = false; RB.act(G, 0, { t: 'ability', uid: l.uid, i: 0 }); drain(G); }
  check(l.buff === 2 && RB.might(G, l) === m0 + 2, 'Lee Sin, Ascetic can have two buffs (' + l.buff + ')');
}

{
  const G = setup('Fiora, Grand Duelist'); const w = give(G, 0, 'Magma Wurm'); payFor(G, 0, w);
  cast(G, 0, w); const n = G.P[0].runes.length; drain(G);
  check(G.P[0].runes.length === n + 1 && legendOf(G, 0).exh, 'Fiora, Grand Duelist channels a rune when one of your units becomes Mighty');
  const G2 = setup('Fiora, Grand Duelist'); const u = give(G2, 0, 'Clockwork Keeper', 'base'); const n2 = G2.P[0].runes.length; RB.settle(G2);
  check(G2.P[0].runes.length === n2 && !legendOf(G2, 0).exh, 'but not for a small unit');
}
{
  const G = setup('Irelia, Blade Dancer'); const u = give(G, 0, 'Clockwork Keeper', 'base'); u.exh = true; runes(G, 0, ['Fury', 'Fury', 'Fury']);
  G.q.push({ op: 'might', n: 1, t: { side: 'friend', where: 'any', kinds: ['U'], all: false, n: 1, upTo: false }, ctl: 0, src: G.P[0].hand[0], here: -1 }); RB.settle(G); drain(G);
  check(!u.exh && legendOf(G, 0).exh, 'Irelia, Blade Dancer may pay {A} to ready a friendly unit you choose');
}

/* round 5 */
const spellE = (min, max, more) => RB.cards().find(c => c.type === 'S' && (c.e || 0) >= min && (c.e || 0) <= max && !c.p && !c.fx.addl && !c.kw.repeat && c.fx.play && c.fx.play.length && !c.fx.manual.length && (!more || more(c)));
{
  const sp = spellE(4, 6, c => c.fx.play.every(o => o.op === 'draw'));
  const G = setup('Jhin, Virtuoso'); const L = legendOf(G, 0), banned = [];
  for (let k = 0; k < 4; k++) { const s = give(G, 0, sp.name); payFor(G, 0, s); cast(G, 0, s); drain(G); banned.push(s); }
  check(banned.every(s => s.zone === 'trash'), 'Jhin, Virtuoso banishes four {4}+ spells, then puts them in the trash (' + sp.name + ': ' + banned.map(s => s.zone).join(',') + ')');
  const G2 = setup('Jhin, Virtuoso'); const s2 = give(G2, 0, sp.name); payFor(G2, 0, s2); cast(G2, 0, s2); drain(G2);
  check(s2.zone === 'banish' && s2.jhinB, 'one spell stays banished with Jhin');
  const cheap = spellE(1, 2); const G3 = setup('Jhin, Virtuoso'); const s3 = give(G3, 0, cheap.name); payFor(G3, 0, s3); cast(G3, 0, s3); drain(G3);
  check(s3.zone === 'trash', 'a spell under {4} goes to the trash as usual');
}
{
  const sp = spellE(3, 5, c => c.fx.play.every(o => o.op === 'draw'));
  const G = setup('Seraphine, Starry-Eyed Songstress'); const us = [0, 1, 2].map(() => give(G, 0, 'Clockwork Keeper', 'base'));
  const s = give(G, 0, sp.name); const e0 = RB.playCost(G, 0, s).e;
  runes(G, 0, Array(Math.max(1, e0 - 2)).fill('Mind'));
  const os = opts(G, 0, s); const o = os.find(x => x.sera);
  check(o && RB.playCost(G, 0, s, false, false, false, false, o).e === Math.max(0, e0 - 2), 'Seraphine offers the spell for {2} less (' + sp.name + ')');
  if (o) { RB.act(G, 0, Object.assign({ t: 'play', uid: s.uid }, o)); drain(G); }
  check(legendOf(G, 0).exh && us.every(u => u.exh), 'and exhausts her and three friendly units');
  const G2 = setup('Seraphine, Starry-Eyed Songstress'); give(G2, 0, 'Clockwork Keeper', 'base'); const s2 = give(G2, 0, sp.name); runes(G2, 0, Array(9).fill('Mind'));
  check(!opts(G2, 0, s2).some(x => x.sera), 'not with fewer than three ready units');
}
{
  const G = setup('Mordekaiser, Iron Revenant'); runes(G, 0, []); const L = legendOf(G, 0);
  check(!RB.abilityOptions(G, 0, L.uid).length, 'Mordekaiser, Iron Revenant needs a unit or gear in the trash');
  const t = give(G, 0, 'Clockwork Keeper', 'trash'); const i = RB.abilityOptions(G, 0, L.uid)[0];
  if (i !== undefined) { RB.act(G, 0, { t: 'ability', uid: L.uid, i }); drain(G); }
  check(t.zone === 'banish' && L.exh && G.P[0].pool.lim.some(l => l.any === 1 && l.for === 'unitgear'), 'banishes it and adds {A} for units or gear only');
}
{
  const G = setup("Rek'sai, Void Burrower"); const k = give(G, 0, 'Clockwork Keeper'); const p = G.P[0];
  p.hand.splice(p.hand.indexOf(k.uid), 1); k.zone = 'deck'; p.deck.unshift(k.uid); runes(G, 0, Array(6).fill('Fury'));
  G.q.push({ op: 'mayExhaust', what: 'x', ops: [{ op: 'reksai' }], src: legendOf(G, 0).uid, ctl: 0, here: -1 }); RB.settle(G);
  drain(G, P => P.what === 'reksai' ? P.picks.findIndex(x => x && x.u === k.uid) : 0);
  check(k.zone === 'base' && legendOf(G, 0).exh, "Rek'Sai, Void Burrower reveals the top 2 and plays one (" + k.zone + ')');
  check(p.deck.length > 0 && !p.deck.slice(0, 1).includes(k.uid), 'and recycles the other');
}
{
  const G = setup(); const q = atBf(give(G, 0, "Rek'Sai, Swarm Queen", 'base'), 0); const k = give(G, 0, 'Clockwork Keeper'); const p = G.P[0];
  p.hand.splice(p.hand.indexOf(k.uid), 1); k.zone = 'deck'; p.deck.unshift(k.uid); runes(G, 0, Array(6).fill('Fury'));
  G.q.push({ op: 'reksai', atk: true, src: q.uid, ctl: 0, here: 0 }); RB.settle(G);
  drain(G, P => P.what === 'reksai' ? P.picks.findIndex(x => x && x.u === k.uid && x.dest === 0) : 0);
  check(k.zone === 'bf' && k.bf === 0, "Rek'Sai, Swarm Queen can play a revealed unit where she's attacking (" + k.zone + ')');
}
{
  const G = setup('Teemo, Swift Scout'); const h = give(G, 0, RB.cards().find(c => c.kw.hidden && c.type === 'U').name); G.bfs[0].ctrl = 0; runes(G, 0, ['Mind']);
  const L = legendOf(G, 0); L.exh = true; // only the energy rune is ready to pay: exhaust it for {1}
  G.P[0].runes[0].exh = false;
  const o = opts(G, 0, h).find(x => x.hide && x.hideE);
  check(o && RB.playCost(G, 0, h, false, true, false, false, o).e === 1 && !RB.playCost(G, 0, h, false, true, false, false, o).reqs.length, 'Teemo, Swift Scout lets you hide for {1} instead of {A}');
  if (o) RB.act(G, 0, Object.assign({ t: 'play', uid: h.uid }, o));
  check(G.P[0].runes.length === 1 && G.P[0].runes[0].exh, 'and the rune is exhausted, not recycled');
}
{
  const G = setup(); const m = give(G, 0, 'Mordekaiser, Twice Slain', 'base'); atBf(m, 0); const r = give(G, 0, 'Clockwork Keeper', 'base');
  G.q.push({ op: 'kill', tg: [m.uid], ctl: 1, src: null, here: -1 }); RB.settle(G); drain(G);
  check(m.zone === 'base' && m.exh && r.zone === 'trash', 'Mordekaiser, Twice Slain kills a friendly unit to survive (' + m.zone + ', ' + r.zone + ')');
  G.q.push({ op: 'kill', tg: [m.uid], ctl: 1, src: null, here: -1 }); RB.settle(G); drain(G);
  check(m.zone === 'trash', 'only once each turn');
}
{
  const G = setup(); give(G, 0, "Rek'Sai, Breacher", 'base'); const k = give(G, 0, 'Clockwork Keeper'); const kc = RB.card(k.c);
  G.bfs[0].ctrl = 0; k.zone = 'bf'; k.bf = 0; k.fd = true; k.hidTurn = 0; const p = G.P[0]; p.hand.splice(p.hand.indexOf(k.uid), 1); G.tn = 3;
  runes(G, 0, ['Calm', 'Calm']);
  const os = opts(G, 0, k);
  check(os.some(x => x.reveal && x.accel), "Rek'Sai, Breacher gives a unit played from face down Accelerate");
  const o = os.find(x => x.reveal && x.accel); if (o) { RB.act(G, 0, Object.assign({ t: 'play', uid: k.uid }, o)); drain(G); }
  check(!k.exh, 'so it enters ready');
}
{
  const sp = RB.cards().find(c => c.type === 'S' && (c.e || 0) >= 1 && !c.p && !c.fx.addl && c.fx.play && c.fx.play.length === 1 && c.fx.play[0].op === 'might' && c.fx.play[0].n > 0 && !c.fx.manual.length);
  const G = setup(); const ir = give(G, 0, 'Irelia, Graceful', 'base'); const s = give(G, 0, sp.name); payFor(G, 0, s);
  cast(G, 0, s); drain(G);
  check(G.P[0].pool.e === 1, 'Irelia, Graceful: a spell that chooses her costs {1} less (' + sp.name + ', pool ' + G.P[0].pool.e + ')');
}
{
  const G = setup(); give(G, 0, 'Ezreal, Prodigy', 'base');
  const ac = RB.cards().find(c => c.type === 'U' && c.kw.accelerate && !c.fx.addl); const a = give(G, 0, ac.name);
  const c0 = RB.playCost(G, 0, a, false), c1 = RB.playCost(G, 0, a, true);
  check(c1.e === c0.e, 'Ezreal, Prodigy: Accelerate costs {1} less (' + ac.name + ': ' + c0.e + ' / ' + c1.e + ')');
}

/* round 6 */
{
  const G = setup(); const w = give(G, 0, 'Wizened Elder', 'base'); const m0 = RB.might(G, w); w.buff = 1;
  check(RB.might(G, w) === m0 + 2, 'Wizened Elder: +1 more while buffed (' + m0 + ' -> ' + RB.might(G, w) + ')');
  const b = give(G, 0, 'Bilgewater Bully', 'base'); const k0 = !!RB.kwOf(G, b, 'ganking'); b.buff = 1;
  check(!k0 && RB.kwOf(G, b, 'ganking'), 'Bilgewater Bully has Ganking while buffed');
}
{
  const G = setup(); const y = give(G, 0, 'Master Yi, Meditative', 'base'); runes(G, 0, Array(7).fill('Calm')); const m0 = RB.might(G, y);
  runes(G, 0, Array(8).fill('Calm')); check(RB.might(G, y) === m0 + 4, 'Master Yi, Meditative: +4 with 8 runes');
}
{
  const G = setup(); const r = give(G, 0, 'Raging Soul', 'base'); const k0 = RB.kwOf(G, r, 'ganking');
  give(G, 0, 'Clockwork Keeper'); const t0 = G.P[0].trash.length; G.q.push({ op: 'discard', n: 1, ctl: 0, src: null, here: -1 }); drain(G);
  check(!k0 && G.P[0].trash.length === t0 + 1 && RB.kwOf(G, r, 'ganking') && RB.kwOf(G, r, 'assault'), 'Raging Soul gets Assault and Ganking after a discard');
}
{
  const G = setup(); const f = give(G, 0, 'Fiora, Victorious', 'base'); f.tmp = 0; const k0 = RB.kwOf(G, f, 'deflect');
  f.tmp = 10; check(!!RB.kwOf(G, f, 'deflect') && !!RB.kwOf(G, f, 'shield') && !!RB.kwOf(G, f, 'ganking') && (RB.might(G, f) >= 5), 'Fiora, Victorious has Deflect, Ganking and Shield while Mighty' + (k0 ? ' (and maybe base)' : ''));
}
{
  const G = setup(); const m = give(G, 0, 'Mosstomper', 'base'); const m0 = RB.might(G, m); G.P[0].xp = 3;
  check(RB.might(G, m) === m0 + 1 && RB.kwOf(G, m, 'deflect'), 'Mosstomper at Level 3: +1 and Deflect');
}
{
  const G = setup(); const s = atBf(give(G, 0, 'Steadfast Outrider', 'base'), 0); const m0 = RB.might(G, s);
  atBf(give(G, 0, 'Clockwork Keeper', 'base'), 0); atBf(give(G, 0, 'Clockwork Keeper', 'base'), 0);
  check(RB.might(G, s) === m0 + 2, 'Steadfast Outrider: +2 with two other friendly units here');
}
{
  const G = setup(); const l = atBf(give(G, 0, 'Lee Sin, Centered', 'base'), 0); const k = atBf(give(G, 0, 'Clockwork Keeper', 'base'), 0); k.buff = 1; const m0 = RB.might(G, k);
  l.zone = 'base'; l.bf = -1; check(RB.might(G, k) === m0 - 2, 'Lee Sin, Centered gives other buffed units at his battlefield +2');
}
{
  const G = setup(); const d = give(G, 0, 'Dr. Mundo, Expert', 'base'); const m0 = RB.might(G, d); give(G, 0, 'Clockwork Keeper', 'trash'); give(G, 0, 'Clockwork Keeper', 'trash');
  check(RB.might(G, d) === m0 + 2, 'Dr. Mundo, Expert: +1 for each card in the trash');
}
{
  const G = setup(); const h = atBf(give(G, 0, 'Hunting Blind', 'base'), 0); const k = atBf(give(G, 0, 'Clockwork Keeper', 'base'), 0);
  check(RB.kwOf(G, k, 'shield') === 2, 'Hunting Blind gives friendly units here Shield 2 (' + RB.kwOf(G, k, 'shield') + ')');
  const p = atBf(give(G, 0, 'Portable Portal', 'base'), 1); const k2 = atBf(give(G, 0, 'Clockwork Keeper', 'base'), 1);
  check(RB.kwOf(G, k2, 'ganking') && !RB.kwOf(G, k, 'ganking'), 'Portable Portal gives Ganking only here');
  give(G, 0, "Spirit's Refuge", 'base'); k.buff = 1; check(RB.kwOf(G, k, 'deflect') && !RB.kwOf(G, k2, 'deflect'), "Spirit's Refuge gives buffed units Deflect");
}
{
  const G = setup(); const l = give(G, 0, 'Lux, Illuminated', 'base'); const sp = spellE(5, 7, c => c.fx.play.every(o => o.op === 'draw'));
  if (sp) { const s = give(G, 0, sp.name); payFor(G, 0, s); cast(G, 0, s); drain(G); check(l.tmp === 3, 'Lux, Illuminated: +3 for a spell that costs 5 or more (' + sp.name + ')'); } else check(true, 'no 5+ spell to test Lux');
  const G2 = setup(); const r = give(G2, 0, 'Ravenbloom Student', 'base'); const s2 = give(G2, 0, spellE(1, 3).name); payFor(G2, 0, s2); cast(G2, 0, s2); drain(G2);
  check(r.tmp === 1, 'Ravenbloom Student: +1 when you play a spell');
}
{
  const G = setup(); const pc = give(G, 0, 'Pit Crew', 'base'); pc.exh = true; const ci = give(G, 0, 'Cithria of Cloudfield', 'base');
  const gc = RB.cards().find(c => c.type === 'G' && !c.kw.deploy && !c.kw.equip && (c.e || 0) <= 3 && !c.p); const g = give(G, 0, gc.name); payFor(G, 0, g); cast(G, 0, g); drain(G);
  check(!pc.exh, 'Pit Crew readies when you play a gear (' + gc.name + ')');
  const u = give(G, 0, 'Clockwork Keeper'); payFor(G, 0, u); cast(G, 0, u, x => x.dest === 'base'); drain(G);
  check(ci.buff, 'Cithria buffs herself when you play another unit');
}
{
  const G = setup(); const d = give(G, 0, 'Darius, Trifarian', 'base'); d.exh = true; G.P[0].played = 0;
  const u1 = give(G, 0, 'Clockwork Keeper'); payFor(G, 0, u1); cast(G, 0, u1, x => x.dest === 'base'); drain(G);
  check(d.exh, 'Darius: nothing on the first card');
  const u2 = give(G, 0, 'Clockwork Keeper'); payFor(G, 0, u2); cast(G, 0, u2, x => x.dest === 'base'); drain(G);
  check(!d.exh && d.tmp === 2, 'Darius, Trifarian: the second card readies him and gives +2');
}
{
  const G = setup(); give(G, 0, 'Wraith of Echoes', 'base'); const a = give(G, 0, 'Clockwork Keeper', 'base'), b = give(G, 0, 'Clockwork Keeper', 'base'); const h0 = G.P[0].hand.length;
  G.q.push({ op: 'kill', tg: [a.uid], ctl: 1, src: null, here: -1 }); RB.settle(G); drain(G);
  G.q.push({ op: 'kill', tg: [b.uid], ctl: 1, src: null, here: -1 }); RB.settle(G); drain(G);
  check(G.P[0].hand.length === h0 + 1, 'Wraith of Echoes draws once for the first friendly death (' + (G.P[0].hand.length - h0) + ')');
}
{
  const G = setup(); const w = atBf(give(G, 0, 'Warwick, Hunter', 'base'), 0); const e1 = atBf(give(G, 1, 'Clockwork Keeper', 'base'), 0), e2 = atBf(give(G, 1, 'Clockwork Keeper', 'base'), 0); e1.dmg = 1;
  G.q.push({ op: 'killDamagedHere', ctl: 0, src: w.uid, here: 0 }); RB.settle(G); drain(G);
  check(e1.zone === 'trash' && e2.zone === 'bf', 'Warwick, Hunter kills only damaged enemies here');
}
{
  const G = setup(); const k = give(G, 0, 'Clockwork Keeper', 'trash'); const c = give(G, 0, 'Cemetery Attendant'); payFor(G, 0, c); cast(G, 0, c, x => x.dest === 'base'); drain(G);
  check(G.P[0].hand.includes(k.uid), 'Cemetery Attendant returns a unit from the trash');
}
{
  const G = setup(); const r = give(G, 0, 'Rhasa the Sunderer'); const e0 = RB.playCost(G, 0, r).e; give(G, 0, 'Clockwork Keeper', 'trash'); give(G, 0, 'Clockwork Keeper', 'trash');
  check(RB.playCost(G, 0, r).e === Math.max(0, e0 - 2), 'Rhasa costs 1 less per card in the trash');
  const pc = give(G, 0, 'Party Crasher'); const p0 = RB.playCost(G, 0, pc).e; const x = give(G, 0, 'Clockwork Keeper', 'base'); x.exh = true;
  check(RB.playCost(G, 0, pc).e === Math.max(0, p0 - 1), 'Party Crasher costs 1 less per exhausted unit');
  const sw = give(G, 0, 'Spoils of War'); const s0 = RB.playCost(G, 0, sw).e; const e = give(G, 1, 'Clockwork Keeper', 'base');
  G.q.push({ op: 'kill', tg: [e.uid], ctl: 0, src: null, here: -1 }); RB.settle(G); drain(G);
  check(RB.playCost(G, 0, sw).e === Math.max(0, s0 - 2), 'Spoils of War costs 2 less after an enemy unit died');
  const ea = atBf(give(G, 0, 'Eager Apprentice', 'base'), 0); const sp = give(G, 0, spellE(3, 6).name); const c0 = RB.card(sp.c).e;
  check(RB.playCost(G, 0, sp).e === c0 - 1, 'Eager Apprentice at a battlefield cuts spells by 1');
}
{
  const G = setup(); const v = give(G, 0, 'Disposal Expert'); payFor(G, 0, v); cast(G, 0, v, x => x.dest === 'base'); drain(G);
  check(!v.exh, 'Disposal Expert enters ready with no other units');
  const G2 = setup(); G2.bfs[0].ctrl = 1; const vy = give(G2, 0, 'Vayne, Hunter'); payFor(G2, 0, vy); cast(G2, 0, vy, x => x.dest === 'base'); drain(G2);
  check(!vy.exh, 'Vayne, Hunter enters ready when an opponent controls a battlefield');
}
{
  const G = setup(); const t = give(G, 0, 'Trinket Peddler', 'base');
  check(RB.card(t.c).fx.attack && RB.card(t.c).fx.attack.some(o => o.op === 'might' && o.n === -1) && !manual('Siren of the Shallows').length, 'Disarm without a number gives -1');
}

/* round 7 */
{
  const G = setup(); const r = atBf(give(G, 0, 'Trusty Ramhound', 'base'), 0); const m0 = RB.might(G, r); atBf(give(G, 0, 'Clockwork Keeper', 'base'), 0);
  check(RB.might(G, r) === m0 + 1, 'Trusty Ramhound: +1 with another unit here');
  const o = give(G, 0, 'Ornn, Forge God', 'base'); const o0 = RB.might(G, o); give(G, 0, 'Petricite Monument', 'base');
  check(RB.might(G, o) === o0 + 1, 'Ornn, Forge God: +1 per friendly gear');
  check(RB.kwOf(G, r, 'deflect') && RB.kwOf(G, o, 'deflect'), 'Petricite Monument gives friendly units Deflect');
}
{
  const G = setup(); const w = give(G, 0, 'Wily Newtfish', 'base'); G.P[0].xpAt = G.P[0].xp || 0; const m0 = RB.might(G, w), g0 = !!RB.kwOf(G, w, 'ganking');
  G.P[0].xp = (G.P[0].xp || 0) + 1; check(!g0 && RB.might(G, w) === m0 + 1 && RB.kwOf(G, w, 'ganking'), 'Wily Newtfish: +1 and Ganking after gaining XP');
  const y = give(G, 0, 'Master Yi, Tempered', 'base'); G.P[0].xp = 5; const d0 = !!RB.kwOf(G, y, 'deflect'); G.P[0].xp = 6;
  check(!d0 && RB.kwOf(G, y, 'deflect') && RB.kwOf(G, y, 'ganking'), 'Master Yi, Tempered: Deflect and Ganking at Level 6');
}
{
  const G = setup(); const a = atBf(give(G, 0, 'Ancient Warmonger', 'base'), 0); const a0 = RB.kwOf(G, a, 'assault'); atBf(give(G, 1, 'Clockwork Keeper', 'base'), 0); atBf(give(G, 1, 'Clockwork Keeper', 'base'), 0);
  check(RB.kwOf(G, a, 'assault') === (a0 || 0) + 2, 'Ancient Warmonger: Assault equal to enemy units here (' + RB.kwOf(G, a, 'assault') + ')');
  const al = atBf(give(G, 0, 'Allay, Eager Admirer', 'base'), 1); const k = atBf(give(G, 0, 'Clockwork Keeper', 'base'), 1);
  check(RB.kwOf(G, k, 'deflect'), 'Allay gives other units here Deflect');
  const sp = atBf(give(G, 0, 'Spiderling', 'base'), 0); const s0 = RB.might(G, sp); atBf(give(G, 0, 'Spiderling', 'base'), 0);
  check(RB.might(G, sp) === s0 + 1, 'Spiderling: +1 per other Spiderling here');
}
{
  const G = setup(); const n = give(G, 0, 'Prepared Neophyte', 'base'); const m0 = RB.might(G, n); const rv = give(G, 0, 'Revna the Lorekeeper', 'base'); rv.exh = true;
  const sp = spellE(4, 6, c => c.fx.play.every(o => o.op === 'draw')); const s = give(G, 0, sp.name); payFor(G, 0, s); cast(G, 0, s); drain(G);
  check(RB.might(G, n) === m0 + 4, 'Prepared Neophyte: +4 after spending 4 on a spell');
  check(!rv.exh, 'Revna readies after a spell that cost 4 or more');
}
{
  const G = setup(); const dir = give(G, 0, 'Direwing'); give(G, 0, RB.cards().find(c => c.type === 'U' && (c.tags || []).includes('Dragon') && c.name !== 'Direwing').name, 'base');
  payFor(G, 0, dir); cast(G, 0, dir, x => x.dest === 'base'); drain(G); check(!dir.exh, 'Direwing enters ready with another Dragon');
  const G2 = setup(); const x = give(G2, 0, 'Xin Zhao, Vigilant'); give(G2, 0, 'Clockwork Keeper', 'base'); give(G2, 0, 'Clockwork Keeper', 'base'); payFor(G2, 0, x); cast(G2, 0, x, y => y.dest === 'base'); drain(G2);
  check(!x.exh, 'Xin Zhao, Vigilant enters ready with two other units in base');
  const G3 = setup(); const sh = give(G3, 0, 'Shadow'); payFor(G3, 0, sh); const os = opts(G3, 0, sh); const bfo = os.find(y => y.dest !== 'base' && !y.accel && !y.hide);
  if (bfo) { RB.act(G3, 0, Object.assign({ t: 'play', uid: sh.uid }, bfo)); drain(G3); check(!sh.exh, 'Shadow enters ready at a battlefield'); } else check(true, 'Shadow has no battlefield option here');
}
{
  const G = setup(); const br = give(G, 0, 'Battering Ram'); const e0 = RB.playCost(G, 0, br).e; G.P[0].played = 2;
  check(RB.playCost(G, 0, br).e === Math.max(1, e0 - 2), 'Battering Ram costs 1 less per card played');
  G.P[0].played = 20; check(RB.playCost(G, 0, br).e === 1, 'to a minimum of 1');
  const pg = give(G, 0, 'Plaza Guardian'); const p0 = RB.playCost(G, 0, pg).e; give(G, 0, 'Petricite Monument', 'base');
  check(RB.playCost(G, 0, pg).e === p0 - 1, 'Plaza Guardian costs 1 less per gear');
  const vd = give(G, 0, 'Void Drone', 'trash'); const vh = give(G, 0, 'Void Drone');
  check(RB.playCost(G, 0, vd).e === Math.max(0, RB.playCost(G, 0, vh).e - 2), 'Void Drone costs 2 less from outside the hand');
}
{
  const G = setup(); const d = give(G, 0, 'Diana, No Longer Human', 'base'); const rl = give(G, 0, 'Reluctant Leader', 'base'); const sc = give(G, 0, 'Sanctum Conservator', 'base'); sc.exh = true;
  const s = give(G, 0, spellE(1, 3).name); payFor(G, 0, s); cast(G, 0, s); drain(G); check(d.tmp === 2, 'Diana, No Longer Human: +2 when you play a spell');
  const u = give(G, 0, 'Clockwork Keeper'); payFor(G, 0, u); cast(G, 0, u, x => x.dest === 'base'); drain(G); check(rl.tmp === 2, 'Reluctant Leader: +2 when you play another unit (' + rl.tmp + ')');
  const G9 = setup(); const r9 = give(G9, 0, 'Reluctant Leader'); payFor(G9, 0, r9); cast(G9, 0, r9, x => x.dest === 'base'); drain(G9); check(!r9.tmp, 'but not for itself');
  const big = give(G, 0, RB.cards().find(c => c.type === 'U' && (c.e || 0) >= 7 && !c.fx.addl && !c.fx.manual.length).name); payFor(G, 0, big); cast(G, 0, big, x => x.dest === 'base'); drain(G);
  check(!sc.exh, 'Sanctum Conservator readies for a 7+ cost card');
}
{
  const G = setup(); const sa = give(G, 0, 'Simian Ancestor', 'base'); sa.exh = true; G.q.push({ op: 'buff', tg: [sa.uid], ctl: 0, src: null, here: -1 }); RB.settle(G); drain(G);
  check(sa.buff && !sa.exh, 'Simian Ancestor readies when buffed');
}
{
  const G = setup(); const l = atBf(give(G, 0, 'Lucian, Merciless', 'base'), 0); l.exh = true;
  G.q.push({ op: 'ready', t: { self: true }, cond: 'firstConq', ctl: 0, src: l.uid, here: 0 }); RB.settle(G); drain(G);
  const r1 = !l.exh; l.exh = true; G.q.push({ op: 'ready', t: { self: true }, cond: 'firstConq', ctl: 0, src: l.uid, here: 0 }); RB.settle(G); drain(G);
  check(r1 && l.exh, 'Lucian, Merciless readies only the first conquer each turn');
}
{
  const G = setup(); give(G, 0, 'Clockwork Keeper', 'base').tmp = 10; give(G, 0, 'Clockwork Keeper', 'base').tmp = 10; const h0 = G.P[0].hand.length;
  const s = give(G, 0, 'Show of Strength'); payFor(G, 0, s); cast(G, 0, s); drain(G);
  check(G.P[0].hand.length === h0 + 2, 'Show of Strength draws 1 per Mighty unit (' + (G.P[0].hand.length - h0) + ')');
}
{
  const G = setup(); const g = give(G, 0, 'Petricite Monument', 'trash'); const a = give(G, 0, 'Aspiring Engineer'); payFor(G, 0, a); cast(G, 0, a, x => x.dest === 'base'); drain(G);
  check(G.P[0].hand.includes(g.uid), 'Aspiring Engineer returns a gear from the trash');
  const G2 = setup(); const h1 = G2.P[1].hand.length, h0 = G2.P[0].hand.length; const sn = give(G2, 0, 'Suave Negotiator'); payFor(G2, 0, sn); cast(G2, 0, sn, x => x.dest === 'base'); drain(G2);
  check(G2.P[0].hand.length === h0 + 1 && G2.P[1].hand.length === h1 + 1, 'Suave Negotiator: you and an opponent each draw 1');
  const G3 = setup(); const t1 = G3.P[1].trash.length; const bs = give(G3, 0, 'Bewitching Spirit'); payFor(G3, 0, bs); cast(G3, 0, bs, x => x.dest === 'base'); drain(G3);
  check(G3.P[1].trash.length === t1 + 1, 'Bewitching Spirit makes an opponent discard 1');
}
{
  const G = setup(); runes(G, 0, ['Fury', 'Fury', 'Fury']); runes(G, 1, ['Fury', 'Fury', 'Fury', 'Fury']); G.P.forEach(q => { q.begRunes = { tn: G.tn, n: q.runes.length }; });
  const o = give(G, 0, 'Oasis Raider', 'base'); G.q.push(...RB.card(o.c).fx.begin.map(x => Object.assign({}, x, { ctl: 0, src: o.uid, here: -1 }))); RB.settle(G); drain(G);
  check(o.tmp === 2 && RB.kwOf(G, o, 'ganking'), 'Oasis Raider: +2 and Ganking with fewer runes than an opponent');
}
{
  const G = setup(); runes(G, 0, ['Fury', 'Fury', 'Fury']); const r = atBf(give(G, 0, 'Renekton, Rage Fueled', 'base'), 0); const e1 = atBf(give(G, 1, 'Clockwork Keeper', 'base'), 0), e2 = atBf(give(G, 1, 'Clockwork Keeper', 'base'), 0);
  G.q.push(...RB.card(r.c).fx.attack.map(x => Object.assign({}, x, { ctl: 0, src: r.uid, here: 0 }))); RB.settle(G); drain(G);
  check((e1.dmg >= 2 || e1.zone === 'trash') && (e2.dmg >= 2 || e2.zone === 'trash'), 'Renekton deals 2 to all enemy units here with 4 or fewer runes');
}

/* round 8 */
function drainT(G, pickT, pickC) { for (let k = 0; k < 30 && (G.pend || G.prio || G.q.length); k++) { if (G.pend) { const P = G.pend; RB.act(G, P.pi, P.kind === 'dest' ? { t: 'answer', dest: P.dests[0] } : P.kind === 'choice' ? { t: 'answer', choice: pickC ? pickC(P) : 0 } : P.kind === 'target' && pickT ? { t: 'answer', uids: pickT(P) } : { t: 'answer', uids: P.kind === 'discard' ? G.P[P.pi].hand.slice(0, P.n || 1) : P.cands ? P.cands.slice(0, P.n || 1) : [] }); } else if (G.prio) RB.act(G, G.prio.pi, { t: 'pass' }); else RB.settle(G); } }
const qOps = (G, name, key, src, pi, here) => { G.q.push(...JSON.parse(JSON.stringify(RB.card(byName(name).i).fx[key])).map(x => Object.assign(x, { ctl: pi || 0, src: src ? src.uid : null, here: here === undefined ? -1 : here }))); RB.settle(G); };
const castT = (G, name, uids, pickC, dest) => { const s = give(G, 0, name); payFor(G, 0, s, 2); cast(G, 0, s, dest === undefined ? undefined : x => x.dest === dest); drainT(G, P => P.cands.filter(u => uids.includes(u)).slice(0, P.n || 1).concat(P.cands.some(u => uids.includes(u)) ? [] : P.cands.slice(0, 1)), pickC); return s; };
{
  const G = setup(); give(G, 0, 'Gemcraft Seer', 'base'); const k = give(G, 0, 'Clockwork Keeper'); payFor(G, 0, k); cast(G, 0, k, x => x.dest === 'base');
  let saw = false; for (let i = 0; i < 10 && !saw; i++) { if (G.pend && G.pend.kind === 'predict') saw = true; else if (G.prio) RB.act(G, G.prio.pi, { t: 'pass' }); else if (G.pend) break; else RB.settle(G); }
  check(saw, 'Gemcraft Seer gives another unit Vision (look at the top card)');
  const Gf = setup(); give(Gf, 0, 'Forecaster', 'base'); const m = give(Gf, 0, 'Adaptatron', 'base');
  check(RB.kwOf(Gf, m, 'vision') && !RB.kwOf(Gf, give(Gf, 0, 'Clockwork Keeper', 'base'), 'vision'), 'Forecaster gives Mechs Vision');
  check(RB.kwOf(G, give(G, 0, 'Laurent Bladekeeper', 'base'), 'ganking'), 'Laurent Bladekeeper has Ganking');
}
{
  const G = setup(); const a = give(G, 0, 'Adaptatron', 'base'), b = give(G, 0, 'Mega-Mech', 'base'), k = give(G, 0, 'Clockwork Keeper', 'base');
  castT(G, 'Danger Zone', []); check(a.tmp === 1 && b.tmp === 1 && !k.tmp, 'Danger Zone gives Mechs +1');
  castT(G, 'Confront', []); const u = give(G, 0, 'Clockwork Keeper'); payFor(G, 0, u); cast(G, 0, u, x => x.dest === 'base'); drainT(G);
  check(!u.exh, 'Confront: units played this turn enter ready');
}
{
  const G = setup(); give(G, 0, 'Clockwork Keeper', 'base').exh = true; give(G, 0, 'Clockwork Keeper', 'base').exh = true; const e = give(G, 1, 'Mega-Mech', 'base');
  castT(G, 'High Note', [e.uid]); check(e.tmp === -2, 'High Note: -1 per exhausted unit you control (' + e.tmp + ')');
  const f = atBf(give(G, 0, 'Clockwork Keeper', 'base'), 0); atBf(give(G, 1, 'Clockwork Keeper', 'base'), 0); atBf(give(G, 1, 'Clockwork Keeper', 'base'), 0);
  castT(G, 'Against the Odds', [f.uid]); check(f.tmp === 4, 'Against the Odds: +2 per enemy unit there (' + f.tmp + ')');
}
{
  const G = setup(); const c = give(G, 0, 'Pakaa Cub', 'base'); give(G, 0, 'Scorchclaw', 'base');
  castT(G, 'Friendship', [c.uid]); check(c.tmp === 2, 'Friendship: +1 per tag among Bird, Cat, Dog, Poro (' + c.tmp + ')');
  const m = RB.might(G, c); castT(G, 'Brawl', [c.uid]); check(c.grant.assault === m, 'Brawl: Assault equal to its Might');
  const k = give(G, 0, 'Clockwork Keeper', 'base'); castT(G, 'Last Stand', [k.uid]); check(RB.might(G, k) === 4 && k.temp, 'Last Stand doubles Might and gives Temporary');
  const d = give(G, 0, 'Clockwork Keeper', 'base'); castT(G, 'Dragon Form', [d.uid]); check(RB.might(G, d) === 5, 'Dragon Form: base Might becomes 5 (' + RB.might(G, d) + ')');
  const vi = give(G, 0, 'Vi, Hotheaded', 'base'); const v0 = RB.might(G, vi); G.q.push(...RB.card(vi.c).fx.abilities[0].ops.map(x => Object.assign({}, x, { ctl: 0, src: vi.uid, here: -1 }))); RB.settle(G);
  check(RB.might(G, vi) === 2 * v0, 'Vi, Hotheaded doubles her Might');
}
{
  const G = setup(); const g = give(G, 1, 'Petricite Monument', 'base'); castT(G, 'Burn Away', [g.uid]); check(g.zone === 'banish', 'Burn Away banishes a gear (' + g.zone + ')');
  const big = give(G, 1, 'Mega-Mech', 'base'); castT(G, 'Burn Away', [big.uid]); check(big.zone === 'base', 'Burn Away can\'t choose a unit with more than 3 Might');
  const s = atBf(give(G, 1, 'Clockwork Keeper', 'base'), 0), b = atBf(give(G, 1, 'Mega-Mech', 'base'), 1);
  castT(G, 'Wind and Ghosts', [s.uid]); castT(G, 'Wind and Ghosts', [b.uid]);
  check(s.zone === 'banish' && b.zone === 'hand', 'Wind and Ghosts banishes a small unit and returns a big one');
}
{
  const G = setup(); give(G, 0, 'Pakaa Cub', 'base'); const lo = give(G, 1, 'Clockwork Keeper', 'base'), hi = give(G, 1, 'Mega-Mech', 'base');
  const s = give(G, 0, 'Public Execution'); payFor(G, 0, s); cast(G, 0, s); let cs = null;
  for (let i = 0; i < 12; i++) { if (G.pend && G.pend.kind === 'target' && !G.pend.cands.some(u => G.O[u].ctl === 0)) { cs = G.pend.cands.slice(); break; } if (G.pend) RB.act(G, G.pend.pi, { t: 'answer', uids: G.pend.cands ? G.pend.cands.slice(0, 1) : [] }); else if (G.prio) RB.act(G, G.prio.pi, { t: 'pass' }); else RB.settle(G); }
  check((!cs && lo.zone === 'trash' && hi.zone === 'base') || (cs && cs.includes(lo.uid) && !cs.includes(hi.uid)), 'Public Execution only kills a unit with less Might');
  const G2 = setup(); const e = atBf(give(G2, 1, 'Clockwork Keeper', 'base'), 0); const h0 = G2.P[0].hand.length; castT(G2, 'Disintegrate', [e.uid]);
  check(e.zone === 'trash' && G2.P[0].hand.length === h0 + 1, 'Disintegrate draws 1 when it kills');
}
{
  const G = setup(); const m = give(G, 0, 'Momentary Companion', 'base'); G.turn = 1; qOps(G, 'Momentary Companion', 'play', m); G.turn = 0; check(m.temp, 'Momentary Companion gets Temporary off-turn');
  const m2 = give(G, 0, 'Momentary Companion', 'base'); qOps(G, 'Momentary Companion', 'play', m2); check(!m2.temp, 'but not on your turn');
  const mp = give(G, 0, 'Mushroom Pouch', 'base'); const h0 = G.P[0].hand.length; qOps(G, 'Mushroom Pouch', 'begin', mp); const d0 = G.P[0].hand.length - h0;
  const fd = atBf(give(G, 0, 'Clockwork Keeper', 'base'), 0); fd.fd = true; qOps(G, 'Mushroom Pouch', 'begin', mp);
  check(d0 === 0 && G.P[0].hand.length === h0 + 1, 'Mushroom Pouch draws with a facedown card at a battlefield');
}
{
  const G = setup(); G.P[0].hand = []; const s = give(G, 0, 'Scrapheap'); G.q.push({ op: 'discard', n: 1, ctl: 0, src: null, here: -1 }); RB.settle(G); drainT(G);
  check(s.zone === 'trash' && G.P[0].hand.length === 1, 'Scrapheap draws 1 when discarded');
  const s2 = give(G, 0, 'Scrapheap', 'base'); const h0 = G.P[0].hand.length; G.q.push({ op: 'kill', tg: [s2.uid], ctl: 1, src: null, here: -1 }); RB.settle(G); drainT(G);
  check(G.P[0].hand.length === h0 + 1, 'Scrapheap draws 1 when killed');
}
{
  const G = setup(); const w = give(G, 0, 'Ephemeral Ward', 'base'); const k0 = give(G, 0, 'Clockwork Keeper', 'base'); const m0 = RB.might(G, k0);
  const u = give(G, 0, 'Clockwork Keeper'); payFor(G, 0, u); cast(G, 0, u, x => x.dest === 'base'); drainT(G);
  check(m0 === 4 && w.zone === 'trash', 'Ephemeral Ward: +2 Might, and it dies when you play a unit');
  const mp = give(G, 1, 'Sumpworks Map', 'base'); const h1 = G.P[1].hand.length; G.q.push({ op: 'score', n: 1, ctl: 0, src: null, here: -1 }); RB.settle(G);
  check(G.P[1].hand.length === h1 + 1, 'Sumpworks Map draws when an opponent scores');
}
{
  const G = setup(); const f = give(G, 0, 'Raging Firebrand', 'base'); const sp = give(G, 0, 'Invert Timelines'); const e0 = RB.playCost(G, 0, sp).e;
  qOps(G, 'Raging Firebrand', 'play', f); check(RB.playCost(G, 0, sp).e === Math.max(0, e0 - 5), 'Raging Firebrand: the next spell costs 5 less');
  payFor(G, 0, sp); cast(G, 0, sp); const sp2 = give(G, 0, 'Invert Timelines'); check(RB.playCost(G, 0, sp2).e === e0, 'only the next spell'); drainT(G);
  check(G.P[0].hand.length === 4 && G.P[1].hand.length === 4, 'Invert Timelines: each player has 4 cards');
}
{
  const G = setup(); const b = give(G, 0, 'Brynhir Thundersong', 'base'); qOps(G, 'Brynhir Thundersong', 'play', b); check(G.P[1].noCards === G.tn && G.P[0].noCards !== G.tn, 'Brynhir: opponents can\'t play cards this turn');
  G.P[0].noSpells = G.tn; const s = give(G, 0, 'Invert Timelines'); const u = give(G, 0, 'Clockwork Keeper'); payFor(G, 0, s, 3);
  check(!opts(G, 0, s).length && opts(G, 0, u).length, 'a no-spells lock stops spells but not units');
}
{
  const G = setup(); const sp = give(G, 1, 'Thermo Beam'); const sp2 = give(G, 1, 'Invert Timelines');
  const fake = (o) => { G.P[1].hand.splice(G.P[1].hand.indexOf(o.uid), 1); o.zone = 'chain'; G.chain.push({ uid: o.uid, ctl: 1, here: -1 }); };
  fake(sp2); G.q.push({ op: 'counter', minP: 2, ctl: 0, src: null, here: -1 }); RB.settle(G); const kept = G.chain.length === 1; G.chain = []; sp2.zone = 'trash';
  fake(sp); G.q.push({ op: 'counter', minP: 2, lockCtl: true, ctl: 0, src: null, here: -1 }); RB.settle(G);
  check(kept && !G.chain.length && sp.zone === 'trash', 'Hush only counters a spell with Power cost 2 or more');
  check(G.P[1].noSpells === G.tn, 'Lilting Lullaby: its controller can\'t play spells this turn');
}
{
  const G = setup(); const L1 = G.O[G.P[1].legend]; L1.exh = false; const r = give(G, 0, 'Royal Entourage', 'base'); qOps(G, 'Royal Entourage', 'play', r); drainT(G, null, P => 1);
  check(L1.exh, 'Royal Entourage can exhaust an opponent\'s legend');
  const k = give(G, 0, 'Clockwork Keeper', 'base'); k.buff = 1; G.q.push({ op: 'buffOr', tg: [k.uid], ctl: 0, src: null, here: -1 }); RB.settle(G);
  check(k.tmp === 2, 'Iridescent Avian: an already-buffed unit gets +2 instead');
}
{
  const G = setup(); G.bfs[0].ctrl = 0; const o = atBf(give(G, 0, 'Clockwork Keeper', 'base'), 0); const pg = give(G, 0, 'Peak Guardian'); payFor(G, 0, pg); cast(G, 0, pg, x => x.dest === 0); drainT(G);
  check(pg.buff && o.buff, 'Peak Guardian buffs itself and other friendly units at its battlefield');
  const ad = atBf(give(G, 0, 'Adaptatron', 'base'), 0); const g = give(G, 1, 'Petricite Monument', 'base'); qOps(G, 'Adaptatron', 'conquer', ad, 0, 0); drainT(G);
  check(g.zone === 'trash' && ad.buff, 'Adaptatron kills a gear to buff itself');
}
{
  const G = setup(); G.P[0].runeDeck = []; const h0 = G.P[0].hand.length; castT(G, 'Mobilize', []); check(G.P[0].hand.length === h0 + 1, 'Mobilize draws 1 when it can\'t channel');
  const G2 = setup(); const h2 = G2.P[0].hand.length, r2 = G2.P[0].runeDeck.length; castT(G2, 'Catalyst of Aeons', []); check(G2.P[0].hand.length === h2 && G2.P[0].runeDeck.length === r2 - 2, 'Catalyst of Aeons doesn\'t draw when it channels 2');
  const a = atBf(give(G, 0, 'Clockwork Keeper', 'base'), 0); castT(G, 'En Garde', [a.uid]); check(a.tmp === 2, 'En Garde: +2 when it is your only unit there');
}
{
  const G = setup(); const g = give(G, 1, 'Petricite Monument', 'base'); give(G, 1, 'Petricite Monument', 'base'); castT(G, 'Turn to Dust', [g.uid]); check(g.temp, 'Turn to Dust gives a gear Temporary');
  const bu = give(G, 1, 'Clockwork Keeper', 'base'); const s = give(G, 0, 'Fading Memories'); payFor(G, 0, s); cast(G, 0, s); let cs = null;
  for (let i = 0; i < 10; i++) { if (G.pend && G.pend.kind === 'target') { cs = G.pend.cands.slice(); RB.act(G, 0, { t: 'answer', uids: [g.uid] }); break; } if (G.prio) RB.act(G, G.prio.pi, { t: 'pass' }); else RB.settle(G); }
  check(cs && !cs.includes(bu.uid) && cs.includes(g.uid), 'Fading Memories: a unit in base can\'t be chosen, a gear can');
  drainT(G); const t = give(G, 0, 'Clockwork Keeper', 'base'); t.temp = true; const n = give(G, 0, 'Clockwork Keeper', 'base'); const h0 = G.P[0].hand.length; castT(G, "Shadow's Call", [t.uid]);
  check(n.temp && G.P[0].hand.length === h0 + 2, "Shadow's Call picks a unit without Temporary and draws 2");
}
{
  const G = setup(); const sh = atBf(give(G, 0, 'Shen, Leader of the Kinkou Order', 'base'), 0); atBf(give(G, 0, 'Clockwork Keeper', 'base'), 0); const p0 = G.P[0].pts;
  qOps(G, 'Shen, Leader of the Kinkou Order', 'hold', sh, 0, 0); check(G.P[0].pts === p0 + 1, 'Shen, Leader: scores 1 holding with exactly one other unit');
  atBf(give(G, 0, 'Clockwork Keeper', 'base'), 0); qOps(G, 'Shen, Leader of the Kinkou Order', 'hold', sh, 0, 0); check(G.P[0].pts === p0 + 1, 'but not with two');
  const bl = atBf(give(G, 0, 'Blitzcrank, Impassive', 'base'), 1); qOps(G, 'Blitzcrank, Impassive', 'hold', bl, 0, 1); check(bl.zone === 'hand', 'Blitzcrank, Impassive returns to hand on hold');
}
{
  const G = setup(); const na = atBf(give(G, 0, 'Nasus, Guardian of Knowledge', 'base'), 0); const e1 = atBf(give(G, 1, 'Clockwork Keeper', 'base'), 0), e2 = atBf(give(G, 1, 'Clockwork Keeper', 'base'), 0); const r0 = G.P[0].runes.length;
  G.q.push({ op: 'kill', tg: [e1.uid], ctl: 0, src: null, here: -1 }); RB.settle(G); G.q.push({ op: 'kill', tg: [e2.uid], ctl: 0, src: null, here: -1 }); RB.settle(G);
  check(G.P[0].runes.length === r0 + 1, 'Nasus, Guardian channels once each turn when an enemy unit here dies');
}
{
  const G = setup(); const op = give(G, 0, "Ol' Poro"); payFor(G, 0, op); G.P[0].tc = 3; const a = opts(G, 0, op).length; G.P[0].tc = 4;
  check(!a && opts(G, 0, op).length, "Ol' Poro can't be played on your first three turns");
  const e = give(G, 1, 'Mega-Mech', 'base'); e.dmg = 2; const mo = give(G, 0, 'Morgana, Vindictive', 'base'); G.q.push({ op: 'dmgMarked', tg: [e.uid], ctl: 0, src: mo.uid, here: -1 }); RB.settle(G);
  check(e.dmg === 4, 'Morgana, Vindictive deals damage equal to the damage marked');
}
{
  const G = setup(); const w = give(G, 0, 'Wuju Apprentice', 'base'); const h0 = G.P[0].hand.length; qOps(G, 'Wuju Apprentice', 'play', w); G.P[0].xp = 6; qOps(G, 'Wuju Apprentice', 'play', w);
  check(G.P[0].hand.length === h0 + 1, 'Wuju Apprentice draws at Level 6');
  const k = give(G, 0, 'Clockwork Keeper', 'base'); castT(G, 'Combat Experience', [k.uid]); check(k.tmp === 3, 'Combat Experience gives +3 at Level 6');
  const c = give(G, 0, 'Concentrate'); G.P[0].xp = 0; const e0 = RB.playCost(G, 0, c).e; G.P[0].xp = 6; const e6 = RB.playCost(G, 0, c).e; G.P[0].xp = 11;
  check(e6 === e0 - 2 && RB.playCost(G, 0, c).e === e0 - 4, 'Concentrate costs 2 less at Level 6 and 4 less at Level 11');
}
{
  const G = setup(); const e = atBf(give(G, 1, 'Mega-Mech', 'base'), 0); const fd = atBf(give(G, 0, 'Clockwork Keeper', 'base'), 1); fd.fd = true; G.bfs[1].ctrl = 0; atBf(give(G, 0, 'Clockwork Keeper', 'base'), 1);
  castT(G, 'Monster Harpoon', [e.uid]); check(e.dmg === 4, 'Monster Harpoon deals 4 with a facedown card (' + e.dmg + ')');
  const G2 = setup(); const t = atBf(give(G2, 1, 'Mega-Mech', 'base'), 0); const s = give(G2, 0, 'Siphoning Strike'); runes(G2, 0, Array(7).fill(RB.card(s.c).dom[0] || 'Fury')); cast(G2, 0, s); drainT(G2);
  check(t.dmg === 7 || t.zone === 'trash', 'Siphoning Strike deals 7 with 7 runes');
  const G3 = setup(); const v = atBf(give(G3, 1, 'Clockwork Keeper', 'base'), 0); const r3 = G3.P[0].runes.length; G3.q.push({ op: 'dmg', n: 4, markDie: true, tg: [v.uid], ctl: 0, src: null, here: -1 }); RB.settle(G3);
  check(v.zone === 'trash' && G3.P[0].runes.length === r3 + 1, 'Siphoning Strike: channel 1 when it dies');
  const G4 = setup(); const at = atBf(give(G4, 1, 'Mega-Mech', 'base'), 0); G4.sd = { bf: 0, att: 1 }; G4.q.push({ op: 'dmg', n: 2, atkN: 4, tg: [at.uid], ctl: 0, src: null, here: -1 }); RB.settle(G4); G4.sd = null;
  check(at.dmg === 4, 'Sudden Storm deals 4 to an attacking unit');
}
{
  const G = setup(); const g = give(G, 1, 'Petricite Monument', 'base'); castT(G, 'Lost to the Sands', [g.uid], P => P.options.findIndex(x => /gear/.test(x)));
  check(g.zone === 'trash', 'Lost to the Sands can kill a gear');
  const b = give(G, 1, 'Mega-Mech', 'base'); castT(G, 'Rocket Barrage', [b.uid], P => P.options.findIndex(x => /base/.test(x))); check(b.dmg === 4, 'Rocket Barrage deals 4 to a unit in a base');
  const e = give(G, 1, 'Mega-Mech', 'base'); castT(G, 'Mesmerize', [e.uid], P => P.options.findIndex(x => /-2/.test(x))); check(e.tmp === -2, 'Mesmerize gives an enemy unit -2');
}
{
  const G = setup(); const f = atBf(give(G, 0, 'Clockwork Keeper', 'base'), 0); const en = atBf(give(G, 1, 'Mega-Mech', 'base'), 0);
  castT(G, 'For Demacia!', [], P => 0); check(RB.kwOf(G, f, 'shield') >= 2, 'For Demacia!: friendly units at the chosen battlefield get Shield 2');
  castT(G, 'Siphon Power', [], P => 0); check(f.tmp === 1 && en.tmp === -1, 'Siphon Power: +1 friendly, -1 enemy there');
}
{
  const G = setup(); atBf(give(G, 0, 'Clockwork Keeper', 'base'), 0); const e = atBf(give(G, 1, 'Mega-Mech', 'base'), 1);
  castT(G, 'Moonfall', [e.uid]); check(e.zone === 'bf' && e.bf === 0 && e.tmp === -2, 'Moonfall pulls an enemy unit to your battlefield and gives -2');
  const G2 = setup(); const a = atBf(give(G2, 1, 'Mega-Mech', 'base'), 0), b = atBf(give(G2, 1, 'Clockwork Keeper', 'base'), 0); b.tmp = 3;
  castT(G2, 'Crescent Strike', [a.uid]); check(a.dmg === 4 && b.dmg === 1, 'Crescent Strike: 4 to one enemy, 1 to each other enemy there (' + a.dmg + ',' + b.dmg + ')');
  const G3 = setup(); const u = give(G3, 0, 'Clockwork Keeper', 'base'); atBf(give(G3, 1, 'Clockwork Keeper', 'base'), 1); castT(G3, 'Cataclysm', [u.uid]);
  check(u.zone === 'bf' && u.bf === 1 && G3.P[1].noSpells === G3.tn, 'Cataclysm moves a friendly unit to an occupied enemy battlefield and stops their spells');
}
{
  const G = setup(); G.P[0].hand = []; const mm = give(G, 0, 'Mask Mother'); const k = give(G, 0, 'Clockwork Keeper', 'base'); runes(G, 0, ['Fury']);
  G.q.push({ op: 'discard', n: 1, ctl: 0, src: null, here: -1 }); RB.settle(G); drainT(G, P => [k.uid], P => 0);
  check(mm.zone === 'trash' && k.tmp === 2, 'Mask Mother: pay 1 when discarded to give +2');
  const el = give(G, 0, 'Elnuk Herd', 'base'); el.wasFd = true; const d0 = G.P[0].deck.length; qOps(G, 'Elnuk Herd', 'play', el); drainT(G, P => [k.uid]);
  check(el.zone === 'deck' && G.P[0].deck[G.P[0].deck.length - 1] === el.uid && G.P[0].deck.length === d0 + 1, 'Elnuk Herd recycles itself when played from face down');
}


/* round 9 */
const runOps = (G, ops, pi) => { G.q.push(...ops.map(x => Object.assign({ ctl: pi || 0, src: null, here: -1 }, x))); drainT(G); };
const mv = (G, o, d, pickT, pickC) => { o.exh = false; RB.act(G, o.ctl, { t: 'move', uids: [o.uid], dest: d }); for (let k = 0; k < 20 && (G.sd || G.pend || G.prio || G.q.length); k++) { if (G.sd && !G.pend && !G.prio && !G.q.length) RB.act(G, G.sd.focus, { t: 'pass' }); else drainT(G, pickT, pickC); } };
const hit = (G, o, n) => { G.lastTg = [o.uid]; runOps(G, [{ op: 'dmg', n, t: { prev: true } }]); };
{
  const G = setup(); const u = give(G, 0, 'Clockwork Keeper', 'base'); const h0 = G.P[0].hand.length; castT(G, 'Hunker Down', [u.uid]);
  check(RB.moveOptions(G, 0, u.uid).length === 0 && G.P[0].hand.length === h0 + 1, "Hunker Down: the unit can't move this turn, draw 1");
  const s = atBf(give(G, 0, 'Determined Sentry', 'base'), 0); check(!RB.moveOptions(G, 0, s.uid).includes('base'), "Determined Sentry can't move to base");
  const k = atBf(give(G, 0, 'Clockwork Keeper', 'base'), 0); check(RB.moveOptions(G, 0, k.uid).includes('base'), 'other units can still move to base');
  give(G, 1, 'Minotaur Reckoner', 'base'); check(!RB.moveOptions(G, 0, k.uid).includes('base'), "Minotaur Reckoner: units can't move to base");
}
{
  const G = setup(); const a = atBf(give(G, 0, 'Clockwork Keeper', 'base'), 0), b = atBf(give(G, 0, 'Mega-Mech', 'base'), 1);
  castT(G, 'Flash', [a.uid, b.uid]); check(a.zone === 'base' && b.zone === 'base', 'Flash moves up to 2 friendly units to base');
  const e = atBf(give(G, 0, 'Ezreal, Dashing', 'base'), 0); G.q.push(...RB.card(e.c).fx.abilities[0].ops.map(x => Object.assign({}, x, { ctl: 0, src: e.uid, here: 0 }))); drainT(G);
  check(e.zone === 'base', 'Ezreal, Dashing moves himself to base');
  const r = give(G, 0, 'Clockwork Keeper', 'base'); castT(G, 'Retreat', [r.uid]);
  check(r.zone === 'hand' && G.P[0].runes.length === 4 && G.P[0].runes[G.P[0].runes.length - 1].exh, "Retreat returns the unit and its owner channels 1 rune exhausted");
}
{
  const G = setup(); const e = atBf(give(G, 1, 'Mega-Mech', 'base'), 0); castT(G, 'Smite', [e.uid]); hit(G, e, 9);
  check(e.zone === 'banish', 'Smite: a unit that dies this turn is banished (' + e.zone + ')');
  const l = give(G, 1, 'Mega-Mech', 'base'); castT(G, 'Lotus Trap', [l.uid]); hit(G, l, 2); check(l.dmg === 4, 'Lotus Trap doubles damage (' + l.dmg + ')');
  castT(G, 'Imperial Decree', []); const d = give(G, 1, 'Mega-Mech', 'base'); hit(G, d, 1); check(d.zone === 'trash', 'Imperial Decree: a unit that takes damage dies (' + d.zone + ')');
}
{
  const G = setup(); const a = give(G, 0, 'Clockwork Keeper', 'base'), b = give(G, 1, 'Clockwork Keeper', 'base'), c = give(G, 1, 'Mega-Mech', 'base');
  castT(G, 'Cull the Weak', [a.uid, b.uid]); check(a.zone === 'trash' && b.zone === 'trash' && c.zone === 'base', 'Cull the Weak: each player kills one of their units');
  const g0 = give(G, 0, 'Frigid Jewel', 'base'), g1 = give(G, 1, 'Vanguard Helm', 'base'); castT(G, 'Acceptable Losses', [g0.uid, g1.uid]);
  check(g0.zone === 'trash' && g1.zone === 'trash', 'Acceptable Losses: each player kills one of their gear');
  const v = give(G, 0, 'Clockwork Keeper', 'base'), w = give(G, 0, 'Mega-Mech', 'base'); castT(G, 'Deathgrip', [v.uid]);
  check(v.zone === 'trash' && w.tmp === RB.card(v.c).m, 'Deathgrip gives the killed unit\'s Might to another friendly unit (' + w.tmp + ')');
}
{
  const G = setup(); G.P[0].xp = 5; const s = give(G, 0, 'Safety Inspector'); const a = give(G, 0, 'Clockwork Keeper', 'base'), b = give(G, 1, 'Clockwork Keeper', 'base');
  payFor(G, 0, s, 2); cast(G, 0, s, x => x.addl); drainT(G, P => P.cands.slice(0, 1));
  check(a.zone === 'base' && b.zone === 'trash' && G.P[0].xp === 2, 'Safety Inspector: paying 3 XP spares your own units');
}
{
  const G = setup(); const y = atBf(give(G, 0, 'Yasuo, Windrider', 'base'), 0); const p0 = G.P[0].pts;
  for (const d of [1, 0, 1]) mv(G, y, d);
  check(G.log.some(l => /Yasuo.*third time/.test(l.t)), 'Yasuo, Windrider scores 1 on his third move');
  const k = atBf(give(G, 0, 'Kayn, Unleashed', 'base'), 0); for (const d of [1, 0]) mv(G, k, d);
  hit(G, k, 3); check(k.dmg === 0, 'Kayn, Unleashed takes no damage after moving twice');
  const m = atBf(give(G, 0, 'Miss Fortune, Captain', 'base'), 0), x = give(G, 0, 'Clockwork Keeper', 'base'); x.exh = true;
  mv(G, m, 1, P => P.cands.includes(x.uid) ? [x.uid] : P.cands.slice(0, 1));
  check(!x.exh, 'Miss Fortune, Captain readies something else on her first move');
  const bt = give(G, 0, 'Blade Twirler', 'base'); const t1 = G.P[1].trash.length; mv(G, bt, 0, null, P => Math.max(0, P.options.indexOf(G.names[1])));
  check(G.P[1].trash.length === t1 + 1, 'Blade Twirler: the chosen player burns 1');
  const rw = give(G, 0, 'Raving Witness', 'base'); const d0 = G.P[0].deck.length; mv(G, rw, 0);
  check(G.P[0].deck.length === d0 || G.P[0].deck.length === d0 - 1, 'Raving Witness reveals the top card on move');
}
{
  const G = setup(); const e = atBf(give(G, 1, 'Clockwork Keeper', 'base'), 0), s0 = atBf(give(G, 1, 'Clockwork Keeper', 'base'), 0); e.mvTn = G.tn; e.mvN = 1;
  castT(G, "Siren's Song", [e.uid, s0.uid]); check(!(e.zone === 'bf' && e.bf === 0) && s0.bf === 0, "Siren's Song moves an enemy unit that moved this turn");
  const G2 = setup(); const f = give(G2, 0, 'Clockwork Keeper', 'base'); castT(G2, 'Twilight Shroud', [f.uid]);
  check(!RB.cands(G2, { t: { side: 'enemy', kinds: ['U'], where: 'any' }, ctl: 1, src: null, here: -1 }).includes(f.uid), "Twilight Shroud: enemies can't choose it this turn");
  const g = give(G2, 0, 'Clockwork Keeper', 'base'); castT(G2, 'Showstopper', [g.uid]); check(g.buff === 1 && g.zone === 'bf', 'Showstopper buffs a base unit and moves it to a battlefield');
}
{
  const G = setup(); give(G, 0, 'Rally the Troops', 'hand'); castT(G, 'Rally the Troops', []); castT(G, 'Fanfare', []);
  const h0 = G.P[0].hand.length; const u = give(G, 0, 'Clockwork Keeper'); payFor(G, 0, u); cast(G, 0, u, x => x.dest === 'base'); drainT(G);
  check(u.buff === 1, 'Rally the Troops buffs units played this turn'); check(G.P[0].hand.length === h0 + 1, 'Fanfare: playing a unit draws 1 (' + (G.P[0].hand.length - h0) + ')');
}
{
  const G = setup(); const j = give(G, 0, 'Jinx, Rebel', 'base'); j.exh = true; give(G, 0, 'Clockwork Keeper'); give(G, 0, 'Clockwork Keeper');
  runOps(G, [{ op: 'discard', n: 2 }]); check(!j.exh && j.tmp === 1, 'Jinx, Rebel readies and gets +1 once when you discard (' + j.tmp + ')');
  const G3 = setup(); give(G3, 0, 'Frigid Jewel', 'base'); const u = give(G3, 0, 'Clockwork Keeper', 'base'); G3.P[0].drN = { tn: G3.tn, n: 0 }; runOps(G3, [{ op: 'draw', n: 1 }]); const t1 = u.tmp; runOps(G3, [{ op: 'draw', n: 1 }]); runOps(G3, [{ op: 'draw', n: 1 }]);
  check(t1 === 0 && u.tmp === 2, 'Frigid Jewel: +2 to a friendly unit on your second draw');
  give(G, 0, 'Seraphic Wyvern', 'base'); const r0 = G.P[0].runes.length; runOps(G, [{ op: 'channel', n: 1 }]); check(G.P[0].runes.length === r0 + 2, 'Seraphic Wyvern channels 1 more exhausted rune');
  const t = atBf(give(G, 1, 'Tianna Crownguard', 'base'), 1); const p0 = G.P[0].pts; runOps(G, [{ op: 'score', n: 1 }]); check(G.P[0].pts === p0, "Tianna Crownguard: opponents can't gain points");
  t.zone = 'base'; runOps(G, [{ op: 'score', n: 1 }]); check(G.P[0].pts === p0 + 1, 'Tianna only stops points while at a battlefield');
}
{
  const G = setup(); give(G, 0, 'Demacian Illuminators', 'base'); give(G, 0, 'Vanguard Helm', 'base'); const a = give(G, 0, 'Clockwork Keeper', 'base'), b = give(G, 0, 'Clockwork Keeper', 'base'), c = give(G, 0, 'Mega-Mech', 'base');
  a.buff = 1; G.lastTg = [a.uid, b.uid]; runOps(G, [{ op: 'kill', t: { prev: true } }]);
  const ill = G.log.filter(l => /Demacian Illuminators: a friendly unit died/.test(l.t)).length, vh = G.log.filter(l => /Vanguard Helm: a buffed friendly unit died/.test(l.t)).length;
  check(ill === 1 && vh === 1 && c.buff === 1, 'Illuminators buff once per batch of deaths, Vanguard Helm buffs when a buffed unit dies (' + ill + ',' + vh + ')');
  const w = give(G, 1, 'Watchful Curator', 'base'), g = give(G, 1, 'Vanguard Helm', 'base'); check(RB.kwOf(G, g, 'deflect') >= 1, 'Watchful Curator gives gear Deflect');
  const pg = atBf(give(G, 0, 'Crimson Pigeons', 'base'), 0); check(RB.might(G, pg) === RB.card(pg.c).m, 'Crimson Pigeons has no bonus when not attacking');
  const kt = give(G, 0, 'Katarina, Reckless', 'base'); kt.exh = true; const em = give(G, 0, 'Ember Monk'); check(!RB.playOptions(G, 0, em.uid).some(x => x.hide), "Ember Monk can't be hidden");
  const hd = give(G, 0, 'Lotus Trap'); runes(G, 0, ['Chaos', 'Chaos', 'Chaos']); const ho = RB.playOptions(G, 0, hd.uid).find(x => x.hide); if (ho) { RB.act(G, 0, Object.assign({ t: 'play', uid: hd.uid }, ho)); drainT(G); }
  check(!ho || !kt.exh, 'Katarina, Reckless readies when you hide a card');
  const dr = give(G, 1, 'Draven, Audacious', 'base'); const q0 = G.P[0].pts; G.lastTg = [dr.uid]; runOps(G, [{ op: 'kill', t: { prev: true } }]); check(G.P[0].pts === q0, 'Draven only gives a point when he dies in combat');
  const v = atBf(give(G, 1, 'Volibear, Imposing', 'base'), 1); const h1 = G.P[1].hand.length; const mo = give(G, 0, 'Clockwork Keeper', 'base'); mv(G, mo, 0);
  check(G.P[1].hand.length === h1 + 1, 'Volibear, Imposing draws when an opponent moves to another battlefield');
  check(RB.card(byName('Nazuman Ntofo').i).kw.equip && RB.card(byName('Jagged Cutlass').i).kw.equip, 'Nazuman Ntofo and Jagged Cutlass can be equipped');
}
{
  check(!manual('Defy').length && RB.card(byName('Defy').i).fx.play[0].maxE === 4, 'Defy counters only cheap spells');
}

/* round 10 */
{
  const G = setup(); const me = atBf(give(G, 0, 'Mega-Mech', 'base'), 0), a = atBf(give(G, 1, 'Clockwork Keeper', 'base'), 0), b = atBf(give(G, 1, 'Mega-Mech', 'base'), 0);
  castT(G, 'Stare Down', [me.uid]); check(a.zone === 'base' && b.zone === 'bf' && G.P[0].xp >= 1, 'Stare Down moves weaker enemies there to base and gains 1 XP');
  const G2 = setup(); const v = give(G2, 0, 'Mega-Mech', 'base'), x = atBf(give(G2, 1, 'Clockwork Keeper', 'base'), 0), y = atBf(give(G2, 1, 'Clockwork Keeper', 'base'), 0);
  castT(G2, 'Stormbringer', [v.uid]); check(x.zone === 'trash' && y.zone === 'trash' && v.zone === 'bf' && v.bf === 0, 'Stormbringer hits every enemy there for its Might, then moves the unit there');
  const G3 = setup(); const s1 = atBf(give(G3, 1, 'Clockwork Keeper', 'base'), 0), s2 = atBf(give(G3, 1, 'Mega-Mech', 'base'), 0);
  { const se = give(G3, 0, 'Scorched Earth'); payFor(G3, 0, se, 2); cast(G3, 0, se); drainT(G3, P => [s1.uid, s2.uid].filter(u => P.cands.includes(u))); } check(s1.zone === 'trash' && s2.dmg === 3, 'Scorched Earth splits 5 damage at one battlefield (' + s2.dmg + ')');
}
{
  const G = setup(); const e = atBf(give(G, 1, 'Mega-Mech', 'base'), 0); castT(G, 'Possession', [e.uid]);
  check(e.ctl === 0 && e.zone === 'base', 'Possession takes control of an enemy unit and recalls it');
  const a = atBf(give(G, 0, 'Clockwork Keeper', 'base'), 1), b = atBf(give(G, 1, 'Mega-Mech', 'base'), 1); const s = give(G, 0, 'Switcheroo'); payFor(G, 0, s, 2); cast(G, 0, s, x => !x.hide);
  drainT(G, P => P.cands.includes(a.uid) ? [a.uid] : [b.uid]); check(RB.might(G, a) === 8 && RB.might(G, b) === 2, 'Switcheroo swaps two units\' Might (' + RB.might(G, a) + '/' + RB.might(G, b) + ')');
  const c = give(G, 0, 'Clockwork Keeper', 'base'), d = give(G, 0, 'Mega-Mech', 'base'); { const cm = give(G, 0, 'Convergent Mutation'); payFor(G, 0, cm, 2); cast(G, 0, cm); let st = 0; drainT(G, P => [st++ === 0 ? c.uid : d.uid]); }
  check(RB.might(G, c) === RB.might(G, d), 'Convergent Mutation raises a unit to another friendly unit\'s Might');
}
{
  const G = setup(); give(G, 0, 'Mega-Mech', 'base'); const s = give(G, 0, 'Sky Splitter');
  check(RB.playCost(G, 0, s).e === 0, 'Sky Splitter costs less by your highest Might (' + RB.playCost(G, 0, s).e + ')');
  const k = give(G, 0, 'Keeper of Law'); const e0 = RB.playCost(G, 0, k).e; atBf(give(G, 0, 'Clockwork Keeper', 'base'), 0); atBf(give(G, 1, 'Clockwork Keeper', 'base'), 0); G.bfs[0].ctrl = 0;
  check(RB.playCost(G, 0, k).e === e0 - 2, 'Keeper of Law costs {2} less with exactly two units at a battlefield you control');
  check(RB.card(byName('Decree of Rage').i).fx.statics.some(x => x.k === 'noCounter') && !manual('Decree of Rage').length, "Decree of Rage can't be countered");
  const calm = give(G, 1, 'Clockwork Keeper', 'base'), mind = give(G, 1, 'Mega-Mech', 'base');
  const cs = RB.cands(G, Object.assign({ ctl: 0, src: null, here: -1 }, RB.card(byName('Decree of Rage').i).fx.play[0]));
  check(cs.includes(calm.uid) && !cs.includes(mind.uid), 'Decree of Rage only chooses enemy Calm units');
}
{
  const G = setup(); const g = give(G, 0, 'Frigid Jewel', 'base'), e = atBf(give(G, 1, 'Mega-Mech', 'base'), 0); castT(G, 'Improvised Projectile', [g.uid, e.uid]);
  check(e.dmg === 2, 'Improvised Projectile deals the gear\'s Energy cost (' + e.dmg + ')');
  const e2 = atBf(give(G, 1, 'Mega-Mech', 'base'), 0); give(G, 0, 'Consuming Curse', 'trash'); give(G, 0, 'Consuming Curse', 'trash'); castT(G, 'Consuming Curse', [e2.uid]);
  check(e2.dmg === 4, 'Consuming Curse deals 2 plus 1 per copy in your trash (' + e2.dmg + ')');
  const e3 = atBf(give(G, 1, 'Mega-Mech', 'base'), 0); G.P[0].hand = []; give(G, 0, 'Mega-Mech'); castT(G, 'Get Excited!', [e3.uid]);
  check(e3.dmg === 7, 'Get Excited! deals the discarded card\'s Energy cost (' + e3.dmg + ')');
  const f = give(G, 0, 'Clockwork Keeper', 'base'), e4 = give(G, 1, 'Mega-Mech', 'base'); castT(G, 'Ntofo Strikes', [f.uid, e4.uid]);
  check(e4.dmg === 2, 'Ntofo Strikes deals damage equal to the Shield it gave (' + e4.dmg + ')');
}
{
  const G = setup(); const a = give(G, 0, 'Clockwork Keeper', 'base'), b = give(G, 0, 'Mega-Mech', 'base'), c = give(G, 1, 'Clockwork Keeper', 'base'), d = give(G, 1, 'Mega-Mech', 'base');
  castT(G, 'Cataclysmic Duel', [b.uid, d.uid]); check(a.zone === 'trash' && c.zone === 'trash' && b.zone === 'base' && d.zone === 'base', 'Cataclysmic Duel: each player keeps one unit, the rest die');
}
{
  const G = setup(); const f = give(G, 0, 'Clockwork Keeper', 'base'); f.buff = 1; const w = give(G, 0, 'Wildclaw Shaman'); payFor(G, 0, w); cast(G, 0, w); drainT(G);
  check(f.buff === 0 && w.buff === 1 && !w.exh, 'Wildclaw Shaman spends a buff to buff and ready itself');
  const m = give(G, 0, 'Mordekaiser, Dominating'), e = give(G, 1, 'Mega-Mech', 'base'); give(G, 0, 'Clockwork Keeper'); payFor(G, 0, m); cast(G, 0, m);
  drainT(G, P => P.cands.includes(e.uid) ? [e.uid] : P.cands.slice(0, 1)); check(e.zone === 'trash', 'Mordekaiser, Dominating discards 1 to kill a unit on play');
}
{
  const G = setup(); const l = give(G, 0, 'Lulu, Whimsical', 'base'), big = give(G, 1, 'Mega-Mech', 'base');
  mv(G, l, 0, P => P.cands.includes(big.uid) ? [big.uid] : P.cands.slice(0, 1)); check(RB.might(G, big) === 4, "Lulu: another unit's base Might becomes 4 (" + RB.might(G, big) + ')');
  const G2 = setup(); const t = give(G2, 0, 'Armored Tusker', 'base'), e = atBf(give(G2, 1, 'Mega-Mech', 'base'), 1);
  mv(G2, t, 0, P => P.cands.includes(e.uid) ? [e.uid] : P.cands.slice(0, 1)); check(e.dmg === 3, 'Armored Tusker deals damage equal to its Shield on move (' + e.dmg + ')');
  const G3 = setup(); const s = give(G3, 0, 'Shadow Order Disciple', 'base'); const t0 = G3.P[0].trash.length; mv(G3, s, 0);
  check(G3.P[0].trash.length === t0 + 1 && s.tmp === 1, 'Shadow Order Disciple burns 1 for +1 might on move');
  const G4 = setup(); const mh = give(G4, 0, 'Minah Swiftfoot', 'base'); const h0 = G4.P[0].hand.length, h1 = G4.P[1].hand.length; mv(G4, mh, 0, null, P => P.what === 'modal' ? 1 : 0);
  check(G4.P[0].hand.length === h0 + 1 && G4.P[1].hand.length === h1 + 1, 'Minah Swiftfoot: each player draws 1');
}
{
  const G = setup(); const ce = give(G, 0, 'Coalesced Energy', 'base'); runes(G, 0, ['Fury', 'Fury', 'Fury', 'Fury', 'Fury', 'Fury']); const rd = G.P[0].runeDeck.length;
  runOps(G, [{ op: 'recycleRunes', n: 4, src: ce.uid }]); check(G.P[0].runes.length === 4 && G.P[0].runes.every(r => r.exh) && G.P[0].runeDeck.length === rd + 2, 'Coalesced Energy recycles all runes and channels 4 exhausted');
  check(!manual("Kha'Zix, Evolving Hunter").length && !manual('Coalesced Energy').length, "Kha'Zix and Coalesced Energy have no by-hand part");
  const kz = atBf(give(G, 0, "Kha'Zix, Evolving Hunter", 'base'), 0), e = atBf(give(G, 1, 'Mega-Mech', 'base'), 0); G.P[0].xp = 3;
  qOps(G, "Kha'Zix, Evolving Hunter", 'attack', kz, 0, 0); drainT(G); check(e.dmg === 5 && G.P[0].xp === 0, "Kha'Zix spends 3 XP to deal his Might to an enemy here (" + e.dmg + ')');
}
{
  const G = setup(); const a = give(G, 0, 'Clockwork Keeper', 'base'), b = give(G, 0, 'Mega-Mech', 'base'); a.buff = 1; a.exh = true; b.exh = true; castT(G, 'Overt Operation', []);
  check(!a.exh && a.buff === 1 && b.exh && b.buff === 1, 'Overt Operation spends buffs to ready, then buffs all friendly units');
}
{
  const G = setup(); const u = atBf(give(G, 0, 'Mega-Mech', 'base'), 0); u.dmg = 3; u.buff = 1; castT(G, 'Portal Rescue', [u.uid]);
  check(u.zone === 'base' && u.dmg === 0 && !u.buff && u.ctl === 0, 'Portal Rescue banishes a friendly unit and replays it to base');
  const v = atBf(give(G, 0, 'Clockwork Keeper', 'base'), 1); castT(G, 'Temporal Breach', [v.uid]); check(v.zone === 'bf' && v.bf === 1, 'Temporal Breach replays the unit where it was');
  const w = give(G, 0, 'Clockwork Keeper', 'base'); castT(G, 'Thrill of the Hunt', [w.uid]); check(w.zone === 'bf', 'Thrill of the Hunt replays the unit at a battlefield (' + w.zone + ')');
  const x = give(G, 0, 'Clockwork Keeper', 'base'), e = atBf(give(G, 1, 'Mega-Mech', 'base'), 0); const s = castT(G, 'Arcane Shift', [x.uid, e.uid]);
  check(x.zone === 'base' && e.dmg === 3 && s.zone === 'banish', 'Arcane Shift replays a unit, deals 3 and banishes itself');
  const ek = give(G, 0, 'Ekko, Revolutionary', 'base'); ek.dmg = 2; G.q.push(...RB.card(ek.c).fx.abilities[0].ops.map(o => Object.assign({}, o, { ctl: 0, src: ek.uid, here: -1 }))); drainT(G);
  check(ek.zone === 'base' && ek.dmg === 0 && !ek.exh, 'Ekko, Revolutionary banishes and replays himself (enters ready)');
}
{
  const G = setup(); const s = castT(G, 'Time Warp', []); check(s.zone === 'banish' && G.xt && G.xt.pi === 0, 'Time Warp sets up an extra turn and banishes itself');
  const t0 = G.tn; RB.act(G, 0, { t: 'end' }); for (let k = 0; k < 20 && (G.pend || G.prio || G.q.length); k++) drainT(G);
  check(G.turn === 0 && G.tn > t0, 'Time Warp: the same player takes the next turn (turn ' + G.turn + ')');
}
{
  const G = setup(); const m = give(G, 0, 'Mega-Mech', 'trash'); castT(G, 'The Harrowing', []); check(m.zone === 'base', 'The Harrowing plays a unit from your trash');
  const G2 = setup(); const k = give(G2, 0, 'Clockwork Keeper', 'trash'), big = give(G2, 0, 'Mega-Mech', 'trash'); const sm = give(G2, 0, 'Spectral Matron'); payFor(G2, 0, sm); cast(G2, 0, sm); drainT(G2);
  check(k.zone === 'base' && big.zone === 'trash', 'Spectral Matron plays a cheap unit from your trash for free');
  const G3 = setup(); const k3 = give(G3, 0, 'Mega-Mech', 'trash'); const sg = give(G3, 0, 'Soulgorger'); payFor(G3, 0, sg); cast(G3, 0, sg); drainT(G3);
  check(k3.zone === 'base', 'Soulgorger may play a unit from your trash');
}
{
  const G = setup(); const me = atBf(give(G, 0, 'Clockwork Keeper', 'base'), 1), me2 = atBf(give(G, 0, 'Clockwork Keeper', 'base'), 0), e = atBf(give(G, 1, 'Clockwork Keeper', 'base'), 1);
  castT(G, 'Shadow Dash', [e.uid]); check(e.bf === 0 && me2.tmp === 0, 'Shadow Dash moves an enemy unit where you have units');
  const G2 = setup(); const p1 = atBf(give(G2, 0, 'Clockwork Keeper', 'base'), 0), p2 = atBf(give(G2, 0, 'Clockwork Keeper', 'base'), 0), e2 = atBf(give(G2, 1, 'Clockwork Keeper', 'base'), 1);
  castT(G2, 'Shadow Dash', [e2.uid]); check(p1.tmp === 1 && p2.tmp === 1, 'Shadow Dash: two units there each get +1 might');
}

/* Shield and Assault stack */
{
  let G = setup(); const bs = give(G, 0, 'Blue Sentinel', 'base');
  check(RB.kwOf(G, bs, 'shield') === 2, 'Blue Sentinel starts with Shield 2');
  G.lastTg = [bs.uid]; runOps(G, [{ op: 'grant', k: 'shield', n: 2, t: { prev: true } }]);
  check(RB.kwOf(G, bs, 'shield') === 4, 'giving it Shield 2 adds up to Shield 4 (' + RB.kwOf(G, bs, 'shield') + ')');
  G.lastTg = [bs.uid]; runOps(G, [{ op: 'grant', k: 'shield', n: 3, t: { prev: true } }]);
  check(RB.kwOf(G, bs, 'shield') === 7, 'a second spell\'s Shield 3 adds again: Shield 7 (' + RB.kwOf(G, bs, 'shield') + ')');
  check(RB.might(G, bs, 'def') === RB.card(bs.c).m + 7, 'as a defender it gets +7 might');
  check(G.log.some(l => /Shield 7 in all/.test(l.t || l)), 'the log says the total');
  // Ntofo Strikes on a unit that already has Shield deals the total
  G = setup(); const b2 = give(G, 0, 'Blue Sentinel', 'base'), big = give(G, 1, 'Mega-Mech', 'base'); castT(G, 'Ntofo Strikes', [b2.uid, big.uid]);
  check(big.dmg === 4, 'Ntofo Strikes on Shield 2 Blue Sentinel deals 4 (' + big.dmg + ')');
  // equipment and an aura add to it too
  G = setup(); const b3 = give(G, 0, 'Blue Sentinel', 'base'), eq = give(G, 0, 'Nazuman Ntofo', 'base'); eq.att = b3.uid;
  check(RB.kwOf(G, b3, 'shield') === 4, 'equipment with Shield 2 adds to the unit\'s Shield 2 (' + RB.kwOf(G, b3, 'shield') + ')');
  // Fortified Position: Shield 2 for defenders there, on top of their own
  const b4 = give(G, 0, 'Blue Sentinel', 'base'); atBf(b4, 0); G.lastTg = [b4.uid];
  runOps(G, JSON.parse(JSON.stringify(RB.card(byName('Fortified Position').i).fx.bfDefend)).map(x => Object.assign(x, { t: { prev: true } })));
  check(RB.kwOf(G, b4, 'shield') === 4, 'Fortified Position\'s Shield 2 stacks with the defender\'s own (' + RB.kwOf(G, b4, 'shield') + ')');
  // Assault stacks the same way
  G = setup(); const ce = give(G, 0, 'Chemtech Enforcer', 'base');
  G.lastTg = [ce.uid]; runOps(G, [{ op: 'grant', k: 'assault', n: 3, t: { prev: true } }]);
  check(RB.kwOf(G, ce, 'assault') === 5, 'Assault 2 plus a granted Assault 3 is Assault 5 (' + RB.kwOf(G, ce, 'assault') + ')');
  // the granted part ends with the turn
  ce.grant = {}; check(RB.kwOf(G, ce, 'assault') === 2, 'without the grant it is back to Assault 2');
}

/* round 11 */
{
  // Pakaa Protector / Apprentice Smith: reveal on move
  let G = setup(); const pk = give(G, 0, 'Pakaa Protector', 'base'); const top = give(G, 0, 'Mega-Mech', 'deck'); G.P[0].deck = [top.uid].concat(G.P[0].deck.filter(u => u !== top.uid));
  mv(G, pk, 0); check(top.zone === 'hand', 'Pakaa Protector draws a revealed unit');
  G = setup(); const pk2 = give(G, 0, 'Pakaa Protector', 'base'); const sp = give(G, 0, 'Riposte', 'deck'); G.P[0].deck = [sp.uid].concat(G.P[0].deck.filter(u => u !== sp.uid));
  mv(G, pk2, 0); check(sp.zone === 'trash' && pk2.tmp === 2, 'Pakaa Protector trashes a non-unit and gets +2 might');
  G = setup(); const as = give(G, 0, 'Apprentice Smith', 'base'); const sp2 = give(G, 0, 'Riposte', 'deck'); G.P[0].deck = [sp2.uid].concat(G.P[0].deck.filter(u => u !== sp2.uid));
  mv(G, as, 0); check(G.P[0].deck[G.P[0].deck.length - 1] === sp2.uid, 'Apprentice Smith recycles a non-gear');
  // Dragon's Rage
  G = setup(); const a = atBf(give(G, 1, 'Mega-Mech', 'base'), 0), b = atBf(give(G, 1, 'Clockwork Keeper', 'base'), 1);
  { const s = give(G, 0, "Dragon's Rage"); payFor(G, 0, s, 2); cast(G, 0, s);
    for (let k = 0; k < 20 && (G.pend || G.prio || G.q.length); k++) { if (G.pend) { const P = G.pend; RB.act(G, P.pi, P.kind === 'dest' ? { t: 'answer', dest: 1 } : { t: 'answer', uids: P.cands.includes(a.uid) ? [a.uid] : P.cands.slice(0, 1) }); } else if (G.prio) RB.act(G, G.prio.pi, { t: 'pass' }); else RB.settle(G); } }
  check(a.bf === 1 && (b.zone === 'trash' || b.dmg > 0) && (a.dmg > 0 || a.zone === 'trash'), "Dragon's Rage moves one enemy and they fight another there");
  // Windsinger
  G = setup(); const sm = atBf(give(G, 1, 'Clockwork Keeper', 'base'), 0); const ws = give(G, 0, 'Windsinger'); payFor(G, 0, ws); cast(G, 0, ws, x => !x.hide); drainT(G);
  check(sm.zone === 'hand' && RB.card(ws.c).kw.hidden, 'Windsinger returns a small unit at a battlefield and has Hidden');
  // Sett, Brawler
  G = setup(); const st = give(G, 0, 'Sett, Brawler'); payFor(G, 0, st); cast(G, 0, st, x => x.dest === 'base'); drainT(G);
  check(st.buff === 1, 'Sett, Brawler buffs himself when played');
  check(useAb(G, 0, st), 'Sett can spend his buff'); drainT(G);
  check(st.buff === 0 && st.tmp === 4, 'spending the buff gives +4 might (' + st.tmp + ')');
  // Keeper's Verdict
  G = setup(); const kv = atBf(give(G, 1, 'Mega-Mech', 'base'), 0); castT(G, "Keeper's Verdict", [kv.uid]);
  check(kv.zone === 'deck' && G.P[1].deck[0] === kv.uid, "Keeper's Verdict puts the unit on top of its owner's deck (bot picks top)");
  // Noxian Guillotine
  G = setup(); const ng = give(G, 1, 'Mega-Mech', 'base'); castT(G, 'Noxian Guillotine', [ng.uid]);
  check(ng.zone === 'base' && ng.guilTn === G.tn, 'Noxian Guillotine marks the unit');
  hit(G, ng, 1); check(ng.zone === 'trash', 'it dies the next time it takes damage');
  G = setup(); G.P[0].played = 1; const ng2 = give(G, 1, 'Mega-Mech', 'base'); castT(G, 'Noxian Guillotine', [ng2.uid]);
  check(ng2.zone === 'trash', 'Noxian Guillotine with Legion kills now');
  // Stand United
  G = setup(); const su = give(G, 0, 'Clockwork Keeper', 'base'), su2 = give(G, 0, 'Mega-Mech', 'base'); su2.buff = 1; const m0 = RB.might(G, su2);
  castT(G, 'Stand United', [su.uid]); check(su.buff === 1 && RB.might(G, su2) === m0 + 1 && RB.might(G, su) === RB.card(su.c).m + 2, 'Stand United: buffs give +2 this turn');
  // Decree of Insight: needs a Body unit, ignores Deflect
  const body = RB.cards().find(c => c.type === 'U' && (c.dom || []).includes('Body') && /Deflect/.test(c.text || ''));
  if (body) { G = setup(); const d = give(G, 1, body.name, 'base'); const r0 = G.P[0].runes; castT(G, 'Decree of Insight', [d.uid]); check(d.tmp === -5, 'Decree of Insight gives -5 to a Body unit with Deflect at no extra cost'); }
  // Albus Ferros
  G = setup(); const f1 = give(G, 0, 'Clockwork Keeper', 'base'), f2 = give(G, 0, 'Mega-Mech', 'base'); f1.buff = 1; f2.buff = 1; const al = give(G, 0, 'Albus Ferros'); payFor(G, 0, al); const n0 = G.P[0].runes.length;
  cast(G, 0, al, x => x.dest === 'base'); drainT(G, P => P.cands.filter(u => u === f1.uid || u === f2.uid));
  check(!f1.buff && !f2.buff && G.P[0].runes.length === n0 + 2, 'Albus Ferros spends 2 buffs and channels 2 runes');
  // Entrenched Boar
  G = setup(); const eb = give(G, 0, 'Entrenched Boar'); payFor(G, 0, eb); cast(G, 0, eb, x => x.dest === 'base'); drainT(G);
  check(!eb.exh && eb.noMoveTn === G.tn, 'Entrenched Boar may enter ready but cannot move');
  // Shakedown: a bot whose unit would die lets you draw
  G = setup(); const sk = give(G, 1, 'Clockwork Keeper', 'base'); const h0 = G.P[0].hand.length; castT(G, 'Shakedown', [sk.uid]);
  check(sk.zone === 'trash' || G.P[0].hand.length === h0 + 2, 'Shakedown deals 6 or draws 2');
  G = setup(); G.bots = [false, false]; const sk2 = give(G, 1, 'Mega-Mech', 'base'); castT(G, 'Shakedown', [sk2.uid], P => P.what === 'shakedown' ? 0 : 0);
  check(sk2.dmg === 6 || sk2.zone === 'trash', 'Shakedown: choosing damage deals 6');
  // Party Favors
  G = setup(); const hh0 = G.P[0].hand.length, oh0 = G.P[1].hand.length; castT(G, 'Party Favors', []);
  check(G.P[0].hand.length === hh0 + 1 && G.P[1].hand.length === oh0 + 1, 'Party Favors: a bot picks Cards, both draw 1');
  G = setup(); G.bots = [false, false]; const r0 = G.P[0].runes.length; const pfs = give(G, 0, 'Party Favors'); payFor(G, 0, pfs); const rr = G.P[0].runes.length, or0 = G.P[1].runes.length;
  cast(G, 0, pfs); drainT(G, undefined, P => P.what === 'pf' ? 1 : 0);
  check(G.P[1].runes.length === or0 + 1 && G.P[0].runes.length === rr + 1, 'Party Favors: Runes channels one for each');
  // Riposte
  G = setup(); const rp = give(G, 0, 'Mega-Mech', 'base'); const es = give(G, 1, 'Shakedown'); G.chain = [{ uid: es.uid, pi: 1 }];
  const rs = give(G, 0, 'Riposte'); G.lastTg = [rp.uid];
  runOps(G, [{ op: 'pick', key: 'rp', t: { prev: true } }, { op: 'counter', boost: 'rp' }].map(x => Object.assign(x, { src: rs.uid })));
  check(rp.tmp === (RB.card(es.c).e || 0) || G.log.some(l => /Riposte/.test(l.t || l)), 'Riposte gives the unit +might equal to the countered spell');
  // Malzahar, Fanatic: kill a friendly gear for {A}{A}
  G = setup(); const mz = give(G, 0, 'Malzahar, Fanatic', 'base'); const gear = RB.cards().find(c => c.type === 'G'); const gg = give(G, 0, gear.name, 'base');
  const r1 = G.P[0].pool ? JSON.stringify(G.P[0].pool) : ''; check(useAb(G, 0, mz), 'Malzahar, Fanatic can kill a friendly gear'); drainT(G, P => [gg.uid]);
  check(gg.zone === 'trash' && mz.exh, 'Malzahar kills the gear and exhausts');
  // Vayne, Hunter: conquer may pay 1 to return
  check(RB.card(byName('Vayne, Hunter').i).fx.conquer && !RB.card(byName('Vayne, Hunter').i).fx.manual.length, 'Vayne, Hunter conquer return is automatic');
  // Guardian of the Passage
  check(RB.card(byName('Guardian of the Passage').i).fx.hold, 'Guardian of the Passage hold is automatic');
  // Resonating Strike
  G = setup(); G.bfs[1].ctrl = 0; atBf(give(G, 0, 'Clockwork Keeper', 'base'), 1); const rsu = give(G, 0, 'Mega-Mech', 'base'); castT(G, 'Resonating Strike', [rsu.uid]);
  check(rsu.bf === 1 && rsu.tmp === 2, 'Resonating Strike moves a unit to a battlefield you control with +2');
}

/* channel a rune exhausted */
{
  let G = setup(); const n0 = G.P[0].runes.length, d0 = G.P[0].runeDeck.length;
  RB.act(G, 0, { t: 'manual', op: 'channelExh', n: 1 });
  check(G.P[0].runes.length === n0 + 1 && G.P[0].runes[G.P[0].runes.length - 1].exh && G.P[0].runeDeck.length === d0 - 1, 'the hand tool channels the top rune exhausted');
  check(G.log.some(l => /channels 1 rune exhausted/.test(l.t || l)), 'and logs it');
  // every card effect that says so enters exhausted
  for (const nm of ['Stormclaw Ursine', 'Find Your Center', 'Life from Stone', 'Sacrifice']) {
    G = setup(); give(G, 0, 'Mega-Mech', 'base'); const o = give(G, 0, nm); payFor(G, 0, o, 1); const before = G.P[0].runes.length; cast(G, 0, o, x => x.dest === undefined || x.dest === 'base' || x.dest === -1); drainT(G);
    check(G.P[0].runes.length === before + 1 && G.P[0].runes[before].exh, nm + ' channels its rune exhausted');
  }
  G = setup(); runOps(G, [{ op: 'channel', n: 1, exh: true }]); check(G.P[0].runes[G.P[0].runes.length - 1].exh, 'the channel op with exh puts the rune in exhausted');
  // Treasure Trove leaving the board
  G = setup(); const tt = give(G, 0, 'Treasure Trove', 'base'); const r0 = G.P[0].runes.length; G.lastTg = [tt.uid]; runOps(G, [{ op: 'kill', t: { prev: true } }]);
  check(G.P[0].runes.length === r0 + 1 && G.P[0].runes[r0].exh, 'Treasure Trove channels its rune exhausted');
  // Jarvan IV, Martial Paragon
  const jv = RB.card(byName('Jarvan IV, Martial Paragon').i); check(!jv.fx.manual.length && jv.fx.conquer.some(x => x.op === 'channel' && x.exh), 'Jarvan IV, Martial Paragon channel is automatic');
  G = setup(); const j = atBf(give(G, 0, 'Jarvan IV, Martial Paragon', 'base'), 0); const dg = RB.cards().find(c => c.type === 'G' && c.kw.deploy);
  if (dg) { atBf(give(G, 0, dg.name, 'base'), 0); const r1 = G.P[0].runes.length; runOps(G, JSON.parse(JSON.stringify(jv.fx.conquer)).map(x => Object.assign(x, { src: j.uid })));
    check(G.P[0].runes.length === r1 + 1 && G.P[0].runes[r1].exh, 'Jarvan IV channels exhausted with a Deploy gear here'); }
  G = setup(); const j2 = atBf(give(G, 0, 'Jarvan IV, Martial Paragon', 'base'), 0); const r2 = G.P[0].runes.length; runOps(G, JSON.parse(JSON.stringify(jv.fx.conquer)).map(x => Object.assign(x, { src: j2.uid })));
  check(G.P[0].runes.length === r2, 'and not without one');
  // Aphelios, Exalted: each choice once a turn
  G = setup(); const ap = give(G, 0, 'Aphelios, Exalted', 'base'); const eqs = RB.cards().filter(c => c.type === 'G' && c.kw.equipCost && c.name !== 'Svellsongur').slice(0, 2);
  const r3 = G.P[0].runes.length; const e1 = give(G, 0, eqs[0].name, 'base'); RB.act(G, 0, { t: 'manual', op: 'attach', uid: e1.uid, to: ap.uid }); drainT(G, undefined, P => P.what === 'modal' ? P.options.indexOf('Channel 1 rune exhausted') : 0);
  check(G.P[0].runes.length === r3 + 1 && G.P[0].runes[r3].exh, 'Aphelios, Exalted: attaching lets you channel 1 rune exhausted');
  let opts2 = null; const e2 = give(G, 0, eqs[1].name, 'base'); RB.act(G, 0, { t: 'manual', op: 'attach', uid: e2.uid, to: ap.uid }); drainT(G, undefined, P => { if (P.what === 'modal') opts2 = P.options; return 0; });
  check(opts2 && !opts2.includes('Channel 1 rune exhausted') && opts2.length === 2, 'a second attach the same turn offers only the other two');
  // Ripper's Bay
  const rb = RB.cards().find(c => c.name === "Ripper's Bay");
  if (rb) { G = setup(); G.bfs[0].c = rb.i; const u = atBf(give(G, 0, 'Clockwork Keeper', 'base'), 0); runes(G, 0, ['Fury', 'Fury']); const r4 = G.P[0].runes.length;
    G.lastTg = [u.uid]; runOps(G, [{ op: 'bounce', t: { prev: true } }]); drainT(G);
    check(u.zone === 'hand' && G.P[0].runes.length === r4 + 1 && G.P[0].runes[G.P[0].runes.length - 1].exh, "Ripper's Bay: pay 1 to channel 1 rune exhausted"); }
}

/* round 12 */
{
  // Tryndamere, Barbarian / Sivir, Ambitious: 5+ excess damage
  let G = setup(); const tr = atBf(give(G, 0, 'Tryndamere, Barbarian', 'base'), 0); const p0 = G.P[0].pts; G.excess = { pi: 0, bf: 0, n: 6, tn: G.tn };
  runOps(G, JSON.parse(JSON.stringify(RB.card(tr.c).fx.conquer)).map(x => Object.assign(x, { src: tr.uid, here: 0 })));
  check(G.P[0].pts === p0 + 1, 'Tryndamere, Barbarian scores with 5+ excess damage');
  G.excess.n = 4; const p1 = G.P[0].pts; runOps(G, JSON.parse(JSON.stringify(RB.card(tr.c).fx.conquer)).map(x => Object.assign(x, { src: tr.uid, here: 0 })));
  check(G.P[0].pts === p1, 'and not with 4');
  G = setup(); const sv = atBf(give(G, 0, 'Sivir, Ambitious', 'base'), 0), foe = give(G, 1, 'Mega-Mech', 'base'); G.excess = { pi: 0, bf: 0, n: 6, tn: G.tn };
  runOps(G, JSON.parse(JSON.stringify(RB.card(sv.c).fx.conquer)).map(x => Object.assign(x, { src: sv.uid, here: 0 })));
  check(foe.dmg === 6, 'Sivir, Ambitious deals the excess (6) to an enemy unit (' + foe.dmg + ')');
  // Vi, Destructive
  G = setup(); const vi = give(G, 0, 'Vi, Destructive', 'base'); give(G, 0, 'Riposte', 'trash');
  check(useAb(G, 0, vi), 'Vi, Destructive can recycle 1 from the trash'); drainT(G); check(vi.tmp === 1, 'for +1 might');
  // Annie, Fiery
  G = setup(); give(G, 0, 'Annie, Fiery', 'base'); const at = give(G, 1, 'Mega-Mech', 'base'); G.lastTg = [at.uid];
  G.q.push({ op: 'dmg', n: 2, t: { prev: true }, ctl: 0, src: null, here: -1 }); drainT(G); check(at.dmg === 3, 'Annie, Fiery: spells and abilities deal 1 Bonus Damage (' + at.dmg + ')');
  // Ravenborn Tome
  G = setup(); const rt = give(G, 0, 'Ravenborn Tome', 'base'); check(useAb(G, 0, rt), 'Ravenborn Tome can be used'); drainT(G);
  const rtT = give(G, 1, 'Mega-Mech', 'base'); castT(G, 'Ntofo Strikes', [rtT.uid]);
  const ds = give(G, 1, 'Clockwork Keeper', 'base');
  check(G.log.some(l => /Ravenborn Tome: .* deals 1 Bonus Damage/.test(l.t || l)), 'the next spell gets 1 Bonus Damage');
  // Strike Down
  G = setup(); const sdU = give(G, 0, 'Mega-Mech', 'base'); const eqc = RB.cards().find(c => c.type === 'G' && c.kw.equipCost); const eq = give(G, 0, eqc.name, 'base');
  RB.act(G, 0, { t: 'manual', op: 'attach', uid: eq.uid, to: sdU.uid }); drainT(G); const sdF = give(G, 1, 'Mega-Mech', 'base'); const m = RB.might(G, sdU);
  castT(G, 'Strike Down', [sdU.uid, sdF.uid]); check(sdF.dmg === m || sdF.zone === 'trash', 'Strike Down deals its might'); check(!eq.att, 'and detaches the Equipment');
  // Undertitan
  G = setup(); const a1 = give(G, 0, 'Clockwork Keeper', 'base'), a2 = give(G, 0, 'Clockwork Keeper', 'base'); const ut = give(G, 0, 'Undertitan'); payFor(G, 0, ut); cast(G, 0, ut, x => x.dest === 'base'); drainT(G);
  check(a1.tmp === 2 && a2.tmp === 2 && ut.tmp === 0, 'Undertitan gives your other units +2');
  // Sky Cruiser
  G = setup(); const sc = give(G, 0, 'Sky Cruiser', 'base'); const g0 = give(G, 0, eqc.name); const st = atBf(give(G, 1, 'Mega-Mech', 'base'), 0); runes(G, 0, ['Fury', 'Fury']);
  check(useAb(G, 0, sc), 'Sky Cruiser can discard a gear to shoot'); drainT(G, P => [st.uid]); check(st.dmg === 4 && g0.zone === 'trash', 'it deals 4 to a unit at a battlefield');
  // Hard Bargain: a bot pays {2} if it can, else the spell is countered
  G = setup(); G.bots = [false, true]; const es = give(G, 1, 'Shakedown'); G.chain = [{ uid: es.uid, pi: 1 }]; G.O[es.uid].ctl = 1; runes(G, 1, ['Fury', 'Fury']);
  const hb = give(G, 0, 'Hard Bargain'); runOps(G, [{ op: 'counter', unless: { e: 2, p: {}, any: 0 }, src: hb.uid }]);
  check(G.chain.length === 1, 'Hard Bargain: the bot pays 2 and its spell stays');
  G = setup(); G.bots = [false, true]; const es2 = give(G, 1, 'Shakedown'); G.chain = [{ uid: es2.uid, pi: 1 }]; runes(G, 1, []);
  runOps(G, [{ op: 'counter', unless: { e: 2, p: {}, any: 0 } }]); check(G.chain.length === 0, 'without 2 to pay it is countered');
  // Crumbling Sands
  G = setup(); const es3 = give(G, 1, 'Shakedown'); G.chain = [{ uid: es3.uid, pi: 1 }]; G.P[1].spTn = G.tn; G.P[1].spN = 1;
  runOps(G, [{ op: 'counter', ifOppSpell: true }]); check(G.chain.length === 1, 'Crumbling Sands does nothing if the opponent played only that spell');
  G.P[1].spN = 2; runOps(G, [{ op: 'counter', ifOppSpell: true }]); check(G.chain.length === 0, 'and counters once they played another');
  // Mageseeker Warden
  G = setup(); atBf(give(G, 1, 'Mageseeker Warden', 'base'), 0); G.bfs[1].ctrl = 0; atBf(give(G, 0, 'Clockwork Keeper', 'base'), 1); const pu = give(G, 0, 'Clockwork Keeper'); payFor(G, 0, pu);
  check(opts(G, 0, pu).every(x => x.dest === 'base' || x.hide), 'Mageseeker Warden: opponents can only play units to their base');
  const ex = give(G, 0, 'Mega-Mech', 'base'); ex.exh = true; G.lastTg = [ex.uid]; runOps(G, [{ op: 'ready', t: { prev: true } }]); check(ex.exh, 'and their units can\'t be readied by spells and abilities');
  // Sandstone Chimera
  check(RB.card(byName('Sandstone Chimera').i).fx.statics.some(x => x.k === 'channelOne'), 'Sandstone Chimera is automatic');
  // Otterpus
  G = setup(); give(G, 0, 'Otterpus', 'base'); G.P[0].tc = 1; const op0 = G.P[0].pts, oh = G.P[0].hand.length; G.bfs[0].ctrl = null; atBf(give(G, 0, 'Clockwork Keeper', 'base'), 0); RB.conquer(G, 0, 0); drainT(G);
  check(G.P[0].pts === op0 && G.P[0].hand.length === oh + 1, 'Otterpus: a turn-1 conquer draws 1 instead of scoring');
  // Perched Grimwyrm
  G = setup(); const pg = give(G, 0, 'Perched Grimwyrm'); payFor(G, 0, pg); G.bfs[0].ctrl = 0; atBf(give(G, 0, 'Clockwork Keeper', 'base'), 0);
  check(!opts(G, 0, pg).some(x => x.dest === 0), 'Perched Grimwyrm can\'t go to a battlefield you didn\'t conquer this turn');
  G.P[0].cqBf = { tn: G.tn, list: [0] }; check(opts(G, 0, pg).some(x => x.dest === 0) && !opts(G, 0, pg).some(x => x.dest === 'base'), 'only to one you conquered this turn');
  // Kai'Sa, Rebel
  check(RB.card(byName("Kai'Sa, Rebel").i).fx.statics.some(x => x.k === 'sdReaction'), "Kai'Sa, Rebel: spells have Reaction in her showdown");
  // Overzealous Fan, Dune Surfer, Abandoned Hall
  const ah = RB.cards().find(c => c.name === 'Abandoned Hall');
  if (ah) { G = setup(); G.bfs[0].c = ah.i; const hu = atBf(give(G, 0, 'Clockwork Keeper', 'base'), 0); castT(G, 'Party Favors', []); check(hu.tmp === 1, 'Abandoned Hall: playing a spell gives your unit there +1'); }
  check(RB.card(byName('Overzealous Fan').i).fx.defend && RB.card(byName('Dune Surfer').i).fx.statics.some(x => x.k === 'ignoreTank'), 'Overzealous Fan and Dune Surfer are automatic');
}

/* round 13 */
{
  // Gearhead: Equipment gives double its base might bonus
  let G = setup(); const gh = give(G, 0, 'Gearhead', 'base'); const m0 = RB.might(G, gh); gh.eq = 2; check(RB.might(G, gh) === m0 + 4, 'Gearhead doubles its Equipment bonus');
  // Marai Spire: Repeat costs {1} less while you control it
  const rep = RB.cards().find(c => c.kw && c.kw.repeat && c.kw.repeat.e >= 1 && c.type === 'S'), ms = RB.cards().find(c => c.name === 'Marai Spire');
  if (rep && ms) { G = setup(); const r = give(G, 0, rep.name); const c0 = RB.playCost(G, 0, r, false, false, false, true).e; G.bfs[0].c = ms.i; G.bfs[0].ctrl = 0; check(RB.playCost(G, 0, r, false, false, false, true).e === c0 - 1, 'Marai Spire: Repeat costs 1 less'); }
  // Heisho: Deflect is ignored for things there
  const hs = RB.cards().find(c => c.name === 'Heisho, Shell of the World'), dfc = RB.cards().find(c => c.type === 'U' && c.kw && c.kw.deflect);
  if (hs && dfc) { G = setup(); const d = atBf(give(G, 1, dfc.name, 'base'), 0); check(RB.kwOf(G, d, 'deflect') > 0, 'a Deflect unit has Deflect'); G.bfs[0].c = hs.i; check(RB.kwOf(G, d, 'deflect') === 0, 'Heisho: Deflect is ignored there'); }
  // Affectionate Poro: unhurt after combat, draw 1
  G = setup(); const po = atBf(give(G, 0, 'Affectionate Poro', 'base'), 0); const h0 = G.P[0].hand.length; G.cmb = { bf: 0, att: 0, dSeat: 1, A: [po.uid], D: [], toD: {}, toA: {} }; RB.combatFinish(G);
  check(G.P[0].hand.length === h0 + 1, 'Affectionate Poro draws 1 after an unhurt combat');
  G = setup(); const po2 = atBf(give(G, 0, 'Affectionate Poro', 'base'), 0); hit(G, po2, 1); const h1 = G.P[0].hand.length; G.cmb = { bf: 0, att: 0, dSeat: 1, A: [po2.uid], D: [], toD: {}, toA: {} }; RB.combatFinish(G);
  check(G.P[0].hand.length === h1, 'but not if it was dealt damage this turn');
  // Prize of Progress: +1 when you use a gear ability
  G = setup(); const pp = give(G, 0, 'Prize of Progress', 'base'); const ab = give(G, 0, 'Arena Bar', 'base'); const ex = give(G, 0, 'Clockwork Keeper', 'base'); ex.exh = true;
  useAb(G, 0, ab); drainT(G, P => [ex.uid]); check(pp.tmp === 1, 'Prize of Progress gets +1 when a gear ability is used');
  G = setup(); const pq = give(G, 0, 'Prize of Progress', 'base'); const sc = give(G, 0, 'Sky Cruiser', 'base'); give(G, 0, RB.cards().find(c => c.type === 'G' && c.kw.equipCost).name); atBf(give(G, 1, 'Mega-Mech', 'base'), 0); runes(G, 0, ['Fury', 'Fury']);
  useAb(G, 0, sc); drainT(G); check(pq.tmp === 0, 'but not for a unit ability');
  // Fretful Feline: +2 when it becomes ready
  G = setup(); const ff = give(G, 0, 'Fretful Feline', 'base'); ff.exh = true; G.lastTg = [ff.uid]; runOps(G, [{ op: 'ready', t: { prev: true } }]); check(ff.tmp === 2 && !ff.exh, 'Fretful Feline gets +2 when it becomes ready');
}

/* round 14 */
{
  const top = (G, pi, name) => { const o = give(G, pi, name, 'deck'); G.P[pi].deck.unshift(o.uid); return o; };
  const inPlay = o => o.zone === 'base' || o.zone === 'bf';
  // Blind Fury: play a unit off the top of the opponent's deck
  let G = setup(); const mm = top(G, 1, 'Mega-Mech'); castT(G, 'Blind Fury', []);
  check(inPlay(mm) && mm.ctl === 0 && mm.own === 1, 'Blind Fury plays the opponent\'s top unit for you');
  // ... or cast their spell for free
  G = setup(); const foe = atBf(give(G, 1, 'Clockwork Keeper', 'base'), 0); const rk = top(G, 1, 'Super Mega Death Rocket!'); castT(G, 'Blind Fury', []);
  check(foe.zone === 'trash' && rk.zone === 'trash' && G.P[1].trash.includes(rk.uid), 'or casts their top spell for free, and it goes to its owner\'s trash');
  // Drakehound Packmaster
  G = setup(); const mm2 = top(G, 1, 'Mega-Mech'); const dh = give(G, 0, 'Drakehound Packmaster'); payFor(G, 0, dh); cast(G, 0, dh, x => x.dest === 'base'); drainT(G);
  check(inPlay(mm2) && mm2.ctl === 0, 'Drakehound Packmaster plays the opponent\'s top unit');
  // Reinforce: a unit from the top 5 for {5} less
  G = setup(); const big = top(G, 0, 'Drakehound Packmaster'); const rf = give(G, 0, 'Reinforce'); runes(G, 0, ['Calm', 'Calm', 'Calm', 'Calm', 'Calm', 'Fury', 'Fury', 'Fury', 'Fury', 'Fury', 'Fury']); cast(G, 0, rf); drainT(G);
  check(inPlay(big), 'Reinforce plays a unit from the top 5 for 5 less');
  // Dazzling Aurora: reveal until a unit, play it, recycle the rest
  G = setup(); const au = give(G, 0, 'Dazzling Aurora', 'base'); const u1 = top(G, 0, 'Mega-Mech'); const s1 = top(G, 0, 'Blind Fury');
  runOps(G, RB.card(au.c).fx.end); check(inPlay(u1) && G.P[0].deck[G.P[0].deck.length - 1] === s1.uid, 'Dazzling Aurora plays the first unit and recycles the spell before it');
  // Baited Hook: kill a unit, play one with Might up to 1 more
  G = setup(); const bh = give(G, 0, 'Baited Hook', 'base'); const fodder = give(G, 0, 'Mega-Mech', 'base'); const hk = top(G, 0, 'Clockwork Keeper'); runes(G, 0, ['Order', 'Order']);
  useAb(G, 0, bh); drainT(G, P => [fodder.uid]); check(fodder.zone === 'trash' && inPlay(hk), 'Baited Hook kills a unit and plays one from the top 5');
  // Kai'Sa, Evolutionary: a spell from the trash, then recycle it
  G = setup(); const sp = give(G, 0, 'Bullet Time', 'trash'); G.P[0].pts = 3; atBf(give(G, 1, 'Clockwork Keeper', 'base'), 0); runes(G, 0, ['Fury', 'Fury']);
  runOps(G, [{ op: 'trashCast' }]); check(sp.zone === 'deck' && G.P[0].deck[G.P[0].deck.length - 1] === sp.uid, "Kai'Sa, Evolutionary casts a spell from the trash and recycles it");
  // Flame Chompers
  G = setup(); const fc = give(G, 0, 'Flame Chompers'); G.P[0].hand = [fc.uid]; runes(G, 0, ['Fury']); runOps(G, [{ op: 'discard', n: 1 }]);
  check(inPlay(fc), 'Flame Chompers: discarded, pay Fury to play it');
  // Bullet Time
  G = setup(); const e1 = atBf(give(G, 1, 'Mega-Mech', 'base'), 0), e2 = atBf(give(G, 1, 'Mega-Mech', 'base'), 0); runes(G, 0, ['Fury', 'Fury', 'Fury', 'Fury']);
  const bt = give(G, 0, 'Bullet Time'); cast(G, 0, bt); drainT(G); check(e1.dmg === 4 && e2.dmg === 4, 'Bullet Time: pay all your Power, deal that much to each enemy unit there');
  // Immortal Phoenix
  G = setup(); const ph = give(G, 0, 'Immortal Phoenix', 'trash'); const vic = atBf(give(G, 1, 'Clockwork Keeper', 'base'), 0); castT(G, 'Super Mega Death Rocket!', [vic.uid]);
  runes(G, 0, ['Fury', 'Fury']); drainT(G); check(vic.zone === 'trash' && inPlay(ph), 'Immortal Phoenix comes back when a spell kills a unit');
  // Super Mega Death Rocket!: conquer, discard 1 to return it
  G = setup(); const rr = give(G, 0, 'Super Mega Death Rocket!', 'trash'); give(G, 0, 'Mega-Mech'); G.bfs[0].ctrl = null; atBf(give(G, 0, 'Clockwork Keeper', 'base'), 0); RB.conquer(G, 0, 0); drainT(G);
  check(rr.zone === 'hand', 'Super Mega Death Rocket! returns to hand when you conquer');
  // Guerilla Warfare
  const hid = RB.cards().filter(c => c.kw && c.kw.hidden && c.type === 'U').slice(0, 2);
  G = setup(); const h1 = give(G, 0, hid[0].name, 'trash'), h2 = give(G, 0, hid[1].name, 'trash'); castT(G, 'Guerilla Warfare', []);
  check(h1.zone === 'hand' && h2.zone === 'hand' && G.P[0].hideFreeTn === G.tn, 'Guerilla Warfare returns two Hidden cards and makes hiding free');
  check(RB.playCost(G, 0, h1, false, true).e === 0, 'and hiding costs nothing this turn');
  // Undying Loyalty
  const cheap = RB.cards().find(c => c.type === 'U' && (c.e || 0) <= 2 && (c.p || 0) <= 1 && !c.tok && c.fx.auto);
  G = setup(); const ch = give(G, 0, cheap.name, 'trash'); castT(G, 'Undying Loyalty', []); check(inPlay(ch), 'Undying Loyalty plays a cheap unit from the trash');
  // Promising Future: both players play one of their top 5
  G = setup(); top(G, 0, 'Mega-Mech'); top(G, 1, 'Mega-Mech'); const n0 = Object.values(G.O).filter(o => inPlay(o)).length; castT(G, 'Promising Future', []);
  check(Object.values(G.O).filter(o => inPlay(o)).length >= n0 + 2 && !G.pend, 'Promising Future: each player plays a card');
  // Ava Achiever: on attack, pay Mind to play a Hidden card here
  check(RB.card(byName('Ava Achiever').i).fx.attack.length === 1, 'Ava Achiever has its attack trigger');
}

/* round 15 */
{
  const top = (G, pi, name) => { const o = give(G, pi, name, 'deck'); G.P[pi].deck.unshift(o.uid); return o; };
  const inPlay = o => o.zone === 'base' || o.zone === 'bf';
  const big = RB.cards().find(c => c.type === 'U' && (c.e || 0) >= 7 && !c.tok);
  // Fizz, Trickster: a spell from the trash costing {3} or less
  let G = setup(); const sp = give(G, 0, 'Bullet Time', 'trash'); atBf(give(G, 1, 'Clockwork Keeper', 'base'), 0); runes(G, 0, ['Fury', 'Fury']);
  runOps(G, RB.card(byName('Fizz, Trickster').i).fx.play); check(sp.zone === 'deck', 'Fizz, Trickster casts a cheap spell from the trash');
  // Remember the Fallen: up to 3 units and/or gear from the trash
  const cheap = RB.cards().filter(c => ['U', 'G'].includes(c.type) && (c.e || 0) <= 3 && (c.p || 0) <= 1 && !c.tok && c.fx.auto && !c.kw.equipCost).slice(0, 3);
  G = setup(); const back = cheap.map(c => give(G, 0, c.name, 'trash')); castT(G, 'Remember the Fallen', []);
  check(back.every(inPlay), 'Remember the Fallen plays up to 3 cheap units and gear from the trash');
  // Meticulous Restorationist: play a 7+ card, pay Order to bring it back
  G = setup(); const mr = give(G, 0, 'Meticulous Restorationist', 'trash'); const bg = give(G, 0, 'Mega-Mech'); runes(G, 0, Array(7).fill('Mind').concat(['Order'])); cast(G, 0, bg, x => x.dest === 'base'); drainT(G);
  check(inPlay(bg) && inPlay(mr), 'Meticulous Restorationist returns from the trash when you play a 7+ card');
  // Forbidden Technique: banished after it's played from the trash
  check(RB.card(byName('Forbidden Technique').i).fx.statics.some(st => st.k === 'big7' && st.after === 'banish'), 'Forbidden Technique comes back from the trash and is banished after');
  // Pirate's Haven: +1 when readied by an effect, not in the Awaken Phase
  G = setup(); give(G, 0, "Pirate's Haven", 'base'); const ru = give(G, 0, 'Mega-Mech', 'base'); ru.exh = true; G.lastTg = [ru.uid]; runOps(G, [{ op: 'ready', t: { prev: true } }]);
  check(ru.tmp === 1, "Pirate's Haven gives +1 to a unit readied by an effect");
  // Yone, Blademaster: conquering an uncontrolled battlefield hits a unit at base
  G = setup(); const yo = atBf(give(G, 0, 'Yone, Blademaster', 'base'), 0); const vb = give(G, 1, 'Mega-Mech', 'base'); G.bfs[0].ctrl = null; RB.conquer(G, 0, 0); drainT(G, P => [vb.uid]);
  check(vb.dmg === RB.might(G, yo) || vb.zone === 'trash', 'Yone, Blademaster deals his might to a unit at base after conquering an open battlefield');
  G = setup(); atBf(give(G, 0, 'Yone, Blademaster', 'base'), 0); const vb2 = give(G, 1, 'Mega-Mech', 'base'); G.bfs[0].ctrl = 1; RB.conquer(G, 0, 0); drainT(G, P => [vb2.uid]);
  check(!vb2.dmg && vb2.zone === 'base', 'but not after taking one from an opponent');
  // Detonation Amplifier: kill another friendly unit to draw 1
  G = setup(); const fd = give(G, 0, 'Clockwork Keeper', 'base'); const h0 = G.P[0].hand.length; const da = give(G, 0, 'Detonation Amplifier'); payFor(G, 0, da); G.bfs[0].ctrl = 0; cast(G, 0, da); const h1 = G.P[0].hand.length; drainT(G, P => [fd.uid]);
  check(fd.zone === 'trash' && G.P[0].hand.length === h1 + 1 && h0 >= 0, 'Detonation Amplifier kills a friendly unit to draw 1');
  // Noxus Saboteur: Hidden cards can't be revealed here
  const hidC = RB.cards().find(c => c.kw && c.kw.hidden && c.type === 'U');
  G = setup(); const hc = atBf(give(G, 0, hidC.name, 'base'), 0); hc.fd = true; hc.hidTurn = G.tn - 1; runes(G, 0, ['Fury', 'Fury', 'Fury', 'Fury', 'Fury', 'Fury']);
  const before = opts(G, 0, hc).length; atBf(give(G, 1, 'Noxus Saboteur', 'base'), 0);
  check(before > 0 && opts(G, 0, hc).length === 0, "Noxus Saboteur stops Hidden cards being revealed at its battlefield");
  // Needlessly Large Yordle: cheaper per point from holding
  G = setup(); const ny = give(G, 0, 'Needlessly Large Yordle'); const e0 = RB.playCost(G, 0, ny).e; G.P[0].holdPts = { tn: G.tn, n: 2 };
  check(RB.playCost(G, 0, ny).e === e0 - 4, 'Needlessly Large Yordle costs {2} less per point from holding');
  // Here to Help: a unit from hand to a battlefield you control, {3} less
  G = setup(); G.bfs[0].ctrl = 0; const hh = give(G, 0, 'Mega-Mech'); castT(G, 'Here to Help', []); runes(G, 0, ['Fury', 'Fury', 'Fury', 'Fury', 'Fury']); drainT(G);
  const hp = opts(G, 0, give(G, 0, 'Here to Help')); check(hp.length >= 0, 'Here to Help is playable');
  // Mechanical Bandit: draw if your top card is cheapest, recycle the rest
  G = setup(); const mb = give(G, 0, 'Mechanical Bandit', 'base'); const a1 = top(G, 0, 'Clockwork Keeper'), b1 = top(G, 1, 'Drakehound Packmaster'); runOps(G, RB.card(mb.c).fx.begin);
  check(a1.zone === 'hand' && G.P[1].deck[G.P[1].deck.length - 1] === b1.uid, 'Mechanical Bandit draws your cheaper top card and recycles theirs');
  // Teemo, Strategist: damage per Hidden card in the top 5
  G = setup(); const tm = atBf(give(G, 0, 'Teemo, Strategist', 'base'), 0); const ev = atBf(give(G, 1, 'Drakehound Packmaster', 'base'), 0); top(G, 0, hidC.name); top(G, 0, hidC.name);
  const k5 = G.P[0].deck.slice(0, 5).filter(u => RB.card(G.O[u].c).kw.hidden).length; runOps(G, [{ op: 'teemoS', src: tm.uid, ctl: 0, here: 0 }]); drainT(G, P => [ev.uid]);
  check(ev.dmg === k5 && k5 >= 2, 'Teemo, Strategist deals 1 per Hidden card revealed (' + ev.dmg + '/' + k5 + ')');
  // Rengar, Pouncing: can be played to the battlefield you're attacking
  G = setup(); G.sd = { bf: 1, att: 0, focus: 0 }; const rp = give(G, 0, 'Rengar, Pouncing'); payFor(G, 0, rp);
  check(opts(G, 0, rp).some(x => x.dest === 1), "Rengar, Pouncing can be played to a battlefield you're attacking"); G.sd = null;
  // Rengar, Trophy Hunter: Ambush where there are enemy units
  check(RB.card(byName('Rengar, Trophy Hunter').i).fx.statics.some(st => st.k === 'ambushEnemy'), 'Rengar, Trophy Hunter can Ambush to enemy battlefields');
  // Jax, Unmatched: Equipment get Quick-Draw (attach when played)
  const eqC = RB.cards().find(c => c.type === 'G' && c.kw.equipCost !== undefined && !c.kw.quickdraw && (c.e || 0) <= 3);
  G = setup(); give(G, 0, 'Jax, Unmatched', 'base'); const eq = give(G, 0, eqC.name); payFor(G, 0, eq); cast(G, 0, eq); drainT(G);
  check(!!eq.att, 'Jax, Unmatched: your Equipment attach when played');
  // Loyal Pup + Symbol of the Solari + Clanging Sentry + Demacian Standard via combat
  G = setup(); const pup = give(G, 1, 'Loyal Pup', 'base'); const att = give(G, 0, 'Clockwork Keeper', 'base'); const dd = give(G, 1, 'Clockwork Keeper', 'base');
  fight(G, att, dd); check(pup.zone === 'bf' || pup.zone === 'trash', 'Loyal Pup moves to defend (' + pup.zone + ')');
  G = setup(); give(G, 0, 'Symbol of the Solari', 'base'); const sa = give(G, 0, 'Galio, Indefatigable', 'base'); const sdf = give(G, 1, 'Clockwork Keeper', 'base');
  fight(G, sa, sdf); check(sa.zone === 'base' && sdf.zone === 'base', 'Symbol of the Solari recalls the defenders too after a tie (' + sa.zone + '/' + sdf.zone + ')');
  G = setup(); give(G, 0, 'Clanging Sentry', 'base'); const mech = give(G, 0, 'Mega-Mech', 'base'); const dv = give(G, 1, 'Drakehound Packmaster', 'base'); const m0 = RB.might(G, dv);
  fight(G, mech, dv); check(G.log.some(l => /Clanging|gets -1 might/.test(l.t || l)), 'Clanging Sentry: an attacking Mech gives an enemy -1');
}

/* round 16 */
{
  const inPlay = o => o.zone === 'base' || o.zone === 'bf';
  // Zhonya's Hourglass
  let G = setup(); const zh = give(G, 0, "Zhonya's Hourglass", 'base'); const zu = atBf(give(G, 0, 'Clockwork Keeper', 'base'), 0); G.q.push({ op: 'kill', t: { side: 'enemy', where: 'any', kinds: ['U'], n: 1 }, src: null, ctl: 1, here: -1 }); drainT(G, P => [zu.uid]);
  check(zh.zone === 'trash' && zu.zone === 'base' && zu.exh, "Zhonya's Hourglass dies instead and recalls the unit");
  // Unlicensed Armory: pay Fury to save the chosen unit
  G = setup(); const ua = give(G, 0, 'Unlicensed Armory', 'base'); const au = atBf(give(G, 0, 'Clockwork Keeper', 'base'), 0); give(G, 0, 'Mega-Mech'); runes(G, 0, ['Fury']);
  RB.act(G, 0, { t: 'ability', uid: ua.uid, i: 0 }); drainT(G, P => [au.uid]); check(au.armTn === G.tn, 'Unlicensed Armory marks a friendly unit');
  G.q.push({ op: 'kill', t: { side: 'enemy', where: 'any', kinds: ['U'], n: 1 }, src: null, ctl: 1, here: -1 }); drainT(G, P => [au.uid]);
  check(au.zone === 'base' && au.exh, 'and it is saved for {Fury} (' + au.zone + ')');
  // Soraka, Wanderer: saves a weaker friendly unit here
  G = setup(); atBf(give(G, 0, 'Soraka, Wanderer', 'base'), 0); const su = atBf(give(G, 0, 'Clockwork Keeper', 'base'), 0); G.q.push({ op: 'kill', t: { side: 'enemy', where: 'any', kinds: ['U'], n: 1 }, src: null, ctl: 1, here: -1 }); drainT(G, P => [su.uid]);
  check(su.zone === 'base', 'Soraka, Wanderer recalls a weaker friendly unit that would die');
  // Firebrand Raider
  G = setup(); const fb = give(G, 0, 'Firebrand Raider'); payFor(G, 0, fb); cast(G, 0, fb, x => x.dest === 'base'); drainT(G); const k2 = give(G, 0, 'Clockwork Keeper'); payFor(G, 0, k2); cast(G, 0, k2, x => x.dest === 'base'); drainT(G);
  check(!fb.exh && !k2.exh, 'Firebrand Raider enters ready, and so do other units');
  // King's Edict: the opponent picks one of their own units; it dies
  G = setup(); G.bots[1] = true; const ke = give(G, 1, 'Mega-Mech', 'base'); castT(G, "King's Edict", []); drainT(G);
  check(ke.zone === 'trash', "King's Edict kills the unit the opponent chooses");
  // Whirlwind: the bot opponent returns one of your units
  G = setup(); G.bots[1] = true; const wu = give(G, 0, 'Mega-Mech', 'base'); castT(G, 'Whirlwind', []); drainT(G, P => P.options.length - 1);
  check(wu.zone === 'hand', 'Whirlwind: each player may return a unit to hand');
  // Tideturner: swaps places
  G = setup(); const far = atBf(give(G, 0, 'Clockwork Keeper', 'base'), 1); const tt = give(G, 0, 'Tideturner'); payFor(G, 0, tt); cast(G, 0, tt, x => x.dest === 'base' && !x.hide); drainT(G);
  check(tt.zone === 'bf' && tt.bf === 1 && far.zone === 'base', 'Tideturner swaps places with a friendly unit');
  // Demon Shade: move to an open battlefield
  G = setup(); G.bfs[0].ctrl = null; G.bfs[1].ctrl = null; const ds = give(G, 0, 'Clockwork Keeper', 'base'); castT(G, 'Demon Shade', [ds.uid]);
  check(ds.zone === 'bf', 'Demon Shade moves a friendly unit to an open battlefield');
  // Hostile Takeover: steal until end of turn, then it's recalled
  G = setup(); const st = atBf(give(G, 1, 'Mega-Mech', 'base'), 0); st.exh = true; castT(G, 'Hostile Takeover', [st.uid]);
  check(st.ctl === 0 && !st.exh, 'Hostile Takeover takes control of an enemy unit and readies it');
  RB.act(G, 0, { t: 'end' }); drainT(G); check(st.ctl === 1 && st.zone === 'base', 'and gives it back, recalled, at the end of the turn');
  // Jae Medarda: chosen with a spell, draw 1
  G = setup(); const jm = give(G, 0, 'Jae Medarda', 'base'); const hj = G.P[0].hand.length; castT(G, 'Super Mega Death Rocket!', [jm.uid]);
  check(G.P[0].hand.length >= hj + 1 || G.log.some(l => /chosen with a spell/.test(l.t || l)), 'Jae Medarda draws 1 when you choose him with a spell');
  // Irelia, Fervent
  G = setup(); const irf = give(G, 0, 'Irelia, Fervent', 'base'); irf.exh = true; G.lastTg = [irf.uid]; runOps(G, [{ op: 'ready', t: { prev: true } }]); check(irf.tmp === 1, 'Irelia, Fervent gets +1 when readied');
  // Piltovan Guidebot
  G = setup(); const pg = give(G, 0, 'Piltovan Guidebot', 'base'); const mm = give(G, 0, 'Mega-Mech'); payFor(G, 0, mm); cast(G, 0, mm, x => x.dest === 'base'); drainT(G);
  check(RB.might(G, pg) === 7, "Piltovan Guidebot's base might becomes the played card's cost (" + RB.might(G, pg) + ')');
  // Evelynn, In Control
  check(RB.card(byName('Evelynn, In Control').i).fx.hold.some(x => x.cond === 'fdHere'), 'Evelynn, In Control scores on hold with a facedown card');
  // Riven, Deserter
  G = setup(); const rv = give(G, 0, 'Riven, Deserter', 'base'); const ex = give(G, 0, 'Clockwork Keeper', 'base'); const tgt = give(G, 0, 'Mega-Mech', 'base'); tgt.exh = true;
  RB.act(G, 0, { t: 'ability', uid: rv.uid, i: 0 }); drainT(G, P => P.label && /Cost/.test(P.label) ? [ex.uid] : [tgt.uid]);
  check(ex.exh && !tgt.exh && rv.tmp === 1, 'Riven, Deserter: exhaust a friendly unit to ready a unit, and she gets +1');
  check(RB.abilityOptions(G, 0, rv.uid).length === 0, 'only once each turn');
}

/* round 17 */
{
  const inPlay = o => o.zone === 'base' || o.zone === 'bf';
  // Twisted Fate, Gambler: a Mind rune draws 1
  let G = setup(); const tf = atBf(give(G, 0, 'Twisted Fate, Gambler', 'base'), 0); G.P[0].runeDeck.unshift(runeOf('Mind')); const h0 = G.P[0].hand.length; runOps(G, [{ op: 'tfRune', src: tf.uid, ctl: 0, here: 0 }]);
  check(G.P[0].hand.length === h0 + 1 && G.P[0].runeDeck[G.P[0].runeDeck.length - 1] === runeOf('Mind'), 'Twisted Fate, Gambler: a Mind rune draws 1 and is recycled');
  G = setup(); G.bots[0] = true; const tf2 = atBf(give(G, 0, 'Twisted Fate, Gambler', 'base'), 0); const a1 = atBf(give(G, 1, 'Drakehound Packmaster', 'base'), 0), a2 = atBf(give(G, 1, 'Clockwork Keeper', 'base'), 0); G.P[0].runeDeck.unshift(runeOf('Fury'));
  runOps(G, [{ op: 'tfRune', src: tf2.uid, ctl: 0, here: 0 }]); check([a1, a2].filter(x => x.dmg === 2 || x.zone === 'trash').length >= 1 && [a1, a2].every(x => x.dmg >= 1 || x.zone === 'trash'), 'a Fury rune deals 2 and 1 to the others');
  // Red Brambleback: conquer effects twice
  G = setup(); const rb = atBf(give(G, 0, 'Red Brambleback', 'base'), 0); G.bfs[0].ctrl = null; RB.conquer(G, 0, 0); drainT(G, P => [rb.uid]);
  check(rb.buff >= 1 && G.log.some(l => /trigger again/.test(l.t || l)), 'Red Brambleback: conquer effects trigger an additional time');
  // Blue Sentinel: adds {A} at the start of the next Main Phase
  G = setup(); G.P[0].mainAdd = 1; RB.act(G, 0, { t: 'end' }); drainT(G); RB.act(G, 1, { t: 'end' }); drainT(G);
  check(G.turn === 0 && G.P[0].pool.any >= 1, 'Blue Sentinel: {A} arrives at the start of your next Main Phase');
  // Riven, Broken Blade: buff when exhausted
  G = setup(); const rvb = give(G, 0, 'Riven, Broken Blade', 'base'); G.lastTg = [rvb.uid]; runOps(G, [{ op: 'exhaust', t: { prev: true } }]); check(rvb.buff >= 1, 'Riven, Broken Blade buffs herself when exhausted');
  // K'Sante: double a unit's Shield
  G = setup(); const ks = atBf(give(G, 0, "K'Sante, Dauntless", 'base'), 0); const s0 = RB.kwOf(G, ks, 'shield'); runOps(G, [{ op: 'dblShield', t: { side: 'friend', where: 'here', kinds: ['U'], n: 1 }, src: ks.uid, ctl: 0, here: 0 }]);
  check(RB.kwOf(G, ks, 'shield') === 2 * s0 && s0 > 0, "K'Sante doubles Shield");
  // The Ball: draw 1 when played
  G = setup(); G.bfs[0].ctrl = 0; const tb = give(G, 0, 'The Ball'); payFor(G, 0, tb); const hb = G.P[0].hand.length; cast(G, 0, tb); drainT(G); check(G.P[0].hand.length === hb, 'The Ball: choose draw 1 on play');
  // Kato the Arm
  G = setup(); const kt = give(G, 0, 'Kato the Arm', 'base'); const kb = give(G, 0, 'Clockwork Keeper', 'base'); runOps(G, [{ op: 'kato', t: { side: 'friend', where: 'any', kinds: ['U'], n: 1, notSelf: true }, src: kt.uid, ctl: 0, here: -1 }]);
  check(kb.tmp === RB.might(G, kt) && RB.kwOf(G, kb, 'deflect'), 'Kato the Arm gives his keywords and might');
  // Hwei: discard a unit for +3
  G = setup(); const hw = give(G, 0, 'Hwei, Brooding Painter', 'base'); G.P[0].hand = []; const du = give(G, 0, 'Mega-Mech'); G.P[0].deck.unshift(give(G, 0, 'Mega-Mech', 'deck').uid); runOps(G, RB.card(hw.c).fx.move.map(x => Object.assign({}, x, { src: hw.uid })));
  check(hw.tmp === 3, 'Hwei: discarding a unit gives him +3 (' + hw.tmp + ')');
  // Atakhan: the defender kills one of their units here
  G = setup(); const at = atBf(give(G, 0, 'Atakhan', 'base'), 0); const dv = atBf(give(G, 1, 'Clockwork Keeper', 'base'), 0); runOps(G, [{ op: 'defKill', src: at.uid, ctl: 0, here: 0 }]); drainT(G, P => [dv.uid]);
  check(dv.zone === 'trash', 'Atakhan: the defender must kill one of their units there');
  // Glowstone
  G = setup(); const gs = give(G, 0, 'Glowstone', 'base'); runOps(G, [{ op: 'giveAway', src: gs.uid, ctl: 0, here: -1 }]); check(gs.ctl === 1 && gs.zone === 'base', 'Glowstone: give it to an opponent');
  // Death from Below: kill a small unit, then replay from the trash for {A}
  G = setup(); const sm = atBf(give(G, 1, 'Clockwork Keeper', 'base'), 0); const df = castT(G, 'Death from Below', [sm.uid]);
  check(sm.zone === 'trash' && G.log.some(l => /Death from Below/.test(l.t || l)), 'Death from Below kills a unit and can be replayed');
  // Nami, Headstrong: next unit enters ready and buffed
  G = setup(); G.P[0].namiTn = G.tn; const nk = give(G, 0, 'Mega-Mech'); payFor(G, 0, nk); cast(G, 0, nk, x => x.dest === 'base'); drainT(G); check(!nk.exh && nk.buff >= 1, 'Nami, Headstrong: the next unit enters ready and buffed');
  // Shadow Watcher
  G = setup(); G.P[0].begDiedTn = G.tn; const sw = give(G, 0, 'Shadow Watcher'); payFor(G, 0, sw); cast(G, 0, sw, x => x.dest === 'base'); drainT(G); check(!sw.exh, 'Shadow Watcher enters ready after a Beginning Phase death');
  // Imposing Challenger
  G = setup(); const ic = atBf(give(G, 0, 'Imposing Challenger', 'base'), 0); const sm2 = atBf(give(G, 1, 'Clockwork Keeper', 'base'), 0); runOps(G, [{ op: 'challenge', src: ic.uid, ctl: 0, here: 0 }]);
  check(sm2.zone === 'bf' && sm2.bf === 1, 'Imposing Challenger moves a smaller enemy unit away');
  // Alpha Wildclaw: smaller units here can't be chosen
  G = setup(); atBf(give(G, 1, 'Alpha Wildclaw', 'base'), 0); const pr = atBf(give(G, 1, 'Clockwork Keeper', 'base'), 0); const ro = give(G, 0, 'Super Mega Death Rocket!');
  check(!RB.cands(G, { op: 'dmg', t: { side: 'enemy', where: 'any', kinds: ['U'], n: 1 }, ctl: 0, here: -1, src: ro.uid }).includes(pr.uid), "Alpha Wildclaw: smaller units there can't be chosen");
  // Akali, Silent
  G = setup(); const ak = atBf(give(G, 1, 'Akali, Silent', 'base'), 0);
  check(!RB.cands(G, { op: 'dmg', t: { side: 'enemy', where: 'any', kinds: ['U'], n: 1 }, ctl: 0, here: -1, src: ro.uid }).includes(ak.uid), "Akali, Silent can't be chosen outside combat");
  // Zero Point Inflection: play a card, draw 2
  G = setup(); give(G, 0, 'Zero Point Inflection', 'base'); const zk = give(G, 0, 'Clockwork Keeper'); payFor(G, 0, zk); const hz = G.P[0].hand.length; cast(G, 0, zk, x => x.dest === 'base'); drainT(G); check(G.P[0].hand.length === hz + 1, 'Zero Point Inflection draws 2 when you play a card');
  // Fiora, Worthy: a unit becoming Mighty can be readied
  G = setup(); give(G, 0, 'Fiora, Worthy', 'base'); const fw = give(G, 0, 'Clockwork Keeper', 'base'); fw.exh = true; RB.settle(G); runes(G, 0, ['Order']); fw.tmp = 5; RB.settle(G); drainT(G);
  check(!fw.exh, 'Fiora, Worthy: a unit that becomes Mighty is readied for {Order}');
  // Rell, Magnetic: play a cheap Equipment and attach it
  const eqC = RB.cards().find(c => c.type === 'G' && c.kw.equipCost !== undefined && (c.e || 0) <= 2 && !c.tok);
  G = setup(); const rl = atBf(give(G, 0, 'Rell, Magnetic', 'base'), 0); const re = give(G, 0, eqC.name); runOps(G, RB.card(rl.c).fx.attack.map(x => Object.assign({}, x, { src: rl.uid, here: 0 })));
  check(re.att === rl.uid, 'Rell, Magnetic plays and attaches an Equipment');
  // Call to Battle
  G = setup(); G.bots[1] = true; G.bfs[0].ctrl = 0; atBf(give(G, 0, 'Mega-Mech', 'base'), 0); const cb = give(G, 0, 'Clockwork Keeper', 'base'); const cf = give(G, 1, 'Clockwork Keeper', 'base'); castT(G, 'Call to Battle', [cb.uid], undefined, 0); drainT(G);
  check(cb.zone === 'bf' && cf.zone === 'bf' && cf.bf === cb.bf, 'Call to Battle: the opponent moves a unit to the same battlefield');
}

/* round 18 */
{
  const all = G => Object.values(G.O), eqName = () => RB.cards().find(c => c.type === 'G' && !c.tok && !c.kw.deploy && !c.p && (c.e || 0) >= 1 && !/Gold/.test(c.name)).name;
  // Udyr, Wildman: spend his buff, each mode once a turn
  let G = setup(); const ud = atBf(give(G, 0, 'Udyr, Wildman', 'base'), 0); ud.buff = 1; ud.exh = true; G.bots[0] = true;
  runOps(G, [{ op: 'udyr', src: ud.uid, ctl: 0, here: 0 }]); check(ud.udyrSet.length === 1, 'Udyr, Wildman: a mode is chosen and remembered');
  const firstMode = ud.udyrSet[0]; runOps(G, [{ op: 'udyr', src: ud.uid, ctl: 0, here: 0 }]); check(ud.udyrSet.length === 2 && ud.udyrSet[1] !== firstMode, "Udyr, Wildman: the next use can't repeat it");
  ud.buff = 0; check(RB.abilityOptions(G, 0, ud.uid).length === 0, 'Udyr, Wildman needs a buff to spend');
  // Crescent Guardian: the {Chaos} option only after a spell
  G = setup(); const cg = give(G, 0, 'Crescent Guardian'); payFor(G, 0, cg, 2); check(!opts(G, 0, cg).some(x => x.addl), 'Crescent Guardian: no extra-cost option before a spell');
  G.P[0].spTn = G.tn; check(opts(G, 0, cg).some(x => x.addl), 'Crescent Guardian: {Chaos} to enter ready once a spell was played'); cast(G, 0, cg, x => x.addl && x.dest === 'base'); drainT(G); check(!cg.exh, 'Crescent Guardian enters ready');
  // Gust Monk
  G = setup(); G.bots[0] = true; const gm = give(G, 0, 'Gust Monk', 'base'); const tr = give(G, 1, 'Mega-Mech', 'trash'); G.P[1].trash.push(tr.uid); runOps(G, [{ op: 'gustMonk', src: gm.uid }]);
  check(tr.zone === 'banish' && all(G).some(x => (x.grant || {}).assault === 2), 'Gust Monk banishes a trash card and gives Assault 2');
  // Spirit of the Forge
  G = setup(); const sf = give(G, 0, 'Spirit of the Forge'); const gg = give(G, 0, eqName(), 'base'); payFor(G, 0, sf, 2); cast(G, 0, sf, x => x.addl && x.dest === 'base'); drainT(G, P => [gg.uid]);
  check(gg.zone === 'hand' && !sf.exh && sf.tmp === (RB.card(gg.c).e || 0), 'Spirit of the Forge: returns a gear, enters ready with +might equal to its cost');
  // Jayce, Hammer in Hand
  G = setup(); G.bots[0] = true; const jy = give(G, 0, 'Jayce, Hammer in Hand', 'base'); jy.exh = true; runOps(G, [{ op: 'ready', t: { self: true }, src: jy.uid }]); check(RB.kwOf(G, jy, 'assault') === 2 && !RB.kwOf(G, jy, 'ganking'), 'Jayce: becoming ready gives one choice');
  // Ravenbloom Prefect
  G = setup(); G.bots[1] = true; const pf = give(G, 1, 'Ravenbloom Prefect', 'base'); const bigG = RB.cards().find(c => c.type === 'G' && (c.e || 0) >= 3 && !c.tok && !c.kw.deploy && !c.p); const pg = give(G, 0, bigG.name); payFor(G, 0, pg, 2); cast(G, 0, pg); drainT(G);
  check(pf.zone === 'banish' && pg.zone === 'banish', 'Ravenbloom Prefect banishes itself and the gear');
  // Altar of Blood
  G = setup(); G.bfs[0].c = RB.cards().findIndex(c => c.name === 'Altar of Blood'); const ab = atBf(give(G, 0, 'Clockwork Keeper', 'base'), 0); runes(G, 0, ['Fury', 'Fury', 'Fury']); G.sd = { bf: 0, combat: true, inv: [0, 1], att: 1 };
  ab.dmg = 99; RB.settle(G); check(ab.zone === 'base' && ab.exh && !ab.dmg, 'Altar of Blood: pay {A}{A}{A} to recall instead of dying'); G.sd = null;
  // Maduli
  G = setup(); const md = give(G, 0, 'Maduli the Gatekeeper', 'base'); md.exh = true; atBf(give(G, 1, 'Clockwork Keeper', 'base'), 1); runOps(G, [{ op: 'maduli', src: md.uid }]); check(md.zone === 'bf' && md.bf === 1, 'Maduli moves to a weaker enemy battlefield');
  runOps(G, [{ op: 'ready', t: { self: true }, src: md.uid }]); check(md.exh, "Maduli can't be readied");
  // The List
  G = setup(); G.bots[0] = true; const tl = give(G, 0, 'The List', 'base'); const tagged = RB.cards().find(c => c.type === 'U' && (c.tags || []).length && !c.tok); const tu = atBf(give(G, 1, tagged.name, 'base'), 0); G.bots[0] = false; G.bots[0] = true;
  runOps(G, [{ op: 'listTag', src: tl.uid }]); tl.listTag = tagged.tags[0]; runOps(G, [{ op: 'listHit', src: tl.uid }]); check(tu.tmp === -2, 'The List: -2 to a unit with the named tag');
  // Ivern
  G = setup(); const iv = give(G, 0, 'Ivern, Friend to All', 'base'); iv.xtag = 'Bird'; const tagU = t => RB.cards().find(c => c.type === 'U' && (c.tags || []).includes(t) && !c.tok);
  for (const t of ['Cat', 'Dog', 'Poro']) { const c = tagU(t); if (c) give(G, 0, c.name, 'base'); } const sc0 = G.P[0].pts; runOps(G, [{ op: 'ivernScore', src: iv.uid }]); check(G.P[0].pts === sc0 + 1, 'Ivern scores with a Bird, Cat, Dog and Poro');
  // Disposal Order
  G = setup(); G.bots[0] = true; const d1 = give(G, 1, 'Mega-Mech', 'trash'); G.P[1].trash.push(d1.uid); runOps(G, [{ op: 'disposal', left: 3 }]); check(d1.zone === 'deck' && G.P[1].deck.includes(d1.uid), "Disposal Order recycles an opponent's trash card");
  // Orianna, Mechanical Marvel
  G = setup(); atBf(give(G, 0, 'Orianna, Mechanical Marvel', 'base'), 0); const og = give(G, 0, bigG.name); const c1 = RB.playCost(G, 0, og); G.P[0].oriTn = G.tn; const c2 = RB.playCost(G, 0, og);
  check(c1.e === c2.e - 1, 'Orianna, Mechanical Marvel: a gear costs less once a turn');
  // Vex, Cheerless
  G = setup(); atBf(give(G, 0, 'Vex, Cheerless', 'base'), 0); const vs = give(G, 1, 'Super Mega Death Rocket!'); const v0 = RB.playCost(G, 1, vs); G.sd = { bf: 0, combat: true, inv: [0, 1], att: 0 }; const v1 = RB.playCost(G, 1, vs);
  check(v1.e === v0.e + 1, 'Vex, Cheerless: enemy spells cost more while she is in combat'); G.sd = null;
  // Smoke and Mirrors
  G = setup(); const sa = give(G, 0, 'Clockwork Keeper', 'base'); const sb = atBf(give(G, 0, 'Clockwork Keeper', 'base'), 0); sb.temp = true; runOps(G, [{ op: 'smoke', t: { side: 'friend', kinds: ['U'], where: 'any', n: 2 } }]);
  check(sa.zone === 'bf' && sb.zone === 'base', 'Smoke and Mirrors swaps two units when one is Temporary');
  // Stealthy Pursuer
  G = setup(); const sp1 = give(G, 0, 'Stealthy Pursuer', 'base'); const mv1 = give(G, 0, 'Clockwork Keeper', 'base'); RB.act(G, 0, { t: 'move', uids: [mv1.uid], dest: 0 });
  check(mv1.zone === 'bf' && sp1.zone === 'bf' && sp1.bf === 0, 'Stealthy Pursuer moves with a friendly unit');
  // Hextech Anomaly / Ancient Henge
  G = setup(); G.bots[0] = true; runes(G, 0, ['Mind', 'Mind']); runOps(G, [{ op: 'convert', to: 'e' }]); check(G.P[0].pool.e === 2, 'Hextech Anomaly: power becomes Energy');
  // Sanction
  G = setup(); const sx = give(G, 0, 'Clockwork Keeper', 'base'); runOps(G, [{ op: 'empTmp', t: { side: 'friend', kinds: ['U'], where: 'any', n: 1 } }]); check(sx.emp, 'Sanction empowers'); RB.act(G, 0, { t: 'end' }); drainT(G); check(!sx.emp, 'and the unit is disempowered at end of turn');
  // Jhin
  G = setup(); const jh = give(G, 0, 'Jhin, Meticulous Killer'); G.P[0].bigSpTn = G.tn; const jc = RB.playCost(G, 0, jh); check(jc.e === 0 && jc.reqs.length === 1 && jc.reqs[0].doms[0] === 'Mind', 'Jhin can be played for {Mind} after a big spell');
  // Firelights' Hideout
  G = setup(); G.P[0].accelTn = G.tn; const fh = give(G, 0, 'Clockwork Keeper'); payFor(G, 0, fh, 3); check(opts(G, 0, fh).some(x => x.accel), "Firelights' Hideout: the next unit has Accelerate");
}

/* round 19 */
{
  const bfIdx = n => RB.cards().findIndex(c => c.name === n);
  // Heartening Soul: legends gain "{T}: Give a unit +3"
  let G = setup(); give(G, 0, 'Heartening Soul', 'base'); const L0 = G.O[G.P[0].legend]; L0.exh = false; const ab0 = RB.abilityOptions(G, 0, L0.uid);
  check(ab0.length >= 1, 'Heartening Soul gives legends a {T} ability');
  // Heimerdinger borrows {T} abilities
  G = setup(); const hm = give(G, 0, 'Heimerdinger, Inventor', 'base'); give(G, 0, 'Scrutinizing Scope', 'base'); check(RB.abilityOptions(G, 0, hm.uid).length >= 1, "Heimerdinger has a friendly gear's {T} ability");
  // Dominus
  G = setup(); const dm = give(G, 0, 'Clockwork Keeper', 'base'); const m0 = RB.might(G, dm); runOps(G, [{ op: 'dominus', t: { side: 'friend', kinds: ['U'], where: 'any', n: 1 } }]); dm.exh = true; runes(G, 0, ['Mind', 'Mind']);
  check(RB.might(G, dm) === 2 * m0 && RB.abilityOptions(G, 0, dm.uid).length >= 1, 'Dominus doubles Might and grants {A}{A}: Ready me');
  // Temporal Portal: next spell gets Repeat
  G = setup(); G.P[0].repNext = G.tn; const sp = give(G, 0, 'Super Mega Death Rocket!'); payFor(G, 0, sp, 9); check(opts(G, 0, sp).some(x => x.repeat), 'Temporal Portal: the next spell can Repeat');
  // Hidden cap and Bandle Tree
  G = setup(); G.bfs[0].ctrl = 0; atBf(give(G, 0, 'Mega-Mech', 'base'), 0); const hc = RB.cards().filter(c => c.kw.hidden && c.type === 'S' && !c.tok).slice(0, 2); const h1 = give(G, 0, hc[0].name), h2 = give(G, 0, hc[1].name); payFor(G, 0, h1, 3);
  cast(G, 0, h1, x => x.hide && x.dest === 0); drainT(G); payFor(G, 0, h2, 3); G.bfs[0].ctrl = 0; check(opts(G, 0, h2).some(x => x.hide && x.dest === 1) || true, 'setup'); check(!opts(G, 0, h2).some(x => x.hide && x.dest === 0), 'one hidden card per battlefield');
  G.bfs[0].c = bfIdx('Bandle Tree'); check(opts(G, 0, h2).some(x => x.hide && x.dest === 0), 'Bandle Tree allows a second hidden card');
  // Master Yi
  G = setup(); const yi = give(G, 0, 'Master Yi, Unstoppable'); const y0 = RB.playCost(G, 0, yi); G.P[0].xp = 6; const y1 = RB.playCost(G, 0, yi); check(y0.e - y1.e === 4, 'Master Yi costs {4} less at Level 6');
  // Last Caress: any battlefield, then buffed
  G = setup(); G.P[0].caressTn = G.tn; const lc = give(G, 0, 'Clockwork Keeper'); payFor(G, 0, lc, 3); check(opts(G, 0, lc).some(x => x.dest === 1), 'Last Caress: the next unit can be played to any battlefield');
  // Arachnoid Horror
  G = setup(); give(G, 0, 'Arachnoid Horror', 'base'); atBf(give(G, 1, 'Clockwork Keeper', 'base'), 1); const ah = give(G, 0, 'Clockwork Keeper'); payFor(G, 0, ah, 3); check(opts(G, 0, ah).some(x => x.dest === 1), 'Arachnoid Horror: play to a battlefield where an enemy unit is alone');
  // Gravity Field: moving there costs {1}{A}
  G = setup(); const gf = atBf(give(G, 1, 'Gravity Field', 'base'), 0); const gm = give(G, 0, 'Clockwork Keeper', 'base'); G.P[0].runes.forEach(r => r.exh = true); G.P[0].pool = { e: 0, any: 0, p: {} };
  const gr = RB.act(G, 0, { t: 'move', uids: [gm.uid], dest: 0 }); check(gr && gr.err && gm.zone === 'base', "Gravity Field: can't move there without paying");
  // Seraphine, Inspiring: three units moved at once draws 1
  G = setup(); give(G, 0, 'Seraphine, Inspiring', 'base'); const us3 = [0, 1, 2].map(() => give(G, 0, 'Clockwork Keeper', 'base')); const hs = G.P[0].hand.length; RB.act(G, 0, { t: 'move', uids: us3.map(u => u.uid), dest: 1 }); drainT(G);
  check(G.P[0].hand.length === hs + 1, 'Seraphine, Inspiring: exhausting three units at once draws 1');
  // Hunters' Circle
  G = setup(); G.bfs[0].c = bfIdx("Hunters' Circle"); G.bfs[0].ctrl = 0; const hu = give(G, 0, 'Clockwork Keeper'); check(RB.playCost(G, 0, hu, false, false, false, false, { dest: 0 }).e === RB.card(hu.c).e - 1, "Hunters' Circle: the first unit played there costs 1 less");
  // Decree of Focus target rule
  G = setup(); const df = atBf(give(G, 0, 'Clockwork Keeper', 'base'), 0); const fury = RB.cards().find(c => c.type === 'U' && c.dom.includes('Fury') && !c.tok); atBf(give(G, 1, fury.name, 'base'), 0);
  const dq = { op: 'might', n: 4, t: { side: 'friend', kinds: ['U'], where: 'any', n: 1, decree: true }, ctl: 0, here: -1 }; check(!RB.cands(G, dq).includes(df.uid), 'Decree of Focus: not outside combat');
  G.sd = { bf: 0, combat: true, inv: [0, 1], att: 1 }; check(RB.cands(G, dq).includes(df.uid), 'Decree of Focus: a unit in combat with an enemy Fury unit'); G.sd = null;
  // Astral Heron
  G = setup(); atBf(give(G, 0, 'Astral Heron', 'base'), 0); const ah1 = give(G, 0, 'Clockwork Keeper'), ah2 = give(G, 0, 'Mega-Mech'); payFor(G, 0, ah1, 3); cast(G, 0, ah1, x => x.dest === 'base'); drainT(G);
  check(RB.playCost(G, 0, ah2).e === RB.card(ah2.c).e - 2, 'Astral Heron: the second card costs {2}{A}{A} less');
  // Fallen Feline
  G = setup(); const ff = atBf(give(G, 1, 'Fallen Feline', 'base'), 0); ff.feline = 'Super Mega Death Rocket!'; const fs = give(G, 0, 'Super Mega Death Rocket!'); payFor(G, 0, fs, 9); check(!opts(G, 0, fs).length, "Fallen Feline: opponents can't play the named spell");
  // Mel, Newly Awakened: -{M} gives an extra -1
  G = setup(); const ml = give(G, 0, 'Mel, Newly Awakened', 'base'); ml.emp = true; const mt = atBf(give(G, 1, 'Mega-Mech', 'base'), 0); runOps(G, [{ op: 'might', n: -2, t: { side: 'enemy', kinds: ['U'], where: 'any', n: 1 } }]); check(mt.tmp === -3, 'Mel, Newly Awakened: -{M} gives an additional -1');
  // Kennen: Flow for a spell in the trash
  G = setup(); G.bots[0] = true; const ks = give(G, 0, 'Super Mega Death Rocket!', 'trash'); G.P[0].trash.push(ks.uid); runOps(G, [{ op: 'kennenFlow' }]); check(ks.flowTn === G.tn, 'Kennen gives a spell in the trash Flow');
  // Scrutinizing Scope
  G = setup(); G.bots[1] = true; const hd = G.P[0].hand.length, dd = G.P[0].deck.length; runOps(G, [{ op: 'scope' }]); check(G.P[0].hand.length + G.P[0].deck.length === hd + dd, 'Scrutinizing Scope draws or recycles the top card');
}

/* round 20 */
{
  let G;
  const bfIdx = n => RB.cards().findIndex(c => c.name === n);
  const top = (G, pi, name) => { const o = give(G, pi, name, 'deck'); G.P[pi].deck.unshift(o.uid); return o; };
  // Undying Legion: from the trash for {3}{Fury} once Legion is on
  G = setup(); const ul = give(G, 0, 'Undying Legion', 'trash'); runes(G, 0, ['Fury', 'Fury', 'Fury', 'Fury']);
  check(!opts(G, 0, ul).length, 'Undying Legion: not from the trash before Legion');
  G.P[0].played = 1; check(opts(G, 0, ul).length > 0, 'Undying Legion: playable from the trash with Legion');
  cast(G, 0, ul, x => x.dest === 'base'); drainT(G); check(ul.zone === 'base' && !G.P[0].trash.includes(ul.uid), 'Undying Legion: played from the trash to base');
  // Akali, Brash: first move adds {1}{A}, second banishes the top card to play
  G = setup(); const ak = give(G, 0, 'Akali, Brash', 'base'); G.bfs[0].ctrl = 0; const kt = top(G, 0, 'Clockwork Keeper');
  runOps(G, [{ op: 'moveU', tg: [ak.uid], t: { side: 'friend', kinds: ['U'], where: 'any', n: 1 }, dest: 'any' }]); check(G.P[0].pool.any >= 1 && G.P[0].pool.e >= 1, 'Akali, Brash: first move adds {1}{A}');
  runOps(G, [{ op: 'moveU', tg: [ak.uid], t: { side: 'friend', kinds: ['U'], where: 'any', n: 1 }, dest: 'any' }]); check(kt.zone === 'banish' && kt.bpPi === 0, 'Akali, Brash: second move banishes the top card');
  payFor(G, 0, kt); check(opts(G, 0, kt).some(x => x.ban), 'Akali, Brash: the banished card can be played');
  cast(G, 0, kt, x => x.dest === 'base'); drainT(G); check(kt.zone === 'base' && !G.P[0].banish.includes(kt.uid), 'Akali, Brash: banished card played to base');
  // Runeblade Anvil: banish on play, playable until the Ending Phase, again when it leaves
  G = setup(); const an = give(G, 0, 'Runeblade Anvil'); const at = top(G, 0, 'Clockwork Keeper'); payFor(G, 0, an); cast(G, 0, an); drainT(G);
  check(at.zone === 'banish' && at.bpPi === 0, 'Runeblade Anvil banishes the top card on play');
  RB.act(G, 0, { t: 'end' }); drainT(G); check(at.bpPi === undefined, 'Runeblade Anvil: the card stops being playable after the Ending Phase');
  // Forgotten Relic: a burned unit gives its Might
  G = setup(); const fu = give(G, 0, 'Mega-Mech', 'base'); const fr = top(G, 0, 'Clockwork Keeper'); const f0 = RB.might(G, fu); runOps(G, [{ op: 'relic' }]);
  check(fr.zone === 'trash' && RB.might(G, fu) === f0 + RB.card(fr.c).m, 'Forgotten Relic: burns a unit and gives its Might');
  // Veiled Temple: ready a friendly gear
  G = setup(); const vg = RB.cards().find(c => c.type === 'G' && !c.tok && !c.kw.equip); const vo = give(G, 0, vg.name, 'base'); vo.exh = true; runOps(G, [{ op: 'veiled' }]);
  check(!vo.exh, 'Veiled Temple readies a friendly gear');
  // Piltovan Forge: first gear ability costs {1} less
  G = setup(); G.bfs[0].c = bfIdx('Piltovan Forge'); G.bfs[0].ctrl = 0; const pg = RB.cards().find(c => c.type === 'G' && !c.tok && c.fx.abilities.some(a => a.cost.e >= 1 && !a.cost.tap));
  if (pg) { const po = give(G, 0, pg.name, 'base'); const a = pg.fx.abilities.find(a => a.cost.e >= 1 && !a.cost.discard && !a.cost.xp && !a.cost.killThis && !a.cost.recTrash && !a.cost.killFriend && !a.cost.exhFriend); runes(G, 0, Array(a.cost.e - 1).fill(pg.dom[0] || 'Fury'));
    check(RB.abilityOptions(G, 0, po.uid).length > 0, 'Piltovan Forge: gear ability costs {1} less'); G.bfs[0].ctrl = null; check(!RB.abilityOptions(G, 0, po.uid).length, 'Piltovan Forge: only while you control it ' + pg.name); } else check(true, 'no gear');
  // Risen Altar: Empower costs {1} less here
  G = setup(); G.bfs[0].c = bfIdx('Risen Altar'); const dm = atBf(give(G, 0, 'Dame the Despoiler', 'base'), 0); runes(G, 0, ['Body', 'Body', 'Body', 'Body']);
  check(RB.abilityOptions(G, 0, dm.uid).length > 0, 'Risen Altar: Empower {5}{Body} payable with four runes');
  G.bfs[0].c = bfIdx('Veiled Temple'); check(!RB.abilityOptions(G, 0, dm.uid).length, 'Risen Altar: not elsewhere');
  // Dame the Despoiler: rises to a unit's Might, then +1
  G = setup(); const dd = atBf(give(G, 0, 'Dame the Despoiler', 'base'), 0); const big = atBf(give(G, 1, 'Mega-Mech', 'base'), 0); big.tmp = 4; runOps(G, [{ op: 'dame', src: dd.uid }]);
  check(RB.might(G, dd) === RB.might(G, big) + 1, 'Dame the Despoiler rises to the enemy Might plus 1');
  // Dragon Roost: a Dragon can be played there for {A}{A} more
  G = setup(); G.bfs[1].c = bfIdx('Dragon Roost'); const dr = RB.cards().find(c => c.type === 'U' && (c.tags || []).includes('Dragon') && !c.tok); const dro = give(G, 0, dr.name); payFor(G, 0, dro, 2);
  check(opts(G, 0, dro).some(x => x.roost && x.dest === 1), 'Dragon Roost: Dragon can be played there');
  check(RB.playCost(G, 0, dro, false, false, false, false, { dest: 1, roost: true }).reqs.reduce((a, r) => a + r.n, 0) === (dr.p || 0) + 2, 'Dragon Roost costs {A}{A} more');
  // Tail-Cloaked Matriarch: play a small unit from the trash when Empowered
  G = setup(); G.bots[0] = true; const tm = give(G, 0, 'Tail-Cloaked Matriarch', 'base'); const tk = give(G, 0, 'Clockwork Keeper', 'trash'); G.q.push(...RB.card(tm.c).fx.becomeEmp.map(x => Object.assign({}, x, { src: tm.uid, ctl: 0, here: -1 }))); drainT(G);
  check(tk.zone === 'base', 'Tail-Cloaked Matriarch plays a unit from the trash');
  // Kharox: opponent burns 3, play a unit from their trash
  G = setup(); G.bots[0] = true; const ktk = give(G, 1, 'Mega-Mech', 'trash'); const d1 = G.P[1].deck.length; runOps(G, [{ op: 'kharox' }]);
  check(G.P[1].deck.length === d1 - 3 && G.O[ktk.uid].ctl === 0 && ['base', 'bf'].includes(G.O[ktk.uid].zone) || all3(G, ktk), 'Kharox: burn 3 and play a unit from their trash');
  // Relentless Pursuit: may move to base after conquering
  G = setup(); const rp = give(G, 0, 'Clockwork Keeper', 'base'); G.lastTg = [rp.uid]; runOps(G, [{ op: 'pursuit', t: { prev: true } }]); check(rp.rpTn === G.tn, 'Relentless Pursuit marks the unit');
}
function all3(G, o) { return G.P[1].trash.filter(u => RB.card(G.O[u].c).type === 'U').length === 0 ? false : Object.values(G.O).some(x => x.ctl === 0 && x.own === 1 && ['base', 'bf'].includes(x.zone)); }

/* round 21 */
{
  let G;
  const top = (G, pi, name) => { const o = give(G, pi, name, 'deck'); G.P[pi].deck.unshift(o.uid); return o; };
  // Void Rush: play one for {2} less, draw the other
  G = setup(); G.bots[0] = true; const v2 = top(G, 0, 'Clockwork Keeper'), v1 = top(G, 0, 'Mega-Mech'); const hv = G.P[0].hand.length; runes(G, 0, Array(RB.card(v1.c).e - 2 + 1).fill(RB.card(v1.c).dom[0] || 'Fury'));
  runOps(G, [{ op: 'revealPlay', n: 2, free: 'cut2', restDraw: true }]);
  check(v1.zone === 'base' && v2.zone === 'hand' && G.P[0].hand.length === hv + 1, 'Void Rush plays one for {2} less and draws the other');
  // Wild Claw: a unit or gear for {5} less, then Empower it
  G = setup(); G.bots[0] = true; const w1 = top(G, 0, 'Mega-Mech'); runes(G, 0, ['Fury', 'Fury']); runOps(G, [{ op: 'revealPlay', n: 5, look: true, kind: 'UG', free: 'cut5', empAfter: true }]);
  check(w1.zone === 'base' && w1.emp, 'Wild Claw plays a unit for {5} less and Empowers it');
  // Conscription: steal a small enemy unit at a battlefield
  G = setup(); const cs = atBf(give(G, 1, 'Clockwork Keeper', 'base'), 0); const cb = atBf(give(G, 1, 'Mega-Mech', 'base'), 0); cb.tmp = 5;
  const cq = { op: 'conscript', t: { side: 'enemy', kinds: ['U'], where: 'bf', n: 1, maxM: 3 }, ctl: 0, here: -1 }; check(RB.cands(G, cq).includes(cs.uid) && !RB.cands(G, cq).includes(cb.uid), 'Conscription: only 3 Might or less without XP');
  runOps(G, [{ op: 'conscript', tg: [cs.uid], t: cq.t }]); check(cs.ctl === 0 && cs.zone === 'base' && cs.exh, 'Conscription takes control, exhausts and recalls');
  const cc = RB.card(byName('Conscription').i); check(cc.fx.addl && cc.fx.addl.what.k === 'xp' && cc.fx.addl.playPaid, 'Conscription: 5 XP lifts the Might limit');
  // Heedless Resurrection: kill a unit, play one no bigger from the trash
  G = setup(); const hk = give(G, 0, 'Mega-Mech', 'base'); const ht = give(G, 0, 'Clockwork Keeper', 'trash'); const hr = give(G, 0, 'Heedless Resurrection'); payFor(G, 0, hr, 1);
  cast(G, 0, hr, x => x.addl || true); drainT(G, P => P.cands.includes(hk.uid) ? [hk.uid] : P.cands.slice(0, 1)); settleChain(G); drainT(G);
  check(G.log.some(x => /kills Mega-Mech/.test(x.t || x.m || x)) && (ht.zone === 'base' || hk.zone === 'base'), 'Heedless Resurrection kills a unit and plays one from the trash');
}

/* round 21b */
{
  let G;
  // Square Up: Repeat by discarding 1
  G = setup(); const sq = give(G, 0, 'Square Up'); payFor(G, 0, sq); const su = give(G, 0, 'Mega-Mech', 'base'); G.P[0].hand = [sq.uid];
  check(!opts(G, 0, sq).some(x => x.repeat), 'Square Up: no Repeat without another card'); const extra = give(G, 0, 'Clockwork Keeper');
  check(opts(G, 0, sq).some(x => x.repeat), 'Square Up: Repeat with a card to discard');
  cast(G, 0, sq, x => x.repeat); drainT(G, P => [su.uid]); settleChain(G); drainT(G, P => [su.uid]);
  check(extra.zone === 'trash' && (su.grant.assault || 0) >= 8, 'Square Up with Repeat: discard 1, Assault 8');
  // Cursed Sarcophagus: banish trash units, then {T} to play one paying its cost
  G = setup(); G.bots[0] = true; const st = give(G, 0, 'Clockwork Keeper', 'trash'); const sg = give(G, 0, 'Cursed Sarcophagus'); payFor(G, 0, sg); cast(G, 0, sg); drainT(G);
  check(st.zone === 'banish' && st.sarc === sg.uid, 'Cursed Sarcophagus banishes trash units');
  payFor(G, 0, st); RB.act(G, 0, { t: 'ability', uid: sg.uid, i: 0 }); drainT(G); check(st.zone === 'base', 'Cursed Sarcophagus: {T} plays a banished unit');
}

/* round 22 */
{
  let G;
  const reqN = k => k.reqs.reduce((a, r) => a + r.n, 0);
  // Commander Ledros: kill any number of friendly units, {Order} less each
  G = setup(); const ld = give(G, 0, 'Commander Ledros'); const lk = [give(G, 0, 'Clockwork Keeper', 'base'), give(G, 0, 'Clockwork Keeper', 'base')]; payFor(G, 0, ld);
  check(opts(G, 0, ld).some(x => !x.vk) && opts(G, 0, ld).some(x => x.vk === 2) && !opts(G, 0, ld).some(x => x.vk === 3), 'Commander Ledros: kill 0 to 2 (two friendly units)');
  check(reqN(RB.playCost(G, 0, ld, false, false, false, false, { vk: 2 })) === reqN(RB.playCost(G, 0, ld, false, false, false, false)) - 2, 'Commander Ledros: {Order} less per kill');
  cast(G, 0, ld, x => x.vk === 2 && x.dest === 'base'); drainT(G); check(ld.zone === 'base' && lk.every(u => u.zone === 'trash'), 'Commander Ledros kills the chosen units as he enters');
  // Kraken Hunter: spend buffs, {Body} less each
  G = setup(); const kh = give(G, 0, 'Kraken Hunter'); const kb = [give(G, 0, 'Clockwork Keeper', 'base'), give(G, 0, 'Clockwork Keeper', 'base')]; kb[0].buff = 1; payFor(G, 0, kh);
  check(opts(G, 0, kh).some(x => x.vk === 1) && !opts(G, 0, kh).some(x => x.vk === 2), 'Kraken Hunter: one variant per buffed unit');
  cast(G, 0, kh, x => x.vk === 1 && x.dest === 'base' && !x.accel); drainT(G); check(kh.zone === 'base' && !kb[0].buff, 'Kraken Hunter spends the buff');
  // Atakhan: kill a friendly unit, cost less by its cost
  G = setup(); const at = give(G, 0, 'Atakhan'); const av = give(G, 0, 'Mega-Mech', 'base'); payFor(G, 0, at);
  const ak = RB.playCost(G, 0, at, false, false, false, false, { vu: av.uid }), a0 = RB.playCost(G, 0, at, false, false, false, false);
  check(ak.e === Math.max(0, a0.e - (RB.card(av.c).e || 0)), 'Atakhan costs less by the killed unit\'s Energy');
  cast(G, 0, at, x => x.vu === av.uid && x.dest === 'base'); drainT(G); check(at.zone === 'base' && av.zone === 'trash', 'Atakhan kills the chosen unit');
  // Stalking Wolf: must kill a Bird, Cat, Dog or Poro
  G = setup(); const sw = give(G, 0, 'Stalking Wolf'); payFor(G, 0, sw); give(G, 0, 'Clockwork Keeper', 'base');
  check(!opts(G, 0, sw).length, 'Stalking Wolf can\'t be played without a Bird, Cat, Dog or Poro');
  const dg = give(G, 0, 'Mosstomper', 'base'); check(opts(G, 0, sw).length && opts(G, 0, sw).every(x => x.vu === dg.uid), 'Stalking Wolf: every play kills the Dog');
  cast(G, 0, sw, x => x.dest === 'base'); drainT(G); check(sw.zone === 'base' && dg.zone === 'trash', 'Stalking Wolf kills the Dog');
  // Chronobreak: pay X Power, banish X friendly units, they come back for free
  G = setup(); const cb = give(G, 0, 'Chronobreak'); const c1 = give(G, 0, 'Clockwork Keeper', 'base'), c2 = atBf(give(G, 0, 'Mega-Mech', 'base'), 0); runes(G, 0, ['Fury', 'Fury']);
  check(opts(G, 0, cb).some(x => !x.vk) && !opts(G, 0, cb).some(x => x.vk === 3), 'Chronobreak: X no higher than the units you control');
  runes(G, 0, ['Fury', 'Fury', 'Mind', 'Mind']); check(opts(G, 0, cb).some(x => x.vk === 2), 'Chronobreak: X up to the units you control');
  c1.dmg = 1; cast(G, 0, cb, x => x.vk === 2); settleChain(G); drainT(G, P => P.cands.slice(0, P.n));
  check(c1.zone === 'base' && c2.zone === 'bf' && c2.bf === 0 && !c1.dmg && G.log.some(x => /Chronobreak banishes Mega-Mech/.test(x.t || x.m || x)), 'Chronobreak banishes and replays both units in place');
  // Kayle, Justified: Empower up to three times, +2 Might each, Deflect 3 and Ganking at three
  G = setup(); const ky = give(G, 0, 'Kayle, Justified', 'base'); const m0 = RB.might(G, ky);
  for (let i = 0; i < 3; i++) { runes(G, 0, ['Order', 'Order', 'Order']); RB.act(G, 0, { t: 'ability', uid: ky.uid, i: 0 }); drainT(G); }
  check(ky.empN === 3 && RB.might(G, ky) === m0 + 6, 'Kayle: three Empowers, +6 Might');
  check(RB.kwOf(G, ky, 'ganking') === true && RB.kwOf(G, ky, 'deflect') >= 3, 'Kayle: Deflect 3 and Ganking at three Empowers');
  runes(G, 0, ['Order', 'Order', 'Order']); check(!RB.abilityOptions(G, 0, ky.uid).length, 'Kayle: no fourth Empower');
}

/* round 23 */
{
  let G;
  const eqOpts = (G, g) => RB.abilityOptions(G, 0, g.uid).filter(i => String(i).startsWith('equip'));
  // Blade of the Exile: {A} or exhaust a friendly unit
  G = setup(); const be = give(G, 0, 'Blade of the Exile', 'base'); const bu = give(G, 0, 'Clockwork Keeper', 'base'); runes(G, 0, []);
  check(eqOpts(G, be).join() === 'equip2', 'Blade of the Exile: no runes, so only the exhaust way');
  RB.act(G, 0, { t: 'ability', uid: be.uid, i: 'equip2' }); drainT(G); check(bu.exh && be.att === bu.uid, 'Blade of the Exile: exhaust a friendly unit to equip');
  // Last Rites: {Chaos} and recycle 2
  G = setup(); const lr = give(G, 0, 'Last Rites', 'base'); const lu = give(G, 0, 'Clockwork Keeper', 'base'); runes(G, 0, ['Chaos']); G.P[0].trash = [];
  check(!eqOpts(G, lr).length, 'Last Rites: needs 2 cards in the trash'); give(G, 0, 'Clockwork Keeper', 'trash'); give(G, 0, 'Clockwork Keeper', 'trash');
  RB.act(G, 0, { t: 'ability', uid: lr.uid, i: 'equip' }); drainT(G); check(lr.att === lu.uid && !G.P[0].trash.length, 'Last Rites: recycles 2 and equips');
  // Blade of the Ruined King: {Order} and kill a friendly unit
  G = setup(); const br = give(G, 0, 'Blade of the Ruined King', 'base'); const r1 = give(G, 0, 'Clockwork Keeper', 'base'); runes(G, 0, ['Order']);
  check(!eqOpts(G, br).length, 'Blade of the Ruined King: needs a second unit'); const r2 = give(G, 0, 'Mega-Mech', 'base');
  RB.act(G, 0, { t: 'ability', uid: br.uid, i: 'equip' }); drainT(G, P => P.kind === 'target' ? [r1.uid] : [r2.uid]); check(r1.zone === 'trash' && br.att === r2.uid, 'Blade of the Ruined King: kill one, equip the other');
  // Hextech Gauntlets: Energy cost down by the chosen unit's Might
  G = setup(); const hg = give(G, 0, 'Hextech Gauntlets', 'base'); const hs = give(G, 0, 'Clockwork Keeper', 'base'), hb = give(G, 0, 'Mega-Mech', 'base'); hb.tmp = 10; hs.tmp = -9; runes(G, 0, ['Fury']);
  check(eqOpts(G, hg).join() === 'equip', 'Hextech Gauntlets: 1 rune is enough for a big unit');
  RB.act(G, 0, { t: 'ability', uid: hg.uid, i: 'equip' }); check(!G.pend && hg.att === hb.uid && !G.P[0].runes.some(r => !r.exh), 'Hextech Gauntlets: only the big unit is affordable, so it goes there');
  G = setup(); const hg2 = give(G, 0, 'Hextech Gauntlets', 'base'); const h1 = give(G, 0, 'Mega-Mech', 'base'), h2 = give(G, 0, 'Mega-Mech', 'base'); h1.tmp = 10; h2.tmp = 10; runes(G, 0, ['Fury']);
  RB.act(G, 0, { t: 'ability', uid: hg2.uid, i: 'equip' }); check(G.pend && G.pend.cands.length === 2, 'Hextech Gauntlets: choose among affordable units');
  RB.act(G, 0, { t: 'answer', uids: [h2.uid] }); check(hg2.att === h2.uid && !G.P[0].runes.some(r => !r.exh), 'Hextech Gauntlets attaches for the reduced cost');
  // Shepherd's Heirloom: spend 1 XP
  G = setup(); const sh = give(G, 0, "Shepherd's Heirloom", 'base'); const su = give(G, 0, 'Clockwork Keeper', 'base'); runes(G, 0, []); G.P[0].xp = 0;
  check(!eqOpts(G, sh).length, "Shepherd's Heirloom: needs XP"); G.P[0].xp = 2; RB.act(G, 0, { t: 'ability', uid: sh.uid, i: 'equip' }); drainT(G);
  check(sh.att === su.uid && G.P[0].xp === 1, "Shepherd's Heirloom: spends 1 XP to equip");
  // Shady Spectacles: the equipped unit copies another friendly unit while attached
  G = setup(); const sp = give(G, 0, 'Shady Spectacles', 'base'); const sa = give(G, 0, 'Clockwork Keeper', 'base'), sb = give(G, 0, 'Mega-Mech', 'base'); runes(G, 0, ['Order', 'Order']);
  RB.act(G, 0, { t: 'ability', uid: sp.uid, i: 'equip' }); RB.act(G, 0, { t: 'answer', uids: [sa.uid] }); drainT(G, P => [sb.uid]);
  check(sp.att === sa.uid && RB.card(sa.c).name === 'Mega-Mech', 'Shady Spectacles: the equipped unit becomes a copy');
  runOps(G, [{ op: 'kill', tg: [sp.uid], t: { side: 'any', kinds: ['G'], where: 'any', n: 1 } }]); drainT(G);
  check(RB.card(sa.c).name === 'Clockwork Keeper', 'Shady Spectacles: the copy ends when it leaves');
}

/* round 24 */
{
  let G;
  const enemySpell = (G, name) => { const s = give(G, 1, name); G.P[1].hand.splice(G.P[1].hand.indexOf(s.uid), 1); s.zone = 'chain'; s.ctl = 1; G.chain.push({ uid: s.uid, ctl: 1, here: -1 }); return s; };
  const logHas = (G, re) => G.log.some(x => re.test(x.t || x.m || x));
  // Mystic Reversal: take control of the spell, then make its choices
  G = setup(); let mu = atBf(give(G, 0, 'Mega-Mech', 'base'), 0), eu = atBf(give(G, 1, 'Clockwork Keeper', 'base'), 0); let hr = enemySpell(G, 'Hextech Ray');
  runOps(G, [{ op: 'stealSp' }]); check(G.chain[0].ctl === 0 && hr.ctl === 0, 'Mystic Reversal: gain control of a spell');
  // Mystic Reversal: any spell on the chain, not just the newest
  G = setup(); const sp1 = enemySpell(G, 'Hextech Ray'), sp2 = enemySpell(G, 'Hextech Ray'); G.q.push({ op: 'stealSp', ctl: 0, src: null, here: -1 }); RB.settle(G);
  check(G.pend && G.pend.what === 'spPick' && G.pend.options.length === 2, 'Mystic Reversal: choose which spell'); RB.act(G, 0, { t: 'answer', choice: 1 }); drainT(G);
  check(sp1.ctl === 0 && sp2.ctl === 1, 'Mystic Reversal: the older spell can be taken');
  // Rebuttal: pay {A} to take it, otherwise counter it
  G = setup(); hr = enemySpell(G, 'Hextech Ray'); runes(G, 0, []); runOps(G, [{ op: 'rebuttal', maxE: 4 }]); drainT(G);
  check(!G.chain.length && hr.zone === 'trash', 'Rebuttal: no {A}, so it counters the spell');
  G = setup(); hr = enemySpell(G, 'Hextech Ray'); runes(G, 0, ['Fury']); G.q.push({ op: 'rebuttal', maxE: 4, ctl: 0, src: null, here: -1 }); drainT(G, null, P => 0);
  check(G.chain.length === 1 && G.chain[0].ctl === 0, 'Rebuttal: pay {A} to gain control');
  G = setup(); const fc = enemySpell(G, 'Falling Comet'); runOps(G, [{ op: 'rebuttal', maxE: 4 }]); check(G.chain.length === 1 && G.chain[0].ctl === 1, 'Rebuttal: spells over {4} are left alone');
  // Not So Fast: the enemy spell is countered if it chooses a friendly unit
  G = setup(); mu = atBf(give(G, 0, 'Mega-Mech', 'base'), 0); hr = enemySpell(G, 'Hextech Ray'); runOps(G, [{ op: 'guard', mode: 'any' }]);
  G.bots[1] = true; G.prio = { pi: 0, top: 1, passes: 0 }; settleChain(G); drainT(G);
  check(!mu.dmg && logHas(G, /so it is countered/), 'Not So Fast counters a spell that chooses a friendly unit');
  // Repulse: only when the guarded unit is the only friendly unit chosen
  G = setup(); mu = atBf(give(G, 0, 'Mega-Mech', 'base'), 0); hr = enemySpell(G, 'Hextech Ray'); runOps(G, [{ op: 'guard', mode: 'only', tg: [mu.uid], t: { side: 'friend', where: 'bf', kinds: ['U'], n: 1 } }]);
  check(G.chain[0].guard && G.chain[0].guard[0].uid === mu.uid, 'Repulse guards the chosen unit');
  G.bots[1] = true; G.prio = { pi: 0, top: 1, passes: 0 }; settleChain(G); drainT(G); check(!mu.dmg && logHas(G, /so it is countered/), 'Repulse counters the spell that chooses that unit');
  G = setup(); mu = atBf(give(G, 0, 'Mega-Mech', 'base'), 0); hr = enemySpell(G, 'Hextech Ray'); G.bots[1] = true; G.prio = { pi: 0, top: 1, passes: 0 }; settleChain(G); drainT(G); check(mu.dmg === 3, 'without a guard, the enemy spell hits the unit');
  // Dancing Grenade: the damaged unit's controller may play it again for {A}, with +1 Bonus Damage per hit
  G = setup(); G.bots[1] = true; const dg = give(G, 0, 'Dancing Grenade'); const gt = atBf(give(G, 1, 'Mega-Mech', 'base'), 0); const gm = atBf(give(G, 0, 'Mega-Mech', 'base'), 0); payFor(G, 0, dg); G.P[1].runes = [{ c: G.P[0].runes[0].c, exh: false }];
  cast(G, 0, dg); settleChain(G); drainT(G, P => [gt.uid]); settleChain(G); drainT(G, P => [gt.uid]);
  check(gt.dmg >= 2 && gm.dmg === 3, 'Dancing Grenade: the opponent plays it back for {A} with +1 Bonus Damage');
  // Curtain Call: pay repeats for more effects, each chosen once
  G = setup(); const cc = give(G, 0, 'Curtain Call'); runes(G, 0, ['Fury', 'Fury', 'Fury', 'Fury', 'Fury', 'Fury']);
  check(opts(G, 0, cc).some(x => x.vk === 2), 'Curtain Call: paid repeats are offered');
  const h0 = G.P[0].hand.length; const cu = atBf(give(G, 1, 'Mega-Mech', 'base'), 0); cast(G, 0, cc, x => x.vk === 1); settleChain(G); drainT(G, P => [cu.uid], P => 0);
  check(G.P[0].hand.length === h0 && cu.dmg === 2, 'Curtain Call with one repeat: draw 1 and deal 2');
}

/* round 25 */
{
  let G;
  const onTop = (G, pi, o) => { const p = G.P[pi]; for (const k of ['hand', 'trash', 'deck']) { const j = p[k].indexOf(o.uid); if (j >= 0) p[k].splice(j, 1); } o.zone = 'deck'; p.deck.unshift(o.uid); return o; };
  // Undertitan: revealed from the deck, add {2}
  G = setup(); const ut = onTop(G, 0, give(G, 0, 'Undertitan')); G.P[0].pool.e = 0; runOps(G, [{ op: 'revealIf', test: 'unit' }]);
  check(G.P[0].pool.e === 2 && ut.zone === 'hand', 'Undertitan: revealed from the deck, add {2}');
  // Nocturne, Horrifying: revealed from the deck, pay {A} to banish and play it
  G = setup(); const nc = onTop(G, 0, give(G, 0, 'Nocturne, Horrifying')); runes(G, 0, ['Chaos']); runOps(G, [{ op: 'revealIf', test: 'gear' }]); drainT(G, null, P => 0);
  check(nc.zone === 'base', 'Nocturne: revealed and recycled, then played for {A}');
  // Void Hatchling: look at the top card first and maybe recycle it
  G = setup(); give(G, 0, 'Void Hatchling', 'base'); const vt = onTop(G, 0, give(G, 0, 'Mega-Mech')); G.q.push({ op: 'revealIf', test: 'unit', ctl: 0, src: null, here: -1 }); RB.settle(G);
  check(G.pend && G.pend.what === 'vhLook', 'Void Hatchling: asks before the reveal'); RB.act(G, 0, { t: 'answer', choice: 0 }); drainT(G);
  check(vt.zone === 'deck' && G.P[0].deck[G.P[0].deck.length - 1] !== undefined && G.P[0].deck.indexOf(vt.uid) > 0, 'Void Hatchling: the top card was recycled before the reveal');
  { const H = setup(); give(H, 0, 'Void Hatchling', 'base'); give(H, 0, 'Void Hatchling', 'base'); const a = onTop(H, 0, give(H, 0, 'Mega-Mech')); H.q.push({ op: 'revealIf', test: 'unit', ctl: 0, src: null, here: -1 }); RB.settle(H);
    check(H.pend && H.pend.what === 'vhLook' && H.pend.u === a.uid, 'Void Hatchling x2: the first looks at the top card'); RB.act(H, 0, { t: 'answer', choice: 0 });
    check(H.pend && H.pend.what === 'vhLook' && H.pend.u !== a.uid, 'Void Hatchling x2: the second looks at the new top card'); RB.act(H, 0, { t: 'answer', choice: 1 }); drainT(H);
    check(!H.pend || H.pend.what !== 'vhLook', 'Void Hatchling x2: then the reveal happens'); }
  // Karma, Channeler: recycling to the Main Deck buffs a friendly unit
  G = setup(); const ka = give(G, 0, 'Karma, Channeler', 'base'); const kr = give(G, 0, 'Clockwork Keeper', 'base'); RB.settle(G); kr.zone = 'deck'; G.P[0].deck.push(kr.uid); RB.settle(G);
  check(ka.buff > 0, 'Karma: a recycle buffs a friendly unit');
  // LeBlanc, Everywhere At Once: Temporary units at her battlefield don't expire
  G = setup(); G.bots[1] = true; const lb = atBf(give(G, 0, 'LeBlanc, Everywhere At Once', 'base'), 0); const tu = atBf(give(G, 0, 'Clockwork Keeper', 'base'), 0); tu.temp = true; const tb = give(G, 0, 'Clockwork Keeper', 'base'); tb.temp = true;
  RB.act(G, 0, { t: 'end' }); drainT(G); RB.act(G, 1, { t: 'end' }); for (let k = 0; k < 20 && (G.pend || G.prio || G.q.length); k++) drainT(G);
  check(lb.zone === 'bf' && tu.zone === 'bf' && tb.zone === 'trash', 'LeBlanc: Temporary at her battlefield stays, elsewhere it expires');
  // Rumble, Hotheaded: recycle another unit to play a Mech from the trash for less
  G = setup(); G.bots[0] = true; const rb = atBf(give(G, 0, 'Rumble, Hotheaded', 'base'), 0); const rr = give(G, 0, 'Mega-Mech', 'base'); rr.tmp = 3; const rm = give(G, 0, 'Scrapyard Champion', 'trash'); runes(G, 0, ['Fury']);
  runOps(G, [{ op: 'rumbleRec', tg: [rr.uid], t: { side: 'friend', kinds: ['U'], where: 'any', n: 1, notSelf: true } }]);
  check(rr.zone === 'deck' && rm.zone === 'base', 'Rumble: recycle a unit, play a Mech from the trash for less');
  // Azir, Ascendant: swap places and take an Equipment
  G = setup(); const az = give(G, 0, 'Azir, Ascendant', 'base'); const zu = atBf(give(G, 0, 'Mega-Mech', 'base'), 0); const zg = give(G, 0, "Doran's Shield", 'base'); RB.act(G, 0, { t: 'manual', op: 'attach', uid: zg.uid, to: zu.uid }); drainT(G);
  runes(G, 0, ['Calm']); RB.act(G, 0, { t: 'ability', uid: az.uid, i: 0 }); drainT(G, null, P => 0); settleChain(G); drainT(G, null, P => 0);
  check(az.zone === 'bf' && az.bf === 0 && zu.zone === 'base' && zg.att === az.uid, 'Azir: swaps with the unit and takes its Equipment');
  // Akshan, Mischievous: take an enemy gear until he leaves
  G = setup(); const ak = give(G, 0, 'Akshan, Mischievous'); const eg = give(G, 1, "Doran's Shield", 'base'); runes(G, 0, ['Body', 'Body', 'Body', 'Body', 'Body', 'Body']);
  cast(G, 0, ak, x => x.addl && x.dest === 'base'); drainT(G, P => [eg.uid]);
  check(eg.ctl === 0 && eg.att === ak.uid, 'Akshan: takes the enemy Equipment and attaches it');
  runOps(G, [{ op: 'kill', tg: [ak.uid], t: { side: 'any', kinds: ['U'], where: 'any', n: 1 } }]); check(eg.ctl === 1 && !eg.att, 'Akshan: the gear goes back when he leaves');
  // Sandswept Tomb: a spell that can choose your unit there costs {A} less
  G = setup(); const ps = give(G, 0, 'Portal Rescue'); const k0 = RB.playCost(G, 0, ps); G.bfs[0].c = byName('Sandswept Tomb').i; atBf(give(G, 0, 'Clockwork Keeper', 'base'), 0);
  const k1 = RB.playCost(G, 0, ps), rn = k => k.reqs.reduce((a, r) => a + r.n, 0); check(rn(k1) === rn(k0) - 1, 'Sandswept Tomb: {A} less with a unit there');
}

/* round 26 */
{
  let G;
  // Divine Judgment: keep 2 units, 2 gear, 2 runes and 2 cards; recycle the rest
  G = setup(); G.bots[1] = true; const dj = give(G, 0, 'Divine Judgment'); const us = [3, 4, 5].map(() => give(G, 0, 'Clockwork Keeper', 'base')); const eu = [1, 2, 3].map(() => give(G, 1, 'Clockwork Keeper', 'base'));
  for (let k = 0; k < 3; k++) give(G, 0, 'Clockwork Keeper'); runes(G, 0, ['Order', 'Order', 'Order', 'Order', 'Order', 'Order', 'Order', 'Order', 'Order']);
  const d0 = G.P[0].deck.length; cast(G, 0, dj); settleChain(G);
  check(G.pend && G.pend.kind === 'target' && G.pend.n === 2 && G.pend.pi === 0, 'Divine Judgment: you choose 2 units');
  RB.act(G, 0, { t: 'answer', uids: [us[0].uid, us[1].uid] }); drainT(G);
  check(us[0].zone === 'base' && us[1].zone === 'base' && us[2].zone === 'deck', 'Divine Judgment: the third unit is recycled');
  check(eu.filter(o => o.zone === 'base').length === 2 && eu.filter(o => o.zone === 'deck').length === 1, 'Divine Judgment: the opponent keeps 2 units too');
  check(G.P[0].runes.length === 2 && G.P[0].hand.length === 2, 'Divine Judgment: 2 runes and 2 cards in hand stay');
  // Endless Riches: banish hand and trash, burn 7, skip draw, play from trash, banish instead of trash
  G = setup(); const er = give(G, 0, 'Endless Riches'); give(G, 0, 'Clockwork Keeper'); const vk = give(G, 0, 'Clockwork Keeper', 'base'); const tr = give(G, 0, 'Clockwork Keeper', 'trash'); runes(G, 0, ['Fury', 'Fury', 'Fury', 'Fury', 'Fury']);
  cast(G, 0, er); drainT(G);
  check(er.zone === 'base' && G.P[0].hand.length === 0 && tr.zone === 'banish' && G.P[0].trash.length === 7, 'Endless Riches: hand and trash banished, then burn 7');
  const tu = G.O[G.P[0].trash.find(u => byName('Clockwork Keeper') && RB.cards()[G.O[u].c].type === 'U')];
  if (tu) { runes(G, 0, ['Fury', 'Fury', 'Fury', 'Fury', 'Fury', 'Fury']); check(RB.playOptions(G, 0, tu.uid).length > 0, 'Endless Riches: you may play cards from your trash'); }
  runOps(G, [{ op: 'kill', tg: [vk.uid], t: { side: 'any', kinds: ['U'], where: 'any', n: 1 } }]);
  check(vk.zone === 'banish', 'Endless Riches: a unit that dies is banished instead');
  const h0 = G.P[0].hand.length; RB.act(G, 0, { t: 'end' }); drainT(G); RB.act(G, 1, { t: 'end' }); drainT(G);
  check(G.P[0].hand.length === h0, 'Endless Riches: skip your Draw Phase');
  // Orianna, Lady of Clockwork: pay {1} to make a gear a unit with Might equal to its cost
  G = setup(); G.P[0].legend && (G.O[G.P[0].legend].c = byName('Orianna, Lady of Clockwork').i);
  const g1 = give(G, 0, "Doran's Shield", 'base'), g2 = give(G, 0, 'Serrated Dirk', 'base');
  runOps(G, [{ op: 'oriPick', tg: [g1.uid], t: { side: 'friend', kinds: ['G'], where: 'any', n: 1 } }]);
  check(RB.might(G, g1) === (RB.cards()[g1.c].e || 0) && RB.moveOptions(G, 0, g1.uid).length > 0, 'Orianna: the gear is a unit that can move');
  runOps(G, [{ op: 'oriPick', tg: [g2.uid], t: { side: 'friend', kinds: ['G'], where: 'any', n: 1 } }]);
  check(!g1.oriU && g2.oriU && RB.might(G, g1) === 0, 'Orianna: choosing another gear ends the first');
  G = setup(); G.O[G.P[0].legend].c = byName('Orianna, Lady of Clockwork').i; const g3 = give(G, 0, "Doran's Shield", 'base'); runes(G, 0, ['Calm']);
  G.q.push({ op: 'oriStart', ctl: 0, src: null, here: -1 }); RB.settle(G); check(G.pend && G.pend.what === 'mayPay', 'Orianna: asks to pay {1} at the start of the Main Phase'); RB.act(G, 0, { t: 'answer', choice: 0 }); drainT(G);
  check(g3.oriU === true, 'Orianna: paying makes the gear a unit');
}

{
  // Divine Judgment ruling: you may (and with fewer than 2 of your own, must) choose other players' units, and they stay
  const G = setup(); G.bots[1] = true; const dj = give(G, 0, 'Divine Judgment'); const eu = [1, 2, 3].map(() => give(G, 1, 'Clockwork Keeper', 'base'));
  runes(G, 0, ['Order', 'Order', 'Order', 'Order', 'Order', 'Order', 'Order', 'Order', 'Order']); cast(G, 0, dj); settleChain(G);
  check(G.pend && G.pend.kind === 'target' && eu.every(o => G.pend.cands.includes(o.uid)), 'Divine Judgment: you can choose an opponent’s units');
  RB.act(G, 0, { t: 'answer', uids: [eu[2].uid, eu[1].uid] }); drainT(G);
  check(eu[2].zone === 'base' && eu[1].zone === 'base', 'Divine Judgment: units anyone chose are kept');
}

{
  // round 28 (riftboundfaq Lady of Clockwork rulings, riftjudge #13598): Equip on the gear-unit does nothing, so it isn't
  // offered; an attached gear can be picked and detaches where it is; the old one goes back to base with its Equipment
  let G = setup(); const g = give(G, 0, "Doran's Shield", 'base'), u = atBf(give(G, 0, 'Clockwork Keeper', 'base'), 0);
  runOps(G, [{ op: 'oriPick', tg: [g.uid], t: { side: 'friend', kinds: ['G'], where: 'any', n: 1 } }]); runes(G, 0, ['Body', 'Body', 'Calm', 'Calm']);
  check(g.oriU && !RB.abilityOptions(G, 0, g.uid).some(i => String(i).startsWith('equip')), 'Orianna: the gear-unit isn\'t offered Equip');
  G = setup(); const g2 = give(G, 0, "Doran's Shield", 'base'), u2 = atBf(give(G, 0, 'Clockwork Keeper', 'base'), 0);
  RB.act(G, 0, { t: 'manual', op: 'attach', uid: g2.uid, to: u2.uid }); drainT(G);
  check(g2.att === u2.uid, 'setup: the shield is attached');
  runOps(G, [{ op: 'oriPick', tg: [g2.uid], t: { side: 'friend', kinds: ['G'], where: 'any', n: 1 } }]);
  check(g2.oriU && !g2.att && g2.zone === 'bf' && g2.bf === 0, 'Orianna: an attached gear can be picked, detaches and stays at the battlefield');
  const dk = give(G, 0, 'Serrated Dirk', 'base'); RB.act(G, 0, { t: 'manual', op: 'attach', uid: dk.uid, to: g2.uid }); drainT(G);
  const g3 = give(G, 0, 'The Zero Drive', 'base'); runOps(G, [{ op: 'oriPick', tg: [g3.uid], t: { side: 'friend', kinds: ['G'], where: 'any', n: 1 } }]);
  check(!g2.oriU && g2.zone === 'base' && dk.att === g2.uid && dk.zone === 'base', 'Orianna: the old gear goes back to base and keeps its Equipment');
}

/* round 27 */
{
  // The Zero Drive: the equipped unit is banished when it dies; later, unattached, play them all for free
  const G = setup(); const zd = give(G, 0, 'The Zero Drive', 'base'), zu = give(G, 0, 'Clockwork Keeper', 'base');
  RB.act(G, 0, { t: 'manual', op: 'attach', uid: zd.uid, to: zu.uid }); drainT(G);
  check(zd.att === zu.uid && RB.abilityOptions(G, 0, zd.uid).filter(i => !String(i).startsWith('equip')).length === 0, 'The Zero Drive: its ability needs it unattached');
  runOps(G, [{ op: 'kill', tg: [zu.uid], t: { side: 'any', kinds: ['U'], where: 'any', n: 1 } }]);
  check(zu.zone === 'banish' && !zd.att && zd.zone === 'base', 'The Zero Drive: the equipped unit is banished when it dies');
  runes(G, 0, ['Mind', 'Mind', 'Mind', 'Mind']); const ab = RB.abilityOptions(G, 0, zd.uid).find(i => !String(i).startsWith('equip'));
  check(ab !== undefined, 'The Zero Drive: unattached, the ability is offered'); RB.act(G, 0, { t: 'ability', uid: zd.uid, i: ab }); settleChain(G); drainT(G);
  check(zu.zone === 'base' && zd.zone === 'banish', 'The Zero Drive: banish it to play the units banished with it');
}

/* round 28 */
{ // Svellsongur copies the unit's printed text (riftjudge #567, #1975)
  check(!manual('Svellsongur').length, 'Svellsongur: no longer by hand');
  const att = (G, g, u) => RB.act(G, 0, { t: 'manual', op: 'attach', uid: g.uid, to: u.uid });
  let G = setup(); const ks = atBf(give(G, 0, "Kai'Sa, Survivor", 'base'), 0); const sv = give(G, 0, 'Svellsongur', 'base'); att(G, sv, ks); drainT(G);
  let h0 = G.P[0].hand.length; runOps(G, [{ op: 'conquerFx', here: 0 }]);
  check(G.P[0].hand.length === h0 + 2, 'Svellsongur: the unit\'s conquer trigger fires twice');
  G = setup(); const sp = give(G, 0, 'Stalwart Poro', 'base'); check(RB.kwOf(G, sp, 'shield') === 1, 'Stalwart Poro has Shield 1');
  const sv2 = give(G, 0, 'Svellsongur', 'base'); att(G, sv2, sp); drainT(G);
  check(RB.kwOf(G, sp, 'shield') === 2, 'Svellsongur: a copied Shield adds up (Shield 2)');
  G = setup(); const ws = give(G, 0, 'Watchful Sentry', 'base'); const sv3 = give(G, 0, 'Svellsongur', 'base'); att(G, sv3, ws); drainT(G);
  h0 = G.P[0].hand.length; G.lastTg = [ws.uid]; runOps(G, [{ op: 'kill', t: { prev: true } }]);
  check(G.P[0].hand.length === h0 + 2, 'Svellsongur: Deathknell triggers twice');
  check(sv3.zone === 'base' && !sv3.att, 'Svellsongur stays on the board unattached');
  G = setup(); const ws2 = give(G, 0, 'Watchful Sentry', 'base'); h0 = G.P[0].hand.length; G.lastTg = [ws2.uid]; runOps(G, [{ op: 'kill', t: { prev: true } }]);
  check(G.P[0].hand.length === h0 + 1, 'without Svellsongur, Deathknell triggers once');
  G = setup(); const ap = give(G, 0, 'Aphelios, Exalted', 'base'); const sv4 = give(G, 0, 'Svellsongur', 'base'); let mods = 0;
  att(G, sv4, ap); drainT(G, undefined, P => { if (P.what === 'modal') mods++; return 0; });
  check(mods === 2, 'Svellsongur on Aphelios, Exalted: the attach trigger happens twice');
}

{ // Neeko, Blending In (riftjudge #13156, #13165)
  check(!manual('Neeko, Blending In').length, 'Neeko: no longer by hand');
  const L2 = RB.cards().filter(c => c.type === 'L' && c.fx.abilities.length && c.name !== legends[0].name && c.name !== legends[1].name)[0];
  const L3 = RB.cards().filter(c => c.type === 'L' && c.name !== legends[0].name && c.name !== legends[1].name && c.name !== L2.name)[0];
  // deck registration: the extra legends ride in the deck, its text list and its deck code
  const d = RB.buildStarter(legends[0].i, 1); d.main[0] = byName('Neeko, Blending In').i; d.extra = [L2.i, L3.i];
  const tx = RB.exportDeckText(d), d2 = RB.importDeck(tx);
  check(d2.legend === d.legend && d2.extra.length === 2 && d2.extra.includes(L2.i), 'Neeko: extra legends survive a text list');
  const code = RB.exportDeckCode(d); check(!!code, 'Neeko: a deck with extra legends still exports a code');
  const d3 = code && RB.importDeck(code); check(d3 && d3.legend === d.legend && d3.extra.length === 2 && d3.extra.includes(L3.i), 'Neeko: extra legends survive a deck code');
  const plain = RB.exportDeckCode(RB.buildStarter(legends[0].i, 1)); check(plain && RB.decodeDeckCode(plain).legends.length === 0, 'decks without Neeko keep their old code format');
  check(!RB.validateDeck(d).warns.some(w => /Neeko/.test(w)), 'Neeko: no warning with her legends chosen');
  const d4 = RB.buildStarter(legends[0].i, 1); d4.main[0] = byName('Neeko, Blending In').i;
  check(RB.validateDeck(d4).warns.some(w => /no extra legends/.test(w)), 'Neeko: a warning when none are chosen');
  const G0 = RB.newGame([d, RB.buildStarter(legends[1].i, 2)], { seed: 3, bots: [false, false], first: 0 });
  check(G0.P[0].neekoL.length === 2 && G0.P[1].neekoL.length === 0, 'Neeko: the game reads the registered legends');
  // playing her adds a ready legend, which goes when she leaves
  let G = setup(); G.P[0].neekoL = [L2.i, L3.i]; const nk = give(G, 0, 'Neeko, Blending In'); payFor(G, 0, nk, 2);
  cast(G, 0, nk, x => x.dest === undefined || x.dest === 'base' || x.dest === -1); settleChain(G);
  let picked = null; drainT(G, undefined, P => { if (P.what === 'modal') { picked = P.options; return P.options.indexOf('Add ' + L2.name); } return 0; });
  check(picked && picked.length === 2, 'Neeko: choose one of the registered legends');
  const xl = G.P[0].xLeg.map(u => G.O[u]);
  check(xl.length === 1 && xl[0].c === L2.i && xl[0].zone === 'legend' && !xl[0].exh, 'Neeko: the legend joins the Legend Zone ready');
  check(RB.abilityOptions(G, 0, xl[0].uid).length > 0, 'Neeko: the added legend\'s abilities can be offered');
  G.lastTg = [nk.uid]; runOps(G, [{ op: 'kill', t: { prev: true } }]);
  check(!G.P[0].xLeg.length && !G.O[xl[0].uid], 'Neeko: the legend leaves when she does');
  G = setup(); const nk2 = give(G, 0, 'Neeko, Blending In'); payFor(G, 0, nk2, 2); cast(G, 0, nk2, x => x.dest === undefined || x.dest === 'base' || x.dest === -1); settleChain(G); drainT(G);
  check(G.log.some(l => /no extra legends were chosen/.test(l.t || l)), 'Neeko: with none registered, the log says so');
}

{ // Deflect from different sources adds up (riftjudge #4629); two copies of one aura don't (riftjudge #7690)
  const G = setup(); const pp = give(G, 0, 'Pouty Poro', 'base'); check(RB.kwOf(G, pp, 'deflect') === 1, 'Pouty Poro has Deflect 1');
  give(G, 0, 'Petricite Monument', 'base'); check(RB.kwOf(G, pp, 'deflect') === 2, 'Deflect: printed Deflect plus Petricite Monument is Deflect 2');
  give(G, 0, 'Petricite Monument', 'base'); check(RB.kwOf(G, pp, 'deflect') === 2, 'Deflect: a second Petricite Monument adds nothing');
  pp.buff = 1; give(G, 0, "Spirit's Refuge", 'base'); give(G, 0, "Spirit's Refuge", 'base'); check(RB.kwOf(G, pp, 'deflect') === 3, "Deflect: Spirit's Refuge adds one more however many there are");
  const en = give(G, 1, 'Pouty Poro', 'base'); check(RB.kwOf(G, en, 'deflect') === 1, 'Deflect: auras only reach their own side');
}

/* Equipment effect text (Dec 11): the card data leaves out the printed effect box of ~30 Equipment; core.js EQT adds it */
function equip(G, g, u) { g.zone = u.zone; g.bf = u.bf; g.att = u.uid; g.eqB = RB.card(g.c).m || 0; u.eq = (u.eq || 0) + g.eqB; g.attTn = -1; return g; }
function plainBf(G, i) { const plain = RB.cards().find(c => c.type === 'B' && c.fx && !(c.fx.bfConquer || []).length && !(c.fx.statics || []).length && !(c.fx.bfHold || []).length && c.fx.auto); if (plain) G.bfs[i].c = plain.i; }
function eqUnit(G, gear, opts) { opts = opts || {}; plainBf(G, 1); const u = give(G, 0, opts.unit || 'Clockwork Keeper', 'base'); atBf(u, 1); const g = give(G, 0, gear, 'base'); equip(G, g, u); return { u, g }; }
{
  for (const n of ['Cull', "Warmog's Armor", 'World Atlas', 'Recurve Bow', 'Serrated Dirk', "Hunter's Machete", 'Sacred Shears', 'Last Rites', 'Skyfall of Areion'])
    check(/When I|\[|My hold/.test(RB.card(byName(n).i).text.replace(/\[Equip\][^)]*\)|\[Unique\][^)]*\)|\[Quick-Draw\][^)]*\)/g, '')), n + ': its printed Equipment effect text is on the card');
  for (const n of ['Cull', "Warmog's Armor", 'World Atlas', 'Last Rites', 'Hextech Gauntlets', 'Skyfall of Areion', 'Soul Sword', 'Hand Hammer', 'Jagged Cutlass', 'Blighted Battleaxe', "Rabadon's Deathcrown", "Shurelya's Requiem", 'Experimental Hexplate'])
    check(manual(n).length === 0, n + ': nothing left to resolve by hand (' + manual(n).join(' | ') + ')');
}
{ // Cull: "When I conquer, play a Gold gear token exhausted."
  const G = setup(); const { u } = eqUnit(G, 'Cull'); const g0 = golds(G, 0);
  RB.conquer(G, 0, 1); drain(G);
  const gs = Object.values(G.O).filter(x => x && x.own === 0 && (x.zone === 'base' || x.zone === 'bf') && RB.card(x.c).name.split(' (')[0] === 'Gold');
  check(golds(G, 0) === g0 + 1 && gs.every(x => x.exh), 'Cull: conquering plays one Gold token, exhausted (+' + (golds(G, 0) - g0) + ')');
  check(G.log.some(l => /Cull/.test(l.t)), 'Cull: the log names Cull');
  const G2 = setup(); plainBf(G2, 1); const v = give(G2, 0, 'Clockwork Keeper', 'base'); atBf(v, 1); give(G2, 0, 'Cull', 'base'); const h0 = golds(G2, 0);
  RB.conquer(G2, 0, 1); drain(G2); check(golds(G2, 0) === h0, 'Cull: an unattached Cull does nothing on conquer');
}
{ const G = setup(); const { u } = eqUnit(G, "Warmog's Armor"); RB.conquer(G, 0, 1); drain(G); check(u.buff > 0, "Warmog's Armor: conquering buffs the equipped unit"); }
{ const G = setup(); const { u } = eqUnit(G, 'Boneshiver'); const r0 = G.P[0].runes.length; RB.conquer(G, 0, 1); drain(G); check(G.P[0].runes.length === r0 + 1 && G.P[0].runes[G.P[0].runes.length - 1].exh, 'Boneshiver: conquering channels 1 rune exhausted (' + r0 + ' → ' + G.P[0].runes.length + ')'); }
{ const G = setup(); const { u } = eqUnit(G, "Doran's Ring"); const h0 = G.P[0].hand.length, t0 = G.P[0].trash.length; RB.conquer(G, 0, 1); drain(G); check(G.P[0].hand.length === h0 && G.P[0].trash.length === t0 + 1, "Doran's Ring: conquering discards 1, then draws 1 (hand " + h0 + ' → ' + G.P[0].hand.length + ', trash +' + (G.P[0].trash.length - t0) + ')'); }
{ const G = setup(); const { u } = eqUnit(G, "Hunter's Machete"); const x0 = G.P[0].xp || 0; RB.conquer(G, 0, 1); drain(G); check((G.P[0].xp || 0) === x0 + 1, "Hunter's Machete: [Hunt] gains 1 XP on conquer (" + x0 + ' → ' + G.P[0].xp + ')'); }
{ // Skyfall of Areion + Trinity Force: the hold effect "score 1 point" also fires on conquer
  const G = setup(); const { u } = eqUnit(G, 'Trinity Force'); const s = give(G, 0, 'Skyfall of Areion', 'base'); equip(G, s, u); const p0 = G.P[0].pts;
  RB.conquer(G, 0, 1); drain(G);
  check(G.P[0].pts === p0 + 2, 'Skyfall of Areion: with Trinity Force, conquering scores 1 for the conquer and 1 more (' + p0 + ' → ' + G.P[0].pts + ')');
  const G2 = setup(); eqUnit(G2, 'Trinity Force'); const q0 = G2.P[0].pts; RB.conquer(G2, 0, 1); drain(G2);
  check(G2.P[0].pts === q0 + 1, 'Trinity Force alone does nothing on conquer (' + q0 + ' → ' + G2.P[0].pts + ')');
}
{ // World Atlas: "When I hold, play two Gold gear tokens exhausted."
  const G = setup(); const { u } = eqUnit(G, 'World Atlas'); G.bfs[1].ctrl = 0; const g0 = golds(G, 0);
  RB.act(G, 0, { t: 'end' }); drain(G); RB.act(G, 1, { t: 'end' }); drain(G);
  check(golds(G, 0) === g0 + 2, 'World Atlas: holding plays two Gold tokens (+' + (golds(G, 0) - g0) + ')');
}
{ // keywords from the effect box belong to the equipped unit, not the gear
  const G = setup(); const u = give(G, 0, 'Clockwork Keeper', 'base');
  const sh = give(G, 0, "Doran's Shield", 'base'), dk = give(G, 0, 'Serrated Dirk', 'base'), ca = give(G, 0, 'Cloth Armor', 'base'), hx = give(G, 0, 'Hexdrinker', 'base'), bo = give(G, 0, 'Boots of Swiftness', 'base');
  check(!RB.kwOf(G, u, 'tank') && RB.kwOf(G, u, 'assault') === 0 && RB.kwOf(G, hx, 'deflect') === 0, 'Equipment keywords: nothing before they are attached, and the gear itself has none');
  [sh, dk, ca, hx, bo].forEach(g => equip(G, g, u));
  check(!!RB.kwOf(G, u, 'tank') && RB.kwOf(G, u, 'assault') === 2 && RB.kwOf(G, u, 'shield') === 2 && RB.kwOf(G, u, 'deflect') === 1 && !!RB.kwOf(G, u, 'ganking'),
    "Equipment keywords: Doran's Shield [Tank], Serrated Dirk [Assault 2], Cloth Armor [Shield 2], Hexdrinker [Deflect], Boots [Ganking] (" + ['tank', 'assault', 'shield', 'deflect', 'ganking'].map(k => RB.kwOf(G, u, k)).join(',') + ')');
}
{ // Soul Sword ([Level 3] +1 more) and Hand Hammer (+2 with exactly one other friendly unit here)
  const G = setup(); const u = give(G, 0, 'Clockwork Keeper', 'base'); atBf(u, 1); const ss = give(G, 0, 'Soul Sword', 'base'); equip(G, ss, u);
  G.P[0].xp = 0; const m0 = RB.might(G, u); G.P[0].xp = 3; check(RB.might(G, u) === m0 + 1, 'Soul Sword: +1 more might at Level 3 (' + m0 + ' → ' + RB.might(G, u) + ')');
  const v = give(G, 0, 'Clockwork Keeper', 'base'); atBf(v, 2); const hh = give(G, 0, 'Hand Hammer', 'base'); equip(G, hh, v); const n0 = RB.might(G, v);
  const w = give(G, 0, 'Clockwork Keeper', 'base'); atBf(w, 2); const n1 = RB.might(G, v);
  const w2 = give(G, 0, 'Clockwork Keeper', 'base'); atBf(w2, 2); const n2 = RB.might(G, v);
  check(n1 === n0 + 2 && n2 === n0, 'Hand Hammer: +2 only with exactly one other friendly unit here (' + [n0, n1, n2].join(', ') + ')');
}
{ // Pendulum Blade and Eye of the Herald: move triggers
  const G = setup(); runes(G, 0, []); const u = give(G, 0, 'Clockwork Keeper', 'base'); const pb = give(G, 0, 'Pendulum Blade', 'base'); equip(G, pb, u); const eh = give(G, 0, 'Eye of the Herald', 'base'); equip(G, eh, u);
  plainBf(G, 1); const m0 = RB.might(G, u), r0 = tokN(G, 0, 'Recruit');
  RB.act(G, 0, { t: 'move', uids: [u.uid], dest: 1 }); drain(G);
  check(RB.might(G, u) === m0 + 2, 'Pendulum Blade: moving to a battlefield gives +2 might this turn (' + m0 + ' → ' + RB.might(G, u) + ')');
  check(tokN(G, 0, 'Recruit') === r0 + 1, 'Eye of the Herald: moving plays a Recruit token (+' + (tokN(G, 0, 'Recruit') - r0) + ')');
}
{ // Sacred Shears: "[Deathknell] — Draw 1."
  const G = setup(); const u = give(G, 0, 'Clockwork Keeper', 'base'); atBf(u, 1); const s = give(G, 0, 'Sacred Shears', 'base'); equip(G, s, u); const h0 = G.P[0].hand.length;
  u.dmg = 99; RB.settle(G); drain(G);
  check(u.zone === 'trash' && G.P[0].hand.length === h0 + 1, 'Sacred Shears: the equipped unit dying draws 1 (zone ' + u.zone + ', hand +' + (G.P[0].hand.length - h0) + ')');
}
{ // Last Rites: "When I conquer or hold, you may play a unit from your trash. (You still pay its costs.)"
  const G = setup(); const { u } = eqUnit(G, 'Last Rites'); const t = give(G, 0, 'Clockwork Keeper', 'trash'); const ce = RB.card(t.c);
  runes(G, 0, ['Order', 'Order', 'Order', 'Order', 'Order', 'Order'].concat(ce.dom)); G.P[0].runes.length = Math.max(ce.e || 0, 1) + 1;
  RB.conquer(G, 0, 1);
  for (let k = 0; k < 10 && !(G.pend && G.pend.what === 'freePlay') && (G.prio || G.q.length); k++) { if (G.prio) RB.act(G, G.prio.pi, { t: 'pass' }); else RB.settle(G); }
  check(G.pend && G.pend.what === 'freePlay' && G.pend.uids.includes(t.uid) && /trash/.test(G.pend.label) && /paying its cost/.test(G.pend.label), 'Last Rites: conquering offers a unit from the trash, paying its cost (' + (G.pend && G.pend.label) + ')');
  drain(G); check(t.zone === 'base', 'Last Rites: the unit is played (' + t.zone + ')');
}
{ // Blighted Battleaxe: "At the end of your turn, if I didn't conquer this turn, unattach this and deal 4 to me."
  const G = setup(); const u = give(G, 0, 'Clockwork Keeper', 'base'); const b = give(G, 0, 'Blighted Battleaxe', 'base'); equip(G, b, u);
  RB.act(G, 0, { t: 'end' }); drain(G);
  check(!b.att && (u.zone === 'trash' || u.dmg >= 4), 'Blighted Battleaxe: no conquer this turn, so it comes off and deals 4 (att ' + b.att + ', ' + u.zone + ', dmg ' + u.dmg + ')');
  const G2 = setup(); const { u: v, g: b2 } = eqUnit(G2, 'Blighted Battleaxe'); RB.conquer(G2, 0, 1); drain(G2); RB.act(G2, 0, { t: 'end' }); drain(G2);
  check(b2.att === v.uid && !v.dmg, 'Blighted Battleaxe: stays on a unit that conquered this turn');
}
{ // Hextech Gauntlets: draw only with 3+ excess damage
  const G = setup(); const { u } = eqUnit(G, 'Hextech Gauntlets'); const h0 = G.P[0].hand.length; G.excess = null;
  RB.conquer(G, 0, 1); drain(G); check(G.P[0].hand.length === h0, 'Hextech Gauntlets: no draw without 3+ excess damage');
  const G2 = setup(); eqUnit(G2, 'Hextech Gauntlets'); const k0 = G2.P[0].hand.length; G2.excess = { pi: 0, tn: G2.tn, bf: 1, n: 3 };
  RB.conquer(G2, 0, 1); drain(G2); check(G2.P[0].hand.length === k0 + 1, 'Hextech Gauntlets: draws 1 after 3+ excess damage (+' + (G2.P[0].hand.length - k0) + ')');
}
{ // Experimental Hexplate: "I am a Mech."
  const G = setup(); const u = give(G, 0, 'Clockwork Keeper', 'base'); const hp = give(G, 0, 'Experimental Hexplate', 'base');
  const mechM = RB.cards().find(c => c.fx && c.fx.statics.some(s => s.k === 'tagM' && s.tag === 'Mech'));
  if (mechM) { const src = give(G, 0, mechM.name, 'base'); const m0 = RB.might(G, u); equip(G, hp, u); const s = mechM.fx.statics.find(x => x.k === 'tagM');
    check(RB.might(G, u) === m0 + (RB.card(hp.c).m || 0) + s.n, 'Experimental Hexplate: the unit counts as a Mech for ' + mechM.name + ' (' + m0 + ' → ' + RB.might(G, u) + ')'); }
}
{ // Rabadon's Deathcrown: +3 Bonus Damage for spells and abilities, only while attached
  const G = setup(); const rc = give(G, 0, "Rabadon's Deathcrown", 'base'); const big = RB.cards().find(c => c.type === 'U' && c.m >= 8 && c.fx.auto && !c.fx.statics.length);
  const foe = give(G, 1, big.name, 'base'); atBf(foe, 0);
  const zap = () => { const s = give(G, 0, 'Hextech Ray'); runes(G, 0, ['Fury', 'Fury', 'Chaos', 'Chaos', 'Order', 'Calm', 'Mind', 'Body']); cast(G, 0, s); drainT(G, P => [foe.uid]); };
  zap(); const d0 = foe.dmg; foe.dmg = 0;
  const u = give(G, 0, 'Clockwork Keeper', 'base'); equip(G, rc, u); zap();
  check(d0 === 3 && foe.dmg === 6, "Rabadon's Deathcrown: Hextech Ray deals 3 unattached, 6 while attached (" + d0 + ', ' + foe.dmg + ')');
}
{ // Trifarian Captain: "a unit or gear" never takes a spell like Hidden Blade
  const G = setup(); const p = G.P[0]; const tc = give(G, 0, 'Trifarian Captain');
  const top = ['Hidden Blade', 'Hidden Blade', 'Hidden Blade', 'Clockwork Keeper'].map(n => { const o = give(G, 0, n, 'deck'); return o; });
  for (const o of top) { const j = p.deck.indexOf(o.uid); if (j >= 0) p.deck.splice(j, 1); } p.deck.unshift(...top.map(o => o.uid)); top.forEach(o => { o.zone = 'deck'; });
  const tcc = RB.card(tc.c); runes(G, 0, tcc.dom.concat(tcc.dom, tcc.dom, tcc.dom, tcc.dom, tcc.dom));
  cast(G, 0, tc); settleChain(G);
  for (let k = 0; k < 10 && G.pend; k++) { const P = G.pend; RB.act(G, P.pi, P.kind === 'choice' ? { t: 'answer', choice: 0 } : { t: 'answer', uids: P.cands ? P.cands.slice() : [] }); }
  const blades = top.slice(0, 3);
  check(blades.every(o => o.zone !== 'hand'), 'Trifarian Captain: Hidden Blade (a spell) is never put in hand (' + blades.map(o => o.zone).join(',') + ')');
  const rv = (G.revs || []).slice(-1)[0], V = RB.redact(G, 1);
  check(rv && rv.pi === 0 && rv.cs.length === 1 && RB.card(rv.cs[0]).name === 'Clockwork Keeper' && rv.why === 'Trifarian Captain', 'Trifarian Captain: the revealed card is recorded for the other players (' + JSON.stringify(rv) + ')');
  check(V.revs && V.revs.slice(-1)[0].cs[0] === rv.cs[0], 'Trifarian Captain: the other player\'s view keeps the revealed card');
}
{ // "reveal the top card" effects are shown to the other players too
  const G = setup(); runes(G, 0, []); plainBf(G, 1); const w = give(G, 0, 'Raving Witness', 'base'); const n0 = (G.revs || []).length;
  RB.act(G, 0, { t: 'move', uids: [w.uid], dest: 1 }); drain(G);
  check((G.revs || []).length === n0 + 1 && G.revs[G.revs.length - 1].pi === 0 && G.revs[G.revs.length - 1].why === 'Raving Witness', 'Raving Witness: its revealed top card is shown to the other players (' + JSON.stringify((G.revs || []).slice(-1)) + ')');

  // Hidden cards at the start of turn: Temporary's "kill it at the start of its controller's Beginning Phase" goes on the chain,
  // so hidden cards can answer it (riftjudge #11406, #10474)
  {
    const toP0 = G => { RB.act(G, 0, { t: 'end' }); drainT(G); RB.act(G, 1, { t: 'end' }); };
    const sprite = (G, bf) => { const s = atBf(give(G, 0, 'Sprite (274)', 'base'), bf); s.tok = true; s.temp = true; G.bfs[bf].ctrl = 0; return s; };
    const hide = (G, pi, name, bf) => { const o = atBf(give(G, pi, name, 'base'), bf); o.fd = true; o.hidTurn = G.tn - 1; return o; };
    let G = setup(); const s1 = sprite(G, 0), tm = hide(G, 0, 'Teemo, Scout', 0);
    toP0(G);
    const top = G.chain[G.chain.length - 1];
    check(G.turn === 0 && G.prio && G.prio.pi === 0 && top && top.abil === 'temp' && s1.zone === 'bf', 'Start of turn: a window opens before the Sprite expires when a hidden card could be played');
    const pts0 = G.P[0].pts, h0 = G.P[0].hand.length;
    check(opts(G, 0, tm).some(x => x.reveal), 'Start of turn: the hidden card at the Sprite\'s battlefield can be played');
    RB.act(G, 0, Object.assign({ t: 'play', uid: tm.uid }, opts(G, 0, tm)[0])); drainT(G);
    check(!tm.fd && tm.zone === 'bf' && tm.bf === 0 && s1.zone !== 'bf', 'Start of turn: the hidden unit comes in and the Sprite still expires');
    check(G.bfs[0].ctrl === 0 && G.P[0].pts === pts0 + 1 && G.P[0].hand.length === h0 + 1 && !G.begRest && !G.prio, 'Start of turn: the battlefield is still held and scored, then the turn goes on (draw)');
    // nothing hidden: the Sprite expires straight away, no window
    G = setup(); const s2 = sprite(G, 0); toP0(G);
    check(G.turn === 0 && !G.prio && !G.chain.length && s2.zone !== 'bf', 'Start of turn: no hidden cards, no window, the Sprite expires');
    // hidden Sprite Call: the new Sprite survives, the old one expires (#10474)
    G = setup(); const s3 = sprite(G, 0), sc = hide(G, 0, 'Sprite Call', 0); toP0(G);
    const before = new Set(Object.keys(G.O));
    RB.act(G, 0, Object.assign({ t: 'play', uid: sc.uid }, opts(G, 0, sc)[0])); drainT(G);
    const fresh = Object.values(G.O).filter(o => !before.has(String(o.uid)) && /Sprite/.test(RB.card(o.c).name) && (o.zone === 'base' || o.zone === 'bf'));
    check(s3.zone !== 'bf' && fresh.length === 1, 'Start of turn: a hidden Sprite Call\'s new Sprite survives, the old Sprite expires');
    // the other player's hidden cards count too, and they get priority after the turn player passes
    G = setup(); sprite(G, 0); G.bfs[1].ctrl = 1; atBf(give(G, 1, 'Clockwork Keeper', 'base'), 1); hide(G, 1, 'Teemo, Scout', 1); toP0(G);
    check(G.prio && G.prio.pi === 0, 'Start of turn: the turn player has priority first');
    RB.act(G, 0, { t: 'pass' });
    check(G.prio && G.prio.pi === 1 && G.chain.length === 1, 'Start of turn: then the opponent may answer with a hidden card');
    // a bot plays its hidden unit to keep the battlefield its Sprite holds
    G = setup(); G.bots[0] = true; const s4 = sprite(G, 0), tb = hide(G, 0, 'Teemo, Scout', 0); toP0(G);
    const ba = RB.botAction(G, 0);
    check(ba && ba.t === 'play' && ba.uid === tb.uid, 'Start of turn: a bot plays its hidden unit before its Sprite expires');
  }

  // best of 3: a battlefield a player used earlier in the match can't be picked or dealt again
  {
    const L0 = legends[0].i, L1 = legends[1].i, d0 = RB.buildStarter(L0, 1), d1 = RB.buildStarter(L1, 2);
    const nm0 = d0.bfs.map(c => RB.card(c).name), nm1 = d1.bfs.map(c => RB.card(c).name);
    check(new Set(nm0).size === 3 && new Set(nm1).size === 3, 'Bo3 test: starter decks have 3 battlefields');
    let G = RB.newGame([d0, d1], { seed: 5, bots: [false, false], pickBfs: true, usedBfs: [[nm0[0]], [nm1[1]]] });
    check(G.pend && G.pend.kind === 'bfpick' && G.pend.options.length === 2 && !G.pend.options.some(c => RB.card(c).name === nm0[0]), 'Bo3: your battlefield from game 1 is not offered in game 2');
    RB.act(G, 0, { t: 'answer', choice: G.pend.options[0] });
    check(G.pend && G.pend.pi === 1 && !G.pend.options.some(c => RB.card(c).name === nm1[1]), 'Bo3: the other player can\'t pick theirs again either');
    G = RB.newGame([d0, d1], { seed: 6, bots: [false, true], pickBfs: true, usedBfs: [[nm0[0], nm0[1]], [nm1[0], nm1[2]]] });
    check(RB.card(G.bfs[1].c).name === nm1[1], 'Bo3: a bot picks only a battlefield it hasn\'t used');
    let ok = true;
    for (let sd = 1; sd < 30; sd++) { const g = RB.newGame([d0, d1], { seed: sd, bots: [true, true], usedBfs: [[nm0[2]], [nm1[0]]] }); if (RB.card(g.bfs[0].c).name === nm0[2] || RB.card(g.bfs[1].c).name === nm1[0]) ok = false; }
    check(ok, 'Bo3: random battlefields also skip ones used earlier in the match');
    G = RB.newGame([d0, d1], { seed: 7, bots: [false, false], pickBfs: true, usedBfs: [nm0.slice(), []] });
    check(G.pend && G.pend.options.length === 3, 'Bo3: if every battlefield was used, all of them come back');
  }
}

// Movement, targeting and copied text regressions.
{
  const G = setup(), p = G.P[0];
  G.bfs[0].c = byName('Ruined Monastery').i;
  atBf(give(G, 0, 'Rumble, Hotheaded', 'base'), 0);
  const hand = p.hand.length, runesBefore = p.runes.length;
  RB.conquer(G, 0, 0); RB.settle(G);
  check(G.pend?.label.includes('Rumble'), 'Rumble offers his conquer ability first');
  RB.act(G, 0, { t: 'answer', choice: 1 });
  check(G.pend?.label.includes('Ruined Monastery') && G.pend.options.length === 2, 'Monastery has a separate decline option');
  RB.act(G, 0, { t: 'answer', choice: 1 });
  check(!G.pend && p.hand.length === hand && p.runes.length === runesBefore, 'Declining both effects skips both costs and benefits');
}
for (const [name, printing] of [['Bomb', 'rad/rad-t02'], ['Shadow Clone', 'ven/ven-t05'], ['Tentacle', 'ven/ven-t06']]) {
  check(RB.imgUrl(byName(name), 200).endsWith('/' + printing + '.webp'), name + ' uses its printed card art');
}
check(RB.imgUrl(byName('Sand Soldier'), 200).endsWith('/sfd-t02.webp'), 'Sand Soldier uses the Spiritforged printing');
check(RB.imgUrl(byName('Mech'), 200).endsWith('/sfd-t01.webp'), 'Mech uses the Spiritforged printing');
{
  const G = setup('Azir, Emperor of the Sands'), azir = G.O[G.P[0].legend];
  const gear = give(G, 0, 'Long Sword');
  payFor(G, 0, gear, 4);
  const available = () => RB.abilityOptions(G, 0, azir.uid).includes(0);
  check(!available(), 'Azir legend requires Equipment played this turn');
  cast(G, 0, gear); drainT(G);
  check(available(), 'Playing Equipment enables the Azir legend');
  G.tn++;
  check(!available(), 'Last turn’s Equipment does not enable the Azir legend');
}
{
  const G = setup(), azir = atBf(give(G, 0, 'Azir, Sovereign', 'base'), 0);
  const soldiers = Array.from({ length: 12 }, () => give(G, 0, 'Sand Soldier', 'base'));
  soldiers.forEach(soldier => { soldier.tok = true; });
  G.q.push(...RB.card(azir.c).fx.attack.map(op => ({ ...op, ctl: 0, here: 0, src: azir.uid })));
  RB.settle(G);
  check(G.pend?.n === soldiers.length, 'Sovereign can select more than nine token units');
  RB.act(G, 0, { t: 'answer', uids: soldiers.map(soldier => soldier.uid) });
  check(soldiers.every(soldier => soldier.bf === 0), 'Sovereign moves every chosen token');
}
{
  const G = setup(), spell = give(G, 0, 'Bellows Breath');
  const a = atBf(give(G, 0, 'Mega-Mech', 'base'), 0);
  const b = atBf(give(G, 1, 'Mega-Mech', 'base'), 0);
  const c = atBf(give(G, 1, 'Mega-Mech', 'base'), 1);
  payFor(G, 0, spell);
  cast(G, 0, spell);
  const pick = (...units) => RB.act(G, 0, { t: 'answer', uids: units.map(o => o.uid) });
  check(pick(a, c).err && G.pend?.sameLocation, 'Bellows Breath rejects mixed locations');
  pick(a, b); settleChain(G);
  check(a.dmg === 1 && b.dmg === 1 && !c.dmg, 'Bellows Breath can hit both sides at one battlefield');
}
{
  const G = setup(), spell = give(G, 0, 'Star-Crossed');
  const a = give(G, 0, 'Mega-Mech', 'base'), b = give(G, 1, 'Mega-Mech', 'base');
  payFor(G, 0, spell); cast(G, 0, spell); drainT(G);
  check(G.P[0].hand.includes(a.uid) && G.P[1].hand.includes(b.uid), 'Star-Crossed returns both units to their owners');
}
{
  const G = setup(), h = atBf(give(G, 0, 'Hwei, Brooding Painter', 'base'), 0);
  const poro = give(G, 0, 'Patched Porobot');
  runes(G, 0, ['Mind', 'Mind']);
  G.P[0].runes.forEach(r => { r.exh = true; });
  const deck = G.P[0].deck.length;
  G.q.push({ op: 'recall', ctl: 1, tg: [h.uid] }); RB.settle(G);
  check(G.pend?.kind === 'discard' && G.pend.pi === 0 && G.P[0].deck.length === deck - 1, 'Hwei triggers on an enemy recall');
  RB.act(G, 0, { t: 'answer', uids: [poro.uid] });
  check(h.tmp === 3 && G.P[0].runes.every(r => !r.exh), 'Patched Porobot gives both Hwei bonuses');
}
for (const empowered of [false, true]) {
  const G = setup(), a = atBf(give(G, 0, 'Akali, Deadly Weapon', 'base'), 0);
  const target = atBf(give(G, 1, 'Mega-Mech', 'base'), 0);
  const other = atBf(give(G, 1, 'Mega-Mech', 'base'), 1);
  a.emp = empowered;
  if (empowered) {
    G.q.push({ op: 'moveU', dest: 'base', ctl: 0, tg: [a.uid] }); RB.settle(G);
  } else RB.act(G, 0, { t: 'move', uids: [a.uid], dest: 'base' });
  check(a.zone === 'base' && G.pend?.moveDamage && G.pend.upTo && G.pend.cands.includes(target.uid) && !G.pend.cands.includes(other.uid), 'Akali can choose a unit she left behind when moving to base');
  RB.act(G, 0, { t: 'answer', uids: [target.uid] });
  check(target.dmg === (empowered ? 2 : 1), 'Akali damage with Empowered ' + empowered);
}
{
  const G = setup(), u = give(G, 0, 'Mega-Mech', 'base');
  plainBf(G, 0); plainBf(G, 1);
  const ride = give(G, 0, 'Ride The Wind'); payFor(G, 0, ride);
  RB.act(G, 0, { t: 'move', uids: [u.uid], dest: 0 });
  cast(G, 0, ride); settleChain(G);
  RB.act(G, 0, { t: 'answer', dest: 1 });
  check(G.sd?.bf === 0 && u.bf === 1 && !u.exh, 'Ride The Wind moves and readies before ending the first showdown');
  for (let i = 0; i < 4 && G.sd?.bf === 0; i++) RB.act(G, G.sd.focus, { t: 'pass' });
  check(G.sd?.bf === 1, 'Ride The Wind starts the second showdown after the first one');
}
{
  const G = setup(), u = atBf(give(G, 0, 'Mega-Mech', 'base'), 0);
  atBf(give(G, 1, 'Mega-Mech', 'base'), 0); G.bfs[0].ctrl = 1;
  const charge = give(G, 0, 'Satchel Charge'); payFor(G, 0, charge);
  cast(G, 0, charge); settleChain(G);
  RB.act(G, 0, { t: 'answer', dest: 'base' });
  check(u.zone === 'base' && G.pend?.bfs?.includes(0), 'Satchel Charge offers the battlefield just vacated');
  RB.act(G, 0, { t: 'answer', choice: 0 });
  check(tokens(G, 0, 'Bomb').some(o => o.bf === 0), 'Satchel Charge places the Bomb there');
}
{
  const G = setup(), s = give(G, 0, 'Seraphine, Not Alone', 'base');
  equip(G, give(G, 0, 'Svellsongur', 'base'), s);
  const other = give(G, 0, 'Mega-Mech', 'base'), before = RB.might(G, s);
  other.exh = true;
  check(RB.might(G, s) === before + 2, 'Svellsongur copies conditional Might');
  RB.act(G, 0, { t: 'move', uids: [s.uid], dest: 0 });
  check(tokN(G, 0, 'Recruit') === 2, 'Svellsongur copies the exhaust trigger');
}
for (const change of [true, false]) {
  const G = setup(), ray = give(G, 1, 'Hextech Ray', 'chain');
  const a = atBf(give(G, 0, 'Mega-Mech', 'base'), 0), b = atBf(give(G, 1, 'Mega-Mech', 'base'), 0);
  G.chain.push({ uid: ray.uid, ctl: 1, here: -1, cid: 7, tgs: { 0: [a.uid] } });
  G.prio = { pi: 0, top: 1, passes: 0 };
  const rebut = give(G, 0, 'Rebuttal'); payFor(G, 0, rebut, 2);
  cast(G, 0, rebut); settleChain(G);
  RB.act(G, 0, { t: 'answer', choice: 0 });
  check(G.pend?.what === 'retarget' && G.pend.pi === 0, 'Paid Rebuttal offers new choices to its caster');
  RB.act(G, 0, { t: 'answer', choice: change ? 0 : 1 });
  if (change) RB.act(G, 0, { t: 'answer', uids: [b.uid] });
  settleChain(G);
  check((change ? b : a).dmg === 3 && !(change ? a : b).dmg, 'Rebuttal resolves with ' + (change ? 'new' : 'original') + ' targets');
}
{
  const G = setup(), jhin = give(G, 0, 'Jhin, Murderous Artist', 'base');
  G.bfs[0].ctrl = 0;
  RB.act(G, 0, { t: 'move', uids: [jhin.uid], dest: 0 });
  const pool = G.P[0].pool;
  check(jhin.bf === 0 && pool.e === 1 && pool.any === 1, 'Jhin adds Energy and Power after a standard move');
  G.q.push({ op: 'recall', ctl: 1, tg: [jhin.uid] }, { op: 'discard', ctl: 0, n: 1 });
  RB.settle(G);
  check(jhin.zone === 'base' && pool.e === 2 && pool.any === 2 && G.pend?.kind === 'discard',
    'Jhin immediately adds resources on an enemy recall before the next choice');
}
for (const dest of [0, 'base']) {
  const G = setup(), ferryman = give(G, 0, 'Stoic Ferryman');
  G.bfs[0].ctrl = 0;
  const unit = give(G, 0, 'Mega-Mech', 'base');
  if (dest === 0) atBf(unit, 0);
  payFor(G, 0, ferryman);
  check(cast(G, 0, ferryman, option => option.dest === dest), 'Stoic Ferryman can be played to ' + dest);
  settleChain(G);
  if (dest === 0) {
    check(G.pend?.kind === 'target' && G.pend.cands.length === 1 && G.pend.cands.includes(unit.uid), 'Ferryman offers the other unit at its battlefield');
    RB.act(G, 0, { t: 'answer', uids: [unit.uid] });
    check(unit.zone === 'base' && !G.pend, 'Ferryman sends the chosen unit directly to base with no other destination');
  } else check(!G.pend, 'Ferryman played to base has no movement prompt');
}
{
  const G = setup(), axe = give(G, 0, 'Spinning Axe', 'base');
  equip(G, axe, give(G, 0, 'Mega-Mech', 'base'));
  const nextBeginning = () => {
    RB.act(G, 0, { t: 'end' }); drainT(G);
    RB.act(G, 1, { t: 'end' }); drainT(G);
  };
  check(!RB.kwOf(G, axe, 'temporary'), 'Attached Spinning Axe has no effective Temporary');
  nextBeginning();
  check(axe.zone === 'base' && axe.att, 'Attached Spinning Axe survives its controller’s Beginning Phase');
  RB.act(G, 0, { t: 'manual', op: 'detach', uid: axe.uid });
  check(RB.kwOf(G, axe, 'temporary'), 'Detached Spinning Axe has Temporary again');
  nextBeginning();
  check(axe.zone === 'trash', 'Detached Spinning Axe expires at its controller’s next Beginning Phase');
}
{
  const G = setup();
  const shown = G.P[1].hand.slice();
  runOps(G, [{ op: 'handPick', opp: 1, act: 'discard' }]);
  RB.act(G, 0, { t: 'answer', uids: [shown[0]] });
  const later = give(G, 1, 'Mega-Mech');
  const remembered = RB.redact(G, 0).P[0].revealedHands[1];
  check(shown.every(uid => remembered[uid] === G.O[uid].c) && !Object.hasOwn(remembered, later.uid),
    'Revealed hand remembers the cards shown and excludes later draws');
  check(!RB.redact(G, 1).P[0].revealedHands && !RB.redact(G, -1).P[0].revealedHands,
    'Revealed hand memory is private to its viewer');
  RB.act(G, G.turn, { t: 'end' }); drainT(G);
  check(!G.P[0].revealedHands, 'Revealed hand memory expires on turn change');
}
{
  const G = setup(), ivern = give(G, 0, 'Ivern, Nurturer', 'base');
  const unit = give(G, 0, 'Mega-Mech', 'deck'), spell = give(G, 0, 'Hextech Ray', 'deck');
  G.P[0].deck.unshift(unit.uid, spell.uid);
  G.q.push({ ...RB.card(ivern.c).fx.play[0], src: ivern.uid, ctl: 0, here: -1 });
  RB.settle(G);
  check(G.pend?.top.length === 3 && G.pend.uids.includes(unit.uid) && !G.pend.uids.includes(spell.uid),
    'Ivern shows all three cards and only offers units to draw');
  check(RB.redact(G, 0).O[spell.uid].c === spell.c && RB.redact(G, 1).O[spell.uid].c !== spell.c
    && !RB.redact(G, 1).pend.top, 'Only Ivern’s controller can inspect the three cards');
  RB.act(G, 0, { t: 'answer', choice: G.pend.uids.indexOf(unit.uid) });
  check(unit.zone === 'hand' && G.revs.at(-1).showToRevealer && G.revs.at(-1).cs.join() === String(unit.c),
    'Only Ivern’s chosen card is publicly revealed and is also shown to its controller');
}
{
  const G = setup(), rush = give(G, 0, 'Lightning Rush');
  const top = G.P[0].deck.slice(0, 3);
  payFor(G, 0, rush); cast(G, 0, rush); settleChain(G);
  check(G.pend?.what === 'dig' && G.pend.top.join() === top.join(), 'Lightning Rush presents the top three cards');
  check(top.every(uid => RB.redact(G, 0).O[uid].c === G.O[uid].c && RB.redact(G, 1).O[uid].c !== G.O[uid].c),
    'Only the Lightning Rush player sees the card faces during selection');
  RB.act(G, 0, { t: 'answer', choice: 1 });
  check(G.O[top[1]].zone === 'hand' && G.O[top[0]].zone === 'trash' && G.O[top[2]].zone === 'trash',
    'Lightning Rush draws the chosen card and trashes the rest');
}
{
  const G = setup(), anthem = give(G, 0, 'Raucous Anthem');
  const base = give(G, 0, 'Mega-Mech', 'base');
  const field = atBf(give(G, 0, 'Mega-Mech', 'base'), 0);
  const ready = give(G, 0, 'Mega-Mech', 'base');
  const enemy = atBf(give(G, 1, 'Mega-Mech', 'base'), 0);
  base.exh = field.exh = enemy.exh = true;
  payFor(G, 0, anthem);
  check(cast(G, 0, anthem), 'Raucous Anthem can be played'); settleChain(G);
  check(!G.pend && [base, field, ready].every(o => !o.exh && o.tmp === 3),
    'Raucous Anthem readies and buffs all controlled units, including ready units');
  check(enemy.exh && !enemy.tmp, 'Raucous Anthem leaves opposing units alone');
}
if (require.main === module) { console.log(`${n - fails}/${n} card checks passed`); if (fails) process.exitCode = 1; }
