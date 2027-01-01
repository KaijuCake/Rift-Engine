// The fuller why: every reason is about something in view, passed the take-it-away test, and reads as plain sentences.
// Run: node test/why.js
const RB = require('../engine.js'); RB.loadDB(require('../cards.json')); const RV = require('../review-core.js'), W = require('../review-words.js');
RV.init(RB, require('../review-model.js')); W.init(RB, RV);
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const L = RB.cards().filter(c => c.type === 'L');
const at = g => { const r = RV.rng(g * 7919 + 5), pick = () => L[Math.floor(r() * L.length)].i, G = RB.newGame([RB.buildStarter(pick(), 1 + Math.floor(r() * 1e6)), RB.buildStarter(pick(), 1 + Math.floor(r() * 1e6))], { seed: g * 31 + 7, bots: [true, true], names: ['You', 'Bot'] }), want = 3 + g % 7; let k = 0;
  while (G.win === null && k++ < 3000) { if (G.tn >= want && RB.actor(G) === 0 && G.turn === 0 && !G.pend && !G.prio && !G.sd && RV.options(G, 0).length > 2) return G; if (!RB.botStep(G)) break; } return null; };
const bads = [], keys = new Set(); let n = 0, clear = 0, off = 0, same = 0, tried = 0;
for (let g = 41; g < 53; g++) {
  const G = at(g); if (!G) continue; const V = JSON.stringify(RV.seatView(G, 0)), know = { lists: { 0: RV.listOf(G, 0) } }, W0 = RV.world(V, 0, know, 5), seen = RV.sight(W0, 0), xs = RV.options(W0, 0);
  if (seen.en.some(u => G.O[u].fd || G.O[u].c === RB.hiddenIdx()) || seen.my.concat(seen.en).some(u => !['base', 'bf'].includes(G.O[u].zone)) || seen.hand.some(u => G.O[u].own !== 0)) off++;
  { // taking back something that didn't happen changes nothing
    const o = { turns: 4, eps: 0.08, measure: true, seen }, h = RV.hash(g, 9), a = RV.tryOption(V, 0, know, xs[0], h, o); if (!a.err) for (const c of G.bfs.map((b, i) => ['m' + i, a.x['cq' + i] || a.x['ho' + i]]).concat(G.bfs.map((b, i) => ['o' + i, a.x['oc' + i] || a.x['oh' + i]]), seen.my.concat(seen.en).map(u => ['l' + u, a.x['ml' + u] || a.x['el' + u]]))) { const b = RV.tryOption(V, 0, know, xs[0], h, Object.assign({ cut: c[0] }, o)); tried++; if (!c[1] && Math.abs(a.v - b.v) > 1e-9) bads.push('changed by ' + c[0]); else same++; } }
  for (const hint of [false, true]) {
    const played = hint ? undefined : xs[(g * 5) % xs.length], r = W.report({ V, seat: 0, know, played, seed: g, cfg: { look: 6, keep: 3, mid: 10, midTurns: 3, final: 60, finalTurns: 5 } }), b = r.because; if (!b) continue;
    n++; if (b.clear) clear++; const t = [b.first].concat(...W.parts(b, hint).map(p => p[1])), all = t.join(' ');
    if (t.some(x => !/^[A-Z“].*[.]$/.test(x) || /undefined|NaN|null|\bonly (?:every|nearly)|—|–|  /.test(x))) bads.push('wording: ' + all);
    const vis = new Set(Object.values(G.O).filter(o => (o.own === 0 || ['base', 'bf', 'trash', 'legend', 'champ', 'banish'].includes(o.zone)) && !o.fd).map(o => W.nm(o))); // what this seat can see
    for (const o of Object.values(G.O)) if (o.own === 1 && (o.fd || ['hand', 'deck'].includes(o.zone)) && !vis.has(W.nm(o)) && W.nm(o).length > 3 && !W.label(W0, 0, r.sug.a).includes(W.nm(o)) && all.includes(W.nm(o))) bads.push('names a hidden card: ' + W.nm(o));
  }
}
ok(n >= 6 && clear > 0, `${n} suggestions explained, ${clear} with a reason that passed the test`);
ok(!off, 'reasons are only looked for among cards in view');
ok(tried > 20 && !bads.some(x => /changed/.test(x)), `taking back something that never happened changes nothing (${same} of ${tried} the same)`);
ok(!bads.length, 'plain sentences, no hidden card named' + (bads.length ? ': ' + bads.slice(0, 3).join(' || ') : ''));

/* the words for each kind of reason, on a board made for it */
{ const G = at(44), u = Object.values(G.O).find(o => o.own === 0 && o.zone === 'hand').uid, m = (k, a, b) => [k, { a, b, z: 9 }], S = (L, ...ms) => ({ ex: { m: Object.fromEntries(ms), L } }), bf0 = W.bf(G, 0);
  const x = W.because(G, 0, S([{ k: 'm0' }, { k: 'o1' }], m('cq0', 1, 0), m('ho0', 0.9, 0), m('oh1', 0.1, 0.8)), null, null, false);
  ok(x.first === `You score about 1.9 points at ${bf0} by the start of your next turn, against 0 after your play.`, 'points: ' + x.first);
  ok(x.stops[0] === `Your opponent scores at ${W.bf(G, 1)} before your next turn only 10% of the time.` && x.short[0] === `It lets your opponent score at ${W.bf(G, 1)} before your next turn 80% of the time.`, 'what it stops, and the other side of it: ' + x.short[0]);
  const y = W.because(G, 0, S([{ k: 'p' + u }], m('pl' + u, 0.94, 0)), null, null, true); ok(/^You also get to play .* this turn about 90% of the time, against 0% with the next best play\.$/.test(y.first), 'a hint rounds its shares: ' + y.first);
  // points at one battlefield are no reason by themselves when the other play scores at another
  const sw = W.because(G, 0, S([{ k: 'm0', off: ['m1'] }], m('cq0', 1, 0), m('ho0', 0.8, 0), m('cq1', 0, 1), m('ho1', 0, 0.2)), null, null, true);
  ok(sw.first === `You score about 1.8 points by the start of your next turn, mostly at ${bf0}, against 1.2 with the next best play, mostly at ${W.bf(G, 1)}.` && !sw.short.length, 'a swap names both sides: ' + sw.first);
  const ru = W.because(G, 0, S([{ k: 'r' }], m('myR', 5, 4)), null, null, false);
  ok(ru.first === 'You have 5 runes when your next turn starts, against 4 after your play.' && ru.short[0] === 'It leaves you with 4 runes when your next turn starts.', 'a rune given up: ' + ru.short[0]);
  const z = W.because(G, 0, S([]), null, null, false); ok(z.first === 'No clear reason stands out: it came out ahead a little in several ways.' && !z.clear && !W.parts(z, false).length, 'says so when no reason stands out');
}
console.log(fails ? `${fails} FAILED` : 'All why checks passed'); process.exit(fails ? 1 : 0);
