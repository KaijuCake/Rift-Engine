// Round 28: a best of 3 played out for real between two clients over a simulated network.
// Both seats are autopiloted: each move is decided from the host's full game and sent through that player's own client,
// so every guest move travels host-ward and every state travels back. Checks the two screens agree, the guest never
// sees the host's hand, sideboarding between games, the loser choosing, a guest leaving and rejoining mid-match, and the end.
const { JSDOM, VirtualConsole } = require('jsdom'); const fs = require('fs'); const path = require('path').resolve(__dirname, '../..') + '/';
const errs = [];
const html = fs.readFileSync(path + 'index.html', 'utf8').replace(/<script src="([\w-]+\.js)(?:\?[^"]*)?"><\/script>/g, (m, f) => `<script>${fs.readFileSync(path + f, 'utf8')}</script>`);
const hub = new Map(); let nid = 0;
function mk(name) {
  const vc = new VirtualConsole(); vc.on('jsdomError', e => errs.push(name + ': ' + (e.stack || e.message).split('\n').slice(0, 3).join(' | '))); vc.on('error', e => errs.push(name + ' console.error: ' + e));
  const dom = new JSDOM(html, { url: 'https://rift.test/?debug#play', runScripts: 'dangerously', pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(w) { w.scrollTo = () => {}; w.HTMLCanvasElement.prototype.getContext = () => null; w.fetch = async () => ({ ok: true, body: null, text: async () => fs.readFileSync(path + 'cards.json', 'utf8'), json: async () => JSON.parse(fs.readFileSync(path + 'cards.json', 'utf8')) });
      w.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} }); w.HTMLElement.prototype.scrollIntoView = () => {}; w.Element.prototype.animate = () => ({ finished: Promise.resolve(), cancel() {}, onfinish: null }); } });
  return dom.window;
}
const wait = ms => new Promise(r => setTimeout(r, ms));
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
function fakeNet(w, label) {
  w.RiftNet.available = async () => 'peer';
  w.RiftNet.open = async () => {
    const id = 'p' + (++nid) + label;
    const ep = { id, onMsg: null, onPeers: null, onStatus: null,
      send(m, to) { const s = JSON.stringify(m); for (const [pid, e] of hub) if (pid !== id && (!to || to === pid)) setTimeout(() => e.onMsg && e.onMsg(JSON.parse(s), id), 3 + Math.floor(Math.random() * 6)); },
      close() { hub.delete(id); for (const e of hub.values()) e.onPeers && e.onPeers({ left: [id], joined: [] }); } };
    hub.set(id, ep); return ep;
  };
}
const click = (w, sel) => { const el = (function(d, sel){ let x = d.querySelector(sel); if (x) return x; const m = String(sel).match(/\[data-act="(\w+)"\]/); const mm = m && d.querySelector('[data-act="matchmenu"]'); if (!mm) return null; mm.dispatchEvent(new d.defaultView.MouseEvent('click', { bubbles: true })); return d.querySelector('.match-menu [data-act="' + m[1] + '"]'); })(w.document, sel); if (!el) throw new Error('missing ' + sel); el.dispatchEvent(new w.MouseEvent('click', { bubbles: true })); };
const has = (w, sel) => !!w.document.querySelector(sel);
async function until(f, ms) { for (let t = 0; t < (ms || 8000); t += 25) { if (f()) return true; await wait(25); } return false; }
function sideDeck(w, legendRe, seed) {
  const RB = w.RB, L = RB.cards().find(c => c.type === 'L' && legendRe.test(c.name)), d = RB.buildStarter(L.i, seed);
  const pool = RB.cards().filter(c => ['U', 'S'].includes(c.type) && !c.sup && c.dom.every(x => L.dom.includes(x)) && !d.main.includes(c.i));
  d.side = [pool[0].i, pool[1].i, pool[2].i]; d.name = 'Sided ' + L.name.split(',')[0];
  return d;
}

