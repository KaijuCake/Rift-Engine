/* Game review: the screen. Steps through a recorded game (review.js), shows the grades and suggestions (review-core.js,
   review-words.js) next to the position the player saw. It draws its own small board from the stored view, so it can only
   show what the record holds: cards the player couldn't see are face down here too.
   window.RiftReviewUI = { init, open, openRec, close, recentHtml, isOpen }. Styles: review.css. */
(function (root) {
'use strict';
let RB, RR, RV, W, O = {}, st = null, uid = 0;
const D = () => root.document;
const esc = s => String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function init(o) { O = o || {}; RB = O.RB || root.RB; RR = O.RR || root.RiftReview; RV = O.RV || root.RV; W = O.W || root.RVW; }
const ready = () => { if (!RB || !W || !RV) init(O); };

/* ------------------------------------------------------------------ words */
const BAD = ['inaccuracy', 'mistake', 'blunder'], GRADES = ['best', 'close', 'good', ...BAD];
const WORD = { best: 'Best', close: 'Close call', good: 'Good', inaccuracy: 'Inaccuracy', mistake: 'Mistake', blunder: 'Blunder', only: 'Only option' };
// one outline per grade, so the shape alone tells them apart: hexagon, circle with bars, circle with tick, triangle, diamond, octagon
const SHAPE = {
  best: '<path class="s" d="M8 .8 14.4 4.4v7.2L8 15.2 1.6 11.6V4.4z"/><path class="k" d="m4.9 8.2 2.2 2.2 4.1-4.6"/>',
  close: '<circle class="o" cx="8" cy="8" r="6.4"/><path class="l" d="M5 6.4h6M5 9.6h6"/>',
  good: '<circle class="o" cx="8" cy="8" r="6.4"/><path class="l" d="m5 8.2 2.1 2.1 3.9-4.4"/>',
  inaccuracy: '<path class="s" d="M8 1.2 15.4 14.4H.6z"/><path class="k" d="M8 5.8v4.2M8 12.1v.2"/>',
  mistake: '<path class="s" d="M8 .4 15.6 8 8 15.6.4 8z"/><path class="k" d="M6.2 6.4a1.8 1.8 0 1 1 2.7 1.6c-.6.4-.9.7-.9 1.3M8 11.6v.2"/>',
  blunder: '<path class="s" d="M5 .8h6L15.2 5v6L11 15.2H5L.8 11V5z"/><path class="k" d="m5.4 5.4 5.2 5.2M10.6 5.4l-5.2 5.2"/>',
  only: '<rect class="o" x="1.8" y="1.8" width="12.4" height="12.4" rx="3"/><path class="l" d="M5 8h6"/>'
};
const icon = g => `<svg class="rvw-i" viewBox="0 0 16 16" aria-hidden="true" focusable="false">${SHAPE[g] || ''}</svg>`;
const badge = (g, n) => WORD[g] ? `<span class="rvw-b g-${g}">${icon(g)}<span>${WORD[g]}${n === undefined ? '' : ` ${n}`}</span></span>` : '';
const pct = x => x < .005 ? 'Under 1%' : x > .995 ? 'Over 99%' : Math.round(100 * x) + '%';
const low = s => s[0].toLowerCase() + s.slice(1);
const pts = n => Math.round(n) === 1 ? '1 point' : Math.round(n) + ' points';
const plural = (n, one, many) => `${n} ${n === 1 ? one : many || one + 's'}`;
/* the likely range of a win chance, from the spread of the simulated games */
function range(w, se) {
  const a = Math.max(0, Math.round(100 * (w - 1.96 * (se || 0)))), b = Math.min(100, Math.round(100 * (w + 1.96 * (se || 0))));
  return a === b ? '' : a <= 0 ? `likely ${b}% or less` : b >= 100 ? `likely ${a}% or more` : `likely ${a} to ${b}`;
}
function costText(r) {
  const g = r.gap || 0, lo = Math.round(r.lo || 0), hi = Math.round(r.hi || 0);
  return { n: g < .5 ? 'under 1 point' : `about ${pts(g)}`, r: hi <= lo ? '' : lo <= 0 ? `likely ${hi} or less` : `likely ${lo} to ${hi}` };
}
const card = i => RB.card(i);
const known = i => i !== undefined && i !== null && i >= 0 && i !== RB.hiddenIdx() && !!card(i);
const short = i => known(i) ? RV.short(card(i).name) : 'a hidden card';
/* the game log writes "You draws 1." */
const youFix = t => String(t).replace(/\bYou ([a-z]+[^s\W]s)\b/g, (m, v) => 'You ' + ({ has: 'have', goes: 'go', does: 'do', is: 'are' }[v] || v.replace(/ies$/, 'y').replace(/(ch|sh|ss|x|zz)es$/, '$1').replace(/([^s])s$/, '$1')));
const T = s => youFix(s.t || 'Step');
const logText = s => youFix(W.plain(String(s))).replace(/\s*→\s*(\d+)/g, ', now $1').replace(/^⏱\s*/, '');
const who = pi => pi === st.rec.seat ? 'You' : pi < 0 ? '' : st.rec.names[pi] || `Player ${pi + 1}`;
const whose = pi => { const n = who(pi); return n === 'You' ? 'Your' : n + (/s$/.test(n) ? '’' : '’s'); };
const byMe = (rec, q) => rec.format === '2v2' ? q % 2 === rec.seat % 2 : q === rec.seat; // 2v2 seats alternate teams
/* "You lost 3 to 8 against Bot." */
function outcome(rec) {
  const nm = q => q === rec.seat ? 'You' : rec.names[q], all = rec.names.map((x, q) => q), us = all.filter(q => byMe(rec, q)), them = all.filter(q => !byMe(rec, q));
  if (!rec.result) return `You against ${W.list(them.map(nm))}. This game wasn’t finished.`;
  const v = rec.result === 'win' ? 'won' : 'lost', p = rec.pts || [];
  if (rec.n === 2 || rec.format === '2v2') return `${us.length > 1 ? W.list(['You', ...us.filter(q => q !== rec.seat).map(nm)]) : 'You'} ${v} ${p[rec.seat]} to ${p[them[0]]} against ${W.list(them.map(nm))}.`;
  return `You ${v} with ${plural(p[rec.seat], 'point')}. ${them.map(q => `${nm(q)} had ${p[q]}`).join(', ')}.`;
}

/* ------------------------------------------------------------------ positions */
const last = () => st.rec.steps.length - (st.rec.endV ? 0 : 1); // the last place to stop: the final position
const steps = () => st.rec.steps;
function view(i) {
  if (st.views.has(i)) return st.views.get(i);
  const s = i < steps().length ? steps()[i].V : st.rec.endV; let G = null;
  try { G = RV.unpack(s); } catch (e) { /* a damaged step: the rest of the review still works */ }
  st.views.set(i, G); if (st.views.size > 6) st.views.delete(st.views.keys().next().value);
  return G;
}
/* What a step acted on: the card for its thumbnail, cards to mark on the board, the battlefield it went to. For someone
   else's step only cards named in the public log line are looked up, so nothing hidden can slip in. */
function facts(i) {
  if (st.facts[i]) return st.facts[i];
  const s = steps()[i], out = { c: known(s.c) ? s.c : -1, us: [], to: -1, bf: -1, tag: 'Used' }, A = view(i), a = s.a;
  if (!A) return (st.facts[i] = out);
  if (a) {
    out.us = [a.uid, ...(a.uids || []), ...(a.order || []).slice(0, 1)].filter(u => u && A.O[u]);
    out.tag = a.t === 'play' ? 'Played' : a.t === 'move' ? 'Moved' : a.t === 'answer' ? 'Picked' : 'Used';
    if (a.dest !== undefined && a.dest !== 'base' && A.bfs[a.dest]) out.to = +a.dest;
    if (a.t === 'bfAbility') out.bf = a.bf;
    if (out.c < 0 && out.bf >= 0 && A.bfs[a.bf]) out.c = A.bfs[a.bf].c;
  } else if (s.t && !/ (?:pass(?:es)?|ends? the turn)$/.test(s.t)) {
    const B = view(i + 1), t = s.t; let best = -1, len = 0;
    out.tag = /\bmoves?\b/.test(t) ? 'Moved' : /\bplays?\b/.test(t) ? 'Played' : 'Used';
    for (const G of [A, B]) if (G) for (const u in G.O) {
      const o = G.O[u]; if (o.ctl !== s.pi && o.own !== s.pi || !known(o.c)) continue;
      const n = card(o.c).name, m = t.includes(n) ? n.length : t.includes(RV.short(n)) ? RV.short(n).length : 0;
      if (m > len) { len = m; best = o.c; }
    }
    if (best >= 0) {
      out.c = best;
      const here = Object.values(A.O).filter(o => (o.zone === 'base' || o.zone === 'bf' || o.zone === 'champ' || o.zone === 'legend') && o.ctl === s.pi && o.c === best);
      const gone = here.filter(o => { const b = B && B.O[o.uid]; return !b || b.zone !== o.zone || b.bf !== o.bf; });
      out.us = (out.tag === 'Used' ? here.slice(0, 1) : gone).map(o => o.uid);
    }
    const at = Math.max(t.lastIndexOf(' to '), t.lastIndexOf(' at '));
    if (at >= 0) A.bfs.forEach((b, k) => { if (known(b.c) && t.slice(at + 4).startsWith(card(b.c).name)) out.to = k; });
  }
  return (st.facts[i] = out);
}

/* ------------------------------------------------------------------ the board */
const domStyle = c => { const d = c && c.dom && c.dom.length ? c.dom : ['Colorless']; return `--c1:var(--${d[0]});--c2:var(--${d[1] || d[0]})`; };
function pic(ci, w, alt) {
  const c = card(ci); if (!c || !c.img || (O.art && !O.art()) || st && st.noImg.has(RB.imgUrl(c))) return '';
  return `<img src="${esc(RB.imgUrl(c, w))}" data-raw="${esc(RB.imgUrl(c))}" alt="${esc(alt || '')}" loading="lazy" decoding="async">`;
}
function mightOf(G, o) { try { return RB.might(G, o, RB.combatRole ? RB.combatRole(G, o) : undefined); } catch (e) { return card(o.c).m; } }
const isUnit = o => known(o.c) && !o.fd && (card(o.c).type === 'U' || o.oriU);
const live = o => o.zone === 'base' || o.zone === 'bf';
const gearOf = (G, o) => Object.values(G.O).filter(g => g.att === o.uid);
function state(G, o) {
  const x = [];
  if (isUnit(o)) x.push(`might ${live(o) ? mightOf(G, o) : card(o.c).m}`);
  if (o.fd) x.push('hidden face down'); if (o.exh && o.zone !== 'hand') x.push('exhausted'); if (o.stun) x.push('stunned'); if (o.dmg) x.push(`${o.dmg} damage`);
  if (o.buff) x.push('buffed'); if (o.emp) x.push('empowered'); if (o.tok) x.push('token');
  const g = live(o) ? gearOf(G, o).filter(k => known(k.c)) : []; if (g.length) x.push('equipped with ' + W.list(g.map(k => card(k.c).name)));
  return x;
}
function cardBtn(G, o, marks, cls) {
  const kn = known(o.c), c = kn ? card(o.c) : null, m = marks.get(o.uid), s = state(G, o), name = kn ? c.name : 'Hidden card';
  const label = [name, ...(kn ? s : s.filter(x => x !== 'hidden face down')), ...(m ? [m.say] : [])].join(', ');
  const chips = [o.stun ? 'Stunned' : '', o.fd ? 'Hidden' : '', o.dmg ? `${o.dmg} dmg` : '', o.emp ? 'Emp' : '', o.buff && !o.fd ? '+1' : ''].filter(Boolean).map(t => `<span>${t}</span>`).join('');
  return `<li class="${o.exh && o.zone !== 'hand' ? 'x' : ''}${cls ? ' ' + cls : ''}"><button type="button" class="rvw-c${kn ? '' : ' back'}${o.stun ? ' stun' : ''}${m ? ' ' + m.cls : ''}" data-rvw="card" data-u="${esc(o.uid)}" style="${domStyle(c)}" aria-label="${esc(label)}"><span class="f"><span class="n">${kn ? esc(RV.short(name)) : ''}</span>${kn ? pic(o.c, 200, name) : ''}</span>${isUnit(o) ? `<span class="m">${live(o) ? mightOf(G, o) : c.m}</span>` : ''}${chips ? `<span class="t">${chips}</span>` : ''}${m ? `<span class="w">${m.t}</span>` : ''}</button></li>`;
}
const cardList = (G, os, marks, label, cls) => os.length ? `<ul class="rvw-cards ${cls || ''}" aria-label="${esc(label)}">${os.map(o => cardBtn(G, o, marks) + (live(o) ? gearOf(G, o).map(g => cardBtn(G, g, marks, 'gear')).join('') : '')).join('')}</ul>` : `<p class="rvw-none ${cls || ''}"><span class="rvw-sr">${esc(label)}: none</span></p>`;
function runes(p) {
  if (!p.runes.length) return '<p class="rvw-runes">No runes</p>';
  const by = new Map(); for (const r of p.runes) { const d = known(r.c) && card(r.c).dom[0] || 'Colorless', x = by.get(d) || [0, 0]; x[r.exh ? 1 : 0]++; by.set(d, x); }
  const rdy = p.runes.filter(r => !r.exh).length, en = p.pool && p.pool.e;
  return `<div class="rvw-runes"><p>${rdy} of ${plural(p.runes.length, 'rune')} ready${en ? `, ${en} energy to spend` : ''}</p><ul>${[...by].map(([d, [a, b]]) => `<li style="--d:var(--${d})"><span class="pip" aria-hidden="true">${'<i class="r"></i>'.repeat(a)}${'<i></i>'.repeat(b)}</span>${d}<span class="rvw-sr"> ${a} ready, ${b} used</span></li>`).join('')}</ul></div>`;
}
function mat(G, q, marks) {
  const p = G.P[q], me = q === st.rec.seat, os = Object.values(G.O), n = RB.teamScore ? RB.teamScore(G, q) : p.pts, tg = G.target || st.rec.target;
  const leg = p.legend && G.O[p.legend], ch = p.champ && G.O[p.champ], inBase = os.filter(o => o.zone === 'base' && o.ctl === q && !o.att);
  const slot = (o, t) => `<div class="rvw-slot">${o ? `<ul class="rvw-cards">${cardBtn(G, o, marks)}</ul>` : `<span class="rvw-empty" role="img" aria-label="${t === 'Champion' ? 'Champion already played' : 'No legend'}"></span>`}<span aria-hidden="true">${t}</span></div>`;
  return `<section class="rvw-p ${me ? 'me' : byMe(st.rec, q) ? 'ally' : 'op'}" aria-label="${esc(whose(q))} side"><div class="rvw-mat">
    <div class="rvw-id"><h4>${esc(who(q))}</h4>${G.turn === q && st.cur < steps().length && G.tn ? '<span class="rvw-pill">Taking this turn</span>' : ''}<p class="rvw-score"><b>${n}</b> of ${tg} points${p.xp ? `, ${p.xp} XP` : ''}</p><span class="rvw-pips" aria-hidden="true">${Array.from({ length: tg }, (x, k) => `<i${k < n ? ' class="on"' : ''}></i>`).join('')}</span></div>
    <div class="rvw-lead">${slot(leg, 'Legend')}${slot(ch && ch.zone === 'champ' ? ch : null, 'Champion')}</div>
    <div class="rvw-base">${cardList(G, inBase, marks, whose(q) + ' base')}<span class="cap" aria-hidden="true">Base</span></div>
    <div class="rvw-side">${runes(p)}<ul class="rvw-piles">${me ? '' : `<li>Hand <b>${p.hand.length}</b><span class="rvw-backs" aria-hidden="true">${'<i></i>'.repeat(Math.min(8, p.hand.length))}</span></li>`}<li>Deck <b>${p.deck.length}</b></li><li>${p.trash.length ? `<button type="button" data-rvw="trash" data-q="${q}" aria-label="Trash ${p.trash.length}, show the cards">Trash <b>${p.trash.length}</b></button>` : 'Trash <b>0</b>'}</li></ul></div>
  </div></section>`;
}
function bfOrder(G) { const ix = G.bfs.map((b, i) => i), pit = ix.filter(i => G.bfs[i].token), rest = ix.filter(i => !G.bfs[i].token), at = Math.floor(rest.length / 2); return pit.length ? rest.slice(0, at).concat(pit, rest.slice(at)) : ix; }
function field(G, i, marks, f) {
  const b = G.bfs[i], c = known(b.c) ? card(b.c) : null, name = c ? c.name : 'Battlefield', seat = st.rec.seat, os = Object.values(G.O).filter(o => o.zone === 'bf' && o.bf === i && !o.att);
  const side = b.ctrl === null || b.ctrl === undefined ? '' : b.ctrl === seat ? 'me' : byMe(st.rec, b.ctrl) ? 'ally' : 'op';
  const half = qs => qs.map(q => {
    const u = os.filter(o => o.ctl === q); if (!u.length) return '';
    return `<div class="rgp">${G.P.length > 2 ? `<span class="rwho">${esc(who(q))}</span>` : ''}${cardList(G, u, marks, `${whose(q)} cards at ${name}`)}</div>`;
  }).join('');
  const tot = G.P.map((x, q) => [q, os.filter(o => o.ctl === q && isUnit(o)).reduce((n, o) => n + mightOf(G, o), 0)]).filter(x => x[1]).map(([q, n]) => `${esc(who(q))} ${n} might`).join(', ');
  const all = G.P.map((x, q) => q), url = c && c.img && !(O.art && !O.art()) ? RB.imgUrl(c, 640).replace(/["'()\\\s]/g, x => '%' + x.charCodeAt(0).toString(16)) : '';
  return `<section class="rvw-bf ${side}${f.bf === i || f.to === i ? ' hit' : ''}" aria-label="${esc(name)}"${url ? ` style="--art:url('${esc(url)}')"` : ''}>
    <div class="half">${half(all.filter(q => !byMe(st.rec, q)))}</div>
    <div class="band"><h4><button type="button" data-rvw="bf" data-i="${i}">${esc(name)}</button></h4><p class="st"><span class="own">${side === '' ? 'Open' : side === 'me' ? 'You control this' : `${esc(who(b.ctrl))} controls this`}</span>${G.sd && G.sd.bf === i ? `<span class="rvw-pill">${G.sd.combat ? 'Combat' : 'Showdown'}</span>` : ''}${f.to === i ? `<span class="rvw-pill hot">${f.tag === 'Moved' ? 'Moves here' : 'Goes here'}</span>` : f.bf === i ? '<span class="rvw-pill hot">Used</span>' : ''}${tot ? `<span class="tot">${tot}</span>` : ''}</p><p class="tx">${esc(c ? W.plain(c.text) : '')}</p></div>
    <div class="half">${half(all.filter(q => byMe(st.rec, q)))}</div></section>`;
}
function marksFor(i) {
  const m = new Map(), s = steps()[i]; if (!s) return m;
  const f = facts(i), sug = s.r && s.r.sug && s.r.sug.a;
  if (sug) for (const u of [sug.uid, ...(sug.uids || [])]) if (u) m.set(u, { cls: 'sug', t: 'Better', say: 'part of the suggested play' });
  for (const u of f.us) m.set(u, { cls: 'hit', t: f.tag, say: `${low(f.tag)} in this step` });
  return m;
}
function drawBoard() {
  const G = view(st.cur), el = st.$.board, end = st.cur >= steps().length;
  st.$.boardH.textContent = end ? 'Board at the end of the game' : 'Board before this step';
  if (!G) { el.innerHTML = '<p class="rvw-msg">This position couldn’t be read.</p>'; return; }
  const seat = st.rec.seat, marks = marksFor(st.cur), f = end ? { to: -1, bf: -1 } : facts(st.cur), P = G.P[seat], ops = G.P.map((x, q) => q).filter(q => q !== seat);
  // players in turn order after you, so the next to act is first
  ops.sort((a, b) => (a - seat + G.P.length) % G.P.length - (b - seat + G.P.length) % G.P.length);
  const chain = (G.chain || []).slice().reverse().map(x => { const o = G.O[x.uid]; return o && known(o.c) ? `<li>${esc(card(o.c).name)} <span>(${esc(who(x.ctl))})</span></li>` : ''; }).join('');
  const hand = P.hand.map(u => G.O[u]).filter(Boolean);
  const html = `<div class="rvw-ops n${ops.length}">${ops.map(q => mat(G, q, marks)).join('')}</div>
    ${chain ? `<div class="rvw-chain"><h4>Waiting to resolve</h4><ol>${chain}</ol></div>` : ''}
    <div class="rvw-bfs">${bfOrder(G).map(i => field(G, i, marks, f)).join('')}</div>
    ${mat(G, seat, marks)}
    <section class="rvw-hand" aria-label="Your hand"><h4>Your hand <span>${hand.length}</span></h4>${cardList(G, hand, marks, 'Your hand')}</section>`;
  place(el, html); el.classList.toggle('many', G.P.length > 2);
}
/* swap the board in, but keep the cards that didn't change: their pictures stay loaded and focus stays on them */
function place(el, html) {
  const act = D().activeElement, foc = act && el.contains(act) ? act.dataset.u || act.dataset.rvw : null, isU = foc && act.dataset.u, box = D().createElement('div'), next = new Map();
  box.innerHTML = html;
  for (const n of [...box.querySelectorAll('button[data-u]')]) {
    const u = n.dataset.u, h = n.outerHTML, old = st.nodes.get(u);
    if (old && old.h === h) { n.replaceWith(old.el); next.set(u, old); continue; }
    if (old) { const a = old.el.querySelector('img'), b = n.querySelector('img'); if (a && b && a.dataset.raw === b.dataset.raw) b.replaceWith(a); }
    next.set(u, { h, el: n });
  }
  st.nodes = next; el.replaceChildren(...box.childNodes);
  if (foc) { const n = isU ? next.get(foc) && next.get(foc).el : el.querySelector(`[data-rvw="${foc}"]`); (n || st.$.boardS).focus({ preventScroll: true }); }
}

/* ------------------------------------------------------------------ the frame */
const btn = (act, t, x) => `<button type="button" class="rvw-btn" data-rvw="${act}"${x || ''}>${t}</button>`;
function frame(id) {
  const rec = st.rec, op = rec.names.map((x, q) => q).filter(q => !byMe(rec, q));
  const legends = known((rec.legends || [])[rec.seat]) ? `${short(rec.legends[rec.seat])} against ${W.list(op.map(q => short(rec.legends[q])))}, ${plural(rec.turns || (steps().length ? steps()[steps().length - 1].tn : 0), 'turn')}.` : '';
  return `<div class="rvw-scroll">
  <header class="rvw-head"><h2 id="${id}t">Game review</h2><p><b>${esc(outcome(rec))}</b> ${esc(legends)}</p><div class="rvw-hb">${btn('guide', 'Grade guide')}${btn('close', 'Close')}</div></header>
  <section class="rvw-sum" aria-labelledby="${id}sh"><div class="rtop"><h3 id="${id}sh"><button type="button" class="rvw-tog" data-rvw="sum" aria-expanded="true" aria-controls="${id}sb"><span data-r="sumT">Plays to look at</span></button></h3>
    <div class="rvw-prog" data-r="prog" hidden><label for="${id}pg" data-r="progT">Getting ready</label><progress id="${id}pg" data-r="progB" max="1" value="0"></progress></div><p class="ok" data-r="sumOk"></p></div>
    <div class="body" id="${id}sb" data-r="sumB"><ul class="rvw-jumps" aria-label="Costliest plays" data-r="jumps" hidden>${'<li hidden><button type="button" class="rvw-jump" data-rvw="go"></button></li>'.repeat(3)}</ul><p class="rvw-msg" data-r="sumMsg" hidden></p><div class="rvw-hab" data-r="hab" hidden><h4>Where the cost came from</h4><ul data-r="habL"></ul></div><ul class="rvw-counts" aria-label="Plays per grade" data-r="counts">${GRADES.map(g => `<li data-g="${g}">${badge(g, 0)}</li>`).join('')}</ul></div></section>
  <section class="rvw-board" aria-labelledby="${id}bh" tabindex="-1" data-r="boardS"><h3 class="rvw-sr" id="${id}bh" data-r="boardH">Board</h3><div data-r="board"></div></section>
  <div class="rvw-panel" data-r="panel">
    <section class="rvw-win" aria-labelledby="${id}wh"><div class="rtop"><h3 id="${id}wh">Win chance</h3>${btn('table', 'Show as table', ` aria-expanded="false" aria-controls="${id}tb" data-r="tabBtn"`)}</div>
      <p class="num"><b data-r="winN"></b> <span data-r="winR"></span></p>
      <div class="rvw-graph" data-r="graph" data-rvw="graph" role="slider" tabindex="0" aria-label="Place in the game" aria-valuemin="1"></div>
      <div class="rvw-tbl" id="${id}tb" data-r="tbl" tabindex="0" role="region" aria-label="Win chance as a table" hidden></div></section>
    <section class="rvw-dec" data-r="dec" aria-labelledby="${id}dh"><div class="rtop"><p class="when" data-r="when"></p><span data-r="grade"></span></div><h3 id="${id}dh"><span class="lbl" data-r="lbl"></span> <span data-r="play"></span></h3>
      <p class="sug" data-r="sug" hidden></p><div class="ft"><p class="cost" data-r="cost" hidden></p>${btn('full', 'Full decision', ' data-r="full" hidden')}${btn('playon', 'Play on from here', ' data-r="playon" hidden')}</div><p class="say" data-r="say" hidden></p><details class="more" data-r="more" hidden><summary>More on why</summary><div class="wy" data-r="moreB"></div></details><ul class="lines" data-r="lines" aria-label="What happened" hidden></ul></section>
    <section class="rvw-time" data-r="time" aria-labelledby="${id}th"><h3 id="${id}th">Timeline</h3><ol class="rvw-tl" data-r="tl">${timeline(id)}</ol>
      <details class="rvw-keys"><summary>Keys</summary><dl><div><dt><kbd>←</kbd> <kbd>→</kbd></dt><dd>Previous or next step</dd></div><div><dt><kbd>Shift</kbd> with an arrow key</dt><dd>Previous or next turn</dd></div><div><dt><kbd>Home</kbd> <kbd>End</kbd></dt><dd>Start or end of the game</dd></div><div><dt><kbd>M</kbd></dt><dd>Next play to look at</dd></div><div><dt><kbd>Esc</kbd></dt><dd>Close</dd></div></dl></details></section>
  </div></div>
  <div class="rvw-nav" role="group" aria-label="Move through the game"><div class="r1">${btn('pturn', 'Previous turn', ' data-r="pturn"')}${btn('nturn', 'Next turn', ' data-r="nturn"')}${btn('nbad', 'Next play to look at', ' data-r="nbad"')}</div><div class="r2">${btn('prev', '<span aria-hidden="true">←</span> Previous', ' data-r="prev"')}<p class="cnt"><span data-r="cnt"></span><span data-r="cntG"></span></p>${btn('next', 'Next <span aria-hidden="true">→</span>', ' data-r="next"')}</div></div>
  <div class="rvw-sr" role="status" aria-live="polite" data-r="live"></div><div class="rvw-sr" role="status" aria-live="polite" data-r="live2"></div>`;
}

/* ------------------------------------------------------------------ the timeline */
/* turns > plays > the follow-up steps of a play. Built once; later changes touch single rows. */
function groupUp() {
  const gs = []; st.gOf = [];
  steps().forEach((s, i) => { if (s.head || !gs.length) gs.push([i]); else gs[gs.length - 1].push(i); st.gOf[i] = gs.length - 1; });
  st.gs = gs; st.turns = [];
  gs.forEach((g, k) => { const tn = steps()[g[0]].tn, t = st.turns[st.turns.length - 1]; if (t && t.tn === tn) t.g.push(k); else st.turns.push({ tn, g: [k], i: g[0] }); });
}
const turnOf = i => { const G = view(i); return G && G.tn ? G.turn : -1; };
function rowBtn(i) {
  const s = steps()[i], mine = s.mine, c = known(s.c) ? s.c : -1;
  return `<button type="button" class="rvw-row${mine ? ' mine' : ''}${s.r ? ' gr' : ''}" data-rvw="go" data-i="${i}"><span class="th" data-th="${i}">${c >= 0 ? pic(c, 96) : ''}</span><span class="tx">${esc(T(s))}</span><span class="g">${s.r && WORD[s.r.grade] ? badge(s.r.grade) : ''}</span></button>`;
}
function timeline(id) {
  return st.turns.map(t => {
    const q = t.tn ? turnOf(t.i) : -1;
    return `<li><h4>${t.tn ? `Turn ${t.tn}${q >= 0 ? `, ${esc(whose(q).replace(/^Your$/, 'your'))} turn` : ''}` : 'Before turn 1'}</h4><ol>${t.g.map(k => {
      const g = st.gs[k], n = g.length - 1;
      return `<li class="rgp"><div class="ln">${rowBtn(g[0])}${n ? `<button type="button" class="rvw-x" data-rvw="fold" data-k="${k}" aria-expanded="false" aria-controls="${id}g${k}">+${n}<span class="rvw-sr"> follow-up ${n === 1 ? 'step' : 'steps'}: ${esc(T(steps()[g[0]]))}</span><span class="car" aria-hidden="true"></span></button>` : ''}</div>${n ? `<ol class="sub" id="${id}g${k}" hidden>${g.slice(1).map(i => `<li>${rowBtn(i)}</li>`).join('')}</ol>` : ''}</li>`;
    }).join('')}</ol></li>`;
  }).join('') + (st.rec.endV ? `<li><h4>End</h4><ol><li class="rgp"><div class="ln"><button type="button" class="rvw-row" data-rvw="go" data-i="${steps().length}"><span class="th"></span><span class="tx">Final position</span><span class="g"></span></button></div></li></ol></li>` : '');
}
function fold(k, on) { const x = st.folds[k]; if (!x) return; x.b.setAttribute('aria-expanded', on); x.l.hidden = !on; }
function markRow(from) {
  const a = st.rows[from], b = st.rows[st.cur], g0 = st.gOf[from], g1 = st.gOf[st.cur];
  if (a) a.removeAttribute('aria-current'); if (b) b.setAttribute('aria-current', 'step');
  if (g0 !== undefined && g0 !== g1 && !st.kept.has(g0)) fold(g0, false);
  if (g1 !== undefined) fold(g1, true);
  const tr = st.trs && st.trs.get(from), tr1 = st.trs && st.trs.get(st.cur); if (tr) tr.removeAttribute('aria-current'); if (tr1) tr1.setAttribute('aria-current', 'step');
  if (b) keepIn(st.$.tl, b);
}
/* scroll a list so a row shows, without moving the page around it */
function keepIn(box, row) { const a = box.getBoundingClientRect(), b = row.getBoundingClientRect(); if (b.top < a.top + 34 || b.bottom > a.bottom - 8) box.scrollTop += b.top - a.top - a.height / 2 + b.height / 2; }
function patchRow(i) {
  const s = steps()[i], b = st.rows[i]; if (b) b.querySelector('.g').innerHTML = s.r && WORD[s.r.grade] ? badge(s.r.grade) : '';
  const k = st.gOf[i], x = st.folds[k]; if (!x) return; // a folded group says so when one of its follow-ups went wrong
  const w = BAD.filter(g => st.gs[k].slice(1).some(j => steps()[j].r && steps()[j].r.grade === g)).pop();
  x.b.classList.toggle('bad', !!w); let n = x.b.querySelector('.wo'); if (w && !n) { n = D().createElement('span'); n.className = 'wo'; x.b.insertBefore(n, x.b.querySelector('.car')); } if (n) n.innerHTML = w ? `${icon(w)}<span class="rvw-sr"> includes: ${WORD[w]}</span>` : '', n.className = 'wo' + (w ? ' g-' + w : '');
}
/* card pictures for other players' steps need the position after the step, so they're filled in a few at a time */
function thumbs(from) {
  const me = st, t0 = Date.now(); let i = from;
  for (; i < steps().length && Date.now() - t0 < 8; i++) { if (known(steps()[i].c)) continue; const c = facts(i).c, th = c >= 0 && st.rows[i].querySelector('.th'); if (th) th.innerHTML = pic(c, 96); }
  if (i < steps().length) st.tm = setTimeout(() => { if (st === me) thumbs(i); }, 16);
}

/* ------------------------------------------------------------------ the graph and its table */
const curve = () => { try { return RR.curve(st.rec); } catch (e) { return []; } };
function drawGraph() {
  const el = st.$.graph, w = Math.max(220, el.clientWidth || 340), h = el.clientHeight || 128, L = 44, R = 10, T = 12, B = 24, n = Math.max(1, steps().length), cv = st.curve = curve();
  const X = i => L + (w - L - R) * i / n, Y = v => T + (h - T - B) * (1 - v), f = x => x.toFixed(1), base = Y(0);
  let line = '', area = ''; // the line has a gap wherever a play is still being looked at, so it never draws a guess
  const wait = st.gr.filter(i => !steps()[i].r && !steps()[i].err), runs = [];
  cv.forEach((p, k) => { if (!k || wait.some(i => i > cv[k - 1].i && i < p.i)) runs.push([p]); else runs[runs.length - 1].push(p); });
  for (const r of runs) { if (r.length < 2) { if (!r[0].end) line += `M${f(X(r[0].i) - 2)} ${f(Y(r[0].w))}h4`; continue; } const l = r.map((p, k) => `${k ? 'L' : 'M'}${f(X(p.i))} ${f(Y(p.w))}`).join(''); line += l; area += `${l}L${f(X(r[r.length - 1].i))} ${f(base)}L${f(X(r[0].i))} ${f(base)}Z`; }
  let lx = -99; const ticks = st.turns.filter(t => t.tn).map(t => { const x = X(t.i), show = x - lx >= (lx < 0 ? 0 : t.tn > 9 ? 30 : 24) && x < w - 12; const first = lx < 0; if (show) lx = first ? x + 24 : x; return `<path class="tk" d="M${f(x)} ${f(base)}v5"/>${show ? `<text x="${f(x)}" y="${h - 4}"${first ? '' : ' text-anchor="middle"'}>${first ? 'Turn ' : ''}${t.tn}</text>` : ''}`; }).join('');
  const pt = cv.filter(p => BAD.includes(p.g)).map(p => `<g class="pt g-${p.g}" transform="translate(${f(X(p.i) - 6.5)} ${f(Y(p.w) - 6.5)}) scale(.8125)">${SHAPE[p.g]}</g>`).join('');
  const now = cv.find(p => p.i === st.cur), cx = f(X(Math.min(st.cur, n)));
  el.innerHTML = `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true" focusable="false"><text x="0" y="${f(Y(1) + 5)}">100%</text><text x="0" y="${f(Y(.5) + 5)}">Even</text><text x="0" y="${f(base + 1)}">0%</text>
    <path class="ax" d="M${L} ${f(base)}H${w - R}"/>${area ? `<path class="ar" d="${area}"/>` : ''}<path class="ev" d="M${L} ${f(Y(.5))}H${w - R}"/>${ticks}${line ? `<path class="wl" d="${line}"/>` : ''}<path class="cu" d="M${cx} ${T - 6}V${f(base)}"/>${pt}${now ? `<circle class="cd" cx="${cx}" cy="${f(Y(now.w))}" r="${BAD.includes(now.g) ? 9 : 4.5}"${BAD.includes(now.g) ? ' fill="none"' : ''}/>` : ''}</svg>${cv.some(p => !p.end) ? '' : '<p class="rvw-msg">The line appears as your plays are looked at.</p>'}`;
  st.geo = { L, R, w, n };
}
function graphClick(e) {
  const b = st.$.graph.getBoundingClientRect(), g = st.geo; if (!b.width) return;
  const x = (e.clientX - b.left) * g.w / b.width, px = p => g.L + (g.w - g.L - g.R) * p.i / g.n; let best = null, bd = 1e9;
  for (const p of st.curve) { const d = Math.abs(px(p) - x) - (BAD.includes(p.g) ? 6 : 0); if (d < bd) { bd = d; best = p; } } // the marked plays are easier to hit
  if (best) go(Math.min(best.i, last()));
}
const chance = s => s.r && s.r.win !== undefined ? pct(s.r.win) : s.err ? 'Not known' : 'Not yet';
function drawTable() {
  const ix = st.gr.length ? st.gr : steps().map((s, i) => s.r ? i : -1).filter(i => i >= 0);
  st.$.tbl.innerHTML = `<table><caption class="rvw-sr">Win chance before each graded play</caption><thead><tr><th scope="col">Turn</th><th scope="col">Your play</th><th scope="col">Chance</th><th scope="col">Grade</th></tr></thead><tbody>${ix.map(i => { const s = steps()[i]; return `<tr data-i="${i}"${i === st.cur ? ' aria-current="step"' : ''}><td>${s.tn || 'Start'}</td><th scope="row"><button type="button" data-rvw="go" data-i="${i}">${esc(T(s))}</button></th><td>${chance(s)}</td><td>${s.r && WORD[s.r.grade] ? badge(s.r.grade) : ''}</td></tr>`; }).join('')}${st.rec.result ? `<tr><td>End</td><th scope="row">Final result</th><td>${st.rec.result === 'win' ? 'You won' : 'You lost'}</td><td></td></tr>` : ''}</tbody></table>`;
  st.trs = new Map([...st.$.tbl.querySelectorAll('tr[data-i]')].map(r => [+r.dataset.i, r]));
}
function patchTable(i) { const r = st.trs && st.trs.get(i), s = steps()[i]; if (!r) return; r.cells[2].textContent = chance(s); r.cells[3].innerHTML = s.r && WORD[s.r.grade] ? badge(s.r.grade) : ''; }

/* ------------------------------------------------------------------ the current step */
const say = (k, html, on) => { const e = st.$[k]; e.hidden = on === false || !html; e.innerHTML = html || ''; };
/* one plain sentence for a grade without a suggestion, or for a step without a grade */
function verdictText(i) {
  const s = steps()[i], r = s.r;
  if (r) {
    if (r.grade === 'only') return 'This was the only real option, so there was nothing to choose.';
    if (r.grade === 'none') return 'There was nothing to compare here.';
    if (r.decided && r.mine) return 'The game was nearly decided, so nothing here changes much.';
    if (r.grade === 'close' && !r.after) return 'Too close to call: several plays did about as well.';
    if (r.sure === 'same') return 'Nothing did better. The best other play led to the same results.';
    if (r.mine && r.after) return `Fine, as long as “${r.after}” comes next.`;
    if (r.mine) return 'Nothing we tried did clearly better.';
    return '';
  }
  if (!s.mine) return '';
  if (s.err) return 'This play couldn’t be looked at.';
  if (s.auto || !s.a) return 'You didn’t pick this step yourself, so it isn’t graded.';
  if (s.a.t === 'manual' || s.a.t === 'rune') return 'Steps like this aren’t graded.';
  if (st.gr.includes(i)) return st.broken ? 'There’s no grade for this play.' : 'Not looked at yet. The grade shows up here when it’s ready.';
  const G = view(i); return G && G.pend && ['first', 'bfpick'].includes(G.pend.kind) ? 'Setup choices aren’t graded.' : st.gr.length || st.rec.done ? 'There was only one thing to do here, so it isn’t graded.' : '';
}
function when(i) { const s = steps()[i]; return s.tn ? `Turn ${s.tn}, ${low(s.ph || 'main phase')}` : s.ph || 'Setup'; }
const whyParts = (r, tag) => (r.because && W.parts ? W.parts(r.because, false) : []).map(([h, xs]) => `${h ? `<${tag}>${esc(h)}</${tag}>` : ''}${xs.map(t => `<p>${esc(t)}</p>`).join('')}`).join('');
const whyLine = r => (r.why || []).find(Boolean) || '';
function drawDecision() {
  const $ = st.$, i = st.cur, s = steps()[i];
  if (!s) {
    $.when.textContent = 'Game over'; $.lbl.textContent = ''; $.play.textContent = outcome(st.rec); $.grade.innerHTML = '';
    say('sug', ''); say('cost', ''); say('say', 'This is the final position.'); $.more.hidden = true; say('lines', ''); $.full.hidden = $.playon.hidden = true; return;
  }
  const r = s.r, sug = r && r.sug, c = sug && costText(r);
  $.when.textContent = when(i); $.grade.innerHTML = r ? badge(r.grade) : '';
  $.lbl.textContent = s.mine ? 'Your play' : ''; $.play.textContent = T(s);
  say('sug', sug ? `<span class="lbl">Suggested play</span> <span class="v"><span class="th" aria-hidden="true">${known(sug.c) ? pic(sug.c, 96) : ''}</span><b>${esc(sug.t)}</b></span>` : '');
  say('cost', c ? `Cost: <b>${c.n} of win chance</b>${c.r ? ` (${c.r})` : ''}` : '');
  const G = s.mine && view(i), ask = G && G.pend && G.pend.pi === st.rec.seat && !['first', 'mull', 'bfpick', 'discard'].includes(G.pend.kind) && G.pend.label ? W.plain(G.pend.label) : '';
  say('say', [sug && whyLine(r) ? esc(whyLine(r)) : esc(verdictText(i)), ask ? `You were asked: ${esc(ask)}` : ''].filter(Boolean).join('<br>'));
  const more = sug ? whyParts(r, 'h4') : ''; $.more.hidden = !more; if ($.moreB.dataset.i !== String(i) || $.moreB.dataset.t !== more) { $.moreB.innerHTML = more; $.moreB.dataset.i = i; $.moreB.dataset.t = more; }
  const own = s.mine && ['You ', `${st.rec.names[s.pi]} `].map(n => l => l.startsWith(n) && /^(?:plays?|moves?|hides?|keeps?|mulligans?|discards?|chooses?|pass(?:es)?)\b/.test(l.slice(n.length)));
  const ls = (s.lines || []).filter(l => !/^\s*[—–-]/.test(l.t)).map(l => logText(l.t)).filter(t => !t.startsWith(T(s)) && !(own && own.some(f => f(t)))); // not the play itself again
  say('lines', sug ? '' : ls.slice(0, r ? 3 : 5).map(t => `<li>${esc(t)}</li>`).join(''));
  $.full.hidden = !(r && r.opts && r.opts.length > 1); $.playon.hidden = !canPlayOn(i);
}
function drawWin() {
  const $ = st.$, i = st.cur, s = steps()[i];
  if (!s) { $.winN.textContent = st.rec.result === 'win' ? 'You won' : st.rec.result ? 'You lost' : 'Not finished'; $.winR.textContent = ''; }
  else if (s.r && s.r.win !== undefined) { const g = range(s.r.win, s.r.se); $.winN.textContent = pct(s.r.win); $.winR.textContent = `${g ? g + ', ' : ''}before this play`; }
  else {
    const p = st.curve.filter(p => p.i < i && !p.end).pop();
    $.winN.textContent = p ? pct(p.w) : 'No number yet';
    $.winR.textContent = p ? `at your last graded play, ${p.tn ? 'turn ' + p.tn : 'before turn 1'}` : s.mine && st.gr.includes(i) && !st.broken ? 'this play is still being looked at' : 'your first graded play comes later';
  }
  $.winN.classList.toggle('w', !/%/.test($.winN.textContent));
  const g = $.graph; g.setAttribute('aria-valuemax', last() + 1); g.setAttribute('aria-valuenow', i + 1); g.setAttribute('aria-valuetext', stepText(i, true));
}
function stepText(i, win) { const s = steps()[i]; if (!s) return 'Final position. ' + outcome(st.rec); return `${s.tn ? `Turn ${s.tn}. ` : ''}${T(s)}.${s.r && WORD[s.r.grade] ? ` ${WORD[s.r.grade]}.` : ''}${win && s.r && s.r.win !== undefined ? ` Win chance ${low(pct(s.r.win))}.` : ''}`; }
function drawNav() {
  const $ = st.$, i = st.cur, s = steps()[i], off = (b, x) => b.setAttribute('aria-disabled', x ? 'true' : 'false');
  $.cnt.textContent = `${i + 1} of ${last() + 1}`; $.cntG.innerHTML = s && s.r ? badge(s.r.grade) : '';
  off($.prev, i <= 0); off($.next, i >= last()); off($.pturn, turnTo(-1) === null); off($.nturn, turnTo(1) === null); off($.nbad, nextBad() === null);
}

/* ------------------------------------------------------------------ moving */
function go(i) {
  if (!st || i === null || i < 0 || i > last() || i === st.cur) return;
  const from = st.cur; st.cur = i; if (!st.moved && !st.$.sumB.contains(D().activeElement)) { st.moved = true; setSum(false); } /* the board needs the room once you step through; the heading stays */ drawBoard(); drawDecision(); drawGraph(); drawWin(); drawNav(); markRow(from);
  clearTimeout(st.say); const me = st; st.say = setTimeout(() => { if (st === me) st.$.live.textContent = `Step ${i + 1} of ${last() + 1}. ${stepText(i)}`; }, 200); // one message when keys repeat
}
function turnTo(d) {
  const tn = i => i >= steps().length ? 1e9 : steps()[i].tn; let i = st.cur; const t = tn(i);
  if (d > 0) { while (i <= last() && tn(i) === t) i++; return i > last() ? null : i; }
  while (i >= 0 && tn(i) === t) i--; if (i < 0) return null; const p = tn(i); while (i > 0 && tn(i - 1) === p) i--; return i;
}
function nextBad() { const xs = steps().map((s, i) => s.r && BAD.includes(s.r.grade) ? i : -1).filter(i => i >= 0); if (!xs.length || xs.length === 1 && xs[0] === st.cur) return null; const n = xs.find(i => i > st.cur); return n === undefined ? xs[0] : n; }

/* ------------------------------------------------------------------ what the costly plays have in common */
/* sorts a costly play by what was done and what would have been better, both read off the two actions themselves */
function habit(s) {
  const a = s.a, b = s.r.sug && s.r.sug.a; if (!a || !b) return null;
  const resp = s.ph === 'Showdown' || s.ph === 'Response', atk = x => x.t === 'move' && x.dest !== 'base';
  if (s.ph === 'Opening hand') return 'Your opening hand: another swap was better';
  if (a.t === 'answer') return 'Choices on a card: another pick was better';
  if (resp) return a.t === 'pass' ? 'You passed when a response was better' : b.t === 'pass' ? 'You used a response that was better saved' : 'You responded, but another response was better';
  if (a.t === 'end') return atk(b) ? 'You ended the turn with a better move left' : b.t === 'move' ? 'You ended the turn with units better off at base' : 'You ended the turn with a better play left';
  if (a.t === 'move') return b.t === 'move' ? 'You moved, but other units or another place was better' : b.t === 'end' ? 'You moved when holding back was better' : 'You moved before a play that was better first';
  if (a.t === 'play' && b.t === 'play' && a.uid === b.uid) return 'The right card, but in another place or way';
  if (b.t === 'move') return 'You used a card when moving first was better';
  if (b.t === 'end') return 'You used a card that was better saved';
  return 'You used one card when another was better';
}
function habits() {
  const m = new Map(); steps().forEach((s, i) => { if (!s.r || !BAD.includes(s.r.grade)) return; const t = habit(s); if (!t) return; const x = m.get(t) || { t, n: 0, c: 0, i }; x.n++; if (s.r.gap > (steps()[x.i].r.gap || 0)) x.i = i; x.c += s.r.gap; m.set(t, x); });
  return [...m.values()].sort((a, b) => b.c - a.c);
}

/* ------------------------------------------------------------------ the summary and the analysis */
function drawSummary() {
  const $ = st.$, sum = summary(), c = sum.c, bad = c.inaccuracy + c.mistake + c.blunder, done = st.rec.done || st.over, fine = c.best + c.close;
  $.sumT.textContent = bad ? `${plural(bad, 'play')} to look at${bad > 3 ? ', costliest first' : ''}` : done ? 'No plays to look at' : 'Plays to look at';
  const lis = [...$.jumps.children]; $.jumps.hidden = !bad;
  lis.forEach((li, k) => {
    const i = sum.worst[k], b = li.firstChild; li.hidden = i === undefined; if (i === undefined) return;
    const s = steps()[i], key = i + s.r.grade; if (li.dataset.k === key) return; li.dataset.k = key; b.dataset.i = i;
    b.innerHTML = `${badge(s.r.grade)}<span class="tx">${s.tn ? `Turn ${s.tn}: ` : ''}${esc(T(s))}</span>`;
  });
  for (const g of GRADES) $.counts.querySelector(`[data-g="${g}"]`).innerHTML = badge(g, c[g]);
  $.counts.hidden = !sum.n;
  const hb = done && bad > 1 ? habits().slice(0, 3) : []; $.hab.hidden = !hb.length;
  $.habL.innerHTML = hb.map(x => `<li>${esc(x.t)} <span>(${plural(x.n, 'play')}${x.n > 1 ? ', costliest on' : ' on'} ${steps()[x.i].tn ? `turn ${steps()[x.i].tn}` : 'the opening hand'})</span></li>`).join('');
  const errs = st.gr.filter(i => steps()[i].err && !steps()[i].r).length;
  $.sumOk.textContent = !done || !sum.n ? '' : `For ${fine} of ${plural(sum.n, 'graded play')}, nothing we tried did clearly better.`;
  const msg = st.broken || errs && errs === st.gr.length ? 'The review couldn’t run on this device, so there are no new grades. You can still step through the whole game.'
    : done && !st.gr.length && !sum.n ? 'There were no plays to grade in this game. You can still step through it.' : done && errs ? `${plural(errs, 'play')} couldn’t be looked at. The rest of the review is complete.` : '';
  $.sumMsg.hidden = !msg; if ($.sumMsg.textContent !== msg) $.sumMsg.textContent = msg;
}
function summary() { try { return RR.summary(st.rec); } catch (e) { return st.rec.sum || { c: { best: 0, close: 0, good: 0, inaccuracy: 0, mistake: 0, blunder: 0 }, n: 0, worst: [] }; } }
function progress(p) {
  const $ = st.$, busy = p && !p.over && !st.broken; $.prog.hidden = !busy; if (!busy) return;
  $.progB.max = Math.max(1, p.total); $.progB.value = p.done;
  $.progT.textContent = p.left > 0 ? `Looking at your plays: ${p.done} of ${p.total}` : `Taking a second look at ${plural(p.second, 'play')}`;
}
function tell(k, t) { if (st.told[k]) return; st.told[k] = 1; st.$.live2.textContent = t; }
function tick(p) {
  st.broken = !!(RR.broken && RR.broken()); st.over = !!p.over || st.broken; let hit = false;
  for (const i of st.gr) { const s = steps()[i]; if (st.seen.get(i) === (s.r || s.err)) continue; st.seen.set(i, s.r || s.err); hit = st.dirty = true; patchRow(i); patchTable(i); if (i === st.cur) { drawDecision(); drawBoard(); refreshFull(i); } }
  if (hit || !st.curve.length) { drawGraph(); drawWin(); drawNav(); }
  drawSummary(); progress(p);
  if (st.broken) { tell('end', 'The review couldn’t run on this device. You can still step through the game.'); drawDecision(); return; }
  if (!p.over) tell('start', `Looking at ${plural(p.total, 'play')}. You can step through the game while this runs.`);
  if (p.total > 5 && p.done >= p.total / 2 && p.left > 0) tell('half', 'About halfway through your plays.');
  if (p.over) { tell('end', `Review done. ${st.$.sumT.textContent}.`); st.dirty = false; }
}
function start() {
  const rec = st.rec, me = st;
  try { st.gr = RR.gradable(rec); } catch (e) { st.gr = steps().map((s, i) => s.r ? i : -1).filter(i => i >= 0); }
  for (const i of st.gr) { st.rows[i].classList.add('gr'); const s = steps()[i]; if (s.r) st.seen.set(i, s.r); }
  drawDecision(); drawWin(); if (!st.$.tbl.hidden) drawTable();
  if (rec.done) { drawSummary(); return; }
  for (const i of st.gr) delete steps()[i].err; // a play that failed last time gets another try
  if (RR.broken && RR.broken()) { tick({ total: st.gr.length, done: 0, left: st.gr.length, second: 0 }); return; }
  try { st.an = RR.analyse(rec, p => { if (st === me) tick(p); }); } catch (e) { st.broken = st.over = true; drawSummary(); drawDecision(); drawWin(); }
}

/* ------------------------------------------------------------------ windows on top: full decision, grade guide, one card */
function push(title, body, opt) {
  const o = opt || {}, id = 'rvwd' + (++uid), el = D().createElement('div'), act = D().activeElement; el.className = 'rvw-ov ' + (o.cls || '');
  el.innerHTML = `<div class="rvw-dlg" role="dialog" aria-modal="true" aria-labelledby="${id}" tabindex="-1"><header><div>${o.eye ? `<p>${esc(o.eye)}</p>` : ''}<h2 id="${id}">${esc(title)}</h2></div>${btn('pop', 'Close')}</header><div class="bd">${body}</div>${o.foot ? `<footer>${o.foot}</footer>` : ''}</div>`;
  const d = { el, from: act, u: act && act.dataset && act.dataset.u, key: o.key };
  under(true); st.dlg.push(d); st.el.appendChild(el); el.querySelector('.rvw-dlg').focus({ preventScroll: true });
}
function under(on) { const top = st.dlg[st.dlg.length - 1]; for (const n of top ? [top.el] : [...st.el.children].filter(n => !n.classList.contains('rvw-sr'))) n.inert = on, n.toggleAttribute('inert', on); }
function pop() {
  const d = st.dlg.pop(); if (!d) return; d.el.remove(); under(false);
  const f = d.from && d.from.isConnected && !d.from.hidden ? d.from : d.u && st.nodes.get(d.u) ? st.nodes.get(d.u).el : st.el; f.focus({ preventScroll: true });
}
const topDlg = () => st.dlg.length ? st.dlg[st.dlg.length - 1].el.querySelector('.rvw-dlg') : null;
function sureText(r) {
  const f = r.f || r.runs || 0, per = `${f} simulated games per play`;
  if (r.decided) return 'The game was nearly decided, so nothing here changes much.';
  if (r.sure === 'clear') return `Clear: the gap held up in ${per}.`;
  if (r.sure === 'lean') return `Leaning: the suggested play came out ahead over ${per}, but a gap this small could still be luck.`;
  if (r.sure === 'same') return `Too close to call: the two best plays led to the same results over ${per}.`;
  return `Too close to call: the plays came out about even over ${per}.`;
}
function lineHtml(x, title, cls) {
  return `<section class="rvw-line ${cls}"><h3><span class="lbl">${title}</span> ${esc(x.t)}</h3><p class="wn">Wins <b>${low(pct(x.win))}</b> of simulated games</p>${x.next && x.next.length ? `<h4>One way it can go</h4><ol>${x.next.map(n => `<li><b>${esc(who(n.pi))}:</b> ${esc(n.t)}</li>`).join('')}</ol>` : ''}</section>`;
}
function fullBody(i) {
  const s = steps()[i], r = s.r, c = r.sug && costText(r), quick = r.opts.some(o => !o.final), next = [r.you, r.sug].some(x => x && x.next && x.next.length);
  const why = (r.why || []).filter(Boolean), v = verdictText(i);
  const tag = o => [o.played ? 'Your play' : '', o.best && r.sug ? 'Suggested' : '', o.final ? '' : 'Quick look'].filter(Boolean).map(t => `<span class="rvw-pill">${t}</span>`).join('');
  return `<div class="hd">${badge(r.grade)}${c ? `<p>Cost: <b>${c.n} of win chance</b>${c.r ? ` (${c.r})` : ''}</p>` : `<p>${esc(v)}</p>`}</div>
    <div class="two">${r.you ? lineHtml(r.you, 'Your play', 'you') : ''}${r.sug ? lineHtml(r.sug, 'Suggested play', 'sg') : ''}</div>
    ${c && r.you && Math.abs(100 * (r.sug.win - r.you.win) - r.gap) >= 1.5 ? `<p class="nt">The cost is a little ${100 * (r.sug.win - r.you.win) > r.gap ? 'smaller' : 'larger'} than the gap between these two numbers, because some of any gap is luck in the simulated games.</p>` : ''}
    ${next ? '<p class="nt">These next steps are one example. Cards you couldn’t see are guesses, so they can differ from the real game.</p>' : ''}
    ${r.sug ? `<section><h3>Why the suggested play did better</h3>${r.because ? `<div class="wy"><p class="w1">${esc(r.because.first)}</p>${whyParts(r, 'h4')}${r.because.tested ? '<p class="nt">Checked by playing on without what’s named here, one thing at a time: the gap between the two plays got smaller.</p>' : ''}</div>` : why.length ? `<ul class="why">${why.map(t => `<li>${esc(t)}</li>`).join('')}</ul>` : '<p>It won more of the simulated games, but no single reason stood out.</p>'}</section>` : ''}
    ${(r.notes || []).length ? `<section><h3>Keep in mind</h3><ul class="why">${r.notes.map(t => `<li>${esc(t)}</li>`).join('')}</ul></section>` : ''}
    <section><h3>Everything we compared</h3><ol class="rvw-opts">${r.opts.map(o => `<li class="${o.played ? 'you' : o.best && r.sug ? 'sg' : ''}"><span class="tx">${esc(o.t)} ${tag(o)}</span><b>${pct(o.win)}</b><span class="obar" aria-hidden="true"><i style="width:${Math.max(1, Math.min(100, 100 * o.win)).toFixed(1)}%"></i></span></li>`).join('')}</ol><p class="nt">The number is how often each play won in the simulated games.${quick ? ' Quick look means we only tried it in a few games, so that number is rough.' : ''}</p></section>
    <section><h3>How sure is this?</h3><p>${esc(sureText(r))}</p><p>Suggestions come from Rift Engine’s bots playing each line out. They can miss long-term plans, bluffs and reads on your opponent.</p></section>`;
}
function openFull() { const i = st.cur, s = steps()[i]; if (s && s.r && s.r.opts && s.r.opts.length) push('Full decision', fullBody(i), { eye: when(i), key: 'full' + i, foot: btn('guide', 'Grade guide'), cls: 'full' }); }
function refreshFull(i) { const d = st.dlg.find(x => x.key === 'full' + i); if (!d) return; const w = d.el.querySelector('.rvw-dlg'), y = w.scrollTop; d.el.querySelector('.bd').innerHTML = fullBody(i); w.scrollTop = y; }
function openGuide() {
  const rows = [['best', 'As good as anything we found.', 'None to speak of'], ['close', 'Too close to tell apart from the top play.', 'Not clear'], ['good', 'Slightly behind the top play.', 'Usually under 5'], ['inaccuracy', 'A bit worse than the top play.', '5 to 10'], ['mistake', 'Clearly worse than the top play.', '10 to 20'], ['blunder', 'Gave away a big part of your chances.', '20 or more']];
  push('Grade guide', `<div class="rvw-gt"><table><caption class="rvw-sr">What each grade means</caption><thead><tr><th scope="col">Grade</th><th scope="col">What it means</th><th scope="col">Points lost</th></tr></thead><tbody>${rows.map(([g, a, b]) => `<tr><th scope="row">${badge(g)}</th><td>${a}</td><td>${b}</td></tr>`).join('')}</tbody></table></div>
    <section><h3>What a point of win chance is</h3><p>If the top play wins 60 of 100 simulated games and your play wins 53, your play cost 7 points of win chance.</p></section>
    <section><h3>What we judge</h3><p>Each play is judged on what you could see at the time. Cards you couldn’t see are filled in with guesses, many times over. A lucky or unlucky draw later on doesn’t change a grade, and hidden cards stay hidden in this review.</p></section>
    <section><h3>When we hold a grade back</h3><ul class="why"><li>A low grade needs clear evidence. Without it, the play gets a milder grade.</li><li>When a game is almost decided, Inaccuracy is the lowest grade a play can get.</li><li>When there was only one option, there is no grade.</li></ul></section>
    <section><h3>How far to trust it</h3><p>Every number here is an estimate from simulated games played by Rift Engine’s bots. In a two-player game, the win chance is pulled a little toward even, because simulated games are too sure near 0% and 100%. The bots can miss long-term plans, bluffs and reads on your opponent. Use a grade as a reason to look again.</p></section>`, { key: 'guide', cls: 'guide' });
}
const TYPE = { U: 'Unit', S: 'Spell', G: 'Gear', L: 'Legend', B: 'Battlefield', R: 'Rune' };
function openCard(ci, extra) {
  const c = known(ci) ? card(ci) : null; if (!c) { push('Hidden card', '<p>You couldn’t see this card at the time, so it stays hidden here.</p>', { cls: 'card' }); return; }
  const cost = 'USG'.includes(c.type) ? `, costs ${c.e} energy${c.p ? ` and ${c.p} power` : ''}` : '';
  push(c.name, `<div class="one${c.type === 'B' ? ' land' : ''}">${pic(ci, 480, c.name + ' card')}<div><p><b>${TYPE[c.type] || 'Card'}${cost}</b>${c.type === 'U' ? `<br>Printed might ${c.m}` : ''}</p>${extra ? `<p>Now: ${esc(extra)}.</p>` : ''}<p>${esc(W.plain(c.text)) || 'This card has no rules text.'}</p></div></div>`, { cls: 'card' });
}
function openTrash(q) { const G = view(st.cur), xs = G.P[q].trash.map(u => G.O[u]).filter(Boolean).reverse(); push(`${whose(q)} trash`, `<p>${plural(xs.length, 'card')}, newest first.</p><ul class="rvw-tr">${xs.map(o => `<li><span class="th" aria-hidden="true">${known(o.c) ? pic(o.c, 96) : ''}</span>${esc(known(o.c) ? card(o.c).name : 'Hidden card')}</li>`).join('')}</ul>`, { cls: 'card' }); }

/* ------------------------------------------------------------------ input */
const narrow = () => !!(root.matchMedia && root.matchMedia('(max-width:759px)').matches);
function onClick(e) {
  const t = e.target; if (t.classList && t.classList.contains('rvw-ov')) { pop(); return; }
  const b = t.closest && t.closest('[data-rvw]'); if (!b || !st.el.contains(b)) return; if (b.getAttribute('aria-disabled') === 'true') return;
  const d = b.dataset;
  switch (d.rvw) {
    case 'close': close(); return; case 'pop': pop(); return; case 'guide': openGuide(); return; case 'full': openFull(); return; case 'playon': askPlayOn(); return; case 'playgo': playOn(); return;
    case 'prev': go(st.cur - 1); return; case 'next': go(st.cur + 1); return; case 'pturn': go(turnTo(-1)); return; case 'nturn': go(turnTo(1)); return; case 'nbad': go(nextBad()); return;
    case 'graph': graphClick(e); return;
    case 'go': {
      go(+d.i); if (!b.classList.contains('rvw-jump') || !narrow()) return;
      setSum(false); st.$.scroll.scrollTop = st.el.scrollTop = 0; st.el.querySelector('[data-rvw="sum"]').focus({ preventScroll: true }); return; // on a phone the list folds away so the board is in view
    }
    case 'sum': st.moved = true; setSum(b.getAttribute('aria-expanded') !== 'true'); return;
    case 'fold': { const k = +d.k, on = b.getAttribute('aria-expanded') !== 'true'; fold(k, on); if (on) st.kept.add(k); else st.kept.delete(k); return; }
    case 'table': { const on = st.$.tbl.hidden; if (on) drawTable(); st.$.tbl.hidden = !on; st.$.graph.hidden = on; b.setAttribute('aria-expanded', on); b.textContent = on ? 'Show as graph' : 'Show as table'; if (!on) drawGraph(); return; }
    case 'card': { const G = view(st.cur), o = G && G.O[d.u]; if (o) openCard(o.c, state(G, o).join(', ')); return; }
    case 'bf': { const G = view(st.cur), x = G && G.bfs[+d.i]; if (x) openCard(x.c, x.ctrl === null ? 'nobody controls it' : `${x.ctrl === st.rec.seat ? 'you control' : who(x.ctrl) + ' controls'} it`); return; }
    case 'trash': openTrash(+d.q); return;
  }
}
function setSum(on) { st.el.querySelector('[data-rvw="sum"]').setAttribute('aria-expanded', on); st.$.sumB.hidden = !on; }
function onKey(e) {
  if (!st) return; const d = topDlg(); e.stopPropagation(); // the table under this screen must not react
  if (e.key === 'Tab') { trap(e, d || st.el); return; }
  if (e.key === 'Escape') { e.preventDefault(); if (d) pop(); else close(); return; }
  const t = e.target, tn = t && t.tagName; if (d || e.ctrlKey || e.altKey || e.metaKey || tn === 'INPUT' || tn === 'SELECT' || tn === 'TEXTAREA' || t && t.isContentEditable) return;
  const k = e.key, onG = t === st.$.graph; let to;
  if (k === 'ArrowLeft') to = e.shiftKey ? turnTo(-1) : st.cur - 1; else if (k === 'ArrowRight') to = e.shiftKey ? turnTo(1) : st.cur + 1;
  else if (k === 'ArrowUp' && (e.shiftKey || onG)) to = e.shiftKey ? turnTo(-1) : st.cur + 1; else if (k === 'ArrowDown' && (e.shiftKey || onG)) to = e.shiftKey ? turnTo(1) : st.cur - 1;
  else if (onG && k === 'PageUp') to = turnTo(1); else if (onG && k === 'PageDown') to = turnTo(-1);
  else if (k === 'Home') to = 0; else if (k === 'End') to = last(); else if (k === 'm' || k === 'M') to = nextBad(); else return;
  e.preventDefault(); go(to);
}
function trap(e, box) {
  const xs = [...box.querySelectorAll('button,[tabindex="0"],summary,a[href]')].filter(n => !n.disabled && !n.closest('[hidden]') && !n.closest('[inert]')); if (!xs.length) { e.preventDefault(); return; }
  const a = D().activeElement, f = xs[0], l = xs[xs.length - 1], out = !box.contains(a);
  if (e.shiftKey && (a === f || a === box || out)) { e.preventDefault(); l.focus(); } else if (!e.shiftKey && (a === l || out)) { e.preventDefault(); f.focus(); }
}
function onImg(e) { // a picture that won't load: try the full-size one, then show the card's name instead
  const im = e.target; if (!st || !im || im.tagName !== 'IMG' || !st.el.contains(im)) return; e.stopImmediatePropagation();
  if (!im.dataset.tried && im.dataset.raw && im.getAttribute('src') !== im.dataset.raw) { im.dataset.tried = 1; im.src = im.dataset.raw; return; }
  st.noImg.add(im.dataset.raw); im.remove();
}

/* ------------------------------------------------------------------ playing on from a position */
/* only from the player's own choices: there the board waits for them, and their view holds all they need */
function canPlayOn(i) { const s = steps()[i]; return !!(O.onPlay && s && s.mine && s.a && !s.auto && s.a.t !== 'manual' && s.V && !['Setup', 'Opening hand'].includes(s.ph)); }
function askPlayOn() {
  const s = steps()[st.cur], sug = s.r && s.r.sug, old = O.unfinished && O.unfinished();
  push('Play on from here', `<p>You take over your side at ${s.tn ? `turn ${s.tn}` : 'this point'}, and ${st.rec.n > 2 ? 'bots play' : 'a bot plays'} the other side${st.rec.n > 2 ? 's' : ''}.</p><p>The cards you couldn’t see are dealt again at random, so it won’t go exactly the same way.</p>${sug ? `<p>Suggested play: <b>${esc(sug.t)}</b></p>` : ''}${old ? '<p><b>This replaces your unfinished game.</b></p>' : ''}`, { cls: 'small', foot: btn('playgo', 'Start playing', ' data-main') });
}
function playOn() {
  const s = steps()[st.cur], rec = st.rec; let G = null;
  try { G = RV.world(s.V, rec.seat, { lists: rec.list ? { [rec.seat]: rec.list } : {} }, Math.floor(Math.random() * 2 ** 31)); } catch (e) { /* a damaged step */ }
  if (!G) return; close(true); if (entry) { entry = false; leaving = true; hist(h => h.back()); }
  O.onPlay(G, rec);
}

/* ------------------------------------------------------------------ open and close */
/* the phone's back button (or swipe) closes what's on top: first a window, then the review. One history entry stands for
   the open review; closing it any other way takes that entry back out. */
let entry = false, leaving = false;
const hist = f => { try { f(root.history); } catch (e) { /* no history here: the Close button still works */ } };
const enter = () => hist(h => { h.pushState({ rvw: 1 }, ''); entry = true; });
function onBack() {
  if (leaving) { leaving = false; if (st && !entry) enter(); return; }
  if (!entry) return; entry = false; if (!st) return;
  if (st.dlg.length) { pop(); enter(); } else close();
}
if (root.addEventListener) root.addEventListener('popstate', onBack);
async function open(id) { ready(); const from = D().activeElement, rec = await RR.load(id); if (!rec) return false; openRec(rec, from); return true; }
function openRec(rec, from) {
  ready(); if (st) close(true);
  const el = D().createElement('div'), id = 'rvw' + (++uid);
  st = { rec, cur: 0, el, from: from || D().activeElement, id, views: new Map(), facts: [], nodes: new Map(), noImg: new Set(), dlg: [], kept: new Set(), gr: [], seen: new Map(), curve: [], told: {}, over: false, broken: false, dirty: false, an: null };
  groupUp(); el.className = 'rvw'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-labelledby', id + 't'); el.tabIndex = -1; el.innerHTML = frame(id);
  const $ = st.$ = { scroll: el.querySelector('.rvw-scroll') }; el.querySelectorAll('[data-r]').forEach(n => { $[n.dataset.r] = n; });
  st.rows = []; el.querySelectorAll('.rvw-row').forEach(b => { st.rows[+b.dataset.i] = b; });
  st.folds = {}; el.querySelectorAll('.rvw-x').forEach(b => { st.folds[b.dataset.k] = { b, l: el.querySelector('#' + b.getAttribute('aria-controls')) }; });
  st.rest = [...D().body.children].filter(n => !n.inert && !n.hasAttribute('inert') && !['SCRIPT', 'STYLE'].includes(n.tagName)); for (const n of st.rest) { n.inert = true; n.setAttribute('inert', ''); }
  D().body.appendChild(el); D().documentElement.classList.add('rvw-open');
  el.addEventListener('click', onClick); root.addEventListener('keydown', onKey, true); root.addEventListener('error', onImg, true);
  steps().forEach((s, i) => { if (s.r && BAD.includes(s.r.grade)) patchRow(i); });
  settle(); drawGraph(); drawBoard(); drawDecision(); drawWin(); drawNav(); drawSummary(); markRow(-1);
  if (root.ResizeObserver) { let w = 0; st.ro = new root.ResizeObserver(() => { const n = $.graph.clientWidth; if (st && n && n !== w) { w = n; settle(); drawGraph(); } }); st.ro.observe($.graph); }
  el.focus({ preventScroll: true }); if (!entry && !leaving) enter();
  const me = st; setTimeout(() => { if (st === me) { start(); thumbs(0); } }, 0); // first paint, then the slow parts
}
/* what you played and what was better: over the board on a phone, beside it on a wide screen */
function settle() {
  const $ = st.$, up = narrow(); if (up === ($.dec.parentNode === $.scroll)) return; const f = D().activeElement, held = f && $.dec.contains(f);
  if (up) $.scroll.insertBefore($.dec, $.boardS); else $.panel.insertBefore($.dec, $.time); if (held) f.focus({ preventScroll: true });
}
function close(quiet) {
  if (!st) return; const s = st; st = null;
  clearTimeout(s.tm); clearTimeout(s.say); if (s.ro) s.ro.disconnect();
  if (s.an) { try { s.an.stop(); } catch (e) {} } if (s.dirty && RR.save) { try { Promise.resolve(RR.save(s.rec)).catch(() => {}); } catch (e) {} }
  root.removeEventListener('keydown', onKey, true); root.removeEventListener('error', onImg, true); s.el.remove(); D().documentElement.classList.remove('rvw-open');
  for (const n of s.rest) { n.inert = false; n.removeAttribute('inert'); }
  if (quiet === true) return;
  if (entry) { entry = false; leaving = true; hist(h => h.back()); }
  if (O.onClose) O.onClose(s.rec); // may redraw the page behind, so look for the opener after it
  let f = s.from; if (!f || !f.isConnected || f === D().body) f = [...D().querySelectorAll('[data-act="review"]')].find(b => b.dataset.id === s.rec.id) || [...D().querySelectorAll('[data-act="review"]')][0];
  if (f && f.focus) f.focus();
}

/* ------------------------------------------------------------------ the list of recent games */
function ago(t) { const d = new Date(t), n = new Date(), day = x => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime(), k = Math.round((day(n) - day(d)) / 864e5), h = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); return k <= 0 ? `today at ${h}` : k === 1 ? `yesterday at ${h}` : d.toLocaleDateString([], { month: 'short', day: 'numeric', year: d.getFullYear() === n.getFullYear() ? undefined : 'numeric' }); }
function recentHtml(metas) {
  ready(); if (!metas || !metas.length) return '';
  return `<section class="rvw-recent" aria-labelledby="rvw-recent-h"><h2 class="cn" id="rvw-recent-h">Recent games</h2><ul>${metas.map(m => {
    const them = m.names.map((x, q) => q).filter(q => !byMe(m, q)), leg = W.list(them.map(q => known(m.legends[q]) ? short(m.legends[q]) : m.names[q])), res = m.result === 'win' ? 'Win' : m.result === 'loss' ? 'Loss' : 'Not finished', p = m.pts || [];
    const score = m.result ? m.n === 2 || m.format === '2v2' ? `${p[m.seat]} to ${p[them[0]]}` : `${p[m.seat]} points, others ${W.list(them.map(q => String(p[q])))}` : '';
    const bad = m.sum && m.sum.c ? BAD.reduce((n, g) => n + (m.sum.c[g] || 0), 0) : -1, t = ago(m.when), c = known(m.legends[them[0]]) ? card(m.legends[them[0]]) : null;
    return `<li><span class="th" aria-hidden="true">${c && c.img && !(O.art && !O.art()) ? `<img src="${esc(RB.imgUrl(c, 120))}" data-raw="${esc(RB.imgUrl(c))}" alt="" loading="lazy" decoding="async">` : ''}</span><div><p class="a"><b class="${m.result || ''}">${res}</b> ${esc(score)} against ${esc(leg)}</p><p class="b">${esc(W.list(them.map(q => m.names[q])))}, ${plural(m.turns || 0, 'turn')}, ${esc(t)}${bad > 0 ? `. ${plural(bad, 'play')} to look at` : bad === 0 ? '. No plays to look at' : ''}</p></div><div class="bt"><button type="button" class="btn sm" data-act="review" data-id="${esc(m.id)}" aria-label="Review game against ${esc(leg)}, ${esc(t)}">Review</button><button type="button" class="btn sm" data-act="reviewdel" data-id="${esc(m.id)}" aria-label="Delete game against ${esc(leg)}, ${esc(t)}">Delete</button></div></li>`;
  }).join('')}</ul></section>`;
}

const API = { init, open, openRec, close: () => close(), recentHtml, isOpen: () => !!st };
if (typeof module !== 'undefined' && module.exports) module.exports = API; else root.RiftReviewUI = API;
})(typeof window !== 'undefined' ? window : globalThis);
