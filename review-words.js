/* Game review and hints: the words. Turns an action into a short label, and a comparison into plain sentences.
   Every sentence rests on something counted in the simulated games or readable on the board. */
(function (root) {
'use strict';
let RB = root.RB, RV = root.RV;
function init(rb, rv) { RB = rb; RV = rv; }
const list = xs => xs.length < 2 ? (xs[0] || '') : xs.slice(0, -1).join(', ') + ' and ' + xs[xs.length - 1];
const nm = o => !o ? 'a card' : o.fd ? 'a hidden card' : RV.short(RV.card(o.c).name);
const bf = (G, i) => { const b = G.bfs[i]; return b ? RV.card(b.c).name : 'a battlefield'; };
const plain = s => String(s || '').replace(/([+-]\d+) \{M\}/g, '$1 might').replace(/(\d+) \{M\}/g, '$1-might').replace(/\{M\}/g, 'might').replace(/\{A\}/g, '1 power').replace(/\{T\}/g, 'exhaust').replace(/\{(\d+)\}/g, '$1 energy').replace(/\{(\w+)\}/g, '$1').replace(/\[([^\]]+)\]/g, '$1').replace(/\s+/g, ' ').trim();
const cut = (s, n) => { s = plain(s); return s.length <= n ? s : s.slice(0, n).replace(/\s+\S*$/, '') + '…'; };
function group(os) { const m = new Map(); for (const o of os) { const k = nm(o); m.set(k, (m.get(k) || 0) + 1); } return list([...m].map(([k, n]) => n > 1 ? `${n} ${k}s` : k)); }
/* what an ability does, without its cost: "{1}, exhaust me: Draw 1." -> "draw 1" */
function abilText(o, i) {
  const c = o && RV.card(o.c), ab = c && c.fx && (c.fx.abilities || [])[i]; if (!ab || !ab.text) return '';
  let t = plain(ab.text); const k = t.indexOf(':'); if (k >= 0 && k < t.length - 3) t = t.slice(k + 1).trim();
  t = cut(t.replace(/\.$/, ''), 60); return /^[A-Z][a-z]/.test(t) ? t[0].toLowerCase() + t.slice(1) : t;
}
/* a short name for what an action does. G is the position before it, pi the seat doing it. */
function label(G, pi, a) {
  const P = G.pend, O = u => G.O[u];
  if (a.t === 'answer' && P) {
    const us = (a.uids || []).map(O).filter(Boolean);
    switch (P.kind) {
      case 'first': return a.first === false ? 'Go second' : 'Go first';
      case 'bfpick': return 'Use ' + RV.card(+a.choice).name;
      case 'mull': return us.length ? `Swap ${group(us)}` : 'Keep the opening hand';
      case 'discard': return us.length ? `Discard ${group(us)}` : 'Discard';
      case 'choice': return cut((P.options || [])[a.choice] || 'Choose', 70);
      case 'target': return a.auto ? 'Pick a target' : us.length ? `Choose ${group(us)}${us.length === 1 && us[0].zone === 'bf' ? ' at ' + bf(G, us[0].bf) : ''}` : 'Choose nothing';
      case 'equip': return us.length ? `Attach to ${group(us)}` : 'Attach';
      case 'dest': return a.dest === 'base' ? 'Send to base' : a.dest === undefined ? 'Choose a place' : `Send to ${bf(G, a.dest)}`;
      case 'showoff': return us.length ? `Show off ${group(us)}` : "Don't show off";
      case 'handpick': return us.length ? `Take ${group(us)}` : 'Take nothing';
      case 'predict': { const r = (a.recycle || []).map(O).filter(Boolean); return a.auto ? 'Sort the top cards' : r.length ? `Send ${group(r)} to the bottom` : 'Keep the top as it is'; }
      case 'dmg': return a.order && a.order.length ? `Deal damage to ${nm(O(a.order[0]))} first` : 'Deal combat damage in the usual order';
      case 'moveEq': return 'Move equipment';
    }
    return 'Choose';
  }
  switch (a.t) {
    case 'play': {
      const o = O(a.uid), c = o ? RV.card(o.c) : null, n = c ? RV.short(c.name) : 'a card', ex = [];
      if (a.hide) return `Hide ${n} at ${bf(G, a.dest)}`;
      if (a.accel) ex.push('ready right away');
      if (a.addl || a.vu || a.vk) ex.push('with the extra cost');
      if (a.repeat) ex.push('repeated');
      if (a.flow) ex.push('from the trash');
      const to = c && c.type === 'U' ? (a.dest === 'base' || a.dest === undefined ? ' to base' : ` at ${bf(G, a.dest)}`) : '';
      return `${a.reveal ? 'Reveal' : 'Play'} ${n}${to}${ex.length ? ' (' + ex.join(', ') + ')' : ''}`;
    }
    case 'move': return `Move ${group((a.uids || []).map(O).filter(Boolean))} to ${a.dest === 'base' ? 'base' : bf(G, a.dest)}`;
    case 'ability': {
      const o = O(a.uid); if (String(a.i).startsWith('equip')) return `Equip ${nm(o)}`;
      const inf = G && RB && RB.abilityInfo ? RB.abilityInfo(G, a.uid, a.i) : null; // Heimerdinger: a borrowed ability says whose it is
      if (inf && inf.from) { let t = plain(inf.text); const k = t.indexOf(':'); if (k >= 0 && k < t.length - 3) t = t.slice(k + 1).trim(); t = cut(t.replace(/\.$/, ''), 60); return `Use ${nm(o)} with ${inf.from.split(',')[0]}'s ability: ${/^[A-Z][a-z]/.test(t) ? t[0].toLowerCase() + t.slice(1) : t}`; }
      const t = abilText(o, a.i); return t ? `Use ${nm(o)}: ${t}` : `Use ${nm(o)}'s ability`;
    }
    case 'bfAbility': return `Use ${bf(G, a.bf)}`;
    case 'pass': return G.sd && !G.prio ? 'Pass focus' : 'Pass';
    case 'end': return 'End turn';
    case 'rune': return 'Tap a rune';
    case 'manual': return 'Fix the board by hand';
  }
  return 'Play';
}
/* the card that stands for an action in the timeline, or -1 */
function face(G, a) {
  const o = a.uid ? G.O[a.uid] : (a.uids && a.uids.length ? G.O[a.uids[0]] : null);
  if (o) return o.c; if (a.t === 'bfAbility' && G.bfs[a.bf]) return G.bfs[a.bf].c;
  return -1;
}
const PH = { mull: 'Opening hand', bfpick: 'Setup', roll: 'Setup' };
function phase(G) { if (G.pend && PH[G.pend.kind]) return PH[G.pend.kind]; if (PH[G.phase]) return PH[G.phase]; if (G.sd) return 'Showdown'; if (G.prio) return 'Response'; return 'Main phase'; }

/* why the suggested line did better: up to 3 sentences from what was counted at the end of each simulated line.
   d: { key: { a: mean with the suggestion, b: mean with the played option, z } }, G: the position */
const pct = x => Math.round(100 * x) + '%';
const whole = x => Math.round(x);
const one = x => (Math.round(x * 10) / 10).toFixed(1).replace(/\.0$/, '');
function why(G, seat, m, hint) {
  if (!m) return [];
  const out = [], rank = [], z = k => m[k] ? Math.abs(m[k].z) : 0, d = k => m[k] ? m[k].a - m[k].b : 0;
  // good: which way the difference has to go to speak for the suggestion; least: smaller differences aren't worth a sentence
  const put = (k, w, least, good, t) => { if (z(k) >= 1.96 && Math.abs(d(k)) >= least) rank.push([Math.sign(d(k)) === good ? 0 : 1, -Math.abs(d(k)) * w, t]); };
  const vs = hint ? 'with the next best play' : 'after your play', other = hint ? 'the next best play' : 'your play';
  const nx = 'over the next few turns';
  put('iWin', 9, 0.03, 1, () => `It wins the game for you ${nx} ${pct(m.iWin.a)} of the time, against ${pct(m.iWin.b)} ${vs}.`);
  put('theyWin', 9, 0.03, -1, () => `Your opponent wins ${nx} ${pct(m.theyWin.a)} of the time, against ${pct(m.theyWin.b)} ${vs}.`);
  put('myPts', 2.2, 0.25, 1, () => `It scores you ${one(m.myPts.a)} points on average ${nx}, against ${one(m.myPts.b)} ${vs}.`);
  put('opPts', 2.2, 0.25, -1, () => `It holds your opponent to ${one(m.opPts.a)} points on average ${nx}, against ${one(m.opPts.b)} ${vs}.`);
  G.bfs.forEach((b, i) => { const k = 'hold' + i; put(k, 1.6, 0.1, 1, () => `A few turns on, you hold ${bf(G, i)} more often: ${pct(m[k].a)} of the time, against ${pct(m[k].b)} ${vs}.`); });
  put('myM', 0.12, 1.5, 1, () => `A few turns on, you have more might on the board: about ${whole(m.myM.a)}, against ${whole(m.myM.b)} ${vs}.`);
  put('opM', 0.12, 1.5, -1, () => `A few turns on, your opponent has less might on the board: about ${whole(m.opM.a)}, against ${whole(m.opM.b)} ${vs}.`);
  put('myH', 0.35, 0.5, 1, () => `A few turns on, you have more cards in hand: ${one(m.myH.a)} on average, against ${one(m.myH.b)} ${vs}.`);
  put('opH', 0.35, 0.5, -1, () => `A few turns on, your opponent has fewer cards in hand: ${one(m.opH.a)} on average, against ${one(m.opH.b)} ${vs}.`);
  rank.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  for (const [bad, , t] of rank) if (!bad && out.length < 3) out.push(t());
  if (!out.length) out.push(hint ? 'No single thing decides it: it came out ahead a little in several ways.' : `No single thing decides it: it came out ahead of ${other} a little in several ways.`);
  return out;
}
/* what the rules of scoring say about this position, when it matters to the choice */
function notes(G, seat) {
  const out = [], need = G.target - RB.teamScore(G, seat), op = RB.opponents(G, seat).map(q => G.target - RB.teamScore(G, q));
  if (G.P.length === 2 && G.turn === seat && need === 1 && !G.sd) out.push('You are one point from winning. Conquering only wins if you have scored every battlefield this turn; holding one at the start of your turn wins too.');
  if (G.P.length === 2 && Math.min(...op) <= G.bfs.filter(b => b.ctrl !== null && RB.isEnemy(G, b.ctrl, seat)).length && Math.min(...op) > 0) out.push('Your opponent wins at the start of their next turn if they keep the battlefields they hold.');
  return out;
}
/* everything a screen needs about one decision, in plain data: runs the study, then puts words to it.
   job: { V, seat, know, played?, seed, cfg }. onTick(runs) is called as it goes; return true from it to stop. */
function report(job, onTick) {
  const g = RV.study(job); let r;
  for (;;) { r = g.next(); if (r.done) break; if (onTick && onTick(r.value.runs)) return null; }
  return words(job, r.value);
}
function words(job, s) {
  const G = RV.world(typeof job.V === 'string' ? job.V : JSON.stringify(job.V), job.seat, job.know, 5), seat = job.seat;
  const out = { grade: s.grade, sure: s.sure, gap: s.gap || 0, lo: s.lo || 0, hi: s.hi || 0, win: s.win, se: s.winSe !== undefined ? s.winSe : s.se || 0, playedWin: s.playedWin, decided: !!s.decided, mine: !!s.mine, lead: s.lead, leadSe: s.leadSe, n: s.n, runs: s.runs, nopt: 0, f: s.f || 0, ms: s.ms, opts: [], why: [], notes: [], sug: null, you: null };
  const say = o => ({ t: label(G, seat, o.a), c: face(G, o.a), win: o.m, se: o.se, final: o.final, played: !!o.played, best: !!o.best });
  out.opts = (s.opts || []).map(say);
  if (G.P.length === 2 && typeof s.win === 'number') { const w = RV.fair(s.win, out.se, Math.max(10, s.f || 40)); out.win = w.win; out.se = w.se; }
  const best = (s.opts || []).find(o => o.best), you = (s.opts || []).find(o => o.played);
  if (you) out.you = Object.assign(say(you), { next: chain(job, you.a) });
  if (best && !out.mine) out.sug = Object.assign(say(best), { next: chain(job, best.a), a: best.a });
  if (s.why) out.why = why(G, seat, s.why, !job.played);
  out.notes = notes(G, seat);
  // the play was fine because a better one could still follow it: name that one
  const next = s.after !== null && s.after !== undefined && s.saved >= 3 && (s.opts || []).find(o => o.i === s.after); if (next) out.after = label(G, seat, next.a);
  return out;
}
/* one way a line can go on: the next few steps in a sample game */
function chain(job, a) {
  return RV.follow(Object.assign({ label: (G, p, x) => label(G, p, x) }, job), a, 5).filter(x => !/^Deal combat damage/.test(x.text)).slice(0, 4).map(x => ({ pi: x.pi, t: x.text }));
}
const API = { init, report, words, label, face, phase, why, notes, plain, bf, nm, list };
if (typeof module !== 'undefined' && module.exports) module.exports = API; else root.RVW = API;
})(typeof self !== 'undefined' ? self : globalThis);
