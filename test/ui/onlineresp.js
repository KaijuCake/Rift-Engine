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
// Dec 31: in an online room, the guest is told whether they can respond, and the host can't tell the difference
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
(async () => {
  const H = mk('host'), A = mk('guest');
  for (let i = 0; i < 80 && !(H.__rift && A.__rift); i++) await wait(100);
  await wait(400);
  for (const [w, l] of [[H, 'H'], [A, 'A']]) { fakeNet(w, l); w.__rift.S.netKind = 'peer'; w.__rift.S.mode = 'online'; w.__rift.S.pickBfs = false; }
  const click = (w, sel) => { const el = w.document.querySelector(sel); if (!el) throw new Error('missing ' + sel); el.dispatchEvent(new w.MouseEvent('click', { bubbles: true })); };
  H.__rift.S.name = 'Hana'; A.__rift.S.name = 'Ari';
  H.__rift.render(); click(H, '[data-act="host"]'); await wait(100);
  const code = H.__rift.S.net.code;
  A.__rift.S.joinCode = code; A.__rift.render(); click(A, '[data-act="join"]'); await wait(200);
  H.__rift.render(); click(H, '[data-act="hoststart"]'); await wait(300);
  const RB = H.RB, G = H.__rift.S.G, gs = A.__rift.S.net.seat;
  for (let k = 0; k < 20 && G.pend; k++) { const P = G.pend; if (P.pi === 0) H.__rift.doAct(P.kind === 'mull' ? { t: 'answer', uids: [] } : RB.botAction(G, 0)); else A.__rift.doAct(P.kind === 'mull' ? { t: 'answer', uids: [] } : RB.botAction(G, P.pi)); await wait(60); }
  ok(G.P.length === 2 && gs === 1 && !G.pend && G.autoHold === 'all', 'a two-player room is running (guest seat ' + gs + ', pend ' + (G.pend && G.pend.kind) + ', hold ' + G.autoHold + ')');
  const byName = n => RB.cards().findIndex(c => c.name === n), runeOf = d => RB.cards().findIndex(c => c.type === 'R' && c.dom[0] === d);
  const give = (pi, name, zone) => { const p = G.P[pi], u = p.deck.pop(), o = G.O[u]; o.c = byName(name); o.zone = zone || 'hand'; o.own = pi; o.ctl = pi; o.exh = false; if (o.zone === 'hand') p.hand.push(u); return o; };
  const runes = (pi, d, n) => { G.P[pi].runes = Array(n).fill(0).map(() => ({ c: runeOf(d), exh: false })); };
  const bar = w => (w.document.querySelector('#app .bar') || {}).textContent || '';
  async function round(withReaction) {
    G.turn = 0; G.chain = []; G.prio = null; G.sd = null;
    G.P[1].hand.forEach(u => { G.O[u].zone = 'deck'; G.P[1].deck.unshift(u); }); G.P[1].hand = [];
    const ray = give(0, 'Hextech Ray'); runes(0, RB.card(ray.c).dom[0], 4);
    const e = give(1, 'Clockwork Keeper', 'base'); e.zone = 'bf'; e.bf = 0;
    if (withReaction) { const ce = give(1, 'Combat Experience'); runes(1, RB.card(ce.c).dom[0], 3); } else runes(1, 'Fury', 0);
    H.__rift.afterChange(); await wait(80);
    H.__rift.doAct(Object.assign({ t: 'play', uid: ray.uid }, RB.playOptions(G, 0, ray.uid).find(x => !x.hide) || {})); await wait(30);
    if (G.pend && G.pend.kind === 'target') H.__rift.doAct({ t: 'answer', uids: [e.uid] });
    await wait(150); A.__rift.renderGame(); H.__rift.renderGame();
    return { guest: bar(A), host: bar(H), chain: G.chain.length, e };
  }
  { const r = await round(true);
    ok(/Hana played Hextech Ray\. You can respond/.test(r.guest) && A.document.querySelector('#app .hand .cd.can'), 'the guest is told at once they can respond, with their Reaction lit up (' + r.guest.slice(0, 90) + ')');
    ok(/Ari is responding/.test(r.host), 'the host sees only that the guest is responding (' + r.host.slice(0, 60) + ')');
    A.__rift.doAct({ t: 'pass' }); await wait(200); }
  { const r = await round(false);
    ok(/You can’t respond/.test(r.guest) && r.chain === 1, 'with nothing to play, the guest is told they can’t respond, and it waits (' + r.guest.slice(0, 90) + ')');
    ok(/Ari is responding/.test(r.host), 'the host sees the same “responding” as before, so it can’t tell (' + r.host.slice(0, 60) + ')');
    ok(A.__rift.S.G.noResp === 1 && H.RB.redact(G, 0).noResp === null, 'the state sent to the guest says it was theirs; a view for the host’s seat says nothing');
    await wait(1700);
    ok(!G.chain.length && r.e.zone === 'trash', 'a moment later the guest passes by itself and Hextech Ray resolves (chain ' + G.chain.length + ')'); }
  console.log((fails ? fails + ' failed' : 'all passed') + ' · ERRORS ' + errs.length); errs.slice(0, 5).forEach(e => console.log(e));
  process.exit(fails || errs.length ? 1 : 0);
})();
