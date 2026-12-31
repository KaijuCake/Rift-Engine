/* Live hints: a suggested play while a game is running. This file holds the small panel by the action bar, the marks on
   the table, and the rules for who has to agree online. The thinking is RiftReview.hint (review.js), in a worker, from
   the asking player's own view only. Nothing here sends anything: app.js carries the yes and no between players, and a
   hint itself never leaves the page that asked for it. */
(function (root) {
'use strict';
const doc = root.document;
const esc = s => String(s === undefined || s === null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let H = null; // the page's hooks: G(), seat(), can(), list(seat), pref(), ask(), still()

/* ------------------------------------------------------------------ who has agreed (online) */
/* st: { agree: [seats], by: the seat that asked or null, off: true once anyone said no or turned hints off }
   need: every seat with a person in it. Hints are on only when all of them have agreed themselves. */
const consent = {
  fresh: () => ({ agree: [], by: null, off: false }),
  on: h => !!h && !h.off && h.need.length > 0 && h.need.every(s => h.agree.includes(s)),
  view: (st, need) => ({ agree: st.agree.filter(s => need.includes(s)), by: st.by, off: !!st.off, need: need.slice() }),
  /* one player's word. Returns true if it changed anything. seat comes from the host's own list, never from the message */
  step(st, seat, v, need) {
    if (!need.includes(seat) || st.off) return false;
    if (v === 'ask' || (v === 'yes' && st.by !== null)) { if (st.agree.includes(seat)) return false; st.agree.push(seat); if (st.by === null) st.by = seat; return true; }
    if ((v === 'no' || v === 'off') && st.by !== null) { st.off = true; return true; }
    return false;
  },
  /* someone else now sits in a seat: their agreement can't be taken for granted, so everyone is asked afresh */
  reset(st) { const had = st.by !== null && !st.off; if (!st.off) { st.agree = []; st.by = null; } return had; },
  clean(h) {
    if (!h || typeof h !== 'object') return null;
    const seats = x => (Array.isArray(x) ? x : []).filter(s => Number.isInteger(s) && s >= 0 && s < 4).slice(0, 4);
    return { agree: seats(h.agree), need: seats(h.need), by: Number.isInteger(h.by) && h.by >= 0 && h.by < 4 ? h.by : null, off: !!h.off };
  },
};

/* ------------------------------------------------------------------ words */
/* the review explains a finished game against the play you made; a hint looks ahead and compares with the next best play */
const WORDS = [
  [/^You won within the next few turns in (\S+) of the simulated games, against (\S+) after your play\.$/, 'You win within a few turns in $1 of the test games, against $2 with the next best play.'],
  [/^Your opponent won within the next few turns in (\S+) of them, against (\S+) after your play\.$/, 'Your opponent wins within a few turns in $1 of the test games, against $2 with the next best play.'],
  [/^It scored you more: (\S+) points over the next few turns, against (\S+)\.$/, 'It scores you more over the next few turns: $1 points on average, against $2 with the next best play.'],
  [/^It scored you a little less now \((\S+) points against (\S+)\), but left you better placed\.$/, 'It scores a little less right away ($1 points against $2), but leaves you better placed.'],
  [/^It held your opponent to (\S+) points over the next few turns, against (\S+)\.$/, 'It holds your opponent to $1 points over the next few turns, against $2 with the next best play.'],
  [/^Your opponent scored a little more \((\S+) against (\S+)\), but it was worth it\.$/, 'Your opponent scores a little more ($1 against $2), but you still come out ahead.'],
  [/^You held (.+) afterwards in (\S+) of the simulated games, against (\S+)\.$/, 'You hold $1 afterwards in $2 of the test games, against $3 with the next best play.'],
  [/^You held (.+) less often \((\S+) against (\S+)\), and it still came out ahead\.$/, 'You hold $1 less often ($2 against $3), but you still come out ahead.'],
  [/^You kept more might on the board: (\S+) against (\S+)\.$/, 'It keeps more might on your side of the board: $1 on average, against $2 with the next best play.'],
  [/^It left your opponent with less might on the board: (\S+) against (\S+)\.$/, 'It leaves your opponent with less might on the board: $1 on average, against $2 with the next best play.'],
  [/^You kept more cards in hand: (\S+) against (\S+)\.$/, 'It keeps more cards in your hand: $1 on average, against $2 with the next best play.'],
  [/^Your opponent had fewer cards left: (\S+) against (\S+)\.$/, 'It leaves your opponent with fewer cards: $1 on average, against $2 with the next best play.'],
];
function ahead(s) { s = String(s || ''); for (const [re, t] of WORDS) if (re.test(s)) return s.replace(re, t); return s.replace(/ after your play\b/g, ' with the next best play').replace(/simulated games/g, 'test games'); }
const quote = t => `“${t}”`;
const list = xs => xs.length < 2 ? (xs[0] || '') : xs.slice(0, -1).join(', ') + ' and ' + xs[xs.length - 1];
const pct = x => Math.max(1, Math.min(99, Math.round(100 * x)));
/* a report from the worker (review-words.js) as the few lines the panel shows */
function read(r) {
  if (!r || !r.sug || !r.sug.t || r.grade === 'none') return null;
  const win = typeof r.win === 'number' && isFinite(r.win) ? `about ${pct(r.win)}% to win` : '', a = r.sug.a || null;
  if (r.grade === 'only') return { kind: 'only', t: r.sug.t, head: 'Only one play here', body: `The only play you have is ${quote(r.sug.t)}.`, sure: '', win, a };
  const tight = !['clear', 'lean'].includes(r.sure);
  if (tight) {
    const near = (r.opts || []).filter(o => o.t !== r.sug.t && o.final !== false && typeof o.win === 'number' && o.win >= (r.win || 0) - 0.05).map(o => o.t);
    const next = (r.opts || []).find(o => o.t !== r.sug.t); if (!near.length && next) near.push(next.t);
    const names = [r.sug.t, ...new Set(near)].slice(0, 3);
    return { kind: 'close', t: r.sug.t, names, head: 'Too close to call', body: names.length > 1 ? `${list(names.map(quote))} did about as well as each other. Pick the one you like.` : `${quote(names[0])} did about as well as anything else.`, sure: '', win, a };
  }
  const why = (r.why || [])[0], note = (r.notes || [])[0];
  return { kind: 'play', t: r.sug.t, head: 'Try: ' + r.sug.t, body: why ? ahead(why) : note || 'It did best on average when your options were played out.', sure: r.sure === 'clear' ? 'clear' : 'leaning', sureNote: r.sure === 'clear' ? 'well ahead of the next best play' : 'a little ahead of the next best play', win, a };
}

/* ------------------------------------------------------------------ thinking */
let P = null;                 // the hint on screen: { key, seat, state: 'think' | 'done' | 'none' | 'fail', d, mini, shown, auto, job }
let closed = null, autoT = 0, autoKey = null, later = null; // closed: the position whose hint was dismissed; later: the request put off
const known = new Map();      // hints already worked out, by position
const LIMIT = 20000;
const rr = () => root.RiftReview;
function able() { return typeof root.Worker === 'function' && !!rr() && !(rr().broken && rr().broken()); }
/* what makes this a different decision. Picking cards for a choice doesn't change it, so the hint stays while you pick. */
function keyOf(G, seat) {
  const p = G.pend;
  return [G.gid, seat, rr() ? rr().mark(G) : G.tn, p ? p.kind + ':' + (p.key || '') + ':' + (p.what || '') + ':' + (p.cands || p.options || p.cards || []).join(',') : '', (G.P[seat].hand || []).join(','), (G.plays || []).length, G.prio ? 'p' : '', G.sd ? 's' + G.sd.bf : ''].join('|');
}
/* the only legal thing to do, if there is just one: no need to think about that */
function single(G, seat, lst) {
  const RV = root.RV, W = root.RVW; if (!RV || !W || !rr().viewStr) return null;
  try { const w = RV.world(rr().viewStr(G, seat), seat, { lists: lst ? { [seat]: lst } : {} }, 5), xs = RV.options(w, seat); return xs.length === 1 ? { grade: 'only', sug: { t: W.label(w, seat, xs[0]), a: xs[0] } } : null; } catch (e) { return null; }
}
function start(auto) {
  if (!H || !H.can()) return;
  const G = H.G(), seat = H.seat(), key = keyOf(G, seat);
  drop(); const me = P = { key, seat, auto: !!auto, state: 'think', d: null, mini: !!auto && !wide(), shown: false, job: null };
  closed = null;
  if (!able()) { me.state = 'none'; if (auto) { closed = key; P = null; } say(auto ? '' : TXT.none); draw(); return; }
  if (known.has(key)) { settle(me, known.get(key)); return; }
  const lst = H.list(seat), one = single(G, seat, lst); if (one) { settle(me, one); return; }
  draw();
  try {
    me.job = rr().hint(G, seat, lst);
    me.t = setTimeout(() => { if (P === me && me.state === 'think') settle(me, null); }, LIMIT);
    me.job.promise.then(r => { if (P === me) settle(me, r); }, () => { if (P === me) settle(me, null); });
  } catch (e) { settle(me, null); }
}
function settle(me, r) {
  clearTimeout(me.t); const wasThinking = !!me.job; me.job = null;
  const d = read(r);
  if (!d) { if (wasThinking) free(); me.state = able() ? 'fail' : 'none'; if (me.auto) { closed = me.key; P = null; draw(); return; } say(TXT[me.state]); draw(); return; }
  known.set(me.key, r); if (known.size > 12) known.delete(known.keys().next().value);
  me.state = 'done'; me.d = d;
  if (me.auto && d.kind === 'only') { closed = me.key; P = null; draw(); return; } // nothing to decide, so nothing to show
  say(`Hint. ${d.kind === 'close' ? d.head + '. ' + d.body : d.kind === 'only' ? d.body : d.head + '. ' + d.body + ' How sure: ' + d.sure + '.'}${d.win ? ' ' + d.win[0].toUpperCase() + d.win.slice(1) + '.' : ''}`);
  draw();
}
/* a job that is already running can't be recalled, so the worker goes: the game keeps the cores */
function free() { try { if (rr()) rr().quit(); } catch (e) {} }
function drop() {
  const p = P; P = null; if (!p) return;
  clearTimeout(p.t); unmark(); if (p.job) { const j = p.job; p.job = null; try { j.cancel(); } catch (e) {} free(); }
}
function close(back) { const had = box && box.contains(doc.activeElement); if (P) closed = P.key; drop(); say(''); draw(); if (back || had) focusHint(); }
const hintBtn = () => doc.querySelector('#app .cover [data-act="hint"]') || doc.querySelector('#app [data-act="hint"]');
function focusHint() { const b = hintBtn(); if (b) b.focus({ preventScroll: true }); }

/* ------------------------------------------------------------------ the panel */
const TXT = {
  none: 'Hints are not available here. This browser cannot work them out in the background.',
  fail: 'No hint this time. Something went wrong while working it out.',
  think: 'Playing out your options…',
  rough: 'A quick look, so it is rougher than the review after the game.',
};
let box = null, live = null, shown = '';
const wide = () => root.innerWidth >= 1100;
function mount() {
  if (box) return;
  box = doc.createElement('section'); box.id = 'hintbox'; box.className = 'hintbox'; box.tabIndex = -1; box.hidden = true; box.setAttribute('aria-label', 'Hint');
  live = doc.createElement('div'); live.id = 'hintlive'; live.className = 'sr'; live.setAttribute('role', 'status'); live.setAttribute('aria-live', 'polite');
  const app = doc.getElementById('app'); app.insertAdjacentElement('afterend', live); app.insertAdjacentElement('afterend', box);
  const re = () => { if (!raf) raf = (root.requestAnimationFrame || setTimeout)(() => { raf = 0; place(); }); }; let raf = 0;
  root.addEventListener('resize', re); root.addEventListener('scroll', re, { passive: true });
}
function say(t) { if (live && live.textContent !== t) live.textContent = t; }
const btn = (act, t, cls, label) => `<button type="button" class="btn ${cls || ''}" data-act="${act}"${label ? ` aria-label="${label}"` : ''}>${t}</button>`;
function html() {
  if (P) {
    const d = P.d, x = btn('hintx', 'Close', 'hbx', 'Close the hint');
    if (P.state === 'think') return P.mini ? `<div class="hbm"><span class="hbt">${TXT.think}</span>${btn('hintstop', 'Stop', '', 'Stop working out a hint')}</div>` : `<div class="hbh"><h3>Hint</h3></div><p>${TXT.think}</p><div class="hbr">${btn('hintstop', 'Stop')}</div>`;
    if (P.state === 'none') return `<div class="hbh"><h3>Hint</h3>${x}</div><p>${TXT.none}</p>`;
    if (P.state === 'fail') return `<div class="hbh"><h3>Hint</h3>${x}</div><p>${TXT.fail}</p><div class="hbr">${btn('hintagain', 'Try again')}</div>`;
    if (P.mini) return `<div class="hbm"><button type="button" class="hbmore" data-act="hintmore" aria-expanded="false"><b>${esc(d.head)}</b><small>${esc([d.sure && d.kind === 'play' ? 'How sure: ' + d.sure : '', d.win].filter(Boolean).join(' · ') || 'Tap for more')}</small></button>${x}</div>`;
    return `<div class="hbh"><h3>${esc(d.head)}</h3>${x}</div><p>${esc(d.body)}</p>
      ${d.sure || d.win ? `<p class="hbs">${d.sure ? `How sure: <b>${esc(d.sure)}</b>${d.sureNote ? `, ${esc(d.sureNote)}` : ''}. ` : ''}${d.win ? `<span class="hbw">${esc(d.win[0].toUpperCase() + d.win.slice(1))}.</span>` : ''}</p>` : ''}
      ${d.a ? `<div class="hbr">${btn('hintshow', d.kind === 'close' ? 'Show the first one on the table' : 'Show on the table')}</div>` : ''}${P.miss ? '<p class="hbn">This one has no spot on the table to point at.</p>' : ''}
      ${d.kind === 'only' ? '' : `<p class="hbn">${TXT.rough}</p>`}`;
  }
  const a = asking();
  if (a) return `<div class="hbh"><h3>${esc(a.name)} asks to allow hints</h3>${btn('hintlater', 'Later', 'hbx', 'Decide later')}</div>
    <p>If everyone agrees, any player can ask for a suggested play, worked out only from the cards that player can see.</p>
    <div class="hbr">${btn('hintyes', 'Allow hints for everyone', 'pri')}${btn('hintno', 'No thanks')}</div>`;
  return '';
}
function asking() { const a = H && H.ask && H.ask(); return a && later !== a.key ? a : null; }
function draw() {
  if (!H) return; mount();
  const h = html(), was = box.contains(doc.activeElement) ? doc.activeElement.dataset.act || 'box' : null;
  if (h !== shown) {
    shown = h; box.innerHTML = h; box.setAttribute('aria-label', P || !h ? 'Hint' : 'A request to allow hints');
    if (was && h) (box.querySelector(`[data-act="${was}"]`) || box).focus({ preventScroll: true });
  }
  box.hidden = !h; box.classList.toggle('mini', !!(P && P.mini));
  const b = hintBtn(); if (b) { b.setAttribute('aria-expanded', String(!!P)); b.setAttribute('aria-controls', 'hintbox'); }
  place(); mark();
}
/* above the action bar and above the hand, so neither is ever covered; on a full-screen choice, below it with room made */
function place() {
  if (!box) return;
  const root_ = doc.documentElement, cover = doc.querySelector('#app .cover:not(.endc)');
  doc.body.classList.toggle('hintcover', !box.hidden && !!cover);
  if (box.hidden) return;
  const vh = root.innerHeight, vw = root.innerWidth, st = box.style, r = s => { const e = doc.querySelector(s); return e ? e.getBoundingClientRect() : null; };
  box.classList.toggle('over', !!cover); st.top = st.left = st.right = st.width = '';
  if (cover) { st.bottom = '8px'; st.maxHeight = Math.round(vh * 0.5) + 'px'; root_.style.setProperty('--hinth', box.offsetHeight + 'px'); return; }
  const bar = r('#app .bar'), hand = r('#app .handbar'); let lim = bar ? bar.top : vh;
  if (wide()) { st.left = 'auto'; st.right = '10px'; st.width = '300px'; }
  else if (hand && hand.top < lim && hand.bottom > 0) lim = hand.top;
  const room = lim - 14;
  if (room < 150) { st.top = '8px'; st.bottom = 'auto'; st.left = 'auto'; st.right = '8px'; st.width = 'min(300px,46vw)'; st.maxHeight = Math.max(120, (bar ? bar.top : vh) - 16) + 'px'; return; } // a phone on its side
  st.bottom = Math.round(vh - lim + 6) + 'px'; st.maxHeight = Math.round(Math.min(room, 420)) + 'px';
}

/* ------------------------------------------------------------------ marks on the table */
function spots(G, a) {
  const app = doc.getElementById('app'), q = s => [...app.querySelectorAll(s)], out = [], cov = !!app.querySelector('.cover');
  const cardAt = (u, t) => { const k = root.CSS && root.CSS.escape ? root.CSS.escape(String(u)) : String(u); const el = q(cov ? `.cover [data-mu="${k}"],.cover [data-pu="${k}"]` : `.cd[data-u="${k}"]`)[0]; if (el) out.push([el, t]); };
  const place_ = (d, t) => { if (d === undefined || d === null || cov) return; const el = d === 'base' ? q('[data-drop="base"]')[0] : q(`.bf[data-bfi="${d}"]`)[0]; if (el) out.push([el, t]); };
  const press = (...acts) => { for (const s of acts) { const el = q(s)[0]; if (el) { out.push([el, 'This one']); return; } } };
  const kind = G.pend ? G.pend.kind : '';
  if (a.t === 'play') { cardAt(a.uid, a.hide ? 'Hide this' : a.reveal ? 'Reveal this' : 'Play this'); place_(a.dest, 'Here'); }
  else if (a.t === 'move') { for (const u of a.uids || []) cardAt(u, 'Move this'); place_(a.dest, 'To here'); }
  else if (a.t === 'ability') cardAt(a.uid, 'Use this');
  else if (a.t === 'bfAbility') place_(a.bf, 'Use this');
  else if (a.t === 'pass') press('[data-act="pass"]');
  else if (a.t === 'end') press('[data-act="end"]');
  else if (a.t === 'answer') {
    const us = a.uids || [];
    if (a.choice !== undefined) press(`[data-act="choice"][data-v="${+a.choice}"]`);
    else if (a.dest !== undefined) { place_(a.dest, 'Here'); if (!out.length) press(`[data-act="destc"][data-v="${a.dest === 'base' ? 'base' : +a.dest}"]`); }
    else if (a.recycle) { for (const u of a.recycle) cardAt(u, 'To the bottom'); if (!a.recycle.length) press('[data-act="predok"]'); }
    else if (a.order) (a.order.length ? a.order.slice(0, 1) : []).forEach(u => cardAt(u, 'First'));
    else if (a.auto) press('[data-act="dmgauto"]', '[data-act="botpick"]', '[data-act="destauto"]', '[data-act="predauto"]');
    else if (us.length) for (const u of us) cardAt(u, kind === 'mull' ? 'Swap this' : 'Pick this');
    else press('[data-act="mull"]', '[data-act="soNone"]', '[data-act="hpNone"]', '[data-act="settno"]', '[data-act="declinemovedamage"]', '[data-act="confirm"]');
  }
  return out;
}
function unmark() { doc.querySelectorAll('.hintmark').forEach(e => e.classList.remove('hintmark')); doc.querySelectorAll('.hintlab').forEach(e => e.remove()); }
function mark(scroll) {
  unmark(); if (!P || !P.shown || !P.d || !P.d.a) return 0;
  const at = spots(H.G(), P.d.a);
  for (const [el, t] of at) { el.classList.add('hintmark'); const s = doc.createElement('span'); s.className = 'hintlab'; s.setAttribute('aria-hidden', 'true'); s.textContent = t; el.appendChild(s); }
  if (scroll && at.length && at[0][0].scrollIntoView) { const el = at[at.length - 1][0], b = el.getBoundingClientRect(); if (b.top < 60 || b.bottom > root.innerHeight - 40) el.scrollIntoView({ block: 'center', inline: 'center', behavior: H.still() ? 'auto' : 'smooth' }); }
  return at.length;
}
function show() {
  if (!P || !P.d) return; P.shown = true; P.miss = false;
  const n = mark(true); if (!n) { P.shown = false; P.miss = true; draw(); return; }
  if (!wide()) P.mini = true; // step aside so the marked cards can be seen
  say(`Marked on the table: ${P.d.t}.`); draw();
}

/* ------------------------------------------------------------------ hooks for app.js */
/* after every redraw of the table: the hint goes as soon as the position it was for has gone */
function sync() {
  if (!H) return; mount();
  const G = H.G(), can = H.can(), key = can ? keyOf(G, H.seat()) : null;
  if (P && P.key !== key) { const had = box.contains(doc.activeElement); drop(); say(''); if (had) focusHint(); }
  if (!can) { clearTimeout(autoT); autoKey = null; }
  else if (!P && H.pref() === 'always' && closed !== key && autoKey !== key) {
    clearTimeout(autoT); autoKey = key; // wait for a quiet moment, so a quick run of steps doesn't start anything
    autoT = setTimeout(() => { if (P || !H.can() || H.pref() !== 'always') { autoKey = null; return; } const k = keyOf(H.G(), H.seat()); if (k !== key) { autoKey = null; return; } start(true); }, 450);
  }
  const a = asking(); if (a && a.key !== sync.told) { sync.told = a.key; if (!P) say(`${a.name} asks to allow hints. Two choices: allow hints for everyone, or no thanks.`); }
  draw();
}
/* a new game, or hints were turned off: forget everything */
function clear() { drop(); known.clear(); closed = null; autoKey = null; clearTimeout(autoT); later = null; if (box) { say(''); draw(); } }
function act(name) {
  switch (name) {
    case 'hint': if (P && P.state !== 'fail') { P.mini = false; draw(); if (P.state === 'done') box.focus({ preventScroll: true }); } else start(false); return true;
    case 'hintagain': start(false); return true;
    case 'hintstop': case 'hintx': close(true); return true;
    case 'hintmore': if (P) { P.mini = false; draw(); box.focus({ preventScroll: true }); } return true;
    case 'hintshow': show(); return true;
    case 'hintlater': { const a = asking(); if (a) later = a.key; say(''); draw(); return true; }
  }
  return false;
}
function init(h) { H = h; mount(); }
root.RiftHints = { init, sync, act, clear, close, consent, read, ahead, keyOf, open: () => !!P, hasFocus: () => !!(box && box.contains(doc.activeElement)), state: () => P && { state: P.state, mini: P.mini, d: P.d, key: P.key } };
})(window);
