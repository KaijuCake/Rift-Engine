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
(async () => {
  const H = mk('host'), A = mk('guestA'), B = mk('guestB'), V = mk('spec');
  for (let i = 0; i < 80 && !(H.__rift && A.__rift && B.__rift && V.__rift); i++) await wait(100);
  await wait(400);
  for (const [w, l] of [[H, 'H'], [A, 'A'], [B, 'B'], [V, 'V']]) { fakeNet(w, l); w.__rift.S.netKind = 'peer'; w.__rift.S.mode = 'online'; }
  const click = (w, sel) => { const el = w.document.querySelector(sel); if (!el) throw new Error('missing ' + sel); el.dispatchEvent(new w.MouseEvent('click', { bubbles: true })); };
  H.__rift.S.name = 'Hana'; A.__rift.S.name = 'Ari'; B.__rift.S.name = 'Bo'; V.__rift.S.name = 'Vee';
  H.__rift.render(); click(H, '[data-act="host"]'); await wait(100);
  click(H, '[data-fmt="ffa4"]');
  const code = H.__rift.S.net.code;
  for (const w of [A, B]) { w.__rift.S.joinCode = code; w.__rift.render(); click(w, '[data-act="join"]'); await wait(150); }
  V.__rift.S.joinCode = code; V.__rift.render(); V.document.querySelector('#spec').checked = true; click(V, '[data-act="join"]'); await wait(150);
  H.__rift.render();
  console.log('host seats line:', H.document.querySelector('.who-list').textContent.replace(/\s+/g, ' ').trim());
  console.log('guest A sees:', A.document.querySelector('.who-list') && A.document.querySelector('.who-list').textContent.replace(/\s+/g, ' ').trim());
  click(H, '[data-act="hoststart"]'); await wait(300);
  const G = H.__rift.S.G;
  console.log('game n', G.P.length, 'names', G.names.join(','), 'bots', G.bots.join(','));
  console.log('A seat', A.__rift.S.net.seat, 'B seat', B.__rift.S.net.seat, 'A view', A.__rift.S.view, 'spec view', V.__rift.S.view);
  // hidden info: guest A must not see B's hand
  const ga = A.__rift.S.G, hid = A.RB.hiddenIdx();
  const leak = Object.values(ga.O).some(o => o.zone === 'hand' && o.own !== 1 && o.c !== hid);
  console.log('A sees others hands?', leak, '| spec sees hands?', Object.values(V.__rift.S.G.O).some(o => o.zone === 'hand' && o.c !== V.RB.hiddenIdx()));
  // play: let every human seat autopilot so the game runs through the network
  const seats = { 0: H, 1: A, 2: B };
  for (let step = 0; step < 3000 && G.win === null && G.tn < 8; step++) {
    const a = H.RB.actor(G);
    if (a >= 0 && !G.bots[a] && seats[a]) {
      const w = seats[a], view = w.__rift.S.G;
      const act = H.RB.botAction(G, a); // decide with full info on host, send through the guest's own client
      if (act) w.__rift.doAct(act);
    }
    await wait(12);
  }
  console.log('after network play: turn', G.tn, 'win', G.win, 'scores', G.P.map(p => p.pts).join('/'), '| A last seq', A.__rift.S.net.lastSeq);
  // disconnect and rejoin
  const before = H.__rift.S.net.guests.map(g => g.name + (g.away ? '(away)' : '')).join(',');
  A.__rift.S.net.ep.close(); await wait(50);
  const mid = H.__rift.S.net.guests.map(g => g.name + (g.away ? '(away)' : '')).join(',');
  A.__rift.S.net = null; A.__rift.S.G = null; A.__rift.S.joinCode = code; A.__rift.nav('play'); click(A, '[data-act="join"]'); await wait(250);
  const after = H.__rift.S.net.guests.map(g => g.name + (g.away ? '(away)' : '')).join(',');
  console.log('rejoin:', before, '->', mid, '->', after, '| A seat', A.__rift.S.net.seat, 'A has game', !!A.__rift.S.G);
  console.log('ERRORS', errs.length); errs.slice(0, 8).forEach(e => console.log(e));
  process.exit(0);
})();
