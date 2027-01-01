/* Rift Engine UI: lobby, decks, community board, game table, online rooms. */
{
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const DOMS = ['Fury', 'Calm', 'Mind', 'Body', 'Chaos', 'Order'];
const RB = window.RB, NET = window.RiftNet;
// the painted effects (vfx.js, vfx-play.js); without them every effect falls back to its simpler drawing
const PAINT = typeof RiftVFX !== 'undefined' ? RiftVFX : { on: () => false, has: () => false, want() {}, part: () => false, fx: () => false, dragonOk: () => false };
const SCENES = typeof RiftScenes !== 'undefined' ? RiftScenes : { ok: () => false, use() {} };
const IN_CLAUDE = !!(window.claude && window.claude.use);
const BOT_DELAY_DEFAULT = 2800, BOT_DELAY_MIN = 150, BOT_DELAY_MAX = 6000;
const botDelay = ms => Number.isFinite(ms) ? Math.max(BOT_DELAY_MIN, Math.min(BOT_DELAY_MAX, ms)) : BOT_DELAY_DEFAULT;
const botDelayLabel = ms => `${ms / 1000} s`;
const store = { get(k, d) { try { const v = localStorage.getItem('rift.' + k); return v ? JSON.parse(v) : d; } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem('rift.' + k, JSON.stringify(v)); } catch (e) {} } };
// One volume per kind of sound. Before January 2027 there were two (card effects, alerts): whatever those were set to carries over.
const VOLS = ['master', 'dragon', 'spell', 'score', 'dice', 'turn', 'tick'], VOL_DEFAULT = { master: 0.85, dragon: 1, spell: 1, score: 1, dice: 1, turn: 1, tick: 1 };
function savedVolumes() {
  const v = store.get('vol', null) || {}, num = (...xs) => xs.find(x => Number.isFinite(x)), out = {};
  for (const k of VOLS) out[k] = Math.max(0, Math.min(1, num(v[k], k === 'master' ? undefined : k === 'turn' || k === 'tick' ? v.alert : v.fx, VOL_DEFAULT[k])));
  return out;
}
// Carry over explicit pacing choices. A player already at an older
// slider's slowest stop keeps that intent when the range expands.
function savedBotDelay() {
  const saved = store.get('botPaceMs', null);
  if (Number.isFinite(saved)) return botDelay(saved);
  const legacy = store.get('speed', null);
  return legacy === 1400 || legacy === 2800 ? BOT_DELAY_MAX : botDelay(legacy);
}
const S = { view: 'play', mine: [], comm: [], commSrc: null, commState: 'loading', db: null, user: null, uid: null, names: {},
  mode: store.get('mode', 'bot'), format: store.get('format', 'duel'), pickBfs: store.get('pickbfs2', true), bo: store.get('bo', 1), match: null, seat: [null, null, null, null], autoPass: store.get('autopass', true), speed: savedBotDelay(), sound: store.get('sound', true), anim: store.get('anim', true), layout: store.get('layout', 'classic'), revpos: store.get('revpos', 'middle'), histOpen: store.get('histopen', false), logOpen: store.get('logopen', false), m3d: store.get('m3d', true), terrain: store.get('terrain', true), home: store.get('home', 'off'), score: store.get('score', 'rift'), hints: ['ask', 'always', 'off'].includes(store.get('hints', 'ask')) ? store.get('hints', 'ask') : 'ask', recent: [], tilt: store.get('tilt', true), oppStack: store.get('oppstack', false), csz: store.get('csz', 1), vol: savedVolumes(), sky: store.get('sky', 'auto'), setTab: store.get('settab', 'sound'), art: false, artPref: store.get('art', true),
  name: store.get('name', ''), G: null, me: 0, snaps: [], picks: [], selMode: false, sel: [], sheet: null, lastManual: 0, cover: false, coverFor: -1, timer: null,
  turnSec: store.get('turnsec', 90), pts: store.get('pts', 'std'), lrn: { page: null, quick: false, done: store.get('lrndone', []) }, coach: store.get('coach', false), tipSeen: store.get('tipseen', []), undo: [], ustreak: { pi: -1, n: 0 }, playSeen: null,
  opponentView: null, preview: null, previewName: '', importText: '', tempDeck: null, deckTab: store.get('decktab', 'build'), bd: null, gl: null, commFilter: { q: '', dom: '', sort: 'new' }, net: null, netKind: null, joinCode: '', chat: [] };
/* an Equipment's might bonus right now: its printed bonus, plus Brutalizer's +2 on the turn it was attached */
const eqBon = g => (g.eqB || 0) + (card(g.c).name === 'Brutalizer' && S.G && g.attTn === S.G.tn ? 2 : 0);
const sgn = n => (n >= 0 ? '+' : '') + n;

function toast(t, ms) { const el = $('#toast'); el.textContent = t; el.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove('on'), ms || 2600); }
function copy(text) {
  const done = () => toast('Copied');
  try { navigator.clipboard.writeText(text).then(done, fallback); } catch (e) { fallback(); }
  function fallback() { const t = $('#clip'); t.value = text; t.select(); try { document.execCommand('copy'); done(); } catch (e) { toast('Select and copy the text manually'); } }
}
const card = i => RB.card(i);
const HID = () => RB.hiddenIdx();
function rt(s) {
  return esc(s).replace(/\{M\}/g, '<span class="gm" title="might">◆</span>').replace(/\{T\}/g, '<span title="exhaust">⟳</span>')
    .replace(/\{(\d+)\}/g, '<span class="en">$1</span>').replace(/\{A\}/g, '<span class="rn any" title="any power"></span>')
    .replace(/\{(Fury|Calm|Mind|Body|Chaos|Order)\}/g, (m, d) => `<span class="rn" style="--d:var(--${d})" title="${d}"></span>`)
    .replace(/\[([A-Za-z\- ]+?(?: \d+)?)\]/g, '<b>$1</b>');
}
const youFix = t => String(t).replace(/\bYou (has|goes|readies|wins|\w+?s)\b/g, (m, v) => 'You ' + ({ has: 'have', goes: 'go', readies: 'ready' }[v] || v.replace(/(ch|sh|ss|x)es$/, '$1').replace(/s$/, '')));
const poss = n => n === 'You' ? 'Your' : n + '’s';
const domStyle = c => { const d = c.dom.length ? c.dom : ['Colorless']; return `--c1:var(--${d[0]});--c2:var(--${d[1] || d[0]})`; };
const dots = doms => `<span class="doms">${(doms || []).filter(d => DOMS.includes(d)).map(d => `<i class="dot" style="--d:var(--${d})" title="${d}"></i>`).join('')}</span>`;
const img = (c, w, cls) => S.art && c && c.img ? `<img src="${esc(RB.imgUrl(c, w))}" data-raw="${esc(RB.imgUrl(c))}" alt="" loading="lazy" decoding="async"${cls ? ` class="${cls}"` : ''}>` : '';
const avColor = n => `hsl(${[...String(n)].reduce((a, ch) => a + ch.charCodeAt(0), 0) * 47 % 360} 55% 42%)`;

/* ------------------------------------------------------------ decks */
const legends = () => RB.cards().filter(c => c.type === 'L').sort((a, b) => a.name.localeCompare(b.name));
function deckSummary(d) { const L = d.legend >= 0 ? card(d.legend) : null; return { legend: L ? L.name : '?', dom: L ? L.dom : [], auto: RB.validateDeck(d).autoPct }; }
function deckRecord(d, name) {
  const code = RB.exportDeckCode(d), text = RB.exportDeckText(d), s = deckSummary(d);
  return { name: String(name || d.name || 'Deck').slice(0, 60), code: code || '', text, legend: s.legend, dom: s.dom, auto: s.auto, at: Date.now() };
}
function deckFromRecord(r) { try { return RB.importDeck(r.code || r.text, r.name); } catch (e) { try { return RB.importDeck(r.text, r.name); } catch (e2) { return null; } } }
function resolveSeat(ref) {
  if (!ref) return null;
  if (ref.src === 'starter') return RB.buildStarter(ref.id, ref.id * 31 + 5);
  if (ref.src === 'mine') { const r = S.mine.find(x => x.id === ref.id); return r && deckFromRecord(r); }
  if (ref.src === 'comm') { const r = S.comm.find(x => x.id === ref.id); return r && deckFromRecord(r); }
  if (ref.src === 'temp') return S.tempDeck;
  if (ref.src === 'random') return randomDeck();
  return null;
}
/* a random legend's auto-built deck, rolled fresh each game (the default for bots) */
function randomDeck() {
  const seen = new Set(), ls = legends().filter(L => !seen.has(L.name) && seen.add(L.name));
  const L = ls[Math.floor(Math.random() * ls.length)], d = RB.buildStarter(L.i, 1 + Math.floor(Math.random() * 1e6));
  d.name = L.name.split(',')[0] + ' (random)'; return d;
}
function seatOptions(sel) {
  const key = r => r ? r.src + ':' + r.id : '', cur = key(sel);
  const o = (v, t) => `<option value="${esc(v)}"${v === cur ? ' selected' : ''}>${esc(t)}</option>`;
  let h = o('random:0', 'Random deck (new each game)');
  if (S.tempDeck) h += `<optgroup label="Just imported">${o('temp:0', S.tempDeck.name || 'Imported deck')}</optgroup>`;
  if (S.mine.length) h += `<optgroup label="My decks">${S.mine.map(r => o('mine:' + r.id, r.name + ' · ' + String(r.legend).split(',')[0])).join('')}</optgroup>`;
  if (S.comm.length) h += `<optgroup label="Community">${S.comm.slice(0, 100).map(r => o('comm:' + r.id, r.name + ' · ' + String(r.legend).split(',')[0])).join('')}</optgroup>`;
  h += `<optgroup label="Starter decks (auto-built)">${legends().map(L => o('starter:' + L.i, L.name)).join('')}</optgroup>`;
  return h;
}
function parseSeat(v) { const i = v.indexOf(':'), src = v.slice(0, i), id = v.slice(i + 1); return { src, id: src === 'starter' ? +id : src === 'temp' || src === 'random' ? 0 : id }; }
// in Bot vs bot the first seat is a bot too, so it gets its own pick (random by default) and your deck stays as it was
function seatRef(i) {
  if (S.mode === 'watch' && i === 0) return S.wseat0 || (S.wseat0 = { src: 'random', id: 0 });
  if (S.mode === 'hot' && i > 0) { const H = S.hseat || (S.hseat = []), ls = legends(); return H[i] || (H[i] = { src: 'starter', id: ls[Math.min([5, 11, 17][i - 1], ls.length - 1)].i }); } // pass-and-play seats are people, so no random default
  return S.seat[i];
}
const FMT = {
  duel: { n: 2, f: 'duel', label: '1v1', note: 'First to 8 points.' },
  ffa3: { n: 3, f: 'ffa', label: '3 players', note: 'Free-for-all, 3 battlefields, first to 8.' },
  ffa4: { n: 4, f: 'ffa', label: '4 players', note: 'Free-for-all; the first player’s battlefield is removed. First to 8.' },
  '2v2': { n: 4, f: '2v2', label: '2v2', note: 'Teammates sit across from each other and share a score to 11.' },
};
const fmt = () => FMT[S.format] || FMT.duel;
function defaultSeats() {
  const ls = legends();
  if (!S.seat[0]) S.seat[0] = S.mine[0] ? { src: 'mine', id: S.mine[0].id } : { src: 'starter', id: ls[0].i };
  [5, 11, 17].forEach((k, j) => { if (!S.seat[j + 1]) S.seat[j + 1] = { src: 'random', id: 0 }; }); // bots play a random deck unless you pick one
}
function seatLabel(i) {
  const F = fmt(), team = F.f === '2v2' ? (i % 2 ? ' · Team B' : ' · Team A') : '';
  if (S.mode === 'watch') return `Bot ${'ABCD'[i]} deck${team}`;
  if (S.mode === 'hot') return `Player ${i + 1} deck${team}`;
  return (i === 0 ? 'Your deck' : F.n === 2 ? 'Bot deck' : F.f === '2v2' && i === 2 ? 'Teammate bot deck' : `Bot ${i} deck`) + team;
}
function seatNames(n) {
  const F = fmt();
  if (S.mode === 'hot') return Array.from({ length: n }, (x, i) => 'Player ' + (i + 1));
  if (S.mode === 'watch') return Array.from({ length: n }, (x, i) => 'Bot ' + 'ABCD'[i]);
  return Array.from({ length: n }, (x, i) => i === 0 ? 'You' : n === 2 ? 'Bot' : F.f === '2v2' && i === 2 ? 'Ally bot' : 'Bot ' + i);
}
/* ------------------------------------------------------------ storage: my decks + community */
function cleanDeck(id, x) {
  x = x || {};
  return { id, name: String(x.name || 'Deck').slice(0, 60), code: String(x.code || '').slice(0, 400), text: String(x.text || '').slice(0, 6000), legend: String(x.legend || '').slice(0, 80),
    dom: Array.isArray(x.dom) ? x.dom.filter(v => DOMS.includes(v)) : [], auto: Math.max(0, Math.min(100, +x.auto || 0)), by: String(x.by || ''), author: String(x.author || '').slice(0, 40), at: +x.at || 0, notes: String(x.notes || '').slice(0, 300) };
}
async function initData() {
  S.mine = store.get('mydecks', []);
  if (IN_CLAUDE) {
    try {
      const [db, user] = await Promise.all([window.claude.use('db'), window.claude.use('user')]);
      S.db = db; S.user = user;
      if (user) { S.uid = await user.id(); if (!S.name) { try { const me = await user.me(); if (me && me.name) S.name = me.name.split(' ')[0]; } catch (e) {} } }
      if (db && S.uid) {
        const snap = await db.collection('data/users/' + S.uid).get();
        const remote = snap.docs.map(d => Object.assign({ id: d.id }, d.data()));
        const ids = new Set(remote.map(r => r.id));
        const localOnly = S.mine.filter(r => !ids.has(r.id));
        S.mine = remote.concat(localOnly).sort((a, b) => (b.at || 0) - (a.at || 0));
        for (const r of localOnly) saveMine(r, true);
      }
      if (db) { S.commSrc = 'db'; subscribeComm(); } else S.commState = 'off';
    } catch (e) { S.commState = 'off'; }
  } else {
    S.commSrc = 'api'; loadApiComm();
  }
  if (S.view !== 'game') render();
}
function subscribeComm() {
  const timer = setTimeout(() => { if (S.commState === 'loading') { S.commState = 'slow'; if (S.view === 'community') render(); } }, 10000);
  S.db.collection('decks').orderBy('at', 'desc').limit(300).onSnapshot(snap => {
    S.comm = snap.docs.map(d => cleanDeck(d.id, d.data()));
    if (!snap.metadata.fromCache) { clearTimeout(timer); S.commState = 'ok'; }
    resolveAuthors();
    if (S.view !== 'game') render();
  }, () => { clearTimeout(timer); S.commState = 'off'; if (S.view !== 'game') render(); });
}
async function loadApiComm() {
  try {
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 10000);
    const r = await fetch('/api/decks', { signal: ctl.signal }); clearTimeout(t);
    if (r.status === 503) { S.commState = 'setup'; if (S.view !== 'game') render(); return; } // the site has no deck storage connected yet
    if (!r.ok) throw 0;
    const j = await r.json();
    S.comm = (Array.isArray(j.decks) ? j.decks : []).map(x => cleanDeck(String(x.id || ''), x)).filter(x => x.id);
    S.commState = 'ok';
  } catch (e) { S.commState = 'off'; }
  if (S.view !== 'game') render();
}
async function resolveAuthors() {
  if (!S.user || !S.user.profiles) return;
  const ids = [...new Set(S.comm.map(r => r.by).filter(Boolean))];
  if (!ids.length) return;
  try { S.names = await S.user.profiles(ids) || {}; if (S.view === 'community') render(); } catch (e) {}
}
async function saveMine(r, quiet) {
  if (!r.id) r.id = 'd' + Date.now().toString(36) + Math.floor(Math.random() * 1e6).toString(36);
  const i = S.mine.findIndex(x => x.id === r.id); if (i >= 0) S.mine[i] = r; else S.mine.unshift(r);
  store.set('mydecks', S.mine);
  if (S.db && S.uid) { try { const { id, ...body } = r; await S.db.collection('data/users/' + S.uid).doc(r.id).set(body); } catch (e) { if (!quiet) toast('Saved on this device only'); } }
  return r;
}
async function deleteMine(id) {
  S.mine = S.mine.filter(x => x.id !== id); store.set('mydecks', S.mine);
  if (S.db && S.uid) { try { await S.db.collection('data/users/' + S.uid).doc(id).delete(); } catch (e) {} }
}
async function publish(r, notes) {
  if (S.commState === 'setup') { toast('Sharing isn’t switched on for this site yet.'); return false; }
  const body = { name: r.name, code: r.code, text: r.text, legend: r.legend, dom: r.dom, auto: r.auto, at: Date.now(), notes: String(notes || '').slice(0, 300) };
  if (S.commSrc === 'db' && S.db) {
    try { await S.db.collection('decks').add(Object.assign(body, { by: S.uid || '' })); toast('Shared to the community board'); return true; }
    catch (e) { toast(e && e.code === 'invalid_argument' ? 'You can view community decks but not post here.' : 'Could not share right now.'); }
    return false;
  }
  if (S.commSrc === 'api') {
    try {
      const res = await fetch('/api/decks', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(Object.assign(body, { author: S.name || 'Anonymous' })) });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || 'failed');
      toast('Shared to the community board'); loadApiComm(); return true;
    } catch (e) { toast('Could not share: ' + e.message); }
    return false;
  }
  toast('The community board isn’t available here.'); return false;
}

/* ------------------------------------------------------------ navigation */
function nav(v) {
  S.view = v; document.body.classList.toggle('ingame', v === 'game');
  document.querySelectorAll('.nav button').forEach(b => b.setAttribute('aria-current', b.dataset.nav === v));
  render(); window.scrollTo(0, 0);
  if (v !== 'game' && location.hash !== '#' + v) history.replaceState(null, '', '#' + v + (location.search || ''));
}
function render() {
  if (S.view === 'game') { skySync(); if (!S.G) closeTools(); return renderGame(); }
  closeTools();
  hintSync();
  laneHide();
  if (M3DX.mod) M3DX.mod.clear();
  homeSync(); // away from the table: let go of the scenes
  skySync();
  const app = $('#app');
  if (S.view === 'decks') app.innerHTML = viewDecks();
  else if (S.view === 'community') app.innerHTML = viewComm();
  else if (S.view === 'learn') app.innerHTML = window.RiftLearn ? RiftLearn.view(S.lrn) : '<div class="wrap"><p>The guide could not load. Reload to try again.</p></div>';
  else app.innerHTML = viewPlay();
}

/* ------------------------------------------------------------ play / lobby */
const ICONS = {
  bot: '<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="2"><path d="M16 3 27 9.5v13L16 29 5 22.5v-13z"/><circle cx="12" cy="15" r="2" fill="currentColor"/><circle cx="20" cy="15" r="2" fill="currentColor"/><path d="M12 21h8"/></svg>',
  online: '<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="2"><circle cx="8" cy="16" r="4"/><circle cx="24" cy="9" r="4"/><circle cx="24" cy="23" r="4"/><path d="M11.5 14 20.5 10.5M11.5 18l9 3.5"/></svg>',
  hot: '<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="3" width="14" height="26" rx="3"/><path d="M4 12h4M24 20h4M6 10l-2 2 2 2M26 18l2 2-2 2"/></svg>',
  watch: '<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 16s5-9 13-9 13 9 13 9-5 9-13 9S3 16 3 16z"/><circle cx="16" cy="16" r="4"/></svg>',
};
/* Matches that can be picked up again: the one saved on this device, and a room this browser hosted or sat in.
   They sit under the mode buttons, each with its own way back in and its own way out. */
function openMatches() {
  if (S.net) return [];
  const out = [], game = store.get('game', null), G = game && game.G;
  if (G && G.win === null && G.P?.length) {
    const names = G.P.map((p, i) => { const L = G.O?.[p.legend]; return L ? card(L.c)?.name.split(',')[0] : G.names[i]; });
    out.push({ k: 'game', title: names.join(' vs '), sub: `${({ hot: 'Same Device', watch: 'Watch Bots' })[game.mode] || 'Vs Bot'} · ${G.tn ? `Turn ${G.tn}` : 'Opening setup'}`, go: 'resume', goTxt: 'Resume', end: 'End match' });
  }
  const hr = S.netKind ? hostRec() : null, rr = S.netKind && !hr ? roomRec() : null;
  if (hr) out.push({ k: 'host', title: `Your game in room ${hr.code}`, sub: 'Paused for everyone until you reopen it', go: 'resumehost', goTxt: 'Resume hosting', end: 'End match' });
  if (rr) out.push({ k: 'room', title: `Room ${rr.code}`, sub: rr.role === 'spec' ? 'You were watching' : 'Your seat and hand are kept', go: 'rejoin', goTxt: 'Rejoin room', end: 'Leave room' });
  return out;
}
function savedMatchHtml() {
  return openMatches().map(m => `<div class="saved-match" role="group" aria-label="Unfinished match"><p><strong>${esc(m.title)}</strong><small>${esc(m.sub)}</small></p>
    <div class="row"><button class="btn sm pri" data-act="${m.go}">${m.goTxt}</button><button class="btn sm" data-act="endmatch" data-k="${m.k}">${m.end}</button></div></div>`).join('');
}
/* Ending can't be undone, so it always asks first and says what it means for the other players */
function endMatchConfirm(k) {
  const m = openMatches().find(x => x.k === k); if (!m) { render(); return; }
  const room = roomRec(), spec = room && room.role === 'spec';
  const line = k === 'game' ? `${esc(m.title)}, ${esc(m.sub.split(' · ')[1].toLowerCase())}. You can’t pick it up again after this.`
    : k === 'host' ? 'You’re the host, so this ends the game for everyone in the room. Nobody can pick it up again.'
    : spec ? `You stop watching. The game goes on, and the code ${esc(room.code)} still lets you back in.`
    : `The others see you as away, and their game isn’t ended. You can only get back in with the code ${esc(room.code)}.`;
  openSheet(`<h2 class="cn" id="endTitle">${k === 'room' ? 'Leave this room?' : 'End this match?'}</h2><p>${line}</p>
    <div class="row" style="margin-top:14px;justify-content:flex-end"><button class="btn" data-act="close">${k === 'room' ? 'Stay' : 'Keep match'}</button><button class="btn danger" data-act="endmatch" data-k="${k}" data-confirm="1">${m.end}</button></div>`);
  S.sheetKind = 'endmatch'; $('#sheetPn').setAttribute('aria-labelledby', 'endTitle'); $('#sheetPn [data-act=close]').focus({ preventScroll: true });
}
function endMatch(k) {
  if (k === 'game') { clearTimeout(S.timer); store.set('game', null); if (!S.net) { S.G = null; S.match = null; } }
  else { store.set('room', null); store.set('hostroom', null); }
  S.sheetKind = null; closeSheet(); render(); toast(k === 'room' ? 'You left the room.' : 'Match ended.');
  $(`[data-mode="${S.mode}"]`)?.focus({ preventScroll: true });
}

function lobbyDeckHtml() {
  if (!S.art) return '';
  const ref = seatRef(0);
  // Let the engine roll a random seat only when the match actually starts.
  if (!ref || ref.src === 'random') return '';
  const deck = resolveSeat(ref);
  if (!deck) return '';
  const field = deck.bfs?.map(card).find(c => c?.img && c.sup !== 'Token');
  const pair = [deck.legend, deck.champ].map(card).filter(c => c?.img);
  if (!pair.length) return '';
  const inspect = c => `data-act="lobbycard" data-ci="${c.i}" aria-label="Inspect ${esc(c.name)}"`;
  return `<div class="deck-scene">
    ${field ? `<button class="deck-land" ${inspect(field)}>${img(field, 1039)}<span>${esc(field.name)}</span></button>` : ''}
    <div class="deck-pair">${pair.map(c => `<button ${inspect(c)}>${img(c, 400)}</button>`).join('')}</div>
  </div>`;
}

function viewPlay() {
  defaultSeats();
  const modes = [['bot', 'Vs Bot', 'Pick the decks'], ['online', 'Online Room', 'Host or join with a code'], ['hot', 'Same Device', 'Pass and play'], ['watch', 'Watch Bots', 'Spectate a bot match']];
  return `<section class="wrap arena-lobby${openMatches().length ? ' has-open' : ''}" id="setup" aria-labelledby="setup-title">
    <div class="setup-head"><h1 id="setup-title">Match setup</h1></div>
    <div class="setup">
      <div>
        <div class="lobby-deck">${lobbyDeckHtml()}</div>
        <div class="modes" role="group" aria-label="Match mode">${modes.map(([k, t, d]) => `<button class="mode" data-mode="${k}" aria-pressed="${S.mode === k}">${ICONS[k]}<span><b>${t}</b><small>${d}</small></span></button>`).join('')}</div>
        <div id="open-matches">${savedMatchHtml()}</div>
      </div>
      <div class="card-panel">${S.mode === 'online' ? onlinePanel() : localPanel()}</div>
    </div>
    <div id="recent-games">${recentHtml()}</div>
  </section>`;
}
/* ------------------------------------------------------------ match and lobby setup (round 29): grouped sections, seat rows, a match summary */
const PTS = { short: -2, std: 0, long: 2 };
function baseTarget(F) { return (F || fmt()).f === '2v2' ? 11 : 8; }
function matchTarget(F) { return baseTarget(F) + (PTS[S.pts] || 0); }
function segBtns(act, cur, opts) { return `<div class="seg" role="group">${opts.map(([v, t]) => `<button class="chip" data-act="${act}" data-v="${v}" aria-pressed="${String(cur) === String(v)}">${t}</button>`).join('')}</div>`; }
function suSec(title, body, hint) { return `<section class="su-sec"><div class="su-h"><h3>${title}</h3>${hint ? `<span class="muted">${hint}</span>` : ''}</div>${body}</section>`; }
function formatPicker() {
  const note = fmt().note.replace(/((?:first|score) to )\d+/i, (_, prefix) => prefix + matchTarget());
  return `<div class="seg" role="group" aria-label="Format">${Object.entries(FMT).map(([k, F]) => `<button class="chip" data-fmt="${k}" aria-pressed="${S.format === k}">${F.label}</button>`).join('')}</div><p class="muted su-note">${esc(note)}</p>`;
}
// the rules of the match: same controls for a local game and an online room's host
function rulesSec(online) {
  const F = fmt(), t = baseTarget(F);
  const row = (label, ctl, note) => `<div class="su-row"><div class="su-l">${label}${note ? `<small>${note}</small>` : ''}</div>${ctl}</div>`;
  const sw = (id, on, label) => `<label class="sw"><input type="checkbox" id="${id}" ${on ? 'checked' : ''}><span aria-hidden="true"></span><b class="sr">${label}</b></label>`;
  return suSec('Match rules', `
    ${F.n === 2 ? row('Best of 3', sw('bo3', S.bo === 3, 'Best of 3'), 'Sideboarding between games; the loser picks who goes first.') : ''}
    ${row('Points to win', segBtns('pts', S.pts || 'std', [['short', 'Short · ' + (t - 2)], ['std', 'Standard · ' + t], ['long', 'Long · ' + (t + 2)]]))}
    ${row('Turn timer', segBtns('tsec', S.turnSec || 0, [[0, 'Off'], [60, '60s'], [90, '90s'], [120, '2 min'], [180, '3 min']]), S.turnSec ? 'Plus up to 30 seconds to answer a response. Time out passes or ends the turn.' : '')}
    ${row('Pick battlefields', sw('pickbfs', S.pickBfs, 'Each player picks their battlefield'), S.pickBfs ? 'Each player chooses theirs at the start.' : 'Dealt at random from each deck.')}
    ${online ? row('Empty seats', sw('botfill', S.net && S.net.botFill, 'Bots take empty seats'), S.net && S.net.botFill ? 'A bot with a random deck takes any seat nobody joins.' : 'The game waits until every seat is taken.') : ''}
    ${online ? row('Spectators', sw('allowspec', !(S.net && S.net.noSpec), 'Allow spectators'), S.net && S.net.noSpec ? 'Nobody can join to watch.' : 'Anyone with the code can watch with hands hidden.') : ''}`);
}
function rulesSummary(src) {
  const F = src.F, bits = [F.label];
  if (F.n === 2 && src.bo === 3) bits.push('Best of 3');
  bits.push('first to ' + src.target);
  bits.push(src.tsec ? (src.tsec >= 120 ? src.tsec / 60 + ' min turns' : src.tsec + 's turns') : 'no timer');
  bits.push(src.pickBfs ? 'pick battlefields' : 'random battlefields');
  return bits;
}
function localSummary() { return rulesSummary({ F: fmt(), bo: S.bo, target: matchTarget(), tsec: S.turnSec || 0, pickBfs: S.pickBfs }); }
function seatColorAt(i) { return ['var(--acc)', 'var(--warn)', 'var(--foe2)', 'var(--foe3)'][i] || 'var(--line)'; }
// one row per seat: who sits there, the deck menu, and what that deck is
function seatRow(i, ref, label, isBot) {
  let sum = '', warn = '';
  if (ref && ref.src === 'random') sum = '<span class="tag">Random</span> A new legend’s auto-built deck every game';
  else { const d = resolveSeat(ref); if (!d) warn = 'Pick a deck'; else if (d.legend < 0) warn = 'This deck has no legend'; else { const L = card(d.legend), v = RB.validateDeck(d); sum = `${dots(L.dom)} <b>${esc(L.name.split(',')[0])}</b> · ${v.autoPct}% automatic${v.errs && v.errs.length ? ' · <span class="warn">' + esc(v.errs[0]) + '</span>' : ''}`; } }
  return `<div class="seatrow${warn ? ' bad' : ''}"><span class="av" style="--c:${seatColorAt(i)}">${isBot ? '⚙' : esc(String(label)[0])}</span><div class="seat"><label for="s${i}">${esc(label)}</label><select id="s${i}" data-seat="${i}">${seatOptions(ref)}</select><small class="dsum">${warn ? `<span class="warn">${warn}</span>` : sum}</small></div></div>`;
}
function botPaceControl(id = 'speed') { // Settings opens over the setup screen, which has this slider too, so each copy has its own id
  const delay = botDelay(S.speed);
  return `<label class="setv" for="${id}"><span>Bot pace <small>Move right for more time to read each play.</small></span><input id="${id}" class="rng" type="range" min="${BOT_DELAY_MIN}" max="${BOT_DELAY_MAX}" step="50" value="${delay}" style="--p:${(delay - BOT_DELAY_MIN) / (BOT_DELAY_MAX - BOT_DELAY_MIN) * 100}%" aria-valuetext="${botDelayLabel(delay)} between actions"><b data-out="${id}">${botDelayLabel(delay)}</b></label>`;
}
function localPanel() {
  const F = fmt(), botAt = i => S.mode === 'watch' || (S.mode === 'bot' && i > 0);
  const anyFixedBot = Array.from({ length: F.n }, (x, i) => i).some(i => botAt(i) && !(seatRef(i) && seatRef(i).src === 'random'));
  const seats = Array.from({ length: F.n }, (x, i) => seatRow(i, seatRef(i), seatLabel(i), botAt(i))).join('');
  const bots = S.mode === 'bot' || S.mode === 'watch' ? suSec('Bots', botPaceControl()) : '';
  return `${suSec('Players', formatPicker() + seats, anyFixedBot ? '<button class="linkb" data-act="botsrandom">Make every bot random</button>' : '')}
    <details class="arena-advanced" id="arena-advanced"${S.arenaAdvanced ? ' open' : ''}><summary>Rules and options</summary><div>${rulesSec(false)}${bots}${prefSec()}</div></details>
    <div class="su-go"><p class="su-sum">${localSummary().map(esc).join(' · ')}</p>
    <button class="btn pri" data-act="start">Start match</button></div>`;
}
function prefSec() {
  return suSec('Your preferences', `<label class="chk"><input type="checkbox" id="autopass" ${S.autoPass ? 'checked' : ''}> Skip response windows when I have nothing to play</label>
    <p class="setlink"><button class="btn sm" data-act="settings">Settings</button> <span class="muted">Sound and volume, board layout, card images, animations and tips.</span></p>`);
}
function commonOpts() { return prefSec(); }
function onlinePanel() {
  const n = S.net;
  const nameIn = `<div class="seat"><label for="pname">Your name</label><input type="text" id="pname" maxlength="24" value="${esc(S.name)}" placeholder="Shown to the other players"></div>`;
  if (S.netKind === null) return `${nameIn}<p class="muted">Checking online play…</p>`;
  if (!S.netKind) return `<p>Online rooms aren’t available in this view. ${IN_CLAUDE ? 'Open the page signed in to Claude to use rooms.' : ''}</p>`;
  if (!n) {
    return `${suSec('You', nameIn + seatRow(0, S.seat[0], 'Your deck', false))}
      <div class="su-split">
        <section class="su-sec su-box"><div class="su-h"><h3>Host</h3></div><p class="muted su-note">Make a room, pick the format and rules there, and share the code.</p><button class="btn pri" data-act="host" style="width:100%">Create a room</button></section>
        <section class="su-sec su-box"><div class="su-h"><h3>Join</h3></div><div class="seat"><label for="jcode">Room code</label><div class="row" style="flex-wrap:nowrap"><input type="text" id="jcode" maxlength="5" value="${esc(S.joinCode)}" placeholder="ABCDE" style="text-transform:uppercase;letter-spacing:.15em;font-weight:700"><button class="btn" data-act="join">Join</button></div></div>
        <label class="chk"><input type="checkbox" id="spec"> Join as a spectator</label></section>
      </div>
      ${prefSec()}
      <p class="muted" style="font-size:13px;margin:8px 0 0">${S.netKind === 'claude' ? 'Rooms connect people who have this page open in Claude.' : 'Rooms connect browsers directly (peer to peer). The host’s tab runs the game, so keep it open.'}</p>`;
  }
  const host = n.role === 'host', F = host ? fmt() : FMT[n.format || 'duel'], max = F.n;
  const row = (av, name, tags, sub) => `<div class="seatrow"><span class="av" style="--c:${av}">${esc(String(name || '?')[0])}</span><div><b>${esc(name)}</b>${tags.map(t => ` <span class="tag${t[1] ? ' ' + t[1] : ''}">${t[0]}</span>`).join('')}${sub ? `<small class="dsum">${sub}</small>` : ''}</div></div>`;
  const me = S.name || 'Guest';
  const people = [row(avColor(n.hostName), n.hostName || 'Host', [['Host'], ...(host ? [['You', 'me']] : [])], host && n.deck && n.deck.legend >= 0 ? esc(n.deck.name || card(n.deck.legend).name) : '')];
  (n.guests || []).forEach(g => people.push(row(avColor(g.name), g.name, [...(!host && g.name === me ? [['You', 'me']] : []), ...(g.away ? [['Away', 'away']] : [])], esc(g.deckName || ''))));
  for (let k = (n.guests || []).length + 1; k < max; k++) people.push(`<div class="seatrow open"><span class="av" style="--c:var(--line)">·</span><div><b class="muted">Open seat</b><small class="dsum">${n.botFill ? 'A bot with a random deck plays if nobody joins' : 'Waiting for a player'}</small></div></div>`);
  const watching = n.specs && n.specs.length ? `<p class="muted su-note">${n.specs.length} watching</p>` : '';
  const link = S.netKind === 'peer' ? location.origin + location.pathname + '?room=' + n.code : '';
  const sum = host ? localSummary() : rulesSummary({ F, bo: n.bo, target: n.target || baseTarget(F), tsec: n.tsec || 0, pickBfs: !!n.pickBfs });
  const guestRules = `<section class="su-sec"><div class="su-h"><h3>Match rules</h3><span class="muted">Set by the host</span></div><div class="seg">${sum.concat(n.botFill ? ['bots fill empty seats'] : []).concat(n.noSpec ? ['no spectators'] : []).map(b => `<span class="chip ro">${esc(b)}</span>`).join('')}</div><p class="muted su-note">${esc(F.note.replace(/first to \d+/i, 'first to ' + (n.target || baseTarget(F))).replace(/score to \d+/i, 'score to ' + (n.target || baseTarget(F))))}</p></section>`;
  const ready = (n.guests || []).length >= 1 && ((n.guests || []).length + 1 >= max || n.botFill);
  const waitTxt = !(n.guests || []).length ? 'Share the code. Start unlocks when someone joins.' : `Waiting for ${max - (n.guests || []).length - 1} more player${max - (n.guests || []).length - 1 > 1 ? 's' : ''}, or turn on bots for empty seats.`;
  return `<div class="roomhead"><div><div class="lab">Room code</div><span class="roomcode">${esc(n.code)}</span></div><span class="netpill ${n.status === 'open' ? 'ok' : ''}">${esc(n.status === 'open' ? 'Connected' : n.status || 'Connecting')}</span></div>
    <div class="row" style="margin:8px 0 4px"><button class="btn sm" data-act="copycode">Copy code</button>${link ? '<button class="btn sm" data-act="copylink">Copy invite link</button>' : ''}</div>
    ${suSec(`Players <span class="muted">${(n.guests || []).length + 1}/${max}</span>`, (host && !S.G ? formatPicker() : '') + `<div class="who-list">${people.join('')}</div>${watching}`)}
    ${host && !S.G ? rulesSec(true) : guestRules}
    <div class="su-go">${host ? (ready ? `<p class="su-sum">${sum.map(esc).join(' · ')}</p><button class="btn pri" data-act="hoststart" style="width:100%">Start game</button>` : `<p class="muted">${waitTxt}</p>`) : n.role === 'spec' ? '<p class="muted">You’ll see the game when it starts.</p>' : '<p class="muted">Waiting for the host to start…</p>'}</div>
    <div class="row" style="margin-top:12px"><button class="btn sm" data-act="leaveroom">Leave room</button></div>`;
}

/* ------------------------------------------------------------ decks screens */
function previewHtml(d) {
  if (!d) return '';
  const v = RB.validateDeck(d), E = RB.deckEntries(d);
  const L = d.legend >= 0 ? card(d.legend) : null, ch = d.champ >= 0 ? card(d.champ) : null;
  const li = arr => arr.map(([i, n]) => `<li>${n}× ${esc(card(i).name)}${card(i).fx.auto ? '' : ' <span class="muted">✋</span>'}</li>`).join('');
  const thumbs = S.art ? `<div class="pv-cards">${[d.legend, d.champ].filter(i => i >= 0).concat(E.main.slice(0, 10).map(x => x[0])).map(i => `<span class="cd art" data-ci="${i}" style="${domStyle(card(i))}">${img(card(i), 160)}</span>`).join('')}</div>` : '';
  return `<div class="card-panel preview" style="margin-top:14px">
    <div class="row" style="justify-content:space-between"><h3 class="cn" style="font-size:24px">${esc(d.name || 'Deck')}</h3>${L ? dots(L.dom) : ''}</div>
    <p style="margin:4px 0">${L ? 'Legend: <b>' + esc(L.name) + '</b>' : '<b>No legend</b>'} · ${ch ? 'Champion: <b>' + esc(ch.name) + '</b>' : 'No champion'}<br>
    ${d.main.length + (ch ? 1 : 0)} main · ${d.runes.length} runes · ${d.bfs.length} battlefields${(d.side || []).length ? ' · ' + d.side.length + ' sideboard' : ''} · ${v.autoPct}% of main deck fully automated</p>
    ${thumbs}
    ${v.errs.map(e => `<p class="msg err">${esc(e)}</p>`).join('')}${v.warns.map(e => `<p class="msg">${esc(e)}</p>`).join('')}${v.ok && !v.warns.length ? '<p class="msg ok">Legal and ready.</p>' : ''}
    <details style="margin-top:8px"><summary>Card list</summary><ul>${li(E.main)}</ul>${E.bfs.length ? '<b>Battlefields</b><ul>' + li(E.bfs) + '</ul>' : ''}${E.runes.length ? '<b>Runes</b><ul>' + li(E.runes) + '</ul>' : ''}${E.side.length ? '<b>Sideboard</b><ul>' + li(E.side) + '</ul>' : ''}<p class="muted">✋ = you'll resolve part of its text by hand.</p></details>
    <div class="row" style="margin-top:10px">
      <button class="btn pri sm" data-act="pv-play">Play with it</button>
      <button class="btn sm" data-act="pv-save">Save to my decks</button>
      <button class="btn sm" data-act="pv-share" ${S.commState === 'off' || S.commState === 'setup' ? 'disabled' : ''}>Share to community</button>
      <button class="btn sm" data-act="pv-code">Copy deck code</button>
      <button class="btn sm" data-act="pv-text">Copy list</button>
      <button class="btn sm" data-act="pv-edit">Edit in builder</button>
    </div></div>`;
}
function viewDecks() {
  const tab = S.deckTab || 'build';
  return `<div class="wrap">
  <div class="dtabs" role="tablist"><button class="dtab${tab === 'build' ? ' on' : ''}" role="tab" aria-selected="${tab === 'build'}" data-act="deck-tab" data-v="build">Build a deck</button><button class="dtab${tab === 'import' ? ' on' : ''}" role="tab" aria-selected="${tab === 'import'}" data-act="deck-tab" data-v="import">Import or starter</button></div>
  ${tab === 'build' ? viewBuilder() : `<div class="grid2">
    <div><h2 class="cn" style="font-size:32px">Import a deck</h2>
      <p class="muted" style="margin:6px 0 10px">Paste a deck code (the Piltover Archive format most deck sites use) or a list like <code>3 Void Seeker</code>, with optional <code>Legend:</code>, <code>Champion:</code>, <code>Battlefields:</code> and <code>Runes:</code> headers. On Rift Atlas or another deck site, use its copy-code or export button, then paste here.</p>
      <input type="text" id="dname" placeholder="Deck name (optional)" value="${esc(S.previewName)}">
      <textarea id="dtext" placeholder="Paste deck code or list" style="margin-top:8px">${esc(S.importText)}</textarea>
      <div class="row" style="margin-top:8px"><button class="btn pri" data-act="import">Read deck</button></div>
      <div id="imperr"></div>
    </div>
    <div><h2 class="cn" style="font-size:32px">Or build a starter</h2>
      <p class="muted" style="margin:6px 0 10px">Builds a legal 40-card deck for any legend, favouring cards the engine resolves fully, so games run hands-free.</p>
      <select id="slegend">${legends().map(L => `<option value="${L.i}">${esc(L.name)} · ${L.dom.join('/')}</option>`).join('')}</select>
      <div class="row" style="margin-top:8px"><button class="btn" data-act="starter">Build starter</button></div>
    </div>
  </div>`}
  <div id="pv">${previewHtml(S.preview)}</div>
  <div class="sect-h"><h2 class="cn">My decks</h2><span class="muted" style="font-size:14px">${S.db && S.uid ? 'Synced to your account' : 'Saved in this browser'}</span></div>
  <div class="list">${S.mine.length ? S.mine.map(r => deckRow(r, 'mine')).join('') : '<div class="empty">No saved decks yet. Import one above or save a community deck.</div>'}</div>
  </div>`;
}
/* ------------------------------------------------------------ deck builder: a card glossary to drag cards from
   Every card in the game, with filters, on the left; the deck being built on the right. Drag a card (or tap its +) to add
   the number of copies picked under "Copies per drag"; the card goes where its type belongs (legend, champion, main
   deck, battlefields, runes). Drag a card out of the deck, or tap its −, to take copies back out. Works with a mouse,
   and on touch screens by pressing and holding a card for a moment before dragging it. */
const GL_TYPES = [['all', 'All types'], ['legend', 'Legends'], ['champion', 'Champions'], ['unit', 'Units'], ['spell', 'Spells'], ['gear', 'Gear'], ['equip', 'Equipment'], ['signature', 'Signature'], ['bf', 'Battlefields'], ['rune', 'Runes']];
const GL_PAGE = 96;
function bdBlank() { return { name: '', legend: -1, champ: -1, main: [], runes: [], bfs: [], side: [], extra: [] }; }
function bdLoad() {
  const r = store.get('bdraft', null); if (!r) return bdBlank();
  const ok = i => Number.isInteger(i) && i >= 0 && !!card(i);
  return { name: String(r.name || '').slice(0, 60), legend: ok(r.legend) ? r.legend : -1, champ: ok(r.champ) ? r.champ : -1, main: (r.main || []).filter(ok), runes: (r.runes || []).filter(ok), bfs: (r.bfs || []).filter(ok), side: (r.side || []).filter(ok), extra: (r.extra || []).filter(i => ok(i) && card(i).type === 'L').slice(0, 3) };
}
function bdSave() { store.set('bdraft', S.bd); }
function glState() { if (!S.gl) S.gl = { q: '', type: 'all', dom: [], might: '', cost: '', fit: false, n: 1, lim: GL_PAGE }; return S.gl; }
function glKind(c) {
  if (c.type === 'L') return 'legend'; if (c.type === 'B') return 'bf'; if (c.type === 'R') return 'rune';
  if (c.type === 'U') return c.sup === 'Champion' ? 'champion' : 'unit';
  if (c.type === 'S') return 'spell'; return /\[Equip\]/i.test(c.text) ? 'equip' : 'gear';
}
function glMatch(c, f, L) {
  if (c.sup === 'Token') return false;
  const k = glKind(c);
  if (f.type === 'signature') { if (c.sup !== 'Signature') return false; }
  else if (f.type === 'gear') { if (c.type !== 'G') return false; }
  else if (f.type !== 'all' && f.type !== k) return false;
  if (f.dom.length && !c.dom.some(d => f.dom.includes(d))) return false;
  if (f.might !== '') { if (c.type !== 'U') return false; if (f.might === '8+' ? c.m < 8 : c.m !== +f.might) return false; }
  if (f.cost !== '') { if (!['U', 'S', 'G'].includes(c.type)) return false; if (f.cost === '7+' ? c.e < 7 : c.e !== +f.cost) return false; }
  if (f.fit && L && ['U', 'S', 'G', 'R'].includes(c.type)) {
    if (!c.dom.length || c.dom.some(d => !L.dom.includes(d))) return false;
    if (c.sup === 'Signature' && !c.tags.includes(L.tags[0])) return false;
  }
  if (f.q) { const q = f.q.toLowerCase(); if (!c.name.toLowerCase().includes(q) && !String(c.text || '').toLowerCase().includes(q) && !c.tags.some(t => t.toLowerCase().includes(q))) return false; }
  return true;
}
const GL_ORDER = { legend: 0, champion: 1, unit: 1, spell: 1, gear: 1, equip: 1, bf: 2, rune: 3 };
function glCards() {
  const f = glState(), L = S.bd.legend >= 0 ? card(S.bd.legend) : null;
  return RB.cards().filter(c => glMatch(c, f, L)).sort((a, b) => (GL_ORDER[glKind(a)] - GL_ORDER[glKind(b)]) || (a.e - b.e) || a.name.localeCompare(b.name));
}
// how many copies of this card (by name, so alternate arts count together) the deck holds
function bdCount(ci) {
  const d = S.bd, nm = card(ci).name, same = i => card(i).name === nm;
  return d.main.filter(same).length + (d.champ >= 0 && same(d.champ) ? 1 : 0) + d.runes.filter(same).length + d.bfs.filter(same).length + (d.legend >= 0 && same(d.legend) ? 1 : 0) + (d.side || []).filter(same).length;
}
const anyNumber = c => /any number/i.test(c.text || '');
function bdAdd(ci, n, zone) {
  const c = card(ci), d = S.bd; n = Math.max(1, Math.min(12, n | 0 || 1));
  if (!c) return;
  if (c.sup === 'Token') { toast('Tokens can’t go in a deck.'); return; }
  if (zone === 'side') {
    if (!['U', 'S', 'G'].includes(c.type)) { toast('Only units, spells and gear go in the sideboard.'); return; }
    if (!d.side) d.side = [];
    const cap = anyNumber(c) ? 99 : 3, room = Math.min(cap - bdCount(ci), RB.SIDE_MAX - d.side.length);
    if (RB.SIDE_MAX - d.side.length <= 0) { toast(`The sideboard is full at ${RB.SIDE_MAX}.`); return; }
    if (room <= 0) { toast(`${c.name} is at ${cap} copies, counting the sideboard.`); return; }
    const k = Math.min(n, room); for (let j = 0; j < k; j++) d.side.push(ci);
    if (k < n) toast(`Added ${k} to the sideboard.`);
    bdSave(); bdRefresh(); return;
  }
  if (c.type === 'L' && !zone && d.legend >= 0 && card(d.legend).name !== c.name && neekoIn(d) && (d.extra || []).length < 3) zone = 'extra'; // with Neeko in the deck, a tapped legend joins her legends
  if (c.type === 'L' && zone === 'extra') { // round 28: Neeko, Blending In's extra legends
    const ex = d.extra || (d.extra = []);
    if ((d.legend >= 0 && card(d.legend).name === c.name) || ex.some(i => card(i).name === c.name)) { toast(c.name + ' is already one of your legends.'); return; }
    if (ex.length >= 3) { toast('Neeko allows up to 3 extra legends. Take one out first.'); return; }
    ex.push(ci); toast('Neeko legend: ' + c.name); bdSave(); bdRefresh(); return;
  }
  if (c.type === 'L') { d.legend = ci; if (d.extra) d.extra = d.extra.filter(i => card(i).name !== c.name); if (!d.name) d.name = c.name.split(',')[0] + ' deck'; toast('Legend: ' + c.name); if (glState().fit) setTimeout(glRefresh, 0); }
  else if (c.type === 'B') {
    if (d.bfs.some(i => card(i).name === c.name)) { toast(c.name + ' is already in the deck.'); return; }
    if (d.bfs.length >= 3) { toast('A deck takes 3 battlefields. Take one out first.'); return; }
    d.bfs.push(ci);
  } else if (c.type === 'R') {
    const room = 12 - d.runes.length; if (room <= 0) { toast('The rune deck is full at 12.'); return; }
    const k = Math.min(n, room); for (let j = 0; j < k; j++) d.runes.push(ci);
    if (k < n) toast(`Added ${k}: the rune deck holds 12.`);
  } else {
    const L = d.legend >= 0 ? card(d.legend) : null;
    const champOk = c.type === 'U' && c.sup === 'Champion';
    let k = n, cap = anyNumber(c) ? 99 : 3, room = cap - bdCount(ci);
    if (room <= 0) { toast(`${c.name} is at ${cap} copies, the most a deck can have.`); return; }
    if (zone === 'champ') {
      if (!champOk) { toast('Only a champion unit can be the chosen champion.'); return; }
      if (d.champ >= 0 && card(d.champ).name !== c.name) d.main.push(d.champ);
      if (d.champ < 0 || card(d.champ).name !== c.name) { d.champ = ci; k--; room--; }
    } else if (d.champ < 0 && champOk && L && c.tags.includes(L.tags[0])) { d.champ = ci; k--; room--; }
    const m = Math.max(0, Math.min(k, room)); for (let j = 0; j < m; j++) d.main.push(ci);
    if (m < k) toast(`Added ${n - (k - m)}: a deck can have ${cap} copies of ${c.name}.`);
  }
  bdSave(); bdRefresh();
}
function bdRemove(ci, zone, n) {
  const d = S.bd; n = Math.max(1, n | 0 || 1);
  const take = arr => { for (let j = 0; j < n; j++) { const at = arr.lastIndexOf(ci); if (at < 0) break; arr.splice(at, 1); } };
  if (zone === 'legend') d.legend = -1;
  else if (zone === 'extra') take(d.extra || (d.extra = []));
  else if (zone === 'champ') { d.champ = -1; }
  else if (zone === 'bfs') take(d.bfs);
  else if (zone === 'runes') take(d.runes);
  else if (zone === 'side') take(d.side || (d.side = []));
  else take(d.main);
  bdSave(); bdRefresh();
}
function glTile(c) {
  const have = bdCount(c.i), art = S.art && c.img;
  const kindLbl = { legend: 'Legend', champion: 'Champion', unit: 'Unit', spell: 'Spell', gear: 'Gear', equip: 'Equipment', bf: 'Battlefield', rune: 'Rune' }[glKind(c)];
  const stats = ['U', 'S', 'G'].includes(c.type) ? `<span class="gcst">Cost <b>${c.e}</b>${c.type === 'U' ? ` · <b>${c.m}</b> might` : ''}</span>` : '';
  return `<div class="gc${art ? ' art' : ''}${c.type === 'B' ? ' land' : ''}" data-ci="${c.i}" style="${domStyle(c)}" role="listitem" aria-label="${esc(c.name)}">
    ${art ? img(c, 260) : `<div class="gct"><b class="cn">${esc(c.name)}</b><small>${esc(kindLbl)}${c.dom.length ? ' · ' + esc(c.dom.join('/')) : ''}</small>${stats}<div class="rt">${rt(c.text) || ''}</div></div>`}
    ${have ? `<span class="gchave">${have}×</span>` : ''}<button class="gcadd" data-act="gl-add" data-ci="${c.i}" aria-label="Add ${esc(c.name)}">+</button></div>`;
}
function glGridHtml() {
  const f = glState(), all = glCards(), list = all.slice(0, f.lim);
  return `<div class="glcount muted">${all.length} card${all.length === 1 ? '' : 's'}</div>
    <div class="glgrid" role="list">${list.map(glTile).join('') || '<div class="empty">No cards match these filters.</div>'}</div>
    ${all.length > list.length ? `<div class="row" style="justify-content:center;margin-top:10px"><button class="btn sm" data-act="gl-more">Show more (${all.length - list.length} left)</button></div>` : ''}`;
}
function glFiltersHtml() {
  const f = glState(), opt = (v, t, cur) => `<option value="${v}"${String(cur) === String(v) ? ' selected' : ''}>${t}</option>`;
  const mights = ['', '0', '1', '2', '3', '4', '5', '6', '7', '8+'], costs = ['', '0', '1', '2', '3', '4', '5', '6', '7+'];
  return `<div class="glf">
    <input type="search" id="glq" placeholder="Search names, text or tags" value="${esc(f.q)}" aria-label="Search cards">
    <div class="glsel">
      <label>Card type<select id="gltype">${GL_TYPES.map(([v, t]) => opt(v, t, f.type)).join('')}</select></label>
      <label>Might<select id="glmight">${mights.map(v => opt(v, v === '' ? 'Any' : v, f.might)).join('')}</select></label>
      <label>Cost<select id="glcost">${costs.map(v => opt(v, v === '' ? 'Any' : v, f.cost)).join('')}</select></label>
    </div>
    <div class="gldoms" role="group" aria-label="Rune type">${DOMS.map(d => `<button class="glchip${f.dom.includes(d) ? ' on' : ''}" data-act="gl-dom" data-v="${d}" aria-pressed="${f.dom.includes(d)}" style="--d:var(--${d})"><i class="dot" style="--d:var(--${d})"></i>${d}</button>`).join('')}</div>
    <div class="glrow2">
      <label class="glfit"><input type="checkbox" id="glfit"${f.fit ? ' checked' : ''}> Only cards my legend can use</label>
      <div class="glcopies" role="group" aria-label="Copies per drag"><span>Copies per drag</span>${[1, 2, 3].map(v => `<button class="glchip${f.n === v ? ' on' : ''}" data-act="gl-n" data-v="${v}" aria-pressed="${f.n === v}">${v}</button>`).join('')}<input type="number" id="gln" min="1" max="12" value="${f.n}" aria-label="Copies per drag, any number"></div>
    </div>
    ${f.q || f.type !== 'all' || f.dom.length || f.might !== '' || f.cost !== '' || f.fit ? '<button class="btn sm" data-act="gl-clear">Clear filters</button>' : ''}
  </div>`;
}
// move one copy between the main deck and the sideboard (the copy count doesn't change)
function bdShift(ci, from, to) {
  const d = S.bd, src = from === 'side' ? d.side : d.main, dst = to === 'side' ? (d.side || (d.side = [])) : d.main;
  const at = src.lastIndexOf(ci); if (at < 0) return;
  if (to === 'side' && !['U', 'S', 'G'].includes(card(ci).type)) return;
  if (to === 'side' && d.side.length >= RB.SIDE_MAX) { toast(`The sideboard is full at ${RB.SIDE_MAX}.`); return; }
  src.splice(at, 1); dst.push(ci); bdSave(); bdRefresh();
}
function bdRow(i, n, zone) {
  const c = card(i);
  return `<li class="bdr" data-dci="${i}" data-dz="${zone}" style="${domStyle(c)}"><span class="bdn">${n}×</span><span class="bdnm" data-ci="${i}">${esc(c.name)}</span>${['U', 'S', 'G'].includes(c.type) ? `<span class="bde">${c.e}</span>` : ''}
    ${zone === 'main' || zone === 'runes' || zone === 'side' ? `<button class="bdb" data-act="bd-plus" data-ci="${i}" data-z="${zone}" aria-label="One more ${esc(c.name)}">+</button>` : ''}${(zone === 'main' && ['U', 'S', 'G'].includes(c.type)) || zone === 'side' ? `<button class="bdb" data-act="bd-shift" data-ci="${i}" data-z="${zone}" title="${zone === 'side' ? 'Move one to the main deck' : 'Move one to the sideboard'}" aria-label="${zone === 'side' ? 'Move one ' + esc(c.name) + ' to the main deck' : 'Move one ' + esc(c.name) + ' to the sideboard'}">⇄</button>` : ''}<button class="bdb" data-act="bd-minus" data-ci="${i}" data-z="${zone}" aria-label="One less ${esc(c.name)}">−</button></li>`;
}
function neekoIn(d) { return [...d.main, ...(d.champ >= 0 ? [d.champ] : []), ...(d.side || [])].some(i => card(i) && card(i).name === 'Neeko, Blending In'); }
function bdDeckHtml() {
  const d = S.bd, E = RB.deckEntries(d), v = RB.validateDeck(d);
  const L = d.legend >= 0 ? card(d.legend) : null, ch = d.champ >= 0 ? card(d.champ) : null;
  const total = d.main.length + (ch ? 1 : 0);
  const mainSorted = E.main.slice().sort((a, b) => (card(a[0]).e - card(b[0]).e) || card(a[0]).name.localeCompare(card(b[0]).name));
  const slot = (zone, c, ph) => `<div class="bdslot${c ? ' full' : ''}" data-bz="${zone}">${c ? `<ul>${bdRow(c.i, 1, zone)}</ul>` : `<span class="muted">${ph}</span>`}</div>`;
  return `<input type="text" id="bdname" placeholder="Deck name" value="${esc(d.name)}" aria-label="Deck name">
    <div class="bdsec"><div class="bdh">Legend ${L ? dots(L.dom) : ''}</div>${slot('legend', L, 'Drag a legend here')}</div>
    <div class="bdsec"><div class="bdh">Chosen champion</div>${slot('champ', ch, 'Drag a champion unit here')}</div>
    ${neekoIn(d) || (d.extra || []).length ? `<div class="bdsec bdzone" data-bz="extra"><div class="bdh">Neeko's legends <b>${(d.extra || []).length}/3</b></div><ul>${(d.extra || []).map(i => bdRow(i, 1, 'extra')).join('') || '<li class="muted bdph">Neeko, Blending In: drag up to 3 other legends here</li>'}</ul></div>` : ''}
    <div class="bdsec bdzone" data-bz="main"><div class="bdh">Main deck <b class="${total === 40 ? 'ok' : ''}">${total}/40</b></div><ul>${mainSorted.map(([i, n]) => bdRow(i, n, 'main')).join('') || '<li class="muted bdph">Drag units, spells and gear here</li>'}</ul></div>
    <div class="bdsec bdzone" data-bz="bfs"><div class="bdh">Battlefields <b class="${d.bfs.length === 3 ? 'ok' : ''}">${d.bfs.length}/3</b></div><ul>${E.bfs.map(([i, n]) => bdRow(i, n, 'bfs')).join('') || '<li class="muted bdph">Drag battlefields here</li>'}</ul></div>
    <div class="bdsec bdzone" data-bz="runes"><div class="bdh">Runes <b class="${d.runes.length === 12 ? 'ok' : ''}">${d.runes.length}/12</b></div><ul>${E.runes.map(([i, n]) => bdRow(i, n, 'runes')).join('') || '<li class="muted bdph">Drag runes here</li>'}</ul></div>
    <div class="bdsec bdzone" data-bz="side"><div class="bdh">Sideboard <b>${(d.side || []).length}/${RB.SIDE_MAX}</b></div><ul>${E.side.map(([i, n]) => bdRow(i, n, 'side')).join('') || '<li class="muted bdph">Optional: drag up to ' + RB.SIDE_MAX + ' cards here to swap in between games of a best of 3</li>'}</ul></div>
    <div class="bdmsgs">${v.errs.map(e => `<p class="msg err">${esc(e)}</p>`).join('')}${v.warns.filter(w => !/^Not found/.test(w)).map(e => `<p class="msg">${esc(e)}</p>`).join('')}${v.ok && !v.warns.length ? '<p class="msg ok">Legal and ready.</p>' : ''}</div>
    <div class="row" style="margin-top:8px;flex-wrap:wrap"><button class="btn pri sm" data-act="bd-use"${d.legend < 0 && !d.main.length ? ' disabled' : ''}>Use this deck</button><button class="btn sm" data-act="bd-clear"${d.legend < 0 && !d.main.length && !d.runes.length && !d.bfs.length && !(d.side || []).length ? ' disabled' : ''}>Clear</button></div>`;
}
function viewBuilder() {
  if (!S.bd) S.bd = bdLoad();
  return `<p class="muted" style="margin:6px 0 12px">Drag cards from the glossary into your deck, or tap a card’s <b>+</b>. Pick how many copies each drag adds. On a touch screen, press and hold a card, then drag it. Drag a card out of the deck to take it back out.</p>
  <div class="bdwrap"><div class="glpane">${glFiltersHtml()}<div id="glgrid">${glGridHtml()}</div></div>
  <aside class="bdeck" id="bdeck" aria-label="Your deck">${bdDeckHtml()}</aside></div>`;
}
function glUiRefresh(keepGrid) { const f = document.querySelector('#app .glf'); if (f) f.outerHTML = glFiltersHtml(); if (!keepGrid) glRefresh(); }
function glRefresh() { const g = $('#glgrid'); if (g) g.innerHTML = glGridHtml(); }
function bdRefresh() {
  const b = $('#bdeck'); if (b) { const nm = document.activeElement && document.activeElement.id === 'bdname'; b.innerHTML = bdDeckHtml(); if (nm) { const el = $('#bdname'); el.focus(); el.setSelectionRange(el.value.length, el.value.length); } }
  // keep the glossary's "in deck" badges current without rebuilding the grid
  document.querySelectorAll('#glgrid .gc[data-ci]').forEach(t => {
    const n = bdCount(+t.dataset.ci); let bdg = t.querySelector('.gchave');
    if (!n) { if (bdg) bdg.remove(); return; }
    if (!bdg) { bdg = document.createElement('span'); bdg.className = 'gchave'; t.querySelector('.gcadd').before(bdg); }
    bdg.textContent = n + '×';
  });
}
function glCardSheet(ci) {
  const c = card(ci), n = glState().n;
  openSheet(cardInfo(c) + `<div class="row" style="margin-top:12px;justify-content:flex-end"><button class="btn" data-act="close">Close</button><button class="btn pri" data-act="gl-add" data-ci="${ci}" data-close="1">Add ${c.type === 'L' || c.type === 'B' ? '' : n + ' '}to deck</button></div>`);
}

// dragging cards between the glossary and the deck
const BDD = { on: null };
function bddEnd() {
  const g = BDD.on; BDD.on = null; if (!g) return;
  clearTimeout(g.hold); if (g.ghost) g.ghost.remove();
  document.querySelectorAll('.bdover').forEach(x => x.classList.remove('bdover'));
  document.body.classList.remove('bddrag'); if (g.el) g.el.classList.remove('bdlift');
  removeEventListener('touchmove', bddBlock, { passive: false });
}
function bddBlock(e) { if (BDD.on && BDD.on.started) e.preventDefault(); }
function bddStart(g) {
  g.started = true; hideZoom(); document.body.classList.add('bddrag'); g.el.classList.add('bdlift');
  const c = card(g.ci), n = g.from === 'gl' ? (c.type === 'L' || c.type === 'B' ? 1 : glState().n) : 1;
  const gh = document.createElement('div'); gh.className = 'bdghost'; gh.style.cssText = domStyle(c);
  gh.innerHTML = `${S.art && c.img ? img(c, 160) : `<b class="cn">${esc(c.name)}</b>`}<span class="bdgn">${g.from === 'gl' ? '+' + n : '−1'}</span>`;
  document.body.appendChild(gh); g.ghost = gh; bddMove(g, g.x, g.y);
  if (navigator.vibrate && g.touch) try { navigator.vibrate(12); } catch (e) {}
}
function bddTarget(x, y) {
  const el = document.elementFromPoint(x, y); if (!el) return null;
  return el.closest('[data-bz]') || (el.closest('#bdeck') ? $('#bdeck .bdzone[data-bz="main"]') : null);
}
function bddMove(g, x, y) {
  g.x = x; g.y = y; if (!g.ghost) return;
  g.ghost.style.transform = `translate(${x - 34}px,${y - 46}px) rotate(-4deg)`;
  const t = bddTarget(x, y);
  document.querySelectorAll('.bdover').forEach(z => { if (z !== t) z.classList.remove('bdover'); });
  if (t && g.from === 'gl') t.classList.add('bdover');
  const out = g.from === 'deck' && !(document.elementFromPoint(x, y) || document.body).closest('#bdeck');
  g.ghost.classList.toggle('rm', out);
}
document.addEventListener('pointerdown', e => {
  if (S.view !== 'decks' || e.button > 0) return;
  const t = e.target.closest('.gc[data-ci],.bdr[data-dci]'); if (!t || e.target.closest('button,input,select')) return;
  bddEnd();
  const g = BDD.on = { el: t, ci: +(t.dataset.ci !== undefined ? t.dataset.ci : t.dataset.dci), from: t.dataset.ci !== undefined ? 'gl' : 'deck', zone: t.dataset.dz, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, touch: e.pointerType !== 'mouse', started: false };
  if (g.touch) { addEventListener('touchmove', bddBlock, { passive: false }); g.hold = setTimeout(() => { if (BDD.on === g) bddStart(g); }, 260); }
  else e.preventDefault(); // keep the browser from starting its own image drag or text selection
});
document.addEventListener('pointermove', e => {
  const g = BDD.on; if (!g) return;
  if (!g.started) {
    const dist = Math.hypot(e.clientX - g.x0, e.clientY - g.y0);
    if (g.touch) { if (dist > 10) bddEnd(); return; } // moved before the hold finished: the person is scrolling
    if (dist > 6) { g.x = e.clientX; g.y = e.clientY; bddStart(g); }
    return;
  }
  bddMove(g, e.clientX, e.clientY);
});
document.addEventListener('pointerup', e => {
  const g = BDD.on; if (!g) return;
  if (!g.started) { bddEnd(); return; }
  const t = bddTarget(e.clientX, e.clientY), inDeck = !!(document.elementFromPoint(e.clientX, e.clientY) || document.body).closest('#bdeck');
  S.dragEnd = Date.now(); bddEnd();
  if (g.from === 'gl' && t) bdAdd(g.ci, glState().n, t.dataset.bz);
  else if (g.from === 'deck' && !inDeck) bdRemove(g.ci, g.zone, 1);
  else if (g.from === 'deck' && t && t.dataset.bz !== g.zone && ['main', 'side'].includes(g.zone) && ['main', 'side'].includes(t.dataset.bz)) bdShift(g.ci, g.zone, t.dataset.bz);
});
document.addEventListener('pointercancel', () => bddEnd());
function legendThumb(r) {
  const i = RB.findCard(String(r.legend)); const c = i >= 0 ? card(i) : null;
  return `<span class="lg" style="${c ? domStyle(c) : '--c1:var(--Colorless);--c2:var(--Colorless)'}">${c ? img(c, 120) : ''}</span>`;
}
function deckRow(r, kind) {
  const who = kind === 'comm' ? (r.author || (S.names[r.by] && S.names[r.by].name) || 'Someone') : kind === 'starter' ? 'auto-built starter' : '';
  const when = r.at && kind !== 'starter' ? new Date(r.at).toLocaleDateString() : '';
  return `<div class="deckrow">${legendThumb(r)}<div><h3 class="cn">${esc(r.name)}</h3><div class="meta">${dots(r.dom)} ${esc(String(r.legend))}${who ? (kind === 'starter' ? ' · ' : ' · by ') + esc(who) : ''}${when ? ' · ' + esc(when) : ''} · ${+r.auto || 0}% automated</div>${r.notes ? `<div class="meta dnotes">“${esc(r.notes)}”</div>` : ''}</div>
  <div class="acts"><button class="btn sm pri" data-act="${kind}-play" data-id="${esc(r.id)}">Play</button>${kind !== 'mine' ? `<button class="btn sm" data-act="${kind}-view" data-id="${esc(r.id)}">View list</button>` : ''}
  ${kind === 'comm' || kind === 'starter' ? `<button class="btn sm" data-act="${kind}-save" data-id="${esc(r.id)}">Save</button>` : `<button class="btn sm" data-act="mine-share" data-id="${esc(r.id)}" ${S.commState === 'off' || S.commState === 'setup' ? 'disabled' : ''}>Share</button>`}
  <button class="btn sm" data-act="${kind}-copy" data-id="${esc(r.id)}">Copy code</button>
  ${kind === 'mine' || (kind === 'comm' && S.commSrc === 'db' && r.by && r.by === S.uid) ? `<button class="btn sm" data-act="${kind}-del" data-id="${esc(r.id)}" aria-label="Delete ${esc(r.name)}">Delete</button>` : ''}</div></div>`;
}
function starterRecs() {
  if (!S.starterRecs) S.starterRecs = legends().map(L => { const d = RB.buildStarter(L.i, L.i * 31 + 5); const r = deckRecord(d, L.name + ' starter'); r.id = String(L.i); return r; });
  return S.starterRecs;
}
function commRec(kind, id) { return (kind === 'starter' ? starterRecs() : kind === 'mine' ? S.mine : S.comm).find(x => x.id === id); }
function commMatch(r, f) { const q = f.q.trim().toLowerCase(); return (!q || (r.name + ' ' + r.legend + ' ' + (r.author || '') + ' ' + (r.notes || '')).toLowerCase().includes(q)) && (!f.dom || (r.dom || []).includes(f.dom)); }
function commSort(arr, how) {
  const a = arr.slice();
  if (how === 'name') a.sort((x, y) => x.name.localeCompare(y.name));
  else if (how === 'auto') a.sort((x, y) => (y.auto || 0) - (x.auto || 0) || (y.at || 0) - (x.at || 0));
  else a.sort((x, y) => (y.at || 0) - (x.at || 0));
  return a;
}
function viewComm() {
  const f = S.commFilter;
  const rows = commSort(S.comm.filter(r => commMatch(r, f)), f.sort);
  const canShare = S.commState === 'ok' || (S.commSrc === 'db' && S.db);
  let body, note = '';
  if (S.commState === 'setup') note = `<div class="msg">Sharing isn’t switched on for this site yet, so there are no shared decks to show. You can still swap decks by code: copy one from the Decks tab and import it there. The starter lists below work now.</div>`;
  else if (S.commState === 'off' && !S.comm.length) note = `<div class="msg">The community board isn’t reachable ${IN_CLAUDE ? 'unless you’re signed in to Claude' : 'right now'}. You can still import deck codes on the Decks tab, and the starter lists below work offline.</div>`;
  if (S.commState === 'loading' && !S.comm.length) body = '<div class="empty">Loading community decks…</div>';
  else if (S.commState === 'slow' && !S.comm.length) body = '<div class="empty">The community board can’t be reached yet. It will appear when it loads.</div>';
  else if (S.commState === 'ok' || S.comm.length) body = rows.length ? rows.map(r => deckRow(r, 'comm')).join('') : `<div class="empty">${S.comm.length ? 'No shared decks match.' : 'No community decks yet. Share the first one.'}</div>`;
  else body = '';
  const st = starterRecs().filter(r => commMatch(r, f));
  const starters = `<div class="sect-h"><h3 class="cn" style="font-size:24px;margin:0">Starter lists</h3><span class="muted" style="font-size:13px">${st.length} of ${starterRecs().length} · built automatically from each legend</span></div>
    <div class="list">${st.length ? commSort(st, f.sort === 'auto' ? 'auto' : 'name').map(r => deckRow(r, 'starter')).join('') : '<div class="empty">No starter lists match.</div>'}</div>`;
  const sortSel = `<select id="csort" aria-label="Sort decks" style="width:auto">${[['new', 'Newest'], ['name', 'Name'], ['auto', 'Most automated']].map(([v, t]) => `<option value="${v}" ${f.sort === v ? 'selected' : ''}>${t}</option>`).join('')}</select>`;
  return `<div class="wrap">
    <div class="sect-h" style="margin-top:0"><h2 class="cn" style="font-size:36px">Community decks</h2><button class="btn sm pri" data-act="commshare" ${canShare ? '' : 'disabled title="Sharing isn’t available on this site yet"'}>Share a deck</button></div>
    <p class="muted" style="margin:0">Decks shared by players of this table. Open one to see the full list, play it straight away, or save a copy to tweak.</p>
    ${note}
    <div class="row" style="margin-top:12px;flex-wrap:nowrap"><input type="text" id="cq" placeholder="Search by deck, legend, author or notes" value="${esc(f.q)}" style="flex:1">${sortSel}</div>
    <div class="chips"><button class="chip" data-dom="" aria-pressed="${!f.dom}">All</button>${DOMS.map(d => `<button class="chip" data-dom="${d}" aria-pressed="${f.dom === d}"><i class="dot" style="--d:var(--${d})"></i>${d}</button>`).join('')}</div>
    ${body ? `<div class="sect-h"><h3 class="cn" style="font-size:24px;margin:0">Shared by players</h3><span class="muted" style="font-size:13px">${rows.length} deck${rows.length === 1 ? '' : 's'}</span></div><div class="list">${body}</div>` : ''}
    ${starters}</div>`;
}
/* the full decklist of a shared or starter deck, with what you can do with it */
function deckSheet(kind, id) {
  const r = commRec(kind, id), d = r && deckFromRecord(r);
  if (!d) { toast('That deck could not be read.'); return; }
  const v = RB.validateDeck(d), E = RB.deckEntries(d), L = d.legend >= 0 ? card(d.legend) : null, ch = d.champ >= 0 ? card(d.champ) : null;
  const groups = {}; for (const [i, n] of E.main) { const c = card(i), k = c.type === 'U' ? 'Units' : c.type === 'S' ? 'Spells' : c.type === 'G' ? 'Gear' : 'Other'; (groups[k] = groups[k] || []).push([i, n]); }
  const li = arr => arr.slice().sort((a, b) => (card(a[0]).cost || 0) - (card(b[0]).cost || 0) || card(a[0]).name.localeCompare(card(b[0]).name)).map(([i, n]) => `<li><span class="dlq">${n}×</span> <span data-ci="${i}" class="dlc">${esc(card(i).name)}</span>${card(i).fx.auto ? '' : ' <span class="muted" title="Part of its text is resolved by hand">✋</span>'}</li>`).join('');
  const sec = (t, arr) => arr && arr.length ? `<div><b>${t} <span class="muted">${arr.reduce((s, x) => s + x[1], 0)}</span></b><ul class="dlist">${li(arr)}</ul></div>` : '';
  const who = kind === 'comm' ? (r.author || (S.names[r.by] && S.names[r.by].name) || 'Someone') : 'Auto-built starter';
  S.sheetDeck = { kind, id };
  openSheet(`<div class="row" style="justify-content:space-between;align-items:flex-start"><div><h2 class="cn" style="margin:0">${esc(r.name)}</h2><p class="muted" style="margin:2px 0 0">${esc(who)}${r.at && kind === 'comm' ? ' · ' + esc(new Date(r.at).toLocaleDateString()) : ''} · ${v.autoPct}% automated</p></div>${L ? dots(L.dom) : ''}</div>
    ${r.notes ? `<p class="dnotes">“${esc(r.notes)}”</p>` : ''}
    <p style="margin:8px 0">${L ? 'Legend <b>' + esc(L.name) + '</b>' : '<b>No legend</b>'} · ${ch ? 'Champion <b>' + esc(ch.name) + '</b>' : 'No champion'}<br><span class="muted">${d.main.length + (ch ? 1 : 0)} main · ${d.runes.length} runes · ${d.bfs.length} battlefields</span></p>
    ${v.errs.map(e => `<p class="msg err">${esc(e)}</p>`).join('')}
    <div class="dgrid">${sec('Units', groups.Units)}${sec('Spells', groups.Spells)}${sec('Gear', groups.Gear)}${sec('Other', groups.Other)}${sec('Battlefields', E.bfs)}${sec('Runes', E.runes)}</div>
    <div class="row" style="margin-top:14px"><button class="btn pri sm" data-act="${kind}-play" data-id="${esc(id)}">Play with it</button><button class="btn sm" data-act="${kind}-save" data-id="${esc(id)}">Save to my decks</button><button class="btn sm" data-act="${kind}-copy" data-id="${esc(id)}">Copy deck code</button><button class="btn sm" data-act="dl-text" data-id="${esc(id)}" data-k="${kind}">Copy list</button><button class="btn sm" data-act="close">Close</button></div>`);
}
/* pick one of my decks to share, with an optional note */
function shareSheet() {
  if (!S.mine.length) { openSheet(`<h2 class="cn">Share a deck</h2><p>You have no saved decks yet. Import or save one on the Decks tab first, then share it here.</p><div class="row"><button class="btn pri sm" data-nav="decks">Go to Decks</button><button class="btn sm" data-act="close">Close</button></div>`); return; }
  openSheet(`<h2 class="cn">Share a deck</h2><p class="muted">Everyone who opens this site can see, play and copy decks you share, with your name (${esc(S.name || 'Anonymous')}).</p>
    <div class="seat"><label for="shdeck">Deck</label><select id="shdeck">${S.mine.map(r => `<option value="${esc(r.id)}">${esc(r.name)} · ${esc(String(r.legend).split(',')[0])}</option>`).join('')}</select></div>
    <div class="seat"><label for="shname">Your name</label><input type="text" id="shname" maxlength="24" value="${esc(S.name)}" placeholder="Anonymous"></div>
    <div class="seat"><label for="shnotes">Note (optional)</label><input type="text" id="shnotes" maxlength="300" placeholder="How it plays, what to mulligan for…"></div>
    <div class="row" style="margin-top:12px"><button class="btn pri sm" data-act="commpublish">Share deck</button><button class="btn sm" data-act="close">Cancel</button></div>`);
}

/* ------------------------------------------------------------ game review: recording (review.js) and its screen (review-ui.js) */
// Everything here is wrapped: if a review file is missing or breaks, the game goes on without it.
let cardsText = null, reviewOn = false;
const RVR = () => reviewOn ? window.RiftReview : null, RVU = () => reviewOn && window.RiftReviewUI ? window.RiftReviewUI : null;
function safely(f, d) { try { const x = f(); return x === undefined ? d : x; } catch (e) { console.warn('review:', e); return d; } }
/* whose games are recorded here: only people on this device. An online host's page knows every hand, so it records its own seat alone. */
function reviewSeats() {
  const G = S.G; if (!G) return [];
  if (S.net) return S.net.role === 'spec' ? [] : [S.net.seat];
  return S.mode === 'watch' ? [] : S.mode === 'hot' ? G.P.map((p, i) => i).filter(i => !G.from || i === G.from.seat) : [0];
}
function reviewCtx() { return safely(() => ({ seats: reviewSeats(), online: !!S.net, guest: !!isGuest(), mode: S.mode, list: deckListOf }), { seats: [], guest: true, list: () => null }); }
/* the cards a seat on this device started the game with. A guest's page has no full state, so it goes by the deck it brought,
   and only while that deck fits the cards it can see (after a rejoin another deck may be picked). */
function deckListOf(seat) {
  return safely(() => {
    const G = S.G, RV = window.RV; if (!G || !RV) return null;
    if (!isGuest()) return RV.listOf(G, seat);
    const d = S.net.role === 'guest' && seat === S.net.seat ? S.net.myDeck : null; if (!d || !d.main) return null;
    const p = G.P[seat], L = p.legend && G.O[p.legend]; if (L && L.c !== d.legend) return null;
    const left = new Map(); for (const c of d.main) left.set(c, (left.get(c) || 0) + 1);
    let n = 0; for (const u in G.O) { const o = G.O[u]; if (o.own !== seat || o.tok || o.zone === 'legend' || u === p.champ) continue; n++; if (o.c === HID()) continue; const c = o.origC !== undefined ? o.origC : o.c, k = left.get(c) || 0; if (!k) return null; left.set(c, k - 1); }
    return n === d.main.length ? RV.listOfDeck(d) : null;
  }, null);
}
function initReview() {
  const R = window.RiftReview; if (!R || !window.RV || !window.RVW) return;
  reviewOn = safely(() => { R.init({ RB, live: () => S.G, ctx: reviewCtx, cards: () => JSON.parse(cardsText), v: '', onEnd: loadRecent, onSaved: loadRecent }); return true; }, false);
  if (!reviewOn) return;
  safely(() => { const U = window.RiftReviewUI; if (U && U.init) U.init({ RB, art: () => S.art, onClose: loadRecent, onPlay: playOnFrom, unfinished: () => { const s = store.get('game', null); return !!(s && s.G && s.G.win === null); } }); });
  loadRecent();
}
/* "Play on from here" in a review: the position goes on the table with this person in their own seat and bots in the others.
   G is one possible game that fits what they saw then (RV.world), so nothing in it was hidden knowledge. */
function playOnFrom(G, rec) {
  if (S.net) { toast('Leave the online room first.'); return; }
  const seat = rec.seat; delete G.sim; G.gid = Math.floor(Math.random() * 2 ** 31); G.from = { seat };
  G.bots = G.P.map((p, i) => i !== seat); G.names = G.P.map((p, i) => i === seat ? 'You' : rec.n > 2 ? `Bot ${i < seat ? i + 1 : i}` : 'Bot');
  G.auto = G.P.map(() => S.autoPass); G.tsec = 0; G.clock = undefined; G.autoHold = true; G.plays = []; G.revs = []; G.vfx = [];
  S.mode = seat ? 'hot' : 'bot'; S.match = null; S.G = G; S.undo = []; S.ustreak = { pi: -1, n: 0 }; S.picks = []; S.sel = []; S.selMode = false; S.lastManual = G.manualFlag || 0; S.me = seat; S.cover = false; S.coverFor = seat; S.chat = [];
  gameOn(); nav('game'); loop(); toast('Your move. The hidden cards were dealt again.', 3500);
}
async function loadRecent() {
  try { const R = RVR(); if (!R) return; S.recent = await R.list(); if (S.view === 'play') { const el = $('#recent-games'); if (el) { const f = document.activeElement, id = f && el.contains(f) && f.dataset ? f.dataset.id : null; el.innerHTML = recentHtml(); if (id) { const b = [...el.querySelectorAll('button')].find(x => x.dataset.id === id); if (b) b.focus({ preventScroll: true }); } } } } catch (e) { console.warn('review:', e); }
}
function recentHtml() { return safely(() => RVU() && RVU().recentHtml && S.recent.length ? RVU().recentHtml(S.recent) || '' : '', ''); }
/* the finished game's records, one for each person on this device */
function reviewRecs() {
  return safely(() => { const G = S.G, R = RVR(); if (!G || G.win === null || !R || !RVU()) return []; return reviewSeats().map(i => R.running(i)).filter(r => r && r.id === `${G.gid}-${r.seat}` && r.result && r.steps.length); }, []);
}
function reviewBtns(cls) { const rs = reviewRecs(); return rs.map(r => `<button class="btn ${cls}" data-act="review" data-id="${esc(r.id)}">${rs.length > 1 ? `Review for ${esc(r.names[r.seat])}` : 'Review this game'}</button>`).join(''); }
/* the clock ran out and the table chose for them: the review doesn't grade that step */
function notMyPick(pi) { safely(() => { const R = RVR(), r = R && R.running(pi), st = r && r.steps[r.steps.length - 1]; if (st && st.pi === pi) st.auto = true; }); }
/* a game starts or picks up again: it gets the device to itself, so a review that is still thinking stops and closes */
function gameOn() { safely(() => { const U = RVU(); if (U && U.isOpen && U.isOpen()) { U.close(); toast('The game is on, so the review closed. It’s saved under Recent games on the Play screen.', 4000); } }); safely(() => { const R = RVR(); if (R) R.quit(); }); safely(() => { if (window.RiftHints) RiftHints.clear(); }); }

/* ------------------------------------------------------------ live hints: when they're allowed (the panel is in hints.js) */
// Online, hints work only once every person at the table has agreed. The host keeps who agreed and sends it with each state.
const HINTS = () => reviewOn && window.RiftHints ? window.RiftHints : null;
function hintSeats() { const n = S.net; return !n || !S.G ? [] : [0].concat((n.guests || []).map(g => g.seat).filter(s => s > 0)).sort(); }
function hintInfo() { const n = S.net, T = window.RiftHints; if (!n || !T) return null; return n.role === 'host' ? (n.hintAgree && S.G ? T.consent.view(n.hintAgree, hintSeats()) : null) : n.hintInfo || null; }
function hintNetOn() { const T = window.RiftHints; return !!T && T.consent.on(hintInfo()); }
/* a hint can be asked for right now: it's this person's own decision, and hints are allowed in this game */
function hintCan() {
  const G = S.G; if (!HINTS() || !G || S.view !== 'game' || G.win !== null || S.cover || G.uv || S.hints === 'off' || (S.mode === 'watch' && !S.net)) return false;
  const me = humanSeat(); if (!myTurnUI(G, me) || G.noResp === me || G.phase === 'roll' || G.phase === 'bfpick' || (G.pend && ['first', 'bfpick'].includes(G.pend.kind))) return false;
  return !S.net || (hintNetOn() && !(isGuest() && S.net.pend));
}
function hintSync() { safely(() => { if (HINTS()) HINTS().sync(); }); }
function initHints() {
  const T = HINTS(); if (!T) return;
  safely(() => T.init({ G: () => S.G, seat: humanSeat, can: hintCan, list: deckListOf, pref: () => S.hints, still: RM,
    ask: () => { // another player's request that waits on this person
      const h = hintInfo(), G = S.G; if (!h || !G || G.win !== null || S.view !== 'game' || S.net.role === 'spec' || h.off || h.by === null) return null;
      const me = S.net.seat; return h.need.includes(me) && !h.agree.includes(me) ? { name: String(G.names[h.by] || 'A player'), key: G.gid + ':' + h.by } : null;
    } }));
}
/* tell this player when hints go on or off for the table */
function hintTell(a, b) {
  const T = window.RiftHints; if (!T || !b) return; const was = T.consent.on(a), on = T.consent.on(b);
  if (on && !was) toast(S.hints === 'off' ? 'Everyone agreed to hints. They are off on this device in Settings.' : 'Hints are on for everyone.', 3500);
  else if (b.off && !(a && a.off)) toast('Hints are off for the rest of this game.', 3500);
  else if (was && !on) toast('Someone new joined, so hints are off until everyone agrees again.', 3500);
  if (was && !on) safely(() => T.clear());
}
// the host's page: one seated player's word on hints
function hintSay(seat, v) {
  const n = S.net, T = window.RiftHints; if (!T || !n || n.role !== 'host' || !S.G || S.G.win !== null) return;
  const st = n.hintAgree || (n.hintAgree = T.consent.fresh()), a = hintInfo();
  if (!T.consent.step(st, seat, v, hintSeats())) return;
  hintTell(a, hintInfo()); saveHost(); broadcastState(); refresh();
}
function hintSend(v) {
  const n = S.net; if (!n || n.role === 'spec') return;
  if (n.role === 'host') hintSay(n.seat, v); else n.ep.send({ t: 'hints', v }, n.hostPeer);
  if (v === 'ask' && (hintInfo() || { need: [] }).need.length > 1) toast('Asked the other players. Hints turn on once everyone agrees.', 3500);
}
function hintPill() { return S.net && S.G && S.G.win === null && hintInfo() ? `<span class="netpill hintpill${hintNetOn() ? ' ok' : ''}">Hints: <b>${hintNetOn() ? 'on' : 'off'}</b></span>` : ''; }
/* the match menu's part about hints in an online game: a line on where things stand, and what this player can do about it */
function hintMenu() {
  const h = hintInfo(), G = S.G; if (!h || !G || G.win !== null) return null;
  const spec = S.net.role === 'spec', me = S.net.seat, on = hintNetOn(), nm = h.need.filter(s => !h.agree.includes(s)).map(s => s === me && !spec ? 'you' : G.names[s]);
  const note = h.off ? 'Hints are off for the rest of this game.' : on ? 'Hints are on. Everyone agreed.' : h.by !== null ? `Waiting for ${esc(nm.join(' and '))} to agree.` : h.need.length > 1 ? 'Off. They turn on only if everyone at the table agrees.' : 'Off.';
  if (spec || h.off) return { note, acts: [] };
  if (on) return { note, acts: [['hintoff', 'Turn hints off for everyone']] };
  if (h.by === null) return { note, acts: S.hints === 'off' ? [] : [['hintask', h.need.length > 1 ? 'Ask to allow hints' : 'Turn on hints']] };
  return h.agree.includes(me) ? { note, acts: [['hintoff', 'Turn hints off for this game']] } : { note, acts: [['hintyes', 'Allow hints for everyone'], ['hintno', 'No thanks']] };
}

/* ------------------------------------------------------------ online rooms (host-authoritative) */
// A stable id for this browser, so a host can give a player their seat back after a disconnect or reload
const PID = (() => { let p = store.get('pid', ''); if (!p) { p = 'u' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36); store.set('pid', p); } return p; })();
const ROOM_TTL = 3 * 3600e3;
function roomRec() { const r = store.get('room', null); return r && Date.now() - (r.t || 0) < ROOM_TTL ? r : null; }
function hostRec() { const h = store.get('hostroom', null); return h && h.G && h.G.win === null && Date.now() - (h.t || 0) < ROOM_TTL ? h : null; }
function saveHost() {
  const n = S.net; if (!n || n.role !== 'host' || !S.G) return;
  if (S.G.win !== null) { store.set('hostroom', null); return; }
  store.set('hostroom', { code: n.code, hostName: n.hostName, deck: n.deck, deck0: n.deck0 || null, lineup: n.lineup || null, hintAgree: n.hintAgree || null, botFill: n.botFill, noSpec: !!n.noSpec, format: S.format, match: S.match || null, G: S.G, t: Date.now(),
    guests: n.guests.map(g => ({ pid: g.pid || '', name: g.name, deck: g.deck, deck0: g.deck0 || null, deckName: g.deckName, autoPass: g.autoPass, seat: g.seat })) });
}
function netMine() { return S.net && S.net.role !== 'spec' ? S.net.seat : null; }
async function hostRoom() {
  const d0 = resolveSeat(S.seat[0]); if (!d0) { toast('Pick a deck first.'); return; }
  const v = RB.validateDeck(d0); if (d0.legend < 0) { toast('That deck has no legend.'); return; }
  const code = NET.newCode();
  S.net = { role: 'host', seat: 0, code, hostName: S.name || 'Host', deck: d0, guests: [], specs: [], status: 'Connecting', seq: 0, botFill: true, hs: Math.random().toString(36).slice(2, 8), sent: {}, acked: {} };
  store.set('hostroom', null); store.set('room', null);
  render();
  await hostConnect(code);
  render();
}
/* Open the host's side of a room. Used for a new room and to resume one after the host's page reloaded. */
async function hostConnect(code) {
  try {
    const ep = await NET.open(S.netKind, code, true);
    S.net.ep = ep; S.net.status = 'open';
    ep.onMsg = (m, from) => hostOnMsg(m, from);
    ep.onPeers = ch => {
      const n = S.net; if (!n) return;
      // a guest whose connection dropped and came back on the same id: hand them the game again
      if (S.G) for (const g of n.guests) if (g.away && g.peer && ch.joined.includes(g.peer)) { g.away = false; toast(`${g.name} is back`); sendState(g.peer, g.seat); }
      for (const g of n.guests) if (!g.away && ch.left.includes(g.peer)) { g.away = true; toast(`${g.name} disconnected${S.G ? ' — they can rejoin with the code' : ''}`); }
      if (!S.G) { n.guests = n.guests.filter(g => !g.away); n.ep.send({ t: 'lobby', ...lobbyInfo() }); }
      n.specs = (n.specs || []).filter(p => !ch.left.includes(p)); refresh();
    };
    ep.onStatus = s => { if (S.net && S.net.status !== s) { S.net.status = s; refresh(); } }; // only redraw when it changes: the relay reports every few seconds
    // a guest that missed a state (dropped packet, brief disconnect) gets it again until they confirm it
    S.net.resync = setInterval(() => {
      const n = S.net; if (!n || n.role !== 'host' || !S.G) return;
      for (const [peer, x] of Object.entries(n.sent)) if ((n.acked[peer] || 0) < x.seq && Date.now() - x.t > 1400 && (n.guests.some(g => g.peer === peer && !g.away) || n.specs.includes(peer))) sendState(peer, x.seat);
      // after a resume, keep calling the old players back until every seat is filled again (for up to 3 minutes)
      if (n.recall && Date.now() < n.recall && n.guests.some(g => g.away) && Date.now() - (n.lastRecall || 0) > 3000) { n.lastRecall = Date.now(); n.ep.send({ t: 'rehello', code: n.code }); }
    }, 1000);
  } catch (e) { toast(e.message); S.net = null; }
}
function resumeHost() {
  const h = hostRec(); if (!h) { toast('That game is no longer saved on this device.'); return; }
  if (FMT[h.format]) S.format = h.format;
  S.mode = 'online';
  S.net = { role: 'host', seat: 0, code: h.code, hostName: h.hostName, deck: h.deck, deck0: h.deck0 || null, lineup: h.lineup || null, hintAgree: h.hintAgree || (window.RiftHints ? RiftHints.consent.fresh() : null), botFill: !!h.botFill, noSpec: !!h.noSpec, specs: [], status: 'Connecting', seq: 0, hs: Math.random().toString(36).slice(2, 8), sent: {}, acked: {},
    guests: (h.guests || []).map(g => Object.assign({}, g, { peer: null, away: true, lastAid: 0 })), recall: Date.now() + 180e3 };
  S.G = h.G; S.match = h.match || null; S.undo = []; S.ustreak = { pi: -1, n: 0 }; S.picks = []; S.sel = []; S.selMode = false; S.lastManual = S.G.manualFlag || 0; S.chat = []; S.cover = false;
  gameOn(); nav('game'); afterChange();
  hostConnect(h.code).then(() => { if (S.net && S.net.ep) { S.net.ep.send({ t: 'rehello', code: S.net.code }); toast(`Room ${S.net.code} is open again. Players rejoin as they come back.`, 3500); refresh(); } });
}
function refresh() { if (S.view === 'game') renderGame(); else if (S.view === 'play') render(); }
function hostOnMsg(m, from) {
  const n = S.net; if (!n || !m || typeof m !== 'object') return;
  const gOf = peer => n.guests.find(g => g.peer === peer && !g.away);
  if (m.t === 'ack') { n.acked[from] = Math.max(n.acked[from] || 0, +m.seq || 0); return; }
  // a seat that was marked away is talking again on the same connection: it reconnected
  const back = S.G && m.t !== 'hello' && n.guests.find(g => g.peer === from && g.away);
  if (back) { back.away = false; toast(`${back.name} is back`); sendState(from, back.seat); refresh(); }
  if (m.t === 'hello') {
    const name = String(m.name || 'Guest').slice(0, 24), pid = String(m.pid || '').slice(0, 40);
    if (m.spec) { if (n.noSpec) { n.ep.send({ t: 'err', msg: 'This room isn’t taking spectators.' }, from); return; } if (!n.specs.includes(from)) n.specs.push(from); n.ep.send({ t: 'lobby', ...lobbyInfo() }, from); if (S.G) sendState(from, -1); refresh(); return; }
    if (S.G) {
      // a game is running: a known peer, or a player coming back to a seat that dropped (same name first)
      // the same browser first (it may not be marked away yet if it reloaded quickly), then this connection, then a dropped seat with the same name, then any dropped seat
      let g = (pid && n.guests.find(x => x.pid === pid)) || gOf(from) || n.guests.find(x => x.away && x.name === name && !(pid && x.pid && x.pid !== pid)) || n.guests.find(x => x.away && !(pid && x.pid && x.pid !== pid)) || n.guests.find(x => x.away);
      if (!g) { n.ep.send({ t: 'err', msg: `This room is full. Join as a spectator.` }, from); return; }
      if (g.away) toast(`${g.name} is back`);
      // a different person in this seat hasn't agreed to hints, so nobody has them until everyone says yes again
      if (g.peer !== from && !(pid && g.pid === pid) && n.hintAgree && window.RiftHints) { const a = hintInfo(); if (RiftHints.consent.reset(n.hintAgree)) { hintTell(a, hintInfo()); setTimeout(() => { if (S.net === n) broadcastState(); }, 0); } }
      if (g.peer && g.peer !== from) { delete n.sent[g.peer]; delete n.acked[g.peer]; }
      g.peer = from; g.away = false; if (pid) g.pid = pid; n.ep.send({ t: 'lobby', ...lobbyInfo() }, from); sendState(from, g.seat); refresh(); return;
    }
    let deck = null; try { deck = RB.importDeck(String(m.deck && (m.deck.code || m.deck.text) || ''), String(m.deck && m.deck.name || '').slice(0, 60)); } catch (e) {}
    if (!deck || deck.legend < 0) { n.ep.send({ t: 'err', msg: 'Your deck could not be read by the host.' }, from); return; }
    const rec = { peer: from, pid, name, deck, deckName: deck.name || card(deck.legend).name, autoPass: m.autoPass !== false, away: false, seat: -1 };
    const had = n.guests.findIndex(g => g.peer === from || (pid && g.pid === pid));
    if (had >= 0) n.guests[had] = rec;
    else if (n.guests.length >= fmt().n - 1) { n.ep.send({ t: 'err', msg: `This room is full (${fmt().n} players). Join as a spectator.` }, from); return; }
    else { n.guests.push(rec); toast(`${name} joined`); }
    n.ep.send({ t: 'lobby', ...lobbyInfo() }); refresh(); return;
  }
  const g = gOf(from);
  if (m.t === 'act' && g && S.G && g.seat >= 0) {
    const a = m.a && typeof m.a === 'object' ? m.a : {}, aid = +m.aid || 0;
    if (aid && aid <= (g.lastAid || 0)) { sendState(from, g.seat); return; } // a retry of a move that already arrived
    if (aid) g.lastAid = aid;
    if (a.t === 'cancel') { const r = doCancel(g.seat); if (r.err) n.ep.send({ t: 'err', msg: r.err }, from); else sendState(from, g.seat); return; }
    if (a.t === 'undo' || a.t === 'undovote') { const r = undoAct(g.seat, a); if (r && r.err) n.ep.send({ t: 'err', msg: r.err }, from); else sendState(from, g.seat); return; }
    const r = applyAct(g.seat, a);
    if (r.err) n.ep.send({ t: 'err', msg: r.err }, from);
    afterChange(); return;
  }
  if (m.t === 'hints') { if (g && S.G && g.seat >= 0) hintSay(g.seat, m.v); return; } // the seat is the one this connection holds, whatever the message says
  if (m.t === 'side' && g && S.G && g.seat >= 0) {
    if (!S.match || S.G.win === null || !matchOn()) return;
    if (Array.isArray(m.main)) { const r = RB.sideSwap(g.deck, m.main, m.side); if (r.err) { n.ep.send({ t: 'err', msg: r.err }, from); return; } g.deck = r.deck; }
    S.match.ready[g.seat] = true; broadcastState(); refresh(); return;
  }
  if (m.t === 'pref' && g && S.G && g.seat >= 0) {
    if ('autoPass' in m) S.G.auto[g.seat] = !!m.autoPass;
    if ('autopilot' in m) S.G.bots[g.seat] = !!m.autopilot;
    afterChange(); return;
  }
  if (m.t === 'chat') { const who = g ? g.name : 'Spectator'; addChat(who, m.text); n.ep.send({ t: 'chat', who, text: String(m.text || '').slice(0, 140) }); return; }
}
// a host's rule change goes out to everyone in the room, and the panel redraws to show the new notes
function hostRulesChanged() { if (S.net && S.net.role === 'host' && !S.G && S.net.ep) S.net.ep.send({ t: 'lobby', ...lobbyInfo() }); if (S.view === 'play') render(); }
function lobbyInfo() { const n = S.net; return { code: n.code, hostName: n.hostName, format: S.format, max: fmt().n, botFill: !!n.botFill, guests: n.guests.map(g => ({ name: g.name, deckName: g.deckName, away: !!g.away })), specs: n.specs.length, started: !!S.G, bo: S.bo === 3 && fmt().n === 2 ? 3 : 1, target: matchTarget(), tsec: S.turnSec || 0, pickBfs: !!S.pickBfs, noSpec: !!n.noSpec }; }
function sendState(to, seat) {
  const n = S.net; if (!n || !n.ep || !S.G) return;
  const g = n.guests.find(x => x.peer === to), seq = ++n.seq;
  n.sent[to] = { seq, seat, t: Date.now() };
  n.ep.send({ t: 'state', seq, hs: n.hs, seat, aa: g ? g.lastAid || 0 : 0, G: RB.redact(S.G, seat, 90), m: S.match ? Object.assign({}, S.match, { wait: hostWaiting().map(x => x.seat) }) : null, h: hintInfo() }, to);
}
function broadcastState() {
  const n = S.net; if (!n || n.role !== 'host' || !S.G) return;
  for (const g of n.guests) if (!g.away && g.seat >= 0) sendState(g.peer, g.seat);
  for (const p of n.specs) sendState(p, -1);
}
function hostStart(rematch) {
  const n = S.net; if (!n || !n.guests.length) return;
  const F = fmt(), live = n.guests.filter(g => !g.away);
  if (live.length + 1 > F.n) { toast(`Too many players for ${F.label}. Pick a bigger format.`); return; }
  if (live.length + 1 < F.n && !n.botFill) { toast(`Waiting for ${F.n - live.length - 1} more player${F.n - live.length - 1 > 1 ? 's' : ''}, or turn on bots for empty seats.`); return; }
  // a new match: everyone goes back to the deck they joined with, before any sideboarding
  n.deck0 = n.deck0 || n.deck; n.deck = n.deck0;
  const decks = [n.deck], names = [n.hostName], bots = [false], auto = [S.autoPass];
  n.guests = live; live.forEach(g => { g.deck0 = g.deck0 || g.deck; g.deck = g.deck0; g.seat = decks.length; decks.push(g.deck); names.push(g.name); bots.push(false); auto.push(g.autoPass); });
  while (decks.length < F.n) { const k = decks.length; decks.push(randomDeck()); names.push('Bot ' + k); bots.push(true); auto.push(true); }
  n.lineup = { decks, names, bots, auto };
  S.match = S.bo === 3 && F.n === 2 ? { bo: 3, wins: [0, 0], game: 1, ready: {}, id: Date.now().toString(36) } : null;
  hostLaunch({});
  if (rematch) toast(S.match ? 'New match started' : 'New game started');
}
// guests whose next game waits on them: a live player with a sideboard who hasn't said they're ready
function hostWaiting() {
  const n = S.net, M = S.match; if (!n || n.role !== 'host' || !M || !S.G || S.G.win === null || !matchOn()) return [];
  return n.guests.filter(g => !g.away && g.seat >= 0 && g.deck && (g.deck.side || []).length && !M.ready[g.seat]);
}
function hostNext() {
  const n = S.net, G = S.G, M = S.match; if (!n || !M || !G || G.win === null || !matchOn()) return;
  if (!n.lineup) n.lineup = { decks: G.P.map((p, i) => i === 0 ? n.deck : null), names: G.names.slice(), bots: G.P.map(() => false), auto: (G.auto || []).slice() };
  const wait = hostWaiting(); if (wait.length) { toast(`Waiting for ${wait.map(g => g.name).join(' and ')} to finish sideboarding.`); return; }
  const L = n.lineup; L.decks[0] = n.deck; for (const g of n.guests) if (g.seat >= 0) L.decks[g.seat] = g.deck;
  M.game++; M.ready = {};
  hostLaunch({ chooser: (G.win + 1) % 2, usedBfs: matchUsedBfs(G) });
}
function hostLaunch(extra) {
  const n = S.net, F = fmt(), L = n.lineup;
  const G = RB.newGame(L.decks, Object.assign({ names: L.names, bots: L.bots, format: F.f, pickBfs: S.pickBfs, target: matchTarget(F), autoHold: 'all' }, extra));
  G.auto = L.auto.slice(); G.tsec = S.turnSec || 0;
  S.G = G; S.undo = []; S.ustreak = { pi: -1, n: 0 }; S.picks = []; S.sel = []; S.selMode = false; S.lastManual = 0; S.chat = [];
  if (window.RiftHints) n.hintAgree = RiftHints.consent.fresh(); // every game starts with hints off
  n.ep.send({ t: 'lobby', ...lobbyInfo() });
  gameOn(); nav('game'); afterChange();
}
async function joinRoom(rejoin) {
  const code = String(S.joinCode || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (code.length !== 5) { toast('Room codes have 5 characters.'); return; }
  const spec = rejoin ? rejoin.role === 'spec' : !!($('#spec') && $('#spec').checked);
  let deck = null;
  // a rejoin goes back to the seat the host kept, so the deck only matters if the game hasn't started yet
  if (!spec) { deck = resolveSeat(S.seat[0]); if ((!deck || deck.legend < 0) && !rejoin) { toast('Pick a deck with a legend first.'); return; } if (deck && deck.legend < 0) deck = null; }
  store.set('room', { code, role: spec ? 'spec' : 'guest', t: Date.now() });
  S.net = { role: spec ? 'spec' : 'guest', seat: spec ? 0 : 1, code, hostName: '', guests: [], specs: [], status: 'Connecting', hostPeer: null, seq: 0, aid: 0, pend: null };
  render();
  try {
    const ep = await NET.open(S.netKind, code, false);
    S.net.ep = ep; S.net.status = 'open';
    ep.onMsg = (m, from) => guestOnMsg(m, from);
    ep.onStatus = s => { const v = s === 'nohost' ? 'Host not found' : s; if (S.net && S.net.status !== v) { S.net.status = v; refresh(); } };
    // resend a move until the host's next state shows it arrived
    S.net.retry = setInterval(() => {
      const n = S.net; if (!n || !n.pend || !n.ep) return;
      if (Date.now() - n.pend.t < 1300) return;
      if (n.pend.tries >= 6) { n.pend = null; toast('Your move did not reach the host. Check your connection and try again.'); return; }
      n.pend.tries++; n.pend.t = Date.now(); n.ep.send({ t: 'act', a: n.pend.a, aid: n.pend.aid }, n.hostPeer);
    }, 500);
    ep.onPeers = ch => { if (S.net && S.net.hostPeer && ch.left.includes(S.net.hostPeer)) { S.net.status = 'Host disconnected'; toast('The host disconnected. The game picks up again when they reopen the room.'); refresh(); } };
    S.net.myDeck0 = S.net.myDeck = deck || null;
    const rec = deck ? deckRecord(deck) : null;
    const hello = () => ep.send({ t: 'hello', name: S.name || 'Guest', pid: PID, spec, autoPass: S.autoPass, deck: rec ? { code: rec.code, text: rec.code ? '' : rec.text, name: rec.name } : null });
    S.net.hello = hello;
    hello();
    S.net.helloTimer = setInterval(() => { if (!S.net || S.net.hostName) { clearInterval(S.net && S.net.helloTimer); return; } hello(); }, 3000);
    if (rejoin) toast(`Rejoining room ${code}…`);
  } catch (e) { toast(e.message); S.net = null; }
  render();
}
function guestOnMsg(m, from) {
  const n = S.net; if (!n || !m || typeof m !== 'object') return;
  // the host's page reloaded and reopened the room: it has a new connection id, so follow it and say hello again
  if (m.t === 'rehello') { if (String(m.code || '') !== n.code || (from === n.hostPeer && S.G && n.status === 'open')) return; n.hostPeer = from; n.status = 'open'; n.hello && n.hello(); refresh(); return; }
  if (n.hostPeer && from !== n.hostPeer) return;
  if (m.t === 'lobby') {
    n.hostPeer = from; n.hostName = String(m.hostName || 'Host').slice(0, 24); n.status = 'open';
    n.guests = (Array.isArray(m.guests) ? m.guests : []).slice(0, 3).map(g => ({ name: String(g && g.name || '').slice(0, 24), deckName: String(g && g.deckName || '').slice(0, 60), away: !!(g && g.away) }));
    n.format = FMT[m.format] ? m.format : 'duel'; n.max = FMT[n.format].n; n.botFill = !!m.botFill; n.bo = m.bo === 3 ? 3 : 1; n.specs = Array(Math.max(0, Math.min(50, +m.specs || 0))).fill(0);
    n.target = Math.max(4, Math.min(20, +m.target || (n.format === '2v2' ? 11 : 8))); n.tsec = Math.max(0, Math.min(600, +m.tsec || 0)); n.pickBfs = !!m.pickBfs; n.noSpec = !!m.noSpec;
    refresh(); return;
  }
  if (m.t === 'state' && m.G && typeof m.G === 'object') {
    n.hostPeer = from;
    if (m.hs && m.hs !== n.hs) { n.hs = m.hs; n.lastSeq = 0; } // the host reloaded: its numbering starts over
    if (m.seq <= (n.lastSeq || 0)) { n.ep.send({ t: 'ack', seq: n.lastSeq }, from); return; }
    n.lastSeq = m.seq; n.ep.send({ t: 'ack', seq: m.seq }, from);
    if (n.status !== 'open') n.status = 'open';
    if (Date.now() - (n.savedAt || 0) > 20000) { n.savedAt = Date.now(); store.set('room', { code: n.code, role: n.role, t: Date.now() }); }
    if (n.pend && (+m.aa || 0) >= n.pend.aid) n.pend = null;
    if (n.role === 'guest' && Number.isInteger(m.seat) && m.seat >= 0 && m.seat < 4) n.seat = m.seat;
    const prev = S.G; S.G = m.G; S.clkRecv = Date.now(); S.picks = S.picks.filter(u => S.G.O[u]);
    guestMatch(m.m);
    if (S.view !== 'game' || !prev || prev.gid !== S.G.gid) gameOn();
    safely(() => { const R = RVR(); if (!R || n.role !== 'guest') return; R.guestState(prev, S.G); if (n.pend && !['undo', 'undovote', 'cancel'].includes(n.pend.a.t)) R.guestAct(S.G, n.pend.a); }); // a move still on its way belongs to the newest view
    if (window.RiftHints) { const a = n.hintInfo; n.hintInfo = RiftHints.consent.clean(m.h); if (prev && prev.gid === S.G.gid) hintTell(a, n.hintInfo); }
    if (S.view !== 'game') nav('game'); else renderGame();
    if ((S.G.manualFlag || 0) > S.lastManual) { S.lastManual = S.G.manualFlag; toast('A card needs part of its text resolved by hand — see the log.', 3500); }
    return;
  }
  if (m.t === 'err') { n.pend = null; toast(String(m.msg || 'Error').slice(0, 160)); if (!S.G) { leaveRoom(); } return; }
  if (m.t === 'chat') { addChat(String(m.who || '').slice(0, 24), m.text); return; }
}
// the match score from the host; a new match puts the guest's deck back as it was before sideboarding
function guestMatch(m) {
  const n = S.net;
  if (!m || typeof m !== 'object' || !Array.isArray(m.wins)) { S.match = null; return; }
  const id = String(m.id || '');
  if (n && id !== n.matchId) { n.matchId = id; n.myDeck = n.myDeck0; }
  S.match = { bo: 3, wins: [+m.wins[0] || 0, +m.wins[1] || 0], game: Math.max(1, Math.min(3, +m.game || 1)), ready: m.ready && typeof m.ready === 'object' ? m.ready : {}, wait: Array.isArray(m.wait) ? m.wait : [], id };
}
function addChat(who, text) {
  text = String(text || '').slice(0, 140); if (!text) return;
  S.chat.push({ who, text, n: S.G ? S.G.tn : 0 }); if (S.chat.length > 60) S.chat.shift();
  toast(`${who}: ${text}`, 3500); if (S.view === 'game') renderGame();
}
function sendChat(text) {
  const n = S.net; if (!n || !n.ep) return;
  text = String(text || '').trim().slice(0, 140); if (!text) return;
  if (n.role === 'host') { addChat(n.hostName, text); n.ep.send({ t: 'chat', who: n.hostName, text }); }
  else n.ep.send({ t: 'chat', text }, n.hostPeer);
}
function leaveRoom(keep) {
  const n = S.net; if (!n) return;
  if (!keep) { store.set('room', null); if (n.role === 'host') store.set('hostroom', null); } // kept when leaving mid-game, so the seat can be taken back
  clearInterval(n.helloTimer); clearInterval(n.resync); clearInterval(n.retry);
  try { n.ep && n.ep.close(); } catch (e) {}
  S.net = null;
}

/* ------------------------------------------------------------ local game loop */
function startGame(decks, names, bots, format, extra) {
  const G = RB.newGame(decks, Object.assign({ names, bots, format: format || (decks.length === 2 ? 'duel' : 'ffa'), pickBfs: S.pickBfs, target: matchTarget({ f: format || (decks.length === 2 ? 'duel' : 'ffa') }), autoHold: true }, extra || {}));
  G.auto = decks.map(() => S.autoPass); G.tsec = S.turnSec || 0;
  S.G = G; S.undo = []; S.ustreak = { pi: -1, n: 0 }; S.picks = []; S.sel = []; S.selMode = false; S.lastManual = 0; S.me = 0; S.cover = false; S.coverFor = -1; S.chat = [];
  gameOn(); nav('game'); loop();
}
function humanSeat() {
  const G = S.G; if (!G) return 0;
  if (S.net) return S.net.role === 'spec' ? 0 : S.net.seat;
  const a = RB.actor(G);
  if (S.mode === 'hot' && a >= 0 && !G.bots[a]) return a;
  return S.mode === 'hot' ? S.me : 0;
}
function isGuest() { return S.net && S.net.role !== 'host'; }
function loop() {
  clearTimeout(S.timer);
  const G = S.G; if (!G || S.view !== 'game' || isGuest()) return;
  if (!S.net) store.set('game', { G, mode: S.mode });
  if (G.win !== null) { if (S.match && !G.matchCounted) { G.matchCounted = true; S.match.wins[G.win]++; } render(); return; }
  if (G.autoHold === undefined || G.autoHold === false) G.autoHold = S.net ? 'all' : true; // games saved before Dec 31
  scheduleBot();
  render();
}
function scheduleBot() {
  clearTimeout(S.timer);
  const G = S.G;
  if (!G || S.view !== 'game' || isGuest() || G.win !== null) return;
  const a = RB.actor(G);
  // Dec 31: a player with nothing to respond with sees "You can't respond" for a moment, then passes. The wait is the
  // same whether or not they could have responded, so the other players learn nothing from it.
  if (a >= 0 && !G.bots[a] && G.noResp === a) { const k = respKey(G, a); S.timer = setTimeout(() => { const H = S.G; if (H !== G || H.noResp !== a || respKey(H, a) !== k || RB.actor(H) !== a) return; const r = RB.act(H, a, { t: 'pass' }); if (r && r.err) return; afterChange(); }, NORESP_MS); return; }
  if (a < 0 || !G.bots[a]) return;
  const first = G.pend && G.pend.kind === 'first';
  const now = Date.now();
  const delay = first ? Math.max(2600, (S.rollUntil || 0) - now + 1400, S.speed) : Math.max(S.speed, (S.fxHold || 0) - now);
  S.timer = setTimeout(() => {
    if (S.G !== G || S.view !== 'game') return;
    RB.botStep(G);
    if (first && G.first >= 0 && S.mode !== 'watch') toast(`${G.names[a]} chose to ${G.first === a ? 'go first' : 'go second'}`);
    afterChange();
  }, delay);
}
function afterChange() {
  const G = S.G; if (!G) return;
  if (G.win !== null && S.match && !G.matchCounted) { G.matchCounted = true; S.match.wins[G.win]++; } // counted before the state goes out, so guests see the new score
  if ((G.manualFlag || 0) > S.lastManual) { S.lastManual = G.manualFlag; toast('A card needs part of its text resolved by hand — see the log.', 3500); }
  clockReset(G);
  G.ucan = G.P.map((p, q) => canUndo(q)); G.uk = G.P.map((p, q) => undoCount(q)); G.ccan = G.P.map((p, q) => canCancel(q));
  broadcastState(); saveHost(); loop();
}
function doAct(a) {
  const G = S.G; if (!G) return false;
  if (S.net && S.net.role === 'spec') return false;
  if (isGuest()) { const n = S.net, aid = ++n.aid; n.pend = { a, aid, t: Date.now(), tries: 0 }; if (!['undo', 'undovote', 'cancel'].includes(a.t)) safely(() => { const R = RVR(); if (R) R.guestAct(G, a); }); n.ep.send({ t: 'act', a, aid }, n.hostPeer); S.picks = []; closeSheet(); hintSync(); return true; }
  const pi = humanSeat();
  if (a.t === 'undo' || a.t === 'undovote') { const r = undoAct(pi, a); if (r && r.err) { toast(r.err); return false; } return true; }
  if (a.t === 'cancel') { const r = doCancel(pi); if (r.err) { toast(r.err); return false; } return true; }
  if (a.t === 'play' && a.uid) S.empAsk = a.uid;
  const r = applyAct(pi, a);
  if (r.err) { toast(r.err); S.empAsk = null; return false; }
  S.picks = []; closeSheet(); afterChange(); return true;
}
/* the host, or a local game, applies a human's move: it keeps a snapshot first so the player can undo it */
function applyAct(pi, a) {
  const G = S.G, snap = JSON.stringify(G);
  const r = RB.act(G, pi, a) || {};
  if (r.err) return r;
  if (!G.bots[pi]) { S.undo.push({ s: snap, by: pi, t: a.t, dl: JSON.parse(snap).P.map(p => p.deck.length) }); if (S.undo.length > 60) S.undo.shift(); S.ustreak = { pi: -1, n: 0 }; }
  return r;
}

/* ------------------------------------------------------------ undo: 2 in a row freely, then the other players must agree */
const UNDO_FREE = 2, VOTE_MS = 30000;
function canUndo(pi) { const G = S.G, u = S.undo[S.undo.length - 1]; return !!(G && G.win === null && u && u.by === pi); }
function undoCount(pi) { return S.ustreak.pi === pi ? S.ustreak.n : 0; }
function glog(G, t, pi) { G.log.push({ t, pi: pi === undefined ? -1 : pi, n: G.tn }); }
function undoAct(pi, a) {
  const G = S.G; if (!G) return { err: 'No game is running.' };
  if (a.t === 'undovote') {
    const v = G.uv; if (!v || v.id !== a.id || !v.need.includes(pi) || v.yes.includes(pi)) return {};
    if (!a.ok) { endVote(`${G.names[pi]} said no, so the undo was cancelled.`); afterChange(); return {}; }
    v.yes.push(pi);
    if (v.need.every(q => v.yes.includes(q))) { const by = v.by; G.uv = null; glog(G, `${G.names.filter((x, q) => v.need.includes(q)).join(' and ')} agreed to the undo.`, -1); doUndo(by); } else afterChange();
    return {};
  }
  if (G.uv) return { err: 'An undo is already waiting for the other players.' };
  if (!canUndo(pi)) return { err: 'Nothing of yours to undo right now.' };
  const need = undoCount(pi) >= UNDO_FREE ? G.P.map((p, q) => q).filter(q => q !== pi && !G.bots[q]) : []; // bots always agree
  if (!need.length) { doUndo(pi); return {}; }
  G.uv = { id: (Date.now() % 1e9) + Math.floor(Math.random() * 1000), by: pi, need, yes: [], until: Date.now() + VOTE_MS, n: undoCount(pi) + 1 };
  glog(G, `${G.names[pi]} asks to undo again (${G.uv.n} in a row). Waiting for the other players to agree.`, pi);
  afterChange(); return {};
}
function endVote(msg) { const G = S.G; if (!G || !G.uv) return; G.unote = { id: G.uv.id, by: G.uv.by, t: msg }; G.uv = null; glog(G, '↶ ' + msg, -1); }
function doUndo(pi) {
  const cur = S.G, u = S.undo[S.undo.length - 1]; if (!u || u.by !== pi) return;
  S.undo.pop();
  const G = JSON.parse(u.s);
  // settings and clocks stay as they are now: autopilot choices, the timer, and play numbering (so reveals don't repeat)
  G.bots = cur.bots.slice(); if (cur.auto) G.auto = cur.auto.slice(); G.tsec = cur.tsec;
  G.playN = Math.max(G.playN || 0, cur.playN || 0);
  if (G.tn === cur.tn) { G.tleft = cur.tleft; G.ttn = cur.ttn; }
  G.uv = null; G.unote = null;
  S.ustreak = { pi, n: undoCount(pi) + 1 };
  glog(G, `↶ ${G.names[pi]} used Undo${S.ustreak.n > 1 ? ` (${S.ustreak.n} in a row)` : ''}.`, pi);
  S.G = G; S.picks = []; S.sel = []; S.selMode = false; S.empAsk = null;
  if (pi === humanSeat() || !S.net) closeSheet();
  afterChange();
}

/* ------------------------------------------------------------ cancel: back out of a choice your own action started (choosing a
   unit to equip, targets, a discard to pay with, moving equipment) with nothing paid. It rewinds to just before that action,
   skipping over only other players' passes, and never when cards were drawn or looked at since, so it can't dig for cards. */
const CANCEL_KINDS = ['target', 'equip', 'moveEq', 'discard', 'choice', 'dest', 'showoff'];
function cancelIdx(pi) {
  const G = S.G; if (!G || G.win !== null || G.uv) return -1;
  const P = G.pend; if (!P || P.pi !== pi || !CANCEL_KINDS.includes(P.kind) || (P.kind === 'choice' && P.what === 'predict')) return -1;
  for (let k = S.undo.length - 1; k >= 0; k--) {
    const u = S.undo[k];
    if (u.by !== pi) { if (u.t === 'pass') continue; return -1; }
    if (u.t === 'manual' || u.t === 'rune' || !u.dl || u.dl.some((n, q) => n !== G.P[q].deck.length)) return -1;
    return k;
  }
  return -1;
}
function canCancel(pi) { return cancelIdx(pi) >= 0; }
function myCanCancel() { const G = S.G, me = humanSeat(); return isGuest() ? !!(G.ccan && G.ccan[me]) : canCancel(me); }
// Esc, the Cancel button, or a tap on empty table: back out of whatever is in progress
function cancelLocal() {
  const G = S.G, me = humanSeat();
  if (G && G.pend && G.pend.pi === me && myCanCancel()) { S.eqm = null; doAct({ t: 'cancel' }); return true; }
  if (S.eqm && S.eqm.hand) { S.eqm = null; renderGame(); return true; }
  if (S.selMode) { S.selMode = false; S.sel = []; renderGame(); return true; }
  if (S.eqm && S.eqm.gear) { S.eqm.gear = null; renderGame(); return true; }
  if (S.picks.length) { S.picks = []; renderGame(); return true; }
  return false;
}
function doCancel(pi) {
  const k = cancelIdx(pi); if (k < 0) return { err: 'That can’t be cancelled now.' };
  const cur = S.G, u = S.undo[k]; S.undo.length = k;
  const G = JSON.parse(u.s);
  G.bots = cur.bots.slice(); if (cur.auto) G.auto = cur.auto.slice(); G.tsec = cur.tsec;
  G.playN = Math.max(G.playN || 0, cur.playN || 0);
  if (G.tn === cur.tn) { G.tleft = cur.tleft; G.ttn = cur.ttn; }
  glog(G, `↩ ${G.names[pi]} cancelled.`, pi);
  S.G = G; S.picks = []; S.sel = []; S.selMode = false; S.empAsk = null; S.eqm = null;
  if (pi === humanSeat() || !S.net) closeSheet();
  afterChange(); return {};
}

/* ------------------------------------------------------------ turn timer: per-turn clock plus a short clock for responses */
const RESP_SEC = 30, NORESP_MS = 1300;
function clockState(G) {
  if (!G || !G.tsec || G.win !== null || G.phase !== 'main') return null;
  const a = RB.actor(G); if (a < 0 || G.bots[a]) return null;
  return { k: a === G.turn ? 'turn' : 'resp', a };
}
function respKey(G, a) { return [G.tn, a, G.chain.length, G.pend ? G.pend.kind + (G.pend.key || '') : '', G.sd ? G.sd.bf : '', G.prio ? 'p' : ''].join(':'); }
function clockReset(G) {
  if (!G || !G.tsec) return;
  if (G.ttn !== G.tn) { G.ttn = G.tn; G.tleft = G.tsec * 1000; }
  const cs = clockState(G);
  if (cs && cs.k === 'resp') { const rk = respKey(G, cs.a); if (G.rkey !== rk) { G.rkey = rk; G.rleft = Math.min(RESP_SEC, G.tsec) * 1000; } }
}
function clockLeft(G) {
  const cs = clockState(G); if (!cs) return null;
  const tot = (cs.k === 'turn' ? G.tsec : Math.min(RESP_SEC, G.tsec)) * 1000;
  let v = cs.k === 'turn' ? (G.ttn === G.tn ? G.tleft : tot) : (G.rkey === respKey(G, cs.a) ? G.rleft : tot);
  if (v == null) v = tot;
  if (isGuest()) v -= Date.now() - (S.clkRecv || Date.now());
  return { cs, ms: Math.max(0, v), tot };
}
function clockTick() {
  const now = Date.now(), dt = Math.min(1000, now - (S.clkLast || now)); S.clkLast = now;
  const G = S.G; if (!G || S.view !== 'game') return;
  if (!isGuest()) {
    if (G.uv && now > G.uv.until) { endVote('No answer within 30 seconds, so the undo was cancelled.'); afterChange(); return; }
    if (G.tsec) {
      clockReset(G);
      const cs = clockState(G), paused = !cs || S.cover || (S.fxHold || 0) > now || (S.rollUntil || 0) > now;
      if (!paused) {
        if (cs.k === 'turn') G.tleft -= dt; else G.rleft -= dt;
        if ((cs.k === 'turn' ? G.tleft : G.rleft) <= 0 && now - (S.tupAt || 0) > 900) { S.tupAt = now; timeUp(G, cs.a, cs.k); return; }
      }
    }
  }
  clockUI();
}
setInterval(clockTick, 250);
function timeUp(G, pi, k) {
  glog(G, `⏱ ${G.names[pi]} ran out of time${k === 'resp' ? ' to respond' : ''}.`, pi);
  for (let i = 0; i < 40 && G.win === null && RB.actor(G) === pi; i++) {
    let r;
    if (G.pend) { const x = RB.botAction(G, pi); r = x ? RB.act(G, pi, x) : { err: 1 }; if (r && r.err) r = RB.act(G, pi, { t: 'answer', auto: true }); }
    else if (G.prio || G.sd) r = RB.act(G, pi, { t: 'pass' });
    else r = RB.act(G, pi, { t: 'end' });
    if (r && r.err) break;
    notMyPick(pi);
  }
  if (pi === humanSeat()) { S.picks = []; S.sel = []; S.selMode = false; closeSheet(); }
  afterChange();
}
function clockUI() {
  const G = S.G, el = document.getElementById('tclk'); if (!G) return;
  const L = clockLeft(G), me = humanSeat();
  if (el) {
    if (!L) { el.classList.add('off'); }
    else {
      el.classList.remove('off');
      const sec = Math.ceil(L.ms / 1000), f = L.ms / L.tot;
      const num = el.querySelector('b'), ring = el.querySelector('.tr1');
      const txt = sec >= 60 ? `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}` : String(sec);
      if (num && num.textContent !== txt) num.textContent = txt;
      if (ring) ring.style.strokeDashoffset = String((97.4 * (1 - f)).toFixed(2));
      el.classList.toggle('low', sec <= 10); el.classList.toggle('resp', L.cs.k === 'resp');
      el.title = L.cs.k === 'resp' ? `${G.names[L.cs.a]} has ${sec} seconds to respond` : `${sec} seconds left in the turn`;
      // a soft tick in the last 10 seconds, only on the device of the player whose clock it is
      if (sec <= 10 && sec > 0 && L.cs.a === me && !G.bots[me] && !(S.net && S.net.role === 'spec') && S.clkBeep !== sec) { S.clkBeep = sec; tickSound(sec <= 3); }
    }
  }
  const vt = document.getElementById('uvt');
  if (vt && G.uv) { if (S.uvSeen !== G.uv.id) { S.uvSeen = G.uv.id; S.uvAt = Date.now(); } const left = isGuest() ? VOTE_MS - (Date.now() - S.uvAt) : G.uv.until - Date.now(); vt.textContent = `${Math.max(0, Math.ceil(left / 1000))}s`; }
}
function tickSound(hi) {
  const ctx = audio(); if (!ctx) return;
  const t = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain();
  o.type = 'sine'; o.frequency.value = hi ? 990 : 760;
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.07, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
  o.connect(g); g.connect(bus('tick')); o.start(t); o.stop(t + 0.1);
}

/* ------------------------------------------------------------ board rendering */
// the order battlefields are laid out in: a battlefield that joins mid-game (Baron Nashor's Baron Pit) takes the middle spot
function bfOrder(G) {
  const ix = G.bfs.map((b, i) => i), pit = ix.filter(i => G.bfs[i].token);
  if (!pit.length) return ix;
  const rest = ix.filter(i => !G.bfs[i].token), at = Math.floor(rest.length / 2);
  return rest.slice(0, at).concat(pit, rest.slice(at));
}
const motionPreference = window.matchMedia?.('(prefers-reduced-motion: reduce)');
const RM = () => S.anim === false || !!motionPreference?.matches; // Animations off, or the device asks for less motion
document.documentElement.classList.toggle('noanim', S.anim === false); // the terrain's moving layers and other loops stop when Animations are off
const EASE = 'cubic-bezier(.2,.8,.2,1)';
function cardHtml(o, extra, xs) {
  const G = S.G, c = card(o.c);
  const showFace = o.c !== HID() && !(o.fd && o.own !== S.me && !RB.canPeek(S.G, S.me, o) && !(S.mode === 'watch' && !S.net));
  const ex = xs ? `style="${xs}"` : '';
  if (!showFace || !c) return `<button class="cd back ${extra || ''}" data-u="${o.uid}" ${ex} aria-label="Face-down card"><span class="nm">${o.fd ? 'Hidden' : ''}</span></button>`;
  const cls = ['cd']; const art = S.art && c.img;
  if (art) cls.push('art');
  if (c.dom.length > 1) cls.push('dual');
  if (o.exh && o.zone !== 'hand') cls.push('exh'); if (o.tok) cls.push('tok'); if (o.fd) cls.push('fd');
  if (S.elderHide && String(o.uid) === S.elderHide.uid && o.zone !== 'hand' && S.elderHide.until + 2500 > Date.now()) cls.push('landing'); // a dragon is still flying in to this card
  if (extra) cls.push(extra);
  const burrow = S.baronReveal;
  if (!RM() && burrow?.gid === G.gid && burrow.uid === String(o.uid) && burrow.cardUntil > Date.now()) cls.push('baron-burrowing');
  let mt = '', gear = [], role, mv = '';
  const live = o.zone === 'base' || o.zone === 'bf';
  if ((c.type === 'U' || o.oriU) && !o.fd) {
    role = live ? RB.combatRole(G, o) : undefined;
    const m = live ? RB.might(G, o, role) : c.m, base = o.mb !== undefined ? o.mb : c.type === 'U' ? c.m : (c.e || 0); mv = m;
    const asl = role === 'att' ? RB.kwOf(G, o, 'assault') : 0;
    mt = `<span class="mt ${m > base ? 'up' : m < base ? 'dn' : ''}" title="Might ${m}${asl ? ` (Assault +${asl} while attacking)` : ''}">${m}</span>`;
    if (live) gear = Object.values(G.O).filter(g => g.att === o.uid);
  }
  if (gear.length) cls.push('hasEq');
  // stunned: the card wobbles and little stars and rings circle over its head until the stun wears off
  const dizzy = o.stun && !o.fd && o.zone !== 'hand' ? `<span class="dizzy${RM() ? ' still' : ''}" aria-hidden="true">${[0, 1, 2, 3, 4, 5].map(i => `<i class="dz" style="--k:${i}"><i class="${i % 2 ? 'ring' : 'star'}">${i % 2 ? '' : '★'}</i></i>`).join('')}</span>` : '';
  if (dizzy && !RM()) cls.push('stunned');
  // Empowered: a glowing ring in the card's domain colors swirls around it, with sparks rising off the edges
  const aura = o.emp && !o.fd && o.zone !== 'hand' ? `<span class="aura${RM() ? ' still' : ''}" aria-hidden="true"></span>${RM() ? '' : `<span class="sparks" aria-hidden="true">${[0, 1, 2, 3, 4, 5].map(i => `<i style="--k:${i}"></i>`).join('')}</span>`}` : '';
  if (aura) cls.push('empd');
  const cost = (c.type === 'U' || c.type === 'S' || c.type === 'G') ? `<span class="co">${c.e}${c.p ? `<span class="rn" style="--d:var(--${c.dom[0] || 'Colorless'})"></span>`.repeat(Math.min(c.p, 3)) : ''}</span>` : '';
  const asl = role === 'att' ? RB.kwOf(G, o, 'assault') : 0;
  // Shield (its total: every instance adds up) shows while defending, and on a unit whose Shield comes and goes (Disciple of Shen); prevention left (Ki Barrier, Counter Strike)
  const shl = live && c.type === 'U' && !o.fd && (role === 'def' || c.fx.statics.some(x => x.k === 'pairShield') || (o.grant && o.grant.shield)) ? RB.kwOf(G, o, 'shield') : 0; // and once a card has given it Shield this turn, so the total shows
  const prv = live && !o.fd ? (o.prevTn === G.tn && o.prevN > 0 ? `Prevent ${o.prevN}` : o.prevent === G.tn ? 'Prevent next' : '') : '';
  const bd = [o.buff ? '<span class="buff">+1</span>' : '', o.stun ? '<span class="stun">Stun</span>' : '', o.emp ? '<span class="emp">Empowered</span>' : '', asl ? `<span class="asl">Assault +${asl}</span>` : '',
    shl ? `<span class="shl" title="Shield: +${shl} might while defending">Shield +${shl}</span>` : '', prv ? `<span class="prv" title="Damage this unit takes this turn is prevented">${prv}</span>` : '',
    gear.length ? `<span class="eqc" title="Equipped: ${esc(gear.map(g => card(g.c).name).join(', '))}">⚔ ${(() => { const t = gear.reduce((x, g) => x + eqBon(g), 0); return t ? sgn(t) : 'Gear'; })()}</span>` : '',
    c.type === 'G' && !art ? '<span>Gear</span>' : '', o.fd ? '<span>Hidden</span>' : ''].join('');
  const asg = S.dmgPrev && S.dmgPrev[o.uid] !== undefined ? `<span class="asg" title="Damage assigned">${S.dmgPrev[o.uid]}</span>` : '';
  const w = o.zone === 'hand' || (extra || '').includes('big') ? 260 : 200;
  return `<button class="${cls.join(' ')}" style="${domStyle(c)}${xs ? ';' + xs : ''}" data-u="${o.uid}" data-dmg="${o.dmg || 0}" data-m="${mv}" data-eqn="${gear.length}" data-zn="${o.zone}" data-fx="${(o.stun ? 's' : '') + (o.buff ? 'b' : '') + (o.emp ? 'e' : '')}" aria-label="${esc(c.name)}${c.type === 'U' && !o.fd ? ', might ' + (live ? RB.might(G, o, role) : c.m) : ''}${gear.length ? ', equipped with ' + esc(gear.map(g => card(g.c).name).join(', ')) : ''}${o.emp ? ', Empowered' : ''}${o.stun ? ', stunned' : ''}${o.exh ? ', exhausted' : ''}">${art ? img(c, w) : ''}${cost}<span class="nm">${esc(c.name)}</span>${mt}${o.dmg ? `<span class="dm">${o.dmg}</span>` : ''}${bd ? `<span class="bd">${bd}</span>` : ''}${asg}${dizzy}${aura}</button>`;
}
// what the top spell or ability on the chain chose as it was played (shown to everyone, so they can respond to it)
function chainTargets(G) { const it = G.chain && G.chain[G.chain.length - 1]; if (!it || !it.tgs) return []; return Object.values(it.tgs).filter(Array.isArray).flat().filter(u => G.O[u] && (G.O[u].zone === 'bf' || G.O[u].zone === 'base' || G.O[u].zone === 'legend' || G.O[u].att !== undefined)); }
function myTurnUI(G, me) { return RB.actor(G) === me && !G.bots[me] && !(S.net && S.net.role === 'spec'); }
/* Move units (select mode): pick several of your units, then tap where they all go. Dec 31 audit: the pick is rechecked on
   every draw, so a unit that died, got exhausted or changed hands drops out instead of leaving no destination; the mode
   ends by itself once the moment to move has passed (turn over, a showdown, a prompt, the game over). */
function selCan(G, me, u) { const o = G.O[u]; return !!o && o.ctl === me && (o.zone === 'base' || o.zone === 'bf') && RB.moveOptions(G, me, u).length > 0; }
function selDests(G, me) { if (!S.selMode || !S.sel.length) return []; const ls = S.sel.map(u => RB.moveOptions(G, me, u).map(String)); return ls[0].filter(d => ls.every(l => l.includes(d))); }
function selPrune(G, me) {
  if (!S.selMode) return;
  if (!G || G.win !== null || G.phase !== 'main' || !myTurnUI(G, me) || G.pend || G.prio || G.sd || (G.chain && G.chain.length)) { S.selMode = false; S.sel = []; return; }
  S.sel = S.sel.filter(u => selCan(G, me, u));
}
function selMove(dest) {
  const uids = S.sel.slice(); S.selMode = false; S.sel = [];
  if (!doAct({ t: 'move', uids, dest })) { S.selMode = true; S.sel = uids; renderGame(); } // refused: keep the pick (the draw drops whichever unit can't go)
}
function selGo(dest) {
  const G = S.G, me = humanSeat();
  if (!S.sel.length) { toast('Tap the units to move first.'); return; }
  if (selDests(G, me).includes(String(dest))) { selMove(dest); return; }
  const no = S.sel.find(u => !RB.moveOptions(G, me, u).map(String).includes(String(dest)));
  toast(no ? `${card(G.O[no].c).name.split(',')[0]} can't move ${dest === 'base' ? 'to your base' : 'there'}.` : 'They can\u2019t move there.');
}
function cardState(o) {
  const G = S.G, me = humanSeat(), P = G.pend;
  const E = eqmState();
  if (E) {
    const sel = S.eqm.gear;
    if (sel) { if (o.uid === sel) return 'pick'; if ((E.opts[sel] || []).includes(o.uid)) return 'tgt'; }
    else { if (E.opts[o.uid]) return 'tgt'; if (Object.keys(E.opts).some(g => G.O[g] && G.O[g].att === o.uid)) return 'eqsrc'; }
    return '';
  }
  if (P && P.pi === me && myTurnUI(G, me)) {
    if ((P.kind === 'target' || P.kind === 'equip' || P.kind === 'dmg') && (P.cands || []).includes(o.uid)) return S.picks.includes(o.uid) ? 'pick' : P.sameLocation && S.picks.length && !RB.sameLocation(o, G.O[S.picks[0]]) ? '' : 'tgt';
    if (P.kind === 'discard' && o.zone === 'hand' && o.own === me && discardOk(P, o)) return S.picks.includes(o.uid) ? 'pick discard-pick' : 'tgt';
    if (P.kind === 'dest' && (P.uids || [P.uid]).includes(o.uid)) return 'pick';
    return '';
  }
  if (S.selMode && S.sel.includes(o.uid)) return 'sel';
  if (S.selMode && myTurnUI(G, me) && selCan(G, me, o.uid)) return 'can';
  if (G.chain.length && chainTargets(G).includes(o.uid)) return 'chosen';
  if (myTurnUI(G, me) && o.own === me && o.c !== HID()) {
    if ((o.zone === 'hand' || o.zone === 'champ' || o.fd) && RB.playOptions(G, me, o.uid).length) return 'can';
    if ((G.prio || G.sd) && (o.zone === 'base' || o.zone === 'bf' || o.zone === 'legend') && boardResp(G, me, o)) return 'can'; // a Reaction ability you could use now
    // Empower is ready to pay for
    if ((o.zone === 'base' || o.zone === 'bf' || o.zone === 'legend') && !o.emp && card(o.c).fx.abilities.some(a => a.emp) && RB.abilityOptions(G, me, o.uid).some(i => !String(i).startsWith('equip') && card(o.c).fx.abilities[i].emp)) return 'can';
  }
  return '';
}
function destLabel(G, d, uid) { const o = G.O[uid], me = humanSeat(); return d === 'base' ? (o.ctl === me ? 'Your base' : poss(G.names[o.ctl]) + ' base') : card(G.bfs[d].c).name; }
function discardOk(P, o) { return !P.only || card(o.c).type === P.only; }
/* moving Equipment: a moveEq choice from a card (Jax, Weaponmaster, Angle Shot...) or the hand tool. Step 1 picks the
   Equipment (glowing, and the units carrying it are outlined), step 2 picks the unit it goes to. */
function eqmState() {
  const G = S.G; if (!G) return null;
  const me = humanSeat(), P = G.pend;
  if (P && P.kind === 'moveEq' && P.pi === me && myTurnUI(G, me)) {
    const key = P.src + '|' + P.label;
    if (!S.eqm || S.eqm.key !== key) S.eqm = { key, gear: null };
    if (S.eqm.gear && !P.opts[S.eqm.gear]) S.eqm.gear = null;
    return { opts: P.opts, P };
  }
  if (S.eqm && S.eqm.hand) return { opts: S.eqm.opts, hand: true };
  if (S.eqm) S.eqm = null;
  return null;
}
function eqmTap(u) {
  const E = eqmState(), G = S.G, sel = S.eqm.gear;
  if (sel && (E.opts[sel] || []).includes(u)) return eqmDo(sel, u);
  if (E.opts[u]) { S.eqm.gear = sel === u ? null : u; renderGame(); return; }
  const on = Object.keys(E.opts).filter(g => G.O[g] && G.O[g].att === u);
  if (on.length) { S.eqm.gear = on[(on.indexOf(sel) + 1) % on.length]; renderGame(); return; }
  toast(sel ? 'Tap one of the highlighted units.' : 'Tap a glowing Equipment, or a unit carrying one.');
}
function eqmDo(g, u) {
  const E = eqmState(); S.eqm = null;
  if (E.hand) doAct({ t: 'manual', op: 'attach', uid: g, to: u }); else doAct({ t: 'answer', gear: g, unit: u });
}
function eqmBar() {
  const E = eqmState(), G = S.G, P = E.P, sel = S.eqm.gear, btns = [];
  const nm = u => esc(card(G.O[u].c).name.split(',')[0]);
  const cost = g => { if (!P || !P.costs) return ''; const k = P.costs[g]; return k === '{0}' ? ' · free' : ' · ' + rt(k); };
  let msg;
  if (!sel) {
    msg = `${esc(P ? P.label : 'Move equipment')} <small>Tap a glowing Equipment, or a unit carrying one</small>`;
    for (const g of Object.keys(E.opts).slice(0, 6)) { const h = G.O[g].att; btns.push(['eqg', `${nm(g)} <span style="font-weight:400">${h ? '· on ' + nm(h) : '· unattached'}${cost(g)}</span>`, '', false, g]); }
  } else {
    const dn = (E.opts[sel] || []).length;
    msg = `${P && P.wm ? 'Equip' : 'Move'} ${nm(sel)}${cost(sel)} <small>${dn ? 'Tap a highlighted unit to ' + (G.O[sel].att ? 'move it to' : 'attach it to') : 'No unit can take it'}</small>`;
    btns.push(['eqback', 'Back']);
    if (G.O[sel].att && (E.hand || P.detach)) btns.push(['eqdetach', 'Detach']);
  }
  if (P && P.may) btns.push(['eqskip', P.wm ? 'Don’t equip' : 'Skip']);
  if (P && !P.may) btns.push(['eqauto', 'Choose for me']);
  if (E.hand) btns.push(['eqcancel', 'Cancel']);
  return { msg, btns };
}
function eqmStartHand(gear) {
  const G = S.G, me = humanSeat(), all = RB.eqMoves(G, { ctl: me, from: 'any' });
  const opts = gear ? { [gear]: (RB.eqMoves(G, { ctl: G.O[gear].ctl, from: 'any', side: 'any' })[gear] || []) } : all;
  if (!Object.keys(opts).length) { toast('You have no Equipment that can move.'); return; }
  S.eqm = { hand: true, gear: gear || null, opts }; closeSheet(); renderGame();
}
const TYPE_NAME = { S: 'spell', U: 'unit', G: 'gear' };
/* seats: everyone but me, in turn order after me; me is always the theme's accent; the others get colors that can't be mistaken for it (theme.js) */
function others(G, me) { const n = G.P.length, r = []; for (let k = 1; k < n; k++) r.push((me + k) % n); return r; }
function isAlly(G, a, b) { return a !== b && G.teams && G.teams[a] === G.teams[b]; }
function seatColor(G, pi, me) {
  if (pi === me) return 'var(--acc)';
  if (isAlly(G, pi, me)) return 'var(--ally)';
  const foes = others(G, me).filter(q => !isAlly(G, q, me));
  return ['var(--warn)', 'var(--foe2)', 'var(--foe3)'][Math.max(0, foes.indexOf(pi))];
}
function scoreOf(G, pi) { return RB.teamScore ? RB.teamScore(G, pi) : G.P[pi].pts; }
const scoreTeam = (G, pi, me) => pi === me || isAlly(G, pi, me) ? 'blue' : 'red';
function revealedHand(pi) {
  if (S.cover || S.net?.role === 'spec' || (S.mode === 'watch' && !S.net)) return;
  return S.G.P[S.me]?.revealedHands?.[pi];
}
function revealedHandHtml(pi, shown) {
  const cards = S.G.P[pi].hand.filter(uid => Object.hasOwn(shown, uid)).map(uid => card(shown[uid]));
  return `<h2>${esc(poss(S.G.names[pi]))} revealed hand</h2>
    ${cards.length ? `<div class="ptiles revealed-hand">${cards.map(c => `<div class="ptile" aria-label="${esc(c.name)}">${bigCardHtml(c)}</div>`).join('')}</div>` : '<p>No revealed cards remain in hand.</p>'}`;
}
function hudHtml(pi, side) {
  const G = S.G, p = G.P[pi], name = G.names[pi], me = S.me, tgt = G.target || RB.WIN, sc = scoreOf(G, pi);
  const pts = Array.from({ length: tgt }, (_, i) => {
    const on = i < sc ? 'on' : '';
    if (S.score === 'simple') return `<i class="${on}"></i>`;
    const kind = i === tgt - 1 ? 'nexus' : 'inhibitor';
    return `<img class="${kind} ${on}" src="models/score/${scoreTeam(G, pi, me)}-${kind}.webp" alt="">`;
  }).join('');
  const lims = p.pool.lim || [];
  const hasPool = p.pool.e || p.pool.any || Object.values(p.pool.p).some(Boolean) || lims.length;
  const limIn = lims.map(l => `<span class="plim" title="Only for ${esc(RB.LIM_TEXT[l.for] || l.for)}">${l.e ? `<span class="en">${l.e}</span>` : ''}${Object.entries(l.p || {}).filter(([d, n]) => n > 0).map(([d, n]) => `<span class="rn" style="--d:var(--${d})"></span>`.repeat(n)).join('')}${'<span class="rn any"></span>'.repeat(l.any || 0)}<small>${esc((RB.LIM_TEXT[l.for] || l.for).replace(' only', ''))}</small></span>`).join('');
  const poolIn = `Pool ${p.pool.e ? `<span class="en">${p.pool.e}</span>` : ''}${Object.entries(p.pool.p).filter(([d, n]) => n > 0).map(([d, n]) => `<span class="rn" style="--d:var(--${d})"></span>`.repeat(n)).join('')}${'<span class="rn any"></span>'.repeat(p.pool.any)}${limIn}`;
  const canAdj = side === 'me' && !(S.net && S.net.role === 'spec') && !(S.mode === 'watch' && !S.net);
  const pool = canAdj ? `<button class="pool padj" data-act="pooladj" title="Resources in the pool, spent first. Tap to adjust.">${hasPool ? poolIn : 'Pool <small>empty</small>'} <span class="pe">±</span></button>` : hasPool ? `<span class="pool" title="Resources in the pool, spent first">${poolIn}</span>` : '';
  const hand = side === 'op' && !(S.mode === 'watch' && !S.net) ? `<span class="backs" data-pile="hand${pi}" title="${p.hand.length} cards in hand">${'<i></i>'.repeat(Math.min(p.hand.length, 10))}</span><span class="stat">Hand <b>${p.hand.length}</b></span>` : '';
  const team = G.format === '2v2' ? `<span class="stat">${isAlly(G, pi, me) || pi === me ? 'Your team' : 'Opponents'}</span>` : '';
  const revealed = side === 'op' && revealedHand(pi) ? `<button class="btn sm" data-act="revealedhand" data-p="${pi}">Revealed hand</button>` : '';
  return `<div class="hud" style="--sc:${seatColor(G, pi, me)}"><span class="who"><span class="av" style="--c:${seatColor(G, pi, me)}">${esc(String(name)[0] || '?')}</span>${esc(name)}${G.turn === pi && G.phase === 'main' && G.win === null ? `<span class="turnmark">${pi === me && !(S.mode === 'watch' && !S.net) && !(S.net && S.net.role === 'spec') ? 'Your turn' : 'Their turn'}</span>` : ''}${RB.actor(G) === pi && G.turn !== pi && G.win === null && G.phase === 'main' ? '<span class="turnmark resp">Responding</span>' : ''}</span>
    <span class="score" aria-label="${sc} of ${tgt} points"><span class="big" data-score="${pi}">${sc}<small>/${tgt}</small></span><span class="pts${S.score !== 'simple' ? ' rift' : ''}">${pts}</span></span>
    ${team}${hand}${revealed}${p.xp ? `<span class="stat" data-xp="${pi}">XP <b>${p.xp}</b></span>` : ''}<span class="poolw" data-pool="${pi}">${pool}</span></div>`;
}
function runeRowHtml(pi) {
  const p = S.G.P[pi];
  const ready = p.runes.filter(r => !r.exh).length;
  const mine = pi === S.me && !(S.net && S.net.role === 'spec') && !(S.mode === 'watch' && !S.net) && !S.G.bots[pi];
  const runes = p.runes.map((r, i) => [r, i]).sort((a, b) => (a[0].exh - b[0].exh)).map(([r, i]) => { const d = card(r.c).dom[0];
    return mine ? `<button class="rn ${r.exh ? 'x' : ''}" data-ri="${i}" data-rx="${pi}:${i}" data-rd="${d}" style="--d:var(--${d})" title="${d} rune${r.exh ? ', exhausted' : ''}: tap to pool energy or power" aria-label="${d} rune${r.exh ? ', exhausted' : ''}"></button>`
      : `<span class="rn ${r.exh ? 'x' : ''}" data-rx="${pi}:${i}" data-rd="${d}" style="--d:var(--${d})" title="${d} rune${r.exh ? ', exhausted' : ''}"></span>`; }).join('');
  return `<div class="runerow"><span class="rlab">Runes <b>${ready}</b>/${p.runes.length}</span><span class="runes">${runes || '<span class="rlab">none yet</span>'}</span><span class="rlab" style="margin-left:auto" data-pile="rdeck${pi}">Rune deck <b>${p.runeDeck.length}</b></span>${mine && p.runeDeck.length && S.G.win === null ? `<button class="btn sm rchx" data-act="man" data-op="channelExh" data-n="1" title="Channel the top rune of your rune deck, exhausted (for card text the engine leaves to you)">+ Exhausted rune</button>` : ''}</div>`;
}
function matParts(pi, objs, withGear) {
  const G = S.G, p = G.P[pi], me = S.me;
  const L = p.legend && G.O[p.legend], ch = p.champ && G.O[p.champ];
  const base = objs.filter(o => o.zone === 'base' && o.ctl === pi && !o.att);
  const baseMight = base.filter(o => (C_(o).type === 'U' || o.oriU) && !o.fd).reduce((n, o) => n + RB.might(G, o), 0);
  const baseTot = base.some(o => C_(o).type === 'U' || o.oriU) ? `<span class="btot"> · ${baseMight} might</span>` : '';
  // a card moving a unit (Charm, Skyward Strike...) can send it to its own base: that base gets a button too, not just the bar
  const DP = G.pend && G.pend.kind === 'dest' && G.pend.pi === me && myTurnUI(G, me) ? G.pend : null, mv = DP && G.O[DP.uid];
  const toBase = mv && mv.ctl === pi && DP.dests.includes('base') ? `<button class="btn pri godest" data-act="destc" data-v="base">Move ${(DP.uids || []).length > 1 ? DP.uids.length + ' units' : esc(card(mv.c).name.split(',')[0])} here</button>` : '';
  const top = p.trash.length ? G.O[p.trash[p.trash.length - 1]] : null;
  const topImg = top && S.art && card(top.c) && card(top.c).img ? img(card(top.c), 160) : '';
  return {
    lc: `<div class="slot lc"><label>${ch && ch.zone === 'champ' ? 'Legend · Champion' : 'Legend'}</label>${L ? cardHtml(L, 'small ' + cardState(L)) : ''}${(p.xLeg || []).map(u => G.O[u]).filter(Boolean).map(x => cardHtml(x, 'small ' + cardState(x))).join('')}${ch && ch.zone === 'champ' ? cardHtml(ch, 'small ' + cardState(ch)) : ''}</div>`,
    base: `<div class="slot base${toBase ? ' destok' : ''}${pi === me && selDests(G, me).includes('base') ? ' droppable' : ''}" data-lane="base${pi}"${pi === me ? ' data-drop="base"' : ''}>${toBase}<label>${pi === me && !(S.net && S.net.role === 'spec') && !(S.mode === 'watch' && !S.net) ? 'Your base' : esc(poss(G.names[pi])) + ' base'}${baseTot}</label>${base.map(withGear).join('') || `<span class="empty-hint">${pi === me ? 'Play units here, then move them to a battlefield.' : 'Empty'}</span>`}</div>`,
    piles: `<div class="slot piles"><label>Deck · Trash</label><span class="pile" data-pile="deck${pi}" title="${p.deck.length} cards in deck"><span class="n">${p.deck.length}</span><span class="t">Deck</span></span><button class="pile trash" data-pile="trash${pi}" data-act="trash" data-p="${pi}" title="${p.trash.length} cards in trash">${topImg}<span class="n">${p.trash.length}</span><span class="t">Trash</span></button></div>`,
  };
}
function matHtml(pi, objs, withGear) {
  const m = matParts(pi, objs, withGear);
  return `<div class="mat">
    ${m.lc}
    ${m.base}
    ${m.piles}
  </div>`;
}
/* Lanes layout: a hero panel (name, score, runes, legend, champion, deck, trash) beside a base row */
function laneRow(pi, objs, withGear, side) {
  const m = matParts(pi, objs, withGear);
  const hero = `<div class="ln-hero">${hudHtml(pi, side)}<div class="ln-cards">${m.lc}${m.piles}</div>${runeRowHtml(pi)}</div>`;
  return `<div class="ln-row ${side}">${side === 'op' ? m.base + hero : hero + m.base}</div>`;
}
// The selected player is local UI state. Follow turn changes, not priority
// passes or ordinary renders, so manual inspection does not immediately snap back.
function opponentView(G, me, seats, live) {
  let view = S.opponentView;
  if (!view || view.gid !== G.gid || view.me !== me || !seats.includes(view.seat)) {
    view = S.opponentView = { gid: G.gid, me, seat: seats[0], turn: null };
  }
  const turn = live ? G.tn + ':' + G.turn : null;
  if (turn !== view.turn && live && seats.includes(G.turn)) view.seat = G.turn;
  view.turn = turn;
  // Dec 31, the Stack opponents setting: bring a hidden board forward when you must choose something on it, or when
  // that opponent starts to act. Each moment moves it once, so looking at another board yourself doesn't snap back.
  if (S.oppStack && live) {
    const m = opponentMarks(G, me, seats), need = seats.filter(q => m[q].choose), act = RB.actor(G);
    const key = need.length ? 'c:' + G.pend.kind + ':' + (G.pend.label || '') + ':' + need.join(',') : seats.includes(act) ? 'a:' + G.tn + ':' + act + ':' + G.chain.length : '';
    if (key && key !== view.attn) view.seat = need.length ? (need.includes(view.seat) ? view.seat : need[0]) : act;
    view.attn = key;
  }
  return view;
}
/* what each opponent's board holds for you right now: their turn, they're acting, you must choose there, or the
   spell or ability on the chain chose one of their cards */
function opponentMarks(G, me, seats) {
  const P = G.pend, act = RB.actor(G), mine = P && P.pi === me && !G.bots[me], tg = G.chain && G.chain.length ? chainTargets(G) : [];
  const owner = u => { const o = G.O[u]; return o ? (o.zone === 'hand' ? o.own : o.ctl) : -1; };
  const out = {};
  for (const q of seats) out[q] = { turn: G.turn === q && G.win === null, acting: act === q && G.win === null, choose: !!(mine && (P.cands || []).some(u => owner(u) === q && G.O[u].zone !== 'hand')), target: tg.some(u => owner(u) === q) };
  return out;
}
function opponentTabs(G, me, seats, shown) {
  const m = opponentMarks(G, me, seats);
  return `<div class="opp-tabs" role="group" aria-label="Opponent boards">${seats.map(q => { const f = m[q], flags = [f.choose ? 'Choose here' : '', f.target ? 'Targeted' : '', f.turn ? 'Turn' : f.acting ? 'Acting' : ''].filter(Boolean);
    return `<button type="button" class="btn sm opp-tab${f.choose ? ' needs' : ''}" data-act="showopponent" data-v="${q}" aria-pressed="${q === shown}" style="--sc:${seatColor(G, q, me)}" aria-label="Show ${esc(G.names[q])}’s board${flags.length ? ': ' + flags.join(', ') : ''}">${esc(G.names[q])}${flags.map(x => `<span class="opp-flag">${x}</span>`).join('')}</button>`; }).join('')}</div>`;
}
function opponentCaption(G, me, seats, q) {
  const n = seats.indexOf(q);
  const ally = isAlly(G, q, me) ? ' · Teammate' : '';
  const active = G.phase === 'main' && G.win === null && G.turn === q ? ' · Active turn' : '';
  return (n + 1) + '/' + seats.length + ally + active;
}
function cycleOpponent(button, G, me) {
  if (!G || G.P.length < 3) return;
  const seats = others(G, me), view = opponentView(G, me, seats, G.win === null && G.phase === 'main');
  view.seat = seats[(seats.indexOf(view.seat) + 1) % seats.length];
  button.closest('.opps').querySelectorAll('[data-opponent-seat]').forEach(panel => {
    panel.dataset.opponentSelected = String(+panel.dataset.opponentSeat === view.seat);
  });
  const label = button.parentElement.querySelector('.opponent-caption');
  label.textContent = opponentCaption(G, me, seats, view.seat);
  label.setAttribute('aria-label', G.names[view.seat] + ', ' + label.textContent);
}
function renderGame() {
  const G = S.G; if (!G) { nav('play'); return; }
  const me = humanSeat(); S.me = me; const opps = others(G, me), duel = G.P.length === 2, op = opps[0];
  selPrune(G, me);
  if (!S.net && S.mode === 'hot' && !G.bots[me] && S.coverFor !== me && G.win === null && RB.actor(G) === me) { S.cover = true; S.coverFor = me; }
  const animate = S.view === 'game' && document.querySelector('#app .table') && !RM();
  const before = animate ? snapAnim() : null;
  const scrolls = saveScrolls();
  const cycleFocused = document.activeElement?.matches('[data-act="cycleopponent"]'), tabFocused = document.activeElement?.matches('[data-act="showopponent"]') ? document.activeElement.dataset.v : null;
  const objs = Object.values(G.O);
  const P0 = G.pend;
  S.dmgPrev = P0 && P0.kind === 'dmg' && P0.pi === me && myTurnUI(G, me) && P0.need ? RB.dmgSplit(P0, S.picks.filter(u => P0.cands.includes(u))).res : null;
  const withGear = o => cardHtml(o, cardState(o)) + objs.filter(g => g.att === o.uid).map(g => cardHtml(g, 'attached ' + cardState(g))).join('');
  const atBf = (pi, i) => objs.filter(o => o.zone === 'bf' && o.ctl === pi && o.bf === i && !o.att);
  const tot = (pi, i) => atBf(pi, i).filter(o => (C_(o).type === 'U' || o.oriU) && !o.fd).reduce((s, o) => s + RB.might(G, o, RB.combatRole(G, o)), 0);
  const DP = G.pend && G.pend.kind === 'dest' && G.pend.pi === me && myTurnUI(G, me) ? G.pend : null;
  const destHere = i => DP && DP.dests.some(d => String(d) === String(i)) ? `<button class="btn pri go" data-act="destc" data-v="${i}">Move ${(DP.uids || []).length > 1 ? DP.uids.length + ' units' : esc(card(G.O[DP.uid].c).name.split(',')[0])} here</button>` : '';
  const lanes = S.layout === 'lanes', LS = lanes ? '<span class="lslot" aria-hidden="true"></span>' : '';
  const bfUse = RB.bfAbilOptions && myTurnUI(G, me) ? RB.bfAbilOptions(G, me).map(x => x.bf) : [];
  const selTo = selDests(G, me);
  const bfSecs = G.bfs.map((b, i) => {
    const bc = card(b.c);
    const cls = b.ctrl === null ? '' : b.ctrl === me ? 'me' : isAlly(G, b.ctrl, me) ? 'ally' : 'op';
    const sd = G.sd && G.sd.bf === i ? 'sd' : '';
    const ctl = b.ctrl === null ? 'Open' : b.ctrl === me ? (G.names[me] === 'You' ? 'Yours' : poss(G.names[me])) : poss(G.names[b.ctrl]);
    const canGo = selTo.includes(String(i));
    const terr = S.terrain !== false, sc = b.ctrl !== null ? ';--sc:' + seatColor(G, b.ctrl, me) : '';
    const bg = terr ? (sc ? ` style="${sc.slice(1)}"` : '') : S.art && bc.img ? ` style="--bfimg:url('${esc(RB.imgUrl(bc, 900))}')${sc}"` : b.ctrl !== null ? ` style="--sc:${seatColor(G, b.ctrl, me)}"` : '';
    const top = opps.map(q => { const u = atBf(q, i); if (!u.length) return ''; const t = tot(q, i);
      return duel ? u.map(withGear).join('') : `<div class="grp" style="--sc:${seatColor(G, q, me)}"><span class="gl">${esc(G.names[q])}${t ? ' · ' + t : ''}</span>${u.map(withGear).join('')}</div>`; }).join('');
    const t1 = duel ? tot(op, i) : 0, t2 = tot(me, i);
    return `<section class="bf ${cls} ${sd}${canGo ? ' droppable' : ''} ${terr ? 'terrain ' + terrClass(bc) : S.art && bc.img ? 'hasart' : ''}${b.token ? ' voidpit' : ''}${terrTheme(bc).gold ? ' goldbf' : ''}" data-bfi="${i}" data-drop="${i}"${bg} aria-label="${esc(bc.name)}">${terr ? terrainFx(bc) : ''}
      <div class="half op-side">${top || LS}${t1 ? `<span class="tot t1">${t1} might</span>` : ''}</div>
      <div class="band"><button data-bf="${i}">${esc(bc.name)}</button>${bfUse.includes(i) ? `<button class="pill use" data-bf="${i}" aria-label="Use ${esc(bc.name)}">Use</button>` : ''}${G.sd && G.sd.bf === i ? `<span class="pill">${G.sd.combat ? 'Combat' : 'Showdown'}</span>` : ''}<span class="pill ctl">${esc(ctl)}</span>${canGo ? `<button class="btn pri sm gohere" data-act="mvsel" data-dest="${i}">Move ${S.sel.length} here</button>` : ''}</div>
      <div class="half my-side">${atBf(me, i).map(withGear).join('') || LS}${t2 ? `<span class="tot t2">${t2} might</span>` : ''}</div>
      ${destHere(i)}</section>`;
  });
  const bfs = bfOrder(G).map(i => bfSecs[i]).join('');
  const showOpHand = S.mode === 'watch' && !S.net;
  const spec = (S.net && S.net.role === 'spec') || showOpHand;
  const canGoBase = selTo.includes('base');
  const hand = G.P[me].hand, n = hand.length;
  const handHtml = hand.map((u, k) => cardHtml(G.O[u], cardState(G.O[u]), `--r:${n > 1 ? ((k - (n - 1) / 2) * Math.min(3.5, 20 / n)).toFixed(2) : 0}deg;--lift:${n > 1 ? (Math.pow((k - (n - 1) / 2) / ((n - 1) / 2 || 1), 2) * 0.05).toFixed(3) : 0}`)).join('');
  const live = G.win === null && G.phase === 'main', act = RB.actor(G);
  const sideCls = q => live ? (G.turn === q ? ' act' : act === q ? ' acting' : G.P.length > 2 ? ' idle' : '') : '';
  const shownOpponent = duel ? op : opponentView(G, me, opps, live).seat;
  const oppSide = q => `<section class="side op${sideCls(q)}"${duel ? '' : ` data-opponent-seat="${q}" data-opponent-selected="${q === shownOpponent}"`} style="--sc:${seatColor(G, q, me)}">${hudHtml(q, 'op')}${runeRowHtml(q)}${matHtml(q, objs, withGear)}
      ${showOpHand ? `<div class="ophand">${G.P[q].hand.map(u => cardHtml(G.O[u], '')).join('')}</div>` : ''}</section>`;
  const opponentPanels = duel ? '' : `<div class="opps${S.oppStack ? ' stack' : ''}" style="--k:${S.oppStack ? 1 : opps.length}">
    <div class="opponent-switch">${S.oppStack ? opponentTabs(G, me, opps, shownOpponent) : ''}<span class="opponent-caption" role="status" aria-label="${esc(G.names[shownOpponent] + ', ' + opponentCaption(G, me, opps, shownOpponent))}">${esc(opponentCaption(G, me, opps, shownOpponent))}</span>
    <button type="button" class="btn sm" data-act="cycleopponent">Next player <span aria-hidden="true">→</span></button></div>
    ${opps.map(oppSide).join('')}</div>`;
  const match = S.match ? `<div class="matchbar">Game ${S.match.game} of 3 · ${esc(G.names[0])} ${S.match.wins[0]} – ${S.match.wins[1]} ${esc(G.names[1])}</div>` : '';
  const nb = G.bfs.length, cols = lanes ? nb : nb <= 3 ? nb : 2;
  const moveBase = canGoBase ? `<div class="row" style="justify-content:center"><button class="btn pri sm" data-act="mvsel" data-dest="base">Move ${S.sel.length} to base</button></div>` : '';
  const tableCls = `table ${duel ? 'duel' : 'multi'}${lanes ? ' lanes' + (S.tilt !== false ? ' tilt' : '') : ''}`;
  const tableStyle = S.csz && S.csz !== 1 ? ` style="--csz:${S.csz}"` : '';
  if (lanes) $('#app').innerHTML = `<div class="game"><div class="${tableCls}"${tableStyle}>
    ${turnbarHtml()}${match}${duel ? `<section class="side op${sideCls(op)}" style="--sc:${seatColor(G, op, me)}">${laneRow(op, objs, withGear, 'op')}${showOpHand ? `<div class="ophand">${G.P[op].hand.map(u => cardHtml(G.O[u], '')).join('')}</div>` : ''}</section>` : opponentPanels}
    <div class="ln-stage"><section class="arena ln-arena n${cols}" style="--nb:${cols}">${bfs}</section></div>
    <section class="side me${sideCls(me)}" style="--sc:var(--acc)">${moveBase}${laneRow(me, objs, withGear, 'me')}</section>
    <div class="handbar"><div class="hand" data-lane="hand" data-pile="hand${me}" data-z="hand" aria-label="${spec ? esc(poss(G.names[me])) : 'Your'} hand">${handHtml}</div></div>
  </div><aside class="side-log" aria-label="Card history and game log">${sideHtml()}</aside></div>
  ${coachHtml()}${barHtml()}${steadyOverlay(overlayHtml())}${voteHtml()}`;
  else $('#app').innerHTML = `<div class="game"><div class="${tableCls}"${tableStyle}>
    ${turnbarHtml()}${match}${duel ? oppSide(op) : opponentPanels}
    <section class="arena n${cols}" style="--nb:${cols}">${bfs}</section>
    <section class="side me${sideCls(me)}" style="--sc:var(--acc)">${matHtml(me, objs, withGear)}${canGoBase ? `<div class="row" style="justify-content:center"><button class="btn pri sm" data-act="mvsel" data-dest="base">Move ${S.sel.length} to base</button></div>` : ''}${runeRowHtml(me)}${hudHtml(me, 'me')}</section>
    <div class="handbar"><div class="hand" data-lane="hand" data-pile="hand${me}" data-z="hand" aria-label="${spec ? esc(poss(G.names[me])) : 'Your'} hand">${handHtml}</div></div>
  </div><aside class="side-log" aria-label="Card history and game log">${sideHtml()}</aside></div>
  ${coachHtml()}${barHtml()}${steadyOverlay(overlayHtml())}${voteHtml()}`;
  const ph = performance.now(); document.documentElement.style.setProperty('--ph12', `-${(ph % 1200).toFixed(0)}ms`); document.documentElement.style.setProperty('--ph14', `-${(ph % 1400).toFixed(0)}ms`);
  homeSync();
  if (!RM()) { const cs = Object.values(G.O).map(o => card(o.c) || {}), dr = [...new Set(cs.filter(c => (c.tags || []).includes('Dragon')).map(c => drgPal(c).name))]; PAINT.want(dr.length > 0 || cs.some(c => c.name === 'Baron Nashor'), dr); } // painted effects: fetched once, in quiet moments; only the dragons in this game
  restoreScrolls(scrolls);
  if (cycleFocused) $('[data-act="cycleopponent"]')?.focus({ preventScroll: true });
  if (tabFocused !== null) $(`[data-act="showopponent"][data-v="${tabFocused}"]`)?.focus({ preventScroll: true });
  const dice = $('#app .dice');
  if (dice && typeof RiftDice !== 'undefined') RiftDice.mount(dice, S.rollUntil, diceImpact);
  fixBfArt();
  logBottom();
  refreshMatchMenu();
  const fresh = freshVfx(G), burned = new Set(fresh.filter(e => e.k === 'burn').map(e => String(e.uid)));
  const clashes = fresh.filter(e => e.k === 'clash');
  const replayDeaths = new Set(clashes.flatMap(e => e.fighters.map(u => String(u.uid))));
  if (before && before.gid === S.G.gid) runAnim(before, burned, replayDeaths);
  S.prevCounts = { gid: G.gid, nrunes: G.P.map(p => p.runes.length), hands: G.P.map(p => p.hand.length), xp: G.P.map(p => p.xp || 0) }; // what this frame showed, for the next frame's comparison // a new game (rematch, next game, rewind) reuses card ids: don't animate across games
  // a battlefield joined the board mid-game (Baron Nashor's Baron Pit): play its entrance
  if (S.bfSeen && S.bfSeen.gid === G.gid && G.bfs.length > S.bfSeen.n && S.view === 'game') for (let i = S.bfSeen.n; i < G.bfs.length; i++) { try { bfIntro(i, before && before.gid === G.gid ? before : null); } catch (e) { console.warn(e); } }
  S.bfSeen = { gid: G.gid, n: G.bfs.length };
  hideLanding();
  playVfx(fresh, before && before.gid === G.gid ? before : null);
  boardEvents();
  m3dSync();
  for (const clash of clashes) m3dClash(clash);
  laneSync();
  playReveals();
  cardReveals();
  clockUI();
  if (S.sheet && S.sheetKind === 'pool') $('#sheetPn').innerHTML = poolSheetHtml();
  if (S.sheetKind === 'revealedhand') {
    const shown = S.revealedHandTurn === G.tn && S.revealedHandGame === G.gid && revealedHand(S.revealedHandSeat);
    if (shown) $('#sheetPn').innerHTML = revealedHandHtml(S.revealedHandSeat, shown);
    else closeSheet();
  }
  empowerPrompt();
  undoNote();
  notifyAct();
  hintSync();
}
/* a soft chime when this device's player has to act: their turn starts, or they must pass or react */
function notifyAct() {
  const G = S.G, me = humanSeat();
  if (G.win !== null || G.phase !== 'main' || (S.net && S.net.role === 'spec') || (S.mode === 'watch' && !S.net)) { S.actKey = null; return; }
  const a = RB.actor(G); let k = null, kind = '';
  if (a === me && !G.bots[me] && !G.pend) {
    if (G.prio || G.sd) { k = 'r' + respKey(G, me); kind = 'resp'; }
    else if (G.turn === me) { k = 't' + G.gid + ':' + G.tn; kind = 'turn'; }
  }
  if (k && k !== S.actKey && S.actKey !== undefined) chime(kind);
  S.actKey = k;
}
function chime(kind) {
  const ctx = audio(); if (!ctx) return;
  const t0 = ctx.currentTime + 0.02, notes = kind === 'turn' ? [660, 880, 1320] : [990, 1240];
  notes.forEach((f, i) => {
    const t = t0 + i * 0.09, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'triangle'; o.frequency.value = f;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(kind === 'turn' ? 0.12 : 0.1, t + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.32);
    o.connect(g); g.connect(bus('turn')); o.start(t); o.stop(t + 0.35);
  });
}
/* the illustrated home behind each player's base and hand (homes.js): their legend's domains pick it, their score lights it */
/* the painted home page (sky.js): only behind the Play page, by the visitor's clock unless they picked one */
function skySync() { if (typeof RiftSky !== 'undefined') RiftSky.sync({ on: S.view === 'play', pick: S.sky, still: RM() }); }
const homeMode = () => S.home === 'off' ? 'off' : S.home === 'still' || RM() ? 'still' : 'moving';
function homeSync() {
  if (typeof RiftHomes === 'undefined') return;
  const G = S.G, live = G && S.view === 'game', table = live && document.querySelector('#app .table');
  if (!table || homeMode() === 'off') { RiftHomes.clear(); return; }
  const me = S.me, sides = [...table.querySelectorAll('.side.op')], order = G.P.length === 2 ? [others(G, me)[0]] : others(G, me);
  const seat = (pi, side, hand) => { const L = G.O[G.P[pi].legend]; return { pi, side, hand, mine: pi === me, doms: L ? card(L.c).dom : [], score: scoreOf(G, pi), target: G.target || RB.WIN, act: G.win === null && G.phase === 'main' && G.turn === pi }; };
  RiftHomes.sync({ mode: homeMode(), gid: G.gid, seats: [seat(me, table.querySelector('.side.me'), table.querySelector('.handbar')), ...order.map((q, k) => seat(q, sides[k]))] });
}
/* the strip at the top of the table: whose turn, the clock, who must answer, and the last few cards played */
function turnbarHtml() {
  const G = S.G, me = humanSeat(), a = RB.actor(G);
  if (G.win !== null || G.phase !== 'main') return '';
  const viewer = (S.net && S.net.role === 'spec') || (S.mode === 'watch' && !S.net);
  const t = G.turn, mine = t === me && !viewer;
  const who = mine ? 'Your turn' : `${esc(poss(G.names[t]))} turn`;
  const wait = a >= 0 && a !== t ? `<span class="tbw">${a === me && !viewer ? 'You’re responding' : `Waiting on ${esc(G.names[a])}`}</span>` : '';
  const clock = G.tsec ? `<span class="tclk" id="tclk"><svg viewBox="0 0 36 36" aria-hidden="true"><circle cx="18" cy="18" r="15.5" class="tr0"/><circle cx="18" cy="18" r="15.5" class="tr1"/></svg><b></b></span>` : '';
  const recent = (G.plays || []).slice(-3).reverse().map(p => { const c = card(p.c); return `<button class="tbp" data-act="plays" style="${domStyle(c)};--sc:${seatColor(G, p.pi, me)}" title="${esc(c.name)}, ${p.so ? 'shown off' : 'played'} by ${esc(G.names[p.pi])}" aria-label="${p.so ? 'Shown off' : 'Recent play'}: ${esc(c.name)} by ${esc(G.names[p.pi])}">${S.art && c.img ? img(c, 120) : `<span>${esc(c.name)}</span>`}</button>`; }).join('');
  return `<div class="turnbar${mine ? ' mine' : ''}" style="--sc:${seatColor(G, t, me)}"><span class="tbdot" aria-hidden="true"></span><span class="tbt">${who}</span>${wait}${clock}<span class="tbr">${recent ? `<button class="tbl" data-act="plays">Plays</button>${recent}` : ''}<button class="tbl" data-act="lrnsheet" title="How to play">Rules</button></span></div>`;
}
/* a card someone else plays is shown large for a moment */
function playReveals() {
  const G = S.G, me = humanSeat(), plays = G.plays || [];
  const lastId = plays.length ? plays[plays.length - 1].id : 0;
  if (!S.playSeen || S.playSeen.gid !== G.gid) { S.playSeen = { gid: G.gid, id: lastId }; return; }
  const viewer = (S.net && S.net.role === 'spec') || (S.mode === 'watch' && !S.net);
  const fresh = plays.filter(p => p.id > S.playSeen.id && (viewer || p.pi !== me));
  S.playSeen.id = Math.max(S.playSeen.id, lastId);
  if (!fresh.length || S.cover) return;
  showPlay(fresh[fresh.length - 1], fresh.length);
}
/* cards another player reveals (Trifarian Captain's pick, "reveal the top card", a revealed hand) are shown large too */
function cardReveals() {
  const G = S.G, me = humanSeat(), revs = G.revs || [];
  const lastId = revs.length ? revs[revs.length - 1].id : 0;
  if (!S.revSeen || S.revSeen.gid !== G.gid) { S.revSeen = { gid: G.gid, id: lastId }; return; }
  const viewer = (S.net && S.net.role === 'spec') || (S.mode === 'watch' && !S.net);
  const fresh = revs.filter(r => r.id > S.revSeen.id && (viewer || r.pi !== me || r.showToRevealer));
  S.revSeen.id = Math.max(S.revSeen.id, lastId);
  if (!fresh.length || S.cover) return;
  const r = fresh[fresh.length - 1];
  if (document.querySelector('.playrev:not(.cardrev)')) setTimeout(() => showReveal(r, fresh.length), 2300); else showReveal(r, fresh.length);
}
function showReveal(r, n) {
  const G = S.G; if (!G || !r) return;
  const cs = r.cs.map(card).filter(Boolean); if (!cs.length) return;
  document.querySelectorAll('.cardrev').forEach(x => x.remove());
  const side = S.revpos === 'side', many = cs.length > 1;
  const el = document.createElement('div'); el.className = 'playrev cardrev' + (side ? ' side' : '') + (many ? ' many' : ''); el.setAttribute('role', 'status');
  if (side) { const bar = document.querySelector('.bar'); el.style.setProperty('--rb', ((bar ? bar.offsetHeight : 0) + 10) + 'px'); }
  el.style.setProperty('--sc', seatColor(G, r.pi, humanSeat())); el.style.setProperty('--rn', Math.min(cs.length, 5));
  const you = G.names[r.pi] === 'You';
  el.innerHTML = `<div class="prh">${esc(G.names[r.pi])} ${you ? 'reveal' : 'reveals'}${r.why ? ` <small>with ${esc(r.why)}</small>` : ''}${n > 1 ? ` <small>+${n - 1} more in the log</small>` : ''}</div><div class="revrow">${cs.slice(0, 5).map(c => `<div class="revc">${bigCardHtml(c)}</div>`).join('')}</div>${cs.length > 5 ? `<div class="prh"><small>and ${cs.length - 5} more</small></div>` : ''}`;
  el.addEventListener('click', () => el.remove());
  document.body.appendChild(el);
  const ms = (side ? 3600 : RM() ? 3000 : 2800) + (many ? 900 : 0);
  if (!RM()) { if (!side) revealHalo(el.getBoundingClientRect(), domCol(cs[0])); el.animate(side ? [{ opacity: 0, transform: 'translateX(40px)' }, { opacity: 1, transform: 'none', offset: 0.08 }, { opacity: 1, transform: 'none', offset: 0.9 }, { opacity: 0, transform: 'translateX(20px)' }] : [{ opacity: 0, transform: 'translate(-50%,-46%) scale(.86)' }, { opacity: 1, transform: 'translate(-50%,-50%) scale(1)', offset: 0.12 }, { opacity: 1, transform: 'translate(-50%,-50%) scale(1)', offset: 0.88 }, { opacity: 0, transform: 'translate(-50%,-52%) scale(.97)' }], { duration: ms, easing: 'ease-out', fill: 'forwards' }); }
  setTimeout(() => el.remove(), ms + 50);
}
function bigCardHtml(c) {
  const cost = ['U', 'S', 'G'].includes(c.type) ? `<span class="en">${c.e}</span>${c.p ? `<span class="rn" style="--d:var(--${c.dom[0] || 'Colorless'})"></span>`.repeat(c.p) : ''}` : '';
  return S.art && c.img ? `<img src="${esc(RB.imgUrl(c, 480))}" data-raw="${esc(RB.imgUrl(c))}" alt="${esc(c.name)}">`
    : `<div class="zt" style="${domStyle(c)}"><div class="zh"><b class="cn">${esc(c.name)}</b>${cost ? `<span class="zc">${cost}</span>` : ''}</div><div class="zl">${esc([({ U: 'Unit', S: 'Spell', G: 'Gear', L: 'Legend', B: 'Battlefield', R: 'Rune' })[c.type], c.sup, c.dom.join(' / ')].filter(Boolean).join(' · '))}</div><div class="rt">${rt(c.text) || '<span class="muted">No text.</span>'}</div>${c.type === 'U' ? `<span class="zm">${c.m}</span>` : ''}</div>`;
}
function showPlay(p, n) {
  const G = S.G, c = card(p.c); if (!c) return;
  document.querySelectorAll('.playrev').forEach(x => x.remove());
  const side = S.revpos === 'side';
  const el = document.createElement('div'); el.className = 'playrev' + (side ? ' side' : ''); el.setAttribute('role', 'status');
  if (side) { const bar = document.querySelector('.bar'); el.style.setProperty('--rb', ((bar ? bar.offsetHeight : 0) + 10) + 'px'); }
  el.style.setProperty('--sc', seatColor(G, p.pi, humanSeat()));
  const you = G.names[p.pi] === 'You', so = p.so !== undefined && card(p.so);
  const verb = so ? `${you ? 'show' : 'shows'} off${p.hand ? ' from hand' : ''} <small>for ${esc(so.name)}</small>` : you ? 'play' : 'plays';
  el.innerHTML = `<div class="prh">${esc(G.names[p.pi])} ${verb}${n > 1 ? ` <small>+${n - 1} more in Plays</small>` : ''}</div>${bigCardHtml(c)}`;
  el.addEventListener('click', () => { el.remove(); openPlays(); });
  document.body.appendChild(el);
  const ms = side ? 3400 : RM() ? 2600 : 2400;
  if (side) { if (!RM()) el.animate([{ opacity: 0, transform: 'translateX(40px)' }, { opacity: 1, transform: 'none', offset: 0.08 }, { opacity: 1, transform: 'none', offset: 0.9 }, { opacity: 0, transform: 'translateX(20px)' }], { duration: ms, easing: 'ease-out', fill: 'forwards' }); setTimeout(() => el.remove(), ms + 50); return; }
  if (!RM()) revealHalo(el.getBoundingClientRect(), domCol(c));
  if (!RM()) el.animate([{ opacity: 0, transform: 'translate(-50%,-46%) scale(.86)' }, { opacity: 1, transform: 'translate(-50%,-50%) scale(1)', offset: 0.12 }, { opacity: 1, transform: 'translate(-50%,-50%) scale(1)', offset: 0.85 }, { opacity: 0, transform: 'translate(-50%,-52%) scale(.97)' }], { duration: ms, easing: 'ease-out', fill: 'forwards' });
  setTimeout(() => el.remove(), ms + 50);
}
/* after you play a card with Empower, offer to pay for it right away */
function empowerPrompt() {
  const G = S.G, me = humanSeat(), uid = S.empAsk; if (!uid || S.sheet) return;
  const o = G.O[uid]; if (!o) { S.empAsk = null; return; }
  if (isGuest() && S.net.pend) return; // wait for the host to confirm the play
  if (!(o.zone === 'base' || o.zone === 'bf' || o.zone === 'legend') || o.emp || G.pend || RB.actor(G) !== me) { if (!G.chain.length && !G.pend) S.empAsk = null; return; }
  S.empAsk = null;
  const c = card(o.c), ids = RB.abilityOptions(G, me, uid).filter(i => !String(i).startsWith('equip') && c.fx.abilities[i] && c.fx.abilities[i].emp);
  if (!ids.length) return;
  S.sheetOpts = ids.map(i => ({ t: 'ability', uid, i }));
  openSheet(`<h2 class="cn">Empower ${esc(c.name.split(',')[0])}?</h2><p class="muted">${esc(c.name)} has Empower. Pay now to turn on its Empowered text, or skip and pay later from the card.</p>
    <div class="rt" style="margin:8px 0">${c.fx.manual.filter(m => /Empowered/.test(m)).map(rt).join('<br>')}</div>
    <div class="opts">${ids.map((i, k) => `<button class="btn ${k ? '' : 'pri'}" data-act="sopt" data-i="${k}">Pay: <span style="font-weight:400">${rt(c.fx.abilities[i].text)}</span></button>`).join('')}<button class="btn" data-act="close">Skip</button></div>`);
}
/* tell the player who asked when their undo request was declined or timed out */
function undoNote() {
  const G = S.G, me = humanSeat(), u = G.unote; if (!u || S.unoteSeen === u.id) return;
  S.unoteSeen = u.id; if (u.by === me || !S.net) toast(u.t, 4000);
}
function voteHtml() {
  const G = S.G, v = G.uv, me = humanSeat(); if (!v || G.win !== null) return '';
  if (S.net && (S.net.role === 'spec' || !v.need.includes(me) || v.yes.includes(me))) return '';
  if (!S.net && !v.need.length) return '';
  const who = S.net ? 'Do you allow it?' : `${esc(v.need.map(q => G.names[q]).join(' and '))}, do you allow it?`;
  return `<div class="vote" role="dialog" aria-label="Undo request"><h3 class="cn">${esc(G.names[v.by])} wants to undo again</h3><p class="muted">That would be ${v.n} undos in a row. ${who} <b id="uvt"></b></p><div class="row" style="justify-content:center"><button class="btn pri" data-act="uvote" data-ok="1">Allow</button><button class="btn" data-act="uvote" data-ok="0">Decline</button></div><p class="muted" style="font-size:12px;margin:8px 0 0">No answer in 30 seconds cancels the undo.</p></div>`;
}
const C_ = o => card(o.c);
function saveScrolls() { const m = {}; document.querySelectorAll('#app [data-lane]').forEach(el => { m[el.dataset.lane] = el.scrollLeft; }); return m; }
function restoreScrolls(m) { document.querySelectorAll('#app [data-lane]').forEach(el => { if (m[el.dataset.lane]) el.scrollLeft = m[el.dataset.lane]; }); }

/* ------------------------------------------------------------ animation: FLIP moves, draws, flips, deaths, casts */
function snapAnim() {
  const m = new Map();
  for (const el of document.querySelectorAll('#app .cd[data-u]')) {
    const r = el.getBoundingClientRect(); if (!r.width) continue;
    m.set(el.dataset.u, { r, back: el.classList.contains('back'), exh: el.classList.contains('exh'), dmg: +(el.dataset.dmg || 0), html: el.outerHTML, mt: el.dataset.m, eqn: +(el.dataset.eqn || 0), zn: el.dataset.zn, fx: el.dataset.fx || '' });
  }
  const piles = {};
  for (const el of document.querySelectorAll('#app [data-pile]')) piles[el.dataset.pile] = el.getBoundingClientRect();
  const runes = new Map(); for (const el of document.querySelectorAll('#app [data-rx]')) runes.set(el.dataset.rx, { r: el.getBoundingClientRect(), x: el.classList.contains('x'), html: el.outerHTML });
  const pools = {}; for (const el of document.querySelectorAll('#app [data-pool]')) pools[el.dataset.pool] = el.textContent;
  return { m, piles, runes, pools, ...(S.prevCounts && S.prevCounts.gid === S.G.gid ? S.prevCounts : { nrunes: S.G.P.map(p => p.runes.length), hands: S.G.P.map(p => p.hand.length), xp: S.G.P.map(p => p.xp || 0) }), chain: (S.G.chain || []).map(c => c.uid), gid: S.prevCounts ? S.prevCounts.gid : null }; // the game the screen is showing, which a new game's first frame isn't
}
function center(r) { return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }
function ghost(b, to, opts) {
  const g = document.createElement('div');
  g.className = 'ghost'; g.innerHTML = b.html;
  Object.assign(g.style, { left: b.r.left + 'px', top: b.r.top + 'px', width: b.r.width + 'px', height: b.r.height + 'px' });
  const inner = g.firstElementChild; if (inner) { inner.style.width = '100%'; inner.style.height = '100%'; inner.style.transform = 'none'; inner.removeAttribute('data-u'); }
  document.body.appendChild(g);
  const a = center(b.r), t = to ? center(to) : { x: a.x, y: a.y - 30 };
  const frames = opts && opts.cast
    ? [{ translate: '0 0', scale: '1', opacity: 1 }, { translate: `${innerWidth / 2 - a.x}px ${innerHeight * 0.42 - a.y}px`, scale: '1.9', opacity: 1, offset: 0.45 }, { translate: `${innerWidth / 2 - a.x}px ${innerHeight * 0.42 - a.y}px`, scale: '1.9', opacity: 1, offset: 0.8 }, { translate: `${t.x - a.x}px ${t.y - a.y}px`, scale: '0.3', opacity: 0 }]
    : [{ translate: '0 0', scale: '1', opacity: 1, filter: 'none' }, { translate: `${(t.x - a.x) * 0.15}px ${(t.y - a.y) * 0.15 - 14}px`, scale: '1.05', opacity: 1, filter: opts && opts.die ? 'grayscale(1) brightness(.6)' : 'none', offset: 0.25 }, { translate: `${t.x - a.x}px ${t.y - a.y}px`, scale: '0.45', opacity: 0, filter: opts && opts.die ? 'grayscale(1) brightness(.4)' : 'none' }];
  if (opts && opts.draw) { frames.length = 0; frames.push({ translate: '0 0', scale: '1', opacity: 0.9 }, { translate: `${(t.x - a.x) / 2}px ${(t.y - a.y) / 2 - 16}px`, scale: '1.05', opacity: 1, offset: 0.5 }, { translate: `${t.x - a.x}px ${t.y - a.y}px`, scale: '.4', opacity: 0 }); }
  g.animate(frames, { duration: opts && opts.cast ? 1300 : 620, delay: (opts && opts.delay) || 0, easing: EASE, fill: 'both' }).onfinish = () => g.remove();
}
// engine moments (Elder Dragon's arrival, his burns) that this screen hasn't shown yet
function freshVfx(G) {
  const seen = S.vfxSeen, fresh = seen && seen.gid === G.gid ? (G.vfx || []).filter(e => e.id > seen.id) : [];
  S.vfxSeen = { gid: G.gid, id: G.vfxN || 0 };
  return S.view === 'game' && !S.cover ? fresh : [];
}
function playVfx(list, before) {
  for (const e of list) if (e.k === 'elder') { try { elderIntro(e, before); } catch (er) { console.warn(er); } }
  for (const e of list) if (e.k === 'dragon') { try { dragonIntro(e); } catch (er) { console.warn(er); } }
  const busy = S.elderHide ? S.elderHide.until - Date.now() : 0; let k = 0;
  // Guardian Angel, Zhonya's, Highlander: the unit is saved and recalled; Counter Strike: damage prevented
  for (const e of list) if ((e.k === 'save' || e.k === 'shield') && S.anim !== false && !RM()) { setTimeout(() => { const el = document.querySelector(`#app .cd[data-u="${e.uid}"]`); if (el) { const r = el.getBoundingClientRect(); if (r.width) pSigil(mid(r), e.k === 'save' ? '#ffe7a3' : '#a8dcff', Math.max(30, r.width * .55), { ms: 1100 }); } }, 380); }
  for (const e of list) if (e.k === 'spell') { try { spellFx(e, before); } catch (er) { console.warn(er); } }
  for (const e of list) if (e.k === 'strike') { try { spellFx(Object.assign({}, e, { op: 'split' }), before, { style: 'blink', src: spRect(e.from, before), noCast: true }); } catch (er) { console.warn(er); } }
  for (const e of list) if (e.k === 'burn') { try { burnFx(e, before, busy + 200 + k++ * 170); } catch (er) { console.warn(er); } }
  for (const e of list) if (e.k === 'showoff' && !RM()) { const pile = e.hand && document.querySelector(`[data-pile="hand${e.by}"]`); if (pile) { const r = pile.getBoundingClientRect(); pSigil(mid(r), '#ffd76a', 40, { ms: 800 }); pMotes(r, '#ffd76a', 10, -1); } }
  for (const e of list) if (e.k === 'showoff' && !e.hand && S.anim !== false && !RM()) { const sr = document.querySelector(`[data-u="${e.uid}"]`); if (sr) { const r = sr.getBoundingClientRect(); pColumn(r, '#ffd76a', { n: 16, h: 1.4 }); pSparks(mid(r), '#ffd76a', 14, { speed: 5, g: 0 }); } const el = document.querySelector(`#board [data-u="${e.uid}"]`) || document.querySelector(`[data-u="${e.uid}"]`); if (el) el.animate([{ boxShadow: '0 0 0 0 rgba(255,215,110,0)', transform: 'scale(1)' }, { boxShadow: '0 0 0 4px rgba(255,215,110,.95), 0 0 30px rgba(255,215,110,.8)', transform: 'scale(1.08)', offset: .35 }, { boxShadow: '0 0 0 0 rgba(255,215,110,0)', transform: 'scale(1)' }], { duration: 1100, easing: 'ease-out' }); }
}
function runAnim(before, skip, replayDeaths = new Set()) {
  const G = S.G, me = S.me;
  const now = new Map();
  for (const el of document.querySelectorAll('#app .cd[data-u]')) now.set(el.dataset.u, el);
  const piles = {}; for (const el of document.querySelectorAll('#app [data-pile]')) piles[el.dataset.pile] = el.getBoundingClientRect();
  let count = 0;
  for (const [u, el] of now) {
    if (count > 60) break;
    const unit = G.O[u];
    if (unit?.zone === 'bf' && C_(unit)?.fx.addBf &&
        (el.classList.contains('baron-burrowing') || (S.bfSeen?.gid === G.gid && unit.bf >= S.bfSeen.n))) continue;
    const b = before.m.get(u), r = el.getBoundingClientRect(); if (!r.width) continue;
    const isBack = el.classList.contains('back');
    if (b) {
      const dx = b.r.left - r.left, dy = b.r.top - r.top, s = b.r.width / r.width;
      if (Math.abs(dx) > 2 || Math.abs(dy) > 2 || Math.abs(s - 1) > 0.04) {
        count++; const far = Math.hypot(dx, dy) > 70, zn = el.dataset.zn, played = b.zn === 'hand' && (zn === 'base' || zn === 'bf');
        // long moves lift off the table and land; short shuffles (a neighbour leaving) just slide
        el.animate(far ? [{ translate: `${dx}px ${dy}px`, scale: `${s}`, zIndex: 5 }, { translate: `${dx * 0.45}px ${dy * 0.45 - 18}px`, scale: `${(s + 1) / 2 * 1.08}`, filter: 'drop-shadow(0 14px 14px rgba(0,0,0,.45))', zIndex: 5, offset: 0.5 }, { translate: '0 0', scale: '1', zIndex: 5 }]
          : [{ translate: `${dx}px ${dy}px`, scale: `${s}` }, { translate: '0 0', scale: '1' }], { duration: far ? 520 : 360, easing: EASE });
        if (played || (far && (zn === 'bf' || zn === 'base') && (b.zn === 'bf' || b.zn === 'base'))) { const rr = r, cc = G.O[u] && card(G.O[u].c), big = played && cc && cc.e >= 6; setTimeout(() => { if (!RM() && !(S.elderHide && S.elderHide.uid === String(u))) { if (played) { const at = el.isConnected ? el.getBoundingClientRect() : rr; if (SCENES.ok() && cc.type !== 'S') SCENES.powered(SCENES.rank(cc), () => SCENES.arrive(at, (cc.dom || [])[0], 1, cc.name)); else pImpact(at, domCol(cc), big ? 1.5 : 1); if (big) pShake(5); } else pImpact(el.isConnected ? el.getBoundingClientRect() : rr, '#dfeeea', .55); if (el.isConnected) el.animate([{ scale: '1' }, { scale: big ? '1.1' : '1.05' }, { scale: '1' }], { duration: 240, easing: 'ease-out' }); } }, far ? 470 : 330); }
      }
      if (b.back && !isBack) { count++; const cc = G.O[u] && card(G.O[u].c); setTimeout(() => { if (el.isConnected) pSparks(mid(el.getBoundingClientRect()), domCol(cc), 12, { speed: 5, g: 0 }); }, 330); el.animate([{ transform: 'perspective(600px) rotateY(90deg)' }, { transform: 'perspective(600px) rotateY(0)' }], { duration: 420, easing: EASE, delay: 120, fill: 'backwards' }); }
      const ex = el.classList.contains('exh');
      if (b.exh !== ex) el.animate([{ transform: b.exh ? 'rotate(8deg) scale(.95)' : 'none' }, { transform: ex ? 'rotate(8deg) scale(.95)' : 'none' }], { duration: 320, easing: EASE });
      const d = +(el.dataset.dmg || 0);
      if (b.mt !== undefined && b.mt !== '' && el.dataset.m !== '' && b.zn === el.dataset.zn && (b.zn === 'base' || b.zn === 'bf')) {
        const dm = +el.dataset.m - +b.mt;
        if (dm) { const mt = el.querySelector('.mt'); if (mt) mt.animate([{ scale: '1' }, { scale: '1.7', filter: `drop-shadow(0 0 8px ${dm > 0 ? '#5fd38a' : '#b07cff'})` }, { scale: '1' }], { duration: 520, easing: EASE }); burst(r, dm > 0 ? '#5fd38a' : '#b07cff', (dm > 0 ? '+' : '−') + Math.abs(dm) + ' might'); pMotes(r, dm > 0 ? '#5fd38a' : '#b07cff', 12, dm > 0 ? -1 : 1, { ch: dm > 0 ? '▲' : '▼' }); }
      }
      const eqn = +(el.dataset.eqn || 0);
      if (eqn > b.eqn) { el.animate([{ filter: 'none' }, { filter: 'brightness(1.5) drop-shadow(0 0 14px #e8c35a)' }, { filter: 'none' }], { duration: 600, easing: 'ease-out' }); ring(r, '#e8c35a', 1.1); burst(r, '#e8c35a', 'Equipped'); pSparks(mid(r), '#ffd76a', 16, { speed: 6, g: .05, white: .4 }); pMotes(r, '#ffd76a', 8, -1, { ch: '✦' }); }
      const fx = el.dataset.fx || '';
      if (fx.includes('s') && !b.fx.includes('s')) { el.animate([{ rotate: '0deg' }, { rotate: '-3deg' }, { rotate: '3deg' }, { rotate: '0deg' }], { duration: 360 }); burst(r, '#8fb7ff', 'Stunned'); pStun(r); }
      if (fx.includes('b') && !b.fx.includes('b')) { ring(r, '#5fd38a', 1); burst(r, '#5fd38a', 'Buff'); pMotes(r, '#5fd38a', 14, -1, { ch: '+' }); }
      if (fx.includes('e') && !b.fx.includes('e')) { ring(r, '#e8c35a', 1.2); burst(r, '#e8c35a', 'Empowered'); if (SCENES.ok()) SCENES.powered(SCENES.rank(C_(G.O[u])), () => SCENES.power(r, 'gold', 1.1)); else pColumn(r, '#ffcf4a', { n: 22 }); }
      if (d > b.dmg) { count++; el.animate([{ rotate: '0deg', filter: 'none' }, { rotate: '-5deg', filter: 'brightness(1.6) drop-shadow(0 0 12px #e0483e)' }, { rotate: '4deg' }, { rotate: '-2deg' }, { rotate: '0deg', filter: 'none' }], { duration: 480, easing: 'ease-out' }); burst(r, 'var(--warn)', '-' + (d - b.dmg)); if (SCENES.ok()) SCENES.powered(SCENES.might(d - b.dmg + 1), () => SCENES.wound(r, d - b.dmg)); else pSlash(r, '#ff4a3a', d - b.dmg >= 3 ? 9 : 6); if (d - b.dmg >= 4) pShake(3); }
    } else {
      const o = G.O[u]; if (!o) continue;
      count++;
      let src = null, flip = false;
      if (o.zone === 'hand' && o.own === me) src = before.piles['deck' + o.own];
      else if (o.own !== me && (o.zone === 'base' || o.zone === 'bf') && !o.tok) { src = before.piles['hand' + o.own]; flip = !isBack; }
      else if (o.zone === 'base' || o.zone === 'bf') src = null;
      if (src) {
        const a = center(src), t = center(r);
        el.animate([{ translate: `${a.x - t.x}px ${a.y - t.y}px`, scale: '.55', opacity: 0.2 }, { translate: '0 0', scale: '1', opacity: 1 }], { duration: 560, easing: EASE, delay: Math.min(count, 6) * 40, fill: 'backwards' });
        if (flip || (o.zone === 'hand' && o.own === me)) el.animate([{ transform: 'perspective(600px) rotateY(180deg)', filter: 'brightness(.4)' }, { transform: 'perspective(600px) rotateY(0)', filter: 'none' }], { duration: 560, easing: EASE, delay: Math.min(count, 6) * 40, fill: 'backwards' });
      } else {
        el.animate([{ scale: '.4', opacity: 0, filter: 'brightness(2.2)' }, { scale: '1.08', opacity: 1, offset: 0.7 }, { scale: '1', filter: 'none' }], { duration: 420, easing: EASE });
        if (o.tok) { burst(r, '#7fe0d0', 'Token'); if (SCENES.ok()) SCENES.powered(SCENES.rank(C_(o)), () => SCENES.gate({ x: mid(r).x, y: r.bottom - r.height * .1 }, Math.max(90, r.width * 1.9), SCENES.skin((C_(o).dom || [])[0] || 'Colorless', C_(o).name), 780)); else pPortal(r, '#7fe0d0'); }
        else if (S.elderHide && S.elderHide.uid === String(u)) { /* a dragon makes its own landing */ }
        else if (o.zone === 'base' || o.zone === 'bf') { if (SCENES.ok()) SCENES.powered(SCENES.rank(C_(o)), () => SCENES.arrive(r, (C_(o).dom || [])[0], 1, C_(o).name)); else pImpact(r, domCol(C_(o)), .8); }
      }
    }
  }
  // cards that left the board or hand
  const newChain = (G.chain || []).map(c => c.uid).filter(u => !before.chain.includes(u));
  for (const [u, b] of before.m) {
    if (now.has(u) || (skip && skip.has(u))) continue;
    const o = G.O[u];
    if (!o) { ghost(b, null, { die: true }); continue; }
    if (o.zone === 'chain' || o.zone === 'resolving' || (o.zone === 'trash' && C_(o).type === 'S' && b && !before.chain.includes(u) && newChain.length === 0 && o.own === me)) { ghost(b, piles['trash' + o.own], { cast: true }); if (!RM() && !document.querySelector('.playrev, .reveal')) { const cc = C_(o), at = { x: innerWidth / 2, y: innerHeight * 0.42 }, sz = Math.min(150, innerWidth * .28); if (SCENES.ok()) SCENES.powered(SCENES.rank(cc), () => SCENES.ring(at, sz * 2.3, 1050, SCENES.skin((cc.dom || [])[0] || 'Colorless', cc.name), { delay: 260 })); else pSigil(at, domCol(cc), sz, { delay: 260, ms: 950 }); pSparks(at, domCol(cc), 26, { speed: 9, g: .05, delay: 1000, white: .4 }); } continue; }
    if (o.zone === 'trash') { const dies = C_(o).type === 'U' && (b.zn === 'base' || b.zn === 'bf'); if (dies) { if (SCENES.ok()) SCENES.powered(SCENES.rank(C_(o)), () => SCENES.death(b.r, (C_(o).dom || [])[0] || 'Colorless', C_(o).name)); else pShatter(b.r, domCol(C_(o))); if (M3DX.mod && !replayDeaths.has(String(u))) M3DX.mod.die(u, b.r); } ghost(b, piles['trash' + o.own], { die: C_(o).type === 'U' }); }
    else if (o.zone === 'deck') ghost(b, piles['deck' + o.own]);
    else if (o.zone === 'hand') ghost(b, piles['hand' + o.own]);
  }
  // runes: channel (a new rune drops in from the rune deck), exhaust and ready (a quick turn and glow), recycle (back to the rune deck)
  G.P.forEach((p, pi) => {
    const was = before.nrunes[pi] || 0, nr = p.runes.length;
    if (nr < was) { // recycled: the rightmost runes fly back to the rune deck
      const olds = [...before.runes].filter(([k]) => k.startsWith(pi + ':')).map(([, v]) => v).slice(-(was - nr));
      olds.forEach((v, k) => ghost({ r: v.r, html: v.html }, piles['rdeck' + pi], { delay: k * 60 }));
    }
    for (const el of document.querySelectorAll(`#app [data-rx^="${pi}:"]`)) {
      const b = before.runes.get(el.dataset.rx), x = el.classList.contains('x');
      if (!b && nr > was) { const src = piles['rdeck' + pi], r = el.getBoundingClientRect(), a = src ? center(src) : null, t = center(r);
        el.animate([{ translate: a ? `${a.x - t.x}px ${a.y - t.y}px` : '0 -20px', scale: '.3', opacity: 0 }, { translate: '0 0', scale: '1.35', opacity: 1, offset: 0.75 }, { translate: '0 0', scale: '1' }], { duration: 520, easing: EASE, fill: 'backwards' }); const rc = runeCol(el); if (a) pFly(a, t, rc, { ms: 400, size: 3.5, lift: 30 }); setTimeout(() => pSparks(t, rc, 9, { speed: 4, g: 0 }), 400); }
      else if (b && nr === was && b.x !== x) { runeTap(el, x); el.animate(x ? [{ scale: '1.3', filter: 'brightness(1.8)' }, { scale: '1', filter: 'none' }] : [{ scale: '.7', filter: 'brightness(2.2)' }, { scale: '1.2' }, { scale: '1', filter: 'none' }], { duration: 340, easing: EASE }); }
    }
    // other players' draws: card backs slide from their deck to their hand
    const dh = p.hand.length - (before.hands[pi] || 0);
    if (dh > 0 && pi !== me && piles['deck' + pi] && piles['hand' + pi]) for (let k = 0; k < Math.min(dh, 3); k++) ghost({ r: piles['deck' + pi], html: '<span class="cd back"></span>' }, piles['hand' + pi], { delay: k * 90, draw: true });
    const pe = document.querySelector(`#app [data-pool="${pi}"]`);
    if (pe && before.pools[pi] !== undefined && before.pools[pi] !== pe.textContent && pe.firstElementChild) pSparks(mid(pe.getBoundingClientRect()), '#7fe8dc', 8, { speed: 3.5, g: 0 });
    if (pe && before.pools[pi] !== undefined && before.pools[pi] !== pe.textContent && pe.firstElementChild) pe.firstElementChild.animate([{ scale: '1', filter: 'none' }, { scale: '1.12', filter: 'brightness(1.5) drop-shadow(0 0 8px var(--acc))' }, { scale: '1', filter: 'none' }], { duration: 420, easing: EASE });
    const xe = document.querySelector(`#app [data-xp="${pi}"]`);
    if (xe && (p.xp || 0) > (before.xp[pi] || 0)) { xe.animate([{ scale: '1' }, { scale: '1.35', color: '#e8c35a' }, { scale: '1' }], { duration: 520, easing: EASE }); burst(xe.getBoundingClientRect(), '#e8c35a', '+' + ((p.xp || 0) - (before.xp[pi] || 0)) + ' XP'); pMotes(xe.getBoundingClientRect(), '#ffd76a', 10, -1); }
  });
  // (cards other players play are shown by playReveals, for every card type)
}
/* an expanding ring where something lands, appears or dies */
function ring(r, color, size) {
  if (RM() || !r) return; if (SCENES.ok()) { SCENES.ripple(r, color, size); return; }
  const e = document.createElement('div'); e.className = 'ring'; e.style.setProperty('--rc', color);
  const d = Math.max(r.width, r.height) * (size || 1);
  Object.assign(e.style, { left: (r.left + r.width / 2 - d / 2) + 'px', top: (r.top + r.height / 2 - d / 2) + 'px', width: d + 'px', height: d + 'px' });
  document.body.appendChild(e);
  e.animate([{ scale: '.35', opacity: 0.95 }, { scale: '1.05', opacity: 0 }], { duration: 560, easing: 'cubic-bezier(.15,.7,.4,1)', fill: 'forwards' }).onfinish = () => e.remove();
}
function reveal(o) {
  const c = card(o.c); if (!c) return;
  const g = document.createElement('div'); g.className = 'reveal';
  g.innerHTML = S.art && c.img ? `<img src="${esc(RB.imgUrl(c, 400))}" alt="">` : `<div class="zt" style="${domStyle(c)}"><b class="cn">${esc(c.name)}</b><div class="rt">${rt(c.text)}</div></div>`;
  document.body.appendChild(g);
  g.animate([{ opacity: 0, transform: 'translate(-50%,-50%) perspective(800px) rotateY(90deg) scale(.7)' }, { opacity: 1, transform: 'translate(-50%,-50%) perspective(800px) rotateY(0) scale(1)', offset: 0.25 }, { opacity: 1, transform: 'translate(-50%,-50%) scale(1)', offset: 0.8 }, { opacity: 0, transform: 'translate(-50%,-60%) scale(.9)' }], { duration: 1700, easing: EASE, fill: 'forwards' }).onfinish = () => g.remove();
}
/* ------------------------------------------------------------ battlefield terrain
   Frame the card's illustration with a playing surface and effects in its own colors.
   The procedural floor remains underneath for image-free play and failed loads. */
const TERR = { pal: store.get('bfpal3', {}), tried: {}, svg: {} };
const TERR_THEMES = [
  [/^Baron Pit$/i, { g: '#2d193d', f: '#160e24', p: '#9b75b8', a: '#c977ff', k: 'dark' }],
  [/treasure|hoard/i, { g: '#b98f2c', f: '#6e4f12', p: '#f4d983', a: '#ffd23f', k: 'sand', gold: true }], // Treasure Hoard: a floor of gold
  [/sand|dune|desert|dais|shurima|tomb|emperor/i, { g: '#b08a52', f: '#7a6a3a', p: '#d9c08a', a: '#f2c94c', k: 'sand' }],
  [/frozen|frost|ice|snow|freljord|peak|targon|star spring/i, { g: '#7f98a8', f: '#4d6a7a', p: '#dfe9ee', a: '#9fe3ff', k: 'snow' }],
  [/bay|sunken|vortex|spring|harbor|harbour|ripper|water|sea|coral/i, { g: '#3f6a5e', f: '#2b4f45', p: '#a9b7a0', a: '#5fc6e0', k: 'water' }],
  [/shadow|black|void|rose|vile|risen|blood|altar|dusk|candle|veiled/i, { g: '#3a3346', f: '#262033', p: '#8a7f99', a: '#b56cff', k: 'dark' }],
  [/forge|fire|flame|lava|smelt|ornn|piltovan/i, { g: '#5a3a2e', f: '#3a2620', p: '#a08070', a: '#ff7a3a', k: 'lava' }],
  [/garden|tree|grove|papertree|bandle|fluft|hunter|wild|ravenbloom|brush|bloom/i, { g: '#4f7a3e', f: '#2f5a2c', p: '#b9a77a', a: '#9be36a', k: 'grass' }],
  [/plaza|hall|seat|academy|vault|monastery|temple|obelisk|arena|amphitheat|sigil|row|reckoner|durand|fortified/i, { g: '#6f7266', f: '#4a5a44', p: '#c8c2ae', a: '#e8c766', k: 'stone' }],
];
const TERR_DEF = { g: '#557a48', f: '#335a30', p: '#bfae86', a: '#e8d47a', k: 'grass' };
const hexRgb = h => { if (h.length === 4) h = '#' + [...h.slice(1)].map(x => x + x).join(''); return [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)); };
const rgbHex = a => '#' + a.map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
const mixC = (a, b, k) => { const x = hexRgb(a), y = hexRgb(b); return rgbHex(x.map((v, i) => v + (y[i] - v) * k)); };
function terrTheme(c) { const t = TERR_THEMES.find(([re]) => re.test(c.name)); return t ? t[1] : TERR_DEF; }
function bfPalette(c) {
  const th = terrTheme(c), got = TERR.pal[c.i];
  if (th.gold) return th; // a set gold palette instead of colors read from the art
  if (!got && S.art && c.img && !TERR.tried[c.i]) sampleArt(c);
  return got ? { ...got, k: th.k } : th;
}
// read a small copy of the card's art (only the picture, not the text boxes) and pick its ground, dark, light and accent colors
function sampleArt(c) {
  TERR.tried[c.i] = 1;
  const im = new Image(); im.crossOrigin = 'anonymous'; im.decoding = 'async';
  im.onload = () => {
    try {
      const W = 40, H = 28, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
      const x = cv.getContext('2d', { willReadFrequently: true }), iw = im.naturalWidth, ih = im.naturalHeight, port = ih > iw;
      // landscape cards keep their picture in the middle band; portrait ones (stored turned) along the middle columns
      if (port) x.drawImage(im, iw * .25, ih * .1, iw * .5, ih * .8, 0, 0, W, H); else x.drawImage(im, iw * .1, ih * .22, iw * .8, ih * .4, 0, 0, W, H);
      const d = x.getImageData(0, 0, W, H).data, px = [];
      for (let i = 0; i < d.length; i += 4) { const r = d[i], g = d[i + 1], b = d[i + 2], mx = Math.max(r, g, b), mn = Math.min(r, g, b); px.push({ r, g, b, l: (r * .3 + g * .59 + b * .11), s: mx ? (mx - mn) / mx : 0 }); }
      px.sort((a, b) => a.l - b.l);
      const avg = (a, b) => { const s = px.slice(Math.floor(px.length * a), Math.max(Math.floor(px.length * a) + 1, Math.floor(px.length * b))); return rgbHex(['r', 'g', 'b'].map(k => s.reduce((t, p) => t + p[k], 0) / s.length)); };
      const sat = px.filter(p => p.l > 60 && p.l < 235).sort((a, b) => b.s - a.s).slice(0, Math.max(4, px.length / 20 | 0));
      const acc = sat.length ? rgbHex(['r', 'g', 'b'].map(k => sat.reduce((t, p) => t + p[k], 0) / sat.length)) : avg(.8, .95);
      TERR.pal[c.i] = { g: avg(.35, .65), f: avg(.08, .3), p: avg(.75, .92), a: acc };
      store.set('bfpal3', TERR.pal);
      if (S.view === 'game' && S.G && S.G.bfs.some(b => b.c === c.i)) renderGame();
    } catch (e) { /* the art host doesn't allow reading its pixels: keep the theme from the name */ }
  };
  im.onerror = () => {};
  im.src = RB.imgUrl(c, 160);
}
function terrRng(seed) { let s = (seed * 2654435761) >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }
/* The floor is built in layers, all drawn here from simple shapes (no image files):
   - a static floor picture: ground with lit relief, a river, ice or lava pools, a raised round stone arena with ringed
     tiles and a rim, rocks, ruins or crystals, soft shadows and an edge vignette, lit from the top left;
   - moving layers on top: water or lava that shimmers inside its banks, trees and brush that sway, a slow rune ring,
     drifting mist, light shafts and a few themed particles (fireflies, snow, embers, motes, dust, glints, pollen).
   The moving layers only use transform and opacity, keep their place across re-renders, drop to six particles on
   phones and stop when Animations are off. */
const TF = n => n.toFixed(1);
const TERR_W = 480, TERR_H = 300, TERR_CX = 240, TERR_CY = 150;
const terrSvgUrl = s => 'data:image/svg+xml,' + encodeURIComponent(s);
const terrOpen = (extra = '') => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${TERR_W} ${TERR_H}" preserveAspectRatio="xMidYMid slice">${extra}`;
const terrBlur = (id, sd) => `<filter id="${id}" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="${sd}"/></filter>`;
function terrBlob(R, cx, cy, r, n = 9, sq = .82) {
  const pts = []; for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2, rr = r * (.74 + R() * .46); pts.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr * sq]); }
  let d = `M${TF((pts[0][0] + pts[n - 1][0]) / 2)},${TF((pts[0][1] + pts[n - 1][1]) / 2)}`;
  for (let i = 0; i < n; i++) { const p = pts[i], q = pts[(i + 1) % n]; d += ` Q${TF(p[0])},${TF(p[1])} ${TF((p[0] + q[0]) / 2)},${TF((p[1] + q[1]) / 2)}`; }
  return d + 'Z';
}
const terrPolar = (r, a) => [TERR_CX + Math.cos(a) * r, TERR_CY + Math.sin(a) * r];
function terrSector(r0, r1, a0, a1) {
  const p = (r, a) => terrPolar(r, a).map(TF).join(','), lg = a1 - a0 > Math.PI ? 1 : 0;
  return `M${p(r1, a0)} A${TF(r1)},${TF(r1)} 0 ${lg} 1 ${p(r1, a1)} L${p(r0, a1)} A${TF(r0)},${TF(r0)} 0 ${lg} 0 ${p(r0, a0)}Z`;
}
const terrBez = (P, t) => { const u = 1 - t; return [0, 1].map(k => u * u * u * P[0][k] + 3 * u * u * t * P[1][k] + 3 * u * t * t * P[2][k] + t * t * t * P[3][k]); };
// the layout every layer shares, so the shimmer sits on the river and the glow on the cracks
const TERR_GEO = {};
function terrGeo(c) {
  if (TERR_GEO[c.i]) return TERR_GEO[c.i];
  const k = terrTheme(c).k, R = terrRng(c.i * 31 + 7), G = { k };
  G.r = 108 + R() * 10;
  if (k === 'water' || (k === 'snow' && R() < .6)) {
    const left = R() < .5, xs = left ? 62 + R() * 26 : 418 - R() * 26, sw = left ? 1 : -1;
    const P = [[xs + (R() - .5) * 30, -40], [xs + sw * (25 + R() * 30), 90], [xs - sw * (20 + R() * 25), 210], [xs + (R() - .5) * 30, 340]];
    G.river = { P, w: 40 + R() * 12, ice: k === 'snow', d: `M${P[0].map(TF)} C${P[1].map(TF)} ${P[2].map(TF)} ${P[3].map(TF)}` };
    G.river.pts = Array.from({ length: 24 }, (x, i) => terrBez(P, i / 23));
  }
  if (k === 'lava') { const a = R() < .5; G.pools = [[a ? 55 : 425, 55 + R() * 30, 36 + R() * 14], [a ? 430 : 50, 245 - R() * 30, 32 + R() * 16]]; }
  const nearRiver = (x, y, m) => G.river && G.river.pts.some(p => Math.hypot(p[0] - x, p[1] - y) < G.river.w / 2 + m);
  const nearPool = (x, y, m) => G.pools && G.pools.some(p => Math.hypot(p[0] - x, p[1] - y) < p[2] + m);
  const free = (x, y, m) => Math.hypot(x - TERR_CX, y - TERR_CY) > G.r + 14 + m && !nearRiver(x, y, m) && !nearPool(x, y, m);
  // trees overhang the corners (so they frame the arena), brush and rocks fill the sides
  G.trees = []; for (const [x, y] of [[-10, -10], [490, -10], [-10, 310], [490, 310]].sort(() => R() - .5).slice(0, 2 + (R() * 2 | 0))) G.trees.push([x + (R() - .5) * 50, y + (R() - .5) * 40, 46 + R() * 26]);
  const pick = (n, m, tries = 60) => { const out = []; for (let t = 0; t < tries && out.length < n; t++) { const x = 10 + R() * 460, y = 10 + R() * 280; if (free(x, y, m) && out.every(o => Math.hypot(o[0] - x, o[1] - y) > 26)) out.push([x, y]); } return out; };
  G.brush = pick(9, 8); G.rocks = pick(6, 2); G.props = pick(3, 14);
  G.seed = R;
  return (TERR_GEO[c.i] = G);
}
function terrCols(c) {
  const P = bfPalette(c), k = P.k, acc = P.a;
  const g = mixC(P.g, '#1d2a26', .26), gl = mixC(g, P.p, .22), gd = mixC(g, '#0b1210', .34), fo = mixC(P.f, '#0c1a12', .12), fl = mixC(fo, P.a, .24);
  const plat = { sand: mixC(P.p, '#b89a68', .35), snow: mixC('#9fb0bb', P.p, .3), lava: mixC('#3b302d', acc, .06), dark: mixC('#3b3550', P.f, .3) }[k] || mixC(P.p, '#6b6558', .42);
  return { P, k, acc, g, gl, gd, fo, fl, plat, mort: mixC(plat, '#000', .58), rim: mixC(plat, '#000', .28), water: mixC(acc, '#1d5f7a', .45) };
}
// one tree, bush or reed tuft, seen from above, with its shadow
function terrPlant(R, C, kind, x, y, r) {
  let s = `<g filter="url(#sb)" opacity=".5"><circle cx="${TF(x + r * .28)}" cy="${TF(y + r * .34)}" r="${TF(r * .95)}" fill="#000"/></g>`;
  if (kind === 'pine') {
    const star = (rr, rot, col) => { let d = ''; for (let i = 0; i < 18; i++) { const a = rot + i / 18 * Math.PI * 2, q = i % 2 ? rr * .58 : rr; d += (i ? 'L' : 'M') + TF(x + Math.cos(a) * q) + ',' + TF(y + Math.sin(a) * q); } return `<path d="${d}Z" fill="${col}"/>`; };
    s += star(r, 0, '#1b3329') + star(r * .74, .3, '#24443a') + star(r * .46, .1, '#2e5649');
    for (let i = 0; i < 9; i++) { const a = Math.PI * (1 + R() * .9) - .3, q = r * (.3 + R() * .6); s += `<circle cx="${TF(x + Math.cos(a) * q)}" cy="${TF(y + Math.sin(a) * q)}" r="${TF(r * (.07 + R() * .08))}" fill="#eef6fa" opacity=".85"/>`; }
  } else if (kind === 'palm') {
    for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2 + R() * .3, fx = x + Math.cos(a) * r * .48, fy = y + Math.sin(a) * r * .48, deg = a * 180 / Math.PI;
      s += `<ellipse cx="${TF(fx)}" cy="${TF(fy)}" rx="${TF(r * .55)}" ry="${TF(r * .15)}" transform="rotate(${TF(deg)} ${TF(fx)} ${TF(fy)})" fill="${i % 2 ? '#4f6b30' : '#5f7d38'}"/><path d="M${TF(x)},${TF(y)} L${TF(x + Math.cos(a) * r)},${TF(y + Math.sin(a) * r)}" stroke="#8fa458" stroke-width="1.2" opacity=".7"/>`; }
    s += `<circle cx="${TF(x)}" cy="${TF(y)}" r="${TF(r * .13)}" fill="#6b4a2a"/>`;
  } else if (kind === 'reeds') {
    let d = ''; for (let i = 0; i < 9; i++) { const a = -Math.PI / 2 + (R() - .5) * 2.2, q = r * (.6 + R() * .5); d += `M${TF(x)},${TF(y)} L${TF(x + Math.cos(a) * q)},${TF(y + Math.sin(a) * q)}`; }
    s = `<path d="${d}" stroke="${C.fl}" stroke-width="1.6" stroke-linecap="round"/>` + `<path d="${d.replace(/M[^L]+L/g, 'M')}" stroke="#6b4a2a" stroke-width="3.2" stroke-linecap="round" fill="none"/>`;
    s = s.replace(/M([\d.-]+),([\d.-]+)(?=M|")/g, 'M$1,$2h0');
  } else if (kind === 'thorn') {
    for (let j = 0; j < 4; j++) { const bx = x + (R() - .5) * r, by = y + (R() - .5) * r * .7, rr = r * (.35 + R() * .25); let d = ''; for (let i = 0; i < 14; i++) { const a = i / 14 * Math.PI * 2, q = i % 2 ? rr * .45 : rr; d += (i ? 'L' : 'M') + TF(bx + Math.cos(a) * q) + ',' + TF(by + Math.sin(a) * q); } s += `<path d="${d}Z" fill="${j % 2 ? mixC(C.fo, C.acc, .25) : C.fo}"/>`; }
  } else {
    // a round canopy: dark body, mid clumps, lit clumps toward the light, a few bright leaves
    s += `<path d="${terrBlob(R, x, y, r, 11, .95)}" fill="${mixC(C.fo, '#000', .25)}"/>`;
    for (let i = 0; i < 7; i++) { const a = i / 7 * Math.PI * 2, q = r * .5; s += `<path d="${terrBlob(R, x + Math.cos(a) * q, y + Math.sin(a) * q, r * .45, 8, .95)}" fill="${C.fo}"/>`; }
    for (let i = 0; i < 5; i++) { const a = Math.PI * 1.25 + (R() - .5) * 1.6, q = r * (.2 + R() * .45); s += `<path d="${terrBlob(R, x + Math.cos(a) * q, y + Math.sin(a) * q, r * .3, 7, .95)}" fill="${C.fl}" opacity=".9"/>`; }
    let d = ''; for (let i = 0; i < 10; i++) { const a = Math.PI * 1.25 + (R() - .5) * 2, q = r * R() * .7; d += `M${TF(x + Math.cos(a) * q)},${TF(y + Math.sin(a) * q)}h0`; }
    s += `<path d="${d}" stroke="${mixC(C.fl, '#fff', .35)}" stroke-width="3" stroke-linecap="round" opacity=".55"/>`;
  }
  return s;
}
// the static floor picture
function terrFloorSvg(c) {
  if (c.name === 'Baron Pit') return craterSvg(TERR_W, TERR_H, 134, 72).replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" ');
  const G = terrGeo(c), C = terrCols(c), k = C.k, R = terrRng(c.i * 17 + 3), r = G.r, W = TERR_W, H = TERR_H;
  const reliefF = k === 'sand' ? '.008 .05' : k === 'snow' ? '.02' : k === 'lava' || k === 'dark' ? '.05' : '.035';
  let s = terrOpen(`<defs>${terrBlur('sb', 5)}${terrBlur('b2', 2)}${terrBlur('b10', 12)}`
    + `<filter id="rl" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="${reliefF}" numOctaves="4" seed="${c.i % 89}"/><feDiffuseLighting surfaceScale="${k === 'sand' ? 4 : 2.6}" diffuseConstant="1.1" lighting-color="#fff"><feDistantLight azimuth="225" elevation="38"/></feDiffuseLighting><feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  -1 0 0 0 .78"/></filter>`
    + `<filter id="hl" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="${reliefF}" numOctaves="4" seed="${c.i % 89}"/><feDiffuseLighting surfaceScale="${k === 'sand' ? 4 : 2.6}" diffuseConstant="1.1" lighting-color="#fff"><feDistantLight azimuth="225" elevation="38"/></feDiffuseLighting><feColorMatrix values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  1.4 0 0 0 -1.05"/></filter>`
    + `<filter id="gr" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="1.1" numOctaves="1" seed="${c.i % 53}"/><feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 .2 0"/></filter>`
    + `<radialGradient id="vg" cx="50%" cy="50%" r="75%"><stop offset="50%" stop-color="#000" stop-opacity="0"/><stop offset="100%" stop-color="#000" stop-opacity=".7"/></radialGradient>`
    + `<radialGradient id="pl" cx="34%" cy="28%" r="80%"><stop offset="0" stop-color="#fff" stop-opacity=".22"/><stop offset=".45" stop-color="#fff" stop-opacity="0"/><stop offset=".75" stop-color="#000" stop-opacity=".12"/><stop offset="1" stop-color="#000" stop-opacity=".4"/></radialGradient>`
    + `<radialGradient id="lv"><stop offset="0" stop-color="#fff6c0"/><stop offset=".35" stop-color="${mixC(C.acc, '#ffd060', .5)}"/><stop offset=".8" stop-color="${mixC(C.acc, '#b8321a', .4)}"/><stop offset="1" stop-color="#4a1a10"/></radialGradient>`
    + `<clipPath id="pc"><circle cx="${TERR_CX}" cy="${TERR_CY}" r="${TF(r)}"/></clipPath></defs>`);
  // ground: base, broad light and dark patches softened like paint, lit relief
  s += `<rect width="${W}" height="${H}" fill="${C.g}"/><g filter="url(#b10)">`;
  for (let i = 0; i < 14; i++) s += `<path d="${terrBlob(R, R() * W, R() * H, 30 + R() * 60)}" fill="${R() < .5 ? C.gl : C.gd}" opacity="${TF(.35 + R() * .4)}"/>`;
  s += `</g><rect width="${W}" height="${H}" filter="url(#rl)" opacity=".42"/><rect width="${W}" height="${H}" filter="url(#hl)" opacity=".28"/>`;
  // ground details by theme
  const dots = (n, col, w, op, test = () => true) => { let d = ''; for (let i = 0, t = 0; i < n && t < n * 4; t++) { const x = R() * W, y = R() * H; if (Math.hypot(x - TERR_CX, y - TERR_CY) < r - 2 || !test(x, y)) continue; d += `M${TF(x)},${TF(y)}h0`; i++; } return d ? `<path d="${d}" stroke="${col}" stroke-width="${w}" stroke-linecap="round" opacity="${op}"/>` : ''; };
  if (k === 'grass' || k === 'water' || k === 'stone') {
    const n = k === 'stone' ? 90 : 240, cols = [C.gl, mixC(C.gl, C.P.p, .3), C.gd]; const ds = ['', '', ''];
    for (let i = 0, t = 0; i < n && t < n * 3; t++) { const x = R() * W, y = R() * H; if (Math.hypot(x - TERR_CX, y - TERR_CY) < r) continue; const h = 5 + R() * 5, b = (R() - .5) * 4; ds[i % 3] += `M${TF(x)},${TF(y)} q${TF(b * .3)},${TF(-h * .6)} ${TF(b)},${TF(-h)}M${TF(x + 2)},${TF(y)} q${TF(b)},${TF(-h * .5)} ${TF(b + 3)},${TF(-h * .8)}`; i++; }
    ds.forEach((d, i) => { s += `<path d="${d}" stroke="${cols[i]}" stroke-width="1.3" stroke-linecap="round" fill="none" opacity=".75"/>`; });
    s += dots(k === 'stone' ? 8 : 26, C.acc, 3.2, .8) + dots(14, '#f4f0e0', 2.4, .7);
  }
  if (k === 'sand') {
    let dl = '', dd = ''; for (let i = 0; i < 26; i++) { const y = R() * H, x0 = -20 + R() * 200, len = 140 + R() * 220, a = 6 + R() * 8; const d = `M${TF(x0)},${TF(y)} q${TF(len / 4)},${TF(-a)} ${TF(len / 2)},0 t${TF(len / 2)},0`; dl += d; dd += d.replace(/^M([\d.-]+),([\d.-]+)/, (m, x, yy) => `M${x},${TF(+yy + 2.2)}`); }
    s += `<path d="${dd}" stroke="${mixC(C.g, '#000', .3)}" stroke-width="2" fill="none" opacity=".45"/><path d="${dl}" stroke="${mixC(C.gl, '#fff', .25)}" stroke-width="1.6" fill="none" opacity=".55"/>`;
    s += dots(40, mixC(C.g, '#3a2a1a', .4), 2.6, .7);
  }
  if (k === 'snow') {
    for (let i = 0; i < 10; i++) { const x = R() * W, y = R() * H, rr = 18 + R() * 40; s += `<path d="${terrBlob(R, x + 3, y + 4, rr)}" fill="#6d8aa0" opacity=".35" filter="url(#b2)"/><path d="${terrBlob(R, x, y, rr)}" fill="#eef5f9" opacity=".8"/>`; }
    s += dots(50, '#ffffff', 1.8, .9);
  }
  if (k === 'lava' || k === 'dark') {
    // cracked plates: a jittered grid of slabs with dark seams (the glow layer lights the seams)
    s += `<path d="${terrSeams(c)}" stroke="${mixC(C.g, '#000', .6)}" stroke-width="3.2" fill="none" stroke-linejoin="round"/><path d="${terrSeams(c)}" stroke="${C.acc}" stroke-width="1" fill="none" opacity="${k === 'lava' ? .4 : .25}"/>`;
  }
  // water, ice or lava
  if (G.river) {
    const v = G.river, w = v.w, d = v.d;
    if (v.ice) s += `<path d="${d}" stroke="#eef5f9" stroke-width="${TF(w + 18)}" fill="none" opacity=".85"/><path d="${d}" stroke="#7fa8bd" stroke-width="${TF(w + 2)}" fill="none"/><path d="${d}" stroke="#bfe3f0" stroke-width="${TF(w - 4)}" fill="none"/><path d="${d}" stroke="#fff" stroke-width="${TF(w * .3)}" stroke-dasharray="30 18 6 24" fill="none" opacity=".5"/>`;
    else s += `<path d="${d}" stroke="${mixC(C.g, '#000', .5)}" stroke-width="${TF(w + 16)}" fill="none" filter="url(#b2)"/><path d="${d}" stroke="${mixC(C.P.p, C.g, .4)}" stroke-width="${TF(w + 7)}" fill="none"/><path d="${d}" stroke="#fff" stroke-width="${TF(w + 2)}" fill="none" opacity=".35"/><path d="${d}" stroke="${mixC(C.water, '#06141c', .45)}" stroke-width="${TF(w)}" fill="none"/><path d="${d}" stroke="${C.water}" stroke-width="${TF(w * .6)}" fill="none" opacity=".85" filter="url(#b2)"/><path d="${d}" stroke="${mixC(C.water, '#fff', .45)}" stroke-width="${TF(w * .18)}" stroke-dasharray="40 30" fill="none" opacity=".35"/>`;
    if (!v.ice) for (let i = 0; i < 4; i++) { const p = v.pts[3 + (R() * 18 | 0)], x = p[0] + (R() - .5) * w * .5, y = p[1], rr = 4 + R() * 3; s += `<circle cx="${TF(x + 1.5)}" cy="${TF(y + 2)}" r="${TF(rr)}" fill="#000" opacity=".3"/><path d="M${TF(x)},${TF(y)} L${TF(x + rr)},${TF(y - rr * .3)} A${TF(rr)},${TF(rr)} 0 1 1 ${TF(x + rr * .7)},${TF(y + rr * .7)}Z" fill="${mixC(C.fo, '#4a8a3a', .4)}"/>`; }
  }
  if (G.pools) for (const [x, y, rr] of G.pools) { s += `<path d="${terrBlob(R, x, y, rr + 10, 10, .85)}" fill="#1a1110"/><path d="${terrBlob(R, x, y, rr + 4, 10, .85)}" fill="${C.acc}" opacity=".6" filter="url(#b2)"/><path d="${terrBlob(R, x, y, rr, 10, .85)}" fill="url(#lv)"/>`;
    for (let i = 0; i < 3; i++) { const a = R() * 6.28, q = rr * R() * .55; s += `<path d="${terrBlob(R, x + Math.cos(a) * q, y + Math.sin(a) * q * .8, rr * (.12 + R() * .12), 6)}" fill="#2a1712" stroke="${C.acc}" stroke-width="1" stroke-opacity=".7"/>`; } }
  // rocks
  for (const [x, y] of G.rocks) { const rr = 5 + R() * 8, rc = mixC(C.plat, '#4a4a48', .45); s += `<path d="${terrBlob(R, x + 3, y + 4, rr * 1.05, 6)}" fill="#000" opacity=".45" filter="url(#b2)"/><path d="${terrBlob(R, x, y, rr, 6)}" fill="${rc}"/><path d="${terrBlob(R, x - rr * .22, y - rr * .25, rr * .5, 5)}" fill="${mixC(rc, '#fff', .32)}" opacity=".7"/>`; }
  // props: ruined pillars on sand and stone, crystals in the dark, obsidian spikes by lava
  for (const [x, y] of G.props) {
    if (k === 'sand' || k === 'stone') { const rr = 10 + R() * 6, pc = mixC(C.plat, '#fff', .12); s += `<ellipse cx="${TF(x + rr * .5)}" cy="${TF(y + rr * .6)}" rx="${TF(rr * 1.2)}" ry="${TF(rr)}" fill="#000" opacity=".45" filter="url(#sb)"/><circle cx="${TF(x)}" cy="${TF(y)}" r="${TF(rr)}" fill="${mixC(pc, '#000', .25)}"/><circle cx="${TF(x - 1)}" cy="${TF(y - 1.5)}" r="${TF(rr - 2)}" fill="${pc}"/><circle cx="${TF(x - 1)}" cy="${TF(y - 1.5)}" r="${TF(rr - 4)}" fill="none" stroke="${mixC(pc, '#000', .3)}" stroke-dasharray="2 3" stroke-width="1.4"/><path d="M${TF(x - rr * .6)},${TF(y - rr * .1)} l${TF(rr * .4)},${TF(rr * .2)} l${TF(rr * .3)},${TF(-rr * .3)}" stroke="${mixC(pc, '#000', .45)}" fill="none"/>`; }
    if (k === 'dark' || k === 'lava') { const body = k === 'dark' ? mixC(C.acc, '#2a1f3a', .45) : '#1d1517', edge = k === 'dark' ? mixC(C.acc, '#fff', .4) : C.acc;
      s += `<circle cx="${TF(x)}" cy="${TF(y)}" r="16" fill="${C.acc}" opacity="${k === 'dark' ? .35 : .25}" filter="url(#sb)"/>`;
      for (let i = 0; i < 4; i++) { const a = -Math.PI / 2 + (i - 1.5) * .55 + (R() - .5) * .3, L = 12 + R() * 12, wdt = 3.5 + R() * 2.5, tx = x + Math.cos(a) * L, ty = y + Math.sin(a) * L, nx = -Math.sin(a) * wdt, ny = Math.cos(a) * wdt;
        s += `<path d="M${TF(x + nx)},${TF(y + ny)} L${TF(tx)},${TF(ty)} L${TF(x - nx)},${TF(y - ny)}Z" fill="${body}"/><path d="M${TF(x + nx)},${TF(y + ny)} L${TF(tx)},${TF(ty)} L${TF(x)},${TF(y)}Z" fill="${edge}" opacity=".55"/>`; } }
  }
  // Treasure Hoard: heaps of gold coins and gold bars around the arena, loose coins everywhere
  if (C.P.gold) {
    const coin = (x, y, cr) => `<ellipse cx="${TF(x)}" cy="${TF(y + cr * .25)}" rx="${TF(cr)}" ry="${TF(cr * .7)}" fill="#7a5410"/><ellipse cx="${TF(x)}" cy="${TF(y)}" rx="${TF(cr)}" ry="${TF(cr * .7)}" fill="${R() < .5 ? '#f2c13a' : '#ffd95a'}"/><ellipse cx="${TF(x)}" cy="${TF(y)}" rx="${TF(cr * .62)}" ry="${TF(cr * .42)}" fill="none" stroke="#b9861c" stroke-width=".7"/><ellipse cx="${TF(x - cr * .3)}" cy="${TF(y - cr * .25)}" rx="${TF(cr * .32)}" ry="${TF(cr * .16)}" fill="#fff7cf" opacity=".85"/>`;
    const out = (x, y, pad) => Math.hypot(x - TERR_CX, y - TERR_CY) > r + 14 + pad && x > -10 && x < W + 10 && y > -10 && y < H + 10;
    let lo = ''; for (let i = 0, t = 0; i < 70 && t < 400; t++) { const x = R() * W, y = R() * H; if (!out(x, y, 0)) continue; lo += coin(x, y, 2.6 + R() * 1.6); i++; }
    s += `<g opacity=".95">${lo}</g>`;
    for (let i = 0, t = 0; i < 6 && t < 60; t++) { const [x, y] = terrPolar(r + 34 + R() * 90, R() * 6.28), rr = 13 + R() * 12; if (!out(x, y, rr * .6)) continue; i++;
      s += `<ellipse cx="${TF(x + 5)}" cy="${TF(y + 7)}" rx="${TF(rr * 1.25)}" ry="${TF(rr * .8)}" fill="#000" opacity=".45" filter="url(#sb)"/><ellipse cx="${TF(x)}" cy="${TF(y)}" rx="${TF(rr * 1.1)}" ry="${TF(rr * .7)}" fill="#a87a1a"/>`;
      for (let j = 0; j < 22; j++) { const a = R() * 6.28, q = rr * Math.sqrt(R()) * .95; s += coin(x + Math.cos(a) * q, y + Math.sin(a) * q * .62 - (rr - q) * .45, 3 + R() * 1.8); } }
    for (let i = 0, t = 0; i < 3 && t < 40; t++) { const [x, y] = terrPolar(r + 30 + R() * 70, R() * 6.28); if (!out(x, y, 10)) continue; i++; const rot = TF((R() - .5) * 60);
      s += `<g transform="rotate(${rot} ${TF(x)} ${TF(y)})"><rect x="${TF(x - 11)}" y="${TF(y - 3)}" width="24" height="10" rx="1" fill="#000" opacity=".4" filter="url(#b2)"/><path d="M${TF(x - 11)},${TF(y + 5)} L${TF(x + 11)},${TF(y + 5)} L${TF(x + 8)},${TF(y - 4)} L${TF(x - 8)},${TF(y - 4)}Z" fill="#c9951f"/><path d="M${TF(x - 8)},${TF(y - 4)} L${TF(x + 8)},${TF(y - 4)} L${TF(x + 6)},${TF(y - 1)} L${TF(x - 6)},${TF(y - 1)}Z" fill="#ffe27a"/></g>`; }
  }
  // the arena: a raised round stone floor with a drop shadow, ringed tiles, a lit rim and a carved center
  s += `<circle cx="${TF(TERR_CX + 8)}" cy="${TF(TERR_CY + 11)}" r="${TF(r + 12)}" fill="#000" opacity=".55" filter="url(#b10)"/>`;
  s += `<circle cx="${TERR_CX}" cy="${TERR_CY}" r="${TF(r + 11)}" fill="${mixC(C.rim, '#000', .2)}"/>`;
  for (let i = 0, n = 34; i < n; i++) { const a0 = i / n * Math.PI * 2 + .01, a1 = (i + 1) / n * Math.PI * 2 - .012; s += `<path d="${terrSector(r + .5, r + 10, a0, a1)}" fill="${mixC(C.rim, R() < .5 ? '#fff' : '#000', R() * .14)}"/>`; }
  s += `<path d="${terrSector(r + 6, r + 11, Math.PI * .95, Math.PI * 1.65)}" fill="#fff" opacity=".22"/><path d="${terrSector(r + 6, r + 11, Math.PI * -.1, Math.PI * .6)}" fill="#000" opacity=".3"/>`;
  s += `<g clip-path="url(#pc)"><circle cx="${TERR_CX}" cy="${TERR_CY}" r="${TF(r)}" fill="${C.mort}"/>`;
  const rings = [0, .3, .55, .78, 1], segs = [1, 9, 15, 22];
  for (let j = 0; j < 4; j++) { const r0 = rings[j] * r, r1 = rings[j + 1] * r - 1.6, n = segs[j], off = R() * 6.28;
    if (j === 0) { s += `<circle cx="${TERR_CX}" cy="${TERR_CY}" r="${TF(r1)}" fill="${mixC(C.plat, C.acc, .1)}"/>`; continue; }
    for (let i = 0; i < n; i++) { const a0 = off + i / n * Math.PI * 2 + .018, a1 = off + (i + 1) / n * Math.PI * 2 - .018; s += `<path d="${terrSector(r0 + 1.6, r1, a0, a1)}" fill="${mixC(C.plat, R() < .5 ? '#fff' : '#000', R() * .13)}"/>`; } }
  // wear and theme on the arena: moss, sand, snow or glowing cracks; then light and relief
  let cr = ''; for (let i = 0; i < 6; i++) { let a = R() * 6.28, q = r * (.2 + R() * .7), [x, y] = terrPolar(q, a); cr += `M${TF(x)},${TF(y)}`; for (let j = 0; j < 4; j++) { x += (R() - .5) * 22; y += (R() - .5) * 22; cr += ` L${TF(x)},${TF(y)}`; } }
  s += `<path d="${cr}" stroke="${C.mort}" stroke-width="1.4" fill="none" opacity=".8"/>`;
  if (k === 'lava' || k === 'dark') s += `<path d="${cr}" stroke="${C.acc}" stroke-width=".9" fill="none" opacity=".6"/>`;
  const patch = (n, col, op, rr0, rr1) => { let o = ''; for (let i = 0; i < n; i++) { const [x, y] = terrPolar(r * (.55 + R() * .5), R() * 6.28); o += `<path d="${terrBlob(R, x, y, rr0 + R() * rr1)}" fill="${col}" opacity="${op}"/>`; } return `<g filter="url(#b2)">${o}</g>`; };
  if (k === 'grass' || k === 'water' || k === 'stone') s += patch(5, C.fo, .45, 10, 18);
  if (k === 'sand') s += patch(4, C.P.p, .4, 16, 22);
  if (k === 'snow') s += patch(7, '#f1f7fa', .75, 12, 22);
  s += `<rect width="${W}" height="${H}" filter="url(#rl)" opacity=".3"/><circle cx="${TERR_CX}" cy="${TERR_CY}" r="${TF(r)}" fill="url(#pl)"/>`;
  s += `<path d="${terrSector(r - 9, r, Math.PI * .9, Math.PI * 1.7)}" fill="#000" opacity=".28" filter="url(#b2)"/></g>`;
  // Treasure Hoard: the arena is inlaid with gold rings
  if (C.P.gold) for (const q of [.3, .55, .78, 1]) s += `<circle cx="${TERR_CX}" cy="${TERR_CY}" r="${TF(q * r - .8)}" fill="none" stroke="#ffd23f" stroke-width="${q === 1 ? 2.6 : 1.4}" opacity=".7"/>`;
  // carved center: an engraved ring with eight marks
  s += `<circle cx="${TERR_CX}" cy="${TERR_CY}" r="${TF(r * .22)}" fill="none" stroke="${mixC(C.acc, C.plat, .45)}" stroke-width="1.6" opacity=".65"/>`;
  for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2, [x0, y0] = terrPolar(r * .14, a), [x1, y1] = terrPolar(r * .26, a); s += `<path d="M${TF(x0)},${TF(y0)} L${TF(x1)},${TF(y1)}" stroke="${C.mort}" stroke-width="1.6" opacity=".7"/>`; }
  // grain, then a vignette so the edges fall away
  s += `<rect width="${W}" height="${H}" filter="url(#gr)"/><rect width="${W}" height="${H}" fill="url(#vg)"/><rect x="1" y="1" width="${W - 2}" height="${H - 2}" fill="none" stroke="#000" stroke-width="10" opacity=".35" filter="url(#b2)"/></svg>`;
  return s;
}
// the slab seams for lava and dark floors (drawn on the floor and again, glowing, on top)
const TERR_SEAM = {};
function terrSeams(c) {
  if (TERR_SEAM[c.i]) return TERR_SEAM[c.i];
  const R = terrRng(c.i * 7 + 11), cols = 11, rows = 7, pts = [];
  for (let y = 0; y <= rows; y++) { pts.push([]); for (let x = 0; x <= cols; x++) pts[y].push([x / cols * TERR_W + (x && x < cols ? (R() - .5) * 30 : 0), y / rows * TERR_H + (y && y < rows ? (R() - .5) * 30 : 0)]); }
  let d = ''; for (let y = 0; y <= rows; y++) for (let x = 0; x <= cols; x++) { const p = pts[y][x];
    if (x < cols && R() < .8) d += `M${TF(p[0])},${TF(p[1])} L${TF(pts[y][x + 1][0])},${TF(pts[y][x + 1][1])}`;
    if (y < rows && R() < .8) d += `M${TF(p[0])},${TF(p[1])} L${TF(pts[y + 1][x][0])},${TF(pts[y + 1][x][1])}`; }
  return (TERR_SEAM[c.i] = d);
}
// trees, brush and reeds: their own layer so they can sway
function terrBrushSvg(c) {
  const G = terrGeo(c), C = terrCols(c), k = C.k, R = terrRng(c.i * 13 + 5);
  if (k === 'lava') return '';
  const tree = { snow: 'pine', sand: 'palm', dark: 'thorn' }[k] || 'tree', bush = { dark: 'thorn', snow: 'pine' }[k] || 'tree';
  let s = terrOpen(`<defs>${terrBlur('sb', 6)}</defs>`);
  for (const [x, y] of G.brush.slice(0, k === 'sand' ? 3 : k === 'snow' ? 5 : 9)) s += terrPlant(R, C, bush, x, y, 9 + R() * 8);
  if (G.river && !G.river.ice) for (let i = 0; i < 5; i++) { const p = G.river.pts[2 + (R() * 20 | 0)], sd = R() < .5 ? -1 : 1; s += terrPlant(R, C, 'reeds', p[0] + sd * (G.river.w / 2 + 5), p[1], 12); }
  for (const [x, y, r] of G.trees) s += terrPlant(R, C, tree, x, y, k === 'dark' ? r * .7 : r);
  return s + '</svg>';
}
// where the water or lava is, as a white shape, so the shimmer stays inside its banks
function terrLiquidMask(c) {
  const G = terrGeo(c), R = terrRng(c.i * 17 + 3);
  if (G.river && !G.river.ice) return terrOpen() + `<path d="${G.river.d}" stroke="#fff" stroke-width="${TF(G.river.w - 4)}" fill="none"/></svg>`;
  if (G.pools) return terrOpen() + G.pools.map(([x, y, r]) => `<circle cx="${TF(x)}" cy="${TF(y)}" r="${TF(r * .9)}" fill="#fff"/>`).join('') + '</svg>';
  return '';
}
const TERR_CAUSTIC = {};
function terrCaustic(col) {
  return TERR_CAUSTIC[col] || (TERR_CAUSTIC[col] = terrSvgUrl(`<svg xmlns="http://www.w3.org/2000/svg" width="160" height="160" viewBox="0 0 160 160"><filter id="c" x="0" y="0" width="100%" height="100%"><feTurbulence type="turbulence" baseFrequency=".05" numOctaves="1" seed="4" stitchTiles="stitch"/><feColorMatrix values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  1 0 0 0 0"/><feComponentTransfer><feFuncA type="table" tableValues="1 .55 .12 0 0 0 0 0 0 0"/></feComponentTransfer><feColorMatrix values="0 0 0 0 ${hexRgb(col).map(v => (v / 255).toFixed(3)).join('  0 0 0 0 ')}  0 0 0 1 0"/></filter><rect width="160" height="160" filter="url(#c)"/></svg>`));
}
function terrGlowSvg(c) {
  const C = terrCols(c), G = terrGeo(c);
  if (C.k !== 'lava' && C.k !== 'dark') return '';
  const d = terrSeams(c), hot = C.k === 'lava' ? '#ffe29a' : mixC(C.acc, '#fff', .5);
  return terrOpen(`<defs>${terrBlur('g', 3.5)}<mask id="m"><rect width="${TERR_W}" height="${TERR_H}" fill="#fff"/><circle cx="${TERR_CX}" cy="${TERR_CY}" r="${TF(G.r + 12)}" fill="#000"/></mask></defs><g mask="url(#m)">`) + `<path d="${d}" stroke="${C.acc}" stroke-width="3.5" fill="none" filter="url(#g)" opacity=".8"/><path d="${d}" stroke="${hot}" stroke-width=".9" fill="none" opacity=".65"/>`
    + (G.pools ? G.pools.map(([x, y, r]) => `<circle cx="${TF(x)}" cy="${TF(y)}" r="${TF(r + 6)}" fill="none" stroke="${C.acc}" stroke-width="8" filter="url(#g)"/>`).join('') : '') + '</g></svg>';
}
// a slow rune ring on the arena's center: dark, stone, sand and lava floors
function terrRuneSvg(c) {
  const C = terrCols(c), G = terrGeo(c), k = C.k;
  if (!['dark', 'stone', 'sand', 'lava'].includes(k)) return '';
  const rr = G.r * .43, col = k === 'stone' || k === 'sand' ? mixC(C.acc, '#fff', .25) : C.acc;
  let s = terrOpen(`<defs>${terrBlur('g', 2.2)}</defs>`) + `<g filter="url(#g)" opacity=".9"><circle cx="${TERR_CX}" cy="${TERR_CY}" r="${TF(rr)}" fill="none" stroke="${col}" stroke-width="2.4"/></g>`
    + `<circle cx="${TERR_CX}" cy="${TERR_CY}" r="${TF(rr)}" fill="none" stroke="${col}" stroke-width="1.2"/><circle cx="${TERR_CX}" cy="${TERR_CY}" r="${TF(rr - 9)}" fill="none" stroke="${col}" stroke-width=".8" stroke-dasharray="2 6"/>`;
  for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2, [x, y] = terrPolar(rr - 4.5, a), deg = a * 180 / Math.PI + 90, sh = ['M-2.5,1.5 L0,-2.5 L2.5,1.5Z', 'M0,-3 L2,0 L0,3 L-2,0Z', 'M-2.5,0 L2.5,0 M0,-2.5 L0,2.5', 'M-2.5,-1.5 L0,1.5 L2.5,-1.5'][i % 4];
    s += `<path d="${sh}" transform="translate(${TF(x)} ${TF(y)}) rotate(${TF(deg)})" stroke="${col}" stroke-width="1" fill="${i % 4 < 2 ? col : 'none'}" opacity=".9"/>`; }
  for (let i = 0; i < 4; i++) { const a = i / 4 * Math.PI * 2, [x, y] = terrPolar(rr, a); s += `<path d="M${TF(x)},${TF(y - 5)} L${TF(x + 3.5)},${TF(y)} L${TF(x)},${TF(y + 5)} L${TF(x - 3.5)},${TF(y)}Z" fill="${col}"/>`; }
  return s + '</svg>';
}
// the stylesheet that holds each battlefield's pictures, so the board's markup stays small and nothing reloads on re-render
const TERR_CSS = { keys: {}, rules: {}, el: null };
function terrClass(c) {
  const key = JSON.stringify(bfPalette(c));
  if (TERR_CSS.keys[c.i] !== key) {
    TERR_CSS.keys[c.i] = key;
    const C = terrCols(c), u = s => s ? `url("${terrSvgUrl(s)}")` : 'none';
    TERR_CSS.rules[c.i] = `.tr-${c.i}{--terr:${u(terrFloorSvg(c))};--br:${u(terrBrushSvg(c))};--wm:${u(terrLiquidMask(c))};--gw:${u(terrGlowSvg(c))};--rn:${u(terrRuneSvg(c))};--cs:url("${terrCaustic(C.k === 'lava' ? '#ffcf6a' : '#ffffff')}")}`;
    if (!TERR_CSS.el) { TERR_CSS.el = document.createElement('style'); TERR_CSS.el.id = 'terrcss'; document.head.appendChild(TERR_CSS.el); }
    TERR_CSS.el.textContent = Object.values(TERR_CSS.rules).join('\n');
  }
  return 'tr-' + c.i;
}
// the moving layers; --t0 keeps every animation at the same point in its loop when the board is drawn again
const TERR_FX = {};
const TERR_PT = { grass: 'fly', water: 'glint', stone: 'pollen', sand: 'dust', snow: 'snow', lava: 'ember', dark: 'mote' };
const TERR_MIST = { grass: 'rgba(220,255,220,.10)', water: 'rgba(230,250,255,.13)', stone: 'rgba(255,245,225,.08)', sand: 'rgba(255,225,170,.12)', snow: 'rgba(255,255,255,.2)', lava: 'rgba(60,20,15,.35)', dark: 'rgba(150,90,220,.16)' };
function terrainFx(c) {
  if (!TERR_FX[c.i]) {
    const G = terrGeo(c), k = G.k, R = terrRng(c.i * 5 + 1), gold = !!terrTheme(c).gold, pt = gold ? 'gold' : TERR_PT[k] || 'fly';
    let h = gold ? '<div class="tgold"><b></b><b></b></div>' : '';
    if (G.river && !G.river.ice || G.pools) h += `<div class="tliq${G.pools ? ' lava' : ''}"><i></i><i></i></div>`;
    if (k === 'lava' || k === 'dark') h += '<div class="tglow"></div>';
    if (['dark', 'stone', 'sand', 'lava'].includes(k)) h += '<div class="trune"></div>';
    if (k !== 'lava') h += '<div class="tbrush"></div>';
    h += `<div class="tmist" style="--mc:${TERR_MIST[k]}"><b></b><b></b></div>`;
    if (['grass', 'stone', 'sand', 'water'].includes(k)) h += '<div class="trays"><b></b><b></b><b></b></div>';
    for (let i = 0; i < 12; i++) {
      let x = R() * 100, y = R() * 100;
      if (pt === 'glint' && G.river) { const p = G.river.pts[2 + (R() * 20 | 0)]; x = (p[0] + (R() - .5) * G.river.w * .5) / TERR_W * 100; y = p[1] / TERR_H * 100; }
      const d = { gold: 2 + R() * 3, fly: 6 + R() * 5, glint: 2.5 + R() * 3, pollen: 10 + R() * 8, dust: 9 + R() * 7, snow: 7 + R() * 6, ember: 4 + R() * 4, mote: 8 + R() * 6 }[pt];
      h += `<i class="pt" style="--x:${x.toFixed(1)}%;--y:${y.toFixed(1)}%;--s:${(.6 + R() * .9).toFixed(2)};--d:${d.toFixed(1)}s;--dl:${(-R() * d).toFixed(2)}s;--dx:${((R() - .5) * 60).toFixed(0)}px"></i>`;
    }
    TERR_FX[c.i] = { k, pt, h };
  }
  const f = TERR_FX[c.i];
  const scene = S.art && c.img ? `<div class="terrain-scene">${img(c, 1039)}</div>` : '';
  return `<div class="tfx k-${f.k} p-${f.pt}" style="--gleam:${mixC(bfPalette(c).a, '#fff', .42)};--t0:${(-(performance.now() / 1000) % 3600).toFixed(2)}s" aria-hidden="true">${scene}${f.h}</div>`;
}
// kept for anything that still asks for the floor picture by itself
function terrainSvg(c) { return terrSvgUrl(terrFloorSvg(c)); }

/* ------------------------------------------------------------ battlefield art, upright for whoever is looking
   A battlefield card prints its name and text twice: once the right way up for the player sitting below it, once upside
   down for the player across the table. Every viewer sees the board from their own seat, so each of them is shown the copy
   that reads the right way up from where they sit, with the upside-down copy cropped away. Token battlefields like
   Baron Pit are stored portrait, so they are turned a quarter turn first. */
const ART_ORI = {};
// the part of the card to keep, as fractions of the stored image: the art plus the copy that faces the viewer
const ART_KEEP = { land: [0.04, 0.2, 0.96, 0.905], port: [0.2, 0.04, 0.905, 0.96] };
function fixBfArt() {
  document.querySelectorAll('.table .bf.hasart').forEach(el => {
    // the lanes layout shows each battlefield's art as the lane's floor instead, so only a portrait-stored one (Baron Pit) needs turning there
    const lanes = !!el.closest('.table.lanes');
    const m = /url\('([^']+)'\)/.exec(el.getAttribute('style') || ''); if (!m) return;
    const u = m[1], k = ART_ORI[u];
    // until the image's size is known, crop it as the usual landscape battlefield so the raw card never shows
    if (!k && k !== false && !lanes) cropArt(el, { w: 1038, h: 744 }, el.clientWidth, el.clientHeight, ART_KEEP.land, true);
    if (k === undefined) { ART_ORI[u] = null; const im = new Image(); im.onload = () => { ART_ORI[u] = { w: im.naturalWidth, h: im.naturalHeight, port: im.naturalHeight > im.naturalWidth }; fixBfArt(); }; im.onerror = () => { ART_ORI[u] = false; }; im.src = u; return; }
    if (!k) return;
    if (bfRO && !el.__ro) { el.__ro = 1; bfRO.observe(el); }
    if (k.port) {
      let d = el.querySelector('.bfrot');
      if (!d) { el.classList.add('rot'); d = document.createElement('div'); d.className = 'bfrot'; d.style.backgroundImage = `url('${u}')`; el.prepend(d); }
      if (lanes) sizeRot(d, k); else fitRot(el, k, u, d);
    } else if (!lanes) fitLand(el, k, u);
  });
  pitRims();
}
/* Tiles in 3- and 4-player tables, and on phones, are taller for their width than a battlefield card, because each
   tile has to hold a row of units on both sides. Fitting the card's width there leaves part of the tile with no art.
   Such a tile keeps the card at full width, sits it at the bottom as on the 1v1 table, and fills the space above with
   the same art, enlarged, so the card fades into it instead of stopping at a hard edge. */
const bfRO = typeof ResizeObserver === 'function' ? new ResizeObserver(() => {
  if (bfRO.busy || S.view !== 'game') return; bfRO.busy = 1; requestAnimationFrame(() => { bfRO.busy = 0; fixBfArt(); });
}) : null;
function fitLand(el, k, u) {
  const w = el.clientWidth, h = el.clientHeight; if (!w || !h) return;
  const [x0, y0, x1, y1] = ART_KEEP.land, s = w / ((x1 - x0) * k.w), W = k.w * s, H = k.h * s;
  const gap = Math.round(h - (y1 - y0) * H);
  let c = el.querySelector(':scope>.bfcard');
  if (gap <= 2) { if (c) c.remove(); const b = el.querySelector(':scope>.bfback'); if (b) b.remove(); el.classList.remove('tall'); cropArt(el, k, w, h, ART_KEEP.land, true); return; }
  el.classList.add('tall');
  backFill(el, k, u, w, h, [x0, y0, x1, 0.62]);
  if (!c) { c = document.createElement('div'); c.className = 'bfcard'; c.style.backgroundImage = `url('${u}')`; el.querySelector(':scope>.bfback').after(c); }
  c.style.top = gap + 'px';
  c.style.backgroundSize = `${W.toFixed(1)}px ${H.toFixed(1)}px`;
  c.style.backgroundPosition = `${(-x0 * k.w * s).toFixed(1)}px ${(-y0 * H).toFixed(1)}px`;
}
// the backdrop: the picture part of the card, cover-fitted to the whole tile
function backFill(el, k, u, w, h, keep) {
  if (!w || !h) return;
  let b = el.querySelector(':scope>.bfback');
  if (!b) { b = document.createElement('div'); b.className = 'bfback'; b.style.backgroundImage = `url('${u}')`; el.prepend(b); }
  const f = artFit(k, w, h, keep, null);
  b.style.backgroundSize = `${f.W.toFixed(1)}px ${f.H.toFixed(1)}px`;
  b.style.backgroundPosition = `${f.X.toFixed(1)}px ${f.Y.toFixed(1)}px`;
}
/* Baron Pit and other portrait-stored battlefields on a tall tile: the same layout as fitLand, done on the turned
   frame. The turned card runs the tile's full width and sits at the bottom; above it, the picture part of the card,
   turned the same way and enlarged to cover the tile, so the art reads the right way up and the text is never cut. */
function fitRot(el, k, u, d) {
  const w = el.clientWidth, h = el.clientHeight; if (!w || !h) return;
  const [x0, y0, x1, y1] = ART_KEEP.port, s = w / ((y1 - y0) * k.h), hv = (x1 - x0) * k.w * s;
  const gap = Math.round(h - hv);
  let b = el.querySelector(':scope>.bfback');
  if (gap <= 2) { if (b) b.remove(); el.classList.remove('tall'); d.classList.remove('fade'); d.style.top = ''; sizeRot(d, k); return; }
  el.classList.add('tall');
  // before the quarter turn the frame's width becomes its height on screen
  d.style.width = hv.toFixed(1) + 'px'; d.style.height = w + 'px'; d.style.top = (h - hv / 2).toFixed(1) + 'px'; d.classList.add('fade');
  cropArt(d, k, hv, w, ART_KEEP.port, false);
  if (!b) { b = document.createElement('div'); b.className = 'bfback rotb'; b.style.backgroundImage = `url('${u}')`; el.prepend(b); }
  b.style.width = h + 'px'; b.style.height = w + 'px';
  const f = artFit(k, h, w, [x0, y0, 0.6, y1], null);
  b.style.backgroundSize = `${f.W.toFixed(1)}px ${f.H.toFixed(1)}px`;
  b.style.backgroundPosition = `${f.X.toFixed(1)}px ${f.Y.toFixed(1)}px`;
}
// cover-fit the kept part of the image into a w by h box
/* Scale the kept part of the art to the tile. A battlefield's name and rules text run along its long side, so that
   side is fitted in full and the text is never cut at the edges. Across the other side the art never shows past the
   kept part on the opponent's side (the upside-down copy of the text meant for them); a tile with room to spare shows
   the card's footer, and a tile taller still is lined up with the kept part's edge, with the frame colour past the card.
   Landscape cards run their text along x, portrait (turned) cards along y. */
function artFit(k, w, h, keep, mode) {
  const [x0, y0, x1, y1] = keep, rw = (x1 - x0) * k.w, rh = (y1 - y0) * k.h;
  if (mode === 'land') {
    const s = w / rw, H = k.h * s, top = -y0 * k.h * s, Y = Math.min(top, h - y1 * k.h * s);
    return { W: k.w * s, H, X: -x0 * k.w * s, Y: Y + H >= h - 0.5 ? Y : top };
  }
  if (mode === 'port') {
    const s = h / rh, W = k.w * s, left = -x0 * k.w * s, X = Math.min(left, w - x1 * k.w * s);
    return { W, H: k.h * s, X: X + W >= w - 0.5 ? X : left, Y: -y0 * k.h * s };
  }
  const s = Math.max(w / rw, h / rh);
  return { W: k.w * s, H: k.h * s, X: -x0 * k.w * s - (rw * s - w) / 2, Y: -y0 * k.h * s - (rh * s - h) / 2 };
}
function cropArt(el, k, w, h, keep, shade) {
  if (!w || !h) return;
  const f = artFit(k, w, h, keep, keep === ART_KEEP.land ? 'land' : keep === ART_KEEP.port ? 'port' : null), sz = `${f.W.toFixed(1)}px ${f.H.toFixed(1)}px`, pos = `${f.X.toFixed(1)}px ${f.Y.toFixed(1)}px`;
  el.style.backgroundSize = shade ? `100% 100%, ${sz}` : sz;
  el.style.backgroundPosition = shade ? `0 0, ${pos}` : pos;
}
function sizeRot(d, k) {
  const el = d.parentElement; if (!el) return;
  const w = el.clientHeight, h = el.clientWidth; // the frame is turned a quarter turn, so its sides swap
  d.style.width = w + 'px'; d.style.height = h + 'px';
  k = k || ART_ORI[(/url\(["']?([^"')]+)/.exec(d.style.backgroundImage) || [])[1]];
  if (k) cropArt(d, k, w, h, ART_KEEP.port, false);
}
addEventListener('resize', () => { if (S.view === 'game') fixBfArt(); });

/* ------------------------------------------------------------ Baron Nashor: burrow from the hand, erupt as Baron Pit */
function bfIntro(i, before) {
  const G = S.G, b = G.bfs[i]; if (!b) return;
  const baron = Object.values(G.O).find(o => o.zone === 'bf' && o.bf === i && card(o.c) && card(o.c).fx && card(o.c).fx.addBf);
  if (!baron) return;
  try { sfxBaron(); } catch (e) { /* sound is optional */ }
  if (!before) return; // reduced motion, or no table to animate on
  const bfEl = document.querySelector(`#app .bf[data-bfi="${i}"]`), cardEl = document.querySelector(`#app .cd[data-u="${baron.uid}"]`);
  if (!bfEl) return;
  const pi = baron.own, prev = before.m.get(String(baron.uid));
  const src = prev ? prev.r : before.piles['hand' + pi] || { left: innerWidth / 2 - 40, top: innerHeight - 140, width: 80, height: 112 };
  const html = cardHtml(baron);
  const dst = bfEl.getBoundingClientRect(), D = center(dst);
  const layer = document.createElement('div'); layer.className = 'fxl'; document.body.appendChild(layer);
  const T_DIG = 700, T_RUN = 900, T_UP = T_DIG + T_RUN;
  const entrance = S.baronReveal = { uid: String(baron.uid), gid: G.gid,
    cardUntil: Date.now() + T_UP + 280, until: Date.now() + T_UP + 1180 };
  setTimeout(() => {
    if (S.baronReveal === entrance) document.querySelector(`#app .cd[data-u="${baron.uid}"]`)?.classList.remove('baron-burrowing');
  }, T_UP + 280);
  setTimeout(() => layer.remove(), T_UP + 2900);
  S.rimHold = Date.now() + T_UP + 1500; S.fxHold = Math.max(S.fxHold || 0, Date.now() + T_UP + 1600); pitRims();
  for (const el of [bfEl, cardEl]) if (el && el.getAnimations) for (const a of el.getAnimations()) a.cancel();
  // 1. Baron digs down out of the hand
  const w = Math.min(src.width, 120), h = w * 1.396, sx = src.left + src.width / 2 - w / 2, sy = src.top + Math.min(src.height, h) - h;
  const pit = document.createElement('div'); pit.className = 'digwin';
  Object.assign(pit.style, { left: sx - 10 + 'px', top: sy - 30 + 'px', width: w + 20 + 'px', height: h + 30 + 'px' });
  pit.innerHTML = `<div class="digcard" style="width:${w}px;height:${h}px">${html}</div>`;
  const inner = pit.querySelector('.digcard').firstElementChild; if (inner) { inner.style.width = '100%'; inner.style.height = '100%'; inner.style.transform = 'none'; inner.removeAttribute('data-u'); }
  layer.appendChild(pit);
  pit.firstElementChild.animate([{ translate: '0 0', rotate: '0deg' }, { translate: '0 -18px', rotate: '-6deg', offset: 0.18 }, { translate: '0 -10px', rotate: '5deg', offset: 0.3 }, { translate: '0 8px', rotate: '-4deg', offset: 0.45 }, { translate: `0 ${h + 40}px`, rotate: '3deg' }], { duration: T_DIG, easing: 'cubic-bezier(.5,0,.8,.4)', fill: 'forwards' });
  const ground = { x: sx + w / 2, y: sy + h };
  const painted = SCENES.ok();
  if (painted) { layer.classList.add('painted'); if (PAINT.has('storm')) PAINT.sky({ fire: 'arcane' }, T_UP + 1100, .5); else PAINT.load('storm'); SCENES.art('swirl', ground, 150, T_DIG + 520, 'void', { sy: .4, w0: 20, spin: .1 }); if (PAINT.has('limbs')) SCENES.art('limbs', { x: ground.x, y: ground.y + 14 }, 165, T_DIG + 420, 'void', { ay: .84, fin: .04, fout: .1 }); }
  const hole = document.createElement('div'); hole.className = 'hole'; Object.assign(hole.style, { left: ground.x + 'px', top: ground.y + 'px' }); layer.appendChild(hole);
  hole.animate([{ scale: '0 0', opacity: 0 }, { scale: '1 1', opacity: 1, offset: 0.4 }, { scale: '1.2 1', opacity: 1, offset: 0.85 }, { scale: '.2 .2', opacity: 0 }], { duration: T_DIG + 500, fill: 'forwards' });
  spray(layer, ground, 22, { up: true, spread: 70, dist: 70, dur: 650, delay: 180, cls: 'dirt' });
  FX.rocks(ground, 16, { hue: 'dirt', ang: -Math.PI / 2, spread: 1.1, sp0: 30, sp1: 170, vz0: 260, vz1: 640, r0: 2, r1: 6, delay: 160, stagger: 0.4 });
  FX.dust(ground, 4, { r0: 12, r1: 22, grow: 50, delay: 200, a0: 0.7 });
  // 2. a void tunnel burrows across the table to the middle
  const mound = document.createElement('div'); mound.className = 'mound'; Object.assign(mound.style, { left: ground.x + 'px', top: ground.y + 'px' }); layer.appendChild(mound);
  const dx = D.x - ground.x, dy = D.y - ground.y, path = [];
  for (let k = 0; k <= 10; k++) { const t = k / 10, wob = Math.sin(t * Math.PI * 3) * 26 * (1 - t); path.push({ translate: `${dx * t + wob}px ${dy * t}px`, scale: `${1 + Math.sin(t * Math.PI) * 0.4}`, opacity: k === 0 ? 0 : 1, offset: t }); }
  mound.animate(path, { duration: T_RUN, delay: T_DIG - 120, easing: 'ease-in-out', fill: 'both' }).onfinish = () => mound.remove();
  for (let k = 1; k < 9; k++) setTimeout(() => { const t = k / 9; const at = { x: ground.x + dx * t + Math.sin(t * Math.PI * 3) * 26 * (1 - t), y: ground.y + dy * t }; if (painted) SCENES.burrow(at, k); spray(layer, at, 5, { up: true, spread: 180, dist: 26, dur: 520, cls: 'dirt' }); FX.rocks(at, 4, { hue: 'dirt', r0: 2, r1: 5, sp0: 20, sp1: 110, vz0: 220, vz1: 520 }); FX.dust(at, 1, { r0: 10, r1: 18, grow: 40, a0: 0.55 }); }, T_DIG - 120 + (T_RUN * k) / 9);
  const table = document.querySelector('#app .table');
  if (table) table.animate([0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map(k => ({ translate: k === 9 ? '0 0' : `${(Math.random() - 0.5) * (k < 6 ? 5 : 12)}px ${(Math.random() - 0.5) * (k < 6 ? 4 : 10)}px` })), { duration: T_RUN + 500, delay: T_DIG - 100 });
  // 3. the ground splits, then the crater's rock walls heave up around a void abyss
  if (painted) setTimeout(() => SCENES.voidPit(D, dst), T_UP - 380);
  else setTimeout(() => {
    const cw = dst.width * 1.5, ch = dst.height * 1.5, wrap = document.createElement('div'); wrap.className = 'crwrap';
    Object.assign(wrap.style, { left: D.x - cw / 2 + 'px', top: D.y - ch / 2 + 'px', width: cw + 'px', height: ch + 'px' });
    wrap.innerHTML = craterSvg(cw, ch, dst.width * 0.4, dst.height * 0.33); layer.appendChild(wrap);
    wrap.animate([{ opacity: 1 }, { opacity: 1, offset: 0.72 }, { opacity: 0 }], { duration: 2500, fill: 'forwards' });
  }, T_UP - 380);
  // 4. eruption: the Baron Pit tears open with void energy
  bfEl.animate([{ opacity: 0, scale: '.35', filter: 'brightness(3) saturate(2) hue-rotate(40deg)' }, { opacity: 0, scale: '.35', offset: 0.01 }, { opacity: 1, scale: '1.08', filter: 'brightness(1.8) saturate(1.6)', offset: 0.35 }, { opacity: 1, scale: '1', filter: 'none' }], { duration: 1100, delay: T_UP, easing: EASE, fill: 'backwards' });
  if (cardEl) cardEl.animate([{ opacity: 0, translate: '0 70%', scale: '.5', filter: 'brightness(2.5) drop-shadow(0 0 18px #b04cff)' }, { opacity: 1, translate: '0 -18%', scale: '1.25', offset: 0.55 }, { opacity: 1, translate: '0 0', scale: '1', filter: 'none' }], { duration: 900, delay: T_UP + 280, easing: EASE, fill: 'backwards' });
  setTimeout(() => {
    if (painted) SCENES.voidBurst(D, dst);
    const flash = document.createElement('div'); flash.className = 'voidflash'; layer.appendChild(flash);
    flash.animate([{ opacity: 0 }, { opacity: painted ? 0.45 : 0.85, offset: 0.12 }, { opacity: 0 }], { duration: 900, fill: 'forwards' });
    for (let k = 0; k < 3; k++) {
      const ring = document.createElement('div'); ring.className = 'voidring'; Object.assign(ring.style, { left: D.x + 'px', top: D.y + 'px' }); layer.appendChild(ring);
      ring.animate([{ scale: '0', opacity: 1 }, { scale: `${4 + k * 2.2}`, opacity: 0 }], { duration: 900 + k * 260, delay: k * 140, easing: 'cubic-bezier(.2,.7,.3,1)', fill: 'both' });
    }
    spray(layer, D, 34, { spread: 360, dist: Math.max(dst.width, dst.height) * 0.75, dur: 1100, cls: 'shard' });
    spray(layer, D, 26, { spread: 360, dist: Math.max(dst.width, dst.height) * 0.45, dur: 1500, cls: 'mote', delay: 120 });
    spray(layer, D, 16, { up: true, spread: 90, dist: dst.height * 0.9, dur: 1700, cls: 'mote', delay: 260 });
    const ring = { rx: dst.width * 0.38, ry: dst.height * 0.31 };
    FX.rocks(D, painted ? 42 : 70, Object.assign({ hue: 'void', sp0: 60, sp1: 430, vz0: 520, vz1: 1300, r0: 3, r1: painted ? 9 : 12, stagger: 0.3 }, ring));
    FX.rocks(D, painted ? 7 : 12, Object.assign({ hue: 'void', sp0: 40, sp1: 240, vz0: 700, vz1: 1150, r0: painted ? 9 : 12, r1: painted ? 15 : 21, stagger: 0.2 }, ring));
    FX.dust(D, 18, Object.assign({ r0: 26, r1: 50, grow: 95, sp0: 30, sp1: 150, delay: 80, stagger: 0.25 }, ring));
    FX.embers(D, 60, { pal: 'void', box: { w: dst.width * 0.6, h: dst.height * 0.5 }, sp0: 40, sp1: 260, g: -160, l0: 0.8, l1: 1.8, stagger: 0.5 });
    FX.sparks(D, 28, { pal: 'void', sp0: 400, sp1: 950, g: 700 });
    shake(document.querySelector('#app .table'), 650, 9, 0);
  }, T_UP);
}
function spray(layer, at, n, o) {
  for (let k = 0; k < n; k++) {
    const p = document.createElement('i'); p.className = 'pt ' + (o.cls || '');
    Object.assign(p.style, { left: at.x + 'px', top: at.y + 'px' }); layer.appendChild(p);
    const ang = ((o.up ? -90 : 0) + (Math.random() - 0.5) * o.spread) * Math.PI / 180, d = o.dist * (0.45 + Math.random() * 0.75);
    const tx = Math.cos(ang) * d, ty = Math.sin(ang) * d + (o.up && o.cls === 'dirt' ? d * 0.6 : 0);
    p.animate([{ translate: '0 0', scale: '1', opacity: 1, rotate: '0deg' }, { translate: `${tx * 0.7}px ${Math.sin(ang) * d * 0.8}px`, opacity: 1, offset: 0.5 }, { translate: `${tx}px ${ty}px`, scale: '.3', opacity: 0, rotate: `${(Math.random() - 0.5) * 540}deg` }], { duration: o.dur * (0.7 + Math.random() * 0.5), delay: (o.delay || 0) + Math.random() * 120, easing: 'cubic-bezier(.15,.7,.4,1)', fill: 'both' }).onfinish = () => p.remove();
  }
}
/* ------------------------------------------------------------ FX canvas: rocks with weight, dust, embers, sparks and ash
   One canvas over the table. Rocks live in a little 3D world: they slide across the table (x, y) while their height (z) rises
   and falls under gravity, so they arc up, cast a shadow, bounce and settle. Everything else is a soft sprite. */
const FX = (() => {
  let cv = null, cx = null, dead = false, parts = [], raf = 0, last = 0, dpr = 1;
  const GRAV = 2100, R = (a, b) => a + Math.random() * (b - a);
  function size() { if (!cv) return; dpr = Math.min(window.devicePixelRatio || 1, 2); cv.width = Math.round(innerWidth * dpr); cv.height = Math.round(innerHeight * dpr); cv.style.width = innerWidth + 'px'; cv.style.height = innerHeight + 'px'; cx.setTransform(dpr, 0, 0, dpr, 0, 0); }
  function ready() {
    if (dead || RM()) return false;
    if (!cv) {
      if (/jsdom/i.test(navigator.userAgent || '')) { dead = true; return false; }
      cv = document.createElement('canvas'); cv.className = 'fxcv';
      try { cx = cv.getContext('2d'); } catch (e) { cx = null; }
      if (!cx) { dead = true; cv = null; return false; }
      addEventListener('resize', size); size();
    }
    if (!cv.isConnected) document.body.appendChild(cv);
    return true;
  }
  function add(p) { p.t = -(p.d || 0); parts.push(p); if (!raf) { last = performance.now(); raf = requestAnimationFrame(step); } }
  function poly(n, jit) { const a = []; for (let i = 0; i < n; i++) { const t = (i / n) * Math.PI * 2 + (Math.random() - 0.5) * 0.6; const k = 1 - Math.random() * jit; a.push([Math.cos(t) * k, Math.sin(t) * k * R(0.7, 1)]); } return a; }
  // colour sets: body, lit face, highlight, edge glow
  const ROCK = { void: ['#1c1726', '#4b3f60', '#a58ad8', 'rgba(176,76,255,.6)'], molten: ['#1f1410', '#563a2c', '#ffb066', 'rgba(255,120,30,.85)'], dirt: ['#2a1f19', '#5c4636', '#9a7b62', 'rgba(150,90,255,.35)'], frost: ['#161b24', '#3e4756', '#9fe9ff', 'rgba(60,220,255,.6)'] };
  const EMB = { fire: ['255,244,200', '255,150,40', '210,50,15'], void: ['246,226,255', '196,120,255', '110,40,210'], gold: ['255,250,220', '255,206,90', '230,120,20'], frost: ['236,255,255', '90,235,255', '20,120,220'], storm: ['255,255,255', '180,220,255', '80,130,230'], spirit: ['225,255,244', '90,240,190', '20,130,110'],
    arcane: ['255,228,252', '245,95,225', '120,30,175'], sand: ['255,242,205', '232,182,104', '150,100,52'], stone: ['244,240,234', '176,166,156', '92,82,80'], fae: ['255,242,250', '255,170,220', '120,222,182'],
    blood: ['255,222,222', '235,52,64', '120,10,30'], gem: ['255,250,255', '200,182,255', '120,92,232'], cloud: ['255,255,255', '232,242,252', '172,202,232'], sea: ['255,255,255', '140,222,255', '30,120,200'] };
  PAINT.embers = EMB;
  function rocks(at, n, o) {
    if (!ready()) return; o = o || {};
    for (let i = 0; i < n; i++) {
      const ang = o.ang !== undefined ? o.ang + R(-1, 1) * (o.spread !== undefined ? o.spread : Math.PI) : R(0, Math.PI * 2), sp = R(o.sp0 || 60, o.sp1 || 380), ring = o.rx ? R(0.75, 1.05) : 0;
      add({ k: 'rock', x: at.x + Math.cos(ang) * (o.rx || 0) * ring, y: at.y + Math.sin(ang) * (o.ry || 0) * ring, z: R(0, o.z0 || 6), vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp * 0.75, vz: R(o.vz0 || 300, o.vz1 || 900),
        r: R(o.r0 || 3, o.r1 || 11), rot: R(0, 6.3), vr: R(-10, 10), pts: poly(6 + (Math.random() * 3 | 0), 0.45), hue: o.hue || 'void', life: R(o.l0 || 1.8, o.l1 || 2.6), fade: 0.5, d: (o.delay || 0) / 1000 + R(0, o.stagger || 0.1) });
    }
  }
  function sprites(k, at, n, o) {
    if (!ready()) return; o = o || {};
    for (let i = 0; i < n; i++) {
      const ang = o.ang !== undefined ? o.ang + R(-1, 1) * (o.spread !== undefined ? o.spread : Math.PI) : R(0, Math.PI * 2), sp = R(o.sp0 || 0, o.sp1 || 200);
      const ox = o.rx ? Math.cos(ang) * o.rx * R(0.8, 1.05) : o.box ? R(-o.box.w / 2, o.box.w / 2) : 0, oy = o.ry ? Math.sin(ang) * o.ry * R(0.8, 1.05) : o.box ? R(-o.box.h / 2, o.box.h / 2) : 0;
      add({ k, x: at.x + ox, y: at.y + oy, vx: Math.cos(ang) * sp + (o.vx || 0), vy: Math.sin(ang) * sp + (o.vy || 0), r: R(o.r0 || 2, o.r1 || 4), grow: o.grow ? R(o.grow * 0.5, o.grow) : 0, g: o.g || 0, drag: o.drag || 0.3,
        col: o.col || '40,32,50', pal: EMB[o.pal || 'fire'], life: R(o.l0 || 0.5, o.l1 || 1.1), fade: o.fade || 0.35, fin: o.fin || 0, rot: R(0, 6.3), vr: R(-7, 7), ph: R(0, 6.3), a0: o.a0 || 1, d: (o.delay || 0) / 1000 + R(0, o.stagger || 0) });
    }
  }
  const LAYER = { dust: 0, smoke: 0, rock: 1, ash: 1, ember: 2, spark: 2, glow: 2 };
  const alpha = p => Math.max(0, Math.min(1, (p.life - p.t) / p.fade, p.fin ? p.t / p.fin : 1)) * (p.a0 || 1);
  function upd(p, dt) {
    if (p.k === 'rock') {
      p.vz -= GRAV * dt; p.z += p.vz * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt;
      if (p.z <= 0) { p.z = 0; if (p.vz < -110) { p.vz = -p.vz * 0.34; p.vx *= 0.5; p.vy *= 0.5; p.vr *= 0.5; } else { p.vz = 0; const f = Math.pow(0.01, dt); p.vx *= f; p.vy *= f; p.vr *= f; } }
      return;
    }
    const f = Math.pow(p.drag, dt); p.vx *= f; p.vy *= f; p.vy += p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; if (p.grow) p.r += p.grow * dt;
    if (p.k === 'ash') { p.rot += p.vr * dt; p.x += Math.sin(p.t * 4 + p.ph) * 26 * dt; }
  }
  const DRAW = {
    rock(p, a) {
      const s = 1 + p.z / 650, r = p.r * s, X = p.x, Y = p.y - p.z, c = ROCK[p.hue] || ROCK.void;
      cx.globalAlpha = a * Math.max(0.06, 0.42 - p.z / 1000); cx.fillStyle = '#000';
      cx.beginPath(); cx.ellipse(p.x + p.z * 0.15, p.y + p.r * 0.4, p.r * (1.1 + p.z / 420), p.r * 0.5 * (1 + p.z / 420), 0, 0, 6.283); cx.fill();
      cx.globalAlpha = a; cx.save(); cx.translate(X, Y); cx.rotate(p.rot);
      cx.beginPath(); p.pts.forEach(([u, v], i) => i ? cx.lineTo(u * r, v * r) : cx.moveTo(u * r, v * r)); cx.closePath();
      cx.fillStyle = c[0]; cx.fill(); cx.save(); cx.clip(); cx.rotate(-p.rot);
      cx.fillStyle = c[1]; cx.beginPath(); cx.arc(-r * 0.45, -r * 0.55, r * 0.95, 0, 6.283); cx.fill();
      cx.globalAlpha = a * 0.6; cx.fillStyle = c[2]; cx.beginPath(); cx.arc(-r * 0.7, -r * 0.8, r * 0.42, 0, 6.283); cx.fill(); cx.restore();
      cx.strokeStyle = c[3]; cx.lineWidth = 1.3; cx.stroke(); cx.restore();
    },
    dust(p, a) { const g = cx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r); g.addColorStop(0, `rgba(${p.col},${0.5 * a})`); g.addColorStop(0.55, `rgba(${p.col},${0.25 * a})`); g.addColorStop(1, `rgba(${p.col},0)`); cx.fillStyle = g; cx.fillRect(p.x - p.r, p.y - p.r, p.r * 2, p.r * 2); },
    smoke(p, a) { DRAW.dust(p, a); },
    ash(p, a) { cx.save(); cx.globalAlpha = a; cx.translate(p.x, p.y); cx.rotate(p.rot); cx.fillStyle = p.t < 0.25 ? '#ff9d4a' : '#3b3532'; cx.fillRect(-p.r, -p.r * 0.45, p.r * 2, p.r * 0.9); cx.restore(); },
    ember(p, a) {
      const u = p.t / p.life, c = u < 0.3 ? p.pal[0] : u < 0.65 ? p.pal[1] : p.pal[2], fl = 0.75 + Math.random() * 0.25, r = p.r * (1 - u * 0.5) * 3;
      const g = cx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r); g.addColorStop(0, `rgba(255,255,240,${a * fl})`); g.addColorStop(0.22, `rgba(${c},${a * fl * 0.9})`); g.addColorStop(1, `rgba(${c},0)`); cx.fillStyle = g; cx.fillRect(p.x - r, p.y - r, r * 2, r * 2);
    },
    glow(p, a) { DRAW.ember(p, a * 0.6); },
    spark(p, a) { const u = p.t / p.life; cx.strokeStyle = `rgba(${u < 0.4 ? p.pal[0] : p.pal[1]},${a})`; cx.lineWidth = p.r * (1 - u * 0.6); cx.lineCap = 'round'; cx.beginPath(); cx.moveTo(p.x, p.y); cx.lineTo(p.x - p.vx * 0.035, p.y - p.vy * 0.035); cx.stroke(); }
  };
  function step(now) {
    const dt = Math.min(0.04, (now - last) / 1000); last = now;
    cx.setTransform(dpr, 0, 0, dpr, 0, 0); cx.clearRect(0, 0, innerWidth, innerHeight);
    const live = [];
    for (const p of parts) { p.t += dt; if (p.t >= 0) { if (p.t > p.life) continue; upd(p, dt); } live.push(p); }
    parts = live;
    for (const L of [0, 1, 2]) { cx.globalCompositeOperation = L === 2 ? 'lighter' : 'source-over'; for (const p of parts) if (p.t >= 0 && LAYER[p.k] === L) { const a = alpha(p); if (!PAINT.fx(cx, p, a)) DRAW[p.k](p, a); else if (L === 2) cx.globalCompositeOperation = 'lighter'; } }
    cx.globalAlpha = 1; cx.globalCompositeOperation = 'source-over';
    if (parts.length) raf = requestAnimationFrame(step); else { raf = 0; cx.clearRect(0, 0, innerWidth, innerHeight); }
  }
  return {
    ok: () => ready(),
    rocks,
    dust: (at, n, o) => sprites('dust', at, n, Object.assign({ col: '70,58,82', r0: 18, r1: 40, grow: 70, sp0: 20, sp1: 120, drag: 0.15, l0: 1.1, l1: 1.9, fade: 0.9, fin: 0.12, a0: 0.9 }, o)),
    smoke: (at, n, o) => sprites('smoke', at, n, Object.assign({ col: '34,28,30', r0: 16, r1: 34, grow: 60, sp0: 10, sp1: 60, g: -40, drag: 0.3, l0: 1.4, l1: 2.2, fade: 1, fin: 0.2, a0: 0.75 }, o)),
    embers: (at, n, o) => sprites('ember', at, n, Object.assign({ r0: 1.2, r1: 2.8, sp0: 40, sp1: 320, g: -90, drag: 0.35, l0: 0.5, l1: 1.4 }, o)),
    sparks: (at, n, o) => sprites('spark', at, n, Object.assign({ r0: 1.2, r1: 2.6, sp0: 300, sp1: 900, g: 900, drag: 0.25, l0: 0.25, l1: 0.6, fade: 0.2 }, o)),
    ash: (at, n, o) => sprites('ash', at, n, Object.assign({ r0: 1.2, r1: 2.6, sp0: 10, sp1: 60, g: -55, drag: 0.5, l0: 1.2, l1: 2.2, fade: 0.8 }, o)),
    glow: (at, n, o) => sprites('glow', at, n, o)
  };
})();
// a small seeded random source, so terrain is the same on every screen and every render
function rng(seed) { let a = seed >>> 0; return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const ptsStr = a => a.map(p => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' ');
// one jagged rock standing on (x, y): its outline and the face that catches the light
function spire(R, x, y, bw, hh, lean) {
  const n = 2 + (R() * 3 | 0), top = [x + (R() - 0.5) * bw * 0.35 + (lean || 0) * hh, y - hh], L = [[x - bw / 2, y]], Rt = [];
  for (let i = 1; i <= n; i++) { const t = i / (n + 1); L.push([x - bw / 2 + (top[0] - x + bw / 2) * t + (R() - 0.5) * bw * 0.22, y - hh * t + (R() - 0.3) * hh * 0.12]); }
  for (let i = n; i >= 1; i--) { const t = i / (n + 1); Rt.push([x + bw / 2 + (top[0] - x - bw / 2) * t + (R() - 0.5) * bw * 0.22, y - hh * t + (R() - 0.3) * hh * 0.12]); }
  return [ptsStr(L.concat([top], Rt, [[x + bw / 2, y]])), ptsStr(L.concat([top, [top[0] + bw * 0.06, y - hh * 0.5], [x + (R() - 0.5) * bw * 0.25, y]]))];
}
function crystal(R, x, y, bw, hh, lean) {
  const tx = x + lean * hh;
  return ptsStr([[x - bw / 2, y], [x - bw / 2 + lean * hh * 0.7, y - hh * 0.72], [tx, y - hh], [x + bw / 2 + lean * hh * 0.7, y - hh * 0.72], [x + bw / 2, y]]);
}
// glowing ground cracks that run out from (cx, cy)
function cracks(R, cx, cy, r0, r1, n, sq) {
  let d = '';
  for (let i = 0; i < n; i++) {
    let a = (i / n) * Math.PI * 2 + (R() - 0.5) * 0.5, r = r0, x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r * sq; d += `M${x.toFixed(1)},${y.toFixed(1)}`;
    const end = r1 * (0.7 + R() * 0.4);
    while (r < end) { r += (end - r0) / (4 + R() * 3); a += (R() - 0.5) * 0.45; x = cx + Math.cos(a) * r; y = cy + Math.sin(a) * r * sq; d += `L${x.toFixed(1)},${y.toFixed(1)}`; }
  }
  return d;
}
const SVGDEFS = (id, hot) => `<defs>
  <radialGradient id="ab${id}"><stop offset="0" stop-color="#000"/><stop offset=".5" stop-color="#07000f"/><stop offset=".78" stop-color="#2c0b5a"/><stop offset=".93" stop-color="#9b4dff" stop-opacity=".85"/><stop offset="1" stop-color="#c58cff" stop-opacity="0"/></radialGradient>
  <linearGradient id="rd${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${hot ? '#4a3328' : '#3d3352'}"/><stop offset="1" stop-color="#0f0b16"/></linearGradient>
  <linearGradient id="rl${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${hot ? '#a87d5c' : '#8a78a8'}"/><stop offset=".6" stop-color="${hot ? '#4b3226' : '#3a2f4a'}"/><stop offset="1" stop-color="#1a1422"/></linearGradient>
  <linearGradient id="cy${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fdf0ff"/><stop offset=".35" stop-color="#c983ff"/><stop offset="1" stop-color="#3a0b6e"/></linearGradient>
  <filter id="gl${id}" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="2.6" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>`;
let SVGN = 0;
// Baron Pit's crater as it tears out of the table: a void abyss ringed by rock walls and crystals, back wall first
function craterSvg(w, h, rx, ry) {
  const id = 'c' + (++SVGN), R = rng(1337), cxp = w / 2, cyp = h / 2;
  let back = '', front = '';
  const N = 26;
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2 + (R() - 0.5) * 0.18, sn = Math.sin(a), dz = (sn + 1) / 2;
    const x = cxp + Math.cos(a) * rx * (1.02 + R() * 0.08), y = cyp + sn * ry * (1.02 + R() * 0.08);
    const bw = rx * (0.16 + dz * 0.12) * (0.8 + R() * 0.5), hh = ry * (0.3 + dz * 0.6) * (0.7 + R() * 0.55), lean = Math.cos(a) * 0.18;
    const [o, f] = spire(R, x, y, bw, hh, lean), del = Math.round(60 + R() * 260 + (1 - dz) * 120);
    const g = `<g class="rk" style="animation-delay:${del}ms"><polygon points="${o}" fill="url(#rd${id})" stroke="#07050b" stroke-width="1.2"/><polygon points="${f}" fill="url(#rl${id})" opacity="${(0.5 + dz * 0.45).toFixed(2)}"/><polyline points="${o.split(' ').slice(0, 3).join(' ')}" fill="none" stroke="#c98cff" stroke-opacity=".55" stroke-width="1"/></g>`;
    if (sn < 0) back += g; else front += g;
    if (R() < 0.3) { const cx2 = cxp + Math.cos(a + 0.12) * rx * 0.93, cy2 = cyp + Math.sin(a + 0.12) * ry * 0.93;
      const c = `<polygon class="rk cr" style="animation-delay:${del + 120}ms" points="${crystal(R, cx2, cy2, rx * 0.06, ry * (0.35 + dz * 0.45), lean * 1.4)}" fill="url(#cy${id})" filter="url(#gl${id})"/>`; if (sn < 0) back += c; else front += c; }
  }
  const crk = cracks(R, cxp, cyp, rx * 0.8, rx * 1.75, 11, ry / rx);
  return `<svg class="crater" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true">${SVGDEFS(id)}
    <path class="crk" d="${crk}" pathLength="1" fill="none" stroke="#d796ff" stroke-width="3" stroke-linejoin="round" filter="url(#gl${id})"/>
    <ellipse class="aby" cx="${cxp}" cy="${cyp}" rx="${rx * 1.08}" ry="${ry * 1.08}" fill="url(#ab${id})"/>
    <g transform="translate(${cxp},${cyp}) scale(1,${(ry / rx).toFixed(3)})"><g class="swirl"><circle r="${rx * 0.72}" fill="none" stroke="#b46bff" stroke-opacity=".4" stroke-width="3" stroke-dasharray="40 70"/><circle r="${rx * 0.45}" fill="none" stroke="#e2b8ff" stroke-opacity=".3" stroke-width="2" stroke-dasharray="22 50"/><circle r="${rx * 0.2}" fill="#d9a6ff" fill-opacity=".18"/></g></g>
    ${back}${front}</svg>`;
}
// the rocky lip that stays around Baron Pit: a back wall along the far edge, a taller front wall along the near edge, and
// boulders down the sides, all kept to the edges so units on the battlefield stay in clear view
function rimSvg(w, h) {
  const id = 'r' + (++SVGN), R = rng(4242);
  let back = '', side = '', front = '', crys = '';
  const row = (y0, n, hMin, hMax, dz, lean) => { let out = ''; for (let i = 0; i <= n; i++) { const x = (i / n) * w + (R() - 0.5) * (w / n) * 0.6, bw = (w / n) * (1.1 + R() * 0.7), hh = h * (hMin + R() * (hMax - hMin)); const [o, f] = spire(R, x, y0 + R() * h * 0.015, bw, hh, (R() - 0.5) * lean); out += `<polygon points="${o}" fill="url(#rd${id})" stroke="#07050b" stroke-width="1"/><polygon points="${f}" fill="url(#rl${id})" opacity="${dz}"/>`; } return out; };
  back = row(h * 0.115, Math.max(8, Math.round(w / 34)), 0.07, 0.125, 0.55, 0.3);
  front = row(h + 3, Math.max(7, Math.round(w / 40)), 0.075, 0.15, 0.95, 0.25);
  for (const sx of [0, w]) for (let k = 0; k < 4; k++) { const y = h * (0.22 + k * 0.19) + (R() - 0.5) * h * 0.05, bw = w * (0.045 + R() * 0.03), hh = h * (0.08 + R() * 0.07), x = sx === 0 ? bw * 0.25 : w - bw * 0.25; const [o, f] = spire(R, x, y, bw, hh, sx === 0 ? 0.25 : -0.25); side += `<polygon points="${o}" fill="url(#rd${id})" stroke="#07050b" stroke-width="1"/><polygon points="${f}" fill="url(#rl${id})" opacity=".75"/>`; }
  for (const [x, y, l] of [[w * 0.05, h * 0.99, 0.2], [w * 0.95, h * 0.99, -0.2], [w * 0.03, h * 0.14, 0.25], [w * 0.97, h * 0.14, -0.25], [w * 0.22, h + 2, 0.1], [w * 0.8, h + 2, -0.1]]) crys += `<polygon points="${crystal(R, x, y, w * 0.018, h * (0.11 + R() * 0.07), l)}" fill="url(#cy${id})" filter="url(#gl${id})"/>`;
  return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true">${SVGDEFS(id)}
    <ellipse cx="${w / 2}" cy="${h * 0.55}" rx="${w * 0.36}" ry="${h * 0.2}" fill="url(#ab${id})" opacity=".32"/>
    ${back}${side}${crys}${front}</svg>`;
}
const RIM_SVG = {};
function pitRims() {
  document.querySelectorAll('#app .bf.voidpit').forEach(el => {
    const w = el.clientWidth, h = el.clientHeight; if (!w || !h) return; const painted = SCENES.ok() && PAINT.has('rocks') && PAINT.has('shardburst');
    let r = el.querySelector(':scope > .pitrim'); const key = w + 'x' + h + (painted ? 'p' : '');
    if (!r) { r = document.createElement('div'); r.className = 'pitrim'; el.insertBefore(r, el.querySelector(':scope > .half')); }
    if (r.dataset.k !== key) { r.dataset.k = key; r.innerHTML = RIM_SVG[key] || (RIM_SVG[key] = painted ? `<img src="${SCENES.rim(w, h)}" alt="" draggable="false">` : rimSvg(w, h)); }
    const hold = (S.rimHold || 0) - Date.now();
    if (hold > 0 && r.animate && !r.dataset.held) { r.dataset.held = 1; r.animate([{ opacity: 0, transform: 'translateY(6%)' }, { opacity: 0, transform: 'translateY(6%)', offset: hold / (hold + 700) }, { opacity: 1, transform: 'none' }], { duration: hold + 700, easing: 'ease-out' }); }
  });
}
function shake(el, ms, amp, delay) {
  if (!el || RM()) return;
  const n = Math.max(6, Math.round(ms / 45));
  el.animate(Array.from({ length: n + 1 }, (x, k) => { const f = amp * (1 - k / n); return { translate: k === n ? '0 0' : `${((Math.random() - 0.5) * 2 * f).toFixed(1)}px ${((Math.random() - 0.5) * 2 * f).toFixed(1)}px` }; }), { duration: ms, delay: delay || 0 });
}
/* ------------------------------------------------------------ Elder Dragon: circles the arena, dives, and burns what his fire touches
   The engine records these moments in G.vfx (it travels with the game state, so every screen, online guests and spectators
   included, plays each one once). The dragon is drawn from above: wings spread to the sides, head leading. */
// Dragon colors read off each Dragon card's art: colors and mood only, the dragon itself is our own top-down design.
// wing: membrane dark→tip, body: back→belly, acc: spines and glow, hi: wing bones, horn/hornTip, mane (a fringe of
// pale spikes round the neck), eye: core/iris, fire: ember palette for the breath and trail, glow: r,g,b for the halo
const DRG = {
  'Elder Dragon': { wing: ['#150d20', '#3a2444', '#6e4a66', '#6af0e6'], body: ['#70607e', '#3a304a', '#15111d'], acc: '#46f0e4', horn: '#3c52a0', hornTip: '#e9e5ef', eye: ['#f2ffff', '#36ffe6'], fire: 'frost', glow: '64,240,228', line: '#07080c', hi: '#9ffff4', mane: '#e9e5ef', rock: 'frost', chev: true, big: true },
  'Blazing Scorcher': { wing: ['#3a0a08', '#8e1a12', '#e0482a', '#ffb070'], body: ['#d2502a', '#861f10', '#360806'], acc: '#ffc060', horn: '#4a1c14', hornTip: '#e0a468', eye: ['#fff6c0', '#ffb020'], fire: 'fire', glow: '255,125,30' },
  'Raging Firebrand': { wing: ['#0e141c', '#2a3442', '#55667a', '#a6b6c6'], body: ['#5a6a80', '#303b4c', '#12161e'], acc: '#ff6a3a', horn: '#56636e', hornTip: '#b4c0c8', eye: ['#ffe0c0', '#ff5a24'], fire: 'fire', glow: '255,96,44', hi: '#ff8a6a' },
  'Kadregrin the Infernal': { wing: ['#160a0e', '#42181a', '#98341e', '#ff9a3a'], body: ['#6a3a40', '#341c22', '#100a0e'], acc: '#ff7a1e', horn: '#7a3020', hornTip: '#ffb880', eye: ['#fff2b0', '#ff9a20'], fire: 'fire', glow: '255,128,36', big: true },
  'Whiteflame Protector': { wing: ['#12305a', '#2a62a0', '#6ab0ec', '#eaf8ff'], body: ['#4678a4', '#224468', '#0c1c34'], acc: '#bfe6ff', horn: '#2c5480', hornTip: '#c8e8ff', eye: ['#ffffff', '#9fd8ff'], fire: 'storm', glow: '96,176,255', hi: '#ffffff' },
  'Dune Drake': { wing: ['#56661e', '#98a844', '#d0d676', '#f8f2b4'], body: ['#c48c50', '#82542a', '#3c2410'], acc: '#f0c890', horn: '#7e4c2c', hornTip: '#dcae80', eye: ['#fff0c0', '#ffa040'], fire: 'sand', glow: '255,190,90' },
  'Mountain Drake': { wing: ['#3a2014', '#7e4a24', '#c4823e', '#f4be6c'], body: ['#80758c', '#494254', '#1d1924'], acc: '#d8a868', horn: '#4a4252', hornTip: '#d4a676', eye: ['#eaffd0', '#5cf09a'], fire: 'stone', glow: '130,240,160', big: true },
  'Mindsplitter': { wing: ['#3a0e3c', '#8a1e74', '#f048a8', '#ffc0e0'], body: ['#32489c', '#182458', '#080b20'], acc: '#ff5ab8', horn: '#a84688', hornTip: '#ffc8dc', eye: ['#eaffff', '#ff70c8'], fire: 'arcane', glow: '255,70,180', hi: '#ffa0d8' },
  'Harnessed Dragon': { wing: ['#2e4440', '#5a7470', '#92a8a4', '#d4e0d8'], body: ['#cfc7be', '#928a84', '#4c4646'], acc: '#e8c878', horn: '#8a7458', hornTip: '#efe4cc', eye: ['#fff8d8', '#ffd060'], fire: 'gold', glow: '255,215,130', line: '#3a3842' },
  'Fae Dragon': { wing: ['#a8286a', '#e65aa0', '#ff9ccc', '#ffe4f2'], body: ['#7cba62', '#34804c', '#10402a'], acc: '#ffd0ea', horn: '#9ac070', hornTip: '#e0f0b0', eye: ['#ffffff', '#c8ffd0'], fire: 'fae', glow: '255,165,215' },
  'The Empyrean': { wing: ['#6a6a98', '#a8a4cc', '#e2d6ea', '#fff4de'], body: ['#ece6de', '#aeacc2', '#606086'], acc: '#f0c0a0', horn: '#b07c74', hornTip: '#ffe4ba', eye: ['#ffffff', '#ffc8a0'], fire: 'cloud', glow: '255,205,185', line: '#2a3448', long: true },
  'Seraphic Wyvern': { wing: ['#4a2f66', '#8a64a8', '#caa8de', '#f8e8fc'], body: ['#32806a', '#143a30', '#071210'], acc: '#ffe070', horn: '#8a5020', hornTip: '#ffcf66', eye: ['#fffbe0', '#ffd840'], fire: 'gold', glow: '255,216,72' },
  'Eager Drakehound': { wing: ['#2a1438', '#5a2a5c', '#984a78', '#f0a0a0'], body: ['#704a80', '#38224e', '#140b1e'], acc: '#ff3a6a', horn: '#8a5a4a', hornTip: '#ecccaa', eye: ['#ffd0e0', '#ff3070'], fire: 'blood', glow: '255,54,104', small: true },
  'Perched Grimwyrm': { wing: ['#04100e', '#0c3430', '#16806a', '#6affc4'], body: ['#345454', '#162a2c', '#060c0c'], acc: '#50ffb4', horn: '#0f1d1d', hornTip: '#7a9a90', eye: ['#e0fff4', '#40ffb0'], fire: 'spirit', glow: '50,240,160' },
  'Direwing': { wing: ['#4a1c0c', '#a04018', '#e87a2e', '#ffc676'], body: ['#b88240', '#704a22', '#2c1a0e'], acc: '#ff8a3a', horn: '#1e1a1c', hornTip: '#746a6c', eye: ['#fff0c0', '#ff7020'], fire: 'fire', glow: '255,112,48' },
  'Inviolus Vox': { wing: ['#5a2a08', '#b06414', '#ffb83a', '#fff0b0'], body: ['#523a46', '#261b24', '#0b080b'], acc: '#ffc040', horn: '#8a5a14', hornTip: '#ffdc6a', eye: ['#fff6c0', '#ffc030'], fire: 'fire', glow: '255,160,44', long: true, big: true },
  'Gentle Gemdragon': { wing: ['#3c2a8a', '#7a5cc8', '#bca0f2', '#ffdaf6'], body: ['#f2eafc', '#bca8e0', '#6e56a4'], acc: '#a884ff', horn: '#3a229a', hornTip: '#a98eff', eye: ['#ffffff', '#b090ff'], fire: 'gem', glow: '196,130,255', line: '#2e2850' },
  'Eclipse Dragon': { wing: ['#4a1430', '#a02c50', '#f27c50', '#ffe494'], body: ['#c04470', '#702050', '#2a0c24'], acc: '#ffcc40', horn: '#b0741c', hornTip: '#ffe890', eye: ['#fffbe0', '#ffd040'], fire: 'gold', glow: '255,196,76', big: true },
  'Cloud Drake': { wing: ['#2a6a5a', '#6ab094', '#b8deb4', '#f0f8d4'], body: ['#529cbe', '#2e688a', '#123448'], acc: '#f4ead0', horn: '#8a7a5c', hornTip: '#f8ecca', eye: ['#ffffff', '#ffd070'], fire: 'cloud', glow: '222,246,236' },
  'Corrupted Dragon': { wing: ['#030c0c', '#0a2c2c', '#14786e', '#62ffdc'], body: ['#244444', '#102224', '#040a0a'], acc: '#40ffe0', horn: '#0c1818', hornTip: '#56807a', eye: ['#e0fffa', '#30ffe0'], fire: 'spirit', glow: '48,250,200', big: true },
  'Ocean Drake': { wing: ['#7a3a1c', '#d07c3c', '#f6bc76', '#fff2d0'], body: ['#38b0c0', '#18728a', '#0b3446'], acc: '#ffd070', horn: '#b0802c', hornTip: '#fae4a6', eye: ['#ffffff', '#ffb040'], fire: 'sea', glow: '130,226,255' }
};
// any other Dragon gets its domain's colors
const DRG_DOM = { Fury: 'Blazing Scorcher', Calm: 'Whiteflame Protector', Mind: 'Cloud Drake', Body: 'Fae Dragon', Chaos: 'Mindsplitter', Order: 'Harnessed Dragon' };
function drgPal(c) {
  const P = DRG[c && c.name] || DRG[DRG_DOM[c && c.dom && c.dom[0]]] || DRG['Blazing Scorcher'];
  const name = Object.keys(DRG).find(n => DRG[n] === P);
  return Object.assign({ name, line: '#0a0608', hi: P.acc, horn: '#c8a06a', fire: 'fire', glow: '255,120,30' }, P, { hornTip: P.hornTip || P.horn || '#c8a06a' });
}
function dragonSvg(id, P) {
  P = P || drgPal({ name: 'Elder Dragon' });
  const [w0, w1, w2, w3] = P.wing, [b0, b1, b2] = P.body, L = P.line, A = P.acc, H = P.hi;
  const wing = `<g class="wing"><path d="M226,146 L242,92 L214,44 L148,8 Q168,38 126,48 Q150,72 136,98 Q160,122 176,146 Z" fill="url(#wm${id})" stroke="${L}" stroke-width="2.2" stroke-linejoin="round"/>
    <path d="M214,44 L148,8 M214,44 L126,48 M214,44 L136,98 M226,146 L242,92 L214,44" fill="none" stroke="${L}" stroke-opacity=".8" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M214,44 L148,8 M214,44 L126,48 M214,44 L136,98 M242,92 L214,44" fill="none" stroke="${H}" stroke-width="1.2" stroke-opacity=".75" stroke-linecap="round"/>
    <path d="M200,70 Q178,60 160,40 M196,92 Q172,92 150,80 M206,118 Q180,122 160,118" fill="none" stroke="${A}" stroke-width="1" stroke-opacity=".6"/>
    <circle cx="214" cy="44" r="3.6" fill="${H}"/></g>`;
  // a fringe of spikes round the neck (the Elder's white mane, Kadregrin's burning one)
  const mane = P.mane ? `<path d="${Array.from({ length: 9 }, (x, k) => { const xx = 268 + k * 6.5, j = k % 2 ? 6 : 0; return `M${xx - 4},150 L${xx + 2},${133 - j} L${xx + 5},150 Z M${xx - 4},170 L${xx + 2},${187 + j} L${xx + 5},170 Z`; }).join(' ')}" fill="${P.mane}" stroke="${L}" stroke-width=".8" stroke-opacity=".6"/>
    <path d="M262,150 C280,140 302,142 316,150 L316,170 C302,178 280,180 262,170 Z" fill="${P.mane}" fill-opacity=".9"/>` : '';
  // glowing chevrons down the chest (the Elder's)
  const chev = P.chev ? [176, 196, 216, 236].map(x => `<path d="M${x},152 L${x + 12},160 L${x},168" fill="none" stroke="${A}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" filter="url(#gl${id})"/>`).join('') : '';
  const tail = P.long ? 'translate(158,160) scale(1.75,1.15) translate(-158,-160)' : '';
  return `<svg viewBox="0 0 400 320" aria-hidden="true"><defs>
    <linearGradient id="wm${id}" x1="1" y1="1" x2="0" y2="0"><stop offset="0" stop-color="${w0}"/><stop offset=".45" stop-color="${w1}"/><stop offset=".8" stop-color="${w2}" stop-opacity=".92"/><stop offset="1" stop-color="${w3}" stop-opacity=".85"/></linearGradient>
    <linearGradient id="bd${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${b0}"/><stop offset=".5" stop-color="${b1}"/><stop offset="1" stop-color="${b2}"/></linearGradient>
    <linearGradient id="hn${id}" x1="1" y1="0" x2="0" y2="0"><stop offset="0" stop-color="${P.horn}"/><stop offset="1" stop-color="${P.hornTip}"/></linearGradient>
    <radialGradient id="ey${id}"><stop offset="0" stop-color="${P.eye[0]}"/><stop offset=".5" stop-color="${P.eye[1]}"/><stop offset="1" stop-color="${P.eye[1]}" stop-opacity="0"/></radialGradient>
    <filter id="gl${id}" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="2.2" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>
    <g class="tail"><g transform="${tail}"><path d="M158,151 C122,146 96,168 62,163 C44,160 30,154 16,160 C30,166 44,167 62,170 C96,176 122,176 158,169 Z" fill="url(#bd${id})" stroke="${L}" stroke-width="1.5"/>
      <path d="M20,160 L-2,147 L8,160 L-2,173 Z" fill="${A}" stroke="${L}" stroke-width="1.2"/>
      <path d="M150,160 C120,157 96,165 64,165" fill="none" stroke="${A}" stroke-width="1.4" stroke-opacity=".8"/></g></g>
    ${wing}<g transform="translate(0,320) scale(1,-1)">${wing}</g>
    <path d="M152,160 C166,136 214,130 252,141 C268,146 278,153 284,160 C278,167 268,174 252,179 C214,190 166,184 152,160 Z" fill="url(#bd${id})" stroke="${L}" stroke-width="1.6"/>
    <path d="M244,148 C274,145 300,149 320,153 L320,167 C300,171 274,175 244,172 Z" fill="url(#bd${id})" stroke="${L}" stroke-width="1.4"/>
    ${mane}
    <path d="M334,151 C326,134 308,122 286,121 C300,130 314,141 324,153 Z M334,169 C326,186 308,198 286,199 C300,190 314,179 324,167 Z" fill="url(#hn${id})" stroke="${L}" stroke-width="1.2"/>
    <path d="M312,150 C326,145 344,147 356,153 L376,158 C379,160 379,160 376,162 L356,167 C344,173 326,175 312,170 Z" fill="url(#bd${id})" stroke="${L}" stroke-width="1.5"/>
    <path d="M200,156 C230,152 268,154 300,158 M200,164 C230,168 268,166 300,162" fill="none" stroke="${A}" stroke-width="1.1" stroke-opacity=".55"/>
    ${[70, 92, 114, 136, 160, 182, 204, 226, 248, 270, 292].map(x => `<path d="M${x},155.5 L${x + 7},160 L${x},164.5 Z" fill="${A}"/>`).join('')}
    ${chev}
    <ellipse cx="248" cy="138" rx="8" ry="4" fill="${b2}"/><ellipse cx="248" cy="182" rx="8" ry="4" fill="${b2}"/><ellipse cx="176" cy="142" rx="7" ry="3.5" fill="${b2}"/><ellipse cx="176" cy="178" rx="7" ry="3.5" fill="${b2}"/>
    <circle cx="350" cy="154" r="5" fill="url(#ey${id})"/><circle cx="350" cy="166" r="5" fill="url(#ey${id})"/>
    <path d="M372,159 L386,160 L372,161 Z" fill="${H}" class="breath"/></svg>`;
}
// where a dragon lands: its card, or failing that the place it went (battlefield or base), or the middle of the board
function drgTarget(uid) {
  const c = document.querySelector(`#app .cd[data-u="${uid}"]`), r = c && c.getBoundingClientRect(); if (r && r.width) return center(r);
  const o = S.G && S.G.O[uid], z = o && (o.zone === 'bf' ? document.querySelector(`#app .bf[data-bfi="${o.bf}"]`) : document.querySelector(`#app [data-lane="base${o.ctl}"]`));
  const zr = z && z.getBoundingClientRect(); if (zr && zr.width) return center(zr);
  const a = document.querySelector('#app .arena'), ar = a && a.getBoundingClientRect(); return ar && ar.width ? center(ar) : { x: innerWidth / 2, y: innerHeight / 2 };
}
const PHONE = () => Math.min(innerWidth, innerHeight) < 600;
const DRAGON_FLIGHT_SCALE = 0.72; // Ken, Dec 31: half the size of the dragons that were live before (the painted picture is wider than the old drawing)
const dragonRank = c => .5 + .4 * Math.min(1, Math.max(0, ((c && c.m) || 5) - 3) / 7); // 3 might .5, 10 might .9 (the Elder is 1)
// ?debug&fxslow=N plays the Elder Dragon flight and the particle effects N times slower (for checking them frame by frame)
const FX_SLOW = (/[?&]debug\b/.test(location.search) && +((/[?&]fxslow=(\d+)/.exec(location.search) || [])[1])) || 1;
function dragonFlightTime(elapsed, now, start, last) {
  const step = Math.min(0.05, (now - last) / 1000) / FX_SLOW;
  const wallTime = (now - start) / 1000 / FX_SLOW;
  return Math.max(elapsed + step, wallTime - 0.35);
}
function elderIntro(e, before) {
  try { sfxElder(); } catch (er) { /* sound is optional */ }
  if (RM()) return 0;
  const o = S.G && S.G.O[e.uid], P = drgPal(o ? card(o.c) : { name: 'Elder Dragon' }), phone = PHONE();
  const T_IN = 0.85, T_LOOP = 1.75, T_CLIMB = 0.5, T_DIVE = 0.4, T_ALL = T_IN + T_LOOP + T_CLIMB + T_DIVE, landMs = T_ALL * 1000 * FX_SLOW;
  S.elderHide = { uid: String(e.uid), until: Date.now() + landMs, gid: S.G.gid }; hideLanding();
  S.fxHold = Math.max(S.fxHold || 0, Date.now() + landMs + 900);
  const arena = document.querySelector('#app .arena'), A = arena ? arena.getBoundingClientRect() : { left: 0, top: 0, width: innerWidth, height: innerHeight };
  const C = center(A), Rx = Math.min(A.width / 2 + 40, innerWidth / 2 - 70), Ry = Math.min(A.height / 2 + 30, innerHeight / 2 - 60);
  const mine = e.by === S.me && !(S.net && S.net.role === 'spec') && !(S.mode === 'watch' && !S.net);
  const th0 = mine ? Math.PI / 2 : -Math.PI / 2, th1 = th0 + Math.PI * 2 * 0.92;
  const ell = th => ({ x: C.x + Math.cos(th) * Rx, y: C.y + Math.sin(th) * Ry }), tan = th => { const x = -Math.sin(th) * Rx, y = Math.cos(th) * Ry, l = Math.hypot(x, y); return { x: x / l, y: y / l }; };
  const E = ell(th0), tE = tan(th0), St = { x: E.x - tE.x * innerWidth * 0.55, y: mine ? innerHeight + 170 : -170 }, Q = { x: E.x - tE.x * Rx * 0.9, y: E.y - tE.y * Rx * 0.9 + (mine ? 60 : -60) };
  const L = ell(th1), tL = tan(th1), Pk = { x: L.x + (C.x - L.x) * 0.42, y: L.y + (C.y - L.y) * 0.42 }, Q2 = { x: L.x + tL.x * Rx * 0.55, y: L.y + tL.y * Rx * 0.55 };
  let T = drgTarget(e.uid);
  const bez = (a, q, b, u) => ({ x: (1 - u) * (1 - u) * a.x + 2 * (1 - u) * u * q.x + u * u * b.x, y: (1 - u) * (1 - u) * a.y + 2 * (1 - u) * u * q.y + u * u * b.y });
  function at(t) {
    if (t < T_IN) { const u = t / T_IN; return Object.assign(bez(St, Q, E, 1 - Math.pow(1 - u, 1.5)), { h: 1.2 - 0.2 * u }); }
    t -= T_IN; if (t < T_LOOP) { const u = t / T_LOOP; return Object.assign(ell(th0 + (th1 - th0) * u), { h: 1 + Math.sin(u * Math.PI * 4) * 0.04 }); }
    t -= T_LOOP; if (t < T_CLIMB) { const u = t / T_CLIMB, k = 1 - (1 - u) * (1 - u); return Object.assign(bez(L, Q2, Pk, k), { h: 1 + 0.5 * k }); }
    t -= T_CLIMB; const u = Math.min(1, t / T_DIVE), k = u * u; return { x: Pk.x + (T.x - Pk.x) * k, y: Pk.y + (T.y - Pk.y) * k, h: 1.5 * (1 - k) };
  }
  const box = document.createElement('div'); box.className = 'drgfx'; box.style.setProperty('--dg', P.glow);
  const W = Math.round(Math.max(240, Math.min(500, Math.min(innerWidth, innerHeight) * 0.46)));
  const sh = document.createElement('div'), dr = document.createElement('div'), nid = ++SVGN;
  sh.className = 'drg drgsh'; dr.className = 'drg'; sh.innerHTML = dragonSvg('s' + nid, P); dr.innerHTML = dragonSvg('d' + nid, P);
  for (const el of [sh, dr]) Object.assign(el.style, { width: W + 'px', height: W * 0.8 + 'px', marginLeft: -W / 2 + 'px', marginTop: -W * 0.4 + 'px' });
  const fly = PAINT.dragonOk(P.name) ? PAINT.flyer(P, P.name, W) : null; // the painted dragon, once its sheet is in
  if (fly) { box.classList.add('painted'); for (const [el, c] of [[sh, fly.shadow], [dr, fly.el]]) { el.innerHTML = ''; el.style.width = el.style.height = el.style.marginLeft = el.style.marginTop = '0px'; el.append(c); } fly.draw(0); PAINT.sky(P, landMs + 900 * FX_SLOW, .55); }
  box.append(sh, dr); document.body.appendChild(box);
  // Give short rendering hitches some slack and catch up when frames keep falling behind.
  const start = performance.now();
  let t = 0, last = start, ang = Math.atan2(E.y - St.y, E.x - St.x), diving = false;
  function frame(now) {
    t = dragonFlightTime(t, now, start, last); last = now;
    if (t >= T_ALL || !box.isConnected) { box.remove(); if (S.G && S.view === 'game') elderImpact(e, T, P); return; }
    T = drgTarget(e.uid);
    const p = at(t), q = at(Math.min(T_ALL - 0.001, t + 0.03)), want = Math.atan2(q.y - p.y, q.x - p.x);
    let d = want - ang; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; ang += d * Math.min(1, 0.25 + (t > T_IN + T_LOOP ? 0.3 : 0));
    const s = DRAGON_FLIGHT_SCALE * (0.6 + 0.4 * p.h), bank = Math.max(-0.35, Math.min(0.35, d * 3));
    dr.style.transform = `translate(${p.x}px,${p.y}px) rotate(${ang}rad) scale(${s.toFixed(3)},${(s * (1 - Math.abs(bank) * 0.25)).toFixed(3)})`;
    sh.style.transform = `translate(${p.x + p.h * 70}px,${p.y + p.h * 105}px) rotate(${ang}rad) scale(${(s * 0.92).toFixed(3)})`;
    sh.style.opacity = Math.max(0.12, 0.5 - p.h * 0.2).toFixed(2);
    if (fly) fly.draw(t, diving);
    if (!diving && t > T_IN + T_LOOP + T_CLIMB) { diving = true; dr.classList.add('dive'); sh.classList.add('dive'); }
    // its breath streams back from the jaws (the card's cold blue fire), sparks shed from the wings
    const mx = p.x + Math.cos(ang) * W * s * 0.44, my = p.y + Math.sin(ang) * W * s * 0.44, bx = -Math.cos(ang), by = -Math.sin(ang);
    FX.embers({ x: mx, y: my }, diving ? (phone ? 3 : 6) : (phone ? 1 : 2), { pal: P.fire, ang: Math.atan2(by, bx), spread: 0.5, sp0: 60, sp1: diving ? 420 : 220, g: -40, l0: 0.25, l1: 0.6, r0: 1.4, r1: 3.2 });
    if (Math.random() < (phone ? 0.25 : 0.5)) FX.embers({ x: p.x - Math.cos(ang) * W * s * 0.4, y: p.y - Math.sin(ang) * W * s * 0.4 }, 1, { pal: P.fire, sp0: 10, sp1: 60, g: -60, l0: 0.3, l1: 0.7 });
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  return landMs;
}
// every other Dragon: a quicker swoop in from its owner's side, a bank over the board and a drop onto its card,
// in its card's colors with a trail of its own element (fire, frost, sand, spirit light, petals...)
function dragonIntro(e) {
  if (RM()) return 0;
  const o = S.G && S.G.O[e.uid]; if (!o) return 0;
  const P = drgPal(card(o.c)), phone = PHONE();
  try { sfxDragon(P); } catch (er) { /* sound is optional */ }
  const T_IN = 0.75, T_ARC = 0.55, T_DROP = 0.32, T_ALL = T_IN + T_ARC + T_DROP, landMs = T_ALL * 1000 * FX_SLOW;
  S.elderHide = { uid: String(e.uid), until: Date.now() + landMs, gid: S.G.gid }; hideLanding();
  S.fxHold = Math.max(S.fxHold || 0, Date.now() + landMs + 400);
  const arena = document.querySelector('#app .arena'), A = arena ? arena.getBoundingClientRect() : { left: 0, top: 0, width: innerWidth, height: innerHeight };
  const C = center(A), mine = e.by === S.me && !(S.net && S.net.role === 'spec') && !(S.mode === 'watch' && !S.net), dir = mine ? 1 : -1;
  const side = (e.id % 2) ? 1 : -1; // alternate which side it comes in from
  let T = drgTarget(e.uid);
  const St = { x: C.x - side * innerWidth * 0.62, y: C.y + dir * innerHeight * 0.55 }, Q = { x: C.x - side * A.width * 0.1, y: C.y + dir * A.height * 0.35 };
  const M = { x: C.x + side * A.width * 0.28, y: C.y - dir * A.height * 0.18 }, Q2 = { x: C.x + side * A.width * 0.5, y: C.y + dir * A.height * 0.05 };
  const bez = (a, q, b, u) => ({ x: (1 - u) * (1 - u) * a.x + 2 * (1 - u) * u * q.x + u * u * b.x, y: (1 - u) * (1 - u) * a.y + 2 * (1 - u) * u * q.y + u * u * b.y });
  function at(t) {
    if (t < T_IN) { const u = t / T_IN, k = 1 - Math.pow(1 - u, 1.6); return Object.assign(bez(St, Q, M, k), { h: 1.1 }); }
    const R = { x: T.x + (Q2.x - T.x) * 0.45, y: T.y - dir * Math.min(140, A.height * 0.25) };
    t -= T_IN; if (t < T_ARC) { const u = t / T_ARC, k = u * (2 - u); return Object.assign(bez(M, Q2, R, k), { h: 1.1 + 0.25 * k }); }
    t -= T_ARC; const u = Math.min(1, t / T_DROP), k = u * u; return { x: R.x + (T.x - R.x) * k, y: R.y + (T.y - R.y) * k, h: 1.35 * (1 - k) };
  }
  const rank = dragonRank(card(o.c)), size = 0.15 + 0.23 * rank;
  const W = Math.round(Math.max(150, Math.min(phone ? 260 : 380, Math.min(innerWidth, innerHeight) * size)));
  const box = document.createElement('div'); box.className = 'drgfx'; box.style.setProperty('--dg', P.glow);
  const sh = document.createElement('div'), dr = document.createElement('div'), nid = ++SVGN;
  sh.className = 'drg drgsh'; dr.className = 'drg'; sh.innerHTML = dragonSvg('s' + nid, P); dr.innerHTML = dragonSvg('d' + nid, P);
  for (const el of [sh, dr]) Object.assign(el.style, { width: W + 'px', height: W * 0.8 + 'px', marginLeft: -W / 2 + 'px', marginTop: -W * 0.4 + 'px' });
  const fly = PAINT.dragonOk(P.name) ? PAINT.flyer(P, P.name, W) : null; // the painted dragon, once its sheet is in
  if (fly) { box.classList.add('painted'); for (const [el, c] of [[sh, fly.shadow], [dr, fly.el]]) { el.innerHTML = ''; el.style.width = el.style.height = el.style.marginLeft = el.style.marginTop = '0px'; el.append(c); } fly.draw(0); if (rank > .75) PAINT.sky(P, landMs + 500 * FX_SLOW, .34); }
  box.append(sh, dr); document.body.appendChild(box);
  const start = performance.now();
  let t = 0, last = start, ang = Math.atan2(Q.y - St.y, Q.x - St.x), dropping = false;
  function frame(now) {
    t = dragonFlightTime(t, now, start, last); last = now;
    if (t >= T_ALL || !box.isConnected) { box.remove(); if (S.G && S.view === 'game') dragonLand(e, T, P); return; }
    T = drgTarget(e.uid);
    const p = at(t), q = at(Math.min(T_ALL - 0.001, t + 0.03)), want = Math.atan2(q.y - p.y, q.x - p.x);
    let d = want - ang; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; ang += d * 0.35;
    const s = DRAGON_FLIGHT_SCALE * (0.6 + 0.4 * p.h);
    dr.style.transform = `translate(${p.x}px,${p.y}px) rotate(${ang}rad) scale(${s.toFixed(3)})`;
    sh.style.transform = `translate(${p.x + p.h * 50}px,${p.y + p.h * 80}px) rotate(${ang}rad) scale(${(s * 0.92).toFixed(3)})`;
    sh.style.opacity = Math.max(0.12, 0.45 - p.h * 0.2).toFixed(2);
    if (fly) fly.draw(t, dropping);
    if (!dropping && t > T_IN + T_ARC) { dropping = true; dr.classList.add('dive'); sh.classList.add('dive'); }
    if (Math.random() < (phone ? 0.5 : 1)) FX.embers({ x: p.x - Math.cos(ang) * W * s * 0.3, y: p.y - Math.sin(ang) * W * s * 0.3 }, phone ? 1 : 2, { pal: P.fire, ang: ang + Math.PI, spread: 0.7, sp0: 20, sp1: 140, g: -30, l0: 0.3, l1: 0.8, r0: 1.2, r1: 2.8 });
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  return landMs;
}
function dragonLand(e, T, P) {
  if (SCENES.ok() && PAINT.dragonOk(P.name)) { paintedLanding(e, T, P, dragonRank(S.G.O[e.uid] && card(S.G.O[e.uid].c))); return; }
  const phone = PHONE(), layer = document.createElement('div'); layer.className = 'fxl'; document.body.appendChild(layer); setTimeout(() => layer.remove(), 1400);
  layer.style.setProperty('--dg', P.glow);
  const r = document.createElement('div'); r.className = 'drgring'; Object.assign(r.style, { left: T.x + 'px', top: T.y + 'px' }); layer.appendChild(r);
  r.animate([{ scale: '0.2', opacity: 1 }, { scale: '3.2', opacity: 0 }], { duration: 700, easing: 'cubic-bezier(.15,.75,.3,1)', fill: 'both' });
  FX.embers(T, phone ? 22 : 48, { pal: P.fire, sp0: 60, sp1: 360, g: -100, l0: 0.5, l1: 1.2, r0: 1.3, r1: 3 });
  FX.dust(T, phone ? 4 : 8, { col: '120,110,100', rx: 26, ry: 16, sp0: 40, sp1: 160 });
  shake(document.querySelector('#app .table'), 280, P.big ? 6 : 3, 0);
  S.elderHide = null; showLanded();
  const c = document.querySelector(`#app .cd[data-u="${e.uid}"]`);
  if (c) c.animate([{ opacity: 1, scale: '1.3', filter: `brightness(2) drop-shadow(0 0 18px rgb(${P.glow}))` }, { scale: '.96', offset: 0.45 }, { scale: '1', filter: 'none' }], { duration: 700, easing: EASE });
  S.elderHide = null;
}
// keep the Elder Dragon card hidden until the dragon has landed on it, across re-renders
function hideLanding() {
  const H = S.elderHide; if (!H || !S.G || H.gid !== S.G.gid) { for (const el of document.querySelectorAll('#app .cd.landing')) el.classList.remove('landing'); return; }
  const left = H.until - Date.now() + 2500; if (left <= 0) { S.elderHide = null; showLanded(); return; } // a little slack: a slow frame stretches the flight
  const el = document.querySelector(`#app .cd[data-u="${H.uid}"]`); if (el && !el.classList.contains('back')) el.classList.add('landing');
  clearTimeout(S.landT); S.landT = setTimeout(() => { if (S.elderHide === H) S.elderHide = null; showLanded(); }, left + 400 * FX_SLOW); // in case the flight never finishes (tab in the background)
}
function showLanded() { for (const el of document.querySelectorAll('#app .cd.landing')) el.classList.remove('landing'); }
// the painted landing: explosion, roar, then the card stands clear
function paintedLanding(e, T, P, k) {
  const ms = SCENES.landed(T, P, P.name, k); S.fxHold = Math.max(S.fxHold || 0, Date.now() + ms + 200);
  shake(document.querySelector('#app .table'), k > .95 ? 480 : 300, 2 + 5 * k, 0);
  S.elderHide = null; showLanded();
  const c = document.querySelector(`#app .cd[data-u="${e.uid}"]`);
  if (c) c.animate([{ scale: '1.2', filter: `brightness(1.9) drop-shadow(0 0 22px rgb(${P.glow}))` }, { scale: '1', filter: `brightness(1.2) drop-shadow(0 0 14px rgb(${P.glow}))`, offset: 0.5 }, { scale: '1', filter: 'none' }], { duration: Math.max(700, ms), easing: EASE });
}
function elderImpact(e, T, P) {
  P = P || drgPal({ name: 'Elder Dragon' });
  if (SCENES.ok() && PAINT.dragonOk(P.name)) { paintedLanding(e, T, P, 1); return; }
  const layer = document.createElement('div'); layer.className = 'fxl'; layer.style.setProperty('--dg', P.glow); document.body.appendChild(layer); setTimeout(() => layer.remove(), 2400);
  const flash = document.createElement('div'); flash.className = 'fireflash'; Object.assign(flash.style, { '--x': T.x + 'px', '--y': T.y + 'px' }); layer.appendChild(flash);
  flash.animate([{ opacity: 0 }, { opacity: 1, offset: 0.08 }, { opacity: 0 }], { duration: 900, fill: 'forwards' });
  for (let k = 0; k < 3; k++) { const r = document.createElement('div'); r.className = 'firering'; Object.assign(r.style, { left: T.x + 'px', top: T.y + 'px' }); layer.appendChild(r); r.animate([{ scale: '0.2', opacity: 1 }, { scale: `${3.5 + k * 2.4}`, opacity: 0 }], { duration: 800 + k * 240, delay: k * 110, easing: 'cubic-bezier(.15,.75,.3,1)', fill: 'both' }); }
  const sz = 320, sc = document.createElement('div'); sc.className = 'scorch'; Object.assign(sc.style, { left: T.x - sz / 2 + 'px', top: T.y - sz / 2 + 'px', width: sz + 'px', height: sz + 'px' });
  const R = rng(e.id * 97 + 5);
  sc.innerHTML = `<svg width="${sz}" height="${sz}" viewBox="0 0 ${sz} ${sz}"><defs><radialGradient id="sc${e.id}"><stop offset="0" stop-color="#140800" stop-opacity=".85"/><stop offset=".55" stop-color="#3a1404" stop-opacity=".5"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient><filter id="sg${e.id}" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="2.4" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>
    <circle cx="${sz / 2}" cy="${sz / 2}" r="${sz * 0.32}" fill="url(#sc${e.id})"/><path class="crk" d="${cracks(R, sz / 2, sz / 2, 14, sz * 0.48, 10, 0.8)}" pathLength="1" fill="none" stroke="${P.hi}" stroke-width="2.6" stroke-linejoin="round" filter="url(#sg${e.id})"/></svg>`;
  layer.appendChild(sc); sc.animate([{ opacity: 1 }, { opacity: 1, offset: 0.55 }, { opacity: 0 }], { duration: 2200, fill: 'forwards' });
  FX.rocks(T, PHONE() ? 26 : 46, { hue: P.rock || 'molten', sp0: 80, sp1: 520, vz0: 450, vz1: 1150, r0: 2.5, r1: 10, stagger: 0.05 });
  FX.embers(T, PHONE() ? 60 : 110, { pal: P.fire, sp0: 80, sp1: 520, g: -120, l0: 0.6, l1: 1.6, r0: 1.4, r1: 3.4 });
  FX.sparks(T, PHONE() ? 24 : 46, { pal: P.fire, sp0: 420, sp1: 1100, g: 800 });
  FX.smoke(T, 16, { rx: 40, ry: 26, sp0: 30, sp1: 140, delay: 120, stagger: 0.3 });
  FX.dust(T, 10, { col: '90,60,40', rx: 30, ry: 20, sp0: 60, sp1: 220 });
  shake(document.querySelector('#app .table'), 600, 12, 0);
  S.elderHide = null; showLanded();
  const c = document.querySelector(`#app .cd[data-u="${e.uid}"]`);
  if (c) c.animate([{ opacity: 1, scale: '1.5', filter: `brightness(3) drop-shadow(0 0 24px rgb(${P.glow}))` }, { scale: '.94', filter: `brightness(1.4) drop-shadow(0 0 14px rgb(${P.glow}))`, offset: 0.4 }, { scale: '1', filter: 'none' }], { duration: 900, easing: EASE });
  S.elderHide = null;
}
// a card the Elder Dragon kills: his sigil brands it, then it burns away from several points at once
function burnFx(e, before, wait) {
  const b = before && before.m.get(String(e.uid)); if (!b || RM()) return;
  const g = document.createElement('div'); g.className = 'burnc'; g.innerHTML = b.html;
  Object.assign(g.style, { left: b.r.left + 'px', top: b.r.top + 'px', width: b.r.width + 'px', height: b.r.height + 'px' });
  const inner = g.firstElementChild; if (inner) { inner.style.width = '100%'; inner.style.height = '100%'; inner.style.transform = 'none'; inner.removeAttribute('data-u'); }
  document.body.appendChild(g);
  setTimeout(() => runBurn(g, b.r), Math.max(0, wait));
}
function runBurn(g, r) {
  try { sfxBurn(); } catch (er) { /* optional */ }
  const w = r.width, h = r.height, diag = Math.hypot(w, h), mid = center(r);
  const painted = SCENES.ok(); if (painted) SCENES.brand(r);
  const sig = document.createElement('div'); sig.className = 'sigil'; const ss = w * 1.1; if (painted) sig.style.display = 'none';
  Object.assign(sig.style, { left: mid.x - ss / 2 + 'px', top: mid.y - ss / 2 + 'px', width: ss + 'px', height: ss + 'px' });
  sig.innerHTML = `<svg viewBox="-50 -50 100 100"><circle r="44" fill="none" stroke="#7ff4ff" stroke-width="2.4"/><circle r="37" fill="none" stroke="#36d8ff" stroke-width="1.4" stroke-dasharray="5 4"/>
    ${Array.from({ length: 8 }, (x, k) => `<path transform="rotate(${k * 45})" d="M0,-44 L3,-38 L0,-35 L-3,-38 Z" fill="#c8faff"/>`).join('')}
    <path d="M-24,0 Q0,-20 24,0 Q0,20 -24,0 Z" fill="rgba(60,220,255,.25)" stroke="#bff8ff" stroke-width="2"/><path d="M0,-12 Q5,0 0,12 Q-5,0 0,-12 Z" fill="#18b8ff" stroke="#f0ffff" stroke-width="1"/></svg>`;
  document.body.appendChild(sig);
  sig.animate([{ opacity: 0, scale: '2.2', rotate: '-40deg' }, { opacity: 1, scale: '1', rotate: '0deg', offset: 0.28 }, { opacity: 1, scale: '1.04', offset: 0.5 }, { opacity: 0, scale: '1.25', rotate: '25deg' }], { duration: 900, easing: 'cubic-bezier(.2,.9,.3,1)', fill: 'forwards' }).onfinish = () => sig.remove();
  g.animate([{ translate: '0 0', filter: 'none' }, { translate: '-3px 1px', filter: 'brightness(1.8) saturate(.5)', offset: 0.1 }, { translate: '3px -1px', offset: 0.2 }, { translate: '-2px 0', offset: 0.3 }, { translate: '0 0', filter: 'grayscale(.7) brightness(.7) contrast(1.25)' }], { duration: 650, fill: 'forwards' });
  FX.embers(mid, 24, { pal: 'frost', box: { w, h }, sp0: 20, sp1: 120, g: -120, l0: 0.4, l1: 1 });
  const holes = [0, 1, 2].map(k => ({ x: w * (0.2 + Math.random() * 0.6), y: h * (k === 0 ? 0.75 : k === 1 ? 0.3 : 0.55) + (Math.random() - 0.5) * h * 0.2, v: diag * (0.8 + Math.random() * 0.5), d: 0.32 + k * 0.12 + Math.random() * 0.08 }));
  const edge = document.createElement('div'); edge.className = 'burnedge'; g.appendChild(edge);
  const t0 = performance.now();
  (function frame(now) {
    const t = (now - t0) / 1000; let done = true;
    const rs = holes.map(o => { const k = Math.max(0, t - o.d); const rr = k * o.v * (0.7 + k * 0.6); if (rr < diag * 1.15) done = false; return rr; });
    const masks = holes.map((o, i) => `radial-gradient(circle at ${o.x.toFixed(1)}px ${o.y.toFixed(1)}px, transparent ${rs[i].toFixed(1)}px, #000 ${(rs[i] + 5).toFixed(1)}px)`).join(',');
    g.style.webkitMaskImage = masks; g.style.maskImage = masks;
    edge.style.background = holes.map((o, i) => rs[i] <= 0 ? 'none' : `radial-gradient(circle at ${o.x.toFixed(1)}px ${o.y.toFixed(1)}px, transparent ${Math.max(0, rs[i] - 3).toFixed(1)}px, rgba(230,255,255,.95) ${rs[i].toFixed(1)}px, rgba(60,220,255,.9) ${(rs[i] + 4).toFixed(1)}px, rgba(10,50,110,.65) ${(rs[i] + 11).toFixed(1)}px, rgba(4,10,24,.35) ${(rs[i] + 22).toFixed(1)}px, transparent ${(rs[i] + 34).toFixed(1)}px)`).join(',');
    holes.forEach((o, i) => { if (rs[i] <= 0) return; for (let k = 0; k < 3; k++) { const a = Math.random() * Math.PI * 2, x = o.x + Math.cos(a) * rs[i], y = o.y + Math.sin(a) * rs[i]; if (x < 0 || y < 0 || x > w || y > h) continue;
      FX.embers({ x: r.left + x, y: r.top + y }, 1, { pal: 'frost', sp0: 10, sp1: 70, g: -150, l0: 0.4, l1: 1, r0: 1, r1: 2.4 }); if (Math.random() < 0.3) FX.ash({ x: r.left + x, y: r.top + y }, 1, {}); } });
    if (done || t > 2.6) { g.remove(); FX.smoke(mid, 6, { box: { w: w * 0.6, h: h * 0.6 }, r0: 10, r1: 22, a0: 0.6 }); FX.ash(mid, 14, { box: { w, h } }); return; }
    requestAnimationFrame(frame);
  })(t0);
}
/* ------------------------------------------------------------ sound: synthesized with Web Audio (no audio files) */
let AC = null, BUS = null;
function audio() {
  if (!S.sound || !(S.vol.master > 0)) return null;
  try { if (!AC) { const A = window.AudioContext || window.webkitAudioContext; if (!A) return null; AC = new A(); } if (AC.state === 'suspended') AC.resume(); } catch (e) { return null; }
  if (!BUS) { const m = AC.createGain(); m.connect(AC.destination); BUS = { master: m }; for (const k of VOLS.slice(1)) { BUS[k] = AC.createGain(); BUS[k].connect(m); } setVolumes(); }
  return AC;
}
/* volume sliders: everything, then one for each kind of sound; 0 to 1, squared so the slider feels even */
function setVolumes() {
  if (!BUS || !AC) return; const v = S.vol, t = AC.currentTime, sq = x => Math.max(0, Math.min(1, +x || 0)) ** 2;
  for (const k of VOLS) BUS[k].gain.setTargetAtTime(sq(v[k]) * (k === 'master' ? 1.4 : 1), t, 0.02);
}
const bus = k => (BUS && BUS[k]) || AC.destination;
document.addEventListener('pointerdown', () => { if (S.sound && (!AC || AC.state === 'suspended')) audio(); }, { capture: true, passive: true });
function noiseBuf(ctx, sec, brown) {
  const b = ctx.createBuffer(1, ctx.sampleRate * sec, ctx.sampleRate), d = b.getChannelData(0); let last = 0;
  for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; if (brown) { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; } else d[i] = w; }
  return b;
}
function sfxBaron() {
  const ctx = audio(); if (!ctx || ctx.state !== 'running' && ctx.state !== 'suspended') return;
  const t0 = ctx.currentTime + 0.03, up = t0 + 1.55;
  const out = ctx.createDynamicsCompressor(); out.threshold.value = -14; out.ratio.value = 6; const master = ctx.createGain(); master.gain.value = 0.55; out.connect(master); master.connect(bus('dragon'));
  const env = (g, pts) => { g.gain.setValueAtTime(0.0001, t0); for (const [t, v] of pts) g.gain.exponentialRampToValueAtTime(Math.max(v, 0.0001), t); };
  // digging: gritty scrapes
  { const n = ctx.createBufferSource(); n.buffer = noiseBuf(ctx, 1); const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 900; f.Q.value = 0.9; const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t0);
    for (let k = 0; k < 7; k++) { const t = t0 + 0.05 + k * 0.09 + Math.random() * 0.03; g.gain.exponentialRampToValueAtTime(0.35 + Math.random() * 0.25, t + 0.02); g.gain.exponentialRampToValueAtTime(0.02, t + 0.08); }
    n.connect(f); f.connect(g); g.connect(out); n.start(t0); n.stop(t0 + 0.9); }
  // burrowing: a rumble that builds under the table
  { const n = ctx.createBufferSource(); n.buffer = noiseBuf(ctx, 2.4, true); const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(90, t0 + 0.55); f.frequency.linearRampToValueAtTime(260, up); const g = ctx.createGain();
    env(g, [[t0 + 0.6, 0.05], [up - 0.05, 0.9], [up + 0.5, 0.25], [up + 1.6, 0.0001]]); n.connect(f); f.connect(g); g.connect(out); n.start(t0 + 0.5); n.stop(up + 1.7);
    const s = ctx.createOscillator(); s.type = 'sine'; s.frequency.setValueAtTime(38, t0 + 0.6); s.frequency.linearRampToValueAtTime(55, up); const sg = ctx.createGain(); env(sg, [[t0 + 0.65, 0.05], [up - 0.05, 0.5], [up + 0.4, 0.0001]]); s.connect(sg); sg.connect(out); s.start(t0 + 0.6); s.stop(up + 0.5); }
  // eruption: a deep boom with a burst of debris
  { const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(150, up); o.frequency.exponentialRampToValueAtTime(32, up + 0.9); const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, up); g.gain.exponentialRampToValueAtTime(1, up + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, up + 1.4); o.connect(g); g.connect(out); o.start(up); o.stop(up + 1.5);
    const n = ctx.createBufferSource(); n.buffer = noiseBuf(ctx, 1.5); const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(2400, up); f.frequency.exponentialRampToValueAtTime(200, up + 1.2); const ng = ctx.createGain(); ng.gain.setValueAtTime(0.0001, up); ng.gain.exponentialRampToValueAtTime(0.7, up + 0.01); ng.gain.exponentialRampToValueAtTime(0.0001, up + 1.3); n.connect(f); f.connect(ng); ng.connect(out); n.start(up); n.stop(up + 1.4); }
  // the beast's roar: growling saw voices through vowel-like filters
  { const shaper = ctx.createWaveShaper(); const cv = new Float32Array(512); for (let i = 0; i < 512; i++) { const x = i / 256 - 1; cv[i] = Math.tanh(x * 3); } shaper.curve = cv;
    const g = ctx.createGain(), r0 = up + 0.12; g.gain.setValueAtTime(0.0001, r0); g.gain.exponentialRampToValueAtTime(0.5, r0 + 0.18); g.gain.setValueAtTime(0.5, r0 + 0.8); g.gain.exponentialRampToValueAtTime(0.0001, r0 + 1.7);
    const f1 = ctx.createBiquadFilter(); f1.type = 'bandpass'; f1.frequency.setValueAtTime(520, r0); f1.frequency.linearRampToValueAtTime(380, r0 + 1.6); f1.Q.value = 3; const f2 = ctx.createBiquadFilter(); f2.type = 'bandpass'; f2.frequency.setValueAtTime(1150, r0); f2.frequency.linearRampToValueAtTime(800, r0 + 1.6); f2.Q.value = 5;
    const lfo = ctx.createOscillator(); lfo.frequency.value = 9; const lg = ctx.createGain(); lg.gain.value = 9; lfo.connect(lg);
    for (const [base, det] of [[92, 0], [93.5, 7], [46, -5]]) { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.detune.value = det; o.frequency.setValueAtTime(base * 1.25, r0); o.frequency.exponentialRampToValueAtTime(base, r0 + 0.3); o.frequency.exponentialRampToValueAtTime(base * 0.62, r0 + 1.7); lg.connect(o.frequency); o.connect(shaper); o.start(r0); o.stop(r0 + 1.8); }
    shaper.connect(f1); shaper.connect(f2); f1.connect(g); f2.connect(g); g.connect(out); lfo.start(r0); lfo.stop(r0 + 1.8); }
  // void shimmer: an eerie, detuned chord that fades out
  { const g = ctx.createGain(), s0 = up + 0.25; g.gain.setValueAtTime(0.0001, s0); g.gain.exponentialRampToValueAtTime(0.09, s0 + 0.3); g.gain.exponentialRampToValueAtTime(0.0001, s0 + 2.2);
    const trem = ctx.createOscillator(); trem.frequency.value = 6; const tg = ctx.createGain(); tg.gain.value = 0.04; trem.connect(tg); tg.connect(g.gain);
    for (const fq of [554, 831, 1109, 1175]) { const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.setValueAtTime(fq, s0); o.frequency.linearRampToValueAtTime(fq * 0.94, s0 + 2.2); o.connect(g); o.start(s0); o.stop(s0 + 2.3); }
    g.connect(out); trem.start(s0); trem.stop(s0 + 2.3); }
}
function sfxOut(ctx, vol, kind) { const out = ctx.createDynamicsCompressor(); out.threshold.value = -14; out.ratio.value = 6; const m = ctx.createGain(); m.gain.value = vol; out.connect(m); m.connect(bus(kind)); return out; }
// Elder Dragon: a roar as he arrives, heavy wingbeats on each downstroke, a rising scream into the dive, then the crash and fire
function sfxElder() {
  const ctx = audio(); if (!ctx) return;
  const t0 = ctx.currentTime + 0.03, land = t0 + 3.5, out = sfxOut(ctx, 0.55, 'dragon');
  // wingbeats
  for (let k = 0; k < 6; k++) {
    const t = t0 + 0.35 + k * 0.5, n = ctx.createBufferSource(); n.buffer = noiseBuf(ctx, 0.6, true); const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(220, t); f.frequency.linearRampToValueAtTime(700, t + 0.12); f.frequency.linearRampToValueAtTime(160, t + 0.45);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(1.1, t + 0.1); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.48); n.connect(f); f.connect(g); g.connect(out); n.start(t); n.stop(t + 0.55);
  }
  // roar: rough voices through shifting vowel filters, higher and hotter than Baron's
  { const shaper = ctx.createWaveShaper(), cv = new Float32Array(512); for (let i = 0; i < 512; i++) { const x = i / 256 - 1; cv[i] = Math.tanh(x * 4); } shaper.curve = cv;
    const r0 = t0 + 0.2, g = ctx.createGain(); g.gain.setValueAtTime(0.0001, r0); g.gain.exponentialRampToValueAtTime(0.45, r0 + 0.15); g.gain.setValueAtTime(0.45, r0 + 0.7); g.gain.exponentialRampToValueAtTime(0.0001, r0 + 1.4);
    const f1 = ctx.createBiquadFilter(); f1.type = 'bandpass'; f1.frequency.setValueAtTime(700, r0); f1.frequency.linearRampToValueAtTime(950, r0 + 0.4); f1.frequency.linearRampToValueAtTime(520, r0 + 1.3); f1.Q.value = 4;
    const f2 = ctx.createBiquadFilter(); f2.type = 'bandpass'; f2.frequency.setValueAtTime(1600, r0); f2.frequency.linearRampToValueAtTime(1100, r0 + 1.3); f2.Q.value = 6;
    const lfo = ctx.createOscillator(); lfo.frequency.value = 13; const lg = ctx.createGain(); lg.gain.value = 14; lfo.connect(lg);
    for (const [b, d] of [[150, 0], [152, 9], [75, -6]]) { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.detune.value = d; o.frequency.setValueAtTime(b * 0.8, r0); o.frequency.exponentialRampToValueAtTime(b * 1.15, r0 + 0.35); o.frequency.exponentialRampToValueAtTime(b * 0.7, r0 + 1.4); lg.connect(o.frequency); o.connect(shaper); o.start(r0); o.stop(r0 + 1.5); }
    const br = ctx.createBufferSource(); br.buffer = noiseBuf(ctx, 1.5); const bf = ctx.createBiquadFilter(); bf.type = 'bandpass'; bf.frequency.value = 1200; bf.Q.value = 0.8; const bg = ctx.createGain(); bg.gain.setValueAtTime(0.0001, r0); bg.gain.exponentialRampToValueAtTime(0.25, r0 + 0.2); bg.gain.exponentialRampToValueAtTime(0.0001, r0 + 1.4); br.connect(bf); bf.connect(bg); bg.connect(out); br.start(r0); br.stop(r0 + 1.5);
    shaper.connect(f1); shaper.connect(f2); f1.connect(g); f2.connect(g); g.connect(out); lfo.start(r0); lfo.stop(r0 + 1.5); }
  // the dive: wind rushing past, pitch climbing
  { const d0 = land - 0.55, n = ctx.createBufferSource(); n.buffer = noiseBuf(ctx, 0.7); const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 3; f.frequency.setValueAtTime(400, d0); f.frequency.exponentialRampToValueAtTime(2600, land); const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, d0); g.gain.exponentialRampToValueAtTime(0.6, land - 0.02); g.gain.exponentialRampToValueAtTime(0.0001, land + 0.05); n.connect(f); f.connect(g); g.connect(out); n.start(d0); n.stop(land + 0.1);
    const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.setValueAtTime(500, d0); o.frequency.exponentialRampToValueAtTime(1500, land); const og = ctx.createGain(); og.gain.setValueAtTime(0.0001, d0); og.gain.exponentialRampToValueAtTime(0.08, land - 0.05); og.gain.exponentialRampToValueAtTime(0.0001, land); o.connect(og); og.connect(out); o.start(d0); o.stop(land + 0.05); }
  // the crash: a deep boom, a crack of stone, then fire crackling
  { const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(130, land); o.frequency.exponentialRampToValueAtTime(28, land + 1); const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, land); g.gain.exponentialRampToValueAtTime(1, land + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, land + 1.3); o.connect(g); g.connect(out); o.start(land); o.stop(land + 1.4);
    const n = ctx.createBufferSource(); n.buffer = noiseBuf(ctx, 1.2); const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(5000, land); f.frequency.exponentialRampToValueAtTime(300, land + 0.9); const ng = ctx.createGain(); ng.gain.setValueAtTime(0.0001, land); ng.gain.exponentialRampToValueAtTime(0.85, land + 0.008); ng.gain.exponentialRampToValueAtTime(0.0001, land + 1); n.connect(f); f.connect(ng); ng.connect(out); n.start(land); n.stop(land + 1.1);
    crackle(ctx, out, land + 0.1, 1.6, 0.35); }
}
// a Dragon swooping in (original synth): three wingbeats, a short growl pitched to its size, a thump as it lands
function sfxDragon(P) {
  const ctx = audio(); if (!ctx) return;
  const t0 = ctx.currentTime + 0.03, land = t0 + 1.62, out = sfxOut(ctx, 0.4, 'dragon'), pitch = P && P.big ? 0.75 : P && P.small ? 1.4 : 1;
  for (let k = 0; k < 3; k++) {
    const t = t0 + 0.12 + k * 0.32, n = ctx.createBufferSource(); n.buffer = noiseBuf(ctx, 0.4, true); const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(260 * pitch, t); f.frequency.exponentialRampToValueAtTime(90, t + 0.3);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.9, t + 0.07); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.32); n.connect(f); f.connect(g); g.connect(out); n.start(t); n.stop(t + 0.4);
  }
  { const r0 = t0 + 0.55, g = ctx.createGain(); g.gain.setValueAtTime(0.0001, r0); g.gain.exponentialRampToValueAtTime(0.22, r0 + 0.08); g.gain.exponentialRampToValueAtTime(0.0001, r0 + 0.6);
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.setValueAtTime(800 * pitch, r0); f.frequency.linearRampToValueAtTime(500 * pitch, r0 + 0.5); f.Q.value = 4;
    for (const d of [0, 11]) { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.detune.value = d; o.frequency.setValueAtTime(170 * pitch, r0); o.frequency.exponentialRampToValueAtTime(95 * pitch, r0 + 0.55); o.connect(f); o.start(r0); o.stop(r0 + 0.62); }
    f.connect(g); g.connect(out); }
  { const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(110 * pitch, land); o.frequency.exponentialRampToValueAtTime(35, land + 0.45); const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, land); g.gain.exponentialRampToValueAtTime(0.9, land + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, land + 0.5); o.connect(g); g.connect(out); o.start(land); o.stop(land + 0.55);
    const n = ctx.createBufferSource(); n.buffer = noiseBuf(ctx, 0.4); const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(2400, land); f.frequency.exponentialRampToValueAtTime(200, land + 0.35); const ng = ctx.createGain(); ng.gain.setValueAtTime(0.35, land); ng.gain.exponentialRampToValueAtTime(0.0001, land + 0.38); n.connect(f); f.connect(ng); ng.connect(out); n.start(land); n.stop(land + 0.4); }
}
// scoring: a crystal tower breaking (original synth): a sharp crack, a falling energy zap, glass shards raining down and
// a low rumble; the winning point adds a rising rush, a deeper second blast and a long ringing tail
function sfxScore(big) {
  const ctx = audio(); if (!ctx) return;
  const now = ctx.currentTime; if (S.scoreSfxAt && now - S.scoreSfxAt < 0.25) return; S.scoreSfxAt = now; // several points at once share one sound
  const out = sfxOut(ctx, big ? 0.6 : 0.48, 'score'), t0 = now + 0.03 + (big ? 0.45 : 0);
  const eg = (g, t, a, peak, dec) => { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + dec); };
  if (big) { // the rush before the nexus goes
    const n = ctx.createBufferSource(); n.buffer = noiseBuf(ctx, 0.6); const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 2; f.frequency.setValueAtTime(300, now); f.frequency.exponentialRampToValueAtTime(3200, t0); const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now); g.gain.exponentialRampToValueAtTime(0.5, t0 - 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.05); n.connect(f); f.connect(g); g.connect(out); n.start(now); n.stop(t0 + 0.1);
  }
  // crack: a bright snap of noise and a few glassy pings
  { const n = ctx.createBufferSource(); n.buffer = noiseBuf(ctx, 0.15); const f = ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 2500; const g = ctx.createGain(); eg(g, t0, 0.003, 0.9, 0.09); n.connect(f); f.connect(g); g.connect(out); n.start(t0); n.stop(t0 + 0.15);
    for (const fq of [2093, 3371, 5179, 6950]) { const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = fq * (0.98 + Math.random() * 0.04); const g2 = ctx.createGain(); eg(g2, t0, 0.002, 0.16, 0.35 + Math.random() * 0.3); o.connect(g2); g2.connect(out); o.start(t0); o.stop(t0 + 0.8); } }
  // energy zap falling away
  { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(big ? 900 : 1200, t0 + 0.02); o.frequency.exponentialRampToValueAtTime(70, t0 + 0.6); const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = 8; f.frequency.setValueAtTime(3000, t0); f.frequency.exponentialRampToValueAtTime(160, t0 + 0.6);
    const g = ctx.createGain(); eg(g, t0 + 0.02, 0.01, 0.22, 0.6); o.connect(f); f.connect(g); g.connect(out); o.start(t0); o.stop(t0 + 0.75); }
  // shards: many tiny bright ticks, thick at first then thinning out
  const nShards = big ? 46 : 26;
  for (let k = 0; k < nShards; k++) { const tt = t0 + 0.04 + Math.pow(Math.random(), 1.8) * (big ? 1.1 : 0.7), p = ctx.createBufferSource(); p.buffer = noiseBuf(ctx, 0.04); const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 9; bp.frequency.value = 3000 + Math.random() * 5000;
    const g = ctx.createGain(); eg(g, tt, 0.002, 0.25 + Math.random() * 0.35, 0.03 + Math.random() * 0.05); p.connect(bp); bp.connect(g); g.connect(out); p.start(tt); p.stop(tt + 0.1);
    if (k % 4 === 0) { const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = 2500 + Math.random() * 4000; const g2 = ctx.createGain(); eg(g2, tt, 0.002, 0.05, 0.25); o.connect(g2); g2.connect(out); o.start(tt); o.stop(tt + 0.3); } }
  // rumble: a low boom and falling rubble
  const boom = (t, f0, vol, dur) => { const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(30, t + dur); const g = ctx.createGain(); eg(g, t, 0.015, vol, dur); o.connect(g); g.connect(out); o.start(t); o.stop(t + dur + 0.1);
    const n = ctx.createBufferSource(); n.buffer = noiseBuf(ctx, dur + 0.2, true); const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(600, t); f.frequency.exponentialRampToValueAtTime(90, t + dur); const ng = ctx.createGain(); eg(ng, t, 0.02, vol * 0.9, dur); n.connect(f); f.connect(ng); ng.connect(out); n.start(t); n.stop(t + dur + 0.2); };
  boom(t0 + 0.01, 110, big ? 0.9 : 0.7, big ? 1.1 : 0.8);
  if (big) {
    boom(t0 + 0.3, 80, 1, 1.8);
    const g = ctx.createGain(), s0 = t0 + 0.35; g.gain.setValueAtTime(0.0001, s0); g.gain.exponentialRampToValueAtTime(0.1, s0 + 0.2); g.gain.exponentialRampToValueAtTime(0.0001, s0 + 2.6);
    for (const fq of [220, 261.6, 329.6, 440, 523.3]) { const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.value = fq; o.detune.value = (Math.random() - .5) * 12; o.connect(g); o.start(s0); o.stop(s0 + 2.7); }
    g.connect(out);
  }
}
// fire crackle: a hiss with random sharp pops
function crackle(ctx, out, t, dur, vol) {
  const n = ctx.createBufferSource(); n.buffer = noiseBuf(ctx, dur + 0.1); const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 2500; const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol * 0.25, t + 0.1); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  n.connect(hp); hp.connect(g); g.connect(out); n.start(t); n.stop(t + dur + 0.1);
  for (let k = 0; k < Math.round(dur * 22); k++) { const tt = t + Math.random() * dur * 0.9, p = ctx.createBufferSource(); p.buffer = noiseBuf(ctx, 0.03); const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1500 + Math.random() * 4000; bp.Q.value = 2; const pg = ctx.createGain(); pg.gain.setValueAtTime(vol * (0.4 + Math.random()) * (1 - (tt - t) / dur), tt); pg.gain.exponentialRampToValueAtTime(0.0001, tt + 0.025); p.connect(bp); bp.connect(pg); pg.connect(out); p.start(tt); p.stop(tt + 0.03); }
}
// a card catching fire: the brand hisses on, a whoosh as it ignites, then it crackles away
function sfxBurn() {
  const ctx = audio(); if (!ctx) return;
  const now = ctx.currentTime; if (S.burnSfxAt && now - S.burnSfxAt < 0.12) return; S.burnSfxAt = now; // several at once share one sound
  const t0 = now + 0.02, out = sfxOut(ctx, 0.5, 'spell');
  { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(880, t0); o.frequency.exponentialRampToValueAtTime(220, t0 + 0.25); const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1400; f.Q.value = 5; const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(0.18, t0 + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.3); o.connect(f); f.connect(g); g.connect(out); o.start(t0); o.stop(t0 + 0.32); }
  { const t = t0 + 0.3, n = ctx.createBufferSource(); n.buffer = noiseBuf(ctx, 0.9); const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 1.2; f.frequency.setValueAtTime(300, t); f.frequency.exponentialRampToValueAtTime(1800, t + 0.35); f.frequency.exponentialRampToValueAtTime(600, t + 0.85); const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.7, t + 0.2); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.85); n.connect(f); f.connect(g); g.connect(out); n.start(t); n.stop(t + 0.9); }
  crackle(ctx, out, t0 + 0.35, 1.3, 0.45);
}
function burst(r, color, text) {
  if (RM()) return;
  const b = document.createElement('div'); b.className = 'burst'; b.textContent = text; b.style.color = color;
  Object.assign(b.style, { left: (r.left + r.width / 2) + 'px', top: (r.top + r.height * 0.35) + 'px' });
  document.body.appendChild(b);
  b.animate([{ opacity: 0, transform: 'translate(-50%,0) scale(.6)' }, { opacity: 1, transform: 'translate(-50%,-18px) scale(1.15)', offset: 0.3 }, { opacity: 0, transform: 'translate(-50%,-46px) scale(1)' }], { duration: 900, easing: 'ease-out', fill: 'forwards' }).onfinish = () => b.remove();
}
/* ------------------------------------------------------------ particle effects
   One canvas over the table draws every spark, shard and glow. It only runs while something is on screen, keeps to a few
   hundred particles, and does nothing when Animations are off or the device asks for less motion. */
const DOMC = { Fury: '#ff5a47', Calm: '#4fd27f', Mind: '#4d9bff', Body: '#ff9a3a', Chaos: '#b06cff', Order: '#ffcc33', Colorless: '#c9d6d4' };
const domCol = c => DOMC[(c && c.dom && c.dom[0]) || 'Colorless'] || DOMC.Colorless;
const PFX = { cv: null, x: null, ps: [], raf: 0, last: 0, dpr: 1 };
function pfxCtx() {
  if (PFX.cv && PFX.cv.isConnected) return PFX.x;
  if (PFX.off === undefined) PFX.off = /jsdom/i.test(navigator.userAgent); // the test runner's DOM has no canvas
  if (PFX.off) return null;
  const cv = document.createElement('canvas'); cv.className = 'pfx'; cv.setAttribute('aria-hidden', 'true');
  let x = null; try { x = cv.getContext('2d'); } catch (e) { x = null; }
  if (!x) { PFX.off = true; return null; }
  document.body.appendChild(cv); PFX.cv = cv; PFX.x = x; pfxSize();
  if (!PFX.rs) { PFX.rs = true; addEventListener('resize', pfxSize); }
  return PFX.x;
}
function pfxSize() { if (!PFX.cv) return; PFX.dpr = Math.min(window.devicePixelRatio || 1, innerWidth < 700 ? 1.5 : 2); PFX.cv.width = innerWidth * PFX.dpr; PFX.cv.height = innerHeight * PFX.dpr; }
const PFX_MAX = () => innerWidth < 700 ? 260 : 480;
function pAdd(p) {
  if (RM() || !pfxCtx()) return;
  const now = performance.now();
  PFX.ps.push(Object.assign({ vx: 0, vy: 0, g: 0, drag: 0.94, size: 3, life: 600, a: 1, shape: 'dot', grow: 0, rot: 0, vr: 0 }, p, { born: now + (p.delay || 0) * FX_SLOW, life: (p.life || 600) * FX_SLOW }));
  const over = PFX.ps.length - PFX_MAX(); if (over > 0) { let n = over; PFX.ps = PFX.ps.filter(q => q.keep || n-- <= 0); } // the big painted pictures stay, small sparks make room
  if (!PFX.raf) { PFX.last = now; PFX.raf = requestAnimationFrame(pTick); }
}
function pTick(now) {
  const x = PFX.x, d = PFX.dpr, cv = PFX.cv; if (!x || !cv.isConnected) { PFX.raf = 0; PFX.ps = []; return; }
  const dt = Math.min(48, now - PFX.last) / 16.67 / FX_SLOW; PFX.last = now;
  // additive glow reads on the dark table; on the light table it washes out to white, so particles paint normally there
  const th = document.documentElement.dataset.theme; PFX.dark = th ? th === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
  x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, cv.width, cv.height); x.setTransform(d, 0, 0, d, 0, 0);
  const keep = [];
  for (const p of PFX.ps) {
    if (now < p.born) { keep.push(p); continue; }
    const age = now - p.born; if (age >= p.life) { if (p.end) p.end(p); continue; }
    const k = age / p.life;
    if (p.path) { const t = p.ease ? p.ease(k) : k, [a, c, b] = p.path, u = 1 - t; p.x = u * u * a.x + 2 * u * t * c.x + t * t * b.x; p.y = u * u * a.y + 2 * u * t * c.y + t * t * b.y; if (p.trail && Math.random() < 0.9) pAdd({ x: p.x, y: p.y, vx: (Math.random() - .5) * .8, vy: (Math.random() - .5) * .8, size: p.size * .55, life: 340, color: p.color }); }
    else if (p.orbit) { p.ang += p.va * dt; p.rad = Math.max(0, p.rad + (p.vrad || 0) * dt); p.x = p.cx + Math.cos(p.ang) * p.rad; p.y = p.cy + Math.sin(p.ang) * p.rad * (p.squash || 1); }
    else { p.vx *= Math.pow(p.drag, dt); p.vy = p.vy * Math.pow(p.drag, dt) + p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; }
    p.rot += p.vr * dt;
    const fade = p.fadeIn && k < p.fadeIn ? k / p.fadeIn : 1 - Math.pow(k, p.hold || 1.6);
    x.globalAlpha = Math.max(0, Math.min(1, p.a * fade));
    x.globalCompositeOperation = p.solid || !PFX.dark ? 'source-over' : 'lighter';
    const s = Math.max(0.1, p.size * (1 + p.grow * k));
    if (PAINT.part(x, p, k, s, now, PFX.dark)) { keep.push(p); continue; }
    if (p.shape === 'art') continue; // its sheet isn't in yet
    x.fillStyle = x.strokeStyle = p.color;
    switch (p.shape) {
      case 'spark': { const len = Math.min(26, 2 + Math.hypot(p.vx, p.vy) * 3.2) * (p.len || 1); const an = Math.atan2(p.vy, p.vx); x.lineCap = 'round'; x.lineWidth = s; x.beginPath(); x.moveTo(p.x, p.y); x.lineTo(p.x - Math.cos(an) * len, p.y - Math.sin(an) * len); x.stroke(); break; }
      case 'ring': { const r = p.r0 + (p.r1 - p.r0) * (1 - Math.pow(1 - k, 3)); x.lineWidth = Math.max(0.5, p.size * (1 - k)); x.beginPath(); x.ellipse(p.x, p.y, r, r * (p.squash || 1), 0, 0, Math.PI * 2); x.stroke(); break; }
      case 'shard': { x.save(); x.translate(p.x, p.y); x.rotate(p.rot); x.beginPath(); x.moveTo(-s, -s * .6); x.lineTo(s * 1.1, -s * .2); x.lineTo(s * .2, s); x.closePath(); x.fill(); x.globalAlpha *= .6; x.strokeStyle = '#fff'; x.lineWidth = .8; x.stroke(); x.restore(); break; }
      case 'smoke': { const gr = x.createRadialGradient(p.x, p.y, 0, p.x, p.y, s); gr.addColorStop(0, p.color); gr.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = gr; x.beginPath(); x.arc(p.x, p.y, s, 0, Math.PI * 2); x.fill(); break; }
      case 'glyph': { x.font = `800 ${s}px "Barlow Condensed","Arial Narrow",sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.shadowColor = p.color; x.shadowBlur = 10; x.fillText(p.ch, p.x, p.y); x.shadowBlur = 0; break; }
      case 'slash': { const t = Math.min(1, k * 3.2), ax = p.x1 + (p.x2 - p.x1) * Math.max(0, t - .55), ay = p.y1 + (p.y2 - p.y1) * Math.max(0, t - .55), bx = p.x1 + (p.x2 - p.x1) * t, by = p.y1 + (p.y2 - p.y1) * t; x.lineCap = 'round'; x.shadowColor = p.color; x.shadowBlur = 16; x.lineWidth = p.size * (1 - k * .6); x.beginPath(); x.moveTo(ax, ay); x.lineTo(bx, by); x.stroke(); x.strokeStyle = '#fff'; x.lineWidth = p.size * .35 * (1 - k); x.beginPath(); x.moveTo(ax, ay); x.lineTo(bx, by); x.stroke(); x.shadowBlur = 0; break; }
      case 'sigil': { x.save(); x.translate(p.x, p.y); x.rotate(p.rot); const r = p.r0 * (0.6 + 0.4 * Math.min(1, k * 4)); x.lineWidth = 2; x.shadowColor = p.color; x.shadowBlur = 14; x.beginPath(); x.arc(0, 0, r, 0, Math.PI * 2); x.stroke(); x.lineWidth = 1.2; x.beginPath(); x.arc(0, 0, r * .72, 0, Math.PI * 2); x.stroke(); for (let i = 0; i < 6; i++) { const an = i * Math.PI / 3; x.beginPath(); x.moveTo(Math.cos(an) * r * .72, Math.sin(an) * r * .72); x.lineTo(Math.cos(an + Math.PI * 2 / 3) * r * .72, Math.sin(an + Math.PI * 2 / 3) * r * .72); x.stroke(); x.beginPath(); x.arc(Math.cos(an) * r, Math.sin(an) * r, 2.6, 0, Math.PI * 2); x.fill(); } x.shadowBlur = 0; x.restore(); break; }
      case 'line': { const w = p.size * (1 - k * .7); x.lineCap = 'round'; x.shadowColor = p.color; x.shadowBlur = 18; x.lineWidth = w; x.beginPath(); x.moveTo(p.x1, p.y1); x.lineTo(p.x2, p.y2); x.stroke(); x.strokeStyle = '#fff'; x.lineWidth = w * .35; x.beginPath(); x.moveTo(p.x1, p.y1); x.lineTo(p.x2, p.y2); x.stroke(); x.shadowBlur = 0; break; }
      case 'zap': { x.lineCap = 'round'; x.lineJoin = 'round'; x.shadowColor = p.color; x.shadowBlur = 14; for (const [lw, col] of [[p.size, p.color], [p.size * .35, '#fff']]) { x.strokeStyle = col; x.lineWidth = lw; x.beginPath(); p.pts.forEach((q, i) => i ? x.lineTo(q.x, q.y) : x.moveTo(q.x, q.y)); x.stroke(); } x.shadowBlur = 0; break; }
      case 'beam': { const gr = x.createLinearGradient(p.x, p.y + p.h / 2, p.x, p.y - p.h / 2); gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(.35, p.color); gr.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = gr; x.fillRect(p.x - s / 2, p.y - p.h / 2, s, p.h); break; }
      default: { const gr = x.createRadialGradient(p.x, p.y, 0, p.x, p.y, s * 2.2); gr.addColorStop(0, '#fff'); gr.addColorStop(.25, p.color); gr.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = gr; x.beginPath(); x.arc(p.x, p.y, s * 2.2, 0, Math.PI * 2); x.fill(); }
    }
    keep.push(p);
  }
  PFX.ps = keep;
  if (keep.length) PFX.raf = requestAnimationFrame(pTick);
  else { PFX.raf = 0; x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, cv.width, cv.height); }
}
// a rune's own colour, read from its domain
function runeCol(el) { const m = /--(Fury|Calm|Mind|Body|Chaos|Order|Colorless)/.exec(el.getAttribute('style') || ''); return DOMC[m ? m[1] : 'Colorless']; }
// exhausting a rune lets off a little smoke; readying it gives a spark in its colour
function runeTap(el, exh) { const c = mid(el.getBoundingClientRect()); if (exh) pAdd({ shape: 'smoke', solid: true, x: c.x, y: c.y, vy: -.5, size: 6, grow: 1.4, life: 420, color: 'rgba(160,170,170,.4)' }); else pSparks(c, runeCol(el), 7, { speed: 3.5, g: 0 }); }
const rnd = (a, b) => a + Math.random() * (b - a);
const mid = r => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 });
const lite = () => innerWidth < 700 ? 0.6 : 1; // fewer particles on phones
/* a burst of sparks flying out from a point */
function pSparks(pt, color, n, o) {
  o = o || {}; n = Math.round(n * lite());
  for (let i = 0; i < n; i++) { const an = (o.angle !== undefined ? o.angle + rnd(-(o.spread || Math.PI), o.spread || Math.PI) : rnd(0, Math.PI * 2)), sp = rnd(o.min || 2, o.speed || 7); pAdd({ x: pt.x + rnd(-(o.jx || 0), o.jx || 0), y: pt.y + rnd(-(o.jy || 0), o.jy || 0), vx: Math.cos(an) * sp, vy: Math.sin(an) * sp, g: o.g !== undefined ? o.g : 0.12, drag: 0.9, shape: 'spark', size: o.size || 2, life: rnd(320, o.life || 620), color: Math.random() < (o.white || 0.25) ? '#fff' : color, delay: o.delay || 0 }); }
}
/* soft motes drifting up (buffs, Empower, XP) or down (might loss) */
function pMotes(r, color, n, dir, o) {
  o = o || {}; n = Math.round(n * lite());
  for (let i = 0; i < n; i++) pAdd({ x: rnd(r.left + r.width * .12, r.right - r.width * .12), y: dir < 0 ? rnd(r.top + r.height * .45, r.bottom) : rnd(r.top, r.top + r.height * .5), vx: rnd(-.3, .3), vy: dir * rnd(1, 2.6), g: dir * -0.01, drag: 0.985, size: rnd(1.6, o.size || 3.2), life: rnd(500, o.life || 950), color: Math.random() < .2 ? '#fff' : color, delay: rnd(0, o.spread || 220), fadeIn: .15 });
  if (o.ch) for (let i = 0; i < Math.max(1, Math.round(3 * lite())); i++) pAdd({ shape: 'glyph', ch: o.ch, x: r.left + r.width * (.25 + .25 * i), y: dir < 0 ? r.bottom - r.height * .3 : r.top + r.height * .25, vy: dir * 1.4, drag: .97, size: Math.min(26, r.width * .2), life: 700, color, delay: i * 90, fadeIn: .2 });
}
/* something lands: a flat shockwave, a bright flash and sparks in its colour */
function pImpact(r, color, power) {
  if (!r) return; const p = power || 1, c = mid(r), w = Math.max(r.width, r.height);
  pAdd({ shape: 'ring', x: c.x, y: r.bottom - r.height * .08, r0: w * .2, r1: w * .75 * p, squash: .38, size: 5 * p, life: 560, color });
  pAdd({ shape: 'ring', x: c.x, y: c.y, r0: w * .25, r1: w * .62 * p, size: 3, life: 480, color: '#fff', a: .7 });
  pAdd({ x: c.x, y: c.y, size: w * .16 * p, life: 260, color, a: .8 });
  pSparks({ x: c.x, y: r.bottom - r.height * .1 }, color, 14 * p, { angle: -Math.PI / 2, spread: 1.25, speed: 6.5 * p, g: .22, jx: r.width * .35 });
  for (let i = 0; i < 6 * lite(); i++) pAdd({ shape: 'smoke', solid: true, x: c.x + rnd(-r.width * .5, r.width * .5), y: r.bottom - rnd(0, 6), vx: rnd(-1.4, 1.4), vy: rnd(-.6, -.1), drag: .96, size: rnd(8, 16), grow: 1.2, life: rnd(500, 800), color: 'rgba(200,215,212,.32)', a: .9 });
}
/* a card breaks apart: shards in its colour fall away and a little smoke rises */
function pShatter(r, color) {
  if (!r) return; const c = mid(r), cols = [color, color, '#ffffff', 'rgba(40,40,48,1)'], n = Math.round(22 * lite());
  for (let i = 0; i < n; i++) { const px = rnd(r.left, r.right), py = rnd(r.top, r.bottom), an = Math.atan2(py - c.y, px - c.x); pAdd({ shape: 'shard', solid: true, x: px, y: py, vx: Math.cos(an) * rnd(1.5, 5), vy: Math.sin(an) * rnd(1, 4) - 2, g: .28, drag: .97, size: rnd(3, Math.max(5, r.width * .09)), rot: rnd(0, 6), vr: rnd(-.3, .3), life: rnd(600, 950), color: cols[i % cols.length], hold: 2.4 }); }
  pAdd({ x: c.x, y: c.y, size: r.width * .3, life: 240, color: '#fff', a: .7 });
  pSparks(c, color, 16, { speed: 7, white: .4 });
  for (let i = 0; i < 7 * lite(); i++) pAdd({ shape: 'smoke', solid: true, x: c.x + rnd(-r.width * .3, r.width * .3), y: c.y + rnd(-r.height * .2, r.height * .2), vx: rnd(-.5, .5), vy: rnd(-1.5, -.5), drag: .97, size: rnd(10, 20), grow: 1.5, life: rnd(700, 1100), color: 'rgba(60,62,70,.45)', delay: rnd(60, 200) });
}
/* a fast slash across a card, with sparks where it cuts */
function pSlash(r, color, w) {
  if (!r) return; const dir = Math.random() < .5 ? 1 : -1, x1 = r.left + r.width * (dir > 0 ? .05 : .95), x2 = r.left + r.width * (dir > 0 ? .95 : .05), y1 = r.top + r.height * .15, y2 = r.bottom - r.height * .2;
  pAdd({ shape: 'slash', x1, y1, x2, y2, x: 0, y: 0, size: w || 7, life: 380, color });
  pSparks(mid(r), color, 14, { angle: Math.atan2(y2 - y1, x2 - x1), spread: .6, speed: 8, g: .15, white: .45 });
}
/* an orb flies from one place to another, trailing sparks, then calls back on arrival */
function pFly(a, b, color, o) {
  if (!a || !b) return; o = o || {};
  const lift = o.lift !== undefined ? o.lift : Math.min(160, Math.hypot(b.x - a.x, b.y - a.y) * .35);
  pAdd({ x: a.x, y: a.y, path: [a, { x: (a.x + b.x) / 2 + rnd(-30, 30), y: Math.min(a.y, b.y) - lift }, b], ease: k => k < .5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2, trail: true, size: o.size || 5, life: o.ms || 650, color, delay: o.delay || 0, hold: 8, end: o.end });
}
/* the win screen: a few fireworks rise from the bottom and burst in the winner's colours */
function winFireworks(cols) {
  if (RM() || !pfxCtx()) return;
  const W = innerWidth, H = innerHeight, n = innerWidth < 700 ? 5 : 8;
  for (let i = 0; i < n; i++) {
    const col = cols[i % cols.length], a = { x: W * rnd(.2, .8), y: H + 10 }, b = { x: W * rnd(.12, .88), y: H * rnd(.12, .42) };
    pFly(a, b, col, { ms: rnd(650, 900), size: 3.5, lift: 0, delay: i * 260 + rnd(0, 120), end: () => {
      if (!SCENES.ok()) pAdd({ shape: 'ring', x: b.x, y: b.y, r0: 6, r1: rnd(70, 110), size: 3, life: 620, color: col });
      pAdd({ x: b.x, y: b.y, size: 16, grow: 1.2, life: 260, color: '#fff' });
      pSparks(b, col, 34, { speed: 7.5, min: 2.5, g: 0.07, life: 1100, white: .08, size: 2.4 });
      if (SCENES.ok()) { SCENES.art('rays', b, 330, 620, col, { add: true, w0: 60, fin: 0, fout: .7, rot: rnd(0, 6) }); SCENES.art('boom', b, rnd(170, 250), 760, col, { fin: 0, rot: rnd(0, 6) }); }
    } });
  }
}
/* a revealed card: rings open outward from just beyond its corners and sparks fly off its edges, so nothing crosses the card itself */
function revealHalo(r, color) {
  const c = mid(r), R = Math.hypot(r.width, r.height) / 2;
  pAdd({ shape: 'ring', x: c.x, y: c.y, r0: R * .98, r1: R * 1.45, size: 4, life: 900, color, delay: 60 });
  pAdd({ shape: 'ring', x: c.x, y: c.y, r0: R * 1.02, r1: R * 1.25, size: 2, life: 700, color: '#fff', a: .6, delay: 160 });
  const n = Math.round(22 * lite());
  for (let i = 0; i < n; i++) {
    const side = i % 4, t = Math.random(), x = side < 2 ? r.left + t * r.width : side === 2 ? r.left : r.right, y = side === 0 ? r.top : side === 1 ? r.bottom : r.top + t * r.height;
    const an = Math.atan2(y - c.y, x - c.x) + rnd(-.35, .35), sp = rnd(2.5, 6.5);
    pAdd({ x, y, vx: Math.cos(an) * sp, vy: Math.sin(an) * sp, drag: .9, shape: 'spark', size: 2, life: rnd(380, 640), color: Math.random() < .25 ? '#fff' : color, delay: 100 + rnd(0, 120) });
  }
}
/* little stars wheel round a stunned unit's head */
function pStun(r) {
  if (!r) return; const c = mid(r);
  for (let i = 0; i < 5; i++) pAdd({ shape: 'glyph', ch: '✦', orbit: true, cx: c.x, cy: r.top + r.height * .18, rad: r.width * .36, squash: .35, ang: i * Math.PI * 2 / 5, va: .12, size: 14, life: 1100, color: i % 2 ? '#bcd6ff' : '#ffe680', fadeIn: .1 });
  pAdd({ shape: 'ring', x: c.x, y: c.y, r0: r.width * .3, r1: r.width * .8, size: 3, life: 500, color: '#8fb7ff' });
}
/* a summoning swirl for tokens: motes spiral in and pop */
function pPortal(r, color) {
  if (!r) return; const c = mid(r), n = Math.round(20 * lite());
  for (let i = 0; i < n; i++) pAdd({ orbit: true, cx: c.x, cy: c.y, rad: r.width * rnd(.55, .9), vrad: -r.width * .012, ang: rnd(0, 6.3), va: .16, size: rnd(1.6, 3), life: rnd(450, 650), color: i % 3 ? color : '#fff', fadeIn: .2 });
  pAdd({ shape: 'ring', x: c.x, y: c.y, r0: 4, r1: r.width * .85, size: 4, life: 520, color, delay: 380 });
  pSparks(c, color, 12, { speed: 5, delay: 380, g: 0 });
}
/* a turning rune circle, for spells, Predict and other card magic */
function pSigil(pt, color, size, o) {
  o = o || {};
  pAdd({ shape: 'sigil', x: pt.x, y: pt.y, r0: size, vr: .045, life: o.ms || 900, color, delay: o.delay || 0, fadeIn: .15, hold: 3 });
  pAdd({ x: pt.x, y: pt.y, size: size * .35, life: (o.ms || 900) * .8, color, a: .5, delay: o.delay || 0, fadeIn: .2 });
}
/* a column of rising light and embers (Empower, scoring at a battlefield) */
function pColumn(r, color, o) {
  if (!r) return; o = o || {}; const c = mid(r);
  pAdd({ shape: 'beam', x: c.x, y: c.y - r.height * .2, h: r.height * (o.h || 1.8), size: r.width * (o.w || .7), life: o.ms || 700, color, a: .55, fadeIn: .25 });
  pMotes(r, color, o.n || 18, -1, { life: 1000, size: 3.4 });
}
/* the whole table jolts a little */
function pShake(px) {
  if (RM()) return; const el = document.querySelector('#app .table') || document.querySelector('#app main'); if (!el) return;
  const a = px || 4; el.animate([{ translate: '0 0' }, { translate: `${a}px ${-a * .5}px` }, { translate: `${-a * .8}px ${a * .4}px` }, { translate: `${a * .4}px ${a * .3}px` }, { translate: '0 0' }], { duration: 260, easing: 'ease-out' });
}

/* ------------------------------------------------------------ spell animations
   Every spell plays its own effect as it resolves: a style picked from its name and what it does (a meteor, a beam, a
   slash, a ward ...), coloured by an element read from its name or by its domains. All of these are original effects made
   for Rift Engine. They follow the Animations setting (pAdd draws nothing when it's off) and use fewer particles on phones. */
const SP_EL = {
  fire: ['#ff6a2a', '#ffd27a'], frost: ['#6fe3ff', '#e9fdff'], void: ['#9b5cff', '#e3ccff'], holy: ['#ffd24a', '#fff5cc'],
  storm: ['#76a8ff', '#ffffff'], moon: ['#aebcff', '#f3f5ff'], wind: ['#a9f2dc', '#ffffff'], nature: ['#55dd85', '#e1ffd6'],
  blood: ['#e8304c', '#ffa3b0'], tech: ['#ffae3c', '#fff0c6'], shadow: ['#5a4a7a', '#c9b8ff'], sand: ['#e8c27a', '#fff2cf'],
};
const SP_EL_RX = [
  [/fire|flame|blaze|burn|incinerat|scorch|inferno|ember|thermo|dragon's rage|firestorm/i, 'fire'],
  [/frost|ice|frigid|avalanche|freez|cold/i, 'frost'],
  [/void|singularity|harrowing|ruination|demon|death|soul|curse|deathgrip|drag under|possession|morbid|realm of death|existential/i, 'void'],
  [/light|star|divine|judg|radiant|glory|sanction|decree of|king's|imperial|for demacia|holy|piercing/i, 'holy'],
  [/storm|thunder|lightning|shock|spark|zap/i, 'storm'],
  [/moon|lunar|eclipse|twilight|crescent|night/i, 'moon'],
  [/wind|gust|whirl|feather|ride the|breath/i, 'wind'],
  [/prison|rune|meditat|center|ki |stone|lotus|spirit|nature|feral|primal|claw|roar/i, 'nature'],
  [/blood|lacerat|bone|wages of pain|siphon|harvest/i, 'blood'],
  [/hextech|rocket|cannon|grenade|satchel|mine|charge|gate|vault|factory|production|iterative|projectile|super mega/i, 'tech'],
  [/shadow|smoke|shroud|hidden|dusk|mirror|phantom|ghost|step|dash/i, 'shadow'],
  [/sand|desert|dust|emperor/i, 'sand'],
];
// hand-picked styles for named spells; anything not listed gets a style from its name, then from what it does
const SP_NAMED = {
  'Alpha Strike': 'blink', 'Shadow Dash': 'blink', 'Shuriken Flip': 'blink', 'Void Rush': 'blink', 'Lightning Rush': 'blink', 'Twilight Step': 'blink', 'Flash': 'blink', 'Zenith Blade': 'blink', 'Void Assault': 'blink',
  'Icathian Rain': 'meteor', 'Falling Star': 'meteor', 'Falling Comet': 'meteor', 'Cannon Barrage': 'meteor', 'Rocket Barrage': 'meteor', 'Avalanche': 'meteor', 'Moonfall': 'meteor', 'Sky Splitter': 'meteor', 'Super Mega Death Rocket!': 'meteor', 'Firestorm': 'meteor', 'Cataclysm': 'meteor',
  'Hextech Ray': 'beam', 'Thermo Beam': 'beam', 'Final Spark': 'beam', 'Piercing Light': 'beam', 'Disintegrate': 'beam', 'Void Seeker': 'beam', 'Siphoning Strike': 'beam', 'Shock Blast': 'beam', 'Unchecked Power': 'beam',
  'Sudden Storm': 'storm', 'Stormbringer': 'storm', 'Thwonk!': 'storm', 'Facebreaker': 'storm', 'Ki Burst': 'storm', 'Back Off': 'storm', 'One-Two Punch': 'storm', 'Heroic Charge': 'storm',
  'Noxian Guillotine': 'execute', "King's Edict": 'execute', 'Vengeance': 'execute', 'Hidden Blade': 'execute', 'Public Execution': 'execute', 'Brittle Steel': 'execute', 'Lost to the Sands': 'execute', 'Blast of Power': 'execute', 'Death from Below': 'execute', 'Decree of Unity': 'execute', 'Soul Harvest': 'execute', 'The Ruination': 'execute', 'Drag Under': 'execute', 'Deathgrip': 'execute', 'Blood Money': 'execute', 'An Offer You Can\'t Refuse': 'execute', 'Detonate': 'execute', 'Fox-Fire': 'execute', 'Salvage': 'execute',
  'Flurry of Blades': 'slash', 'Cleave': 'slash', 'Crescent Strike': 'slash', 'Deadly Flourish': 'slash', 'Ruthless Strike': 'slash', 'Lacerate': 'slash', 'Riposte': 'slash', 'Wild Claw': 'slash', 'Strike Down': 'slash', 'Decisive Strike': 'slash', 'Resonating Strike': 'slash', 'Ntofo Strikes': 'slash', 'Last Breath': 'slash', 'Smite': 'slash', 'Monster Harpoon': 'bolt', 'Bone Skewer': 'bolt',
  'Rune Prison': 'bind', 'Charm': 'bind', 'Temptation': 'bind', 'Mesmerize': 'bind', 'Siren\'s Song': 'bind', 'Lilting Lullaby': 'ward', 'Stupefy': 'bind', 'Hush': 'bind', 'Isolate': 'bind',
  'Wind Wall': 'ward', 'Defy': 'ward', 'Not So Fast': 'ward', 'Abandon': 'ward', 'Rebuttal': 'ward', 'Mystic Reversal': 'ward',
  'Block': 'shield', 'Ki Barrier': 'shield', 'Highlander': 'shield', 'Counter Strike': 'shield', 'Unyielding Spirit': 'shield', 'Tactical Retreat': 'shield', 'Last Stand': 'shield', 'Hunker Down': 'shield', 'En Garde': 'shield', 'Twilight Shroud': 'shield', 'Smoke Screen': 'shield',
  'Supernova': 'nova', 'Singularity': 'nova', 'Scorched Earth': 'nova', 'Whirlwind': 'nova', 'Hexplosive Minefield': 'nova', 'Satchel Charge': 'nova', 'Primordial Roar': 'nova', 'Guttural Roar': 'nova', 'Dominus': 'nova', 'Danger Zone': 'nova', 'Curtain Call': 'nova', 'Showstopper': 'nova',
  'Time Warp': 'time', 'Chronobreak': 'time', 'Invert Timelines': 'time', 'Temporal Breach': 'time', 'Bullet Time': 'time', 'Promising Future': 'time', 'Consult the Past': 'time', 'Fading Memories': 'time',
  'Gust': 'gust', 'Rebuke': 'gust', 'Retreat': 'gust', 'Factory Recall': 'gust', 'Downwell': 'gust', 'Star-Crossed': 'gust', 'Shadows of the Past': 'gust', 'Decree of Discord': 'gust', 'Fight or Flight': 'gust', 'Emperor\'s Divide': 'gust', 'Portal Rescue': 'gust',
  'Challenge': 'duel', 'Gentlemen\'s Duel': 'duel', 'Clash of Giants': 'duel', 'Rampage': 'duel', 'Marching Orders': 'duel', 'Realm of Death': 'duel', 'Cataclysmic Duel': 'duel', 'Confront': 'duel', 'Stare Down': 'duel', 'Square Up': 'duel', 'Brawl': 'duel',
  'Sabotage': 'eye', 'Decree of Strength': 'eye', 'Clairvoyance': 'eye', 'Premonition': 'eye', 'Consult the Heavens': 'eye', 'Eclipse': 'eye', 'Get Excited!': 'eye', 'Lunar Boon': 'eye', 'Stacked Deck': 'eye', 'Called Shot': 'eye',
  'Sprite Call': 'summon', 'Sprite Burst': 'summon', 'Recruit the Vanguard': 'summon', 'Rally for War': 'summon', 'Guards!': 'summon', 'Desert\'s Call': 'summon', 'Flurry of Feathers': 'summon', 'Death Mark': 'summon', 'Iterative Design': 'summon', 'Arise!': 'summon', 'Heedless Resurrection': 'summon', 'Up from the Deep': 'summon', 'Conscription': 'summon', 'Mirror Image': 'summon', 'Remember the Fallen': 'summon', 'Morbid Return': 'summon', 'The Harrowing': 'summon',
  'Call to Glory': 'rally', 'For Demacia!': 'rally', 'Stand United': 'rally', 'Rally the Troops': 'rally', 'Raucous Anthem': 'rally', 'Onslaught': 'rally', 'Grand Strategem': 'rally', 'Battle Preparations': 'rally', 'Rousing Display': 'rally', 'Fanfare': 'rally', 'High Note': 'rally', 'Encore': 'rally', 'Party Favors': 'rally', 'Command: Attack': 'rally', 'Undying Loyalty': 'rally', 'Imperial Decree': 'rally',
  'Primal Strength': 'buff', 'Feral Strength': 'buff', 'Blood Rush': 'buff', 'Dragon Form': 'buff', 'Back to Back': 'buff', 'Bonds of Strength': 'buff', 'Hold \'Em': 'buff', 'Punch First': 'buff', 'Grim Resolve': 'buff', 'Combat Experience': 'buff', 'Discipline': 'buff', 'Defiant Dance': 'buff', 'Perfect Execution': 'buff', 'Forbidden Technique': 'buff',
  'Improvised Projectile': 'bolt', 'Repulse': 'gust', 'Burn Away': 'execute', 'Possession': 'bind', 'Demon Shade': 'curse', 'Thrill of the Hunt': 'dash', 'Against the Odds': 'buff', 'Show of Strength': 'buff', 'Here to Help': 'summon', 'Reinforce': 'shield',
  'Switcheroo': 'gust', 'Double Trouble': 'summon', 'Shakedown': 'eye', 'Hard Bargain': 'eye', 'Last Caress': 'curse', 'Blind Fury': 'nova', 'Acceptable Losses': 'execute', 'Right of Conquest': 'rally', 'Friendship': 'rally', 'Guerilla Warfare': 'summon', 'Convergent Mutation': 'buff', 'Sanction': 'bind', 'Meditation': 'runes',
  'Frigid Touch': 'curse', 'Moonlight Affliction': 'curse', 'Consuming Curse': 'curse', 'Siphon Power': 'curse', 'Turn to Dust': 'curse', 'Crumbling Sands': 'curse', 'Existential Dread': 'curse',
};
const SP_NAME_RX = [
  [/rain|barrage|meteor|comet|falling|avalanche|rocket/i, 'meteor'], [/beam|ray\b|disintegrat|final spark|laser/i, 'beam'],
  [/storm|thunder|lightning/i, 'storm'], [/guillotine|execut|edict|verdict|judg|cull|doom/i, 'execute'],
  [/strike|slash|blade|cleave|claw|flurry|cut/i, 'slash'], [/dash|rush|step|flip|blink/i, 'blink'], [/prison|charm|bind|trap|grip/i, 'bind'],
  [/wall|ward|barrier|shield|block|guard|shroud/i, 'shield'], [/nova|blast|explo|detonat|bomb|quake|roar/i, 'nova'],
  [/time|chrono|warp|past|future|memor/i, 'time'], [/gust|wind|recall|retreat|return/i, 'gust'], [/duel|challenge|clash|brawl/i, 'duel'],
];
const SP_OP = { dmg: 'bolt', dmgM: 'slash', split: 'blink', kill: 'execute', buff: 'buff', grant: 'buff', stun: 'storm', draw: 'draw', predict: 'eye', channel: 'runes',
  token: 'summon', gearToken: 'forge', bounce: 'gust', recall: 'gust', moveU: 'dash', ready: 'ready', counter: 'ward', preventN: 'shield', preventNext: 'shield', saveNext: 'shield',
  noSA: 'shield', discard: 'eye', handPick: 'eye', pick: 'duel', fight: 'duel', exhaust: 'curse', moveEq: 'forge', ifSo: 'rally', ifLevel: 'buff' };
// the style and colours a spell plays with (the card's name decides first, then what its first effect does)
function spellLook(c, op, n) {
  const name = (c && c.name) || '';
  let style = SP_NAMED[name] || (SP_NAME_RX.find(([rx]) => rx.test(name)) || [])[1];
  const how = style ? (SP_NAMED[name] ? 'named' : 'name') : 'effect';
  if (!style) style = op === 'might' ? (n < 0 ? 'curse' : 'buff') : SP_OP[op] || 'sigil';
  const el = (SP_EL_RX.find(([rx]) => rx.test(name)) || [])[1];
  const doms = (c && c.dom) || [];
  const A = el ? SP_EL[el][0] : DOMC[doms[0]] || DOMC.Colorless, B = el ? SP_EL[el][1] : doms[1] ? DOMC[doms[1]] : '#ffffff';
  return { style, el, A, B, how, name };
}
const spRect = (uid, before) => { const el = document.querySelector(`#app .cd[data-u="${uid}"]`); if (el) { const r = el.getBoundingClientRect(); if (r.width) return r; } const b = before && before.m && before.m.get(String(uid)); return b ? b.r : null; };
const spAt = sel => { const el = document.querySelector(sel); if (!el) return null; const r = el.getBoundingClientRect(); return r.width ? r : null; };
function spSeat(by) { // where a player's magic comes from: their hand, else their side of the table
  const r = spAt(`[data-pile="hand${by}"]`) || spAt(`[data-lane="base${by}"]`); if (r) return mid(r);
  return { x: innerWidth / 2, y: by === S.me ? innerHeight - 40 : 60 };
}
const spCenter = () => { const r = spAt('#app .arena'); return r ? mid(r) : { x: innerWidth / 2, y: innerHeight / 2 }; };
const ptRect = (p, w) => ({ left: p.x - w / 2, right: p.x + w / 2, top: p.y - w * .7, bottom: p.y + w * .7, width: w, height: w * 1.4 });
SCENES.use({ FX_SLOW, S, FX, RM, PHONE, lite, rnd, mid, ptRect, spAt, card, pAdd, pSparks, pMotes, pShake, pStun, spGlyphFly, shake }); // the painted effects draw with these
// an impact in the spell's element
function spHit(r, L, power) {
  if (!r) return; const c = mid(r), p = power || 1, w = r.width;
  pAdd({ x: c.x, y: c.y, size: w * .2 * p, life: 220, color: L.B, a: .9 });
  pAdd({ shape: 'ring', x: c.x, y: c.y, r0: w * .15, r1: w * .7 * p, size: 4 * p, life: 420, color: L.A });
  if (L.el === 'frost') for (let i = 0; i < 12 * lite(); i++) pAdd({ shape: 'shard', solid: true, x: c.x, y: c.y, vx: rnd(-5, 5), vy: rnd(-6, 2), g: .25, size: rnd(3, 6), rot: rnd(0, 6), vr: rnd(-.3, .3), life: rnd(500, 800), color: i % 3 ? L.A : '#ffffff' });
  else if (L.el === 'void' || L.el === 'shadow') for (let i = 0; i < 9 * lite(); i++) pAdd({ shape: 'smoke', solid: true, x: c.x + rnd(-w * .3, w * .3), y: c.y + rnd(-w * .3, w * .3), vx: rnd(-1, 1), vy: rnd(-1.2, -.2), size: rnd(10, 18), grow: 1.3, life: rnd(600, 900), color: 'rgba(40,14,70,.5)' });
  else if (L.el === 'storm') spZap({ x: c.x, y: r.top - 50 }, c, L.A, 3, 260);
  pSparks(c, L.A, 16 * p, { speed: 7 * p, g: .14, white: .35 });
}
function spZap(a, b, color, size, ms, delay) {
  const pts = [a], n = 7; for (let i = 1; i < n; i++) { const t = i / n; pts.push({ x: a.x + (b.x - a.x) * t + rnd(-16, 16), y: a.y + (b.y - a.y) * t + rnd(-8, 8) }); } pts.push(b);
  pAdd({ shape: 'zap', pts, x: b.x, y: b.y, size: size || 4, life: ms || 300, color, delay: delay || 0, hold: 1 });
}
function spGlyphFly(a, b, ch, color, o) { o = o || {}; pAdd({ shape: 'glyph', ch, x: a.x, y: a.y, path: [a, { x: (a.x + b.x) / 2 + rnd(-40, 40), y: Math.min(a.y, b.y) - (o.lift || 80) }, b], ease: k => 1 - Math.pow(1 - k, 2), size: o.size || 18, life: o.ms || 620, color, delay: o.delay || 0, hold: 6, end: o.end }); }
const SP_FX = {
  // an orb flies from the caster to each target and bursts
  bolt(x) { x.tg.forEach((r, i) => pFly(x.from, mid(r), x.L.A, { ms: 360, lift: 40, size: 7, delay: i * 110, end: () => spHit(r, x.L, 1) })); if (!x.tg.length) spHit(ptRect(x.center, 70), x.L, 1.2); },
  // a charge, then a straight beam to each target
  beam(x) {
    pAdd({ x: x.from.x, y: x.from.y, size: 12, grow: 1.6, life: 300, color: x.L.A, fadeIn: .5 }); pSparks(x.from, x.L.B, 10, { speed: 3, g: 0, delay: 0 });
    const ts = x.tg.length ? x.tg : [ptRect(x.center, 80)];
    ts.forEach((r, i) => { const b = mid(r); pAdd({ shape: 'line', x1: x.from.x, y1: x.from.y, x2: b.x, y2: b.y, x: b.x, y: b.y, size: 14, life: 460, color: x.L.A, delay: 240 + i * 90, hold: 2.5 }); setTimeout(() => spHit(r, x.L, 1.2), (260 + i * 90) * FX_SLOW); });
    setTimeout(() => pShake(3), 280 * FX_SLOW);
  },
  // something falls out of the sky onto each target
  meteor(x) {
    const ts = x.tg.length ? x.tg : [0, 1, 2].map(() => ptRect({ x: x.center.x + rnd(-120, 120), y: x.center.y + rnd(-40, 40) }, 60));
    ts.forEach((r, i) => { const b = mid(r), a = { x: b.x + rnd(60, 140) * (i % 2 ? -1 : 1), y: -40 };
      pAdd({ x: a.x, y: a.y, path: [a, { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, b], ease: k => k * k, trail: true, size: 9, life: 520, color: x.L.A, delay: i * 140, hold: 8,
        end: () => { spHit(r, x.L, 1.3); pImpact(r, x.L.A, 1.1); pShake(4); } }); });
  },
  // lightning from above
  storm(x) {
    const ts = x.tg.length ? x.tg : [ptRect(x.center, 70)];
    ts.forEach((r, i) => { const b = mid(r); for (let k = 0; k < 2; k++) spZap({ x: b.x + rnd(-50, 50), y: -20 }, b, k ? '#ffffff' : x.L.A, k ? 2 : 5, 340, i * 120 + k * 70); setTimeout(() => { spHit(r, x.L, 1); pStun(r); }, (i * 120 + 60) * FX_SLOW); });
    setTimeout(() => pShake(3), 80 * FX_SLOW);
  },
  // two fast crossing cuts on each target
  slash(x) { const ts = x.tg.length ? x.tg : [ptRect(x.center, 80)]; ts.forEach((r, i) => { setTimeout(() => { pSlash(r, x.L.A, 8); setTimeout(() => { pSlash(r, x.L.B, 6); spHit(r, x.L, .8); }, 110 * FX_SLOW); }, i * 140 * FX_SLOW); }); },
  // a glowing afterimage darts from the caster to every target in turn, cutting each, then snaps back
  blink(x) {
    const ts = x.tg.length ? x.tg : [ptRect(x.center, 80)];
    const start = x.src ? mid(x.src) : x.from; let at = start, t = 0;
    if (x.src) { pAdd({ shape: 'ring', x: start.x, y: start.y, r0: x.src.width * .6, r1: x.src.width * .2, size: 3, life: 260, color: x.L.B }); pSparks(start, x.L.A, 10, { speed: 4, g: 0 }); }
    ts.forEach((r, i) => { const b = mid(r), a = at, d = t;
      setTimeout(() => {
        for (let k = 0; k < 5; k++) { const q = k / 5; pAdd({ x: a.x + (b.x - a.x) * q, y: a.y + (b.y - a.y) * q, size: 8 - k, life: 260, color: k % 2 ? x.L.B : x.L.A, a: .55 + q * .4 }); }
        pAdd({ shape: 'line', x1: a.x, y1: a.y, x2: b.x, y2: b.y, x: b.x, y: b.y, size: 5, life: 220, color: x.L.A });
        pSlash(r, x.L.A, 7); setTimeout(() => { pSlash(r, '#ffffff', 5); spHit(r, x.L, .9); }, 70 * FX_SLOW);
      }, d * FX_SLOW);
      at = b; t += 170; });
    if (x.src && ts.length) setTimeout(() => { pAdd({ shape: 'line', x1: at.x, y1: at.y, x2: start.x, y2: start.y, x: start.x, y: start.y, size: 4, life: 220, color: x.L.B }); pAdd({ x: start.x, y: start.y, size: 14, life: 260, color: x.L.A }); }, t * FX_SLOW);
  },
  // a dark ring closes on the target and a blade comes down
  execute(x) {
    const ts = x.tg.length ? x.tg : [ptRect(x.center, 80)];
    ts.forEach((r, i) => { const c = mid(r), d = i * 160;
      pAdd({ shape: 'ring', x: c.x, y: c.y, r0: r.width * 1.3, r1: r.width * .25, size: 3, life: 420, color: x.L.A, delay: d });
      pAdd({ shape: 'sigil', x: c.x, y: c.y, r0: r.width * .55, vr: -.08, life: 520, color: x.L.A, delay: d, fadeIn: .2, hold: 3 });
      pAdd({ shape: 'line', x1: c.x, y1: r.top - 90, x2: c.x, y2: r.bottom, x: c.x, y: c.y, size: 10, life: 300, color: x.L.B, delay: d + 330 });
      setTimeout(() => { spHit(r, x.L, 1.2); pShake(4); }, (d + 350) * FX_SLOW); });
  },
  // runes circle the target and lock it in place
  bind(x) {
    const ts = x.tg.length ? x.tg : [ptRect(x.center, 80)];
    ts.forEach(r => { const c = mid(r); for (let i = 0; i < 6; i++) pAdd({ shape: 'glyph', ch: '◆', orbit: true, cx: c.x, cy: c.y, rad: r.width * 1.1, vrad: -r.width * .012, ang: i * Math.PI / 3, va: .09, size: 12, life: 900, color: i % 2 ? x.L.A : x.L.B, fadeIn: .15 });
      pAdd({ shape: 'ring', x: c.x, y: c.y, r0: r.width * .8, r1: r.width * .6, size: 3, life: 1000, color: x.L.A, delay: 500, hold: 4 }); });
  },
  // a dome of light over the unit
  shield(x) {
    const ts = x.tg.length ? x.tg : [spAt(`[data-lane="base${x.by}"]`) || ptRect(x.center, 80)];
    ts.forEach(r => { const c = mid(r), R = Math.max(r.width, r.height) * .62;
      pAdd({ shape: 'ring', x: c.x, y: c.y, r0: R * .5, r1: R, size: 5, life: 650, color: x.L.A });
      pAdd({ shape: 'ring', x: c.x, y: c.y, r0: R, r1: R * 1.02, size: 2, life: 900, color: x.L.B, delay: 200, hold: 3 });
      for (let i = 0; i < 6; i++) { const an = i * Math.PI / 3 - Math.PI / 2; pAdd({ shape: 'glyph', ch: '⬡', x: c.x + Math.cos(an) * R * .8, y: c.y + Math.sin(an) * R * .8, size: 14, life: 700, color: x.L.B, delay: 120 + i * 40, fadeIn: .3 }); }
      pMotes(r, x.L.B, 8, -1); });
  },
  // a wall of wind sweeps across and a spell is turned away
  ward(x) {
    const c = x.center, w = Math.min(320, innerWidth * .4), n = Math.round(26 * lite());
    for (let i = 0; i < n; i++) pAdd({ x: c.x - w / 2, y: c.y + rnd(-60, 60), vx: rnd(9, 14), vy: rnd(-.4, .4), drag: .985, shape: 'spark', size: rnd(1.5, 3), len: 1.6, life: rnd(400, 600), color: i % 3 ? x.L.A : '#ffffff', delay: rnd(0, 180) });
    pAdd({ shape: 'beam', x: c.x, y: c.y, h: 160, size: 26, life: 700, color: x.L.A, a: .5, fadeIn: .3 });
    pAdd({ shape: 'ring', x: c.x, y: c.y, r0: 20, r1: 110, size: 4, life: 600, color: x.L.B, delay: 200 });
  },
  // a shockwave from the middle of the table
  nova(x) {
    const c = x.tg.length ? mid(x.tg[0]) : x.center;
    pAdd({ x: c.x, y: c.y, size: 28, grow: 1.4, life: 300, color: x.L.B, fadeIn: .4 });
    for (let k = 0; k < 3; k++) pAdd({ shape: 'ring', x: c.x, y: c.y, r0: 10, r1: 150 + k * 50, squash: .55, size: 6 - k, life: 650, color: k === 1 ? '#ffffff' : x.L.A, delay: 220 + k * 90 });
    pSparks(c, x.L.A, 30, { speed: 10, g: .05, delay: 230, white: .3 });
    setTimeout(() => { pShake(5); x.tg.forEach(r => spHit(r, x.L, .9)); }, 260 * FX_SLOW);
  },
  // a clock face turns: time bends
  time(x) {
    const c = x.center;
    pAdd({ shape: 'sigil', x: c.x, y: c.y, r0: 70, vr: .22, life: 1000, color: x.L.A, fadeIn: .15, hold: 3 });
    pAdd({ shape: 'sigil', x: c.x, y: c.y, r0: 40, vr: -.35, life: 900, color: x.L.B, delay: 100, fadeIn: .15, hold: 3 });
    pAdd({ shape: 'glyph', ch: '⧗', x: c.x, y: c.y, size: 34, life: 900, color: x.L.B, fadeIn: .2 });
    for (let i = 0; i < 12; i++) pAdd({ orbit: true, cx: c.x, cy: c.y, rad: 90, vrad: -1, ang: i * Math.PI / 6, va: -.1, size: 2.4, life: 800, color: x.L.A, fadeIn: .2 });
  },
  // a whirlwind lifts the unit away
  gust(x) {
    const ts = x.tg.length ? x.tg : [ptRect(x.center, 80)];
    ts.forEach(r => { const c = mid(r), n = Math.round(22 * lite()); for (let i = 0; i < n; i++) pAdd({ orbit: true, cx: c.x, cy: c.y + r.height * .3 - i * 3, rad: r.width * rnd(.3, .7), vrad: .6, ang: rnd(0, 6.3), va: .25, squash: .3, size: rnd(1.5, 3), life: rnd(500, 750), color: i % 3 ? x.L.A : '#ffffff', fadeIn: .2 });
      spGlyphFly(c, x.from, '✦', x.L.B, { delay: 420, ms: 520, size: 16 }); });
  },
  // two blades cross in the middle: a fight is called
  duel(x) {
    const ts = x.tg.length ? x.tg : [], c = ts.length >= 2 ? { x: (mid(ts[0]).x + mid(ts[1]).x) / 2, y: (mid(ts[0]).y + mid(ts[1]).y) / 2 } : ts.length ? mid(ts[0]) : x.center;
    pAdd({ shape: 'glyph', ch: '⚔', x: c.x, y: c.y, size: 44, grow: .3, life: 800, color: x.L.A, fadeIn: .2 });
    pAdd({ shape: 'ring', x: c.x, y: c.y, r0: 10, r1: 70, size: 4, life: 500, color: x.L.B });
    ts.forEach(r => pAdd({ shape: 'ring', x: mid(r).x, y: mid(r).y, r0: r.width * .8, r1: r.width * .5, size: 3, life: 450, color: x.L.A }));
  },
  // an eye opens over the table: a hand is seen or the deck is read
  eye(x) {
    const c = x.center;
    pAdd({ shape: 'glyph', ch: '◉', x: c.x, y: c.y, size: 40, grow: .2, life: 900, color: x.L.A, fadeIn: .25 });
    pAdd({ shape: 'ring', x: c.x, y: c.y, r0: 12, r1: 60, squash: .45, size: 3, life: 700, color: x.L.B });
    pSigil(c, x.L.A, 50, { ms: 900 });
  },
  // tokens step out of a portal
  summon(x) { const r = spAt(`[data-lane="base${x.by}"]`) || ptRect(x.center, 90); pPortal(r, x.L.A); pColumn(r, x.L.B, { n: 10, h: 1.2 }); },
  // gear forged: a hammer spark
  forge(x) { const r = x.tg[0] || spAt(`[data-lane="base${x.by}"]`) || ptRect(x.center, 80); const c = mid(r); pSparks(c, '#ffd27a', 24, { speed: 8, g: .2, white: .5 }); pAdd({ shape: 'glyph', ch: '⚒', x: c.x, y: c.y, size: 30, life: 700, color: x.L.A, fadeIn: .2 }); spHit(r, x.L, .7); },
  // power rises through the unit
  buff(x) { const ts = x.tg.length ? x.tg : [ptRect(x.center, 80)]; ts.forEach((r, i) => setTimeout(() => { pColumn(r, x.L.A, { n: 14, h: 1.5 }); const c = mid(r); for (let k = 0; k < 10 * lite(); k++) pAdd({ orbit: true, cx: c.x, cy: r.bottom - k * r.height * .09, rad: r.width * .55, ang: k * .8, va: .14, squash: .3, size: 2.4, life: 700, color: k % 2 ? x.L.B : x.L.A, fadeIn: .2 }); }, i * 90 * FX_SLOW)); },
  // light rises over every friendly unit
  rally(x) {
    const ts = x.tg.length ? x.tg : [...document.querySelectorAll(`#app .cd[data-zn="bf"],#app .cd[data-zn="base"]`)].filter(el => { const o = S.G && S.G.O[el.dataset.u]; return o && o.ctl === x.by; }).slice(0, 8).map(el => el.getBoundingClientRect()).filter(r => r.width);
    pSigil(x.from, x.L.A, 40, { ms: 700 });
    ts.forEach((r, i) => setTimeout(() => { pColumn(r, x.L.A, { n: 8, h: 1.2 }); pAdd({ shape: 'glyph', ch: '▲', x: mid(r).x, y: r.top, vy: -1.2, drag: .97, size: 16, life: 650, color: x.L.B }); }, (120 + i * 70) * FX_SLOW));
  },
  // power drains out of the unit
  curse(x) { const ts = x.tg.length ? x.tg : [ptRect(x.center, 80)]; ts.forEach(r => { const c = mid(r); pAdd({ shape: 'ring', x: c.x, y: c.y, r0: r.width, r1: r.width * .2, size: 3, life: 600, color: x.L.A }); pMotes(r, x.L.A, 12, 1); for (let i = 0; i < 6 * lite(); i++) pAdd({ shape: 'smoke', solid: true, x: c.x + rnd(-r.width * .4, r.width * .4), y: r.top + rnd(0, r.height * .4), vy: rnd(.3, 1), size: rnd(8, 14), grow: 1, life: 700, color: 'rgba(30,10,50,.45)' }); }); },
  // a speed trail behind a moving unit
  dash(x) { x.tg.forEach(r => { const c = mid(r); for (let i = 0; i < 14 * lite(); i++) pAdd({ x: c.x + rnd(-r.width * .5, r.width * .5), y: c.y + rnd(-r.height * .5, r.height * .5), vx: rnd(-10, -6) * (Math.random() < .5 ? 1 : -1), drag: .9, shape: 'spark', size: 2, len: 1.5, life: 380, color: i % 3 ? x.L.A : '#ffffff', delay: 300 }); }); },
  // a golden refresh ring
  ready(x) { const ts = x.tg.length ? x.tg : [ptRect(x.center, 80)]; ts.forEach(r => { const c = mid(r); pAdd({ shape: 'ring', x: c.x, y: c.y, r0: 6, r1: r.width * .9, size: 4, life: 500, color: x.L.A }); pAdd({ shape: 'glyph', ch: '↻', x: c.x, y: c.y, size: 28, life: 650, color: x.L.B, fadeIn: .2 }); pSparks(c, x.L.A, 12, { speed: 5, g: 0 }); }); },
  // cards fly from the deck to the hand
  draw(x) { const a = spAt(`[data-pile="deck${x.by}"]`), b = spAt(`[data-pile="hand${x.by}"]`); const pa = a ? mid(a) : x.center, pb = b ? mid(b) : x.from; pSigil(pa, x.L.A, 26, { ms: 600 }); for (let i = 0; i < Math.min(3, x.e.n || 1); i++) spGlyphFly(pa, pb, '▮', i % 2 ? x.L.B : x.L.A, { delay: 120 + i * 120, ms: 560, size: 22 }); },
  // rune stones rise and glow
  runes(x) { const r = spAt(`[data-pile="rdeck${x.by}"]`) || spAt(`[data-lane="base${x.by}"]`) || ptRect(x.from, 80); pColumn(r, x.L.A, { n: 10, h: 1.2 }); pMotes(r, x.L.B, 10, -1, { ch: '◆' }); },
  // a rune circle: the default
  sigil(x) { const ts = x.tg.length ? x.tg : [ptRect(x.center, 90)]; ts.forEach(r => { pSigil(mid(r), x.L.A, Math.max(30, r.width * .55), { ms: 800 }); pMotes(r, x.L.B, 10, -1); }); },
};
const SP_WIDE = new Set(['duel', 'eye', 'time', 'ward', 'nova', 'summon', 'rally', 'draw', 'runes', 'forge']);
// a short original sound per style family
function sfxSpell(style, el, hit) {
  const ctx = audio(); if (!ctx) return;
  const now = ctx.currentTime; if (S.spellSfxAt && now - S.spellSfxAt < 0.09) return; S.spellSfxAt = now;
  const t0 = now + 0.02, out = sfxOut(ctx, 0.32, 'spell');
  const whoosh = (t, f0, f1, dur, vol) => { const n = ctx.createBufferSource(); n.buffer = noiseBuf(ctx, dur + .05); const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 1.4; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + dur); const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + dur * .3); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); n.connect(f); f.connect(g); g.connect(out); n.start(t); n.stop(t + dur + .05); };
  const tone = (t, type, f0, f1, dur, vol) => { const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur); const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + .015); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); o.connect(g); g.connect(out); o.start(t); o.stop(t + dur + .02); };
  const thump = (t, v) => { tone(t, 'sine', 120, 40, .3, v); whoosh(t, 1800, 300, .25, v * .6); };
  switch (style) {
    case 'beam': tone(t0, 'sawtooth', 220, 880, .25, .12); tone(t0 + .24, 'square', 660, 330, .35, .08); thump(t0 + .26, .5); break;
    case 'meteor': whoosh(t0, 400, 2400, .45, .5); thump(t0 + .5, .9); break;
    case 'storm': for (let k = 0; k < 3; k++) whoosh(t0 + k * .05, 4000, 900, .12, .5); thump(t0 + .08, .6); break;
    case 'slash': case 'blink': case 'execute': for (let k = 0; k < (style === 'blink' ? 3 : 2); k++) whoosh(t0 + k * .12, 1200, 6000, .12, .45); if (style === 'execute') thump(t0 + .35, .8); break;
    case 'nova': whoosh(t0, 200, 3000, .3, .4); thump(t0 + .25, 1); break;
    case 'shield': case 'ward': case 'buff': case 'rally': case 'ready': case 'summon': case 'time': [523, 659, 784].forEach((f, k) => tone(t0 + k * .07, 'sine', f, f * 1.01, .45, .1)); break;
    case 'curse': case 'bind': tone(t0, 'triangle', 330, 110, .5, .14); break;
    case 'draw': case 'eye': case 'runes': whoosh(t0, 2000, 5000, .18, .25); tone(t0 + .1, 'sine', 880, 1320, .2, .06); break;
    default: whoosh(t0, 600, 2400, .25, .35); thump(t0 + .3, .5);
  }
}
function spellFx(e, before, extra) {
  const c = e.c !== undefined ? card(e.c) : null;
  const L = spellLook(c, e.op, e.n), style = (extra && extra.style) || L.style;
  if (!e.hit && !(style === 'blink' && e.op === 'pick')) sfxSpell(style, L.el, e.hit); else if (extra && extra.src) sfxSpell(style, L.el);
  if (RM()) return;
  const x = { e, by: e.by, L, from: spSeat(e.by), center: spCenter(), k: SCENES.ok() ? SCENES.rank(c) : .8, tg: (e.tg || []).map(u => spRect(u, before)).filter(Boolean), src: extra && extra.src };
  if (!e.hit && !(extra && extra.noCast)) { if (SCENES.ok()) SCENES.powered(x.k, () => SCENES.ring(x.from, 112, 620, SCENES.tone(L))); else pSigil(x.from, L.A, 26, { ms: 520 }); } // the cast: a rune circle where it came from
  if (style === 'blink' && e.op === 'pick') { x.tg.forEach(r => { const c0 = mid(r); pAdd({ shape: 'ring', x: c0.x, y: c0.y, r0: r.width * 1.1, r1: r.width * .3, size: 3, life: 380, color: L.A }); pMotes(r, L.B, 10, -1); }); return; } // choosing the striker: it gathers itself
  if (e.hit && SP_WIDE.has(style)) { x.tg.forEach(r => (SCENES.ok() ? SCENES.powered(x.k, () => SCENES.hit(r, L, .7)) : spHit(r, L, .7))); return; } // a table-wide effect plays once; later effects just mark their targets
  if (SCENES.ok()) { SCENES.powered(x.k, () => (SCENES.SPELL[style] || SCENES.SPELL.sigil)(x)); return; } // a dearer spell makes a bigger scene
  (SP_FX[style] || SP_FX.sigil)(x);
}

/* ------------------------------------------------------------ 3D unit models */
// Full-size model names in /models, with spaces and punctuation removed from the card's champion name.
const CHAMPION_MODELS = new Set(`
  ahri akali akshan ambessa anivia annie aphelios ashe azir bard blitzcrank caitlyn darius diana draven drmundo
  ekko evelynn ezreal fiora fizz galio gangplank garen graves heimerdinger hwei illaoi irelia ivern janna
  jarvaniv jax jayce jhin jinx kaisa karma karthus katarina kayle kayn kennen khazix kogmaw ksante leblanc
  leesin leona lillia lucian lulu lux malzahar masteryi mel missfortune mordekaiser morgana nami nasus neeko
  nidalee nilah nocturne orianna ornn poppy pyke qiyana reksai rell renataglasc renekton rengar riven rumble
  seraphine sett shen sivir sona soraka swain syndra taric teemo tryndamere twistedfate udyr vayne vex vi
  viktor volibear warwick xerath xinzhao yasuo yone yuumi zed ziggs zilean
`.trim().split(/\s+/));
const CHAMPION_ANIMATIONS = {
  ahri: { fx: 'charm', atk: ['Spell3_south'], ranged: true },
  darius: { fx: 'guillotine', atk: ['spell4'] },
  garen: { fx: 'strike', atk: ['spell1'] },
  jinx: { fx: 'rocket', atk: ['spell4'], ranged: true },
  yasuo: { fx: 'tempest', atk: ['Spell1A'] },
};
const SMALL_CHAMPION_MODELS = new Set(['annie', 'fizz', 'heimerdinger', 'kennen', 'lulu', 'poppy', 'teemo', 'vex', 'yuumi', 'ziggs']);
const LARGE_CHAMPION_MODEL_SCALES = { anivia: 2, galio: 2.5, ornn: 2, volibear: 2 };
const JUNGLE_MODELS = new Map([
  ['Atakhan', 'atakhan'],
  ['Baron Nashor', 'baron-nashor'],
  ['Blue Sentinel', 'blue-sentinel'],
  ['Elder Dragon', 'elder-dragon'],
  ['Gustwalker', 'gustwalker'],
  ['Mosstomper', 'mosstomper'],
  ['Red Brambleback', 'red-brambleback'],
  ['Rift Herald', 'rift-herald'],
  ['Scorchclaw', 'scorchclaw'],
  ['Scuttle Crab', 'scuttle-crab'],
  ['Voracious Gromp', 'voracious-gromp'],
]);
const JUNGLE_MODEL_SCALES = { atakhan: 2, 'baron-nashor': 3, 'elder-dragon': 2.88, 'rift-herald': 2 };
const M3DX = { p: null, mod: null, fail: false, test: /[?&]debug\b/.test(location.search) && /[?&]demo=3d\b/.test(location.search) };
const m3dOn = () => S.m3d !== false && !M3DX.fail && !/jsdom/i.test(navigator.userAgent);
const m3dMotion = () => m3dOn() && !RM();
function m3dSpec(o) {
  const c = o && C_(o); if (!c || c.type !== 'U' || o.fd) return null;
  if (c.sup === 'Token' && c.name === 'Tentacle') return { url: 'models/units/tentacle.glb', spec: { scale: .85 } };
  if (c.sup === 'Token' && c.name === 'Sand Soldier') return { url: 'models/units/sand-soldier.glb', spec: { atk: ['Attack1'], die: ['Death'] } }; // Dec 31: the model Ken sent, trimmed to idle, attack and death
  if (c.sup === 'Token' && c.name === 'Shadow Clone') return { url: 'models/zed.glb', spec: { ...CHAMPION_ANIMATIONS.zed, shadow: true } };
  const model = JUNGLE_MODELS.get(c.name);
  if (model) {
    const spec = { w: 1.16, scale: JUNGLE_MODEL_SCALES[model] };
    // The fly-in already covers the approach. Start the model clip at the touchdown.
    if (model === 'elder-dragon') spec.spawn = { start: 6.2, speed: 2.6 };
    return { url: 'models/units/' + model + '.glb', spec };
  }
  if (c.sup !== 'Champion') return null;
  const name = c.name.split(',')[0].normalize('NFKD').toLowerCase().replace(/[^a-z0-9]/g, '');
  if (!CHAMPION_MODELS.has(name)) return null;
  const spec = { ...CHAMPION_ANIMATIONS[name], scale: SMALL_CHAMPION_MODELS.has(name) ? 2 / 3 : LARGE_CHAMPION_MODEL_SCALES[name] };
  const reforged = name === 'riven' && (o.rivenReforged || RB.rivenReforged(S.G, o));
  return { url: 'models/' + name + '.glb', spec, reforged };
}
function m3dLoad() { if (!M3DX.p) M3DX.p = import('./m3d.js').then(m => (M3DX.mod = m)).catch(e => { console.warn('3D renderer unavailable', e); M3DX.fail = true; return null; }); return M3DX.p; }
function m3dNoGL() { M3DX.fail = true; M3DX.nogl = true; }
function m3dSync() {
  const G = S.G;
  if (!G || S.view !== 'game' || !m3dOn()) { if (M3DX.mod) M3DX.mod.clearChampions(); return; }
  const list = [];
  const now = Date.now();
  const reveals = [S.elderHide, S.baronReveal].filter(reveal => reveal && reveal.gid === G.gid && reveal.until > now);
  const add = (o, arena, units) => {
    const m = m3dSpec(o); if (!m) return;
    const friendly = o.ctl === S.me || isAlly(G, o.ctl, S.me);
    const enemies = units.filter(u => u.ctl !== o.ctl && !isAlly(G, u.ctl, o.ctl)).map(u => u.uid);
    const reveal = reveals.find(reveal => reveal.uid === String(o.uid));
    const spawnPending = !!(m.spec.spawn && reveal && reveal === S.elderHide);
    list.push({ ...m, uid: o.uid, arena, friendly, enemies, visibleAfter: reveal?.until, spawnPending });
  };
  for (const i of G.bfs.keys()) {
    const units = RB.unitsAt(G, i);
    for (const o of units) add(o, i, units);
  }
  for (const o of Object.values(G.O)) {
    if (o.zone === 'base' && C_(o)?.name === 'Elder Dragon') add(o, null, []);
  }
  if (!list.length && !M3DX.mod) return;
  m3dLoad().then(m => { if (m && S.G === G && S.view === 'game' && m3dOn() && m.sync(list, !RM()) === false) m3dNoGL(); if (M3DX.test) setTimeout(() => { const st = m ? m.stat() : { fail: M3DX.fail }; const el = $('#m3ddbg') || document.body.appendChild(Object.assign(document.createElement('div'), { id: 'm3ddbg', role: 'status', style: 'position:fixed;left:4px;bottom:4px;z-index:99;font:11px monospace;background:#000a;color:#fff;padding:2px 6px;pointer-events:none' })); el.textContent = '3D ' + JSON.stringify(st) + ' want ' + list.length; }, 1500); });
}
const cdAt = r => [...document.querySelectorAll('#app .cd[data-u]')].find(e => { const q = e.getBoundingClientRect(); return Math.abs(q.left - r.left) < 3 && Math.abs(q.top - r.top) < 3; }); // the card now at a spot
// a fight begins at battlefield i: attackers use their ability first, then defenders answer
function m3dFight(i) {
  if (!m3dMotion()) return;
  const G = S.G, us = RB.unitsAt(G, i), role = u => RB.combatRole(G, u);
  const order = us.filter(u => role(u) === 'att').concat(us.filter(u => role(u) !== 'att'));
  let k = 0;
  for (const u of order) {
    const m = m3dSpec(u); if (!m) continue;
    setTimeout(() => m3dLoad().then(mod => {
      if (!mod || S.view !== 'game' || S.G?.gid !== G.gid || !m3dMotion()) return;
      const target = mod.opponent(u.uid);
      if (target) mod.attack(u.uid, target, origin => abilityFx(m.spec.fx, origin, target.rect, u));
    }), 140 + k++ * 320);
  }
}
function m3dClash(event) {
  if (!m3dMotion()) return;
  const G = S.G, { bf, att, fighters } = event;
  const isHere = u => G.O[u.uid]?.zone === 'bf' && G.O[u.uid].bf === bf;
  if (fighters.every(isHere)) { m3dFight(bf); return; }
  const field = document.querySelector(`#app .bf[data-bfi="${bf}"]`);
  if (!field) return;
  const mine = u => u.ctl === S.me || isAlly(G, u.ctl, S.me);
  const hasLocal = fighters.some(mine);
  const near = u => hasLocal ? mine(u) : u.ctl === att;
  const teams = [fighters.filter(u => !near(u)), fighters.filter(near)];
  const list = fighters.map(u => {
    const row = near(u) ? 1 : 0, side = teams[row];
    const enemies = fighters.filter(v => v.ctl !== u.ctl && !isAlly(G, v.ctl, u.ctl)).map(v => v.uid);
    return { ...u, ...m3dSpec(u), arena: bf, row, index: side.indexOf(u), count: side.length, enemies, friendly: mine(u), live: isHere(u), fallen: G.O[u.uid]?.zone === 'trash' };
  });
  if (!list.some(u => u.url)) return;
  const active = () => S.view === 'game' && S.G?.gid === G.gid && m3dMotion();
  m3dLoad().then(m => {
    if (m && active() && m.replayFight(event.id, list, active, abilityFx) === false) m3dNoGL();
  });
}
/* Draw the ability from the attacking model to its target's position. */
function abilityFx(kind, origin, tr, by) {
  if (RM() || !tr) return;
  const t = mid(tr), a = origin || { x: t.x, y: t.y - 80 };
  if (SCENES.ok()) {
    SCENES.powered(by ? SCENES.might(RB.might(S.G, by)) : .85, () => (SCENES.FIGHT[kind] || SCENES.FIGHT.cut)(a, t, tr, by && C_(by)));
    const el = cdAt(tr); if (el && kind === 'charm') setTimeout(() => el.animate([{ translate: '0 0', filter: 'none' }, { translate: `${(a.x - t.x) * .08}px ${(a.y - t.y) * .08}px`, filter: 'drop-shadow(0 0 10px #ff6fb5) saturate(1.4)' }, { translate: '0 0', filter: 'none' }], { duration: 700, easing: EASE }), 520);
    if (el && kind === 'tempest') setTimeout(() => el.animate([{ translate: '0 0', rotate: '0deg' }, { translate: '0 -22px', rotate: '12deg', offset: .4 }, { translate: '0 0', rotate: '0deg' }], { duration: 640, easing: EASE }), 540);
    return;
  }
  switch (kind) {
    case 'charm': { // a heart flies out and wraps the target in pink
      pAdd({ shape: 'glyph', ch: '♥', x: a.x, y: a.y, path: [a, { x: (a.x + t.x) / 2, y: Math.min(a.y, t.y) - 40 }, t], ease: k => k, trail: true, size: 30, life: 520, color: '#ff6fb5', hold: 8, end: () => {
        pAdd({ shape: 'ring', x: t.x, y: t.y, r0: tr.width * .2, r1: tr.width * .8, size: 4, life: 600, color: '#ff6fb5' });
        pMotes(tr, '#ff8cc6', 12, -1, { ch: '♥' }); pSparks(t, '#ffb3d9', 14, { speed: 5, g: 0 });
        const el = cdAt(tr);
        if (el) el.animate([{ translate: '0 0', filter: 'none' }, { translate: `${(a.x - t.x) * .08}px ${(a.y - t.y) * .08}px`, filter: 'drop-shadow(0 0 10px #ff6fb5) saturate(1.4)' }, { translate: '0 0', filter: 'none' }], { duration: 700, easing: EASE });
      } });
      break;
    }
    case 'rocket': // a rocket arcs over trailing smoke and blows up
      pFly(a, t, '#ff7a2a', { ms: 620, size: 7, lift: 90, end: () => { pImpact(tr, '#ff7a2a', 1.6); pSparks(t, '#ffd36a', 26, { speed: 9, g: .2, white: .3 }); pShake(6); } });
      for (let i = 0; i < 10 * lite(); i++) pAdd({ shape: 'smoke', solid: true, x: a.x, y: a.y, path: [a, { x: (a.x + t.x) / 2, y: Math.min(a.y, t.y) - 90 }, t], ease: k => k < .5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2, size: rnd(6, 10), life: 620, delay: i * 30, color: 'rgba(180,180,190,.35)' });
      break;
    case 'tempest': { // a whirlwind rolls across to the target and throws it up
      const n = 9;
      for (let i = 0; i <= n; i++) { const k = i / n, x = a.x + (t.x - a.x) * k, y = a.y + (t.y - a.y) * k; for (let j = 0; j < 3; j++) pAdd({ shape: 'ring', x, y: y - j * 10, r0: 6 + j * 5, r1: 18 + j * 8, squash: .35, size: 2.5, life: 380, delay: i * 45 + j * 20, color: j ? '#bfe6ff' : '#ffffff' }); }
      setTimeout(() => { pAdd({ shape: 'ring', x: t.x, y: t.y, r0: 8, r1: tr.width * .9, squash: .4, size: 4, life: 600, color: '#9fd8ff' }); pSparks(t, '#dff3ff', 16, { speed: 6, g: 0 }); const el = cdAt(tr); if (el) el.animate([{ translate: '0 0', rotate: '0deg' }, { translate: '0 -22px', rotate: '12deg', offset: .4 }, { translate: '0 0', rotate: '0deg' }], { duration: 640, easing: EASE }); }, n * 45);
      break;
    }
    case 'strike': // a golden blade comes down on the target
      pAdd({ shape: 'beam', x: t.x, y: t.y - tr.height * .3, h: tr.height * 1.6, size: tr.width * .3, life: 360, color: '#ffd76a', a: .7 });
      pSlash(tr, '#ffd76a', 10); pAdd({ shape: 'ring', x: t.x, y: t.y, r0: tr.width * .2, r1: tr.width * .7, size: 4, life: 480, color: '#ffe9a8' }); pStun(tr);
      break;
    case 'guillotine': // a huge red axe swings down
      pAdd({ shape: 'slash', x1: t.x - tr.width * .1, y1: tr.top - tr.height * .6, x2: t.x + tr.width * .05, y2: tr.bottom, x: 0, y: 0, size: 14, life: 460, color: '#e0182e' });
      setTimeout(() => { pAdd({ x: t.x, y: t.y, size: tr.width * .35, life: 260, color: '#ff2a3a', a: .8 }); pSparks(t, '#b0101e', 22, { speed: 8, g: .25 }); pShake(7); }, 160);
      break;
    default: pSlash(tr, '#ffca78', 8); pSparks(t, '#ffdf9e', 8, { speed: 4, g: .12 });
  }
}

/* ------------------------------------------------------------ score display: inhibitor pips, or a minion lane in the side space (1v1) */
const LN = { el: null, key: '', st: {}, raf: 0 };
const lnCol = v => { const d = LN.cd || (LN.cd = document.body.appendChild(Object.assign(document.createElement('i'), { style: 'position:absolute;width:0;height:0;overflow:hidden' }))); d.style.color = v; return getComputedStyle(d).color; };
// the lane's objectives, in order: towers from the weakest, then inhibitors, then the nexus
function lnKinds(tgt) { const inh = Math.min(3, Math.max(0, tgt - 2)), tw = tgt - 1 - inh; return Array.from({ length: tgt }, (_, k) => k < tw ? 'tw' : k < tgt - 1 ? 'inh' : 'nx'); }
const lnT = (k, tgt) => 0.15 + k * (0.8 / Math.max(1, tgt - 1)); // where objective k sits along the lane (0 top, 1 bottom)
function lnPt(L, t) { const top = 78, bot = L.h - 26; return { x: L.w / 2 + Math.sin(t * Math.PI * 2.6 + L.ph) * L.w * 0.2, y: top + t * (bot - top) }; }
const LN_STRUCTURES = { tw: 'turret', inh: 'inhibitor', nx: 'nexus' };
const LN_MINION = 'melee-minion-howling-abyss';
function lnPiece(team, kind, x, y, size) {
  const base = `models/score/${team}-${kind}`;
  return `<image class="ln-piece" data-model="${base}.glb" href="${base}.webp" x="${x - size / 2}" y="${y - size}" width="${size}" height="${size}"/>`;
}
function lnObSvg(kind, x, y, s, team, k) {
  const ru = `<g class="ru"><path d="M${x - s * .32} ${y} l${s * .1} ${-s * .28} l${s * .14} ${s * .1} l${s * .12} ${-s * .16} l${s * .12} ${s * .2} l${s * .1} ${s * .14}z" fill="#3b4148"/><circle cx="${x - s * .4}" cy="${y + 1}" r="${s * .07}" fill="#565e66"/><circle cx="${x + s * .38}" cy="${y}" r="${s * .06}" fill="#4a5158"/><circle cx="${x + s * .1}" cy="${y + s * .05}" r="${s * .05}" fill="#6a727a"/></g>`;
  return `<g class="ob ${kind}" data-k="${k}"><g class="ok">${lnPiece(team, LN_STRUCTURES[kind], x, y, s * 1.5)}</g>${ru}</g>`;
}
function laneModels() {
  if (M3DX.fail || RM() || /jsdom/i.test(navigator.userAgent)) {
    if (M3DX.mod) M3DX.mod.setScorePieces([]);
    return;
  }
  const pieces = LN.el.querySelectorAll('.ln-piece');
  m3dLoad().then(m => {
    if (!m || M3DX.fail || RM() || S.view !== 'game' || LN.el.hidden || !pieces[0]?.isConnected) return;
    if (m.setScorePieces(pieces) === false) m3dNoGL();
  });
}
function laneHide() {
  if (!LN.el) return;
  LN.el.hidden = true;
  LN.key = '';
  LN.st = {};
  document.body.classList.remove('mlane-on');
}
function laneSync() {
  const G = S.G, me = S.me, game = document.querySelector('#app .game');
  const want = !!(G && game && S.view === 'game' && S.score === 'lane' && G.P.length === 2 && G.format !== '2v2');
  let room = 0, tb, lg;
  if (want) {
    game.classList.remove('mlane-fit');
    tb = game.querySelector('.table').getBoundingClientRect(); const lgEl = game.querySelector('.side-log'); lg = lgEl && lgEl.offsetWidth ? lgEl.getBoundingClientRect() : null;
    const col = (lg ? lg.left : innerWidth);
    room = Math.min(tb.left, col - tb.right);
    if (room < 104 && col - 240 >= 960) { game.classList.add('mlane-fit'); tb = game.querySelector('.table').getBoundingClientRect(); room = Math.min(tb.left, col - tb.right); }
  }
  const on = want && room >= 104;
  document.body.classList.toggle('mlane-on', on);
  if (!on) { if (game) game.classList.remove('mlane-fit'); laneHide(); if (M3DX.mod) M3DX.mod.setScorePieces([]); return; }
  if (!LN.el) { LN.el = document.body.appendChild(Object.assign(document.createElement('div'), { className: 'mlanes' })); LN.el.setAttribute('aria-hidden', 'true'); }
  LN.el.hidden = false;
  const tgt = G.target || RB.WIN, op = others(G, me)[0], w = Math.min(150, Math.round(room - 18)), h = Math.max(320, innerHeight - 20);
  const col = lg ? lg.left : innerWidth, xs = [Math.round(tb.left / 2 - w / 2), Math.round((tb.right + col) / 2 - w / 2)];
  const seats = [op, me], key = [G.id || '', seats.join(), w, h, xs.join(), tgt, RiftTheme.color].join('|');
  if (key !== LN.key) { // draw both lanes again (new game, new size or new seats)
    LN.key = key; LN.L = [];
    LN.el.innerHTML = seats.map((pi, side) => {
      const L = { pi, w, h, x: xs[side], ph: side ? 1.3 : 0.2 }, foe = side ? op : me, mc = lnCol(seatColor(G, pi, me)), oc = lnCol(seatColor(G, foe, me));
      L.mc = mc; L.oc = oc; LN.L[side] = L;
      const pts = Array.from({ length: 41 }, (_, i) => lnPt(L, i / 40)), d = 'M' + pts.map(p => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' L');
      const s = Math.max(16, w * .25), kinds = lnKinds(tgt), sp = lnPt(L, 0), team = scoreTeam(G, pi, me), foeTeam = scoreTeam(G, foe, me);
      const obs = kinds.map((kind, k) => { const p = lnPt(L, lnT(k, tgt)); return lnObSvg(kind, p.x, p.y, kind === 'nx' ? s * 1.25 : kind === 'inh' ? s * .85 : s, foeTeam, k); }).join('');
      return `<div class="mlane" style="left:${L.x}px;width:${w}px;height:${h}px;--mc:${mc}"><span class="mlane-who" style="--c:${mc}">${esc(G.names[pi])}</span><svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">
        <path d="${d}" fill="none" stroke="#1f190f" stroke-width="${(w * .36).toFixed(1)}" stroke-linecap="round" stroke-linejoin="round" opacity=".75"/>
        <path d="${d}" fill="none" stroke="#6f5c3b" stroke-width="${(w * .28).toFixed(1)}" stroke-linecap="round" stroke-linejoin="round"/>
        <path d="${d}" fill="none" stroke="#8d7852" stroke-width="2" stroke-dasharray="3 14" opacity=".6"/>
        <ellipse cx="${sp.x}" cy="${sp.y}" rx="${(w * .3).toFixed(1)}" ry="${(s * .45).toFixed(1)}" fill="${mc}" opacity=".35" stroke="${mc}" stroke-width="2"/>
        ${obs}<g class="mnw"><g class="mn">${lnPiece(team, LN_MINION, 0, 0, 33)}</g></g></svg></div>`;
    }).join('');
    seats.forEach((pi, side) => { const L = LN.L[side]; L.svg = LN.el.children[side].querySelector('svg'); L.mn = L.svg.querySelector('.mnw'); L.minion = L.svg.querySelector('.mn'); });
    LN.st = {};
  }
  seats.forEach((pi, side) => {
    const L = LN.L[side], sc = Math.max(0, Math.min(tgt, scoreOf(G, pi)));
    let st = LN.st[pi];
    const rest = n => n ? lnT(n - 1, tgt) - 0.045 : 0.0; // where the minion waits after taking n objectives
    if (!st || sc < st.score || RM()) { st = LN.st[pi] = { shown: sc, score: sc, t: rest(sc), q: [] }; lnDead(L, sc); lnPlace(L, st.t, 1); L.minion.classList.remove('walk', 'hit'); return; }
    st.score = sc;
    let next = st.shown + st.q.length + (st.active ? 1 : 0);
    while (next < sc) st.q.push(next++);
    if (st.q.length && !st.busy) lnRun(L, st, tgt);
  });
  laneModels();
}
function lnDead(L, n) { L.svg.querySelectorAll('.ob').forEach(o => o.classList.toggle('dead', +o.dataset.k < n)); }
function lnPlace(L, t, dir) { const p = lnPt(L, t), s = Math.max(1, L.w / 90); L.minion.dataset.dir = dir; L.mn.setAttribute('transform', `translate(${p.x.toFixed(1)} ${p.y.toFixed(1)}) scale(${(dir < 0 ? -s : s).toFixed(2)} ${s.toFixed(2)})`); }
function lnScreen(L, t) { const p = lnPt(L, t), r = L.svg.getBoundingClientRect(); return { x: r.left + p.x, y: r.top + p.y }; }
// walk to the next objective, hit it until it breaks, then go on to the next if more points came in
function lnRun(L, st, tgt) {
  if (!L.svg.isConnected || LN.st[L.pi] !== st) return;
  const k = st.q.shift(); if (k === undefined) { st.busy = false; L.minion.classList.remove('walk', 'hit'); return; }
  st.busy = true; st.active = true;
  const to = lnT(k, tgt) - 0.045, from = st.t, ms = Math.max(500, Math.abs(to - from) * 5200), t0 = performance.now();
  L.minion.classList.add('walk'); L.minion.classList.remove('hit');
  const step = now => {
    if (!L.svg.isConnected || LN.st[L.pi] !== st) { st.busy = false; return; }
    const e = Math.min(1, (now - t0) / ms), t = from + (to - from) * e, p0 = lnPt(L, st.t), p1 = lnPt(L, t);
    st.t = t; lnPlace(L, t, p1.x < p0.x - .05 ? -1 : 1);
    if (e < 1) { requestAnimationFrame(step); return; }
    L.minion.classList.remove('walk'); L.minion.classList.add('hit');
    const ob = L.svg.querySelector(`.ob[data-k="${k}"]`), big = ob && ob.classList.contains('nx'), hits = big ? 4 : 3;
    let n = 0;
    const strike = () => {
      if (!L.svg.isConnected || LN.st[L.pi] !== st) { st.busy = false; return; }
      const pt = lnScreen(L, lnT(k, tgt)); pt.y -= L.w * .12;
      pSparks(pt, '#ffe2a0', 6, { speed: 4, g: .15 });
      if (ob) ob.animate([{ transform: 'translateX(0)' }, { transform: 'translateX(1.5px)' }, { transform: 'translateX(-1.5px)' }, { transform: 'translateX(0)' }], { duration: 160 });
      if (++n < hits) { setTimeout(strike, 300); return; }
      setTimeout(() => {
        if (!L.svg.isConnected || LN.st[L.pi] !== st) return;
        if (ob) ob.classList.add('dead');
        const r = { left: pt.x - L.w * .2, right: pt.x + L.w * .2, top: pt.y - L.w * .2, bottom: pt.y + L.w * .12, width: L.w * .4, height: L.w * .32 };
        pImpact(r, L.oc, big ? 1.8 : 1); pSparks(pt, L.oc, big ? 30 : 12, { speed: big ? 9 : 5, g: .2 });
        if (big) { pAdd({ shape: 'ring', x: pt.x, y: pt.y, r0: 8, r1: L.w * 1.1, size: 5, life: 800, color: L.oc }); pShake(6); }
        try { sfxScore(big && S.G && S.G.win !== null); } catch (er) { lnSnd(big); }
        st.shown = k + 1; st.active = false; L.minion.classList.remove('hit');
        setTimeout(() => lnRun(L, st, tgt), 260);
      }, 220);
    };
    setTimeout(strike, 120);
  };
  requestAnimationFrame(step);
}
// a structure crumbles: a short low thud of filtered noise (the nexus a deeper, longer one)
function lnSnd(big) {
  const ctx = audio(); if (!ctx || !BUS) return;
  const len = big ? 1.1 : 0.45, b = ctx.createBuffer(1, Math.floor(ctx.sampleRate * len), ctx.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, big ? 1.6 : 2.4);
  const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(), t = ctx.currentTime;
  src.buffer = b; f.type = 'lowpass'; f.frequency.setValueAtTime(big ? 900 : 1400, t); f.frequency.exponentialRampToValueAtTime(big ? 120 : 260, t + len);
  g.gain.value = big ? 0.5 : 0.28; src.connect(f); f.connect(g); g.connect(BUS.score); src.start(t);
}
addEventListener('resize', () => { if (S.view === 'game') { logBottom(); laneSync(); } });
function syncMotionPreference() {
  skySync();
  if (S.G && S.view === 'game') { rerenderForSettings(); m3dSync(); laneSync(); }
}
motionPreference?.addEventListener?.('change', syncMotionPreference);

/* table-wide moments: new turn banner, scoring pops, combat and conquer flashes */
function boardEvents() {
  const G = S.G, me = S.me;
  const pts = G.P.map(p => p.pts);
  if (S.evGame !== G) { S.evGame = G; S.evPts = pts; S.evTn = G.tn; S.evLog = G.log.length; return; }
  { const nw = G.log.length >= (S.evLog || 0) ? G.log.slice(S.evLog || 0) : []; const nt = nw.filter(l => l.note && l.pi === me).pop(); if (nt) toast(nt.t, 5200); } // a battlefield effect that didn't apply says why
  { const up = pts.some((v, pi) => S.evPts && v > S.evPts[pi]); if (up && !document.querySelector('.mlane')) try { sfxScore(G.win !== null); } catch (er) { /* sound is optional */ } } // the minion lane plays it as each structure falls
  if (RM()) { S.evPts = pts; S.evTn = G.tn; S.evLog = G.log.length; return; }
  if (G.tn !== S.evTn && G.phase === 'main' && G.win === null) banner(G.turn === me && !(S.mode === 'watch' && !S.net) ? 'Your turn' : poss(G.names[G.turn]) + ' turn', G.turn === me, seatColor(G, G.turn, me));
  const fresh = G.log.length >= (S.evLog || 0) ? G.log.slice(S.evLog || 0).slice(-12) : [];
  const from = {}; // where each player's new points came from, so the point can fly from there to their score
  for (const l of fresh) {
    let m = l.t.match(/^(Combat|Showdown) at (.+)\.$/);
    if (m) { flashBf(m[2], 'var(--acc)', m[1] === 'Combat'); fightFx(m[2], m[1] === 'Combat'); }
    m = l.t.match(/ conquers (.+)\.$/);
    if (m) { const col = l.pi === me ? RiftTheme.acc : '#ff5a47'; flashBf(m[1], l.pi === me ? 'var(--acc)' : 'var(--warn)', false, true); const r = bfRect(m[1]); if (r) { if (SCENES.ok()) setTimeout(() => { const W = Math.min(r.width * .86, 460); SCENES.claim(mid(r), Math.min(190, r.height * .62, r.width * .5), col, 1250, W, Math.max(.3, Math.min(1.5, r.height * .8 / W))); } /* shaped like the battlefield: wide on a laptop, tall on a phone */, 320 * FX_SLOW); /* after the word has been read */ else { pColumn(r, col, { h: 1.2, w: .5, n: 20 }); pAdd({ shape: 'ring', ...mid(r), r0: 10, r1: r.width * .6, squash: .45, size: 5, life: 650, color: col }); } from[l.pi] = r; } }
    m = l.t.match(/ holds (.+)\.$/);
    if (m && l.pi >= 0) { const col = l.pi === me ? RiftTheme.acc : '#ff5a47', r = bfRect(m[1]); if (r) { if (SCENES.ok()) SCENES.ring(mid(r), Math.min(r.width * .8, 420), 950, col, { flat: true }); else pAdd({ shape: 'ring', ...mid(r), r0: r.width * .15, r1: r.width * .5, squash: .45, size: 4, life: 700, color: col }); pMotes(r, col, 12, -1); from[l.pi] = r; } }
    if (/ predicts/.test(l.t) && l.pi >= 0) { const d = document.querySelector(`[data-pile="deck${l.pi}"]`); if (d) { const r = d.getBoundingClientRect(); pSigil(mid(r), '#4d9bff', Math.max(28, r.width * .8), { ms: 800 }); pMotes(r, '#9fc6ff', 8, -1); } }
  }
  pts.forEach((v, pi) => {
    if (!S.evPts || v <= S.evPts[pi]) return;
    const el = document.querySelector(`[data-score="${pi}"]`); if (!el) return;
    const col = pi === me ? RiftTheme.acc : '#ff5a47', gain = v - S.evPts[pi];
    const pop = () => { if (!el.isConnected) return; el.animate([{ scale: '1' }, { scale: '1.6', color: pi === me ? 'var(--acc)' : 'var(--warn)' }, { scale: '1' }], { duration: 600, easing: EASE }); const r = el.getBoundingClientRect(); burst(r, col, '+' + gain); pSparks(mid(r), col, 18, { speed: 6, g: .1, white: .4 }); pAdd({ shape: 'ring', ...mid(r), r0: 6, r1: 46, size: 3, life: 500, color: col }); };
    if (from[pi]) { const a = mid(from[pi]); for (let k = 0; k < Math.min(gain, 3); k++) pFly(a, mid(el.getBoundingClientRect()), col, { ms: 700, size: 6, delay: 250 + k * 120, end: k === 0 ? pop : undefined }); }
    else pop();
  });
  S.evPts = pts; S.evTn = G.tn; S.evLog = G.log.length;
}
function bfRect(name) { const i = S.G.bfs.findIndex(b => card(b.c).name === name), el = i >= 0 && document.querySelector(`.bf[data-bfi="${i}"]`); return el ? el.getBoundingClientRect() : null; }
/* combat: blades cross over the battlefield and Assault and Shield light up; a showdown opens with a ring of light */
function fightFx(name, combat) {
  const r = bfRect(name); if (!r) return; const c = mid(r), w = Math.min(r.width, r.height * 1.4) * .32;
  if (SCENES.ok()) { if (combat) { const i = S.G.bfs.findIndex(b => card(b.c).name === name), top = Math.max(0, ...RB.unitsAt(S.G, i).map(u => RB.might(S.G, u))); SCENES.powered(SCENES.might(top), () => SCENES.clash(c, 1, 'tech')); } // as heavy as the strongest unit in the fight
     else SCENES.ring(c, Math.min(300, r.height * 1.1), 1000, RiftTheme.acc, { flat: true }); }
  else if (combat) {
    pAdd({ shape: 'slash', x1: c.x - w, y1: c.y - w * .7, x2: c.x + w, y2: c.y + w * .7, x: 0, y: 0, size: 8, life: 420, color: '#ffb347' });
    pAdd({ shape: 'slash', x1: c.x + w, y1: c.y - w * .7, x2: c.x - w, y2: c.y + w * .7, x: 0, y: 0, size: 8, life: 420, color: '#ffb347', delay: 90 });
    pAdd({ x: c.x, y: c.y, size: w * .5, life: 300, color: '#fff', a: .8, delay: 150 });
    pSparks(c, '#ffcf6a', 30, { speed: 10, g: .18, delay: 150, white: .45 });
    setTimeout(() => pShake(5), 150);
  } else {
    pAdd({ shape: 'ring', x: c.x, y: c.y, r0: 10, r1: r.width * .55, squash: .5, size: 4, life: 700, color: RiftTheme.acc });
    pSigil(c, RiftTheme.acc, Math.min(90, r.height * .4), { ms: 800 });
  }
  const G = S.G, i = G.bfs.findIndex(b => card(b.c).name === name);
  for (const u of RB.unitsAt(G, i)) {
    const el = document.querySelector(`#board .cd[data-u="${u.uid}"]`) || document.querySelector(`.cd[data-u="${u.uid}"]`); if (!el) continue;
    const role = RB.combatRole(G, u), ur = el.getBoundingClientRect();
    if (role === 'att' && RB.kwOf(G, u, 'assault')) { pSparks({ x: mid(ur).x, y: ur.bottom - 4 }, '#ff5a47', 12, { angle: -Math.PI / 2, spread: .5, speed: 7, g: -.02, jx: ur.width * .3 }); burst(ur, '#ff5a47', 'Assault'); }
    if (role === 'def' && RB.kwOf(G, u, 'shield')) { pAdd({ shape: 'ring', ...mid(ur), r0: ur.width * .3, r1: ur.width * .7, size: 4, life: 600, color: '#6fb0ff' }); burst(ur, '#6fb0ff', 'Shield'); }
  }
}
function flashBf(name, color, clash, conquer) {
  const i = S.G.bfs.findIndex(b => card(b.c).name === name); if (i < 0) return;
  const el = document.querySelector(`.bf[data-bfi="${i}"]`); if (!el) return;
  el.animate([{ boxShadow: `0 0 0 2px ${color}, 0 0 0 0 ${color}` }, { boxShadow: `0 0 0 3px ${color}, 0 0 40px 6px ${color}` }, { boxShadow: `0 0 0 2px ${color}, 0 0 0 0 transparent` }], { duration: clash ? 700 : 900, easing: 'ease-out' });
  if (clash) { const band = el.querySelector('.band'); if (band) band.animate([{ scale: '1' }, { scale: '1.04' }, { scale: '1' }], { duration: 380, easing: EASE }); }
  if (conquer) burst(el.querySelector('.band').getBoundingClientRect(), color, 'Conquered');
}
function banner(text, mine, col) {
  const b = document.createElement('div'); b.className = 'turnban' + (mine ? ' mine' : ''); if (col) b.style.setProperty('--sc', col);
  b.innerHTML = `<span>${esc(text)}</span>`; document.body.appendChild(b);
  b.animate([{ opacity: 0, clipPath: 'inset(0 50% 0 50%)' }, { opacity: 1, clipPath: 'inset(0 0 0 0)', offset: 0.2 }, { opacity: 1, offset: 0.75 }, { opacity: 0, clipPath: 'inset(0 0 0 0)' }], { duration: 1500, easing: EASE, fill: 'forwards' }).onfinish = () => b.remove();
}

function logHtml(n) {
  const G = S.G, me = humanSeat();
  return G.log.slice(-n).map(l => `<p class="${l.t.startsWith('—') ? 'turn' : ''} ${l.t.startsWith('✋') ? 'man' : ''}"${l.pi >= 0 && l.pi < G.P.length ? ` style="border-color:${seatColor(G, l.pi, me)}"` : ''}>${esc(youFix(l.t))}</p>`).join('')
    + S.chat.slice(-12).map(c => `<p class="chat">${esc(c.who)} says: ${esc(c.text)}</p>`).join('');
}
function barHtml() {
  const G = S.G, me = humanSeat(), a = RB.actor(G), P = G.pend;
  let msg = '', btns = [];
  const spec = S.net && S.net.role === 'spec';
  const isMine = myTurnUI(G, me) && a === me;
  const tc = G.chain.length ? G.chain[G.chain.length - 1] : null;
  const top = tc ? (tc.lbl ? tc.lbl + ' (' + card(G.O[tc.uid].c).name + ')' : card(G.O[tc.uid].c).name + (tc.abil !== undefined ? '’s ability' : '')) : '';
  const netp = S.net ? `<button class="netpill codechip ${S.net.status === 'open' ? 'ok' : ''}" data-act="copycode" title="Copy the room code">Room <b>${esc(S.net.code)}</b> <span aria-hidden="true">⧉</span>${S.net.status !== 'open' ? ' · ' + esc(S.net.status) : ''}</button>${hintPill()}` : '';
  if (G.win !== null) { msg = winText(G); if (!isGuest()) { if (matchOn()) btns.push(['nextgame', 'Next game', 'pri']); else btns.push(['rematch', S.match ? 'New match' : 'Rematch', 'pri']); } btns.push(['leave', 'Menu']); }
  else if (spec) msg = `Watching · ${esc(G.names[a] || '')} to act`;
  else if (G.uv && G.uv.by === me) msg = `Waiting for the others to allow your undo…`;
  else if (eqmState()) { const r = eqmBar(); msg = r.msg; btns.push(...r.btns); }
  else if (!isMine) { msg = a >= 0 ? `${esc(G.names[a])} ${G.names[a] === 'You' ? 'are' : 'is'} ${P ? 'choosing' : G.prio ? 'responding' : G.sd ? 'in the showdown' : 'playing'}…` : ''; }
  else if (P && P.kind === 'mull') msg = 'Choose up to 2 cards to send back';
  else if (P && P.kind === 'target' && P.what === 'settPick') { msg = `${esc(P.label)} <small>${S.picks.length}/1</small>`; btns.push(P.cands.length > 1 ? ['confirm', 'Save this one', 'pri'] : ['settyes', 'Save it', 'pri'], ['settno', 'Don\u2019t save']); }
  else if (P && P.kind === 'target' && P.moveDamage) { msg = esc(P.label); if (S.picks.some(u => P.cands.includes(u))) btns.push(['confirm', 'Deal damage', 'pri']); btns.push(['declinemovedamage', 'Skip damage']); }
  else if (P && P.kind === 'target') { const tot = P.maxTotM !== undefined ? S.picks.reduce((s, u) => s + (G.O[u] ? RB.might(G, G.O[u]) : 0), 0) : 0;
    msg = `${esc(P.label || 'Choose a target')} <small>${P.n >= 9 ? `${S.picks.length} chosen` : `${S.picks.length}/${P.n}`}${P.maxTotM !== undefined ? ` · total might ${tot}/${P.maxTotM}` : ''}</small>`; btns.push(['confirm', 'Confirm', 'pri'], ['botpick', 'Let the bot pick'], ['skip', 'Skip effect']); }
  else if (P && P.kind === 'discard') { msg = `${P.label ? esc(P.label) : `Discard ${P.n}${P.only ? ' ' + TYPE_NAME[P.only] + (P.n > 1 ? 's' : '') : ''}`} <small>${S.picks.length}/${P.n} chosen</small>`; btns.push(['confirm', 'Confirm Discard', 'pri discard-action']); if (P.only) btns.push(['botpick', 'Pick for me']); }
  else if (P && P.kind === 'dmg') {
    const picked = S.picks.filter(u => P.cands.includes(u)), r = RB.dmgSplit(P, picked);
    msg = `${esc(P.label)} <small>Tap ${P.role === 'att' ? 'attackers' : 'defenders'} in the order to deal damage. Each one takes lethal before the next${picked.length ? ` · ${r.left > 0 ? r.left + ' left to assign' : 'all assigned'}` : ''}${Object.values(P.tier).includes(0) ? ' · Tank units first' : ''}${Object.values(P.tier).includes(2) ? ' · Backline units last' : ''}</small>`;
    btns.push(['dmgok', 'Confirm', 'pri', !picked.length], ['dmgauto', 'Auto-assign'], ['dmgreset', 'Reset', '', !picked.length]);
  }
  else if (P && P.kind === 'predict') { msg = esc(P.label); }
  else if (P && P.kind === 'showoff') { msg = esc(P.label); btns.push(['soNone', "Don't show off"], ['soAuto', 'Choose for me']); }
  else if (P && P.kind === 'handpick') { msg = esc(P.label); }
  else if (P && P.kind === 'dest') { msg = `${esc(P.label)} <small>Tap a place below, or Move here on the board</small>`; for (const d of P.dests) btns.push(['destc', esc(destLabel(G, d, P.uid)), '', false, d]); btns.push(['destauto', 'Choose for me']); }
  else if (P && P.kind === 'equip') { msg = esc(P.label); btns.push(['confirm', 'Attach', 'pri']); }
  else if (P && P.kind === 'choice') { msg = esc(P.label); (P.options || []).forEach((o, i) => btns.push(['choice', esc(o), i ? '' : 'pri', false, i])); }
  else if (P && P.kind === 'bfpick') msg = 'Choose your battlefield';
  else if (G.prio) {
    // Dec 31: say at once whether you can respond, and how many of your cards are lit up for it
    const ch = chainTargets(G), can = RB.hasResponse(G, me), n = can ? respCount(G, me) : 0;
    const by = tc && tc.ctl !== me ? `${esc(G.names[tc.ctl])} ${tc.abil !== undefined ? 'used' : 'played'} ` : '';
    const chose = ch.length ? ` <small>It chose ${esc(ch.map(u => card(G.O[u].c).name.split(',')[0]).join(', '))}</small>` : '';
    if (!can) { msg = `<span class="resp no">${by}${esc(top)}. You can’t respond</span>${chose} <small>${G.noResp === me ? 'Nothing you have can be played now, so it goes ahead…' : 'Nothing you have can be played now'}</small>`; if (G.noResp !== me) btns.push(['pass', 'Let it resolve', 'pri']); }
    else { msg = `<span class="resp yes">${by}${esc(top)}. You can respond</span>${chose} <small>${n ? `${n} card${n > 1 ? 's' : ''} you can play now ${n > 1 ? 'are' : 'is'} lit up · ` : ''}Reactions only</small>`; btns.push(['pass', 'Pass Priority', 'pri']); }
  }
  else if (G.sd && G.noResp === me) msg = `${G.sd.combat ? 'Combat' : 'Showdown'} at ${esc(card(G.bfs[G.sd.bf].c).name)} <small>You have nothing to play here, so you pass…</small>`;
  else if (G.sd) { msg = `${G.sd.combat ? 'Combat' : 'Showdown'} at ${esc(card(G.bfs[G.sd.bf].c).name)} <small>play an Action or Reaction, or pass</small>`; btns.push(['pass', 'Pass Priority', 'pri']); }
  else if (S.selMode) { const n = S.sel.length, to = selDests(G, me);
    msg = !n ? 'Tap the units to move together <small>then tap where they go</small>'
      : !to.length ? `These ${n} units can\u2019t all move to the same place <small>tap one to drop it</small>`
      : `${n} selected <small>tap a lit ${to.some(d => d !== 'base') ? 'battlefield' : ''}${to.some(d => d !== 'base') && to.includes('base') ? ' or ' : ''}${to.includes('base') ? 'your base' : ''} to move ${n > 1 ? 'them' : 'it'}</small>`; }
  else {
    msg = 'Your turn';
    btns.push(['end', 'End turn', 'pri']);
    if (Object.values(G.O).some(o => selCan(G, me, o.uid))) btns.push(['selmode', 'Move units']);
  }
  if (G.win === null && !spec && P && P.pi === me && myCanCancel()) btns.unshift(['cancelc', 'Cancel', '', false, undefined, 'Back out of this choice. Nothing is paid.']);
  else if (G.win === null && !spec && S.selMode) btns.push(['cancelc', 'Cancel move']);
  const controls = [];
  if (G.win === null && !spec && G.bots[me] && (S.mode !== 'watch' || S.net)) controls.push(['auto', 'Stop autopilot', 'pri']);
  if (hintCan()) controls.push(['hint', 'Hint', 'hint-btn', false, undefined, 'See a suggested play']);
  if (S.net) controls.push(['chat', 'Chat']);
  controls.push(['matchmenu', 'More', 'match-more']);
  const decision = btns.length ? `<div class="row bar-decisions">${btns.map(matchButtonHtml).join('')}</div>` : '';
  return `<div class="bar${G.prio && isMine ? ' inprio' : ''}">${chainHtml(G, me)}<div class="msgl">${netp}${msg}</div><div class="bar-controls">${decision}<div class="row bar-utilities">${controls.map(matchButtonHtml).join('')}</div></div></div>`;
}

/* Dec 31: the chain, laid out. While two or more things wait on it, every item shows top first: what resolves first,
   what comes next, what resolves last, who played it and what it chose. Once it has all resolved, a short recap says
   what each one did, in order, for a few seconds (or until closed). Everything here is already public: chain items
   are face up, and the recap is made of the game log's own lines. */
const RECAP_MS = 9000;
function chainName(G, it) { const o = G.O[it.uid], c = o && card(o.c); return it.lbl || (c ? c.name.split(',')[0] + (it.abil !== undefined ? '’s ability' : '') : 'An ability'); }
function chainText(G, it) { const o = G.O[it.uid], c = o && card(o.c); if (!c) return ''; const t = it.abil !== undefined ? ((c.fx.abilities || [])[it.abil] || {}).text || '' : c.text || ''; const x = t.replace(/\([^)]*\)/g, '').replace(/^(\s*\[(?:Action|Reaction|Hidden|Repeat|Legion)\][^\[]*?(?=\[|[A-Z]))+/, '').replace(/\s*\[>\]\s*/g, ': ').replace(/\{M\}/g, 'Might').replace(/\[([^\]]+)\]/g, '$1').replace(/\s+/g, ' ').trim(); return x.length > 96 ? x.slice(0, 94).replace(/\s\S*$/, '') + '…' : x; }
function chainWhen(k, n) { return k === 0 ? 'First' : k === n - 1 ? 'Last' : 'Next'; }
function chainHtml(G, me) {
  const ch = G.chain || [];
  if (ch.length < 2) return recapHtml(G, me);
  const rows = ch.slice().reverse().map((it, k) => {
    const tg = Object.values(it.tgs || {}).filter(Array.isArray).flat().filter(u => G.O[u]).map(u => card(G.O[u].c).name.split(',')[0]);
    return `<li style="--sc:${seatColor(G, it.ctl, me)}"><span class="ck">${k + 1}</span><span class="cw">${chainWhen(k, ch.length)}</span><span class="cn2"><b>${esc(chainName(G, it))}</b> <span class="cby">${esc(G.names[it.ctl])}</span>${tg.length ? ` <span class="ctg">→ ${esc(tg.join(', '))}</span>` : ''}<span class="cx">${esc(chainText(G, it))}</span></span></li>`;
  }).join('');
  return `<div class="chainp" aria-label="The chain, top resolves first"><div class="chh">The chain <small>${ch.length} waiting · the top one resolves first</small></div><ol>${rows}</ol></div>`;
}
function recapHtml(G, me) {
  const R = G.lastChain; if (!R || !R.steps || R.steps.length < 2 || S.recapX === R.id || (G.chain || []).length) return '';
  if (!S.recapAt || S.recapAt.id !== R.id) S.recapAt = { id: R.id, t: Date.now() };
  const left = RECAP_MS - (Date.now() - S.recapAt.t); if (left <= 0) return '';
  clearTimeout(S.recapT); S.recapT = setTimeout(() => { if (S.view === 'game') render(); }, left + 60);
  const rows = R.steps.map((st, k) => `<li style="--sc:${seatColor(G, st.by, me)}"><span class="ck">${k + 1}</span><span class="cw">${chainWhen(k, R.steps.length)}</span><span class="cn2"><b>${esc(st.t)}</b> <span class="cby">${esc(G.names[st.by])}</span>${st.lines.slice(0, 4).map(l => `<span class="cx">${esc(youFix(l.t))}</span>`).join('') || '<span class="cx">Nothing changed.</span>'}</span></li>`).join('');
  return `<div class="chainp recap" aria-label="What the chain did, in order"><div class="chh">What happened, in order <button class="btn sm chx" data-act="recapx" aria-label="Close the recap">✕</button></div><ol>${rows}</ol></div>`;
}
/* how many of your cards you could play or use right now (only you see it) */
function respCount(G, me) {
  const p = G.P[me]; let n = 0;
  const srcs = p.hand.concat(p.champ && G.O[p.champ] && G.O[p.champ].zone === 'champ' ? [p.champ] : []).concat(Object.values(G.O).filter(o => o.fd && o.ctl === me && o.zone === 'bf').map(o => o.uid));
  for (const u of srcs) if (RB.playOptions(G, me, u).length) n++;
  for (const o of Object.values(G.O)) if ((o.zone === 'legend' || o.zone === 'base' || o.zone === 'bf') && o.ctl === me && !o.fd && boardResp(G, me, o)) n++;
  return n;
}
function boardResp(G, me, o) { const ab = card(o.c).fx.abilities || []; return RB.abilityOptions(G, me, o.uid).some(i => !String(i).startsWith('equip') && ab[i] && !ab[i].ops.every(x => x.op === 'add')); }
function matchButtonHtml([action, label, cls, disabled, value, tip]) {
  return `<button class="btn sm ${cls || ''}" data-act="${action}" ${action === 'matchmenu' ? 'aria-haspopup="dialog" aria-label="More match options"' : ''} ${value !== undefined ? `data-v="${value}"` : ''} ${tip ? `title="${esc(tip)}"` : ''} ${disabled ? 'disabled' : ''}>${label}</button>`;
}

function matchMenuHtml() {
  const G = S.G, me = humanSeat();
  const spec = S.net && S.net.role === 'spec';
  const canAssist = G.win === null && !spec && (S.mode !== 'watch' || S.net);
  const assist = [];
  if (canAssist) {
    const canRewind = isGuest() ? !!G.ucan?.[me] : canUndo(me);
    const undoRequests = isGuest() ? G.uk?.[me] || 0 : undoCount(me);
    const needsVote = undoRequests >= UNDO_FREE && G.P.some((p, i) => i !== me && !G.bots[i]);
    assist.push(['auto', G.bots[me] ? 'Stop autopilot' : 'Autopilot']);
    assist.push(['undo', needsVote ? 'Undo (ask)' : 'Undo', '', !canRewind || !!G.uv]);
  }
  const table = [['logsheet', 'History'], ['trash', 'Trash']];
  if (G.win === null && !spec) table.push(['tools', 'Hand tools']);
  const game = [['settings', 'Settings']];
  if (G.win === null) game.push(['leave', 'Leave match']);
  const review = G.win !== null ? reviewRecs().map((r, i, all) => ['review', all.length > 1 ? `Review last game for ${esc(r.names[r.seat])}` : 'Review last game', '', false, esc(r.id)]) : [], hm = hintMenu();
  const group = (title, actions, note) => actions.length || note ? `<section class="match-menu-group"><h3>${title}</h3>${note ? `<p class="muted">${note}</p>` : ''}<div class="match-menu-actions">${actions.map(matchButtonHtml).join('')}</div></section>` : '';
  return `<div class="match-menu"><div class="match-menu-head"><h2 id="match-menu-title" class="cn" tabindex="-1">Match menu</h2><button class="btn sm" data-act="close">Close</button></div>${group('Review', review)}${group('Assistance', assist)}${hm ? group('Hints', hm.acts, hm.note) : ''}${group('Table', table)}${group('Match', game)}</div>`;
}

function refreshMatchMenu() {
  if (S.sheetKind !== 'match-menu') return;
  const markup = matchMenuHtml();
  if (markup === S.matchMenuMarkup) return;
  const action = document.activeElement?.dataset.act;
  S.matchMenuMarkup = markup;
  $('#sheetPn').innerHTML = markup;
  ($(`.match-menu [data-act="${action}"]:not(:disabled)`) || $('#match-menu-title')).focus({ preventScroll: true });
}
// The engine has already resolved all ties. Animate only the public, final roll.
function startRoll(G) {
  const key = G.gid + '|' + G.roll.r.join('-');
  if (S.rollKey === key) return;
  S.rollKey = key;
  clearTimeout(S.rollTimer);
  S.rollUntil = 0;
  if (RM() || typeof RiftDice === 'undefined') return;
  const duration = RiftDice.duration(G.P.length);
  S.rollUntil = Date.now() + duration;
  S.rollTimer = setTimeout(() => {
    S.rollUntil = 0;
    if (S.view === 'game' && S.G?.phase === 'roll') renderGame();
  }, duration);
}
function diceImpact(bounce, slot) {
  const ctx = audio();
  if (!ctx || ctx.state !== 'running') return;
  const time = ctx.currentTime, gain = ctx.createGain();
  const click = ctx.createBufferSource(), filter = ctx.createBiquadFilter();
  click.buffer = noiseBuf(ctx, .055, false);
  filter.type = 'bandpass';
  filter.frequency.value = 1100 + slot * 270 + bounce * 170;
  filter.Q.value = 2;
  gain.gain.setValueAtTime(.42 / bounce, time);
  gain.gain.exponentialRampToValueAtTime(.001, time + .05);
  click.connect(filter).connect(gain).connect(bus('dice'));
  click.start(time);
}
function rollOverlay() {
  const G = S.G, me = humanSeat(), P = G.pend, R = G.roll, n = G.P.length;
  if (!R.chosen) startRoll(G);
  const rolling = !R.chosen && S.rollUntil && Date.now() < S.rollUntil;
  const order = [me].concat(others(G, me));
  const dice = R.chosen ? '' : `<div class="dice n${n}">${order.map(pi => {
    const won = !rolling && R.w === pi;
    return `<div class="die${won ? ' win' : ''}" style="--seat:${seatColor(G, pi, me)}">
      <div class="die-well" aria-hidden="true"><canvas data-d20="${R.r[pi]}"></canvas></div>
      <b>${esc(G.names[pi])}</b><small>${rolling ? 'Rolling…' : 'Rolled ' + R.r[pi]}</small>
    </div>`;
  }).join('')}</div>`;
  const chooser = P && P.kind === 'first' && P.pi === me && myTurnUI(G, me);
  const why = R.chosen ? 'lost the last game' : `rolled higher${R.rerolls ? ' after a tie' : ''}`;
  let foot;
  if (chooser && n === 2) foot = `<p>${G.names[me] === 'You' ? 'You' : esc(G.names[me])} ${why}. Go first or second?</p><p class="muted" style="font-size:14px;margin-top:-6px">Going second, you channel an extra rune on your first turn.</p><div class="row" style="justify-content:center"><button class="btn pri" data-act="gofirst" data-first="1">Go first</button><button class="btn" data-act="gofirst" data-first="0">Go second</button></div>`;
  else if (chooser) foot = `<p>${G.names[me] === 'You' ? 'You' : esc(G.names[me])} ${why}. Who goes first?</p><p class="muted" style="font-size:14px;margin-top:-6px">Play goes around the table in seat order. ${G.P.length === 4 ? 'The first player’s battlefield is removed. ' : ''}The last player channels an extra rune.</p><div class="row" style="justify-content:center">${order.map((pi, k) => `<button class="btn ${k ? '' : 'pri'}" data-act="gofirst" data-seat="${pi}">${pi === me ? (G.names[me] === 'You' ? 'Me' : esc(G.names[me])) : esc(G.names[pi])}</button>`).join('')}</div>`;
  else foot = `<p class="muted">${esc(G.names[R.w])} ${why} and is choosing…</p>`;
  return `<div class="cover roll"><div class="roll-panel"><h2 class="cn">${R.chosen ? 'Who goes first?' : 'Roll for turn order'}</h2><p class="muted" style="margin:0">${R.chosen ? `Game ${S.match ? S.match.game : 2} of the match.` : 'Highest roll chooses who goes first.'}</p>${dice}<div class="roll-choice" ${rolling ? 'inert style="visibility:hidden"' : ''}>${foot}</div></div></div>`;
}
function bfPickOverlay() {
  const G = S.G, me = humanSeat(), P = G.pend;
  if (!(P && P.pi === me && myTurnUI(G, me))) return `<div class="cover roll"><div><h2 class="cn">Choosing battlefields</h2><p class="muted">${esc(G.names[P.pi])} is picking a battlefield…</p></div></div>`;
  const tiles = P.options.map(ci => { const c = card(ci); return `<button class="bftile" data-act="bfpick" data-v="${ci}">${S.art && c.img ? `<img src="${esc(RB.imgUrl(c, 640))}" data-raw="${esc(RB.imgUrl(c))}" alt="">` : ''}<span class="cn">${esc(c.name)}</span><small>${rt(c.text)}</small></button>`; }).join('');
  return `<div class="cover roll"><div style="max-width:980px"><h2 class="cn">Choose your battlefield</h2><p class="muted" style="margin:0 0 12px">${G.P.length === 4 ? 'If you go first, your battlefield is removed.' : 'It goes into play on the centre line.'}</p>${(G.usedBfs && (G.usedBfs[me] || []).length) ? `<p class="muted" style="margin:-6px 0 12px">Already used this match: ${esc(G.usedBfs[me].join(', '))}</p>` : ''}<div class="bftiles">${tiles}</div></div></div>`;
}
// best of 3: each player's battlefields from the games played so far, which they can't use again this match
function matchUsedBfs(G) {
  const M = S.match; if (!M) return null;
  M.used = Array.isArray(M.used) ? M.used : [[], []];
  if (G && M.usedGame !== G.gid) { M.usedGame = G.gid; (G.bfs || []).forEach((b, i) => { const pi = b.owner >= 0 ? b.owner : i; const nm_ = card(b.c).name; (M.used[pi] = M.used[pi] || []); if (!M.used[pi].includes(nm_)) M.used[pi].push(nm_); }); }
  return M.used.map(l => l.slice());
}
function matchOn() { return !!(S.match && S.match.wins.every(w => w < 2)); }
function winText(G) {
  if (G.format === '2v2') { const t = G.teams[G.win]; const who = G.P.map((p, i) => i).filter(i => G.teams[i] === t).map(i => G.names[i]); return `${esc(who.join(' and '))} win`; }
  return `${esc(G.names[G.win])} ${G.names[G.win] === 'You' ? 'win' : 'wins'}`;
}
function scoreLine(G) {
  if (G.format === '2v2') return [0, 1].map(t => `${G.P.map((p, i) => i).filter(i => G.teams[i] === t).map(i => esc(G.names[i])).join(' & ')} ${G.teamPts[t]}`).join(' – ');
  return G.P.map((p, i) => `${esc(G.names[i])} ${p.pts}`).join(' · ');
}
// The board is redrawn whenever anything changes (a bot's step, a network update), which used to replay an overlay's
// fade-in each time and made screens like the opening hand flash. An overlay now animates in only when it first appears.
function steadyOverlay(html) {
  const key = html ? (/<h2 class="cn">([^<]*)/.exec(html) || [, 'x'])[1] : '';
  const still = key && key === S.ovKey; S.ovKey = key;
  return still ? html.replace('class="cover', 'class="cover still') : html;
}
function predInit(P) { const key = P.cards.join(','); if (!S.pred || S.pred.key !== key) S.pred = { key, keep: P.cards.slice(), rec: [] }; }
function predictOverlay() {
  const G = S.G, P = G.pend; predInit(P);
  const tile = (u, k, kept) => { const o = G.O[u], c = card(o.c), n = S.pred.keep.length;
    return `<div class="ptile ${kept ? '' : 'rec'}">${cardHtml(o, 'big').replace('data-u=', 'data-pu=')}<div class="row" style="justify-content:center;gap:4px;margin-top:6px">${kept ? `<button class="btn sm" data-act="predmv" data-u="${u}" data-d="-1" ${k ? '' : 'disabled'} aria-label="Move ${esc(c.name)} up">◀</button>` : ''}<button class="btn sm ${kept ? '' : 'pri'}" data-act="predtg" data-u="${u}">${kept ? 'Recycle' : 'Keep'}</button>${kept ? `<button class="btn sm" data-act="predmv" data-u="${u}" data-d="1" ${k < n - 1 ? '' : 'disabled'} aria-label="Move ${esc(c.name)} down">▶</button>` : ''}</div>${kept ? `<small class="muted">${k === 0 ? 'Top of deck' : 'Card ' + (k + 1)}</small>` : '<small class="muted">To the bottom</small>'}</div>`; };
  const from = P.from && P.from !== 'Effect' ? ` <small class="muted">· ${esc(P.from)}</small>` : '';
  const how = P.n > 1 ? 'Recycle any of these cards to the bottom of your deck. Put the rest back in the order shown, left is the top.' : 'This is the top card of your deck. Keep it on top, or recycle it to the bottom.';
  return `<div class="cover pred"><div style="max-width:1000px"><h2 class="cn">Predict${P.n > 1 ? ' ' + P.n : ''}${from}</h2><p class="muted" style="margin:0 0 10px">${how}</p>
    <div class="ptiles" style="--cw:clamp(84px,17vw,140px);--ch:calc(var(--cw) * 1.396)">${S.pred.keep.map((u, k) => tile(u, k, true)).join('')}${S.pred.rec.map((u, k) => tile(u, k, false)).join('')}</div>
    <div class="row" style="justify-content:center;margin-top:12px"><button class="btn pri" data-act="predok">Done${S.pred.rec.length ? ` · recycle ${S.pred.rec.length}` : ''}</button><button class="btn" data-act="predauto">Choose for me</button></div></div></div>`;
}
/* Sabotage, Mindsplitter and the like: the chosen opponent's hand, shown only to the caster, to pick a card from */
function handPickOverlay() {
  const G = S.G, P = G.pend, src = G.O[P.src], sc = src && card(src.c), opp = G.names[P.opp];
  const verb = { recycle: 'Recycle', discard: 'Discard', discardDraw: `Pay ${P.xp} XP`, banishHold: 'Banish', playStun: 'Choose' }[P.act] || 'Choose';
  const tile = u => { const o = G.O[u], ok = P.ok.includes(u);
    return `<div class="ptile ${ok ? '' : 'rec'}">${cardHtml(o, 'big').replace('data-u=', 'data-pu=')}${ok ? `<button class="btn sm pri" data-act="hpPick" data-u="${u}" style="margin-top:6px">${esc(verb)}</button>` : `<small class="muted" style="margin-top:6px">Can't choose</small>`}</div>`; };
  const whose = opp === 'You' ? 'Your' : esc(opp) + "'s";
  const what = P.filter === 'nonUnit' ? 'a non-unit card' : P.filter === 'unit' ? 'a unit' : (P.filter || '').startsWith('dom:') ? `a ${esc(P.filter.slice(4))} card` : 'a card';
  const how = !P.cards.length ? 'Their hand is empty.' : !P.ok.length ? `There's no ${what.replace(/^an? /, '')} here to choose.` : P.act === 'recycle' ? `Choose ${what}. It goes to the bottom of ${esc(opp)}'s deck.` : P.act === 'discard' ? `Choose ${what}. ${esc(opp)} discards it.` : P.act === 'discardDraw' ? `You may pay ${P.xp} XP (you have ${G.P[P.pi].xp}) to choose a card. ${esc(opp)} discards it and draws ${P.n || 1}.` : P.act === 'banishHold' ? `Choose ${what} to banish. It goes back to ${esc(opp)}'s hand when they hold a battlefield.` : P.act === 'playStun' ? `You may choose a unit. ${esc(opp)} plays it to a battlefield for free, and it's stunned.` : `Choose ${what}.`;
  const skip = !P.ok.length ? ['hpNone', 'Done', 'pri'] : P.may ? ['hpNone', P.act === 'discardDraw' ? "Don't pay" : "Don't choose", ''] : null;
  return `<div class="cover pred hp"><div style="max-width:1000px"><h2 class="cn">${whose} hand${sc ? ` <small class="muted">· ${esc(sc.name)}</small>` : ''}</h2>
    <p class="muted" style="margin:0 0 10px">${how} Only you can see these cards.</p>
    <div class="ptiles" style="--cw:clamp(84px,16vw,132px);--ch:calc(var(--cw) * 1.396)">${P.cards.filter(u => G.O[u]).map(tile).join('')}</div>
    <div class="row" style="justify-content:center;margin-top:14px">${skip ? `<button class="btn ${skip[2]}" data-act="${skip[0]}">${skip[1]}</button>` : ''}${P.ok.length ? '<button class="btn" data-act="hpAuto">Choose for me</button>' : ''}</div></div></div>`;
}
/* [Show Off]: as a card is played, its player may reveal a matching card from hand or pick another friendly one on the board */
function showOffOverlay() {
  const G = S.G, P = G.pend, src = G.O[P.src], sc = src && card(src.c);
  const tile = u => { const o = G.O[u], c = card(o.c), mt = o.zone !== 'hand' && c.type === 'U' ? RB.might(G, o) : c.m;
    const facts = [c.type === 'U' && mt !== null && mt !== undefined ? `might ${mt}` : '', c.p ? `power cost ${c.p}` : '', c.e ? `energy ${c.e}` : ''].filter(Boolean).join(' · ');
    return `<div class="ptile">${cardHtml(o, 'big').replace('data-u=', 'data-pu=')}<button class="btn sm pri" data-act="soPick" data-u="${u}" style="margin-top:6px">Show off</button><small class="muted">${esc(facts)}</small></div>`; };
  const hand = P.cands.filter(u => G.O[u] && G.O[u].zone === 'hand'), board = P.cands.filter(u => G.O[u] && G.O[u].zone !== 'hand');
  const sect = (t, list) => list.length ? `<h3 class="cn" style="font-size:15px;margin:12px 0 6px">${t}</h3><div class="ptiles" style="--cw:clamp(84px,16vw,132px);--ch:calc(var(--cw) * 1.396)">${list.map(tile).join('')}</div>` : '';
  return `<div class="cover pred so"><div style="max-width:1000px"><h2 class="cn">Show off ${esc(P.what || 'a card')}</h2>
    <p class="muted" style="margin:0 0 4px">As you play <b>${esc(sc ? sc.name : 'this')}</b>, you may reveal ${esc(P.what || 'a card')} from your hand or pick one of yours on the board. Everyone sees what you show. A card from hand stays in your hand.</p>
    ${sc ? `<p class="tl" style="margin:0 0 6px">${esc(sc.name)}: ${esc((sc.text || '').replace(/\([^()]*\)/g, '').replace(/\s+/g, ' ').trim())}</p>` : ''}
    ${sect('From your hand', hand)}${sect('On the board', board)}
    <div class="row" style="justify-content:center;margin-top:14px"><button class="btn" data-act="soNone">Don't show off</button><button class="btn" data-act="soAuto">Choose for me</button></div></div></div>`;
}
function mullOrder(G, me) {
  const n = G.n || G.P.length, pos = (me - G.first + n) % n;
  if (pos === 0) return 'You go first.';
  const ord = ['first', 'second', 'third', 'fourth'][pos] || (pos + 1) + 'th';
  return pos === n - 1 ? `You go ${ord} and channel an extra rune on turn 1.` : `You go ${ord}.`;
}
function deckLookOverlay(P) {
  const tiles = (P.top || P.seen).map(uid => {
    const c = card(S.G.O[uid].c), choice = P.uids.indexOf(uid);
    return `<article class="deck-look-card">${S.art && c.img ? img(c, 260) : ''}<h3>${esc(c.name)}</h3>
      <div class="rt">${rt(c.text)}</div>
      ${choice >= 0 ? `<button class="btn sm pri" data-act="choice" data-v="${choice}">${P.what === 'revealPlay' ? 'Play' : P.op.f?.any ? 'Draw' : 'Reveal and draw'}</button>` : ''}</article>`;
  }).join('');
  return `<div class="cover pred"><div><h2>${esc(P.label)}</h2><div class="ptiles">${tiles}</div>
    ${P.options.length > P.uids.length ? `<button class="btn" data-act="choice" data-v="${P.uids.length}">${P.uids.length ? esc(P.options[P.uids.length]) : 'Continue'}</button>` : ''}</div></div>`;
}
function overlayHtml() {
  const G = S.G, me = humanSeat(), P = G.pend;
  const hinted = html => hintCan() ? html.replace(/<\/div><\/div>$/, '<div class="hintrow"><button class="btn hint-btn" data-act="hint" title="See a suggested play">Hint</button></div></div></div>') : html;
  if ((P?.what === 'dig' || P?.what === 'revealPlay') && P.pi === me && myTurnUI(G, me) && !S.cover) return hinted(deckLookOverlay(P));
  if (P && P.kind === 'predict' && P.pi === me && myTurnUI(G, me) && P.cards && !S.cover) return hinted(predictOverlay());
  if (P && P.kind === 'showoff' && P.pi === me && myTurnUI(G, me) && !S.cover) return hinted(showOffOverlay());
  if (P && P.kind === 'handpick' && P.pi === me && myTurnUI(G, me) && !S.cover) return hinted(handPickOverlay());
  if (G.phase === 'bfpick' && P && P.kind === 'bfpick' && !S.cover) return bfPickOverlay();
  if (G.roll && G.phase === 'roll' && !S.cover) return rollOverlay();
  if (S.cover) return `<div class="cover"><div><h2 class="cn">${esc(poss(G.names[me]))} turn to act</h2><p class="muted">Pass the device, then reveal.</p><button class="btn pri" data-act="uncover">Reveal my hand</button></div></div>`;
  if (P && P.kind === 'mull' && P.pi === me && myTurnUI(G, me)) {
    return hinted(`<div class="cover"><div><h2 class="cn">Opening hand</h2><p class="muted">Tap up to 2 cards to put on the bottom and redraw. ${mullOrder(G, me)}</p>
    <div class="mull" style="--cw:clamp(96px,22vw,150px);--ch:calc(var(--cw) * 1.396)">${G.P[me].hand.map(u => cardHtml(G.O[u], 'big ' + (S.picks.includes(u) ? 'pick' : '')).replace('data-u=', 'data-mu=')).join('')}</div>
    <button class="btn pri" data-act="mull">${S.picks.length ? 'Redraw ' + S.picks.length : 'Keep hand'}</button></div></div>`);
  }
  if (G.win !== null) return endReady(G) ? endScreen(G) : '';
  return '';
}
/* The end screen waits for the winning play to finish: a short beat after the win, then until no card, spell,
   particle, dragon or lane animation is still running, and never longer than END_MAX. */
const END = { key: null, ready: false, t: 0, at: 0 };
const END_MAX = 7000;
const endKey = G => `${G.gid}|${G.win}|${G.tn}`;
function endMin() { return S.endMin != null ? S.endMin : RM() ? 600 : 1600; }
function fxRunning() {
  if (PFX.ps.length) return true;
  if (S.elderHide && S.elderHide.until > Date.now()) return true;
  if ((S.fxHold || 0) > Date.now() || (S.rimHold || 0) > Date.now()) return true;
  if (Object.values(LN.st || {}).some(st => st && st.busy)) return true;
  if (document.querySelector('.ghost:not(.dragghost),.burst,.ring,.reveal,.playrev,.drgfx,.burnc,.fxl,.sigil,.firering,.fireflash,.voidring,.voidflash,.turnban')) return true;
  try {
    return document.getAnimations().some(a => {
      if (a.playState !== 'running') return false;
      const t = a.effect && a.effect.getComputedTiming && a.effect.getComputedTiming();
      if (!t || !isFinite(t.endTime)) return false; // looping scenery never ends, so it doesn't hold the screen back
      const el = a.effect.target; return !(el && el.closest && el.closest('.cover'));
    });
  } catch (e) { return false; }
}
function endReady(G) {
  const k = endKey(G);
  if (END.key !== k) { clearTimeout(END.t); END.key = k; END.ready = false; END.at = Date.now(); END.t = setTimeout(endPoll, endMin()); }
  return END.ready;
}
function endPoll() {
  const G = S.G; if (!G || G.win === null || endKey(G) !== END.key) return;
  if (Date.now() - END.at < END_MAX && fxRunning()) { END.t = setTimeout(endPoll, 200); return; }
  END.ready = true;
  if (S.view !== 'game' || document.querySelector('#app .cover')) { if (S.view === 'game') renderGame(); return; }
  const app = $('#app'); if (app) app.insertAdjacentHTML('beforeend', steadyOverlay(endScreen(G)));
}

/* Between games of a best of 3: sideboarding, and who starts the next game */
function sbDeckFor(seat) {
  const n = S.net, L = S.lastDecks;
  if (n && n.role === 'host') return seat === 0 ? { deck: n.deck, orig: n.deck0 || n.deck } : null;
  if (n) return n.role === 'guest' && n.myDeck ? { deck: n.myDeck, orig: n.myDeck0 || n.myDeck } : null;
  return L && L.decks[seat] && !L.bots[seat] ? { deck: L.decks[seat], orig: (L.orig || L.decks)[seat] } : null;
}
function sbSeats() { // the seats on this device that can sideboard
  const G = S.G; if (!G) return [];
  const seats = S.net ? (S.net.role === 'spec' ? [] : [S.net.seat]) : G.P.map((p, i) => i).filter(i => S.lastDecks && !S.lastDecks.bots[i]);
  return seats.filter(i => { const x = sbDeckFor(i); return x && (x.deck.side || []).length; });
}
function nextGameCtl(G, M) {
  const n = S.net, seats = sbSeats(), many = seats.length > 1;
  const sb = seats.map(i => `<button class="btn" data-act="sbopen" data-seat="${i}">Sideboard${many ? ' · ' + esc(G.names[i]) : ''}</button>`).join('');
  if (isGuest()) {
    const me = n.seat, ready = !!(M.ready && M.ready[me]) || !(M.wait || []).includes(me);
    return ready ? `${sb}<span class="muted ewait">Ready. Waiting for the host to start game ${M.game + 1}.</span>` : `${sb}<button class="btn pri" data-act="sbready">Ready for game ${M.game + 1}</button>`;
  }
  const wait = hostWaiting();
  return wait.length ? `${sb}<button class="btn pri" disabled>Waiting for ${esc(wait.map(g => g.name).join(' and '))} to sideboard</button>`
    : `${sb}<button class="btn pri" data-act="nextgame">Next game · game ${M.game + 1}</button>`;
}
function sbOpen(seat) {
  const x = sbDeckFor(seat); if (!x) return;
  S.sb = { seat, main: x.deck.main.slice(), side: (x.deck.side || []).slice(), need: x.deck.main.length, orig: x.orig, champ: x.deck.champ };
  sbRender();
}
function sbRender() {
  const B = S.sb; if (!B) return;
  const cnt = arr => { const m = new Map(); for (const i of arr) m.set(i, (m.get(i) || 0) + 1); return [...m].sort((a, b) => (card(a[0]).e - card(b[0]).e) || card(a[0]).name.localeCompare(card(b[0]).name)); };
  const row = (i, k, dir) => `<li class="bdr" style="${domStyle(card(i))}"><span class="bdn">${k}×</span><span class="bdnm" data-ci="${i}">${esc(card(i).name)}</span><span class="bde">${card(i).e}</span><button class="bdb" data-act="${dir === 'out' ? 'sb-out' : 'sb-in'}" data-ci="${i}" aria-label="${dir === 'out' ? 'Move one ' + esc(card(i).name) + ' to the sideboard' : 'Move one ' + esc(card(i).name) + ' into the deck'}">${dir === 'out' ? '→' : '←'}</button></li>`;
  const ch = B.champ >= 0 ? 1 : 0, mainN = B.main.length + ch, need = B.need + ch, ok = B.main.length === B.need;
  const changed = B.side.length !== (B.orig.side || []).length || cnt(B.side).join() !== cnt(B.orig.side || []).join();
  openSheet(`<h2 class="cn">Sideboard${S.G && sbSeats().length > 1 ? ' · ' + esc(S.G.names[B.seat]) : ''}</h2>
    <p class="muted">Swap cards between your deck and your sideboard for the next game. Your deck stays at ${need} cards${ch ? ', counting your champion' : ''}.</p>
    <div class="sbcols"><div class="bdsec"><div class="bdh">Deck <b class="${ok ? 'ok' : ''}">${mainN}/${need}</b></div><ul>${cnt(B.main).map(([i, k]) => row(i, k, 'out')).join('')}</ul></div>
    <div class="bdsec"><div class="bdh">Sideboard <b>${B.side.length}</b></div><ul>${cnt(B.side).map(([i, k]) => row(i, k, 'in')).join('') || '<li class="muted bdph">Empty</li>'}</ul></div></div>
    ${ok ? '' : `<p class="msg err">${B.main.length < B.need ? `Add ${B.need - B.main.length} more from the sideboard.` : `Take ${B.main.length - B.need} more out.`}</p>`}
    <div class="row" style="margin-top:12px;flex-wrap:wrap"><button class="btn pri sm" data-act="sb-done"${ok ? '' : ' disabled'}>Done</button><button class="btn sm" data-act="sb-reset"${changed || cnt(B.main).join() !== cnt(B.orig.main).join() ? '' : ' disabled'}>Back to my original deck</button><button class="btn sm" data-act="close">Cancel</button></div>`);
  S.sheetKind = 'sideboard';
}
function sbMove(ci, out) {
  const B = S.sb; if (!B) return;
  const from = out ? B.main : B.side, to = out ? B.side : B.main, at = from.lastIndexOf(ci);
  if (at < 0) return; from.splice(at, 1); to.push(ci); sbRender();
}
function sbDone() {
  const B = S.sb; if (!B) return;
  const x = sbDeckFor(B.seat); if (!x) { closeSheet(); return; }
  const r = RB.sideSwap(x.deck, B.main, B.side); if (r.err) { toast(r.err); return; }
  const n = S.net;
  if (n && n.role === 'host') n.deck = r.deck;
  else if (n) { n.myDeck = r.deck; n.ep.send({ t: 'side', main: B.main, side: B.side }, n.hostPeer); if (S.match) (S.match.ready = S.match.ready || {})[n.seat] = true; }
  else S.lastDecks.decks[B.seat] = r.deck;
  S.sb = null; closeSheet(); toast('Sideboard set for the next game.'); renderGame();
}

/* The match end screen: the result and score first, one line on how it ended, each player's final score and where
   their points came from, the best-of-3 standing, then one main button and the rest quieter. Dec 31: it builds in a
   short calm order (card, result, rows, buttons) and holds still when animations are off. */
function endHow(G) {
  const L = G.lastPt; if (!L || L.pi < 0) return '';
  const who = esc(G.names[L.pi]), bf = L.bf >= 0 && G.bfs[L.bf] ? esc(card(G.bfs[L.bf].c).name) : '';
  const how = L.why === 'conquer' ? `conquering ${bf || 'a battlefield'}` : L.why === 'hold' ? `holding ${bf || 'a battlefield'}` : L.why === 'burn out' ? 'an opponent burning out' : L.why === 'card effect' ? 'a card effect' : esc(L.why);
  return `${who} scored the last point by ${how} on turn ${L.tn}.`;
}
function endScreen(G) {
  const M = S.match, mdone = M && !matchOn(), me = humanSeat();
  const spec = S.net && S.net.role === 'spec', localMany = !S.net && (S.mode === 'hot' || S.mode === 'watch');
  const teamOf = i => (G.teams ? G.teams[i] : i), won = teamOf(me) === teamOf(G.win);
  const side = spec || localMany ? 'neutral' : won ? 'win' : 'loss';
  const tag = side === 'neutral' ? 'Game over' : M && mdone ? (won ? 'Match won' : 'Match lost') : won ? 'Victory' : 'Defeat';
  const legendOf = i => { const u = G.P[i].legend, o = u != null && G.O[u]; return o ? esc(C_(o).name) : ''; };
  // one row per player, or per team in 2v2, winner first, then highest score
  const groups = G.format === '2v2' ? [0, 1].map(t => ({ seats: G.P.map((p, i) => i).filter(i => G.teams[i] === t), pts: G.teamPts[t] }))
    : G.P.map((p, i) => ({ seats: [i], pts: p.pts }));
  groups.sort((a, b) => (teamOf(b.seats[0]) === teamOf(G.win)) - (teamOf(a.seats[0]) === teamOf(G.win)) || b.pts - a.pts);
  const target = G.target || 8, names = gr => gr.seats.map(i => esc(G.names[i])).join(' & ');
  const from = gr => { const t = { conquer: 0, hold: 0, other: 0 }; gr.seats.forEach(i => Object.entries(G.P[i].ptsBy || {}).forEach(([k, v]) => { t[k] = (t[k] || 0) + v; }));
    return [t.conquer && `${t.conquer} from conquering`, t.hold && `${t.hold} from holding`, t.other && `${t.other} from cards`].filter(Boolean).join(' · '); };
  const rows = groups.map((gr, k) => {
    const w = teamOf(gr.seats[0]) === teamOf(G.win), c = seatColor(G, gr.seats[0], me), f = from(gr), leg = gr.seats.map(legendOf).filter(Boolean).join(' & ');
    return `<div class="erow ${w ? 'w' : ''}" style="--c:${c};--i:${k}"><span class="edot"></span><div class="ename"><b>${names(gr)}${w ? ' <span class="ecrown" aria-label="Winner">♛</span>' : ''}</b><small>${[leg, f].filter(Boolean).join(' · ')}</small></div>
      <div class="ebar" aria-hidden="true"><i style="width:${Math.min(100, Math.round(gr.pts / target * 100))}%"></i></div><span class="epts" aria-label="${gr.pts} of ${target} points">${gr.pts}<small>/${target}</small></span></div>`;
  }).join('');
  // the line under the result says it in words: who won, and the score against the runner-up
  const wg = groups[0], rg = groups[1];
  const sub = !wg ? '' : side === 'win' && wg.seats.length === 1 && rg && groups.length === 2 ? `You beat ${names(rg)}, ${wg.pts} to ${rg.pts}.`
    : `${wg.seats.length > 1 || G.names[wg.seats[0]] === 'You' ? names(wg) + ' win' : names(wg) + ' wins'}${groups.length > 2 ? ` with ${wg.pts} points` : rg ? `, ${wg.pts} to ${rg.pts}` : ''}.`;
  let series = '';
  if (M) {
    const pip = (n) => [0, 1].map(k => `<i class="${k < n ? 'on' : ''}"></i>`).join('');
    const lead = M.wins[0] === M.wins[1] ? 'Series tied' : `${esc(G.names[M.wins[0] > M.wins[1] ? 0 : 1])} ${mdone ? (G.names[M.wins[0] > M.wins[1] ? 0 : 1] === 'You' ? 'win' : 'wins') + ' the match' : 'lead' + (G.names[M.wins[0] > M.wins[1] ? 0 : 1] === 'You' ? '' : 's')}`;
    series = `<div class="eseries"><div class="lab">Best of 3 · ${lead} ${Math.max(...M.wins)}–${Math.min(...M.wins)}</div><div class="epips">${[0, 1].map(i => `<span style="--c:${seatColor(G, i, me)}">${esc(G.names[i])} <span class="pips">${pip(M.wins[i])}</span></span>`).join('')}</div></div>`;
  }
  const main = matchOn() && !spec ? nextGameCtl(G, M) : isGuest() ? `<span class="muted ewait">${spec ? 'Waiting for the host.' : 'The host can start a rematch.'}</span>`
    : `<button class="btn pri" data-act="rematch">${M ? 'New match' : 'Rematch'}</button>`;
  const fxKey = `${G.win}|${G.tn}|${G.P.map(p => p.pts).join(',')}|${(G.log[G.log.length - 1] || {}).t}`;
  // fireworks wait until the card has built, so the two don't fight for attention
  if (side !== 'loss' && S.endFx !== fxKey) { S.endFx = fxKey; setTimeout(() => winFireworks([RiftTheme.acc, '#f0b429', '#4d9bff', '#ff6b5a']), 900); }
  const confetti = side !== 'win' || RM() ? '' : `<div class="confetti" aria-hidden="true">${Array.from({ length: 28 }, (x, k) => `<i style="--x:${(k * 37) % 100}%;--d:${(k * 53) % 90 / 100 + 0.6}s;--r:${(k * 71) % 360}deg;--c:${['var(--acc)', '#e8c35a', 'var(--Mind)', 'var(--Fury)', '#fff'][k % 5]}"></i>`).join('')}</div>`;
  const how = endHow(G), fmtTxt = G.format === 'ffa' ? G.P.length + '-player free-for-all' : G.format === '2v2' ? '2v2' : '1v1';
  return `<div class="cover endc ${side}${RM() ? ' still' : ''}">${confetti}<div class="endcard" role="dialog" aria-modal="true" aria-labelledby="endh" style="--n:${groups.length}">
    <div class="ehead"><p class="emeta">${M ? `Game ${M.game} of 3 · ` : ''}${fmtTxt} · ${G.tn} turn${G.tn === 1 ? '' : 's'}</p>
    <h2 class="cn" id="endh">${tag}</h2><p class="esub">${sub}</p>${how ? `<p class="ehow">${how}</p>` : ''}</div>
    <div class="erows">${rows}</div>${series}
    <div class="eacts"><div class="emain">${main}${reviewBtns('rvgo')}</div><div class="esec"><button class="btn" data-act="logsheet" data-v="log">Game log</button><button class="btn" data-act="leave">Back to menu</button></div></div></div></div>`;
}

/* ------------------------------------------------------------ how to play: guide, keyword taps, coach tips */
// keywords in a card's rules text: tap one for its meaning (a toast, so the card stays open)
function kwLinks(html) {
  if (!window.RiftLearn) return html;
  return html.replace(/<b>([A-Za-z\- ]+?)( \d+)?<\/b>/g, (m, k, n) => RiftLearn.kwDef(k) ? `<button class="kwl" data-act="kwtip" data-k="${esc(k)}">${esc(k)}${n || ''}</button>` : m);
}
// which tip fits this moment, if tips are on and it's the viewer's own decision. One at a time; each shows once.
function coachKey() {
  const G = S.G; if (!S.coach || !G || !window.RiftLearn || G.win !== null || S.cover) return null;
  if ((S.mode === 'watch' && !S.net) || (S.net && S.net.role === 'spec')) return null;
  const me = humanSeat(); if (!myTurnUI(G, me)) return null;
  const P = G.pend, seen = k => S.tipSeen.includes(k);
  const pick = (...ks) => ks.find(k => k && !seen(k)) || null;
  if (P) return P.pi === me ? pick({ bfpick: 'bfpick', mull: 'mull', dmg: 'dmg', target: 'target' }[P.kind]) : null;
  if (G.phase !== 'main') return null;
  if (G.prio) return pick('prio');
  if (G.sd) return pick('sd');
  if (G.turn !== me) return null;
  const mine = Object.values(G.O).filter(o => o.ctl === me);
  const readyMover = mine.some(o => o.zone === 'base' && RB.moveOptions(G, me, o.uid).length);
  const holds = G.bfs.some(b => b.ctrl === me);
  const close = RB.teamScore(G, me) === G.target - 1;
  const flagged = G.log.some(l => /^✋/.test(l.t || ''));
  return pick('turn', 'runes', readyMover && 'move', holds && 'ctrl', close && 'close', flagged && 'hand');
}
function coachHtml() { const k = coachKey(); S.tipNow = k; return k ? RiftLearn.tipHtml(k) : ''; }
function seeTip(k) { if (k && !S.tipSeen.includes(k)) { S.tipSeen = S.tipSeen.concat(k); store.set('tipseen', S.tipSeen); } }
function openLearn(page) {
  if (!window.RiftLearn) return;
  if (typeof page === 'number') seeChapter(page);
  openSheet(RiftLearn.sheet(page)); S.sheetKind = 'learn';
  const pn = $('#sheetPn'); if (pn) pn.scrollTop = 0;
}
function seeChapter(i) { const c = RiftLearn.CH[i]; if (c && !S.lrn.done.includes(c.id)) { S.lrn.done = S.lrn.done.concat(c.id); store.set('lrndone', S.lrn.done); } }
// a practice game: 1v1 against the bot with starter decks, tips on, no turn timer, no battlefield pick
function startPractice() {
  const L = RB.cards().filter(c => c.type === 'L'), by = n => L.find(c => c.name.startsWith(n));
  const a = by('Jinx') || L[0], b = by('Leona') || L.find(c => c !== a);
  S.coach = true; store.set('coach', true); S.tipSeen = []; store.set('tipseen', []);
  S.mode = 'bot'; S.format = 'duel'; S.match = null;
  const decks = [RB.buildStarter(a.i, 1), RB.buildStarter(b.i, 2)], names = seatNames(2), bots = [false, true];
  S.lastDecks = { decks, names, bots, format: 'duel', target: 8 };
  closeSheet(); startGame(decks, names, bots, 'duel', { pickBfs: false, target: 8 }); // practice always uses the standard rules
  if (S.G) S.G.tsec = 0;
}

/* ------------------------------------------------------------ sheets */
/* Ask before leaving a match that is still going, and say whether it can be picked up again */
function leaveConfirm() {
  const n = S.net, code = n ? esc(n.code) : '';
  const line = !n ? 'Your game is saved on this device. Choose Resume on the Play screen to continue.'
    : n.role === 'host' ? `You’re the host, so the game pauses for everyone until you come back. Resume it from the Play screen on this device (room ${code}); the other players get their seats back when they rejoin.`
    : n.role === 'spec' ? `You can watch again any time from the Play screen with Rejoin room, or with the code ${code}.`
    : `Your seat stays open. Rejoin from the Play screen with Rejoin room, or the code ${code}, and you get your hand back as long as the host keeps the game open. Until then your turns may time out.`;
  openSheet(`<h2 class="cn">Leave this match?</h2><p>${line}</p>
    <div class="row" style="margin-top:14px;justify-content:flex-end"><button class="btn" data-act="close">Stay</button><button class="btn danger" data-act="leave" data-confirm="1">Leave match</button></div>`);
}
function openSheet(html) { hideZoom(); $('#sheetPn').classList.remove('has-set'); $('#sheetPn').removeAttribute('aria-labelledby'); S.sheet = true; S.sheetKind = null; $('#sheetPn').innerHTML = html; uprightIn($('#sheetPn')); $('#sheet').classList.add('on'); }
function closeSheet() {
  const menu = S.sheetKind === 'match-menu', ending = S.sheetKind === 'endmatch' && $('#sheetPn [data-confirm]')?.dataset.k;
  const set = S.sheetKind === 'settings', back = set && setFrom; if (set) { setFrom = null; $('#sheetPn').classList.remove('has-set'); $('#sheetPn').removeAttribute('aria-labelledby'); }
  S.sheet = null; S.sheetKind = null; $('#sheet').classList.remove('on');
  if (set) (back && back.isConnected ? back : $('.bar [data-act=matchmenu]'))?.focus({ preventScroll: true });
  if (menu) $('.bar [data-act=matchmenu]')?.focus({ preventScroll: true });
  if (ending) $(`#open-matches [data-k="${ending}"]`)?.focus({ preventScroll: true });
}
function cardInfo(c) {
  const tl = [({ U: 'Unit', S: 'Spell', G: 'Gear', L: 'Legend', B: 'Battlefield', R: 'Rune' })[c.type], c.sup, c.dom.join(' / '), c.tags.filter(t => !c.name.startsWith(t)).join(', ')].filter(Boolean).join(' · ');
  const cost = ['U', 'S', 'G'].includes(c.type) ? `Cost <span class="en">${c.e}</span>${c.p ? ' + ' + `<span class="rn" style="--d:var(--${c.dom[0] || 'Colorless'})"></span>`.repeat(c.p) : ''}` : '';
  const auto = c.fx.auto ? `<div class="auto">The engine resolves this card on its own.</div>` : `<div class="auto manual">Resolve by hand: ${c.fx.manual.map(rt).join(' ')}<br><span class="muted">The rest of the card is automated.</span></div>`;
  const pic = S.art && c.img ? `<img src="${esc(RB.imgUrl(c, 480))}" data-raw="${esc(RB.imgUrl(c))}" alt="${esc(c.name)} card">` : '';
  return `<div class="ci ${pic ? (c.type === 'B' ? 'land' : '') : 'noimg'}">${pic ? `<div>${pic}</div>` : ''}<div><h2 class="cn">${esc(c.name)}</h2><div class="tl">${esc(tl)}${cost ? ' · ' + cost : ''}${c.type === 'U' ? ' · Might ' + c.m : ''}</div><div class="rt">${kwLinks(rt(c.text)) || '<span class="muted">No text.</span>'}</div>${['U', 'S', 'G', 'L', 'B'].includes(c.type) && c.text ? auto : ''}</div></div>`;
}
/* a battlefield's card, what it does and whether that runs by itself, and any ability you can use on it now */
function bfEffects(c) {
  const f = c.fx, out = [];
  const say = (k, txt) => { if (f[k] && f[k].length) out.push(txt); };
  say('bfConquer', 'When you conquer here, this happens by itself: you are asked about any choice or payment, and if it doesn\'t apply (say, no Mighty unit or no energy left) a note tells you why.');
  say('bfHold', 'When you hold here, this happens by itself at the start of your turn.');
  say('bfDefend', 'When you defend here, this happens as combat starts.');
  say('bfBegin', 'At the start of your turn, if you have units here, you are offered this.');
  say('eachBegin', 'At the start of every turn, this happens by itself.');
  say('firstBegin', "At each player's first turn, this happens by itself.");
  say('bfCombat', 'When combat starts here, this happens for both sides.');
  if (f.bfAbil) out.push('Tap Use below to use it.');
  if (f.statics.length && !f.bfAbil) out.push('Always on: the board shows it.');
  if (f.bfPlayFirst || f.bfSpell) out.push('This happens by itself when it applies.');
  return out;
}
function openBf(i) {
  const G = S.G, b = G.bfs[i]; if (!b) return; const c = card(b.c), me = humanSeat();
  const fx = bfEffects(c), uses = (RB.bfAbilOptions ? RB.bfAbilOptions(G, me) : []).filter(x => x.bf === i);
  const here = G.P.map((p, q) => q).map(q => { const n = RB.unitsAt(G, i, q).length; return n ? `${esc(G.names[q])} ${n}` : ''; }).filter(Boolean).join(' · ');
  openSheet(cardInfo(c)
    + (fx.length ? `<ul class="bfx">${fx.map(t => `<li>${esc(t)}</li>`).join('')}</ul>` : '')
    + `<p class="tl">${b.ctrl === null ? 'Uncontrolled' : 'Controlled by ' + esc(G.names[b.ctrl])}${here ? ' · units here: ' + here : ''}</p>`
    + `<div class="row" style="margin-top:14px;flex-wrap:wrap">${uses.map(x => `<button class="btn pri" data-act="bfuse" data-v="${i}"${x.uid ? ` data-uid="${x.uid}"` : ''}>${esc(x.label)}</button>`).join('')}<button class="btn" data-act="close">Close</button></div>`);
}
function openCard(uid) {
  const G = S.G, o = G.O[uid]; if (!o) return;
  const me = humanSeat(), c = card(o.c);
  const hidden = o.c === HID() || (o.fd && o.own !== me && !RB.canPeek(S.G, me, o) && S.mode !== 'watch');
  let h = hidden ? '<h2 class="cn">Face-down card</h2><p class="muted">Hidden from you.</p>' : cardInfo(c);
  const back = S.cardBack; S.cardBack = null;
  if (back) h = `<button class="btn sm" data-act="${back.act}" ${back.p !== undefined ? `data-p="${back.p}"` : ''} style="margin-bottom:10px">‹ Back to ${esc(back.label)}</button>` + h;
  if (!hidden && (c.type === 'U' || o.oriU) && (o.zone === 'base' || o.zone === 'bf')) {
    const role = RB.combatRole(G, o), asl = role === 'att' ? RB.kwOf(G, o, 'assault') : 0;
    const shl = RB.kwOf(G, o, 'shield'), prv = o.prevTn === G.tn && o.prevN > 0 ? o.prevN : 0;
    h += `<p class="tl">Now: might ${RB.might(G, o, role)}${asl ? ` (Assault +${asl} while attacking)` : ''}${shl ? ` · Shield ${shl} (+${shl} might while defending)` : ''}${prv ? ` · the next ${prv} damage this turn is prevented` : o.prevent === G.tn ? ' · the next damage this turn is prevented' : ''}${o.dmg ? ', damage ' + o.dmg : ''}${o.exh ? ', exhausted' : ', ready'}${o.emp ? ', Empowered' : ''}${o.buff ? ', buffed' : ''}${o.stun ? ', stunned' : ''}${Object.keys(o.grant).length ? ', has ' + Object.keys(o.grant).join(', ') : ''}</p>`;
    const gear = Object.values(G.O).filter(g => g.att === uid);
    if (gear.length) h += `<p class="tl">Equipped: ${gear.map(g => `<button class="linkb" data-act="gearcard" data-u="${g.uid}" data-of="${uid}">${esc(card(g.c).name)} (${sgn(eqBon(g))} might${eqBon(g) !== (g.eqB || 0) ? ', +2 this turn from being attached' : ''})</button>`).join(', ')}</p>`;
  } else if (!hidden && o.emp) h += '<p class="tl">Now: Empowered</p>';
  if (!hidden && o.so && card(o.so.c)) h += `<p class="tl">Showed off: ${esc(card(o.so.c).name)}${o.so.hand ? ' from hand' : ''} (might ${o.so.m}, power cost ${o.so.p})</p>`;
  if (!hidden && o.att && G.O[o.att]) h += `<p class="tl">Attached to <button class="linkb" data-act="gearcard" data-u="${o.att}">${esc(card(G.O[o.att].c).name)}</button>, giving ${sgn(eqBon(o))} might${eqBon(o) !== (o.eqB || 0) ? ' (+2 this turn: attached this turn)' : ''}</p>`;
  const opts = []; S.sheetOpts = [];
  const canAct = !(S.net && S.net.role === 'spec');
  if (canAct && (o.own === me || o.ctl === me) && !hidden) {
    for (const op of RB.playOptions(G, me, uid)) {
      const pit = c.fx && c.fx.addBf && op.dest === 'base' && !G.bfs.some(b => card(b.c).name === c.fx.addBf || RB.normName(card(b.c).name) === RB.normName(c.fx.addBf));
      const where = pit ? c.fx.addBf + ' (new battlefield)' : op.dest === 'base' ? 'base' : op.dest === -1 ? '' : card(G.bfs[op.dest].c).name;
      const extra = (op.addl ? ` · additional cost: ${RB.addlText(c)}` : '') + (op.repeat ? ' · with Repeat' + (c.kw && c.kw.repeat && c.kw.repeat.discard ? ' (discard 1)' : '') : '') + (op.sera ? ' · exhaust Seraphine and 3 units for {2} less' : '') + (op.vk ? (c.fx && c.fx.vc && c.fx.vc.kind === 'powerX' ? ` · pay ${op.vk} extra Power` : c.fx && c.fx.vc && c.fx.vc.kind === 'repN' ? ` · repeat ${op.vk} time${op.vk > 1 ? 's' : ''} (choose ${op.vk + 1} effects)` : c.fx && c.fx.vc && c.fx.vc.kind === 'buffN' ? ` · spend ${op.vk} buff${op.vk > 1 ? 's' : ''}` : ` · kill ${op.vk} friendly unit${op.vk > 1 ? 's' : ''}`) : '') + (op.vu && G.O[op.vu] ? ` · kill ${card(G.O[op.vu].c).name}` : '') + (op.hideE ? ' · pay {1} instead (Teemo)' : '') + (op.reveal && op.accel ? ' · Accelerate (enters ready)' : '') + (op.roost ? ' · pay {A}{A} more (Dragon Roost)' : '') + (op.ban ? ' · from banishment' : '') + (op.flow && c.type === 'U' ? ' · from the trash' : '');
      const label = (op.reveal ? `Reveal and play${where ? ' at ' + where : ''} (free)` : op.hide ? `Hide face down at ${where}` : c.type === 'S' ? (op.flow ? 'Cast with Flow (then it’s banished)' : 'Cast') : `Play to ${where}${op.accel ? ' · Accelerate (enters ready)' : ''}`) + extra;
      const cost = op.reveal ? '' : RB.planPay(G, me, RB.playCost(G, me, o, op.accel, op.hide, op.addl, op.repeat, op));
      S.sheetOpts.push({ t: 'play', uid, ...op });
      opts.push(`<button class="btn play-action ${opts.length ? '' : 'pri'}" data-act="sopt" data-i="${S.sheetOpts.length - 1}">${esc(label)}${cost ? ` <span class="muted" style="font-weight:400">— ${cost.exhaust.length} exhaust${cost.recycle.length ? ', recycle ' + recycleNames(G, me, cost.recycle) : ''}</span>` : ''}</button>`);
    }
    const mv = RB.moveOptions(G, me, uid);
    for (const d of mv) { S.sheetOpts.push({ t: 'move', uids: [uid], dest: d }); opts.push(`<button class="btn" data-act="sopt" data-i="${S.sheetOpts.length - 1}">Move to ${esc(d === 'base' ? 'base' : card(G.bfs[d].c).name)}</button>`); }
    if (mv.length) opts.push(`<button class="btn" data-act="selstart" data-u="${uid}">Move with other units…</button>`);
    for (const i of RB.abilityOptions(G, me, uid)) {
      S.sheetOpts.push({ t: 'ability', uid, i });
      const ab = RB.abilityInfo ? RB.abilityInfo(G, uid, i) : String(i).startsWith('equip') ? null : c.fx.abilities[i], txt = ab ? ab.text : i === 'equip2' && c.kw.equipAlt && c.kw.equipAlt.exhFriend ? 'Equip to a unit (exhaust a friendly unit)' : 'Equip to a unit' + (c.kw.equipCost && c.kw.equipCost.killFriend ? ' (kill a friendly unit)' : c.kw.equipCost && c.kw.equipCost.recTrash ? ' (recycle 2 from your trash)' : c.kw.equipCost && c.kw.equipCost.xp ? ' (spend ' + c.kw.equipCost.xp + ' XP)' : c.kw.eqMightCut ? ' (Energy cost drops by its Might)' : '');
      opts.push(ab && ab.emp ? `<button class="btn pri" data-act="sopt" data-i="${S.sheetOpts.length - 1}">Empower: <span style="font-weight:400">${rt(txt)}</span></button>` : `<button class="btn" data-act="sopt" data-i="${S.sheetOpts.length - 1}">${ab && ab.from ? `Use ${esc(ab.from.split(',')[0])}'s ability:` : 'Use:'} <span style="font-weight:400">${rt(txt)}</span></button>`);
    }
  }
  // a [Hidden] card that can't be hidden right now: say why (hiding needs a battlefield you control and 1 power)
  if (canAct && o.own === me && o.zone === 'hand' && !hidden && c.kw && c.kw.hidden && RB.actor(G) === me && !RB.playOptions(G, me, uid).some(p => p.hide)) {
    const mine = G.bfs.some(b => b.ctrl === me);
    opts.push(`<p class="muted" style="margin:6px 0 0">${mine ? 'To hide this face down you need 1 power (recycle a rune) on your own turn, outside a showdown.' : 'To hide this face down you need a battlefield you control. Conquer one first.'}</p>`);
  }
  if (opts.length) h += `<div class="opts">${opts.join('')}</div>`;
  else if (canAct && o.own === me && (o.zone === 'hand' || o.zone === 'champ') && !hidden) h += `<p class="muted" style="margin-top:12px">${RB.actor(G) !== me ? 'Wait for your priority to play this.' : 'You can’t play this right now — not enough runes, or wrong timing (only Action cards in showdowns, only Reactions in response).'}</p>`;
  const inPlay = o.zone === 'base' || o.zone === 'bf';
  const T = (op, n, t) => `<button class="btn" data-act="man" data-op="${op}" data-n="${n}" data-u="${uid}">${t}</button>`;
  const theirs = !RB.handToolsAllowed(G, me, o);
  if (canAct && !hidden && theirs && (inPlay || o.zone === 'trash')) h += `<p class="muted" style="font-size:13px;margin-top:12px">Hand tools work on your own cards. They open up on other players’ cards while you resolve a card’s text by hand that affects them.</p>`;
  if (canAct && !hidden && !theirs && (inPlay || o.zone === 'hand' || o.zone === 'trash' || o.zone === 'banish')) {
    let tools = '';
    if (inPlay && c.type === 'U') tools += T('dmg', 1, 'Damage +1') + T('dmg', -1, 'Damage −1') + T('might', 1, 'Might +1 this turn') + T('might', -1, 'Might −1 this turn') + T('perm', 1, 'Base might +1') + T('perm', -1, 'Base might −1') + T('buff', 0, o.buff ? 'Remove buff' : 'Buff') + T('stun', 0, o.stun ? 'Unstun' : 'Stun');
    if (inPlay && c.type === 'G' && c.kw.equip) tools += T('eqb', 1, 'Equip bonus +1') + T('eqb', -1, 'Equip bonus −1');
    if (inPlay && RB.isEquip(o) && (RB.eqMoves(G, { ctl: o.ctl, from: 'any', side: 'any', detach: true })[uid] || []).length + (o.att ? 1 : 0)) tools += `<button class="btn" data-act="eqmove" data-u="${uid}">${o.att ? 'Move to another unit' : 'Attach to a unit'}</button>`;
    if (inPlay) tools += T('ready', 0, o.exh ? 'Ready' : 'Exhaust') + T('kill', 0, 'Kill') + T('base', 0, 'To base') + T('hand', 0, 'To hand');
    if (o.zone === 'hand' && o.own === me) tools += T('discard', 0, 'Discard');
    if (o.zone === 'trash') tools += T('hand', 0, 'Return to hand') + T('banish', 0, 'Banish');
    if (o.zone === 'banish') tools += T('unbanish', 0, 'Back to trash');
    if ((o.zone === 'hand' && o.own === me) || o.zone === 'trash') tools += T('recycle', 0, 'Recycle (bottom of deck)');
    if (tools) h += `<details style="margin-top:14px"><summary>Hand tools</summary><p class="muted" style="font-size:13px;margin:6px 0 0">For text the engine doesn’t resolve. Every change is written to the log${S.net ? ' and seen by your opponent' : ''}.</p><div class="tools">${tools}</div></details>`;
  }
  openSheet(h + `<div class="row" style="margin-top:14px"><button class="btn" data-act="close">Close</button></div>`);
}
/* Hand tools: a small panel that opens on the right over the card history and can be dragged anywhere by its header.
   It doesn't block the board, so it stays open while you play; close it with its ✕, the Tools button or Esc. */
function toolsHtml() {
  const T = (op, n, t) => `<button class="btn" data-act="man" data-op="${op}" data-n="${n}">${t}</button>`;
  return `<div class="tf-hd" title="Drag to move"><span class="tf-grip" aria-hidden="true">⠿</span><h2 class="cn">Hand tools</h2><button class="btn sm tf-x" data-act="toolsx" aria-label="Close hand tools">✕</button></div>
  <div class="tf-bd"><p class="muted">For card text the engine leaves to you. Changes apply to ${esc(S.G.names[humanSeat()])} and are logged. To pool energy or power, tap one of your runes.</p>
  <div class="tools">${T('draw', 1, 'Draw 1')}${T('point', 1, 'Score +1')}${T('point', -1, 'Score −1')}${T('channel', 1, 'Channel 1 rune')}${T('channelExh', 1, 'Channel 1 rune exhausted')}${T('recycleRune', 1, 'Recycle 1 rune')}${T('readyRunes', 1, 'Ready 1 rune')}${T('readyRunes', 2, 'Ready 2 runes')}${T('readyRunes', 0, 'Ready all runes')}${T('energy', 1, 'Pool energy +1')}${T('energy', -1, 'Pool energy −1')}${T('token', 1, '1-might token')}${T('token', 2, '2-might token')}${T('goldTok', 1, 'Gold token')}${T('mechTok', 1, 'Mech token')}${T('xp', 1, 'XP +1')}${T('xp', -1, 'XP −1')}<button class="btn" data-act="eqmove">Move equipment</button></div>
  <div class="row" style="margin-top:10px"><button class="btn" data-act="settings">Settings</button><button class="btn" data-act="lrnsheet">How to play</button></div></div>`;
}
function closeTools() { const el = document.getElementById('toolsFloat'); if (el) el.remove(); }
function openTools() {
  hideZoom(); if (S.sheet) closeSheet();
  if (document.getElementById('toolsFloat')) { closeTools(); return; }
  if (!S.G) return;
  const el = document.createElement('div');
  el.id = 'toolsFloat'; el.className = 'tfloat'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'Hand tools');
  el.innerHTML = toolsHtml();
  document.body.appendChild(el);
  placeTools(el, store.get('toolspos', null));
  dragTools(el);
}
function clampTools(el, x, y) {
  const w = el.offsetWidth, h = el.offsetHeight, vw = innerWidth, vh = innerHeight;
  return [Math.max(4, Math.min(vw - w - 4, x)), Math.max(4, Math.min(vh - Math.min(h, 60) - 4, y))];
}
function placeTools(el, pos) {
  let x, y;
  if (pos && typeof pos.x === 'number') { x = pos.x; y = pos.y; }
  else {
    // over the card history panel on the right when it's showing, otherwise the right edge under the header
    const side = document.querySelector('.side-log'), r = side && side.getBoundingClientRect();
    if (r && r.width > 120 && r.height > 120) { x = r.right - el.offsetWidth - 6; y = r.top + 6; }
    else { x = innerWidth - el.offsetWidth - 8; y = Math.min(72, innerHeight * 0.1); }
  }
  [x, y] = clampTools(el, x, y);
  el.style.left = x + 'px'; el.style.top = y + 'px';
}
function dragTools(el) {
  const hd = el.querySelector('.tf-hd'); let st = null;
  hd.addEventListener('pointerdown', e => {
    if (e.target.closest('button') || e.button > 0) return;
    const r = el.getBoundingClientRect(); st = { id: e.pointerId, dx: e.clientX - r.left, dy: e.clientY - r.top };
    if (hd.setPointerCapture) hd.setPointerCapture(e.pointerId); el.classList.add('drag'); e.preventDefault();
  });
  hd.addEventListener('pointermove', e => {
    if (!st || e.pointerId !== st.id) return;
    const [x, y] = clampTools(el, e.clientX - st.dx, e.clientY - st.dy);
    el.style.left = x + 'px'; el.style.top = y + 'px';
  });
  const end = e => { if (!st || e.pointerId !== st.id) return; st = null; el.classList.remove('drag'); store.set('toolspos', { x: parseFloat(el.style.left), y: parseFloat(el.style.top) }); };
  hd.addEventListener('pointerup', end); hd.addEventListener('pointercancel', end);
  // double-tap the header to put it back over the card history
  hd.addEventListener('dblclick', e => { if (e.target.closest('button')) return; store.set('toolspos', null); placeTools(el, null); });
}
addEventListener('resize', () => { const el = document.getElementById('toolsFloat'); if (el) placeTools(el, { x: parseFloat(el.style.left), y: parseFloat(el.style.top) }); });
/* Settings: everything saved on this device, reachable from the header, the setup screen and the bar in a game */
const LAY_SVG = {
  classic: '<svg viewBox="0 0 120 80" aria-hidden="true"><rect x="6" y="4" width="108" height="16" rx="3" class="ls-op"/><rect x="10" y="25" width="48" height="30" rx="4" class="ls-bf"/><rect x="62" y="25" width="48" height="30" rx="4" class="ls-bf"/><rect x="6" y="60" width="108" height="16" rx="3" class="ls-me"/></svg>',
  lanes: '<svg viewBox="0 0 120 80" aria-hidden="true"><rect x="6" y="4" width="78" height="12" rx="3" class="ls-op"/><rect x="88" y="4" width="26" height="18" rx="3" class="ls-op ls-hero"/><path d="M30 20h26l2 40H24z" class="ls-bf"/><path d="M64 20h26l6 40H62z" class="ls-bf"/><line x1="18" y1="40" x2="102" y2="40" class="ls-line"/><rect x="6" y="58" width="26" height="18" rx="3" class="ls-me ls-hero"/><rect x="36" y="64" width="78" height="12" rx="3" class="ls-me"/></svg>',
};
const SET_TABS = [
  ['sound', 'Sound', '<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z"/><path d="M15.5 9a4.2 4.2 0 0 1 0 6M18 6.500a8 8 0 0 1 0 11"/>'],
  ['theme', 'Theme', '<circle cx="12" cy="12" r="8.5"/><path d="M12 3.500v17M12 12l7.4-4.200M12 12l7.4 4.2"/>'],
  ['board', 'Board', '<rect x="3.5" y="4.5" width="17" height="15" rx="2"/><path d="M3.5 9.500h17M3.5 14.500h17M12 9.500v5"/>'],
  ['cards', 'Cards', '<rect x="4" y="6" width="9.5" height="13" rx="1.8" transform="rotate(-8 8.7 12.5)"/><rect x="11" y="5.5" width="9.5" height="13" rx="1.8" transform="rotate(8 15.7 12)"/>'],
  ['play', 'Gameplay', '<path d="M12 3.500l2.5 5.3 5.8.7-4.3 4 1.1 5.800L12 16.400l-5.1 2.900L8 13.500l-4.3-4 5.8-.7z"/>'],
  ['help', 'Help', '<circle cx="12" cy="12" r="8.5"/><path d="M9.7 9.600a2.4 2.4 0 1 1 3.3 2.200c-.7.3-1 .8-1 1.700M12 16.600v.1"/>'],
];
const SOUNDS = [['dragon', 'Baron and dragons', 'Roars, wingbeats and landings'], ['spell', 'Spells and burns', 'Every spell and ability'], ['score', 'Scoring', 'A point falling, and the nexus'], ['dice', 'Dice', 'The roll for turn order'], ['turn', 'Your turn', 'The chime when you’re needed'], ['tick', 'Turn timer', 'Ticks in your last 10 seconds']];
/* one line of settings: what it is, a note, and its control. The note is read out with the control. */
const setRow = (label, note, control, cls) => `<div class="setrow${cls ? ' ' + cls : ''}"><span class="setl">${label}${note ? `<small>${note}</small>` : ''}</span>${control}</div>`;
const setSwitch = (id, on, label, note, off) => `<label class="setrow setsw" for="${id}"><span class="setl" id="${id}-l">${label}${note ? `<small id="${id}-n">${note}</small>` : ''}</span><span class="sw"><input type="checkbox" role="switch" id="${id}" aria-labelledby="${id}-l" ${on ? 'checked' : ''} ${off ? 'disabled' : ''}><span aria-hidden="true"></span></span></label>`;
const setChips = (act, label, cur, opts, note) => setRow(label, note, `<span class="chips" role="group" aria-label="${label}">${opts.map(([v, t]) => `<button class="chip" data-act="${act}" data-v="${v}" aria-pressed="${String(cur) === String(v)}">${t}</button>`).join('')}</span>`);
const setHead = (title, note) => `<h3 class="set-h">${title}</h3>${note ? `<p class="set-n">${note}</p>` : ''}`;
function setSoundHtml() {
  const pct = v => Math.round(v * 100), off = S.sound ? '' : 'disabled';
  const vol = (k, label, note) => `<div class="setvol${k === 'master' ? ' main' : ''}"><label for="v${k}">${label}${note ? ` <small>${note}</small>` : ''}</label>
    <input type="range" class="rng" id="v${k}" min="0" max="100" step="5" value="${pct(S.vol[k])}" style="--p:${pct(S.vol[k])}%" aria-valuetext="${pct(S.vol[k])} percent" ${off}><b data-out="v${k}">${pct(S.vol[k])}%</b>
    <button class="btn sm play" data-act="sndtest" data-k="${k}" aria-label="Play a sample: ${label}" title="Play a sample" ${off}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.500v13l10.5-6.500z" fill="currentColor"/></svg></button></div>`;
  return `${setSwitch('soundpref', S.sound, 'Sound', S.sound ? 'On' : 'Everything is muted. Your volumes are kept.')}
  ${vol('master', 'Master volume')}
  ${setHead('Each kind of sound', 'Drag one to 0 to mute only that sound.')}
  ${SOUNDS.map(x => vol(...x)).join('')}`;
}
function setThemeHtml() {
  const w = RiftTheme.toWheel(RiftTheme.color), P = RiftTheme.PRESETS, skies = [['auto', 'Follow my clock', 'Now: ' + RiftSky.TIMES[RiftSky.at()][0].toLowerCase()], ...Object.entries(RiftSky.TIMES).map(([k, [n, hrs]]) => [k, n, hrs]), ['off', 'None', 'Plain color']];
  return `${setHead('Color', 'Colors the whole site, the table included. Text stays readable with any color.')}
  <div class="thm">
    <div class="wheel" id="wheel" aria-hidden="true"><i id="wheelDot"></i></div>
    <div class="thm-c">
      <p class="thm-now" role="status"><i aria-hidden="true"></i><b id="thmName">${RiftTheme.nameOf(RiftTheme.color)}</b></p>
      <label class="thm-r" for="thmHue"><span>Color</span><input type="range" class="rng hue" id="thmHue" min="0" max="359" step="1" value="${w.hue}" aria-valuetext="${RiftTheme.nameOf(RiftTheme.color)}"></label>
      <label class="thm-r" for="thmStr"><span>Strength</span><input type="range" class="rng" id="thmStr" min="0" max="100" step="1" value="${Math.round(w.str * 100)}" style="--p:${Math.round(w.str * 100)}%" aria-valuetext="${Math.round(w.str * 100)} percent"></label>
      <label class="thm-r" for="thmHex"><span>Color code</span><input type="text" id="thmHex" value="${RiftTheme.color}" maxlength="7" spellcheck="false" autocapitalize="off" autocomplete="off"></label>
    </div>
  </div>
  <div class="swatches" role="group" aria-label="Ready-made colors">${P.map(([n, c]) => `<button class="swatch" data-act="theme" data-v="${c}" aria-pressed="${c === RiftTheme.color}" style="--c:${c}"><i aria-hidden="true"></i>${n}</button>`).join('')}</div>
  ${setHead('Home page picture', 'The valley changes with the time of day on your device.')}
  <div class="skies" role="radiogroup" aria-label="Home page picture">${skies.map(([k, n, note]) => `<label class="skyopt"><input type="radio" name="sky" value="${k}" ${S.sky === k ? 'checked' : ''}><i class="sk-${k}" aria-hidden="true"${k === 'off' ? '' : ` style="background-image:url(img/sky/thumbs.webp)"`}></i><span><b>${n}</b><small>${note}</small></span></label>`).join('')}</div>`;
}
function setBoardHtml() {
  const lay = (k, name, note) => `<label class="layopt"><input type="radio" name="layout" value="${k}" ${S.layout === k ? 'checked' : ''}>${LAY_SVG[k]}<span><b>${name}</b><small>${note}</small></span></label>`;
  return `${setHead('Layout')}
  <div class="layopts" role="radiogroup" aria-label="Board layout">
    ${lay('classic', 'Classic', 'Battlefields side by side, with each player’s cards across the table.')}
    ${lay('lanes', 'Lanes', 'Battlefields as tall lanes between you and your opponents, and a hero panel in each corner.')}
  </div>
  ${setSwitch('tiltpref', S.tilt !== false, 'Tilt the lanes toward me', S.layout === 'lanes' ? 'On wider screens.' : 'Only in the Lanes layout.', S.layout !== 'lanes')}
  ${setSwitch('oppstackpref', S.oppStack, 'Stack opponents', 'With 3 or 4 players, shows one opponent’s board at a time, larger. Phones always do.')}
  ${setHead('Look')}
  ${setChips('terrain', 'Battlefield look', S.terrain !== false ? 1 : 0, [[1, 'Terrain'], [0, 'Card art']], 'Terrain adds arena markings and weather to the picture.')}
  ${setChips('home', 'Home scenes', S.home, [['moving', 'Moving'], ['still', 'Still'], ['off', 'Off']], S.home === 'off' ? 'Bases and hands sit on the plain table.' : S.home !== 'still' && RM() ? 'Shown still, because animations are off here or on your device.' : 'A place behind each base and hand, chosen by the legend’s domains. It lights up as that player scores.')}
  ${setChips('score', 'Score display', S.score, [['rift', 'Inhibitors'], ['simple', 'Simple'], ['lane', 'Minion lane']], S.score === 'lane' ? 'In 1v1 on a wide screen, each side’s minion takes down a tower, inhibitor or the nexus for every point. Elsewhere it shows inhibitors.' : S.score === 'simple' ? 'A plain row of points.' : 'Each point is an inhibitor, and the last one is the nexus.')}
  ${setChips('m3d', '3D unit models', S.m3d !== false ? 1 : 0, [[1, 'On'], [0, 'Off']], M3DX.nogl ? '3D is unavailable in this browser.' : '')}`;
}
function setCardsHtml() {
  const noArt = S.artChecked && !S.artOk;
  return `${setChips('csz', 'Card size', S.csz || 1, [[0.86, 'Small'], [1, 'Normal'], [1.14, 'Large']])}
  ${setSwitch('artpref', S.artPref, 'Card images', noArt ? 'Not available in this view.' : 'Off shows names and costs only.', noArt)}
  ${setSwitch('animpref', S.anim !== false, 'Animations', S.anim !== false && motionPreference?.matches ? 'Your device asks for less motion, so most stay off.' : 'Off also stops the home page and home scenes from moving.')}
  ${setChips('revpos', 'Cards others play pop up', S.revpos || 'middle', [['middle', 'In the middle'], ['side', 'Above the buttons']], S.revpos === 'side' ? 'Above the buttons, under the log on wide screens.' : 'Big, in the middle of the screen.')}`;
}
function setPlayHtml() {
  return `${setSwitch('setpass', S.autoPass, 'Skip response windows', 'Passes for you when you have nothing to play.')}
  ${setChips('hintpref', 'Hints', S.hints, [['ask', 'On request'], ['always', 'Always show on my turn'], ['off', 'Off']], `A suggested play when it’s your decision, worked out only from the cards you can see. ${S.hints === 'always' ? 'Shown by itself each time.' : S.hints === 'off' ? 'The Hint button is hidden.' : 'Press Hint when you want one.'} Online, everyone at the table has to agree first.`)}
  ${setSwitch('coachpref', S.coach, 'Tips while I play', 'Good for your first games.')}
  ${S.net ? '' : botPaceControl('setspeed')}`;
}
function setHelpHtml() {
  return `${setRow('How to play', 'The rules, and every keyword explained.', '<button class="btn sm" data-act="lrnsheet">Open the guide</button>')}
  ${setRow('Tips', 'Bring back the tips you’ve already seen.', '<button class="btn sm" data-act="tipreset">Show all tips again</button>')}
  ${setRow('Default settings', 'Puts every tab back to how it came, colors and volumes included. Your decks and games stay.', '<button class="btn sm" data-act="setreset">Restore default settings</button>')}`;
}
const SET_BODY = { sound: setSoundHtml, theme: setThemeHtml, board: setBoardHtml, cards: setCardsHtml, play: setPlayHtml, help: setHelpHtml };
function settingsHtml() {
  const cur = SET_BODY[S.setTab] ? S.setTab : 'sound';
  return `<div class="set" data-tab="${cur}">
  <header class="set-top"><h2 class="cn" id="setTitle">Settings</h2><p>Saved on this device. Changes apply right away.</p><button class="btn sm set-x" data-act="close" aria-label="Close settings"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg></button></header>
  <div class="set-tabs" role="tablist" aria-label="Settings" aria-orientation="${setTabsDown() ? 'vertical' : 'horizontal'}">${SET_TABS.map(([k, t, ic]) => `<button role="tab" id="tab-${k}" data-act="settab" data-v="${k}" aria-selected="${k === cur}" aria-controls="setPanel" tabindex="${k === cur ? 0 : -1}"><svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round">${ic}</svg><span>${t}</span></button>`).join('')}</div>
  <div class="set-body" id="setPanel" role="tabpanel" aria-labelledby="tab-${cur}" tabindex="0">${SET_BODY[cur]()}</div>
  </div>`;
}
const setTabsDown = () => !!window.matchMedia?.('(min-width: 760px)').matches; // the tabs stand in a column on wide screens
let setFrom = null; // what had the keyboard before Settings opened
function openSettings(by) {
  const a = document.activeElement; setFrom = a && a !== document.body && !$('#sheetPn').contains(a) ? a : by; // Safari doesn't focus a button you click
  openSheet(settingsHtml()); S.sheetKind = 'settings'; $('#sheetPn').classList.add('has-set'); $('#sheetPn').setAttribute('aria-labelledby', 'setTitle'); themeDot();
  $('#sheetPn [role=tab][aria-selected=true]')?.focus({ preventScroll: true });
}
function refreshSettings() {
  if (!S.sheet || S.sheetKind !== 'settings') return;
  const pn = $('#sheetPn'), a = document.activeElement, y = $('#setPanel')?.scrollTop || 0, x = $('.set-tabs')?.scrollLeft || 0;
  // redrawing the panel must not lose the keyboard's place: find the same control again
  const sel = !pn.contains(a) ? '' : a.id ? '#' + a.id : a.name ? `[name="${a.name}"][value="${a.value}"]` : a.dataset.act ? `[data-act="${a.dataset.act}"]${a.dataset.v !== undefined ? `[data-v="${a.dataset.v}"]` : ''}${a.dataset.k ? `[data-k="${a.dataset.k}"]` : ''}` : '';
  pn.innerHTML = settingsHtml(); $('#setPanel').scrollTop = y; $('.set-tabs').scrollLeft = x; themeDot();
  if (sel) pn.querySelector(sel)?.focus({ preventScroll: true });
}
function setTab(k) {
  if (!SET_BODY[k] || S.sheetKind !== 'settings') return; S.setTab = k; store.set('settab', k); refreshSettings();
  const b = $('#tab-' + k), p = $('#setPanel'); if (p) p.scrollTop = 0; b?.focus({ preventScroll: true }); const row = b?.parentElement; if (row && row.scrollWidth > row.clientWidth) row.scrollLeft = b.offsetLeft - (row.clientWidth - b.offsetWidth) / 2;
}
/* the color wheel: hue around it, strength from the middle out. Dragging recolors the page as you go and is saved when you let go. */
function themeDot() {
  const d = $('#wheelDot'); if (!d) return; const w = RiftTheme.toWheel(RiftTheme.color), a = w.hue * Math.PI / 180;
  d.style.left = 50 + 50 * w.str * Math.sin(a) + '%'; d.style.top = 50 - 50 * w.str * Math.cos(a) + '%'; d.style.background = RiftTheme.color;
}
function setTheme(c, save, from) {
  if (!RiftTheme.clean(c)) return false; RiftTheme.apply(c, save);
  const n = RiftTheme.nameOf(RiftTheme.color), w = RiftTheme.toWheel(RiftTheme.color), put = (id, v, txt) => { const e = $('#' + id); if (e && e !== from) e.value = v; if (e && e.type === 'range') { e.setAttribute('aria-valuetext', txt); e.style.setProperty('--p', v + '%'); } };
  themeDot(); if ($('#thmName')) $('#thmName').textContent = n;
  if (w.str > 0 || !from || from.id !== 'thmStr') put('thmHue', w.hue, n); put('thmStr', Math.round(w.str * 100), Math.round(w.str * 100) + ' percent'); put('thmHex', RiftTheme.color);
  document.querySelectorAll('.swatch').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === RiftTheme.color));
  if (save && S.G && S.view === 'game') laneSync();
  return true;
}
document.addEventListener('pointerdown', e => {
  const wh = e.target.closest?.('#wheel'); if (!wh || e.button > 0) return; e.preventDefault();
  const r = wh.getBoundingClientRect(), pick = (ev, save) => { const x = (ev.clientX - r.left) / r.width * 2 - 1, y = (ev.clientY - r.top) / r.height * 2 - 1; setTheme(RiftTheme.fromWheel((Math.atan2(x, -y) * 180 / Math.PI + 360) % 360, Math.min(1, Math.hypot(x, y))), save); };
  const move = ev => { if (ev.pointerId === e.pointerId) pick(ev, false); }, end = ev => { if (ev.pointerId !== e.pointerId) return; removeEventListener('pointermove', move); removeEventListener('pointerup', end); removeEventListener('pointercancel', end); setTheme(RiftTheme.color, true); };
  addEventListener('pointermove', move); addEventListener('pointerup', end); addEventListener('pointercancel', end); pick(e, false);
});
// keyboard: arrows, Home and End move between tabs, and Tab stays inside the open panel
document.addEventListener('keydown', e => {
  if (S.sheetKind !== 'settings') return; const pn = $('#sheetPn'), t = e.target;
  if (t.getAttribute?.('role') === 'tab') {
    const ks = SET_TABS.map(x => x[0]), i = ks.indexOf(t.dataset.v), to = { ArrowRight: i + 1, ArrowDown: i + 1, ArrowLeft: i - 1, ArrowUp: i - 1, Home: 0, End: ks.length - 1 }[e.key];
    if (to !== undefined) { e.preventDefault(); setTab(ks[(to + ks.length) % ks.length]); return; }
  }
  if (e.key === 'Tab') {
    const f = [...pn.querySelectorAll('button,input,select,a[href],[tabindex="0"]')].filter(x => !x.disabled && x.tabIndex >= 0 && (x.type !== 'radio' || x.checked)), a = document.activeElement; if (!f.length) return; // of a row of choices, Tab stops only at the picked one
    if (!pn.contains(a)) { e.preventDefault(); f[0].focus(); } else if (e.shiftKey && a === f[0]) { e.preventDefault(); f[f.length - 1].focus(); } else if (!e.shiftKey && a === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
  }
});
/* a sample of each kind of sound, straight from the game */
function soundSample(k) {
  if (!audio()) { toast('Sound is off or the volume is at 0'); return; }
  if (k !== 'master' && !(S.vol[k] > 0)) { toast('This sound is at 0'); return; }
  S.scoreSfxAt = S.spellSfxAt = 0;
  const go = { master: () => sfxScore(false), dragon: () => sfxDragon({}), spell: () => sfxSpell('meteor'), score: () => sfxScore(false), dice: () => [0, 360, 555, 660].forEach((ms, i) => setTimeout(() => diceImpact(i + 1, i % 2), ms)), turn: () => chime('turn'), tick: () => [0, 1, 2].forEach(i => setTimeout(() => tickSound(i === 2), i * 450)) }[k];
  if (go) setTimeout(go, AC && AC.state === 'running' ? 0 : 120); // the first press also wakes the sound up
}
function rerenderForSettings() { if (S.G && S.view === 'game') renderGame(); }
function openRune(i) {
  const G = S.G, me = humanSeat(), r = G.P[me].runes[i]; if (!r || (S.net && S.net.role === 'spec')) return;
  const d = card(r.c).dom[0];
  openSheet(`<h2 class="cn">${esc(d)} rune</h2><p class="muted">Pool resources ahead of a payment. Costs are paid from the pool first, and the pool empties at the end of the turn.</p><div class="opts">
    ${r.exh ? '<p class="muted" style="margin:0">This rune is exhausted.</p>' : `<button class="btn pri" data-act="rpool" data-i="${i}" data-m="exh">Exhaust it: add <span class="en">1</span> energy</button>`}
    <button class="btn" data-act="rpool" data-i="${i}" data-m="rec">Recycle it: add 1 <span class="rn" style="--d:var(--${d})"></span> ${esc(d)} power</button></div>
    <div class="row" style="margin-top:14px"><button class="btn" data-act="close">Close</button></div>`);
}
function openLog(showLog) {
  if (showLog) { S.logOpen = true; store.set('logopen', true); }
  openSheet(`<h2 class="cn">Card history</h2>${sideHtml(true)}<div class="row" style="margin-top:14px">${S.logOpen ? '<button class="btn" data-act="copylog">Copy log</button>' : ''}<button class="btn" data-act="close">Close</button></div>`);
  S.sheetKind = 'log'; logBottom();
}
function recycleNames(G, pi, idx) { const n = {}; for (const i of idx) { const r = G.P[pi].runes[i]; const d = r ? card(r.c).dom[0] : '?'; n[d] = (n[d] || 0) + 1; } return Object.entries(n).map(([d, k]) => `${k > 1 ? k + ' ' : ''}${d}`).join(', '); }
/* trash is public: every player's, newest first, with full cards */
function openTrash(pi) {
  const G = S.G, me = humanSeat(); if (!(pi >= 0 && pi < G.P.length)) pi = others(G, me)[0];
  const order = [me].concat(others(G, me));
  const tabs = order.map(q => `<button class="chip" data-act="trash" data-p="${q}" aria-pressed="${q === pi}" style="--sc:${seatColor(G, q, me)}">${esc(q === me && !(S.net && S.net.role === 'spec') ? 'Yours' : G.names[q])} <b>${G.P[q].trash.length}</b></button>`).join('');
  const list = G.P[pi].trash.slice().reverse();
  const tcard = (u, k) => { const o = G.O[u], c = card(o.c); const fl = pi === me && RB.playOptions(G, me, u).some(x => x.flow || x.ban); return `<button class="tcard" data-act="tcard" data-u="${u}" data-p="${pi}" title="${esc(c.name)}">${S.art && c.img ? img(c, 300) : `<span class="tct" style="${domStyle(c)}"><b>${esc(c.name)}</b><small>${rt(c.text).slice(0, 400)}</small></span>`}${k === 0 ? '<span class="tnew">Newest</span>' : ''}${fl ? '<span class="tnew tflow">Flow</span>' : ''}</button>`; };
  const cards = list.map(tcard).join('');
  const ban = (G.P[pi].banish || []).filter(u => G.O[u]).slice().reverse();
  openSheet(`<h2 class="cn">${esc(poss(G.names[pi]))} trash <small class="muted" style="font-size:16px">${list.length} card${list.length === 1 ? '' : 's'}, newest first</small></h2>
    <div class="chips" role="group" aria-label="Whose trash" style="margin:8px 0 10px">${tabs}</div>
    <div class="tgrid">${cards || '<p class="muted">Empty</p>'}</div>${ban.length ? `
    <h3 class="cn" style="margin:14px 0 6px">Banished <small class="muted">${ban.length}</small></h3><div class="tgrid">${ban.map(u => tcard(u, -1)).join('')}</div>` : ''}
    <p class="muted" style="font-size:13px;margin:10px 0 0">Tap a card to read it${pi === me ? '. Spells with Flow, and cards you may play from banishment, can be played from here, and Hand tools can banish a card' : ''}.</p>
    <div class="row" style="margin-top:14px"><button class="btn" data-act="plays">Recent plays</button><button class="btn" data-act="close">Close</button></div>`);
  S.sheetKind = 'trash';
}
/* the side panel (and the History sheet on phones): every card played, the newest one big; the game log folds open under it */
function sideHtml(sheet) {
  const G = S.G; if (!G) return '';
  const me = humanSeat(), list = (G.plays || []).slice().reverse(), last = list[0], lc = last && card(last.c);
  const who = p => `${esc(G.names[p.pi])}${p.so !== undefined && card(p.so) ? ' showed it off' : ''} · turn ${p.tn}`;
  const art = (c, w) => `<span class="pth" style="${domStyle(c)}">${S.art && c.img ? img(c, w) : `<b class="pth-n">${esc(c.name)}</b>`}</span>`;
  const hero = lc ? `<button class="ch-last" data-act="pcard" data-ci="${last.c}" style="--sc:${seatColor(G, last.pi, me)}" title="Read ${esc(lc.name)}">${art(lc, 300)}<span><small>Last played</small><b>${esc(lc.name)}</b><small>${who(last)}</small><small class="ch-read">Tap to read</small></span></button>` : '<p class="ch-none">No cards played yet.</p>';
  const rows = list.slice(1, 60).map(p => { const c = card(p.c); return `<button class="prow" data-act="pcard" data-ci="${p.c}" style="--sc:${seatColor(G, p.pi, me)}">${art(c, 120)}<span><b>${esc(c.name)}</b><small>${who(p)}</small></span></button>`; }).join('');
  const tog = `<button class="btn sm ch-tog" data-act="logtog" aria-expanded="${!!S.logOpen}">Log ${S.logOpen ? '▴' : '▾'}</button>`;
  return `<div class="chist${sheet ? ' insheet' : ''}" aria-label="Card history"><div class="ch-top"><h3>Card history <b>${list.length}</b></h3>${tog}</div>${hero}${rows ? `<div class="ch-list">${rows}</div>` : ''}</div>`
    + (S.logOpen ? `<div class="log log-mini" aria-label="Game log">${logHtml(sheet ? 220 : 120)}</div>` : '');
}
const histHtml = () => sideHtml();
function logBottom() {
  const sl = document.querySelector('#app .side-log'), bar = document.querySelector('.bar');
  if (sl && sl.offsetWidth) sl.style.setProperty('padding-bottom', (bar && bar.offsetWidth && bar.getBoundingClientRect().left >= sl.getBoundingClientRect().left - 2 ? Math.ceil(bar.offsetHeight) + 10 : 10) + 'px', 'important'); // keep the panel clear of the buttons under it
  document.querySelectorAll('.log-mini').forEach(l => { l.scrollTop = l.scrollHeight; });
}
/* every card played face up, newest first; tap one to read it */
function openPlays() {
  const G = S.G, me = humanSeat(), list = (G.plays || []).slice().reverse();
  const rows = list.map(p => { const c = card(p.c); return `<button class="prow" data-act="pcard" data-ci="${p.c}" style="--sc:${seatColor(G, p.pi, me)}"><span class="pth" style="${domStyle(c)}">${S.art && c.img ? img(c, 120) : ''}</span><span><b>${esc(c.name)}</b><small>${esc(G.names[p.pi])}${p.so !== undefined && card(p.so) ? ` showed it off${p.hand ? ' from hand' : ''} for ${esc(card(p.so).name)}` : ''} · turn ${p.tn}</small></span></button>`; }).join('');
  openSheet(`<h2 class="cn">Recent plays</h2><p class="muted" style="margin:0 0 8px">Cards played face up and cards shown off this game, newest first. Tap one to read it.</p><div class="plist">${rows || '<p class="muted">Nothing played yet.</p>'}</div>
    <div class="row" style="margin-top:14px"><button class="btn" data-act="trash">Trash</button><button class="btn" data-act="close">Close</button></div>`);
  S.sheetKind = 'plays';
}
/* adjust what's in your pool by hand, for card text the engine doesn't pay for you */
function poolSheetHtml() {
  const G = S.G, me = humanSeat(), p = G.P[me].pool;
  const row = (label, op, dom, v, icon) => `<div class="prow2"><span class="pl">${icon}${label}</span><button class="btn sm" data-act="padj" data-op="${op}" ${dom ? `data-dom="${dom}"` : ''} data-n="-1" ${v ? '' : 'disabled'} aria-label="${label} minus one">−</button><b class="pv">${v}</b><button class="btn sm" data-act="padj" data-op="${op}" ${dom ? `data-dom="${dom}"` : ''} data-n="1" aria-label="${label} plus one">+</button></div>`;
  return `<h2 class="cn">Your pool</h2><p class="muted">Costs are paid from the pool first, and it empties at the end of the turn. Changes are written to the log${S.net ? ' and seen by everyone' : ''}.</p>
    <div class="padjs">${row('Energy', 'energy', '', p.e, '<span class="en">1</span> ')}${RB.DOMAINS.map(d => row(d + ' power', 'power', d, p.p[d] || 0, `<span class="rn" style="--d:var(--${d})"></span> `)).join('')}${row('Any power', 'power', 'any', p.any || 0, '<span class="rn any"></span> ')}</div>
    <div class="row" style="margin-top:14px"><button class="btn" data-act="close">Done</button></div>`;
}
function openPool() { openSheet(poolSheetHtml()); S.sheetKind = 'pool'; }
function openChat() {
  const quick = ['Good luck, have fun!', 'Nice play', 'One sec…', 'Your turn', 'Good game'];
  openSheet(`<h2 class="cn">Chat</h2><div class="log" style="margin:10px 0;font-size:14px">${S.chat.slice(-20).map(c => `<p>${esc(c.who)}: ${esc(c.text)}</p>`).join('') || '<p class="muted">No messages yet.</p>'}</div>
  <div class="chips">${quick.map(q => `<button class="chip" data-act="chatq" data-text="${esc(q)}">${esc(q)}</button>`).join('')}</div>
  <div class="row" style="margin-top:10px;flex-wrap:nowrap"><input type="text" id="chatin" maxlength="140" placeholder="Message"><button class="btn pri" data-act="chatsend">Send</button></div>
  <div class="row" style="margin-top:12px"><button class="btn" data-act="close">Close</button></div>`);
}


/* ------------------------------------------------------------ hover zoom (mouse and trackpad only) */
const zoomEl = document.createElement('div');
zoomEl.className = 'zoom'; zoomEl.setAttribute('aria-hidden', 'true'); document.body.appendChild(zoomEl);
const canHover = window.matchMedia ? window.matchMedia('(hover: hover) and (pointer: fine)') : { matches: false };
let zoomFor = null, zoomTimer = null;
function zoomTarget(el) {
  const G = S.G;
  if (el.dataset.ci !== undefined) return { c: card(+el.dataset.ci) };
  if (el.dataset.bf !== undefined && G) return { c: card(G.bfs[+el.dataset.bf].c), bf: G.bfs[+el.dataset.bf] };
  const uid = el.dataset.u || el.dataset.mu || el.dataset.pu, o = G && uid && G.O[uid];
  if (!o || o.c === HID() || (o.fd && o.own !== S.me && !RB.canPeek(S.G, S.me, o) && !(S.mode === 'watch' && !S.net))) return null;
  return { c: card(o.c), o };
}
function zoomStatus(t) {
  const o = t.o, c = t.c, bits = [];
  if (t.bf) bits.push(t.bf.ctrl === null ? 'Uncontrolled' : 'Controlled by ' + S.G.names[t.bf.ctrl]);
  if (o && (c.type === 'U' || o.oriU) && (o.zone === 'base' || o.zone === 'bf')) {
    const role = RB.combatRole(S.G, o), m = RB.might(S.G, o, role), base = o.mb !== undefined ? o.mb : c.type === 'U' ? c.m : (c.e || 0), asl = role === 'att' ? RB.kwOf(S.G, o, 'assault') : 0;
    bits.push(`Might ${m}${m !== base ? ` (printed ${base})` : ''}`);
    if (asl) bits.push(`Assault +${asl} while attacking`);
    for (const g of Object.values(S.G.O)) if (g.att === o.uid) bits.push(`Equipped: ${card(g.c).name} (${sgn(eqBon(g))})`);
    if (o.dmg) bits.push(`${o.dmg} damage`);
    if (o.buff) bits.push('Buffed'); if (o.stun) bits.push('Stunned');
    for (const k of Object.keys(o.grant || {})) bits.push(k[0].toUpperCase() + k.slice(1) + ' this turn');
  }
  if (o && (o.zone === 'base' || o.zone === 'bf' || o.zone === 'legend')) bits.push(o.exh ? 'Exhausted' : 'Ready');
  if (o && o.fd) bits.push('Face down');
  if (o && o.emp) bits.push('Empowered');
  if (o && o.att && S.G.O[o.att]) bits.push(`Attached to ${card(S.G.O[o.att].c).name}: ${sgn(eqBon(o))} might`);
  if (!c.fx.auto && c.text) bits.push('Part resolved by hand');
  return bits;
}
function showZoom(el) {
  const t = zoomTarget(el); if (!t || !t.c) { hideZoom(); return; }
  const c = t.c, land = c.type === 'B';
  const art = S.art && c.img;
  const status = zoomStatus(t);
  const cost = ['U', 'S', 'G'].includes(c.type) ? `<span class="en">${c.e}</span>${c.p ? `<span class="rn" style="--d:var(--${c.dom[0] || 'Colorless'})"></span>`.repeat(c.p) : ''}` : '';
  zoomEl.className = 'zoom' + (land ? ' land' : '') + (art ? '' : ' txt');
  zoomEl.innerHTML = (art
    ? `<img src="${esc(RB.imgUrl(c, land ? 560 : 400))}" data-raw="${esc(RB.imgUrl(c))}" alt="">`
    : `<div class="zt" style="${domStyle(c)}"><div class="zh"><b class="cn">${esc(c.name)}</b>${cost ? `<span class="zc">${cost}</span>` : ''}</div><div class="zl">${esc([({ U: 'Unit', S: 'Spell', G: 'Gear', L: 'Legend', B: 'Battlefield', R: 'Rune' })[c.type], c.sup, c.dom.join(' / ')].filter(Boolean).join(' · '))}</div><div class="rt">${rt(c.text) || '<span class="muted">No text.</span>'}</div>${c.type === 'U' ? `<span class="zm">${c.m}</span>` : ''}</div>`)
    + (status.length ? `<div class="zs">${status.map(x => `<span>${esc(x)}</span>`).join('')}</div>` : '')
    + (art && el.matches('.bdnm') && c.text ? `<div class="zx"><b>${esc(c.name)}</b>${c.type === 'U' ? ` · ${c.m} might` : ''}<br>${rt(c.text)}</div>` : '');
  uprightIn(zoomEl);
  const r = el.getBoundingClientRect(), W = land ? 380 : 270, vw = window.innerWidth, vh = window.innerHeight, gap = 12;
  zoomEl.style.width = W + 'px';
  const H = zoomEl.offsetHeight || W * 1.4;
  let x = r.right + gap; if (x + W > vw - 8) x = r.left - gap - W; if (x < 8) x = Math.min(Math.max(8, r.left + r.width / 2 - W / 2), vw - W - 8);
  let y = r.top + r.height / 2 - H / 2; y = Math.max(8, Math.min(y, vh - H - 8));
  if (x + W > r.left && x < r.right && !(r.right + gap + W <= vw - 8 || r.left - gap - W >= 8)) y = r.top - H - gap >= 8 ? r.top - H - gap : Math.min(r.bottom + gap, vh - H - 8);
  zoomEl.style.left = Math.round(x) + 'px'; zoomEl.style.top = Math.round(y) + 'px';
  zoomEl.classList.add('on');
}
function hideZoom() { clearTimeout(zoomTimer); zoomFor = null; zoomEl.classList.remove('on'); }
document.addEventListener('pointerover', e => {
  if (!canHover.matches || e.pointerType === 'touch') return;
  const el = e.target.closest('.cd[data-u],.cd[data-pu],.cd[data-ci],.gc[data-ci],.bdnm[data-ci],.bf .band button[data-bf]');
  if (!el) { if (zoomFor) hideZoom(); return; }
  if (el === zoomFor) return;
  zoomFor = el; clearTimeout(zoomTimer);
  zoomTimer = setTimeout(() => { if (zoomFor === el && el.isConnected) showZoom(el); }, zoomEl.classList.contains('on') ? 30 : 140);
});
document.addEventListener('pointerdown', hideZoom, true);
window.addEventListener('scroll', hideZoom, true);
window.addEventListener('blur', hideZoom);
new MutationObserver(() => { if (zoomFor && !zoomFor.isConnected) hideZoom(); }).observe(document.getElementById('app'), { childList: true, subtree: true });

/* ------------------------------------------------------------ drag a card to your base or a battlefield (mouse, pen and touch) */
let drag = null;
function dropDest(x, y) {
  const el = document.elementFromPoint(x, y), z = el && el.closest('[data-drop]');
  if (!z) return null;
  return z.dataset.drop === 'base' ? 'base' : +z.dataset.drop;
}
function dragPlan(d, dest) {
  if (dest === null) return null;
  if (d.group) return d.moves.map(String).includes(String(dest)) ? { t: 'move', uids: d.group, dest } : null;
  if (d.moves.length) return d.moves.map(String).includes(String(dest)) ? { t: 'move', uids: [d.uid], dest } : null;
  const fit = d.plays.filter(p => String(p.dest) === String(dest) || p.dest === -1);
  const plain = fit.find(p => !p.accel && !p.addl && !p.repeat && !p.hide && !p.sera) || (fit.length === 1 ? fit[0] : null);
  if (plain && fit.some(p => p.hide)) return 'sheet'; // a [Hidden] card dropped on your battlefield: ask whether to play it or hide it
  return plain ? Object.assign({ t: 'play', uid: d.uid }, plain) : fit.length ? 'sheet' : null;
}
// Touch (Dec 31): press and hold a card for a moment, then drag it. A quick swipe still scrolls the hand or the page,
// and a tap still opens the card, so nothing changes for people who don't drag.
function dragBlock(e) { if (drag && drag.on) e.preventDefault(); }
function dragEdge() { // scroll the page while a dragged card sits near the top or bottom edge, so an off-screen battlefield can be reached
  if (!drag || !drag.on) return;
  const h = window.innerHeight, y = drag.cy, zone = 70;
  const v = y < zone ? -Math.ceil((zone - y) / 5) : y > h - zone ? Math.ceil((y - (h - zone)) / 5) : 0;
  if (v) { window.scrollBy(0, v); dragOver(drag.cx, drag.cy); }
  drag.raf = requestAnimationFrame(dragEdge);
}
function dragClear(d) {
  if (!d) return;
  clearTimeout(d.hold); if (d.raf) cancelAnimationFrame(d.raf);
  if (d.g) d.g.remove(); d.el.classList.remove('dragging');
  document.querySelectorAll('.droppable,.dropover').forEach(z => z.classList.remove('droppable', 'dropover'));
  document.body.classList.remove('carddrag');
  if (d.touch) removeEventListener('touchmove', dragBlock, { passive: false });
}
function dragBegin(x, y) {
  drag.on = true; hideZoom();
  const r = drag.el.getBoundingClientRect();
  const g = document.createElement('div'); g.className = 'ghost dragghost' + (drag.touch ? ' touch' : ''); g.style.width = r.width + 'px'; g.style.height = r.height + 'px';
  g.appendChild(drag.el.cloneNode(true)); document.body.appendChild(g); drag.g = g;
  // a finger covers the card, so hold the ghost above it; a mouse holds it where it was grabbed
  drag.ox = drag.touch ? r.width / 2 : x - r.left; drag.oy = drag.touch ? r.height + 18 : y - r.top;
  drag.el.classList.add('dragging'); document.body.classList.add('carddrag');
  document.querySelectorAll('[data-drop]').forEach(z => { const d = z.dataset.drop === 'base' ? 'base' : +z.dataset.drop; if (dragPlan(drag, d)) z.classList.add('droppable'); });
  if (drag.touch) { if (navigator.vibrate) try { navigator.vibrate(12); } catch (e) {} drag.raf = requestAnimationFrame(dragEdge); }
  dragOver(x, y);
}
function dragOver(x, y) {
  drag.cx = x; drag.cy = y;
  drag.g.style.transform = `translate(${x - drag.ox}px,${y - drag.oy}px) rotate(-4deg)`;
  const d = dropDest(x, y);
  document.querySelectorAll('.dropover').forEach(z => z.classList.remove('dropover'));
  if (d !== null && dragPlan(drag, d)) { const z = document.querySelector(`[data-drop="${d}"]`); if (z) z.classList.add('dropover'); }
}
document.addEventListener('pointerdown', e => {
  if (e.button > 0 || !S.G || S.view !== 'game') return;
  const el = e.target.closest('.cd[data-u]'); if (!el) return;
  const G = S.G, me = humanSeat(), o = G.O[el.dataset.u];
  if (!o || (o.own !== me && o.ctl !== me) || G.pend || !myTurnUI(G, me)) return;
  const plays = (o.zone === 'hand' || o.zone === 'champ' || o.fd) ? RB.playOptions(G, me, o.uid) : [];
  const group = S.selMode && S.sel.length > 1 && S.sel.includes(o.uid) ? S.sel.slice() : null;
  const moves = group ? selDests(G, me).map(x => x === 'base' ? 'base' : +x) : !o.fd && (o.zone === 'base' || o.zone === 'bf') ? RB.moveOptions(G, me, o.uid) : [];
  if (!plays.length && !moves.length) return;
  dragClear(drag);
  const touch = e.pointerType === 'touch';
  drag = { el, uid: o.uid, x: e.clientX, y: e.clientY, cx: e.clientX, cy: e.clientY, plays, moves, group, on: false, touch, id: e.pointerId };
  if (touch) {
    addEventListener('touchmove', dragBlock, { passive: false });
    const d = drag; d.hold = setTimeout(() => { if (drag === d && !d.on) dragBegin(d.cx, d.cy); }, 230);
  }
});
document.addEventListener('pointermove', e => {
  if (!drag || (drag.id !== undefined && e.pointerId !== drag.id)) return;
  if (!drag.on) {
    const dist = Math.hypot(e.clientX - drag.x, e.clientY - drag.y);
    if (drag.touch) { drag.cx = e.clientX; drag.cy = e.clientY; if (dist > 10) { dragClear(drag); drag = null; } return; } // moved before the hold: the person is scrolling
    if (dist < 8) return;
    dragBegin(e.clientX, e.clientY);
    return;
  }
  dragOver(e.clientX, e.clientY);
});
document.addEventListener('pointerup', e => {
  const d = drag; if (!d || (d.id !== undefined && e.pointerId !== d.id)) return;
  drag = null; dragClear(d); if (!d.on) return;
  if (d.touch && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 10) return; // held but never moved: that was a slow tap, so let the tap through
  S.dragEnd = Date.now();
  const plan = dragPlan(d, dropDest(e.clientX, e.clientY));
  if (plan === 'sheet') openCard(d.uid); else if (plan && d.group) { S.sel = d.group; selMove(plan.dest); } else if (plan) doAct(plan); // anywhere else, the card stays where it was
});
document.addEventListener('pointercancel', e => { const d = drag; if (!d || (d.id !== undefined && e.pointerId !== d.id)) return; drag = null; dragClear(d); if (d.on) S.dragEnd = Date.now(); });
document.addEventListener('contextmenu', e => { if (drag && drag.touch) e.preventDefault(); }); // no long-press menu over a card being lifted
document.addEventListener('dragstart', e => { if (e.target.closest && e.target.closest('.cd')) e.preventDefault(); });

/* ------------------------------------------------------------ events */
document.addEventListener('toggle', e => { if (e.target.id === 'arena-advanced') S.arenaAdvanced = e.target.open; }, true);
document.addEventListener('click', async e => {
  if (S.sheetKind === 'sideboard' && !e.target.closest('button')) { const nmEl = e.target.closest('.sheet .bdnm[data-ci]'); if (nmEl) { zoomFor = nmEl; showZoom(nmEl); return; } }
  if (S.view === 'decks' && !(S.dragEnd && Date.now() - S.dragEnd < 350) && !e.target.closest('button,input,select')) { const gc = e.target.closest('#app .gc[data-ci],#app .bdnm[data-ci]'); if (gc) { glCardSheet(+gc.dataset.ci); return; } }
  const t = e.target.closest('[data-nav],[data-act],[data-u],[data-mu],[data-mode],[data-bf],[data-dom],[data-fmt],[data-ri]');
  if (!t && S.view === 'game' && S.G && !S.selMode && !(S.eqm && (S.eqm.hand || S.eqm.gear)) && !(S.G.pend && S.G.pend.pi === humanSeat()) && e.target.closest('.bf[data-bfi]') && !e.target.closest('button,.cd')) { openBf(+e.target.closest('.bf[data-bfi]').dataset.bfi); return; }
  if (!t && S.view === 'game' && S.G && S.selMode && !e.target.closest('.cd,button')) { // select mode: the battlefield or your base itself is the destination
    const bfz = e.target.closest('.bf[data-bfi]'), bz = e.target.closest('.slot.base[data-drop="base"]');
    if (bfz) { selGo(+bfz.dataset.bfi); return; } if (bz) { selGo('base'); return; }
  }
  if (!t) { if (S.view === 'game' && S.G && e.target.closest('.table') && !e.target.closest('.bar,.turnbar,button')) { if ((S.eqm && S.eqm.hand) || S.selMode || (S.eqm && S.eqm.gear)) cancelLocal(); } return; }
  if (S.dragEnd && Date.now() - S.dragEnd < 350) { e.preventDefault(); return; }
  if (t.dataset.nav) { e.preventDefault(); if (S.view === 'game') return; closeSheet(); nav(t.dataset.nav); return; }
  if (t.dataset.mode) { if (S.net) { toast('Leave the room first.'); return; } S.mode = t.dataset.mode; store.set('mode', S.mode); render(); $(`[data-mode="${S.mode}"]`)?.focus({ preventScroll: true }); return; }
  if (t.dataset.fmt) { if (S.net && S.net.role !== 'host') return; if (S.net && S.G) { toast('Finish the game first.'); return; } if (S.net && S.net.guests.length + 1 > FMT[t.dataset.fmt].n) { toast('Too many players in the room for that format.'); return; } S.format = t.dataset.fmt; store.set('format', S.format); if (S.net) { S.net.ep.send({ t: 'lobby', ...lobbyInfo() }); } render(); return; }
  if (t.dataset.ri !== undefined && S.G) { openRune(+t.dataset.ri); return; }
  if (t.dataset.dom !== undefined && S.view === 'community') { S.commFilter.dom = t.dataset.dom; render(); return; }
  const G = S.G, me = humanSeat();
  if (t.dataset.mu) { const u = t.dataset.mu; S.picks = S.picks.includes(u) ? S.picks.filter(x => x !== u) : S.picks.length < 2 ? S.picks.concat(u) : S.picks; renderGame(); return; }
  if (t.dataset.bf !== undefined && !t.dataset.act) { if (S.selMode && S.G && !t.classList.contains('use')) { selGo(+t.dataset.bf); return; } openBf(+t.dataset.bf); return; }
  if (t.dataset.u && !t.dataset.act) {
    const u = t.dataset.u, o = G && G.O[u]; if (!o) return;
    const P = G.pend;
    if (eqmState()) { eqmTap(u); return; }
    if (P && P.pi === me && myTurnUI(G, me) && P.kind === 'dmg' && (P.cands || []).includes(u)) {
      S.picks = S.picks.includes(u) ? S.picks.filter(x => x !== u) : S.picks.concat(u); renderGame(); return;
    }
    if (P && P.pi === me && myTurnUI(G, me) && P.kind === 'discard' && o.zone === 'hand' && o.own === me && !discardOk(P, o)) { toast(`Choose a ${TYPE_NAME[P.only] || 'card'} to discard.`); return; }
    if (P && P.pi === me && myTurnUI(G, me) && (((P.kind === 'target' || P.kind === 'equip') && (P.cands || []).includes(u)) || (P.kind === 'discard' && o.zone === 'hand' && o.own === me))) {
      const n = P.kind === 'equip' ? 1 : P.n;
      if (P.sameLocation && S.picks.length && !RB.sameLocation(o, G.O[S.picks[0]])) { toast('Choose units at the same location.'); return; }
      if (P.sameCtl && S.picks.length && !S.picks.includes(u) && o.ctl !== G.O[S.picks[0]].ctl) { toast(`Choose units of one player: ${poss(G.names[G.O[S.picks[0]].ctl])}.`); return; }
      if (P.maxTotM !== undefined && !S.picks.includes(u) && S.picks.reduce((s, x) => s + RB.might(G, G.O[x]), RB.might(G, o)) > P.maxTotM) { toast(`That would go over ${P.maxTotM} total might.`); return; }
      if (S.picks.includes(u)) S.picks = S.picks.filter(x => x !== u); else { S.picks.push(u); if (S.picks.length > n) S.picks.shift(); }
      renderGame(); return;
    }
    if (S.selMode && selCan(G, me, u)) { S.sel = S.sel.includes(u) ? S.sel.filter(x => x !== u) : S.sel.concat(u); renderGame(); return; }
    if (S.selMode && o.ctl === me && (o.zone === 'base' || o.zone === 'bf')) { toast(`${card(o.c).name.split(',')[0]} can\u2019t move right now.`); return; }
    openCard(u); return;
  }
  const act = t.dataset.act;
  if (S.sheetKind === 'match-menu' && t.closest('.match-menu') && act !== 'close') closeSheet();
  switch (act) {
    case 'cycleopponent': if (S.oppStack) { const sv = others(G, me), v = opponentView(G, me, sv, G.win === null && G.phase === 'main'); v.seat = sv[(sv.indexOf(v.seat) + 1) % sv.length]; renderGame(); return; } cycleOpponent(t, G, me); return;
    case 'showopponent': { const sv = others(G, me), v = opponentView(G, me, sv, G.win === null && G.phase === 'main'); if (sv.includes(+t.dataset.v)) v.seat = +t.dataset.v; renderGame(); return; }
    case 'matchmenu': {
      S.matchMenuMarkup = matchMenuHtml();
      openSheet(S.matchMenuMarkup); S.sheetKind = 'match-menu';
      $('#match-menu-title').focus({ preventScroll: true }); return;
    }
    case 'close': closeSheet(); return;
    case 'revealedhand': {
      const pi = +t.dataset.p, shown = revealedHand(pi);
      if (!shown) return;
      openSheet(revealedHandHtml(pi, shown));
      S.sheetKind = 'revealedhand';
      S.revealedHandSeat = pi;
      S.revealedHandTurn = G.tn;
      S.revealedHandGame = G.gid;
      return;
    }
    case 'toolsx': closeTools(); return;
    case 'bfuse': doAct({ t: 'bfAbility', bf: +t.dataset.v, uid: t.dataset.uid || undefined }); return;
    case 'lrnsheet': openLearn(null); return;
    case 'lrnhome': if (t.dataset.in) { openLearn(null); return; } S.lrn.page = null; S.lrn.quick = false; render(); window.scrollTo(0, 0); return;
    case 'lrn': { const i = +t.dataset.i; if (t.dataset.in || S.view === 'game') { if (S.view === 'game' && t.closest('.coach')) seeTip(S.tipNow); openLearn(i); if (S.view === 'game') renderGame(); return; }
      seeChapter(i); S.lrn.page = i; S.lrn.quick = false; closeSheet(); render(); window.scrollTo(0, 0); return; }
    case 'lrngloss': if (t.dataset.in || S.view === 'game') { openLearn('gloss'); return; } S.lrn.page = 'gloss'; render(); window.scrollTo(0, 0); return;
    case 'lrnquick': { S.lrn.quick = !S.lrn.quick; render(); const q = $('#lrnquick'); if (q && S.lrn.quick) q.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
    case 'lobbycard': {
      const c = card(+t.dataset.ci);
      if (c) openSheet(cardInfo(c) + '<div class="row" style="margin-top:14px"><button class="btn" data-act="close">Close</button></div>');
      return;
    }
    case 'lrnpractice': if (S.net) { toast('Leave the room first.'); return; } startPractice(); return;
    case 'lrnkw': if (window.RiftLearn) { openSheet(RiftLearn.kwSheet(t.dataset.k)); S.sheetKind = 'learn'; } return;
    case 'kwtip': if (window.RiftLearn) toast(`${t.dataset.k}: ${RiftLearn.kwDef(t.dataset.k)}`, 5000); return;
    case 'tipok': seeTip(S.tipNow); renderGame(); return;
    case 'tipsoff': S.coach = false; store.set('coach', false); renderGame(); toast('Tips are off. Turn them back on in Settings from the match menu.', 3500); return;
    case 'pts': if (S.net && S.net.role !== 'host') return; S.pts = PTS[t.dataset.v] !== undefined ? t.dataset.v : 'std'; store.set('pts', S.pts); hostRulesChanged(); return;
    case 'tsec': if (S.net && S.net.role !== 'host') return; S.turnSec = Math.max(0, +t.dataset.v || 0); store.set('turnsec', S.turnSec); hostRulesChanged(); return;
    case 'botsrandom': { for (let i = 0; i < fmt().n; i++) { const bot = S.mode === 'watch' || (S.mode === 'bot' && i > 0); if (!bot) continue; if (S.mode === 'watch' && i === 0) S.wseat0 = { src: 'random', id: 0 }; else S.seat[i] = { src: 'random', id: 0 }; } render(); toast('Every bot plays a random deck'); return; }
    case 'start': {
      const F = fmt(), decks = [];
      for (let i = 0; i < F.n; i++) { const d = resolveSeat(seatRef(i)); if (!d) { toast('Pick a deck for every seat.'); return; } if (d.legend < 0) { toast((d.name || 'A deck') + ' has no legend.'); return; } decks.push(d); }
      const names = seatNames(F.n);
      const bots = names.map((x, i) => S.mode === 'watch' || (S.mode === 'bot' && i > 0));
      S.lastDecks = { decks, names, bots, format: F.f, target: matchTarget(F), orig: decks.slice(), refs: Array.from({ length: F.n }, (x, i) => seatRef(i)) };
      S.match = S.bo === 3 && F.n === 2 ? { bo: 3, wins: [0, 0], game: 1 } : null;
      startGame(decks, names, bots, F.f); return;
    }
    case 'sbopen': sbOpen(+t.dataset.seat || 0); return;
    case 'sb-out': sbMove(+t.dataset.ci, true); return;
    case 'sb-in': sbMove(+t.dataset.ci, false); return;
    case 'sb-reset': { const B = S.sb; if (!B) return; B.main = B.orig.main.slice(); B.side = (B.orig.side || []).slice(); sbRender(); return; }
    case 'sb-done': sbDone(); return;
    case 'sbready': { const n = S.net; if (!n || !n.ep) return; n.ep.send({ t: 'side' }, n.hostPeer); if (S.match) (S.match.ready = S.match.ready || {})[n.seat] = true; renderGame(); return; }
    case 'nextgame': {
      if (S.net && S.net.role === 'host') { hostNext(); return; }
      const L = S.lastDecks; if (!L || !S.match || !G || G.win === null) return;
      S.match.game++; startGame(L.decks, L.names, L.bots, L.format, { chooser: (G.win + 1) % 2, target: L.target, usedBfs: matchUsedBfs(G) }); return;
    }
    case 'resume': { const s = store.get('game', null); if (!s) return; S.G = s.G; S.mode = s.mode || 'bot'; S.undo = []; S.ustreak = { pi: -1, n: 0 }; S.coverFor = -1; S.chat = []; gameOn(); nav('game'); loop(); return; }
    case 'rematch': if (S.net && S.net.role === 'host') { hostStart(true); return; } if (S.lastDecks) { const L = S.lastDecks; if (S.match) { S.match = { bo: 3, wins: [0, 0], game: 1 }; if (L.orig) L.decks = L.orig.slice(); }
      if (L.refs) { L.refs.forEach((r, i) => { if (r && r.src === 'random') L.decks[i] = randomDeck(); }); L.orig = L.decks.slice(); } // a rematch rolls new random decks; games in a best of 3 keep theirs
      startGame(L.decks, L.names, L.bots, L.format, { target: L.target }); } else nav('play'); return;
    case 'leave': {
      if (G && G.win === null && t.dataset.confirm !== '1') { leaveConfirm(); return; }
      clearTimeout(S.timer); closeSheet();
      if (S.net) { leaveRoom(!!(G && G.win === null)); S.G = null; }
      nav('play'); return;
    }
    case 'rejoin': { const r = roomRec(); if (!r) { toast('That room is no longer saved.'); render(); return; } S.joinCode = r.code; S.mode = 'online'; joinRoom(r); return; }
    case 'resumehost': resumeHost(); return;
    case 'endmatch': if (t.dataset.confirm === '1') endMatch(t.dataset.k); else endMatchConfirm(t.dataset.k); return;
    case 'uncover': S.cover = false; renderGame(); return;
    case 'mull': doAct({ t: 'answer', uids: S.picks.slice() }); return;
    case 'gofirst': doAct({ t: 'answer', first: t.dataset.seat !== undefined ? +t.dataset.seat : t.dataset.first === '1' }); return;
    case 'choice': doAct({ t: 'answer', choice: +t.dataset.v }); return;
    case 'bfpick': doAct({ t: 'answer', choice: +t.dataset.v }); return;
    case 'rpool': doAct({ t: 'rune', i: +t.dataset.i, mode: t.dataset.m }); return;
    case 'end': if (S.selMode) { S.selMode = false; S.sel = []; } doAct({ t: 'end' }); return;
    case 'pass': doAct({ t: 'pass' }); return;
    case 'confirm': doAct({ t: 'answer', uids: S.picks.slice() }); return;
    case 'declinemovedamage': doAct({ t: 'answer', uids: [] }); return;
    case 'botpick': doAct({ t: 'answer', auto: true }); return;
    case 'skip': doAct({ t: 'manual', op: 'skip' }); return;
    case 'settno': doAct({ t: 'answer', uids: [] }); return;
    case 'settyes': { const P = S.G && S.G.pend; doAct({ t: 'answer', uids: P && P.cands ? [P.cands[0]] : [] }); return; }
    case 'selmode': S.selMode = !S.selMode; S.sel = []; renderGame(); return;
    case 'selstart': closeSheet(); S.selMode = true; S.sel = [t.dataset.u]; renderGame(); return;
    case 'mvsel': { const dest = t.dataset.dest === 'base' ? 'base' : +t.dataset.dest; selMove(dest); return; }
    case 'sopt': { const a = S.sheetOpts[+t.dataset.i]; if (a) doAct(a); return; }
    case 'man': { const a = { t: 'manual', op: t.dataset.op, n: +t.dataset.n || 0, uid: t.dataset.u }; doAct(a); return; } // the floating Tools panel stays open
    case 'pooladj': openPool(); return;
    case 'padj': { const a = { t: 'manual', op: t.dataset.op, n: +t.dataset.n || 0 }; if (t.dataset.dom) a.dom = t.dataset.dom; if (doAct(a)) openPool(); return; }
    case 'undo': doAct({ t: 'undo' }); return;
    case 'uvote': {
      const v = G && G.uv; if (!v) return; const ok = t.dataset.ok === '1';
      if (!S.net) { for (const q of v.need.slice()) { if (!S.G.uv) break; undoAct(q, { t: 'undovote', id: v.id, ok }); if (!ok) break; } return; }
      if (S.net.role === 'host') { undoAct(0, { t: 'undovote', id: v.id, ok }); return; }
      doAct({ t: 'undovote', id: v.id, ok }); return;
    }
    case 'dmgok': {
      const P = G.pend; if (!P || P.kind !== 'dmg') return; const order = S.picks.filter(u => P.cands.includes(u));
      const chk = RB.dmgCheck(P, order); if (chk.err) { toast(chk.err); return; }
      doAct({ t: 'answer', order }); return;
    }
    case 'dmgauto': doAct({ t: 'answer', auto: true }); return;
    case 'eqg': if (eqmState()) { S.eqm.gear = t.dataset.v; renderGame(); } return;
    case 'eqback': if (S.eqm) { S.eqm.gear = null; if (S.eqm.hand && Object.keys(S.eqm.opts).length === 1) S.eqm = null; renderGame(); } return;
    case 'eqcancel': S.eqm = null; renderGame(); return;
    case 'cancelc': cancelLocal(); return;
    case 'destc': doAct({ t: 'answer', dest: t.dataset.v === 'base' ? 'base' : +t.dataset.v }); return;
    case 'destauto': doAct({ t: 'answer', auto: true }); return;
    case 'recapx': S.recapX = S.G && S.G.lastChain && S.G.lastChain.id; render(); return;
    case 'eqskip': S.eqm = null; doAct({ t: 'answer', skip: true }); return;
    case 'eqauto': S.eqm = null; doAct({ t: 'answer', auto: true }); return;
    case 'eqdetach': { const E = eqmState(), g = S.eqm && S.eqm.gear; if (!E || !g) return; S.eqm = null; if (E.hand) doAct({ t: 'manual', op: 'detach', uid: g }); else doAct({ t: 'answer', gear: g, detach: true }); return; }
    case 'eqmove': eqmStartHand(t.dataset.u || null); return;
    case 'dmgreset': S.picks = []; renderGame(); return;
    case 'plays': openPlays(); return;
    case 'tcard': S.cardBack = { act: 'trash', p: +t.dataset.p, label: 'trash' }; openCard(t.dataset.u); return;
    case 'pcard': { const c = card(+t.dataset.ci); if (!c) return; openSheet(`<button class="btn sm" data-act="plays" style="margin-bottom:10px">‹ Back to plays</button>` + cardInfo(c) + `<div class="row" style="margin-top:14px"><button class="btn" data-act="close">Close</button></div>`); return; }
    case 'gearcard': { const of = t.dataset.of; if (of) S.cardBack = { act: 'gearback', p: undefined, label: card(G.O[of].c).name.split(',')[0] }; S.gearBackTo = of; openCard(t.dataset.u); return; }
    case 'gearback': if (S.gearBackTo) openCard(S.gearBackTo); return;
    case 'predmv': { const P = G.pend; if (!P || P.kind !== 'predict') return; predInit(P); const u = t.dataset.u, k = S.pred.keep.indexOf(u), d = +t.dataset.d; if (k < 0) return; const j = k + d; if (j < 0 || j >= S.pred.keep.length) return; S.pred.keep.splice(k, 1); S.pred.keep.splice(j, 0, u); renderGame(); return; }
    case 'predtg': { const P = G.pend; if (!P || P.kind !== 'predict') return; predInit(P); const u = t.dataset.u; if (S.pred.rec.includes(u)) { S.pred.rec = S.pred.rec.filter(x => x !== u); S.pred.keep.push(u); } else { S.pred.keep = S.pred.keep.filter(x => x !== u); S.pred.rec.push(u); } renderGame(); return; }
    case 'predok': { const P = G.pend; if (!P || P.kind !== 'predict') return; predInit(P); doAct({ t: 'answer', recycle: S.pred.rec.slice(), order: S.pred.keep.slice() }); S.pred = null; return; }
    case 'predauto': doAct({ t: 'answer', auto: true }); S.pred = null; return;
    case 'hpPick': { const P = G.pend; if (!P || P.kind !== 'handpick') return; doAct({ t: 'answer', uids: [t.dataset.u] }); return; }
    case 'hpNone': { const P = G.pend; if (!P || P.kind !== 'handpick') return; doAct({ t: 'answer', uids: [] }); return; }
    case 'hpAuto': { const P = G.pend; if (!P || P.kind !== 'handpick') return; doAct({ t: 'answer', auto: true }); return; }
    case 'soPick': { const P = G.pend; if (!P || P.kind !== 'showoff') return; doAct({ t: 'answer', uids: [t.dataset.u] }); return; }
    case 'soNone': { const P = G.pend; if (!P || P.kind !== 'showoff') return; doAct({ t: 'answer', uids: [] }); return; }
    case 'soAuto': { const P = G.pend; if (!P || P.kind !== 'showoff') return; doAct({ t: 'answer', auto: true }); return; }
    case 'auto': {
      if (isGuest()) { const on = !G.bots[me]; S.net.ep.send({ t: 'pref', autopilot: on }, S.net.hostPeer); toast(on ? 'Autopilot on' : 'Autopilot off'); return; }
      G.bots[me] = !G.bots[me]; if (!G.bots[me]) S.coverFor = me; toast(G.bots[me] ? 'Autopilot on — the bot plays for you' : 'Autopilot off'); afterChange(); return;
    }
    case 'hint': case 'hintagain': case 'hintstop': case 'hintx': case 'hintmore': case 'hintwhy': case 'hintshow': case 'hintlater': if (HINTS()) HINTS().act(act); return;
    case 'hintask': hintSend('ask'); return;
    case 'hintyes': hintSend('yes'); return;
    case 'hintno': hintSend('no'); return;
    case 'hintoff': hintSend('off'); return;
    case 'hintpref': S.hints = ['always', 'off'].includes(t.dataset.v) ? t.dataset.v : 'ask'; store.set('hints', S.hints); if (HINTS()) HINTS().clear(); rerenderForSettings(); refreshSettings(); return;
    case 'review': { const id = t.dataset.id || t.dataset.v; closeSheet(); if (!RVU()) { toast('The review could not load. Reload the page to try again.'); return; } const was = await safely(() => Promise.resolve(RVU().open(id)).catch(err => { console.warn('review:', err); return false; }), false); if (was === false) toast('That game is no longer saved on this device.'); return; }
    case 'reviewdel': {
      if (t.dataset.confirm !== '1') { t.dataset.confirm = '1'; t.textContent = 'Tap again to remove'; return; }
      try { await RVR().remove(t.dataset.id || t.dataset.v); } catch (err) {} await loadRecent(); return;
    }
    case 'rewind': doAct({ t: 'undo' }); return;
    case 'tools': openTools(); return;
    case 'settings': openSettings(t); return;
    case 'csz': S.csz = +t.dataset.v || 1; store.set('csz', S.csz); rerenderForSettings(); refreshSettings(); return;
    case 'settab': setTab(t.dataset.v); return;
    case 'theme': setTheme(t.dataset.v, true); return;
    case 'sndtest': soundSample(t.dataset.k); return;
    case 'tipreset': S.tipSeen = []; store.set('tipseen', []); toast(S.coach ? 'Tips will show again as things come up' : 'Tips will show again once you turn on Tips while I play'); return;
    case 'score': S.score = ['rift', 'simple', 'lane'].includes(t.dataset.v) ? t.dataset.v : 'rift'; store.set('score', S.score); if (S.G && S.view === 'game') render(); refreshSettings(); return;
    case 'home': S.home = ['still', 'off'].includes(t.dataset.v) ? t.dataset.v : 'moving'; store.set('home', S.home); rerenderForSettings(); refreshSettings(); return;
    case 'terrain': S.terrain = t.dataset.v === '1'; store.set('terrain', S.terrain); if (S.G && S.view === 'game') renderGame(); refreshSettings(); return;
    case 'm3d': S.m3d = t.dataset.v === '1'; store.set('m3d', S.m3d); if (S.G && S.view === 'game') m3dSync(); refreshSettings(); return;
    case 'revpos': S.revpos = t.dataset.v === 'side' ? 'side' : 'middle'; store.set('revpos', S.revpos); document.querySelectorAll('.playrev').forEach(x => x.remove()); refreshSettings(); return;
    case 'logtog': { S.logOpen = !S.logOpen; store.set('logopen', S.logOpen); document.querySelectorAll('.side-log').forEach(x => { x.innerHTML = sideHtml(); }); if (S.sheet && S.sheetKind === 'log') openLog(); logBottom(); return; }
    case 'setreset': {
      if (t.dataset.confirm !== '1') { t.dataset.confirm = '1'; t.textContent = 'Tap again to restore'; return; }
      Object.assign(S, { layout: 'classic', revpos: 'middle', score: 'rift', m3d: true, terrain: true, home: 'off', tilt: true, oppStack: false, csz: 1, vol: Object.assign({}, VOL_DEFAULT), sky: 'auto', sound: true, anim: true, artPref: true, coach: false, autoPass: true, hints: 'ask', speed: BOT_DELAY_DEFAULT });
      S.art = S.artPref && S.artOk;
      [['layout', 'classic'], ['revpos', 'middle'], ['score', 'rift'], ['m3d', true], ['terrain', true], ['home', 'off'], ['tilt', true], ['oppstack', false], ['csz', 1], ['vol', S.vol], ['sound', true], ['anim', true], ['art', true], ['coach', false], ['hints', 'ask'], ['autopass', true], ['botPaceMs', BOT_DELAY_DEFAULT]].forEach(([k, v]) => store.set(k, v));
      store.set('sky', 'auto'); RiftTheme.apply(RiftTheme.DEFAULT, true); document.documentElement.classList.remove('noanim');
      setVolumes(); scheduleBot(); render(); refreshSettings(); toast('Settings restored'); return;
    }
    case 'logsheet': openLog(t.dataset.v === 'log'); return;
    case 'copylog': copy(G.log.map(l => youFix(l.t)).join('\n')); return;
    case 'trash': openTrash(t.dataset.p !== undefined ? +t.dataset.p : undefined); return;
    case 'chat': openChat(); return;
    case 'chatq': sendChat(t.dataset.text); closeSheet(); return;
    case 'chatsend': { const el = $('#chatin'); sendChat(el && el.value); closeSheet(); return; }
    // online lobby
    case 'host': hostRoom(); return;
    case 'join': { const el = $('#jcode'); S.joinCode = el ? el.value : S.joinCode; joinRoom(); return; }
    case 'hoststart': hostStart(); return;
    case 'leaveroom': leaveRoom(); render(); return;
    case 'copycode': copy(S.net.code); return;
    case 'copylink': copy(location.origin + location.pathname + '?room=' + S.net.code + '#play'); return;
    // deck screens
    case 'import': {
      S.importText = $('#dtext').value; S.previewName = $('#dname').value.trim();
      try { S.preview = RB.importDeck(S.importText, S.previewName); $('#imperr').innerHTML = ''; } catch (err) { S.preview = null; $('#imperr').innerHTML = `<p class="msg err">${esc(err.message)}</p>`; }
      $('#pv').innerHTML = previewHtml(S.preview); return;
    }
    case 'starter': { const i = +$('#slegend').value; S.preview = RB.buildStarter(i, Date.now() % 100000); S.previewName = S.preview.name; $('#pv').innerHTML = previewHtml(S.preview); return; }
    case 'pv-play': { if (!S.preview) return; S.tempDeck = S.preview; S.seat[0] = { src: 'temp', id: 0 }; nav('play'); toast('Deck loaded — pick a mode and start'); return; }
    case 'pv-save': { if (!S.preview) return; await saveMine(deckRecord(S.preview, S.previewName || S.preview.name)); toast('Saved to my decks'); render(); return; }
    case 'pv-share': { if (!S.preview) return; const v = RB.validateDeck(S.preview); if (!v.ok) { toast('Fix the deck first: ' + v.errs[0]); return; } await publish(deckRecord(S.preview, S.previewName || S.preview.name)); return; }
    case 'pv-code': { if (!S.preview) return; const c = RB.exportDeckCode(S.preview); c ? copy(c) : toast('This deck has cards without codes; copy the list instead.'); return; }
    case 'pv-text': if (S.preview) copy(RB.exportDeckText(S.preview)); return;
    case 'pv-edit': { if (!S.preview) return; const d = S.preview; S.bd = { name: d.name || S.previewName || '', legend: d.legend, champ: d.champ, main: d.main.slice(), runes: d.runes.slice(), bfs: d.bfs.slice(), side: (d.side || []).slice(), extra: (d.extra || []).slice() }; bdSave(); S.deckTab = 'build'; store.set('decktab', 'build'); render(); scrollTo(0, 0); return; }
    case 'deck-tab': { S.deckTab = t.dataset.v === 'import' ? 'import' : 'build'; store.set('decktab', S.deckTab); render(); return; }
    case 'gl-add': { const ci = +t.dataset.ci; if (t.dataset.close) closeSheet(); bdAdd(ci, glState().n); return; }
    case 'gl-more': { glState().lim += GL_PAGE; glRefresh(); return; }
    case 'gl-dom': { const f = glState(), v = t.dataset.v; f.dom = f.dom.includes(v) ? f.dom.filter(x => x !== v) : f.dom.concat(v); f.lim = GL_PAGE; glUiRefresh(); return; }
    case 'gl-n': { glState().n = +t.dataset.v || 1; glUiRefresh(true); return; }
    case 'gl-clear': { const n = glState().n; S.gl = null; glState().n = n; glUiRefresh(); return; }
    case 'bd-plus': bdAdd(+t.dataset.ci, 1, t.dataset.z); return;
    case 'bd-minus': bdRemove(+t.dataset.ci, t.dataset.z, 1); return;
    case 'bd-shift': bdShift(+t.dataset.ci, t.dataset.z, t.dataset.z === 'side' ? 'main' : 'side'); return;
    case 'bd-clear': { S.bd = bdBlank(); bdSave(); bdRefresh(); if (glState().fit) glRefresh(); return; }
    case 'bd-use': { const d = S.bd; S.preview = { name: d.name || '', legend: d.legend, champ: d.champ, main: d.main.slice(), runes: d.runes.slice(), bfs: d.bfs.slice(), side: (d.side || []).slice(), extra: (d.extra || []).slice() }; S.previewName = d.name || ''; const pv = $('#pv'); if (pv) { pv.innerHTML = previewHtml(S.preview); pv.scrollIntoView({ behavior: RM() ? 'auto' : 'smooth', block: 'start' }); } return; }
    case 'mine-play': case 'comm-play': case 'starter-play': { const src = act.split('-')[0]; S.seat[0] = { src, id: src === 'starter' ? +t.dataset.id : t.dataset.id }; closeSheet(); nav('play'); toast('Deck selected — pick a mode and start'); return; }
    case 'mine-copy': case 'comm-copy': case 'starter-copy': { const r = commRec(act.split('-')[0], t.dataset.id); if (r) copy(r.code || r.text); return; }
    case 'comm-view': case 'starter-view': deckSheet(act.split('-')[0], t.dataset.id); return;
    case 'dl-text': { const r = commRec(t.dataset.k, t.dataset.id); if (r) copy(r.text || r.code); return; }
    case 'starter-save': { const r = commRec('starter', t.dataset.id); if (!r) return; const { id, ...rest } = r; await saveMine(Object.assign({}, rest, { at: Date.now() })); toast('Saved to my decks'); return; }
    case 'commshare': shareSheet(); return;
    case 'commpublish': {
      const r = S.mine.find(x => x.id === ($('#shdeck') || {}).value); if (!r) return;
      const nm = (($('#shname') || {}).value || '').trim().slice(0, 24); if (nm !== S.name) { S.name = nm; store.set('name', nm); }
      t.disabled = true; t.textContent = 'Sharing…';
      if (await publish(r, ($('#shnotes') || {}).value)) closeSheet(); else { t.disabled = false; t.textContent = 'Share deck'; }
      return;
    }
    case 'mine-share': { const r = S.mine.find(x => x.id === t.dataset.id); if (r) await publish(r); return; }
    case 'mine-del': { const r = S.mine.find(x => x.id === t.dataset.id); if (!r) return; if (t.dataset.confirm !== '1') { t.dataset.confirm = '1'; t.textContent = 'Tap again to delete'; return; } await deleteMine(r.id); render(); return; }
    case 'comm-del': { const r = S.comm.find(x => x.id === t.dataset.id); if (!r || !S.db) return; if (t.dataset.confirm !== '1') { t.dataset.confirm = '1'; t.textContent = 'Tap again to delete'; return; } try { await S.db.collection('decks').doc(r.id).delete(); } catch (err) { toast('Could not delete.'); } return; }
    case 'comm-save': { const r = S.comm.find(x => x.id === t.dataset.id); if (!r) return; const { id, by, author, ...rest } = r; await saveMine(Object.assign({}, rest, { at: Date.now() })); toast('Saved to my decks'); return; }
  }
});
document.addEventListener('change', e => {
  const t = e.target;
  if (t.dataset.seat !== undefined) {
    const k = +t.dataset.seat, r = parseSeat(t.value);
    if (S.mode === 'watch' && k === 0) S.wseat0 = r;
    else if (S.mode === 'hot' && k > 0) (S.hseat || (S.hseat = []))[k] = r;
    else S.seat[k] = r;
    if (S.view === 'play' && S.mode === 'online') {
      $('.lobby-deck').innerHTML = lobbyDeckHtml();
      t.closest('.seatrow').outerHTML = seatRow(0, S.seat[0], 'Your deck', false);
      $('#s0')?.focus({ preventScroll: true });
    } else if (S.view === 'play') {
      render();
      $(`#s${k}`)?.focus({ preventScroll: true });
    }
  }
  if (t.id === 'speed' || t.id === 'setspeed') { scheduleBot(); return; }
  if (t.id === 'autopass' || t.id === 'setpass') { for (const id of ['autopass', 'setpass']) { const c = document.getElementById(id); if (c) c.checked = t.checked; } S.autoPass = t.checked; store.set('autopass', S.autoPass); if (S.G && S.net) { if (S.net.role === 'host') S.G.auto[0] = S.autoPass; else S.net.ep.send({ t: 'pref', autoPass: S.autoPass }, S.net.hostPeer); } }
  if (t.id === 'botfill' && S.net && S.net.role === 'host') { S.net.botFill = t.checked; hostRulesChanged(); }
  if (t.id === 'pickbfs') { S.pickBfs = t.checked; store.set('pickbfs2', S.pickBfs); hostRulesChanged(); }
  if (t.id === 'turntimer') { S.turnSec = +t.value || 0; store.set('turnsec', S.turnSec); hostRulesChanged(); }
  if (t.id === 'bo3') { S.bo = t.checked ? 3 : 1; store.set('bo', S.bo); hostRulesChanged(); }
  if (t.id === 'allowspec' && S.net && S.net.role === 'host') { S.net.noSpec = !t.checked; hostRulesChanged(); }
  if (t.name === 'sky') { S.sky = t.value in RiftSky.TIMES || t.value === 'off' ? t.value : 'auto'; store.set('sky', S.sky); skySync(); return; }
  if (t.id === 'thmHex') { if (setTheme(t.value, true)) t.removeAttribute('aria-invalid'); else { t.value = RiftTheme.color; t.removeAttribute('aria-invalid'); toast('That isn’t a color code. Try one like #38b0ff'); } return; }
  if (t.name === 'layout') { S.layout = t.value === 'lanes' ? 'lanes' : 'classic'; store.set('layout', S.layout); rerenderForSettings(); refreshSettings(); return; }
  if (t.id === 'tiltpref') { S.tilt = t.checked; store.set('tilt', S.tilt); rerenderForSettings(); return; }
  if (t.id === 'oppstackpref') { S.oppStack = t.checked; store.set('oppstack', S.oppStack); rerenderForSettings(); return; }
  if (t.id === 'coachpref') { S.coach = t.checked; store.set('coach', S.coach); if (S.coach) { S.tipSeen = []; store.set('tipseen', []); } if (S.G && S.view === 'game') renderGame(); return; }
  if (t.id === 'animpref') { S.anim = t.checked; store.set('anim', S.anim); refreshSettings(); document.documentElement.classList.toggle('noanim', S.anim === false); document.querySelectorAll('.ghost,.burst,.ring,.turnban,.reveal').forEach(x => x.remove()); syncMotionPreference(); return; }
  if (t.id === 'soundpref') { S.sound = t.checked; store.set('sound', S.sound); if (S.sound) audio(); refreshSettings(); return; }
  if (t.id === 'gltype' || t.id === 'glmight' || t.id === 'glcost') { const f = glState(); f[{ gltype: 'type', glmight: 'might', glcost: 'cost' }[t.id]] = t.value; f.lim = GL_PAGE; glUiRefresh(); return; }
  if (t.id === 'glfit') { const f = glState(); f.fit = t.checked; f.lim = GL_PAGE; glUiRefresh(); return; }
  if (t.id === 'artpref') { S.artPref = t.checked; store.set('art', S.artPref); S.art = S.artPref && S.artOk; render(); }
});
document.addEventListener('input', e => {
  const t = e.target;
  if (t.id === 'speed' || t.id === 'setspeed') {
    S.speed = botDelay(+t.value);
    store.set('botPaceMs', S.speed);
    const label = botDelayLabel(S.speed);
    for (const id of ['speed', 'setspeed']) {
      const c = document.getElementById(id), out = document.querySelector(`[data-out="${id}"]`); if (!c) continue;
      if (c !== t) { c.value = t.value; c.style.setProperty('--p', (c.value - c.min) / (c.max - c.min) * 100 + '%'); }
      c.setAttribute('aria-valuetext', label + ' between actions'); if (out) out.textContent = label;
    }
  }
  if (t.classList.contains('rng')) t.style.setProperty('--p', (t.value - t.min) / (t.max - t.min) * 100 + '%');
  if (t.closest?.('.setvol')) { const k = t.id.slice(1); S.vol[k] = (+t.value || 0) / 100; store.set('vol', S.vol); if (k === 'master' && S.vol.master > 0) audio(); setVolumes(); t.setAttribute('aria-valuetext', t.value + ' percent'); const o = document.querySelector(`[data-out="${t.id}"]`); if (o) o.textContent = t.value + '%'; return; }
  if (t.id === 'thmHue' || t.id === 'thmStr') { setTheme(RiftTheme.fromWheel(+$('#thmHue').value, $('#thmStr').value / 100), true, t); return; }
  if (t.id === 'thmHex') { const c = RiftTheme.clean(t.value); t.setAttribute('aria-invalid', String(!c)); if (c && t.value.trim().replace('#', '').length === 6) setTheme(c, true, t); return; }
  if (t.id === 'pname') { S.name = t.value.trim().slice(0, 24); store.set('name', S.name); }
  if (t.id === 'jcode') S.joinCode = t.value;
  if (t.id === 'glq') { const f = glState(); f.q = t.value.trim(); f.lim = GL_PAGE; glRefresh(); return; }
  if (t.id === 'gln') { const v = Math.max(1, Math.min(12, +t.value | 0)); if (+t.value) { glState().n = v; document.querySelectorAll('.glcopies .glchip').forEach(b => { const on = +b.dataset.v === v; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); }); } return; }
  if (t.id === 'bdname') { S.bd.name = t.value.slice(0, 60); bdSave(); return; }
  if (t.id === 'csort') { S.commFilter.sort = t.value; render(); return; }
  if (t.id === 'cq') { S.commFilter.q = t.value; const pos = t.selectionStart; render(); const el = $('#cq'); if (el) { el.focus(); el.setSelectionRange(pos, pos); } }
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') { if (S.sheet) closeSheet(); else if (document.getElementById('toolsFloat')) closeTools(); else if (S.G && S.view === 'game') { const T = HINTS(); if (T && T.hasFocus() && T.open()) T.close(true); else if (!cancelLocal() && T && T.open()) T.close(); } }
  if (e.key === 'Enter' && e.target.id === 'chatin') { sendChat(e.target.value); closeSheet(); }
  if (e.key === 'Enter' && e.target.id === 'jcode') { S.joinCode = e.target.value; joinRoom(); }
});
// image fallback: retry without resize params, then hide
document.addEventListener('error', e => {
  const im = e.target; if (!(im instanceof HTMLImageElement)) return;
  if (im.dataset.raw && im.src !== im.dataset.raw && !im.dataset.tried) { im.dataset.tried = 1; im.src = im.dataset.raw; return; }
  const cd = im.closest('.cd'); if (cd) cd.classList.remove('art'); im.remove();
}, true);
/* Baron Pit and other token battlefields are stored portrait: the card turned a quarter turn. Wherever a battlefield card
   is shown whole (the hover zoom, the card sheet, the battlefield picker), draw it turned back so it reads upright. */
function uprightLand(im) {
  if (!(im instanceof HTMLImageElement) || !im.naturalWidth || im.naturalHeight <= im.naturalWidth) return;
  if (im.closest('.terrain-scene')) { im.classList.add('portrait'); return; }
  if (!im.closest('.zoom.land,.ci.land,.bftile')) return;
  const cv = document.createElement('canvas'); cv.width = im.naturalHeight; cv.height = im.naturalWidth;
  const x = cv.getContext('2d'); x.translate(cv.width, 0); x.rotate(Math.PI / 2); x.drawImage(im, 0, 0); // a quarter turn clockwise
  cv.className = (im.className + ' upr').trim(); cv.setAttribute('role', 'img'); if (im.alt) cv.setAttribute('aria-label', im.alt);
  im.replaceWith(cv);
}
function uprightIn(root) { if (root) root.querySelectorAll('img').forEach(im => { if (im.complete) uprightLand(im); }); }
document.addEventListener('load', e => uprightLand(e.target), true);
window.addEventListener('hashchange', () => { const h = location.hash.slice(1); if (['play', 'decks', 'community', 'learn'].includes(h) && S.view !== 'game') nav(h); });
// the browser's own "leave this page?" warning while a match is going (it can't show custom text)
window.addEventListener('beforeunload', e => { if (S.G && S.G.win === null && S.view === 'game' && !(S.mode === 'watch' && !S.net)) { e.preventDefault(); e.returnValue = ''; } });

// test hook: ?debug exposes the UI state for automated checks
if (/[?&]debug\b/.test(location.search)) window.__rift = { S, END, endReady, afterChange, hostWaiting, spellFx, LN, laneSync, M3DX, m3dFight, abilityFx, startGame, renderGame, doAct, nav, render, openCard, openRune, openTools, openTrash, openPlays, openPool, clockTick, undoAct, canUndo, canCancel, cancelLocal };
// ?debug&demo=review: a finished sample game, already reviewed, to look at the review screen without playing one first
if (/[?&]debug\b/.test(location.search) && /[?&]demo=review\b/.test(location.search)) {
  const t = setInterval(() => { if (!RVU() || !RB.cards().length || !S.artChecked) return; clearInterval(t); fetch('review-sample.json').then(r => r.json()).then(r => { if (/[?&]fresh\b/.test(location.search)) { r.steps.forEach(s => { delete s.r; }); r.done = false; } RVU().openRec(r); }).catch(() => toast('The sample game could not load.')); }, 300);
}
// ?debug&demo=baron: once your first turn starts, put Baron Nashor in your hand with runes to pay for it (for checking its entrance)
if (/[?&]debug\b/.test(location.search) && /[?&]demo=baron\b/.test(location.search)) {
  const iv = setInterval(() => {
    const G = S.G; if (!G || G.phase !== 'main' || RB.actor(G) !== 0 || G.turn !== 0 || G.pend) return;
    clearInterval(iv);
    const p = G.P[0], u = p.deck.pop(), o = G.O[u], bc = RB.cards().find(c => c.name === 'Baron Nashor'); o.c = bc.i; o.zone = 'hand'; p.hand.push(u);
    const rc = RB.cards().find(c => c.type === 'R' && c.dom[0] === 'Chaos').i; p.runes = Array(12).fill(0).map(() => ({ c: rc, exh: false }));
    renderGame(); toast('Demo: Baron Nashor added to your hand');
  }, 400);
}
// ?debug&demo=elder[&card=Name]: Elder Dragon (or another card) in your hand with runes to pay for him, and enemy units at their base and on the first battlefield
if (/[?&]debug\b/.test(location.search) && /[?&]demo=elder\b/.test(location.search)) {
  const iv = setInterval(() => {
    const G = S.G; if (!G || G.phase !== 'main' || RB.actor(G) !== 0 || G.turn !== 0 || G.pend) return;
    clearInterval(iv);
    const want = decodeURIComponent((/[?&]card=([^&]+)/.exec(location.search) || [])[1] || 'Elder Dragon').replace(/\+/g, ' ');
    const p = G.P[0], u = p.deck.pop(), o = G.O[u], ec = RB.cards().find(c => c.name === want) || RB.cards().find(c => c.name === 'Elder Dragon'); o.c = ec.i; o.zone = 'hand'; p.hand.push(u);
    const rc = RB.cards().find(c => c.type === 'R' && c.dom[0] === (ec.dom[0] || 'Body')).i; p.runes = Array(12).fill(0).map(() => ({ c: rc, exh: false }));
    const foe = 1, uc = RB.cards().find(c => c.name === 'Kadregrin the Infernal') || RB.cards().find(c => c.type === 'U');
    for (const where of ['base', 0]) { const q = G.P[foe], u2 = q.deck.pop(), o2 = G.O[u2]; o2.c = uc.i; o2.own = foe; o2.ctl = foe; o2.exh = false; if (where === 'base') o2.zone = 'base'; else { o2.zone = 'bf'; o2.bf = 0; G.bfs[0].ctrl = foe; } }
    renderGame(); toast(`Demo: ${ec.name} added to your hand`);
  }, 400);
}
// ?debug&demo=showoff: Show Off and Predict cards in your hand, a Strigian Oracle at your base, runes for all of it, an enemy unit
if (/[?&]debug\b/.test(location.search) && /[?&]demo=showoff\b/.test(location.search)) {
  const iv = setInterval(() => {
    const G = S.G; if (!G || G.phase !== 'main' || RB.actor(G) !== 0 || G.turn !== 0 || G.pend) return;
    clearInterval(iv);
    const p = G.P[0], put = (name, zone, pi) => { const q = G.P[pi || 0], u = q.deck.pop(), o = G.O[u], c = RB.cards().find(x => x.name === name); if (!c) return; o.c = c.i; o.own = pi || 0; o.ctl = pi || 0; o.exh = false; o.zone = zone; if (zone === 'hand') q.hand.push(u); };
    for (const n of ['Incorrigible Construct', 'Clocktower Guardian', 'The Empyrean', 'Primordial Roar', 'Rousing Display', 'Consult the Heavens']) put(n, 'hand');
    put('Strigian Oracle', 'base'); put('Kadregrin the Infernal', 'base', 1);
    const rc = d => RB.cards().find(c => c.type === 'R' && c.dom[0] === d).i;
    p.runes = ['Fury', 'Mind', 'Body', 'Order', 'Calm'].flatMap(d => Array(5).fill(0).map(() => ({ c: rc(d), exh: false })));
    renderGame(); toast('Demo: Show Off and Predict cards added to your hand');
  }, 400);
}
// ?debug&demo=tricksy: Tricksy Tentacles and Bard, Mercurial in your hand with runes for both, two of your units at base,
// four enemy units at the first battlefield (2, 3, 2 and 5 might)
if (/[?&]debug\b/.test(location.search) && /[?&]demo=tricksy\b/.test(location.search)) {
  const iv = setInterval(() => {
    const G = S.G; if (!G || G.phase !== 'main' || RB.actor(G) !== 0 || G.turn !== 0 || G.pend) return;
    clearInterval(iv);
    const put = (c, pi, where) => { const q = G.P[pi], u = q.deck.pop(), o = G.O[u]; if (!c) return; o.c = c.i; o.own = pi; o.ctl = pi; o.exh = false; if (where === 'hand') { o.zone = 'hand'; q.hand.push(u); } else if (where === 'base') o.zone = 'base'; else { o.zone = 'bf'; o.bf = where; G.bfs[where].ctrl = pi; } };
    const named = n => RB.cards().find(x => x.name === n), plain = m => RB.cards().find(x => x.type === 'U' && x.m === m && !(x.text || '').trim());
    put(named('Tricksy Tentacles'), 0, 'hand'); put(named('Bard, Mercurial'), 0, 'hand');
    put(plain(2), 0, 'base'); put(plain(3), 0, 'base');
    [2, 3, 2, 5].forEach(m => put(plain(m), 1, 0)); G.bfs[1].ctrl = null;
    const rc = d => RB.cards().find(c => c.type === 'R' && c.dom[0] === d).i;
    G.P[0].runes = ['Calm', 'Mind'].flatMap(d => Array(5).fill(0).map(() => ({ c: rc(d), exh: false })));
    renderGame(); toast('Demo: Tricksy Tentacles and Bard added to your hand');
  }, 400);
}
// ?debug&demo=3d: your Ahri and Yasuo are ready at base, enemy Darius and Jinx hold the first battlefield and Garen the second
if (/[?&]debug\b/.test(location.search) && /[?&]demo=3d\b/.test(location.search)) {
  const iv = setInterval(() => {
    const G = S.G; if (!G || G.phase !== 'main' || RB.actor(G) !== 0 || G.turn !== 0 || G.pend) return;
    clearInterval(iv);
    const put = (name, pi, where) => { const q = G.P[pi], u = q.deck.pop(), o = G.O[u], c = RB.cards().find(x => (x.name === name || x.name.startsWith(name + ',')) && x.type === 'U'); if (!c) return; o.c = c.i; o.own = pi; o.ctl = pi; o.exh = false; if (where === 'base') o.zone = 'base'; else { o.zone = 'bf'; o.bf = where; G.bfs[where].ctrl = pi; } };
    if (/[?&]sand\b/.test(location.search)) { put('Sand Soldier', 0, 'base'); put('Sand Soldier', 0, 'base'); } else { put('Ahri', 0, 'base'); put('Yasuo', 0, 'base'); }
    put('Darius', 1, 0); put('Jinx', 1, 0); put('Garen', 1, 1);
    renderGame(); toast(/[?&]sand\b/.test(location.search) ? 'Demo: move a Sand Soldier to a battlefield to start a fight' : 'Demo: move Ahri or Yasuo to a battlefield to start a fight');
  }, 400);
}
/* ------------------------------------------------------------ boot */
function probeArt() {
  const c = RB.cards().find(x => x.img);
  if (!c) { S.artChecked = true; return; }
  const im = new Image(); let done = false;
  const fin = ok => { if (done) return; done = true; S.artOk = ok; S.artChecked = true; S.art = ok && S.artPref; if (S.view !== 'game' || ok) render(); };
  im.onload = () => fin(true); im.onerror = () => { const im2 = new Image(); im2.onload = () => fin(true); im2.onerror = () => fin(false); im2.src = RB.imgUrl(c); };
  setTimeout(() => fin(false), 6000);
  im.src = RB.imgUrl(c, 60);
}
(async () => {
  const boot = $('#boot');
  try {
    const res = await fetch('cards.json');
    if (!res.ok) throw 0;
    const reader = res.body && res.body.getReader ? res.body.getReader() : null;
    let text;
    if (reader) { const chunks = []; let got = 0; for (;;) { const { done, value } = await reader.read(); if (done) break; chunks.push(value); got += value.length; boot.textContent = `Loading the card database… ${Math.round(got / 1024)} KB`; } const all = new Uint8Array(got); let off = 0; for (const ch of chunks) { all.set(ch, off); off += ch.length; } text = new TextDecoder().decode(all); }
    else text = await res.text();
    cardsText = text; RB.loadDB(JSON.parse(text));
  } catch (e) { boot.textContent = 'Could not load the card database. Reload to try again.'; return; }
  const h = location.hash.slice(1);
  const room = (location.search.match(/[?&]room=([A-Za-z0-9]{5})/) || [])[1];
  if (room) { S.mode = 'online'; S.joinCode = room.toUpperCase(); }
  initReview(); initHints();
  S.view = ['decks', 'community', 'learn'].includes(h) ? h : 'play';
  nav(S.view);
  probeArt();
  initData();
  NET.available().then(k => { S.netKind = k; if (S.view === 'play') render(); }).catch(() => { S.netKind = false; render(); });
})();
}
