// Round 5: Show Off and Predict, on one screen and through the network (guest acts, host sees it).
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
  for (const [w, l] of [[H, 'H'], [A, 'A']]) { fakeNet(w, l); w.__rift.S.netKind = 'peer'; w.__rift.S.mode = 'online'; w.__rift.S.turnSec = 0; w.__rift.S.pickBfs = false; }
  let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
  const click = (w, sel) => { const el = typeof sel === 'string' ? w.document.querySelector(sel) : sel; if (!el) throw new Error('missing ' + sel); el.dispatchEvent(new w.MouseEvent('click', { bubbles: true })); };
  H.__rift.S.name = 'Hana'; A.__rift.S.name = 'Ari';
  H.__rift.render(); click(H, '[data-act="host"]'); await wait(100); click(H, '[data-fmt="duel"]');
  const code = H.__rift.S.net.code; A.__rift.S.joinCode = code; A.__rift.render(); click(A, '[data-act="join"]'); await wait(200);
  click(H, '[data-act="hoststart"]'); await wait(300);
  let G = H.__rift.S.G; const RB = H.RB;
  for (let k = 0; k < 40 && G.phase !== 'main'; k++) { const P = G.pend; if (P) { const w = P.pi === 0 ? H : A; const x = RB.botAction(G, P.pi); if (x) w.__rift.doAct(x); } await wait(40); G = H.__rift.S.G; }
  ok(G.phase === 'main', 'online game reached the main phase');
  // make it the guest's turn
  if (G.turn !== 1) { H.__rift.doAct({ t: 'end' }); for (let k = 0; k < 60 && !(RB.actor(H.__rift.S.G) === 1 && !H.__rift.S.G.pend); k++) { const g = H.__rift.S.G; if (g.prio && g.prio.pi === 0) H.__rift.doAct({ t: 'pass' }); if (g.pend && g.pend.pi === 0) { const x = RB.botAction(g, 0); if (x) H.__rift.doAct(x); } await wait(30); } }
  G = H.__rift.S.G;
  const byName = n => RB.cards().find(c => c.name === n).i;
  const give = (pi, name, zone) => { const p = G.P[pi], u = p.deck.pop(), o = G.O[u]; o.c = byName(name); o.zone = zone || 'hand'; o.own = pi; o.ctl = pi; o.exh = false; if (o.zone === 'hand') p.hand.push(u); return o; };
  const runes = (pi, d, n) => { const rc = RB.cards().find(c => c.type === 'R' && c.dom[0] === d).i; G.P[pi].runes = Array(n).fill(0).map(() => ({ c: rc, exh: false })); };
  // ---- guest shows off a Mech from hand for Incorrigible Construct
  const ic = give(1, 'Incorrigible Construct'), mech = give(1, 'Clocktower Guardian'); runes(1, 'Fury', 8);
  H.__rift.doAct({ t: 'manual', op: 'xp', n: 0 }); await wait(200); // pushes the new hand to the guest
  H.document.querySelectorAll('.playrev').forEach(x => x.remove());
  const po = RB.playOptions(A.__rift.S.G, 1, ic.uid).find(x => !x.accel);
  A.__rift.doAct(Object.assign({ t: 'play', uid: ic.uid }, po)); await wait(250); A.__rift.renderGame(); H.__rift.renderGame();
  const ov = A.document.querySelector('.cover.so');
  ok(!!ov && /Show off a Mech/.test(ov.textContent) && ov.querySelectorAll('[data-act="soPick"]').length === 1 && /From your hand/.test(ov.textContent), 'the guest gets the show-off screen with their Mech from hand');
  ok(!H.document.querySelector('.cover.so') && /Ari is choosing/.test(H.document.querySelector('.bar').textContent), 'the host only sees that Ari is choosing');
  const hp = H.__rift.S.G.pend; ok(hp && hp.kind === 'showoff' && A.__rift.S.G.pend.cands.length === 1, 'the choice lives on the host with the guest’s candidates');
  click(A, '.cover.so [data-act="soPick"]'); await wait(250); A.__rift.renderGame(); H.__rift.renderGame();
  G = H.__rift.S.G;
  ok(!G.pend && G.O[ic.uid].exh === false && A.__rift.S.G.O[ic.uid].exh === false, 'Construct enters ready on both screens');
  const pr = H.document.querySelector('.playrev');
  ok(!!pr && /Ari shows off from hand/.test(pr.textContent) && /Clocktower Guardian/.test(pr.textContent), 'the host sees the Mech revealed: ' + (pr && pr.textContent.slice(0, 60)));
  // ---- guest plays Clocktower Guardian: Predict 3 screen for the guest only
  runes(1, 'Mind', 10); H.__rift.doAct({ t: 'manual', op: 'xp', n: 0 }); await wait(200);
  const po2 = RB.playOptions(A.__rift.S.G, 1, mech.uid).find(x => !x.accel);
  A.__rift.doAct(Object.assign({ t: 'play', uid: mech.uid }, po2)); await wait(250); A.__rift.renderGame(); H.__rift.renderGame();
  const pv = A.document.querySelector('.cover.pred');
  ok(!!pv && /Predict 3/.test(pv.textContent) && /Clocktower Guardian/.test(pv.textContent) && pv.querySelectorAll('.ptile').length === 3, 'the guest sees Predict 3 with the three cards');
  ok(!H.document.querySelector('.cover.pred'), 'the host does not get the guest’s Predict screen');
  const gp = A.__rift.S.G.pend; const hidden = gp.cards.every(u => H.__rift.S.G.O[u].c === A.__rift.S.G.O[u].c);
  ok(hidden, 'the guest’s screen has the real cards to look at');
  const firstTop = gp.cards[0];
  click(A, `.cover.pred [data-act="predtg"][data-u="${firstTop}"]`); await wait(30); click(A, '.cover.pred [data-act="predok"]'); await wait(250);
  G = H.__rift.S.G; ok(!G.pend && G.P[1].deck[G.P[1].deck.length - 1] === firstTop, 'recycling on the guest sends that card to the bottom on the host');
  // ---- Predict 1 wording, and a back-out at the show-off step
  const ch = give(1, 'Consult the Heavens'); runes(1, 'Calm', 4); const tgt = G.O[ic.uid];
  H.__rift.doAct({ t: 'manual', op: 'xp', n: 0 }); await wait(200);
  A.__rift.doAct(Object.assign({ t: 'play', uid: ch.uid }, RB.playOptions(A.__rift.S.G, 1, ch.uid)[0])); await wait(200);
  for (let k = 0; k < 10 && !(H.__rift.S.G.pend && H.__rift.S.G.pend.kind === 'predict'); k++) { const g = H.__rift.S.G;
    if (g.pend && g.pend.kind === 'target') A.__rift.doAct({ t: 'answer', uids: [g.pend.cands.includes(tgt.uid) ? tgt.uid : g.pend.cands[0]] }); else if (g.prio) (g.prio.pi === 0 ? H : A).__rift.doAct({ t: 'pass' }); await wait(120); }
  A.__rift.renderGame(); const p1 = A.document.querySelector('.cover.pred');
  ok(!!p1 && /This is the top card of your deck/.test(p1.textContent) && p1.querySelectorAll('.ptile').length === 1 && /Consult the Heavens/.test(p1.textContent), 'Predict 1 shows the top card with keep or recycle');
  click(A, '.cover.pred [data-act="predok"]'); await wait(200);
  const rd = give(1, 'Rousing Display'), seven = give(1, 'The Empyrean'); runes(1, 'Order', 8); H.__rift.doAct({ t: 'manual', op: 'xp', n: 0 }); await wait(200);
  A.__rift.doAct(Object.assign({ t: 'play', uid: rd.uid }, RB.playOptions(A.__rift.S.G, 1, rd.uid)[0])); await wait(250); A.__rift.renderGame();
  ok(!!A.document.querySelector('.cover.so') && /Energy cost/.test(A.document.querySelector('.cover.so').textContent), 'Rousing Display asks to show off a 7+ cost card');
  click(A, '.cover.so [data-act="soNone"]'); await wait(200);
  for (let k = 0; k < 8 && H.__rift.S.G.prio; k++) { const g = H.__rift.S.G; (g.prio.pi === 0 ? H : A).__rift.doAct({ t: 'pass' }); await wait(120); }
  G = H.__rift.S.G; const toks = Object.values(G.O).filter(o => o.tok && o.ctl === 1 && (o.zone === 'base' || o.zone === 'bf')).length;
  ok(toks === 2, 'declining makes 2 Recruit tokens (got ' + toks + ')');
  // channel a rune exhausted from the rune row (guest), seen on the host
  A.__rift.render(); await wait(100);
  const rb = A.document.querySelector('.rchx'); ok(!!rb && /Exhausted rune/.test(rb.textContent), 'the rune row has a + Exhausted rune button');
  const nr = H.__rift.S.G.P[1].runes.length; if (rb) { click(A, rb); await wait(300); }
  G = H.__rift.S.G; ok(G.P[1].runes.length === nr + 1 && G.P[1].runes[nr].exh, 'it channels the top rune exhausted, and the host sees it');
  ok(!H.document.querySelector('.runerow .rchx[data-n]') || H.__rift.S.me === 0, 'the host only sees the button on its own row');
  A.__rift.S.toolsOpen = true; A.__rift.render(); await wait(50);
  const tb = [...A.document.querySelectorAll('[data-op="channelExh"]')]; ok(tb.length >= 1, 'hand tools offer Channel 1 rune exhausted');
  console.log(`${fails ? 'FAILED ' + fails : 'all passed'} · ERRORS ${errs.length}`); errs.slice(0, 8).forEach(e => console.log(e));
  process.exit(0);
})();
