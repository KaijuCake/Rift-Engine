// Best of 3 and sideboards: the deck builder's sideboard, a local best of 3 with a sideboard step, and an online room's best of 3 (score, sideboarding, loser chooses, new match).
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
      send(m, to) { const s = JSON.stringify(m); for (const [pid, e] of hub) if (pid !== id && (!to || to === pid)) setTimeout(() => e.onMsg && e.onMsg(JSON.parse(s), id), 5); },
      close() { hub.delete(id); for (const e of hub.values()) e.onPeers && e.onPeers({ left: [id], joined: [] }); } };
    hub.set(id, ep); return ep;
  };
}
const click = (w, sel) => { const el = w.document.querySelector(sel); if (!el) throw new Error('missing ' + sel); el.dispatchEvent(new w.MouseEvent('click', { bubbles: true })); };
const has = (w, sel) => !!w.document.querySelector(sel);
async function until(f, ms) { for (let t = 0; t < (ms || 8000); t += 50) { if (f()) return true; await wait(50); } return false; }
// a starter deck with a 4-card sideboard
function sideDeck(w, legendRe, seed) {
  const RB = w.RB, L = RB.cards().find(c => c.type === 'L' && legendRe.test(c.name)), d = RB.buildStarter(L.i, seed);
  const pool = RB.cards().filter(c => ['U', 'S'].includes(c.type) && !c.sup && c.dom.every(x => L.dom.includes(x)) && !d.main.includes(c.i));
  d.side = [pool[0].i, pool[0].i, pool[1].i, pool[2].i]; d.name = 'Sided ' + L.name.split(',')[0];
  return d;
}
function endGame(w, winner) { const R = w.__rift, G = R.S.G; G.phase = "main"; G.roll = null; G.pend = null; G.win = winner; R.afterChange(); R.renderGame(); }

