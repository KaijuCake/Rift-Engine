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
  G.bfs.forEach((b, i) => { const k = 'hold' + i; if (G.bfs.reduce((t, x, j) => t + d('hold' + j), 0) >= 0.1) put(k, 1.6, 0.1, 1, () => `A few turns on, you hold ${bf(G, i)} more often: ${pct(m[k].a)} of the time, against ${pct(m[k].b)} ${vs}.`); });
  put('myM', 0.12, 1.5, 1, () => `A few turns on, you have more might on the board: about ${whole(m.myM.a)}, against ${whole(m.myM.b)} ${vs}.`);
  put('opM', 0.12, 1.5, -1, () => `A few turns on, your opponent has less might on the board: about ${whole(m.opM.a)}, against ${whole(m.opM.b)} ${vs}.`);
  put('myH', 0.35, 0.5, 1, () => `A few turns on, you have more cards in hand: ${one(m.myH.a)} on average, against ${one(m.myH.b)} ${vs}.`);
  put('opH', 0.35, 0.5, -1, () => `A few turns on, your opponent has fewer cards in hand: ${one(m.opH.a)} on average, against ${one(m.opH.b)} ${vs}.`);
  rank.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  for (const [bad, , t] of rank) if (!bad && out.length < 3) out.push(t());
  if (!out.length) out.push(hint ? 'No single thing decides it: it came out ahead a little in several ways.' : `No single thing decides it: it came out ahead of ${other} a little in several ways.`);
  return out;
}
/* The fuller why. Each reason comes from review-core.js (reasons): something that differs between the two lines before the seat's
   next turn, and that shrank the gap when it was taken back in the simulated games. The numbers are how often it happened in
   them, and the facts about might, runes and cards are read off the board the seat could see. Returns
   { first, sets: [], stops: [], short: [], clear }: one line that answers it, then what the suggestion sets up, what it stops,
   and where the other play falls short. clear is false when no reason passed that test. */
