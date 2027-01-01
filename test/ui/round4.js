// Round 4: animations and their toggle, leave confirmation, end screen, community decks, room code chip, rejoin and host resume.
const { JSDOM, VirtualConsole } = require('jsdom'); const fs = require('fs'); const path = require('path').resolve(__dirname, '../..') + '/';
const errs = [];
const html = fs.readFileSync(path + 'index.html', 'utf8').replace(/<script src="([\w-]+\.js)(?:\?[^"]*)?"><\/script>/g, (m, f) => `<script>${fs.readFileSync(path + f, 'utf8')}</script>`);
const hub = new Map(); let nid = 0;
function mk(name, seed) {
  const vc = new VirtualConsole(); vc.on('jsdomError', e => errs.push(name + ': ' + (e.stack || e.message).split('\n').slice(0, 3).join(' | ')));
  const dom = new JSDOM(html, { url: 'https://rift.test/?debug#play', runScripts: 'dangerously', pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(w) { w.scrollTo = () => {}; w.HTMLCanvasElement.prototype.getContext = () => null; w.fetch = async (u) => String(u).includes('/api/decks') ? ({ ok: false, status: 503, json: async () => ({ error: 'Community board is not configured.' }) }) : ({ ok: true, body: null, text: async () => fs.readFileSync(path + 'cards.json', 'utf8') });
      if (seed) for (const [k, v] of Object.entries(seed)) w.localStorage.setItem(k, v);
      w.__anims = 0; w.matchMedia = () => ({ matches: false, addEventListener() {} }); w.HTMLElement.prototype.scrollIntoView = () => {};
      w.Element.prototype.animate = function () { w.__anims++; const a = { finished: Promise.resolve(), cancel() {}, onfinish: null }; return a; }; } });
  return dom.window;
}
const wait = ms => new Promise(r => setTimeout(r, ms));
function fakeNet(w, label) {
  w.RiftNet.available = async () => 'peer';
  w.RiftNet.open = async () => {
    const id = 'p' + (++nid) + label;
    const ep = { id, onMsg: null, onPeers: null, onStatus: null,
      send(m, to) { const s = JSON.stringify(m); for (const [pid, e] of hub) if (pid !== id && (!to || to === pid)) setTimeout(() => e.onMsg && e.onMsg(JSON.parse(s), id), 5); },
      close() { hub.delete(id); for (const e of hub.values()) e.onPeers && e.onPeers({ left: [id], joined: [] }); } };
    hub.set(id, ep); w.__ep = ep; return ep;
  };
}
(async () => {
  let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
  const click = (w, sel) => { const el = typeof sel === 'string' ? w.document.querySelector(sel) : sel; if (!el) throw new Error('missing ' + sel); el.dispatchEvent(new w.MouseEvent('click', { bubbles: true })); };
  const L = mk('local');
  for (let i = 0; i < 80 && !L.__rift; i++) await wait(100);
  await wait(500);
  const R = L.__rift, S = R.S, RB = L.RB;
  click(L, '.setlink [data-act="settings"]'); await wait(20); click(L, '#tab-cards'); await wait(5);
  ok(!!L.document.querySelector('#sheetPn #animpref') && L.document.querySelector('#animpref').checked, 'Animations toggle is in Settings, on by default');
  click(L, '#sheetPn [data-act="close"]'); await wait(10);
  // ---- animations
  S.mode = 'hot'; S.pickBfs = false; S.turnSec = 0;
  const ls = RB.cards().filter(c => c.type === 'L');
  R.startGame([RB.buildStarter(ls[0].i, 5), RB.buildStarter(ls[1].i, 9)], ['You', 'Bo'], [false, false], 'duel');
  S.lastDecks = { decks: [RB.buildStarter(ls[0].i, 5), RB.buildStarter(ls[1].i, 9)], names: ['You', 'Bo'], bots: [false, false], format: 'duel' };
  let G = S.G;
  for (let k = 0; k < 40 && G.phase !== 'main'; k++) { const P = G.pend; if (P) { const x = RB.botAction(G, P.pi); if (x) R.doAct(x); } else if (S.cover) S.cover = false; await wait(20); G = S.G; }
  S.cover = false; R.renderGame(); await wait(50);
  const me = G.turn; S.me = me;
  L.document.querySelectorAll('.burst,.ring').forEach(x => x.remove()); L.__anims = 0;
  R.doAct({ t: 'manual', op: 'xp', n: 2 }); S.cover = false; R.renderGame(); await wait(30);
  const bursts = [...L.document.querySelectorAll('.burst')].map(b => b.textContent);
  ok(L.__anims > 0 && bursts.some(b => /\+2 XP/.test(b)), 'gaining XP animates with a +2 XP burst (' + bursts.join(',') + ')');
  // play a unit from hand: lift-and-land plus a ring
  G = S.G; const p = G.P[me];
  const playable = RB.legalActions ? null : null;
  L.document.querySelectorAll('.burst,.ring').forEach(x => x.remove()); L.__anims = 0;
  R.doAct({ t: 'manual', op: 'point', n: 1 }); S.cover = false; R.renderGame(); await wait(30);
  ok(L.__anims > 0, 'scoring a point animates (' + L.__anims + ' animations)');
  // turn animations off
  click(L, '.bar [data-act="matchmenu"]'); await wait(10); click(L, '.match-menu [data-act="settings"]'); await wait(30); click(L, '#tab-cards'); await wait(5);
  const tg = L.document.querySelector('#animpref'); ok(!!tg, 'the Animations toggle is in the in-game Settings too');
  tg.checked = false; tg.dispatchEvent(new L.Event('change', { bubbles: true })); R.renderGame();
  ok(S.anim === false && L.localStorage.getItem('rift.anim') === 'false', 'turning it off is saved');
  L.document.querySelectorAll('.burst,.ring,.ghost').forEach(x => x.remove()); L.__anims = 0;
  R.doAct({ t: 'manual', op: 'xp', n: 1 }); R.doAct({ t: 'manual', op: 'point', n: 1 }); S.cover = false; R.renderGame(); await wait(30);
  ok(L.__anims === 0 && !L.document.querySelector('.burst,.ring,.ghost'), 'with animations off the same actions are instant (' + L.__anims + ' animations)');
  S.anim = true;
  // ---- leave confirmation
  S.cover = false; R.renderGame(); click(L, '.bar [data-act=\"matchmenu\"]'); await wait(20); click(L, '#sheetPn [data-act=\"leave\"]'); await wait(30);
  const sh = L.document.querySelector('#sheetPn');
  ok(/Leave this match\?/.test(sh.textContent) && /Choose Resume on the Play screen/.test(sh.textContent), 'Leave asks first and says the game can be resumed');
  click(L, '#sheetPn [data-act="close"]'); await wait(20);
  ok(S.view === 'game' && S.G, 'Stay keeps the match going');
  // ---- end screen
  S.G.win = me; S.G.phase = 'over'; R.renderGame(); await wait(30);
  ok(!L.document.querySelector('.endcard'), 'the end screen holds back while the last play finishes');
  for (let k = 0; k < 60 && !L.document.querySelector('.endcard'); k++) await wait(100);
  const ec = L.document.querySelector('.endcard');
  ok(ec && ec.querySelectorAll('.erow').length === 2 && ec.querySelector('.erow.w') && ec.querySelector('[data-act="rematch"]') && ec.querySelector('[data-act="leave"]') && /Back to menu/.test(ec.textContent), 'end screen shows the winner, both scores and Rematch / Back to menu');
  S.match = { bo: 3, wins: [1, 0], game: 1 }; R.renderGame(); await wait(20);
  const ec2 = L.document.querySelector('.endcard');
  ok(ec2 && /Best of 3/.test(ec2.textContent) && ec2.querySelector('[data-act="nextgame"]') && /Game 1 of 3/.test(ec2.textContent), 'best of 3 shows the series and Next game');
  S.match = null;
  if (S.lastDecks) {
    R.renderGame(); await wait(20); const oldGid = S.G.gid; L.document.querySelectorAll('.burst,.ring,.ghost').forEach(x => x.remove());
    click(L, '.endcard [data-act="rematch"]'); await wait(40);
    ok(S.G && S.G.gid !== oldGid && !L.document.querySelector('.ghost'), 'Rematch starts a fresh game with no cards from the old board flying around');
    S.G.win = me; S.G.phase = 'over'; R.renderGame(); await wait(20);
  }
  click(L, '.endcard [data-act="leave"], .bar [data-act="leave"]'); await wait(30);
  ok(S.view === 'play', 'Back to menu leaves a finished game without asking');
  // ---- community decks
  R.nav('community'); await wait(50);
  const cv = L.document.querySelector('#app');
  ok(/Sharing isn’t switched on/.test(cv.textContent) && cv.querySelectorAll('.deckrow').length > 5, 'community tab explains sharing is off and lists starter decks (' + cv.querySelectorAll('.deckrow').length + ')');
  ok(cv.querySelector('[data-act="commshare"]').disabled, 'Share a deck is disabled until storage is connected');
  const q = L.document.querySelector('#cq'); q.value = ls[2].name.split(',')[0]; q.dispatchEvent(new L.Event('input', { bubbles: true })); await wait(20);
  ok(L.document.querySelectorAll('#app .deckrow').length >= 1 && L.document.querySelectorAll('#app .deckrow').length < 6, 'search narrows the list');
  click(L, '#app [data-act="starter-view"]'); await wait(30);
  ok(L.document.querySelectorAll('#sheetPn .dlist li').length > 5 && /Legend/.test(L.document.querySelector('#sheetPn').textContent), 'View list opens the full decklist');
  const n0 = S.mine.length; click(L, '#sheetPn [data-act="starter-save"]'); await wait(30);
  ok(S.mine.length === n0 + 1, 'Save copies it to my decks');
  S.commState = 'ok'; S.comm = [Object.assign({}, S.mine[0], { id: 'x1', author: 'Mo', notes: 'Fast aggro' })]; R.render(); await wait(20);
  ok(/Shared by players/.test(L.document.querySelector('#app').textContent) && /Fast aggro/.test(L.document.querySelector('#app').textContent), 'shared decks show with author notes when the board is up');
  click(L, '[data-act="commshare"]'); await wait(20);
  ok(!!L.document.querySelector('#shdeck') && !!L.document.querySelector('#shnotes'), 'Share a deck lets you pick a deck and add a note');
  // ---- online: room code, guest rejoin, host resume
  const H = mk('host'), A = mk('guestA');
  for (let i = 0; i < 80 && !(H.__rift && A.__rift); i++) await wait(100);
  await wait(400);
  for (const [w, l] of [[H, 'H'], [A, 'A']]) { fakeNet(w, l); w.__rift.S.netKind = 'peer'; w.__rift.S.mode = 'online'; w.__rift.S.turnSec = 0; w.__rift.S.pickBfs = false; }
  H.__rift.S.name = 'Hana'; A.__rift.S.name = 'Ari';
  H.__rift.render(); click(H, '[data-act="host"]'); await wait(100); click(H, '[data-fmt="duel"]');
  const code = H.__rift.S.net.code; A.__rift.S.joinCode = code; A.__rift.render(); click(A, '[data-act="join"]'); await wait(200);
  click(H, '[data-act="hoststart"]'); await wait(300);
  G = H.__rift.S.G;
  for (let k = 0; k < 40 && G.phase !== 'main'; k++) { const P = G.pend; if (P) { const w = P.pi === 0 ? H : A; const x = RB.botAction(G, P.pi); if (x) w.__rift.doAct(x); } await wait(40); G = H.__rift.S.G; }
  A.__rift.renderGame();
  const chip = A.document.querySelector('.codechip');
  ok(chip && chip.textContent.includes(code) && chip.dataset.act === 'copycode', 'the room code shows in the game bar and copies on tap (' + (chip && chip.textContent.trim()) + ')');
  const hand0 = H.__rift.S.G.P[1].hand.slice().sort().join(',');
  click(A, '.bar [data-act=\"matchmenu\"]'); await wait(20); click(A, '#sheetPn [data-act=\"leave\"]'); await wait(20);
  ok(/Rejoin room/.test(A.document.querySelector('#sheetPn').textContent) && A.document.querySelector('#sheetPn').textContent.includes(code), 'a guest leaving is told they can rejoin with the code');
  click(A, '#sheetPn [data-act="leave"][data-confirm="1"]'); await wait(80);
  const g0 = H.__rift.S.net.guests[0];
  ok(A.__rift.S.view === 'play' && !A.__rift.S.net && g0.away, 'guest left, host shows their seat as away');
  A.__rift.S.mode = 'online'; A.__rift.render(); await wait(20);
  ok(!!A.document.querySelector('#open-matches [data-act="rejoin"]'), 'the Play screen offers Rejoin room');
  click(A, '[data-act="rejoin"]'); await wait(300);
  ok(A.__rift.S.view === 'game' && A.__rift.S.net.seat === 1 && !H.__rift.S.net.guests[0].away && A.__rift.S.G.P[1].hand.slice().sort().join(',') === hand0, 'rejoining gives back the same seat and hand');
  // host page reload: a new window with the saved room resumes hosting, the guest follows
  const saved = H.localStorage.getItem('rift.hostroom');
  ok(!!saved && JSON.parse(saved).code === code, 'the host’s room is saved as the game goes');
  const turnBefore = H.__rift.S.G.tn;
  H.__ep.close(); H.__rift.S.net.ep = null; clearInterval(H.__rift.S.net.resync); H.__rift.S.net = null; H.__rift.S.G = null; await wait(80);
  const H2 = mk('host2', { 'rift.hostroom': saved, 'rift.mode': '"online"' });
  for (let i = 0; i < 80 && !H2.__rift; i++) await wait(100);
  await wait(400); fakeNet(H2, 'H2'); H2.__rift.S.netKind = 'peer'; H2.__rift.S.mode = 'online'; H2.__rift.render(); await wait(20);
  ok(!!H2.document.querySelector('[data-act="resumehost"]'), 'after a reload the host is offered Resume hosting');
  click(H2, '[data-act="resumehost"]'); await wait(600);
  ok(H2.__rift.S.view === 'game' && H2.__rift.S.G.tn === turnBefore && !H2.__rift.S.net.guests[0].away && A.__rift.S.net.hostPeer === H2.__ep.id && A.__rift.S.G.P[1].hand.slice().sort().join(',') === hand0, 'the resumed room calls the guest back to the same seat and hand');
  A.__rift.renderGame(); H2.__rift.renderGame();
  console.log(errs.length ? errs.join('\n') : ''); console.log((fails ? fails + ' failed' : 'all passed') + ' · ERRORS ' + errs.length);
  process.exit(fails || errs.length ? 1 : 0);
})().catch(e => { console.log('CRASH', e.stack); process.exit(1); });
