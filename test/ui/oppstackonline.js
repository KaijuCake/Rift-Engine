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
// Dec 31: Stack opponents in a 3-player online room, on a guest's laptop
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
(async () => {
  const H = mk('host'), A = mk('guestA'), B = mk('guestB');
  for (let i = 0; i < 80 && !(H.__rift && A.__rift && B.__rift); i++) await wait(100);
  await wait(400);
  for (const [w, l] of [[H, 'H'], [A, 'A'], [B, 'B']]) { fakeNet(w, l); w.__rift.S.netKind = 'peer'; w.__rift.S.mode = 'online'; w.__rift.S.pickBfs = false; }
  const click = (w, sel) => { const el = w.document.querySelector(sel); if (!el) throw new Error('missing ' + sel); el.dispatchEvent(new w.MouseEvent('click', { bubbles: true })); };
  H.__rift.S.name = 'Hana'; A.__rift.S.name = 'Ari'; B.__rift.S.name = 'Bo';
  H.__rift.render(); click(H, '[data-act="host"]'); await wait(100); click(H, '[data-fmt="ffa3"]'); await wait(50);
  const code = H.__rift.S.net.code;
  for (const w of [A, B]) { w.__rift.S.joinCode = code; w.__rift.render(); click(w, '[data-act="join"]'); await wait(200); }
  H.__rift.render(); click(H, '[data-act="hoststart"]'); await wait(300);
  const RB = H.RB, G = H.__rift.S.G, seats = { 0: H, [A.__rift.S.net.seat]: A, [B.__rift.S.net.seat]: B };
  for (let k = 0; k < 40 && G.pend; k++) { const P = G.pend, w = seats[P.pi]; if (w) w.__rift.doAct(P.kind === 'mull' ? { t: 'answer', uids: [] } : RB.botAction(G, P.pi)); await wait(60); }
  ok(G.P.length === 3 && !G.pend, 'a 3-player room is running (pend ' + (G.pend && G.pend.kind) + ')');
  A.__rift.S.oppStack = true; A.__rift.S.cover = false; A.__rift.S.rollUntil = 0; A.__rift.renderGame(); await wait(30);
  const tabs = [...A.document.querySelectorAll('#app .opp-tab')].map(b => b.textContent);
  ok(tabs.length === 2 && tabs.some(t => /Hana/.test(t)) && tabs.some(t => /Bo/.test(t)), 'the guest sees a button for each opponent by name (' + tabs.join(' | ') + ')');
  ok(/Turn/.test(A.document.querySelector(`#app .opp-tab[data-v="${G.turn}"]`)?.textContent || '') || G.turn === A.__rift.S.net.seat, 'the button of the player whose turn it is says Turn');
  const shownA = () => [...A.document.querySelectorAll('#app .opps > .side[data-opponent-selected="true"]')].map(e => +e.dataset.opponentSeat);
  const other = [...A.document.querySelectorAll('#app .opp-tab')].map(b => +b.dataset.v).find(q => q !== shownA()[0]);
  click(A, `#app .opp-tab[data-v="${other}"]`); await wait(20);
  ok(shownA()[0] === other, 'clicking switches the board on the guest’s screen only (host still sees all: ' + H.document.querySelectorAll('#app .opps > .side').length + ')');
  ok(!H.__rift.S.oppStack && !H.document.querySelector('#app .opps.stack'), 'the setting is per device: the host is unchanged');
  console.log((fails ? fails + ' failed' : 'all passed') + ' · ERRORS ' + errs.length); errs.slice(0, 5).forEach(e => console.log(e));
  process.exit(fails || errs.length ? 1 : 0);
})();
