// Round 29: the match and lobby setup: grouped sections, seat rows, points to win, timer chips, make-every-bot-random, the summary line, and room rules reaching guests (spectators can be turned off).
const { JSDOM, VirtualConsole } = require('jsdom'); const fs = require('fs'); const path = require('path').resolve(__dirname, '../..') + '/';
const errs = [];
const html = fs.readFileSync(path + 'index.html', 'utf8').replace(/<script src="([\w-]+\.js)(?:\?[^"]*)?"><\/script>/g, (m, f) => `<script>${fs.readFileSync(path + f, 'utf8')}</script>`);
const hub = new Map(); let nid = 0;
function mk(name) {
  const vc = new VirtualConsole(); vc.on('jsdomError', e => errs.push(name + ': ' + (e.stack || e.message).split('\n').slice(0, 3).join(' | ')));
  const dom = new JSDOM(html, { url: 'https://rift.test/?debug#play', runScripts: 'dangerously', pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(w) { w.scrollTo = () => {}; w.HTMLCanvasElement.prototype.getContext = () => null; w.fetch = async () => ({ ok: true, body: null, text: async () => fs.readFileSync(path + 'cards.json', 'utf8'), json: async () => JSON.parse(fs.readFileSync(path + 'cards.json', 'utf8')) });
      w.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} }); w.HTMLElement.prototype.scrollIntoView = () => {}; w.Element.prototype.animate = () => ({ finished: Promise.resolve(), cancel() {}, onfinish: null }); } });
  return dom.window;
}
const wait = ms => new Promise(r => setTimeout(r, ms));
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const click = (w, sel) => { const el = w.document.querySelector(sel); if (!el) throw new Error('missing ' + sel); el.dispatchEvent(new w.MouseEvent('click', { bubbles: true })); };
function fakeNet(w, label) {
  w.RiftNet.available = async () => 'peer';
  w.RiftNet.open = async () => { const id = 'p' + (++nid) + label;
    const ep = { id, onMsg: null, onPeers: null, onStatus: null, send(m, to) { const s = JSON.stringify(m); for (const [pid, e] of hub) if (pid !== id && (!to || to === pid)) setTimeout(() => e.onMsg && e.onMsg(JSON.parse(s), id), 4); }, close() { hub.delete(id); } };
    hub.set(id, ep); return ep; };
}
(async () => {
  const W = mk('local'), H = mk('host'), A = mk('guest'), V = mk('watcher');
  for (let i = 0; i < 80 && !(W.__rift && H.__rift && A.__rift && V.__rift); i++) await wait(100);
  await wait(400);
  const R = W.__rift, S = R.S, $ = s => W.document.querySelector(s), $$ = s => [...W.document.querySelectorAll(s)];
  const change = (w, el, v) => { if (typeof v === 'boolean') el.checked = v; else el.value = v; el.dispatchEvent(new w.Event('change', { bubbles: true })); };
  S.endMin = 0; S.pickBfs = false;
  R.nav('play'); click(W, '[data-mode="bot"]'); await wait(20); S.format = 'duel'; S.pts = 'std'; S.turnSec = 90; S.bo = 1; R.render(); await wait(20);
  const heads = $$('.su-h h3').map(h => h.textContent.trim());
  ok(['Players', 'Match rules', 'Bots', 'Your preferences'].every(h => heads.includes(h)), 'vs bot setup is grouped: ' + heads.join(', '));
  ok($$('.seatrow').length === 2 && /Random/.test($$('.seatrow')[1].textContent) && /automatic/.test($$('.seatrow')[0].textContent), 'a seat row per player: your deck shows its legend and automation, the bot shows Random');
  ok(/1v1 · first to 8 · 90s turns · random battlefields/.test($('.su-sum').textContent), 'the summary line reads the rules (' + $('.su-sum').textContent.trim() + ')');
  // points to win
  click(W, '[data-act="pts"][data-v="short"]'); await wait(20);
  ok(S.pts === 'short' && /first to 6/.test($('.su-sum').textContent) && /first to 6/i.test($('.su-note').textContent), 'Short sets first to 6, in the summary and the format note');
  click(W, '[data-act="start"]'); await wait(60);
  ok(S.G && S.G.target === 6, 'the game uses the chosen points to win (' + (S.G && S.G.target) + ')');
  R.nav('play'); click(W, '[data-mode="bot"]'); await wait(20); S.format = '2v2'; R.render(); await wait(20);
  ok($('[data-act="pts"][data-v="long"]').textContent.includes('13') && /score to 9/.test($('.su-note').textContent), '2v2 counts from 11: Short is 9, Long is 13');
  S.format = 'duel'; R.render(); click(W, '[data-act="pts"][data-v="std"]'); await wait(10);
  // timer chips
  click(W, '[data-act="tsec"][data-v="0"]'); await wait(10);
  ok(S.turnSec === 0 && /no timer/.test($('.su-sum').textContent), 'the timer chips turn the timer off');
  click(W, '[data-act="tsec"][data-v="120"]'); await wait(10);
  ok(S.turnSec === 120 && /2 min turns/.test($('.su-sum').textContent), '2 min reads as 2 min turns');
  // the best of 3 switch keeps its id and shows in the summary
  change(W, $('#bo3'), true); await wait(10);
  ok(S.bo === 3 && /Best of 3/.test($('.su-sum').textContent), 'the Best of 3 switch shows in the summary');
  change(W, $('#bo3'), false); await wait(10);
  // make every bot random
  S.format = 'ffa4'; R.render(); await wait(10);
  change(W, $('#s2'), W.document.querySelector('#s2 option[value^="starter:"]').value); R.render(); await wait(10);
  ok(!!$('[data-act="botsrandom"]'), 'with a bot on a fixed deck, Make every bot random shows');
  click(W, '[data-act="botsrandom"]'); await wait(10);
  ok(['#s1', '#s2', '#s3'].every(q => $(q).value === 'random:0') && !$('[data-act="botsrandom"]'), 'it sets every bot back to Random and hides itself');
  ok($('#s0').value !== 'random:0', 'and leaves your deck alone');
  S.format = 'duel'; R.render(); await wait(10);
  // pass and play: no Bots section
  click(W, '[data-mode="hot"]'); await wait(10);
  ok(!$$('.su-h h3').some(h => h.textContent.trim() === 'Bots'), 'pass and play has no Bots section');
  click(W, '[data-mode="bot"]'); await wait(10);
  // practice keeps the standard 8 even after choosing Short
  S.pts = 'short';
  W.document.body.insertAdjacentHTML('beforeend', '<button id="prx" data-act="lrnpractice"></button>'); click(W, '#prx'); await wait(80);
  ok(S.G && S.G.target === 8, 'the guided practice game stays at 8 points (' + (S.G && S.G.target) + ')');
  S.pts = 'std';

  /* online: host, guest and spectator */
  for (const [w, l] of [[H, 'H'], [A, 'A'], [V, 'V']]) { fakeNet(w, l); Object.assign(w.__rift.S, { netKind: 'peer', mode: 'online', turnSec: 0, pickBfs: false, pts: 'std', bo: 1, format: 'duel', endMin: 0 }); }
  H.__rift.S.name = 'Hana'; A.__rift.S.name = 'Ari'; V.__rift.S.name = 'Vee';
  for (const w of [H, A, V]) { w.__rift.nav('play'); w.__rift.render(); } await wait(20);
  const hq = s => H.document.querySelector(s), aq = s => A.document.querySelector(s);
  ok(hq('.su-split') && /Create a room/.test(hq('.su-split').textContent) && hq('#jcode'), 'before a room: Host and Join side by side');
  click(H, '[data-act="host"]'); await wait(150); H.__rift.render(); await wait(10);
  ok(hq('.roomhead') && hq('#botfill') && hq('#allowspec') && hq('[data-act="pts"]'), 'the host’s lobby has the room head, and rules with empty seats and spectators');
  ok(/Share the code/.test(hq('.su-go').textContent), 'with nobody in yet, the host is told to share the code');
  A.__rift.S.joinCode = H.__rift.S.net.code; A.__rift.render(); A.document.querySelector('#jcode').value = H.__rift.S.net.code; click(A, '[data-act="join"]'); await wait(300);
  H.__rift.render(); A.__rift.render(); await wait(20);
  ok(H.document.querySelectorAll('.who-list .seatrow').length >= 2 && /Ari/.test(hq('.who-list').textContent), 'the host sees Ari in a seat row');
  const mine = [...A.document.querySelectorAll('.who-list .seatrow')].find(x => /Ari/.test(x.textContent));
  ok(mine && mine.querySelector('.tag.me'), 'Ari’s own row is tagged You');
  // the host changes the rules; the guest sees them
  click(H, '[data-act="pts"][data-v="long"]'); await wait(20); click(H, '[data-act="tsec"][data-v="60"]'); await wait(20);
  change(H, hq('#bo3'), true); await wait(20); change(H, hq('#allowspec'), false); await wait(120); A.__rift.render(); await wait(10);
  const gr = aq('.card-panel') ? aq('.card-panel').textContent : A.document.body.textContent;
  ok(/Set by the host/.test(gr) && /Best of 3/.test(gr) && /first to 10/.test(gr) && /60s turns/.test(gr) && /no spectators/.test(gr), 'the guest sees the host’s rules: best of 3, first to 10, 60s turns, no spectators');
  ok(!aq('[data-act="pts"]') && !aq('#bo3'), 'the guest can’t change the rules');
  // a spectator is turned away
  V.__rift.S.joinCode = H.__rift.S.net.code; V.__rift.render(); V.document.querySelector('#jcode').value = H.__rift.S.net.code; V.document.querySelector('#spec').checked = true; click(V, '[data-act="join"]'); await wait(300);
  ok(!H.__rift.S.net.specs.length, 'with spectators off, a spectator can’t join');
  H.__rift.render(); await wait(10); click(H, '[data-act="hoststart"]'); await wait(300);
  const HG = H.__rift.S.G, AG = A.__rift.S.G;
  ok(HG && HG.target === 10 && HG.tsec === 60 && H.__rift.S.match && AG && AG.target === 10, 'the room’s game starts with those rules on both screens');
  const bad = errs.filter(e => !/Not implemented: (HTMLCanvasElement|window\.(scrollTo|open))|AudioContext/i.test(e));
  if (bad.length) console.log(bad.slice(0, 5).join('\n'));
  console.log(fails ? fails + ' failed' : 'all setup checks passed', '· ERRORS', bad.length);
  process.exit(fails || bad.length ? 1 : 0);
})();