(async () => {
  const H = mk('host'), A = mk('guest');
  for (let i = 0; i < 80 && !(H.__rift && A.__rift); i++) await wait(100);
  await wait(400);
  for (const [w, l] of [[H, 'H'], [A, 'A']]) { fakeNet(w, l); Object.assign(w.__rift.S, { netKind: 'peer', mode: 'online', format: 'duel', turnSec: 0, pickBfs: false, endMin: 0, anim: false, sound: false }); }
  const HS = H.__rift.S, AS = A.__rift.S, RB = H.RB;
  HS.name = 'Hana'; AS.name = 'Ari';
  HS.tempDeck = sideDeck(H, /^Ahri/, 11); HS.seat[0] = { src: 'temp' };
  const ad = sideDeck(A, /^Jinx|^Darius|^Garen/, 13); AS.tempDeck = ad; AS.seat[0] = { src: 'temp' };
  H.__rift.nav('play'); A.__rift.nav('play'); await wait(30);
  H.__rift.render(); click(H, '[data-act="host"]'); await wait(100);
  const bo = H.document.querySelector('#bo3'); bo.checked = true; bo.dispatchEvent(new H.Event('change', { bubbles: true })); await wait(20);
  const code = HS.net.code; AS.joinCode = code; A.__rift.render(); click(A, '[data-act="join"]'); await wait(200);
  click(H, '[data-act="hoststart"]'); await wait(250);
  ok(HS.match && HS.match.game === 1 && AS.match && AS.match.game === 1, 'two clients start game 1 of a best of 3');

  const win = { 0: H, 1: A };
  let desync = 0, leaks = 0, samples = 0, moves = { 0: 0, 1: 0 }, rejoined = false;
  async function playGame(gn) {
    let G = HS.G, steps = 0, idle = 0;
    while (G.win === null && steps < 20000) {
      steps++;
      const a = RB.actor(G);
      if (a >= 0) { const act = RB.botAction(G, a); if (act) { win[a].__rift.doAct(act); moves[a]++; idle = 0; } else idle++; } else idle++;
      await wait(a === 1 ? 14 : 2);
      G = HS.G;
      // mid-match: in game 2 the guest leaves on turn 4 and comes back with the room code
      if (gn === 2 && !rejoined && G.tn >= 4 && G.win === null && !G.pend) {
        rejoined = true; const hand = G.P[1].hand.slice().sort().join(',');
        click(A, '.bar [data-act="leave"]'); await wait(20); click(A, '#sheetPn [data-act="leave"][data-confirm="1"]'); await wait(80);
        ok(HS.net.guests[0].away, 'game 2: the guest drops out and the host shows them away');
        AS.mode = 'online'; A.__rift.render(); await wait(20); click(A, '[data-act="rejoin"]');
        await until(() => AS.G && AS.view === 'game' && HS.net.guests[0] && !HS.net.guests[0].away, 4000);
        ok(AS.net.seat === 1 && AS.G.P[1].hand.slice().sort().join(',') === HS.G.P[1].hand.slice().sort().join(',') && hand === HS.G.P[1].hand.slice().sort().join(','), 'game 2: the guest rejoins the same seat with the same hand and the match goes on');
        ok(AS.match && AS.match.game === 2 && AS.match.wins.join() === HS.match.wins.join(), 'game 2: the rejoined guest still has the match score (' + AS.match.wins.join('-') + ')');
      }
      // every so often, once messages settle, compare what the guest sees with the host's game
      if (steps % 25 === 0) {
        await wait(40); const g = AS.G, h = HS.G; if (!g || g.win !== h.win && h.win !== null) continue; samples++;
        const pub = x => x.zone === 'bf' || x.zone === 'base' || x.zone === 'legend' || x.zone === 'trash';
        const same = g.tn === h.tn && g.turn === h.turn && g.P.map(p => p.pts).join() === h.P.map(p => p.pts).join() && g.P.map(p => p.hand.length).join() === h.P.map(p => p.hand.length).join()
          && Object.values(h.O).filter(x => pub(x) && !x.fd).every(x => g.O[x.uid] && g.O[x.uid].zone === x.zone && g.O[x.uid].c === x.c);
        if (!same) { desync++; if (desync <= 3) console.log('  mismatch at turn', h.tn, 'guest turn', g.tn, 'pts', h.P.map(p => p.pts).join('/'), g.P.map(p => p.pts).join('/')); }
        const hid = A.RB.hiddenIdx(); if (Object.values(g.O).some(o => o.zone === 'hand' && o.own === 0 && o.c !== hid)) leaks++;
      }
      if (idle > 4000) break;
    }
    return HS.G.win;
  }

  const results = [];
  for (let gn = 1; gn <= 3; gn++) {
    const w = await playGame(gn); results.push(w);
    ok(w !== null, `game ${gn} was played to a finish (${w === null ? 'no winner, turn ' + HS.G.tn : (w === 0 ? 'Hana' : 'Ari') + ' won on turn ' + HS.G.tn})`);
    if (w === null) break;
    await until(() => AS.G && AS.G.win === w && AS.match.wins.join() === HS.match.wins.join(), 3000);
    ok(AS.match.wins.join() === HS.match.wins.join(), `after game ${gn} both screens show ${HS.match.wins.join('-')}`);
    if (!HS.match.wins.every(x => x < 2)) break;
    await until(() => (A.__rift.renderGame(), has(A, '.endc [data-act="sbopen"]')), 6000);
    if (gn === 1) {
      // the guest swaps one card through the sideboard sheet
      click(A, '[data-act="sbopen"]'); await wait(20);
      const outCi = HS.net.guests[0].deck.main[0], inCi = ad.side[1];
      click(A, `#sheetPn [data-act="sb-out"][data-ci="${outCi}"]`); click(A, `#sheetPn [data-act="sb-in"][data-ci="${inCi}"]`); click(A, '#sheetPn [data-act="sb-done"]');
      await until(() => HS.match.ready[1], 2000); H.__rift.renderGame();
      ok(HS.net.guests[0].deck.main.includes(inCi), 'between games the guest sideboards a card in and the host takes it');
      results.inCi = inCi;
    } else { click(A, '[data-act="sbready"]'); await until(() => HS.match.ready[1], 2000); H.__rift.renderGame(); }
    await until(() => has(H, '.endc [data-act="nextgame"]:not([disabled])'), 3000);
    click(H, '[data-act="nextgame"]'); await until(() => AS.G && AS.G.win === null && AS.match.game === gn + 1, 3000);
    ok(HS.match.game === gn + 1 && HS.G.chooserOpt === (w + 1) % 2, `game ${gn + 1} starts and the loser of game ${gn} picks who goes first`);
    if (gn === 1) ok(Object.values(HS.G.O).some(o => o.own === 1 && o.c === results.inCi), 'the sideboarded card is in the guest’s game 2 deck');
  }
  const M = HS.match;
  ok(M.wins.some(x => x === 2), 'the match ends with a player on 2 wins (' + M.wins.join('-') + ' over ' + results.length + ' games)');
  await until(() => (H.__rift.renderGame(), A.__rift.renderGame(), has(H, '.endc') && has(A, '.endc')), 5000);
  console.log('  final game: scores', HS.G.P.map(p => p.pts).join('-'), '| last log:', (HS.G.log[HS.G.log.length - 1] || {}).t);
  const mw = M.wins[0] === 2 ? 0 : 1, hText = (H.document.querySelector('.endc') || {}).textContent || '', aText = (A.document.querySelector('.endc') || {}).textContent || '';
  ok(/New match/.test(hText), 'the host is offered a new match');
  ok(mw === 1 ? /Match won/.test(aText) : /Match lost/.test(aText), 'the guest’s end screen says ' + (mw === 1 ? 'Match won' : 'Match lost'));
  ok(mw === 0 ? /Match won/.test(hText) : /Match lost/.test(hText), 'the host’s end screen says ' + (mw === 0 ? 'Match won' : 'Match lost'));
  ok(rejoined, 'the guest left and rejoined during game 2');
  ok(desync === 0, `the guest’s screen agreed with the host at all ${samples} checks`);
  ok(leaks === 0, 'the guest never saw the host’s hand');
  console.log(`  moves sent: host ${moves[0]}, guest ${moves[1]} (guest moves all went over the network)`);
  const bad = errs.filter(e => !/Not implemented: (HTMLCanvasElement|window\.(scrollTo|open))|AudioContext/i.test(e));
  ok(!bad.length, 'no script errors on either client'); if (bad.length) console.log(bad.slice(0, 5).join('\n'));
  console.log(fails ? fails + ' FAILED' : 'all best of 3 play checks passed');
  process.exit(fails ? 1 : 0);
})();