function because(G, seat, s, sug, you, hint) {
  const ex = s.ex, m = (ex && ex.m) || s.why, L = (ex && ex.L) || [], duel = G.P.length === 2; if (!m) return null;
  const foe = duel ? 'your opponent' : 'an opponent', Foe = duel ? 'Your opponent' : 'An opponent', vs = hint ? 'with the next best play' : 'after your play';
  const a = k => (m[k] ? m[k].a : 0), b = k => (m[k] ? m[k].b : 0), O = u => G.O[u], might = u => RB.might(G, O(u), 'def');
  // a hint plays far fewer games than a review, so its shares are rounded to tens
  const pct = x => (hint && x > 0.03 && x < 0.97 ? Math.min(90, Math.max(10, Math.round(10 * x) * 10)) : Math.round(hint ? (x < 0.5 ? 0 : 100) : 100 * x)) + '%';
  const p100 = x => (pct(x) === '100%' ? (hint ? 'nearly every time' : 'every time') : `${hint && pct(x) !== '0%' ? 'about ' : ''}${pct(x)} of the time`), pts = x => { const t = one(x); return `${t} point${t === '1' ? '' : 's'}`; };
  const runes = x => { const t = one(x); return `${t.includes('.') ? 'about ' : ''}${t} rune${t === '1' ? '' : 's'}`; };
  const none = x => pct(x) === '0%', few = x => (x < 0.5 ? 'only ' : '');
  const twin = u => Object.keys(G.O).some(v => v !== u && G.O[v].zone === O(u).zone && G.O[v].own === O(u).own && nm(O(v)) === nm(O(u))) ? 'this ' : ''; // two copies in the same place
  const theirs = (u, cap) => `${cap ? (duel ? 'Your' : 'An') : duel ? 'your' : 'an'} opponent’s ${nm(O(u))}`;
  const kind = c => (c.k[0] === 'l' ? (RB.isEnemy(G, O(c.k.slice(1)).ctl, seat) ? 'e' : 'u') : c.k[0]), id = c => c.k.slice(1);
  /* a swap: the other play gets something of the same kind, so both sides of it are named */
  const swaps = c => (c.off || []).length > 0, onlyNow = c => ![c.k].concat(c.off).some(k => k[0] === 'n');
  const sum = (c, f) => { const at = {}; for (const k of new Set([c.k].concat(c.off))) { const i = id({ k }); at[i] = (at[i] || 0) + (k[0] === 'n' ? f('cn' + i) : k[0] === 'o' ? foeAt(i, f) : f('cq' + i) + f('ho' + i)); } const is = Object.keys(at).sort((x, y) => at[y] - at[x]), n = is.reduce((t, i) => t + at[i], 0); return { n, at: n > 0.05 && at[is[0]] >= 0.6 * n ? bf(G, is[0]) : '' }; };
  const scored = (c, f, who) => { const x = sum(c, f), when = c.k[0] === 'o' ? 'before your next turn' : onlyNow(c) ? 'by the start of your next turn' : 'by the end of your next turn'; return { x, t: `${who} about ${pts(x.n)} ${when}${x.at ? `, mostly at ${x.at}` : ''}` }; };
  const versus = c => { const x = sum(c, b); return `, against ${one(x.n)} ${vs}${x.at && x.at !== sum(c, a).at ? `, mostly at ${x.at}` : ''}.`; };
  const price = c => { // what the suggestion gives up for it
    const k = c.off[0], i = id({ k }), n = nm(O(i));
    return { u: ` ${n} is the one you’re more likely to lose.`, e: hint ? ` The next best play is likelier to get rid of ${n}.` : ` Your play is likelier to get rid of ${n}.`, p: ` In return, you’re less likely to play ${n} this turn.` }[kind(c)] || '';
  };
  /* the suggestion's side of a reason: first with both numbers, then short */
  const lead = c => {
    const i = id(c); if (swaps(c)) return 'mno'.includes(kind(c)) ? scored(c, a, kind(c) === 'o' ? `${Foe} scores` : 'You score').t + versus(c) : lead(Object.assign({}, c, { off: [] })) + price(c);
    switch (kind(c)) {
      case 'm': { const n = bf(G, i), cq = a('cq' + i), ho = a('ho' + i);
        if (cq - b('cq' + i) >= 0.1 && ho - b('ho' + i) >= 0.1) return `You score about ${pts(cq + ho)} at ${n} by the start of your next turn, against ${one(b('cq' + i) + b('ho' + i))} ${vs}.`;
        if (cq - b('cq' + i) >= ho - b('ho' + i)) return `You take ${n} and score there this turn ${p100(cq)}, against ${pct(b('cq' + i))} ${vs}.`;
        return `You still hold ${n} when your next turn starts, and score for it, ${p100(ho)}, against ${pct(b('ho' + i))} ${vs}.`; }
      case 'n': return `You take ${bf(G, i)} on your next turn, and score there, ${p100(a('cn' + i))}, against ${pct(b('cn' + i))} ${vs}.`;
      case 'o': return `${Foe} scores at ${bf(G, i)} before your next turn ${p100(foeAt(i, a))}, against ${pct(foeAt(i, b))} ${vs}.`;
      case 'u': return `You still have ${twin(i)}${nm(O(i))} when your next turn starts ${p100(1 - a('ml' + i))}, against ${pct(1 - b('ml' + i))} ${vs}.`;
      case 'e': return `${theirs(i, 1)} is off the board by your next turn ${p100(a('el' + i))}, against ${pct(b('el' + i))} ${vs}.`;
      case 'r': return `You have ${runes(a('myR'))} when your next turn starts, against ${one(b('myR'))} ${vs}.`;
      case 'p': return `You also get to play ${nm(O(i))} this turn ${p100(a('pl' + i))}, against ${pct(b('pl' + i))} ${vs}.`;
    }
  };
  const foeAt = (i, f) => Math.min(1, f('oc' + i) + f('oh' + i));
  const good = c => {
    const i = id(c); if (swaps(c)) return 'mno'.includes(kind(c)) ? scored(c, a, kind(c) === 'o' ? `${Foe} scores` : 'You score').t + versus(c) : good(Object.assign({}, c, { off: [] })) + price(c);
    switch (kind(c)) {
      case 'm': { const cq = a('cq' + i), ho = a('ho' + i), n = bf(G, i); return ho >= 0.5 ? `${cq >= 0.5 ? `You take ${n} this turn and still` : 'You'} hold ${cq >= 0.5 ? 'it' : n} when your next turn starts ${p100(ho)}. That scores.` : `You score about ${pts(cq + ho)} at ${n} by the start of your next turn.`; }
      case 'n': return `You take ${bf(G, i)} on your next turn ${p100(a('cn' + i))}. That scores.`;
      case 'o': return none(foeAt(i, a)) ? `${Foe} doesn’t score at ${bf(G, i)} before your next turn.` : `${Foe} scores at ${bf(G, i)} before your next turn ${few(foeAt(i, a))}${p100(foeAt(i, a))}.`;
      case 'u': return `${twin(i) ? 'This ' : ''}${nm(O(i))} is still in play when your next turn starts ${p100(1 - a('ml' + i))}.`;
      case 'e': return `It gets ${theirs(i)} off the board by your next turn ${p100(a('el' + i))}.`;
      case 'r': return `You have ${runes(a('myR'))} when your next turn starts.`;
      case 'p': return `You can also play ${nm(O(i))} this turn: that happens ${p100(a('pl' + i))}.`;
    }
  };
  /* who does the attacking, when it's mostly a unit that's already in view */
  const attacker = f => { let w = null; for (const k in m) if (k.startsWith('ab') && f(k) >= 0.4 && O(k.slice(2)) && (!w || f(k) > f(w))) w = k; return w ? w.slice(2) : null; };
  const spent = you ? left(G, seat, you) : null;
  /* the other play's side of the same reason, with the cause when the board shows one */
  const bad = c => {
    const i = id(c);
    switch (kind(c)) {
      case 'm': { const n = bf(G, i), cq = b('cq' + i), ho = b('ho' + i), hit = b('oa' + i);
        if (a('cq' + i) - cq >= 0.1) return none(cq) ? `It doesn’t take ${n} this turn.` : `It takes ${n} this turn ${few(cq)}${p100(cq)}.`;
        if (none(ho)) return hit >= 0.25 ? `${Foe} attacks ${n} ${p100(hit)}, and you don’t hold it for your next turn.` : `You don’t hold ${n} for your next turn.`;
        return `${hit >= 0.25 ? `${Foe} attacks ${n} ${p100(hit)}, so you` : 'You'} hold it for your next turn ${few(ho)}${p100(ho)}.`.replace(/^You hold it/, `You hold ${n}`); }
      case 'n': return none(b('cn' + i)) ? `You don’t take ${bf(G, i)} on your next turn.` : `You take ${bf(G, i)} on your next turn ${few(b('cn' + i))}${p100(b('cn' + i))}.`;
      case 'o': return `It lets ${foe} score at ${bf(G, i)} before your next turn ${p100(foeAt(i, b))}.`;
      case 'u': { const w = attacker(b), o = O(i); return `You lose ${twin(i)}${nm(o)} before your next turn ${p100(b('ml' + i))}.${w && b('oa0') + b('oa1') + b('oa2') > 0.4 && RB.might(G, O(w), 'att') >= might(i) ? ` ${nm(O(w))} attacks with ${RB.might(G, O(w), 'att')} might, and ${nm(o)} has ${might(i)}.` : ''}`; }
      case 'e': return `${theirs(i, 1)} stays on the board ${p100(1 - b('el' + i))}.`;
      case 'r': { const j = you && you.t === 'move' && G.bfs[you.dest] && /When you conquer here[^.]*recycle (?:one|1) of your runes/i.test(plain(RV.card(G.bfs[you.dest].c).text)) ? bf(G, you.dest) : ''; return j ? `Taking ${j} makes you recycle a rune, so you have ${runes(b('myR'))} when your next turn starts.` : `It leaves you with ${runes(b('myR'))} when your next turn starts.`; }
      case 'p': { const e = RV.card(O(i).c).e || 0, r = spent && spent.runes; return r !== null && r !== undefined && r < e && spent.had >= e ? `It leaves you ${r || 'no'} ready rune${r === 1 ? '' : 's'}, and ${nm(O(i))} costs ${e}, so it stays in your hand this turn.` : `${nm(O(i))} stays in your hand this turn ${p100(1 - b('pl' + i))}.`; }
    }
  };
  const out = { first: '', sets: [], stops: [], short: [], clear: L.length > 0, tested: L.length > 0 };
  const win = ['iWin', 'theyWin'].find(k => m[k] && Math.abs(m[k].z) >= 1.96 && (k === 'iWin' ? 1 : -1) * (m[k].a - m[k].b) >= 0.1);
  const old = why(G, seat, s.why || m, hint); let rest = L.slice();
  if (win) { // and where the winning point is scored, when it's mostly one place
    const k = win === 'iWin' ? 'wm' : 'wo', d = i => Math.abs(a(k + i) - b(k + i)), i = G.bfs.map((x, j) => j).sort((x, y) => d(y) - d(x))[0];
    out.first = why(G, seat, { [win]: m[win] }, hint)[0]; out.clear = true;
    if (d(i) >= 0.6 * Math.abs(m[win].a - m[win].b)) out.first = out.first.replace(/\.$/, `, mostly by scoring at ${bf(G, i)}.`);
  } else if (L.length) { out.first = lead(L[0]); rest = L.slice(1); }
  else out.first = /^No single/.test(old[0]) ? `No clear reason stands out: it came out ahead ${Math.abs(s.gap || s.lead || 0) >= 10 ? '' : 'a little '}in several ways.` : old[0];
  // units and cards that share a reason share a sentence
  const rates = (cs, f) => { const r = cs.map(f), lo = Math.min(...r), hi = Math.max(...r); return pct(lo) === pct(hi) ? p100(lo) : `${pct(lo).slice(0, -1)} to ${pct(hi)} of the time`; };
  const join = (cs, one1, many) => { const done = new Set(), xs = []; for (const c of cs) { if (done.has(c)) continue; const k = kind(c), same = 'uep'.includes(k) && !swaps(c) ? cs.filter(x => kind(x) === k && !swaps(x) && !done.has(x)).slice(0, 3) : [c]; same.forEach(x => done.add(x)); xs.push({ k, first: c, t: same.length > 1 ? many(k, group(same.map(x => O(id(x)))), same) : one1(c) }); } return xs; };
  for (const x of join(rest.filter(c => kind(c) !== 'u' || 1 - a('ml' + id(c)) >= 0.5), good, (k, n, cs) => k === 'u' ? `${n} are still in play when your next turn starts ${rates(cs, c => 1 - a('ml' + id(c)))}.` : k === 'e' ? `It gets ${n} off your opponent’s board by your next turn ${rates(cs, c => a('el' + id(c)))}.` : `You can also play ${n} this turn: that happens ${rates(cs, c => a('pl' + id(c)))}.`)) { const to = 'oe'.includes(x.k) ? out.stops : out.sets; if (to.length < 2) to.push(x.t); }
  const lock = you && sug ? shut(G, seat, sug, you, spent) : ''; if (lock) out.short.push(lock);
  const lost = join(rest.concat(L.length && !win ? [L[0]] : []).filter(c => !(swaps(c) && 'mno'.includes(kind(c)))), bad, (k, n, cs) => k === 'u' ? `You lose ${n} before your next turn ${rates(cs, c => b('ml' + id(c)))}.` : k === 'e' ? `${n} stay on your opponent’s board ${rates(cs, c => 1 - b('el' + id(c)))}.` : `${n} stay in your hand this turn ${rates(cs, c => 1 - b('pl' + id(c)))}.`);
  for (const x of lost) { if (out.short.length >= 2) break; if (x.first === L[0] && out.short.length && !'ur'.includes(x.k) || x.k === 'p' && lock.includes(nm(O(id(x.first))))) continue; out.short.push(x.t); }
  return out;
}
/* the parts under the one-line answer, each with its heading. other: the play it's set against, in a hint */
function parts(b, hint) {
  if (!b) return [];
  const xs = [[hint ? 'Sets up' : 'What it sets up', b.sets], [hint ? 'Stops' : 'What it stops', b.stops], [hint ? (b.other ? `Why not “${b.other}”?` : 'Why not the next best play?') : 'Why your play fell short', b.short]].filter(x => x[1] && x[1].length);
  if (!b.clear && !/^No clear/.test(b.first)) xs.push(['', ['We tried taking away each difference between the two plays, and no single one explained the gap.']]);
  return xs;
}
/* what's left right after a play, once it has settled: the ready runes and what can still be done this turn. Rules, not odds. */
function left(G0, seat, a) {
  try {
    const G = JSON.parse(JSON.stringify(G0)), tn = G.tn, had = G.P[seat].runes.filter(r => !r.exh).length; if (a.t === 'answer' || a.t === 'pass' || a.t === 'end' || G.turn !== seat) return null;
    G.bots = G.P.map(() => true); const r = RB.act(G, seat, a); if (r && r.err) return null;
    for (let k = 0; k < 40 && G.win === null && G.tn === tn && !RV.quiet(G); k++) { // everyone passes: just this play, no answers to it
      const p = RB.actor(G); if (p < 0) break; if (G.pend || RB.act(G, p, { t: 'pass' }).err) { if (!RB.botStep(G)) break; }
    }
    return G.win === null && G.tn === tn && RV.quiet(G) ? { G, had, runes: G.P[seat].runes.filter(r => !r.exh).length } : null;
  } catch (e) { return null; }
}
/* the plain rule that makes one play rule out the other, if there is one */
function shut(G, seat, sug, you, after) {
  const O = u => G.O[u], ready = u => O(u) && !O(u).exh;
  if (you.t === 'end' && G.turn === seat) {
    if (sug.t === 'move') { const us = (sug.uids || []).filter(ready); return us.length ? `Ending the turn leaves ${group(us.map(O))} ready but unused.` : ''; }
    if (sug.t === 'play' && O(sug.uid)) { const n = G.P[seat].runes.filter(r => !r.exh).length; return `Ending the turn leaves ${nm(O(sug.uid))} unplayed${n ? `, with ${n} rune${n > 1 ? 's' : ''} still ready` : ''}.`; }
    return '';
  }
  if (!after) return ''; const A = after.G;
  const can = RV.options(A, seat).some(x => x.t === sug.t && x.uid === sug.uid && x.dest === sug.dest && String((x.uids || []).slice().sort()) === String((sug.uids || []).slice().sort()) && !!x.accel === !!sug.accel && !!x.hide === !!sug.hide && x.i === sug.i);
  if (can) return '';
  if (sug.t === 'move') { const us = (sug.uids || []).filter(u => ready(u) && A.O[u] && A.O[u].exh); return us.length ? `It uses up ${group(us.map(O))}, so ${us.length > 1 ? 'they' : 'it'} can’t move to ${sug.dest === 'base' ? 'base' : bf(G, sug.dest)} this turn.` : ''; }
  if (sug.t === 'play' && O(sug.uid) && A.O[sug.uid] && A.O[sug.uid].zone === O(sug.uid).zone) { const e = RV.card(O(sug.uid).c).e || 0; return after.runes < e && after.had >= e ? `It leaves you ${after.runes || 'no'} ready rune${after.runes === 1 ? '' : 's'}, too few for ${nm(O(sug.uid))}, which costs ${e}.` : ''; }
  return '';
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
  const next1 = (s.opts || []).find(o => o.i === s.vs && !o.best); // a hint has no play of the seat's own, so it's set against the next best one
  if (next1) out.vs = label(G, seat, next1.a);
  if (best && !out.mine && (s.ex || s.why) && !(!job.played && !['clear', 'lean'].includes(s.sure))) { const other = you || next1; out.because = because(G, seat, s, best.a, other && other.a, !job.played); if (out.because) { out.why = [out.because.first]; if (!job.played && next1) out.because.other = out.vs; } }
  out.notes = notes(G, seat);
  // the play was fine because a better one could still follow it: name that one
  const next = s.after !== null && s.after !== undefined && s.saved >= 3 && (s.opts || []).find(o => o.i === s.after); if (next) out.after = label(G, seat, next.a);
  return out;
}
/* one way a line can go on: the next few steps in a sample game */
function chain(job, a) {
  return RV.follow(Object.assign({ label: (G, p, x) => label(G, p, x) }, job), a, 5).filter(x => !/^Deal combat damage/.test(x.text)).slice(0, 4).map(x => ({ pi: x.pi, t: x.text }));
}
const API = { init, report, words, label, face, phase, why, because, parts, notes, plain, bf, nm, list };
if (typeof module !== 'undefined' && module.exports) module.exports = API; else root.RVW = API;
})(typeof self !== 'undefined' ? self : globalThis);