(async () => {
  const D = mk('builder'), H = mk('host'), A = mk('guest'), P = mk('local');
  for (let i = 0; i < 80 && !(D.__rift && H.__rift && A.__rift && P.__rift); i++) await wait(100);
  await wait(400);
  for (const w of [D, H, A, P]) w.__rift.S.endMin = 0;

  /* ---------------- deck builder: the sideboard section */
  {
    const R = D.__rift, RB = D.RB, $ = s => D.document.querySelector(s);
    D.localStorage.removeItem('rift.bdraft'); R.nav('decks'); await wait(50);
    ok(!!$('#bdeck [data-bz="side"]'), 'the deck builder has a sideboard section');
    const L = RB.cards().find(c => c.type === 'L' && /^Ahri/.test(c.name));
    const units = RB.cards().filter(c => c.type === 'U' && !c.sup && c.dom.every(d => L.dom.includes(d)));
    const sd = R.S.bd; sd.legend = L.i;
    // add to the sideboard through the drop target code path (bdAdd with zone side)
    const evAdd = (ci, n) => { const t = D.document.createElement('button'); t.dataset.act = 'bd-plus'; t.dataset.ci = ci; t.dataset.z = 'side'; D.document.body.appendChild(t); for (let k = 0; k < n; k++) t.dispatchEvent(new D.MouseEvent('click', { bubbles: true })); t.remove(); };
    evAdd(units[0].i, 2); ok(sd.side.filter(i => i === units[0].i).length === 2, 'cards go into the sideboard');
    sd.main.push(units[0].i); evAdd(units[0].i, 1); ok(sd.side.filter(i => i === units[0].i).length === 2, 'copies count across deck and sideboard: no fourth copy');
    for (let k = 1; k < 10; k++) evAdd(units[k].i, 1);
    ok(sd.side.length === 10, 'the sideboard fills to 10 (' + sd.side.length + ')');
    evAdd(units[11].i, 1); ok(sd.side.length === 10, 'and holds no more than 10');
    const rune = RB.cards().find(c => c.type === 'R'); evAdd(rune.i, 1); ok(!sd.side.includes(rune.i), 'runes can’t go in the sideboard');
    R.render(); await wait(20);
    ok(/Sideboard\s*10\/10/.test($('#bdeck [data-bz="side"] .bdh').textContent), 'the sideboard header counts 10/10');
    click(D, `#bdeck [data-bz="side"] [data-act="bd-shift"][data-ci="${units[1].i}"]`);
    ok(sd.side.length === 9 && sd.main.includes(units[1].i), '⇄ on a sideboard card moves it to the main deck');
    click(D, `#bdeck [data-bz="main"] [data-act="bd-shift"][data-ci="${units[1].i}"]`);
    ok(sd.side.length === 10 && !sd.main.includes(units[1].i), '⇄ on a deck card moves it to the sideboard');
    click(D, `#bdeck [data-bz="side"] [data-act="bd-minus"][data-ci="${units[2].i}"]`);
    ok(sd.side.length === 9, '− takes a card out of the sideboard');
    const saved = JSON.parse(D.localStorage.getItem('rift.bdraft') || 'null');
    ok(saved && saved.side && saved.side.length === 9, 'the sideboard is saved with the draft');
    click(D, '[data-act="bd-use"]'); ok(R.S.preview && R.S.preview.side.length === 9, '“Use this deck” keeps the sideboard');
  }

  /* ---------------- local best of 3 against a bot, with sideboarding */
  {
    const R = P.__rift, RB = P.RB, S = R.S;
    const d = sideDeck(P, /^Ahri/, 3);
    S.tempDeck = d; S.mode = 'bot'; S.format = 'duel'; S.bo = 3; S.seat[0] = { src: 'temp' };
    R.nav('play'); await wait(30); R.render(); await wait(20);
    click(P, '[data-act="start"]'); await wait(80);
    ok(S.match && S.match.game === 1 && S.match.wins.join() === '0,0', 'a local best of 3 starts at game 1, 0–0');
    const bfG1 = S.G.bfs.map(b => RB.card(b.c).name);
    endGame(P, 1); await until(() => has(P, '.endc'));
    ok(S.match.wins.join() === '0,1', 'the bot’s win counts once (' + S.match.wins.join() + ')');
    ok(has(P, '.endc [data-act="sbopen"][data-seat="0"]') && has(P, '.endc [data-act="nextgame"]'), 'the end screen offers Sideboard and Next game');
    click(P, '[data-act="sbopen"]'); await wait(20);
    ok(S.sheetKind === 'sideboard' && has(P, '#sheetPn .sbcols'), 'the sideboard sheet opens over the end screen');
    click(P, '#sheetPn .bdnm[data-ci]'); await wait(20);
    const zm = P.document.querySelector('.zoom');
    ok(zm && zm.classList.contains('on') && zm.querySelector('img,.zt'), 'tapping a card name in the sideboard shows the card');
    const outCi = d.main[0], inCi = d.side[3];
    click(P, `#sheetPn [data-act="sb-out"][data-ci="${outCi}"]`);
    ok(P.document.querySelector('#sheetPn [data-act="sb-done"]').disabled, 'Done waits while the deck is a card short');
    click(P, `#sheetPn [data-act="sb-in"][data-ci="${inCi}"]`);
    ok(!P.document.querySelector('#sheetPn [data-act="sb-done"]').disabled, 'one out, one in: Done is ready');
    click(P, '#sheetPn [data-act="sb-done"]'); await wait(20);
    const nd = S.lastDecks.decks[0];
    ok(nd.main.includes(inCi) && nd.side.includes(outCi) && nd.main.length === d.main.length, 'the swap is saved for the next game');
    ok(S.lastDecks.orig[0] === d, 'the original deck is kept');
    click(P, '[data-act="nextgame"]'); await wait(50);
    ok(S.match.game === 2 && S.G.chooserOpt === 0, 'game 2 starts, and the loser chooses who goes first');
    { const b2 = S.G.bfs.map(b => RB.card(b.c).name), opt2 = S.G.pend && S.G.pend.kind === 'bfpick' ? S.G.pend.options.map(c => RB.card(c).name) : [];
      ok(b2[0] !== bfG1[0] && b2[1] !== bfG1[1] && !opt2.includes(bfG1[S.G.pend ? S.G.pend.pi : 0]), 'game 2: neither player gets their game 1 battlefield again (' + bfG1.join('/') + ' → ' + b2.join('/') + ')'); }
    ok(Object.values(S.G.O).some(o => o.own === 0 && o.c === inCi), 'the sideboarded card is in game 2');
    endGame(P, 1); await until(() => has(P, '.endc [data-act="rematch"]'));
    ok(S.match.wins.join() === '0,2' && has(P, '.endc [data-act="rematch"]') && !has(P, '.endc [data-act="sbopen"]'), 'after 0–2 the match is over: New match, no sideboard step');
    click(P, '[data-act="rematch"]'); await wait(50);
    ok(S.match.game === 1 && S.match.wins.join() === '0,0' && S.lastDecks.decks[0] === d, 'a new match goes back to the original deck');
  }

  /* ---------------- online room: best of 3 with sideboarding */
  {
    for (const [w, l] of [[H, 'H'], [A, 'A']]) { fakeNet(w, l); w.__rift.S.netKind = 'peer'; w.__rift.S.mode = 'online'; w.__rift.S.format = 'duel'; }
    const hd = sideDeck(H, /^Ahri/, 5), ad = sideDeck(A, /^Jinx|^Darius|^Garen/, 7);
    H.__rift.S.name = 'Hana'; A.__rift.S.name = 'Ari';
    H.__rift.S.tempDeck = hd; H.__rift.S.seat[0] = { src: 'temp' }; A.__rift.S.tempDeck = ad; A.__rift.S.seat[0] = { src: 'temp' };
    H.__rift.S.bo = 1; H.__rift.nav('play'); A.__rift.nav('play'); await wait(30);
    H.__rift.render(); click(H, '[data-act="host"]'); await wait(100);
    ok(has(H, '#bo3'), 'the room lobby offers best of 3 to the host');
    const bo = H.document.querySelector('#bo3'); bo.checked = true; bo.dispatchEvent(new H.Event('change', { bubbles: true })); await wait(20);
    ok(H.__rift.S.bo === 3, 'ticking it sets best of 3');
    A.__rift.S.joinCode = H.__rift.S.net.code; A.__rift.render(); click(A, '[data-act="join"]'); await wait(200);
    H.__rift.render(); A.__rift.render(); await wait(20);
    ok(/Best of 3/.test(A.document.querySelector('#app').textContent), 'the guest’s lobby says best of 3');
    const gd = H.__rift.S.net.guests[0] && H.__rift.S.net.guests[0].deck;
    ok(gd && gd.side.length === 4, 'the host receives the guest’s sideboard with their deck');
    click(H, '[data-act="hoststart"]'); await wait(250);
    const HS = H.__rift.S, AS = A.__rift.S;
    ok(HS.match && HS.match.game === 1, 'the room starts game 1 of 3');
    ok(AS.match && AS.match.wins.join() === '0,0' && has(A, '.matchbar'), 'the guest sees the match bar');
    const hbf1 = HS.G.bfs.map(b => H.RB.card(b.c).name);
    endGame(H, 1); await wait(150); A.__rift.renderGame();
    ok(HS.match.wins.join() === '0,1' && AS.match.wins.join() === '0,1', 'the guest’s win shows on both screens (' + HS.match.wins.join() + ' / ' + AS.match.wins.join() + ')');
    await until(() => has(H, '.endc') && has(A, '.endc'));
    ok(has(H, '.endc button.pri[disabled]') && /Waiting for Ari/.test(H.document.querySelector('.endc').textContent), 'the host’s Next game waits for the guest to sideboard');
    ok(has(A, '.endc [data-act="sbopen"]') && has(A, '.endc [data-act="sbready"]'), 'the guest gets Sideboard and Ready');
    ok(has(H, '.endc [data-act="sbopen"]'), 'the host can sideboard too');
    // a swap that breaks the rules is refused by the host
    const ep = AS.net.ep, hostPeer = AS.net.hostPeer;
    ep.send({ t: 'side', main: ad.main.slice(2), side: ad.side.concat(ad.main.slice(0, 2)).concat([ad.main[5]]) }, hostPeer); await wait(60);
    ok(HS.net.guests[0].deck.main.length === ad.main.length && !HS.match.ready[1], 'a swap that changes the deck size is refused');
    // the guest's real swap through the sheet
    click(A, '[data-act="sbopen"]'); await wait(20);
    const outCi = ad.main[0], inCi = ad.side[2];
    click(A, `#sheetPn [data-act="sb-out"][data-ci="${outCi}"]`); click(A, `#sheetPn [data-act="sb-in"][data-ci="${inCi}"]`); click(A, '#sheetPn [data-act="sb-done"]');
    await wait(150); H.__rift.renderGame(); A.__rift.renderGame();
    const g = HS.net.guests[0];
    ok(g.deck.main.includes(inCi) && g.deck.side.includes(outCi) && HS.match.ready[1], 'the host takes the guest’s swap and marks them ready');
    ok(has(H, '.endc [data-act="nextgame"]:not([disabled])'), 'the host’s Next game is ready');
    ok(/Waiting for the host to start game 2/.test(A.document.querySelector('.endc').textContent), 'the guest is told they’re waiting for the host');
    click(H, '[data-act="nextgame"]'); await wait(200);
    ok(HS.match.game === 2 && HS.G.chooserOpt === 0, 'game 2 starts with the host (the loser) choosing who goes first');
    { const hb2 = HS.G.bfs.map(b => H.RB.card(b.c).name); ok(hb2[0] !== hbf1[0] && hb2[1] !== hbf1[1], 'online game 2: neither player gets their game 1 battlefield again (' + hbf1.join('/') + ' → ' + hb2.join('/') + ')'); }
    ok(Object.values(HS.G.O).some(o => o.own === 1 && o.c === inCi), 'the guest’s sideboarded card is in game 2');
    ok(AS.match.game === 2 && AS.G && AS.G.win === null, 'the guest is in game 2');
    endGame(H, 0); await wait(150);
    ok(HS.match.wins.join() === '1,1' && AS.match.wins.join() === '1,1', 'one game each');
    await until(() => has(A, '.endc')); A.__rift.renderGame();
    // the guest just says ready, without changes
    click(A, '[data-act="sbready"]'); await wait(150); H.__rift.renderGame();
    ok(HS.match.ready[1] && has(H, '.endc [data-act="nextgame"]:not([disabled])'), 'Ready without changes lets the host go on');
    click(H, '[data-act="nextgame"]'); await wait(200);
    ok(HS.match.game === 3 && HS.G.chooserOpt === 1, 'game 3: the guest lost game 2 and chooses');
    ok(HS.match.used && HS.match.used[0].length === 2 && HS.match.used[1].length === 2 && !HS.G.bfs.some((b, i) => HS.match.used[i].includes(H.RB.card(b.c).name)), 'online game 3: a third battlefield for each player (' + JSON.stringify(HS.match.used) + ')');
    endGame(H, 1); await wait(150); H.__rift.renderGame(); A.__rift.renderGame();
    await until(() => has(H, '.endc [data-act="rematch"]'));
    ok(HS.match.wins.join() === '1,2' && /New match/.test(H.document.querySelector('.endc').textContent), 'after 1–2 the host is offered a new match');
    ok(/Match won/.test(A.document.querySelector('.endc').textContent), 'the guest sees they won the match');
    click(H, '[data-act="rematch"]'); await wait(250);
    ok(HS.match.game === 1 && HS.match.wins.join() === '0,0' && HS.net.guests[0].deck === HS.net.guests[0].deck0, 'a new match: 0–0 and everyone back to their original deck');
    ok(AS.match.game === 1 && AS.net.myDeck === AS.net.myDeck0, 'the guest’s deck is back to the original too');
  }
  const bad = errs.filter(e => !/Not implemented: (HTMLCanvasElement|window\.(scrollTo|open))|AudioContext/i.test(e));
  if (bad.length) console.log(bad.slice(0, 5).join('\n'));
  console.log(fails ? `${fails} FAILED · ERRORS ${bad.length}` : `all passed · ERRORS ${bad.length}`);
  process.exit(fails || bad.length ? 1 : 0);
})().catch(e => { console.log('CRASH', e.stack); process.exit(1); });
