// Bots play a random deck by default: the seat menus, a fresh roll each game, best of 3 keeping it, Bot vs bot, pass-and-play and online bot fill.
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
  const W = mk('local'), H = mk('host'), A = mk('guest');
  for (let i = 0; i < 80 && !(W.__rift && H.__rift && A.__rift); i++) await wait(100);
  await wait(400);
  const R = W.__rift, S = R.S, $ = s => W.document.querySelector(s);
  S.endMin = 0; S.pickBfs = false;
  const legendOf = (G, i) => G.P[i].legend != null && W.RB.card(G.O[G.P[i].legend].c).name;
  const mode = async m => { click(W, `[data-mode="${m}"]`); await wait(30); };
  R.nav('play'); await mode('bot'); S.format = 'duel'; R.render(); await wait(20);
  ok($('#s1') && $('#s1').value === 'random:0', 'vs bot: the bot’s deck menu defaults to Random deck');
  ok($('#s1 option[value="random:0"]') && /Random deck/.test($('#s1 option[value="random:0"]').textContent), 'the menu lists Random deck');
  ok($('#s0') && $('#s0').value !== 'random:0', 'your own deck is not random by default');
  const seen = new Set();
  for (let k = 0; k < 6; k++) { R.nav('play'); await mode('bot'); click(W, '[data-act="start"]'); await wait(60); const G = S.G; seen.add(legendOf(G, 1)); if (!k) ok(G.P[1].legend != null && G.bots[1] && /\(random\)/.test(S.lastDecks.decks[1].name), 'starting gives the bot a random legend’s deck (' + legendOf(G, 1) + ')'); }
  ok(seen.size >= 2, 'six games gave the bot ' + seen.size + ' different legends: ' + [...seen].join(', '));
  // a pick still sticks
  R.nav('play'); await mode('bot'); const opt = W.document.querySelector('#s1 option[value^="starter:"]'); const sel = $('#s1'); sel.value = opt.value; sel.dispatchEvent(new W.Event('change', { bubbles: true })); await wait(20);
  click(W, '[data-act="start"]'); await wait(60);
  ok(S.G.P[1].legend != null && S.lastDecks.decks[1].legend === +opt.value.split(':')[1], 'picking a deck for the bot still uses that deck');
  S.seat[1] = { src: 'random', id: 0 };
  // rematch rolls again; a best of 3 keeps the bot's deck between games
  R.nav('play'); await mode('bot'); S.bo = 1; click(W, '[data-act="start"]'); await wait(60);
  let rolls = new Set([S.lastDecks.decks[1].legend]);
  for (let k = 0; k < 5; k++) { S.G.win = 0; S.G.phase = 'over'; W.document.body.insertAdjacentHTML('beforeend', '<button id="rm" data-act="rematch"></button>'); click(W, '#rm'); W.document.querySelector('#rm') && W.document.querySelector('#rm').remove(); await wait(50); rolls.add(S.lastDecks.decks[1].legend); }
  ok(rolls.size >= 2, 'a rematch rolls a new random deck for the bot (' + rolls.size + ' legends over 6 games)');
  R.nav('play'); await mode('bot'); S.bo = 3; click(W, '[data-act="start"]'); await wait(60);
  const g1 = S.lastDecks.decks[1].legend; S.G.win = 1; S.G.phase = 'over'; S.match.wins[1]++; S.G.matchCounted = true;
  W.document.body.insertAdjacentHTML('beforeend', '<button id="ng" data-act="nextgame"></button>'); click(W, '#ng'); W.document.querySelector('#ng').remove(); await wait(60);
  ok(S.match && S.match.game === 2 && legendOf(S.G, 1) === W.RB.card(g1).name, 'best of 3: the bot keeps its random deck for game 2');
  S.bo = 1;
  // Bot vs bot: both seats random, your deck left alone
  const mine0 = JSON.stringify(S.seat[0]);
  R.nav('play'); await mode('watch'); R.render(); await wait(20);
  ok($('#s0').value === 'random:0' && $('#s1').value === 'random:0', 'Bot vs bot: both bot decks default to Random deck');
  click(W, '[data-act="start"]'); await wait(60);
  ok(S.G.bots.every(Boolean) && /\(random\)/.test(S.lastDecks.decks[0].name) && /\(random\)/.test(S.lastDecks.decks[1].name), 'Bot vs bot starts with two random decks');
  R.nav('play'); await mode('bot'); R.render(); await wait(20);
  ok(JSON.stringify(S.seat[0]) === mine0, 'your own deck choice is unchanged after Bot vs bot');
  // pass and play: people, so no random default
  await mode('hot'); R.render(); await wait(20);
  ok($('#s1') && $('#s1').value.startsWith('starter:'), 'pass-and-play seats still default to a starter deck (they’re people)');
  ok(!!$('#s1 option[value="random:0"]'), 'but Random deck is there to pick');
  // 4 players vs bots: every bot random
  await mode('bot'); S.format = 'ffa4'; R.render(); await wait(20);
  ok(['#s1', '#s2', '#s3'].every(q => $(q) && $(q).value === 'random:0'), '4-player free-for-all: all three bots default to Random deck');
  S.format = 'duel';
  // online: a bot filling an empty seat plays a random deck
  for (const [w, l] of [[H, 'H'], [A, 'A']]) { fakeNet(w, l); Object.assign(w.__rift.S, { netKind: 'peer', mode: 'online', turnSec: 0, pickBfs: false }); }
  H.__rift.S.name = 'Hana'; A.__rift.S.name = 'Ari'; H.__rift.nav('play'); A.__rift.nav('play'); await wait(20);
  H.__rift.render(); click(H, '[data-act="host"]'); await wait(100); click(H, '[data-fmt="ffa3"]'); await wait(20);
  A.__rift.S.joinCode = H.__rift.S.net.code; A.__rift.render(); click(A, '[data-act="join"]'); await wait(200);
  click(H, '[data-act="hoststart"]'); await wait(250);
  const L = H.__rift.S.net.lineup;
  ok(L && L.bots[2] && /\(random\)/.test(L.decks[2].name) && H.__rift.S.G.P[2].legend != null, 'online: the bot in the empty seat plays a random deck (' + (L && L.decks[2].name) + ')');
  const bad = errs.filter(e => !/Not implemented: (HTMLCanvasElement|window\.(scrollTo|open))|AudioContext/i.test(e));
  if (bad.length) console.log(bad.slice(0, 5).join('\n'));
  console.log(fails ? fails + ' failed' : 'all passed', '· ERRORS', bad.length);
  process.exit(fails || bad.length ? 1 : 0);
})();
