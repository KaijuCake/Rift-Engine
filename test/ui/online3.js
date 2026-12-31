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
  const H = mk('host'), A = mk('guestA');
  for (let i = 0; i < 80 && !(H.__rift && A.__rift); i++) await wait(100);
  await wait(400);
  for (const [w, l] of [[H, 'H'], [A, 'A']]) { fakeNet(w, l); w.__rift.S.netKind = 'peer'; w.__rift.S.mode = 'online'; w.__rift.S.turnSec = 90; w.__rift.S.pickBfs = false; }
  let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
  const click = (w, sel) => { const el = typeof sel === 'string' ? w.document.querySelector(sel) : sel; if (!el) throw new Error('missing ' + sel); el.dispatchEvent(new w.MouseEvent('click', { bubbles: true })); };
  H.__rift.S.name = 'Hana'; A.__rift.S.name = 'Ari';
  H.__rift.render(); click(H, '[data-act="host"]'); await wait(100); click(H, '[data-fmt="duel"]');
  const code = H.__rift.S.net.code; A.__rift.S.joinCode = code; A.__rift.render(); click(A, '[data-act="join"]'); await wait(200);
  click(H, '[data-act="hoststart"]'); await wait(300);
  let G = H.__rift.S.G; const RB = H.RB;
  // get through the roll and mulligans
  for (let k = 0; k < 40 && G.phase !== 'main'; k++) { const P = G.pend; if (P) { const w = P.pi === 0 ? H : A; const x = RB.botAction(G, P.pi); if (x) w.__rift.doAct(x); } await wait(40); G = H.__rift.S.G; }
  ok(G.phase === 'main' && G.tsec === 90, 'online game started with a 90 second timer');
  const turnW = G.turn === 0 ? H : A, offW = G.turn === 0 ? A : H, tseat = G.turn, oseat = 1 - G.turn;
  await wait(1400); A.__rift.renderGame(); H.__rift.clockTick(); A.__rift.clockTick();
  const tb = A.document.querySelector('.turnbar'), cl = A.document.querySelector('#tclk b');
  ok(tb && (tseat === 1 ? /Your turn/ : /Hana/).test(tb.textContent), 'guest turn bar names whose turn it is (' + (tb && tb.textContent.slice(0, 30)) + ')');
  ok(cl && /^1:2\d$|^1:[01]\d$|^1:29$/.test(cl.textContent) && cl.textContent !== '1:30', 'guest clock ticks (' + (cl && cl.textContent) + ')');
  // undo through the network: guest takes 3 moves on their turn, undoes 2 freely, the 3rd asks the host
  G = H.__rift.S.G;
  if (G.turn !== 1) { H.__rift.doAct({ t: 'end' }); for (let k = 0; k < 60 && !(RB.actor(H.__rift.S.G) === 1 && !H.__rift.S.G.pend); k++) { const g = H.__rift.S.G; if (g.prio && g.prio.pi === 0) H.__rift.doAct({ t: 'pass' }); await wait(30); } }
  G = H.__rift.S.G; await wait(100);
  const xp0 = G.P[1].xp;
  for (let k = 0; k < 3; k++) { A.__rift.doAct({ t: 'manual', op: 'xp', n: 1 }); await wait(120); }
  G = H.__rift.S.G; ok(G.P[1].xp === xp0 + 3 && A.__rift.S.G.ucan && A.__rift.S.G.ucan[1], 'guest can undo their own move (xp ' + G.P[1].xp + ')');
  A.__rift.renderGame(); click(A, '[data-act="undo"]'); await wait(150); click(A, '[data-act="undo"]'); await wait(150);
  G = H.__rift.S.G; ok(G.P[1].xp === xp0 + 1 && !G.uv, 'two guest undos go through without asking');
  A.__rift.renderGame(); ok(/Undo \(ask\)/.test(A.document.querySelector('.bar').textContent), 'the button says the next undo will ask');
  click(A, '[data-act="undo"]'); await wait(150); G = H.__rift.S.G; H.__rift.renderGame();
  ok(!!G.uv && !!H.document.querySelector('.vote'), 'the third undo asks the host');
  click(H, '.vote [data-act="uvote"][data-ok="1"]'); await wait(150); G = H.__rift.S.G;
  ok(G.P[1].xp === xp0 && !G.uv && A.__rift.S.G.P[1].xp === xp0, 'host allows and both see the undo');
  // a declined vote: host plays 3, undoes 3, guest declines
  A.__rift.doAct({ t: 'end' }); for (let k = 0; k < 60 && !(RB.actor(H.__rift.S.G) === 0 && H.__rift.S.G.turn === 0 && !H.__rift.S.G.pend); k++) { const g = H.__rift.S.G; if (g.prio && g.prio.pi === 1) A.__rift.doAct({ t: 'pass' }); await wait(30); }
  for (let k = 0; k < 3; k++) H.__rift.doAct({ t: 'manual', op: 'xp', n: 1 });
  const hx = H.__rift.S.G.P[0].xp; H.__rift.doAct({ t: 'undo' }); H.__rift.doAct({ t: 'undo' }); H.__rift.doAct({ t: 'undo' }); await wait(150);
  A.__rift.renderGame(); ok(!!A.document.querySelector('.vote'), 'the guest is asked about the host’s third undo');
  click(A, '.vote [data-act="uvote"][data-ok="0"]'); await wait(200); G = H.__rift.S.G;
  ok(!G.uv && G.P[0].xp === hx - 2, 'the guest declines and the undo is cancelled');
  // a card the host plays is revealed large on the guest's screen
  { const p = G.P[0], u = p.deck.pop(), o = G.O[u]; o.c = RB.cards().find(c => c.name === 'Clockwork Keeper').i; o.zone = 'hand'; p.hand.push(u);
    const rc = RB.cards().find(c => c.type === 'R' && c.dom[0] === 'Calm').i; p.runes = Array(6).fill(0).map(() => ({ c: rc, exh: false }));
    A.document.querySelectorAll('.playrev').forEach(x => x.remove());
    const po = RB.playOptions(G, 0, u)[0]; H.__rift.doAct(Object.assign({ t: 'play', uid: u }, po)); await wait(150);
    ok(!!A.document.querySelector('.playrev') && /Clockwork Keeper|Hana/.test(A.document.querySelector('.playrev').textContent), 'the guest sees the host’s play revealed');
  }
  // a card the host reveals (Trifarian Captain's pick) shows on the guest's screen, not the host's
  { G = H.__rift.S.G; const p = G.P[0], byN = n => RB.cards().find(c => c.name === n).i;
    for (let k = 0; k < 20 && (G.prio || G.pend); k++) { if (G.prio) (G.prio.pi === 0 ? H : A).__rift.doAct({ t: 'pass' }); await wait(40); G = H.__rift.S.G; }
    const tc = p.deck.pop(); G.O[tc].c = byN('Trifarian Captain'); G.O[tc].zone = 'hand'; p.hand.push(tc);
    const top = p.deck.slice(0, 4); G.O[top[0]].c = byN('Hidden Blade'); G.O[top[1]].c = byN('Clockwork Keeper'); G.O[top[2]].c = byN('Hidden Blade'); G.O[top[3]].c = byN('Hidden Blade');
    const rc = RB.cards().find(c => c.type === 'R' && c.dom[0] === RB.cards().find(c => c.name === 'Trifarian Captain').dom[0]).i; p.runes = Array(8).fill(0).map(() => ({ c: rc, exh: false }));
    A.document.querySelectorAll('.cardrev').forEach(x => x.remove()); H.document.querySelectorAll('.cardrev').forEach(x => x.remove());
    const po = RB.playOptions(G, 0, tc)[0]; H.__rift.doAct(Object.assign({ t: 'play', uid: tc }, po)); await wait(150);
    for (let k = 0; k < 20 && !(H.__rift.S.G.pend && H.__rift.S.G.pend.what === 'dig'); k++) { const g = H.__rift.S.G; if (g.prio) (g.prio.pi === 0 ? H : A).__rift.doAct({ t: 'pass' }); await wait(60); }
    const P = H.__rift.S.G.pend; ok(P && P.what === 'dig' && P.options[0] === 'Draw Clockwork Keeper' && !P.options.some(o => /Hidden Blade/.test(o)), 'Trifarian Captain offers Clockwork Keeper and not Hidden Blade (' + (P && P.options.join(', ')) + ')');
    H.__rift.doAct({ t: 'answer', choice: 0 }); await wait(200); A.__rift.renderGame(); H.__rift.renderGame();
    if (!A.document.querySelector('.cardrev')) await wait(2400); // waits for the Trifarian Captain play reveal to finish first
    const cr = A.document.querySelector('.cardrev');
    ok(!!cr && /Hana reveals/.test(cr.textContent) && /Trifarian Captain/.test(cr.textContent) && (/Clockwork Keeper/.test(cr.textContent) || !!cr.querySelector('img[alt="Clockwork Keeper"]')), 'the guest sees the card the host revealed (' + (cr && cr.textContent.slice(0, 60)) + ')');
    ok(!H.document.querySelector('.cardrev'), 'the host isn’t shown their own reveal again');
  }
  // the guest's response clock runs out on the host and passes for them
  G = H.__rift.S.G;
  if (G.prio && G.prio.pi === 1) { G.rleft = 100; await wait(500); ok(!(H.__rift.S.G.prio && H.__rift.S.G.prio.pi === 1) && H.__rift.S.G.log.some(l => /Ari ran out of time to respond/.test(l.t)), 'a guest who runs out of time to respond passes'); }
  else console.log('skip  (no response window for the guest)');
  // pool power through the network
  { for (let k = 0; k < 40 && RB.actor(H.__rift.S.G) !== 1; k++) { const g = H.__rift.S.G; if (RB.actor(g) === 0) H.__rift.doAct(g.prio || g.sd ? { t: 'pass' } : { t: 'end' }); await wait(40); }
    A.__rift.doAct({ t: 'manual', op: 'power', dom: 'Fury', n: 1 }); await wait(150);
    ok((H.__rift.S.G.P[1].pool.p.Fury || 0) === 1 && (A.__rift.S.G.P[1].pool.p.Fury || 0) === 1, 'guest adds Fury power to their pool and the host agrees'); }
  // a guest cancels a choice, and a guest moves an enemy unit with Charm, over the network
  { let g = H.__rift.S.G; for (let k = 0; k < 60 && !(RB.actor(H.__rift.S.G) === 1 && !H.__rift.S.G.pend && !H.__rift.S.G.prio && !H.__rift.S.G.sd); k++) { const x = H.__rift.S.G; if (RB.actor(x) === 0) H.__rift.doAct(x.prio || x.sd ? { t: 'pass' } : { t: 'end' }); else if (x.pend && x.pend.pi === 1) A.__rift.doAct(RB.botAction(x, 1)); else if (x.prio || x.sd) A.__rift.doAct({ t: 'pass' }); await wait(40); }
    g = H.__rift.S.G; const byN = n => RB.cards().find(c => c.name === n);
    const mk = (pi, n, z) => { const p = g.P[pi], u = p.deck.pop(), o = g.O[u]; o.c = byN(n).i; o.zone = z; o.bf = -1; o.ctl = pi; o.own = pi; o.exh = false; if (z === 'hand') p.hand.push(u); return o; };
    const cr = RB.cards().find(c => c.type === 'R' && c.dom[0] === 'Calm').i; g.P[1].runes = Array(6).fill(0).map(() => ({ c: cr, exh: false }));
    const f1 = mk(0, 'Clockwork Keeper', 'base'), f2 = mk(0, 'Clockwork Keeper', 'base'), ch = mk(1, 'Charm', 'hand');
    H.__rift.doAct({ t: 'manual', op: 'xp', n: 0 }); await wait(150);
    const cast = async () => { A.__rift.doAct(Object.assign({ t: 'play', uid: ch.uid }, RB.playOptions(A.__rift.S.G, 1, ch.uid)[0])); for (let k = 0; k < 40; k++) { const x = H.__rift.S.G; if (x.prio && x.prio.pi === 0) H.__rift.doAct({ t: 'pass' }); if (x.pend && x.pend.pi === 1) break; await wait(40); } await wait(120); };
    await cast(); A.__rift.renderGame();
    ok(H.__rift.S.G.pend && H.__rift.S.G.pend.kind === 'target' && !!A.document.querySelector('.bar [data-act="cancelc"]'), 'the guest gets Cancel while picking Charm’s target');
    click(A, '.bar [data-act="cancelc"]'); await wait(200);
    ok(!H.__rift.S.G.pend && H.__rift.S.G.O[ch.uid].zone === 'hand' && H.__rift.S.G.P[1].runes.every(r => !r.exh) && A.__rift.S.G.O[ch.uid].zone === 'hand', 'the guest’s cancel reaches the host: Charm back in hand, runes untouched');
    await cast(); A.__rift.doAct({ t: 'answer', uids: [f1.uid] }); await wait(200); A.__rift.renderGame();
    ok(H.__rift.S.G.pend && H.__rift.S.G.pend.kind === 'dest' && A.document.querySelectorAll('.bf [data-act="destc"]').length > 0, 'the guest sees where the enemy unit can go');
    click(A, A.document.querySelectorAll('.bf [data-act="destc"]')[0]); await wait(200);
    ok(H.__rift.S.G.O[f1.uid].zone === 'bf' && A.__rift.S.G.O[f1.uid].zone === 'bf', 'the host’s unit is moved by the guest’s Charm, on both screens');
  }
  // start of the host's turn: a hidden card can be played before the host's Temporary Sprite expires
  { for (let k = 0; k < 80 && !(RB.actor(H.__rift.S.G) === 1 && H.__rift.S.G.turn === 1 && !H.__rift.S.G.pend && !H.__rift.S.G.prio && !H.__rift.S.G.sd); k++) { const x = H.__rift.S.G;
      if (x.pend) { const w = x.pend.pi === 0 ? H : A; const b = RB.botAction(x, x.pend.pi); if (b) w.__rift.doAct(b); } else if (RB.actor(x) === 0) H.__rift.doAct(x.prio || x.sd ? { t: 'pass' } : { t: 'end' }); else if (x.prio || x.sd) A.__rift.doAct({ t: 'pass' }); await wait(40); }
    G = H.__rift.S.G; const byN = n => RB.cards().find(c => c.name === n).i;
    const bf = G.bfs.findIndex(b => !Object.values(G.O).some(o => o.zone === 'bf' && o.bf === G.bfs.indexOf(b)));
    const hb = bf >= 0 ? bf : 0; Object.values(G.O).filter(o => o.zone === 'bf' && o.bf === hb).forEach(o => { o.zone = 'trash'; });
    const p = G.P[0], su = p.deck.pop(), tu = p.deck.pop(); const so = G.O[su], to = G.O[tu];
    so.c = byN('Sprite (274)'); so.zone = 'bf'; so.bf = hb; so.temp = true; so.tok = true; to.c = byN('Teemo, Scout'); to.zone = 'bf'; to.bf = hb; to.fd = true; to.hidTurn = G.tn - 1; G.bfs[hb].ctrl = 0;
    A.__rift.doAct({ t: 'end' }); await wait(250);
    for (let k = 0; k < 30 && !(H.__rift.S.G.turn === 0 && H.__rift.S.G.prio); k++) { const x = H.__rift.S.G; if (x.pend) { const w = x.pend.pi === 0 ? H : A; const b = RB.botAction(x, x.pend.pi); if (b) w.__rift.doAct(b); } else if (x.prio && x.prio.pi === 1) A.__rift.doAct({ t: 'pass' }); await wait(60); }
    G = H.__rift.S.G; H.__rift.renderGame(); A.__rift.renderGame();
    const top = G.chain[G.chain.length - 1];
    ok(G.turn === 0 && G.prio && G.prio.pi === 0 && top && top.abil === 'temp' && G.O[su].zone === 'bf', 'the host gets a window before their Sprite expires');
    ok(/Temporary expiry/.test(H.document.body.textContent), 'the host’s screen says the Sprite is about to expire');
    ok(/Hana is responding/.test(A.document.body.textContent), 'the guest sees the host responding');
    const po = RB.playOptions(G, 0, tu).find(x => x.reveal); if (po) H.__rift.doAct(Object.assign({ t: 'play', uid: tu }, po)); await wait(150);
    for (let k = 0; k < 20 && (H.__rift.S.G.prio || H.__rift.S.G.pend); k++) { const x = H.__rift.S.G; if (x.pend) { const w = x.pend.pi === 0 ? H : A; const b = RB.botAction(x, x.pend.pi); if (b) w.__rift.doAct(b); } else (x.prio.pi === 0 ? H : A).__rift.doAct({ t: 'pass' }); await wait(60); }
    G = H.__rift.S.G; const AG = A.__rift.S.G;
    ok(!G.O[tu].fd && G.O[tu].zone === 'bf' && !(G.O[su] && G.O[su].zone === 'bf') && G.bfs[hb].ctrl === 0 && AG.O[tu].zone === 'bf' && !AG.O[tu].fd, 'Teemo comes in, the Sprite expires, and the host keeps the battlefield on both screens');
    ok(G.turn === 0 && !G.begRest && RB.actor(G) === 0 && !G.prio, 'then the host’s turn goes on');
  }
  console.log(`${fails ? 'FAILED ' + fails : 'all passed'} · ERRORS ${errs.length}`); errs.slice(0, 8).forEach(e => console.log(e));
  process.exit(0);
})();
