const { JSDOM, VirtualConsole } = require('jsdom'); const fs = require('fs'); const path = require('path').resolve(__dirname, '../..') + '/';
const errs = [];
const html = fs.readFileSync(path + 'index.html', 'utf8').replace(/<script src="([\w-]+\.js)(?:\?[^"]*)?"><\/script>/g, (m, f) => `<script>${fs.readFileSync(path + f, 'utf8')}</script>`);
const hub = new Map(); let nid = 0;
function mk(name) {
  const vc = new VirtualConsole(); vc.on('jsdomError', e => errs.push(name + ': ' + (e.stack || e.message).split('\n').slice(0, 3).join(' | ')));
  const dom = new JSDOM(html, { url: 'https://rift.test/?debug#play', runScripts: 'dangerously', pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(w) { w.scrollTo = () => {}; w.HTMLCanvasElement.prototype.getContext = () => null; w.fetch = async () => ({ ok: true, body: null, text: async () => fs.readFileSync(path + 'cards.json', 'utf8') });
      w.matchMedia = () => ({ matches: false, addEventListener() {} }); w.HTMLElement.prototype.scrollIntoView = () => {}; w.Element.prototype.animate = () => ({ finished: Promise.resolve(), cancel() {} }); } });
  return dom.window;
}
const wait = ms => new Promise(r => setTimeout(r, ms));
function fakeNet(w, label) {
  w.RiftNet.available = async () => 'peer';
  w.RiftNet.open = async (kind, code) => {
    const id = 'p' + (++nid) + label;
    const ep = { id, onMsg: null, onPeers: null, onStatus: null,
      send(m, to) { const s = JSON.stringify(m); for (const [pid, e] of hub) if (pid !== id && (!to || to === pid)) setTimeout(() => e.onMsg && e.onMsg(JSON.parse(s), id), 5); },
      close() { hub.delete(id); for (const e of hub.values()) e.onPeers && e.onPeers({ left: [id], joined: [] }); } };
    hub.set(id, ep); return ep;
  };
}
// Dec 31: "Stack opponents" setting for laptops: one opponent board at a time, a button for each, and a board that needs you comes forward
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
(async () => {
  const W = mk('local');
  for (let i = 0; i < 80 && !W.__rift; i++) await wait(100);
  await wait(400);
  const R = W.__rift, RB = W.RB, L = RB.cards().filter(c => c.type === 'L'), doc = W.document;
  const change = el => el.dispatchEvent(new W.Event('change', { bubbles: true }));
  R.S.pickBfs = false;
  async function game(n) {
    R.startGame(Array.from({ length: n }, (x, i) => RB.buildStarter(L[i].i, i + 1)), ['You', 'Bot 1', 'Bot 2', 'Bot 3'].slice(0, n), [false, ...Array(n - 1).fill(true)], n === 2 ? 'duel' : 'ffa');
    const G = R.S.G; for (let k = 0; k < 60 && G.pend; k++) { const P = G.pend; RB.act(G, P.pi, P.kind === 'mull' ? { t: 'answer', uids: [] } : RB.botAction(G, P.pi) || { t: 'answer', auto: true }); }
    G.bots = G.bots.map(() => false); R.S.cover = false; R.S.rollUntil = 0; R.renderGame(); await wait(30); return G;
  }
  const shown = () => [...doc.querySelectorAll('#app .opps > .side[data-opponent-selected="true"]')].map(e => +e.dataset.opponentSeat);
  // off by default: every opponent board shows as before
  { const G = await game(3);
    ok(!R.S.oppStack && !doc.querySelector('#app .opps.stack') && !doc.querySelector('.opp-tabs') && doc.querySelectorAll('#app .opps > .side').length === 2, 'off by default: both opponent boards show, no tabs'); }
  // turn it on in Settings: remembered on this device
  { doc.querySelector('[data-act="matchmenu"]').click(); await wait(20); doc.querySelector('.match-menu [data-act="settings"]').click(); await wait(20); doc.querySelector('#tab-board').click(); await wait(5); const cb = doc.querySelector('#oppstackpref'); ok(!!cb && !cb.checked, 'Settings has a Stack opponents switch, off');
    cb.checked = true; change(cb); await wait(20); const cl = doc.querySelector('#sheet [data-act="close"]'); if (cl) cl.click(); await wait(20);
    ok(R.S.oppStack === true && W.localStorage.getItem('rift.oppstack') === 'true', 'turning it on is saved on this device (' + W.localStorage.getItem('rift.oppstack') + ')'); }
  for (const n of [3, 4]) {
    const G = await game(n), me = 0, opps = [1, 2, 3].slice(0, n - 1);
    const tabs = [...doc.querySelectorAll('#app .opp-tab')];
    ok(doc.querySelector('#app .opps.stack') && tabs.length === n - 1 && shown().length === 1, `${n} players: one board shows, with a button for each of the ${n - 1} opponents`);
    ok(tabs.filter(b => b.getAttribute('aria-pressed') === 'true').length === 1 && tabs.every(b => /Show .+’s board/.test(b.getAttribute('aria-label'))), 'buttons say whose board they show, and which one is showing');
    const target = tabs.find(b => b.getAttribute('aria-pressed') === 'false'); target.focus(); target.click(); await wait(20);
    ok(shown()[0] === +target.dataset.v && doc.activeElement && doc.activeElement.dataset.v === target.dataset.v, 'clicking a button shows that board and keeps keyboard focus on it');
    doc.querySelector('[data-act="cycleopponent"]').click(); await wait(20);
    ok(shown()[0] === opps[(opps.indexOf(+target.dataset.v) + 1) % opps.length], 'Next player still steps through them');
    // a choice on a hidden board brings it forward and marks its button
    const hidden = opps.find(q => q !== shown()[0]);
    const u = Object.values(G.O).find(o => o.own === hidden && o.zone === 'deck' && RB.card(o.c).type === 'U'); u.zone = 'base'; u.ctl = hidden;
    G.pend = { pi: 0, kind: 'target', n: 1, cands: [u.uid], label: 'Choose a unit' }; G.prio = null; R.renderGame(); await wait(20);
    ok(shown()[0] === hidden && doc.querySelector(`#app .opp-tab.needs[data-v="${hidden}"]`) && /Choose here/.test(doc.querySelector(`#app .opp-tab[data-v="${hidden}"]`).textContent), 'when you must choose on a hidden board, it comes forward and its button says Choose here');
    const other = opps.find(q => q !== hidden); doc.querySelector(`#app .opp-tab[data-v="${other}"]`).click(); await wait(20);
    ok(shown()[0] === other, 'you can still look at another board while that choice waits (it does not snap back)');
    G.pend = null; u.zone = 'deck'; R.renderGame();
    const css = fs.readFileSync(path + 'arena-preview.css', 'utf8'); // jsdom doesn't load the linked sheet, so check its rule
    ok(doc.querySelector('#app .opps.stack > .side[data-opponent-selected="true"]') && /\.opps\.stack > \.side\[data-opponent-selected="true"\][^}]*--cw: calc\(var\(--cw0\) \* \.8\)/.test(css) && /\.opps\.stack > \.side\[data-opponent-selected="false"\] \{ display: none; \}/.test(css), 'the board that shows gets larger cards and the others are hidden, on any screen size');
  }
  { await game(2); ok(!doc.querySelector('.opp-tabs') && !doc.querySelector('#app .opps'), 'with one opponent there is nothing to stack'); }
  // turning it back off restores every board
  { R.S.oppStack = false; await game(3); ok(!doc.querySelector('#app .opps.stack') && doc.querySelectorAll('#app .opps > .side').length === 2, 'off again: both boards show'); }
  console.log((fails ? fails + ' failed' : 'all passed') + ' · ERRORS ' + errs.length); errs.slice(0, 5).forEach(e => console.log(e));
  process.exit(fails || errs.length ? 1 : 0);
})();
