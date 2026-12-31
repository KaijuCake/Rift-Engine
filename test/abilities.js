// Dec 31, Ken: "when heimerdinger can use multiple abilities, properly label which one is which"
// Usage: node test/abilities.js
const { RB, check, setup, give } = require('./cards.js');
let n0 = 0; const ok = (c, m) => { n0++; check(c, m); if (c) console.log('ok   ' + m); };
const tapAb = c => c.type === 'U' && (c.fx.abilities || []).some(a => a.cost.tap && a.text) && !c.fx.statics.some(s => s.k === 'heimer');
{
  const G = setup();
  const h = give(G, 0, 'Heimerdinger, Inventor', 'base');
  const donors = RB.cards().filter(tapAb).slice(0, 2).map(c => give(G, 0, c.name, 'base'));
  const own = RB.card(h.c).fx.abilities.length, opts = RB.abilityOptions(G, 0, h.uid);
  const borrowed = opts.filter(i => !String(i).startsWith('equip') && i >= own);
  ok(borrowed.length >= 2, `Heimerdinger has the {T} abilities of ${donors.map(d => RB.card(d.c).name).join(' and ')} (${borrowed.length})`);
  const infos = borrowed.map(i => RB.abilityInfo(G, h.uid, i));
  ok(infos.every(x => x && x.text && x.from), 'each borrowed ability has its own text and the card it comes from');
  const mine = Object.values(G.O).filter(o => o.ctl === 0 && o.uid !== h.uid && (o.zone === 'base' || o.zone === 'bf' || o.zone === 'legend')).map(o => RB.card(o.c).name);
  ok(infos.every(x => mine.includes(x.from)), `each source is a card of yours on the board: ${infos.map(x => x.from).join(', ')}`);
  ok(new Set(infos.map(x => x.from + x.text)).size === infos.length, 'no two choices read the same');
  ok(RB.abilityInfo(G, donors[0].uid, RB.card(donors[0].c).fx.abilities.findIndex(a => a.cost.tap)).from === null, "a card's own ability has no source");
}
console.log(`${n0} ability-label checks run`);
