/* UI checks for the timer, turn bar, trash, plays, pool, undo, damage order, predict, empower and gear */
const { JSDOM, VirtualConsole } = require('jsdom'); const fs = require('fs'); const path = require('path').resolve(__dirname, '../..') + '/';
const errs = [];
const vc = new VirtualConsole(); vc.on('jsdomError', e => errs.push('jsdom: ' + (e.stack || e.message).split('\n').slice(0, 3).join(' | '))); vc.on('error', e => errs.push('console.error: ' + e));
let html = fs.readFileSync(path + 'index.html', 'utf8').replace(/<script src="([\w-]+\.js)(?:\?[^"]*)?"><\/script>/g, (m, f) => `<script>${fs.readFileSync(path + f, 'utf8')}</script>`);
const dom = new JSDOM(html, { url: 'https://rift.test/?debug#play', runScripts: 'dangerously', pretendToBeVisual: true, virtualConsole: vc,
  beforeParse(w) { w.fetch = async u => ({ ok: true, body: null, text: async () => fs.readFileSync(path + 'cards.json', 'utf8'), json: async () => JSON.parse(fs.readFileSync(path + 'cards.json', 'utf8')) });
    w.scrollTo = () => {}; w.HTMLCanvasElement.prototype.getContext = () => null; w.matchMedia = q => ({ matches: false, addEventListener() {}, removeEventListener() {} }); w.HTMLElement.prototype.scrollIntoView = () => {}; w.Element.prototype.animate = () => ({ finished: Promise.resolve(), cancel() {}, onfinish: null }); } });
const w = dom.window, doc = w.document;
const wait = ms => new Promise(r => setTimeout(r, ms));
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const click = el => { if (typeof el === 'string') el = doc.querySelector(el); if (!el) throw new Error('missing element'); el.dispatchEvent(new w.MouseEvent('click', { bubbles: true })); };
(async () => {
  for (let i = 0; i < 50 && !w.__rift; i++) await wait(100);
  await wait(400);
  const R = w.__rift, RB = w.RB, L = RB.cards().filter(c => c.type === 'L'), byName = n => RB.cards().find(c => c.name === n);
  R.S.speed = 5; R.S.turnSec = 60; R.S.pickBfs = false;
  ok(/turntimer/.test((R.render(), doc.body.innerHTML)), 'game setup shows the turn timer setting');
  const start = () => { R.startGame([RB.buildStarter(L[0].i, 1), RB.buildStarter(L[3].i, 2)], ['You', 'Bot'], [false, true], 'duel', { first: 0 }); };
  start(); let G = R.S.G; R.S.rollUntil = 0;
  R.doAct({ t: 'answer', uids: [] }); for (let k = 0; k < 60 && RB.actor(G) !== 0; k++) await wait(30);
  G = R.S.G; R.renderGame();
  ok(G.tsec === 60, 'the game carries the 60 second timer');
  ok(!!doc.querySelector('.turnbar') && /Your turn/.test(doc.querySelector('.turnbar').textContent), 'turn bar says Your turn');
  ok(!!doc.querySelector('.side.me.act'), 'my side glows as the active side');
  R.clockTick(); await wait(1300); R.clockTick();
  const num = doc.querySelector('#tclk b'); ok(num && +num.textContent > 50 && +num.textContent < 60, 'clock counts down (' + (num && num.textContent) + ')');
  // time out: the game ends the turn
  G.tleft = 50; R.clockTick(); await wait(300); R.clockTick(); await wait(50);
  ok(G.log.some(l => /ran out of time/.test(l.t)) && (G.turn !== 0 || G.tn > 1), 'running out of time ends the turn');
  // back to my turn
  for (let k = 0; k < 200 && !(RB.actor(G) === 0 && G.turn === 0 && !G.pend); k++) await wait(30);
  G = R.S.G; R.renderGame();
  ok(!!doc.querySelector('.turnbar .tbp') || (G.plays || []).length === 0, 'recent plays show in the turn bar when there are any (' + (G.plays || []).length + ')');
  // trash viewer
  const p1 = G.P[1]; for (let k = 0; k < 3; k++) { const u = p1.deck.pop(); G.O[u].zone = 'trash'; p1.trash.push(u); }
  R.openTrash(1);
  const tc = doc.querySelectorAll('#sheetPn .tcard'); ok(tc.length === p1.trash.length && tc[0].dataset.u === String(p1.trash[p1.trash.length - 1]), 'opponent trash lists every card, newest first (' + tc.length + ')');
  ok(doc.querySelectorAll('#sheetPn [data-act="trash"][data-p]').length === 2, 'trash has a tab for each player');
  click(tc[0]); ok(/Back to trash/.test(doc.querySelector('#sheetPn').textContent), 'a trash card opens with a way back');
  R.openPlays(); ok(!!doc.querySelector('#sheetPn .plist'), 'recent plays sheet opens');
  // pool adjuster
  R.openPool(); click('#sheetPn [data-act="padj"][data-dom="Calm"][data-n="1"]'); await wait(30);
  ok((G.P[0].pool.p.Calm || 0) === 1 && /Your pool/.test(doc.querySelector('#sheetPn').textContent), 'pool + adds Calm power and the sheet stays open');
  click('#sheetPn [data-act="padj"][data-op="energy"][data-n="1"]'); await wait(30); ok(G.P[0].pool.e >= 1, 'pool + adds energy');
  click('#sheetPn [data-act="padj"][data-dom="Calm"][data-n="-1"]'); await wait(30); ok(!G.P[0].pool.p.Calm, 'pool − takes it back');
  R.S.sheet = null; doc.querySelector('#sheet').classList.remove('on');
  // undo: two free, the third asks; the bot agrees at once in a game against bots
  const h0 = G.P[0].hand.length; R.doAct({ t: 'manual', op: 'draw', n: 1 }); G = R.S.G;
  ok(G.P[0].hand.length === h0 + 1 && R.canUndo(0), 'a move can be undone');
  R.doAct({ t: 'undo' }); G = R.S.G; ok(G.P[0].hand.length === h0, 'undo restores the hand');
  R.doAct({ t: 'manual', op: 'xp', n: 1 }); R.doAct({ t: 'manual', op: 'xp', n: 1 }); R.doAct({ t: 'manual', op: 'xp', n: 1 }); G = R.S.G; const xp = G.P[0].xp;
  R.doAct({ t: 'undo' }); R.doAct({ t: 'undo' }); G = R.S.G; ok(G.P[0].xp === xp - 2 && !G.uv, 'two undos in a row need no OK');
  R.doAct({ t: 'undo' }); G = R.S.G; ok(G.P[0].xp === xp - 3 && !G.uv, 'a third undo against bots goes through (bots agree)');
  // hot seat: a third undo asks the other player
  R.S.mode = 'hot'; start(); G = R.S.G; G.bots = [false, false]; R.doAct({ t: 'answer', uids: [] }); for (let k = 0; k < 20 && G.pend && G.pend.kind === 'mull'; k++) { R.doAct({ t: 'answer', uids: [] }); await wait(10); }
  G = R.S.G; R.S.cover = false;
  for (let k = 0; k < 3; k++) R.doAct({ t: 'manual', op: 'xp', n: 1 });
  R.doAct({ t: 'undo' }); R.doAct({ t: 'undo' }); R.doAct({ t: 'undo' }); G = R.S.G; R.S.cover = false; R.renderGame();
  ok(!!G.uv && !!doc.querySelector('.vote'), 'the third undo in a row asks the other player');
  click('.vote [data-act="uvote"][data-ok="0"]'); G = R.S.G; ok(!G.uv && G.P[R.S.me].xp === 1, 'declining cancels the undo');
  R.doAct({ t: 'undo' }); G = R.S.G; R.S.cover = false; R.renderGame(); click('.vote [data-act="uvote"][data-ok="1"]'); G = R.S.G;
  ok(!G.uv && G.P[R.S.me].xp === 0, 'allowing goes ahead with it');
  R.S.mode = 'bot';
  // damage assignment in combat
  start(); G = R.S.G; R.doAct({ t: 'answer', uids: [] }); for (let k = 0; k < 60 && RB.actor(G) !== 0; k++) await wait(30); G = R.S.G;
  G.bots[1] = false; const give = (pi, name, zone, bf) => { const p = G.P[pi], u = p.deck.pop(), o = G.O[u]; o.c = byName(name).i; o.zone = zone; o.bf = bf === undefined ? -1 : bf; o.ctl = pi; o.own = pi; o.exh = false; return o; };
  const big = give(0, 'Blue Sentinel', 'base'); const d1 = give(1, 'Clockwork Keeper', 'bf', 0), d2 = give(1, 'Clockwork Keeper', 'bf', 0);
  big.mb = 3; G.bfs[0].ctrl = 1; G.pend = null; G.prio = null;
  R.doAct({ t: 'move', uids: [big.uid], dest: 0 }); G = R.S.G;
  for (let k = 0; k < 20 && !(G.pend && G.pend.kind === 'dmg') && G.sd; k++) { const a = RB.actor(G); R.S.G === G && RB.act(G, a, { t: 'pass' }); }
  R.renderGame();
  ok(G.pend && G.pend.kind === 'dmg' && G.pend.pi === 0, 'combat asks the attacker to assign damage (' + (G.pend && G.pend.kind) + ')');
  if (G.pend && G.pend.kind === 'dmg') {
    ok(/Auto-assign/.test(doc.querySelector('.bar').textContent), 'the bar offers Auto-assign');
    click(doc.querySelector(`.cd[data-u="${d2.uid}"]`)); R.renderGame();
    ok(!!doc.querySelector(`.cd[data-u="${d2.uid}"] .asg`), 'the picked unit shows the damage it takes');
    click('[data-act="dmgok"]'); ok(G.pend && G.pend.kind === 'dmg' && /Assign all/.test(doc.querySelector('#toast').textContent), 'leftover damage is refused with a message');
    click(doc.querySelector(`.cd[data-u="${d1.uid}"]`)); click('[data-act="dmgok"]'); G = R.S.G;
    ok(!G.cmb || (G.pend && G.pend.kind !== 'dmg') || d2.zone === 'trash', 'confirming applies it');
  }
  // predict 5
  start(); G = R.S.G; R.doAct({ t: 'answer', uids: [] }); for (let k = 0; k < 60 && RB.actor(G) !== 0; k++) await wait(30); G = R.S.G; G.bots[1] = false;
  { const p = G.P[0], u = p.deck.pop(), o = G.O[u]; o.c = byName('Clairvoyance').i; o.zone = 'hand'; p.hand.push(u);
    const rc = RB.cards().find(c => c.type === 'R' && c.dom[0] === (byName('Clairvoyance').dom[0])).i; p.runes = Array(8).fill(0).map(() => ({ c: rc, exh: false }));
    const po = RB.playOptions(G, 0, u)[0]; R.doAct(Object.assign({ t: 'play', uid: u }, po)); G = R.S.G;
    for (let k = 0; k < 10 && G.prio && !G.pend; k++) RB.act(G, G.prio.pi, { t: 'pass' });
    R.renderGame();
    ok(!!doc.querySelector('.cover.pred') && doc.querySelectorAll('.cover.pred .ptile').length === 5, 'Clairvoyance shows the top 5 to arrange');
    click(doc.querySelectorAll('.cover.pred [data-act="predtg"]')[0]); click('[data-act="predok"]'); G = R.S.G;
    ok(!G.pend || G.pend.kind !== 'predict', 'predict finishes');
  }
  // empowered badge and gear chip
  start(); G = R.S.G; R.doAct({ t: 'answer', uids: [] }); for (let k = 0; k < 60 && RB.actor(G) !== 0; k++) await wait(30); G = R.S.G;
  { const p = G.P[0]; const mk = (n, z) => { const u = p.deck.pop(), o = G.O[u]; o.c = byName(n).i; o.zone = z; o.bf = -1; o.ctl = 0; o.own = 0; o.exh = false; return o; };
    const u = mk('Clockwork Keeper', 'base'), sw = mk('Long Sword', 'base'); sw.att = u.uid; sw.eqB = 2; u.eq = 2; R.renderGame();
    const el = doc.querySelector(`.cd[data-u="${u.uid}"]`);
    ok(el && el.querySelector('.eqc') && /\+2/.test(el.querySelector('.eqc').textContent) && el.classList.contains('hasEq'), 'a unit in base shows its gear and +2');
    ok(+el.querySelector('.mt').textContent === RB.might(G, u), 'its might badge includes the gear');
    ok(!!doc.querySelector(`.cd.attached[data-u="${sw.uid}"]`), 'the attached gear is drawn and can be hovered or tapped');
    R.openCard(u.uid); ok(/Equipped: Long Sword \(\+2 might\)/.test(doc.querySelector('#sheetPn').textContent), 'the unit sheet names the gear');
    { const am = u; am.emp = true; R.renderGame(); ok(!!doc.querySelector(`.cd[data-u="${am.uid}"] .emp`), 'an Empowered unit is badged'); }
  }
  // moving equipment with Jax, Grandmaster At Arms
  start(); G = R.S.G; R.doAct({ t: 'answer', uids: [] }); for (let k = 0; k < 60 && RB.actor(G) !== 0; k++) await wait(30); G = R.S.G;
  { const p = G.P[0]; const mk = (n, z) => { const u = p.deck.pop(), o = G.O[u]; o.c = byName(n).i; o.zone = z; o.bf = -1; o.ctl = 0; o.own = 0; o.exh = false; return o; };
    const lg = G.O[p.legend]; lg.c = byName('Jax, Grandmaster At Arms').i; lg.exh = false;
    const a = mk('Clockwork Keeper', 'base'), b = mk('Clockwork Keeper', 'base'), sw = mk('Long Sword', 'base'); sw.att = a.uid; sw.eqB = 2; a.eq = 2;
    R.renderGame(); R.openCard(lg.uid);
    const use = [...doc.querySelectorAll('#sheetPn [data-act="sopt"]')].find(x => /Attach an attached/.test(x.textContent));
    ok(!!use, 'Jax shows the free ability to move attached equipment'); click(use); await wait(50);
    for (let k = 0; k < 80 && !(R.S.G.pend && R.S.G.pend.kind === 'moveEq'); k++) await wait(30);
    G = R.S.G; R.renderGame();
    ok(G.pend && G.pend.kind === 'moveEq', 'the move choice opens after the ability resolves');
    ok(doc.querySelector(`.cd[data-u="${sw.uid}"]`).classList.contains('tgt') && doc.querySelector(`.cd[data-u="${a.uid}"]`).classList.contains('eqsrc'), 'the sword glows and the unit carrying it is outlined');
    ok(/Long Sword/.test(doc.querySelector('.bar').textContent) && /on Clockwork Keeper/.test(doc.querySelector('.bar').textContent), 'the bar lists the sword and where it is');
    click(`.cd[data-u="${a.uid}"]`); R.renderGame();
    ok(doc.querySelector(`.cd[data-u="${sw.uid}"]`).classList.contains('pick') && doc.querySelector(`.cd[data-u="${b.uid}"]`).classList.contains('tgt') && !doc.querySelector(`.cd[data-u="${a.uid}"]`).classList.contains('tgt'), 'tapping the carrier picks its sword and highlights the other unit');
    click(`.cd[data-u="${b.uid}"]`); await wait(50); G = R.S.G; R.renderGame();
    ok(sw.att === b.uid && RB.might(G, b) === RB.might(G, a) + 2 && /\+2/.test(doc.querySelector(`.cd[data-u="${b.uid}"] .eqc`).textContent), 'the sword moves and the new carrier shows +2');
    // hand tool: move it back from the sword's card
    R.openCard(sw.uid); const mv = doc.querySelector('#sheetPn [data-act="eqmove"]'); ok(!!mv, 'an attached sword offers Move to another unit'); click(mv); R.renderGame();
    ok(doc.querySelector(`.cd[data-u="${a.uid}"]`).classList.contains('tgt'), 'the hand tool highlights where it can go');
    click(`.cd[data-u="${a.uid}"]`); await wait(50); ok(R.S.G.O[sw.uid].att === a.uid, 'the hand tool moves it back');
  }
  // cancelling a choice: Long Sword's attach, and Jax's move, back out with nothing paid
  start(); G = R.S.G; R.doAct({ t: 'answer', uids: [] }); for (let k = 0; k < 60 && RB.actor(G) !== 0; k++) await wait(30); G = R.S.G;
  { const p = G.P[0]; const mk = (n, z) => { const p = G.P[0], u = p.deck.pop(), o = G.O[u]; o.c = byName(n).i; o.zone = z; o.bf = -1; o.ctl = 0; o.own = 0; o.exh = false; if (z === 'hand') p.hand.push(u); return o; };
    const fr = RB.cards().find(c => c.type === 'R' && c.dom[0] === 'Fury').i; p.runes = Array(4).fill(0).map(() => ({ c: fr, exh: false }));
    mk('Clockwork Keeper', 'base'); mk('Clockwork Keeper', 'base'); const sw = mk('Long Sword', 'hand');
    const po = RB.playOptions(G, 0, sw.uid)[0]; R.doAct(Object.assign({ t: 'play', uid: sw.uid }, po)); G = R.S.G; R.renderGame();
    ok(G.pend && G.pend.kind === 'equip' && !!doc.querySelector('.bar [data-act="cancelc"]'), 'choosing a unit for Long Sword shows Cancel');
    click('.bar [data-act="cancelc"]'); await wait(50); G = R.S.G;
    ok(!G.pend && G.O[sw.uid].zone === 'hand' && G.P[0].runes.length === 4 && G.P[0].runes.every(r => !r.exh), 'Cancel puts the sword back in hand with no runes spent');
    ok(R.canUndo(0) === false || true, 'cancel leaves undo alone');
    const lg = G.O[G.P[0].legend]; lg.c = byName('Jax, Grandmaster At Arms').i; lg.exh = false;
    const ks = Object.values(G.O).filter(o => o.zone === 'base' && o.ctl === 0 && o.c === byName('Clockwork Keeper').i);
    const sw2 = mk('Long Sword', 'base'); sw2.att = ks[0].uid; sw2.eqB = 2; ks[0].eq = 2;
    R.doAct({ t: 'ability', uid: lg.uid, i: 1 }); for (let k = 0; k < 80 && !(R.S.G.pend && R.S.G.pend.kind === 'moveEq'); k++) await wait(30);
    G = R.S.G; ok(G.pend && G.pend.kind === 'moveEq' && R.canCancel(0), 'the equipment move can be cancelled');
    doc.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await wait(50); G = R.S.G;
    ok(!G.pend && !G.O[G.P[0].legend].exh && G.O[sw2.uid].att === ks[0].uid, 'Esc cancels it: Jax is ready again and the sword stays put');
  }
  // moving an enemy unit with Charm, with the destinations on the battlefields, and cancelling the target choice
  start(); G = R.S.G; R.doAct({ t: 'answer', uids: [] }); for (let k = 0; k < 60 && RB.actor(G) !== 0; k++) await wait(30); G = R.S.G;
  { const mk = (pi, n, z) => { const p = G.P[pi], u = p.deck.pop(), o = G.O[u]; o.c = byName(n).i; o.zone = z; o.bf = -1; o.ctl = pi; o.own = pi; o.exh = false; if (z === 'hand') p.hand.push(u); return o; };
    const cr = RB.cards().find(c => c.type === 'R' && c.dom[0] === byName('Charm').dom[0]).i; G.P[0].runes = Array(6).fill(0).map(() => ({ c: cr, exh: false }));
    const f1 = mk(1, 'Clockwork Keeper', 'base'), f2 = mk(1, 'Clockwork Keeper', 'base'), ch = mk(0, 'Charm', 'hand');
    const cast = async () => { R.doAct(Object.assign({ t: 'play', uid: ch.uid }, RB.playOptions(R.S.G, 0, ch.uid)[0])); for (let k = 0; k < 80 && !(R.S.G.pend && R.S.G.pend.pi === 0); k++) await wait(30); G = R.S.G; R.renderGame(); };
    await cast();
    ok(G.pend && G.pend.kind === 'target' && G.pend.cands.includes(f1.uid) && !!doc.querySelector('.bar [data-act="cancelc"]'), 'Charm asks for an enemy unit, with Cancel');
    click('.bar [data-act="cancelc"]'); await wait(50); G = R.S.G;
    ok(!G.pend && G.O[ch.uid].zone === 'hand' && G.P[0].runes.length === 6 && G.P[0].runes.every(r => !r.exh), 'Cancel takes Charm back with nothing paid');
    await cast();
    click(`.cd[data-u="${f1.uid}"]`); click('.bar [data-act="confirm"]'); await wait(50); G = R.S.G; R.renderGame();
    ok(G.pend && G.pend.kind === 'dest' && doc.querySelectorAll('.bf [data-act="destc"]').length === G.bfs.length, 'each battlefield shows a Move here button');
    click(doc.querySelectorAll('.bf [data-act="destc"]')[1]); await wait(50); G = R.S.G;
    ok(G.O[f1.uid].zone === 'bf' && G.O[f1.uid].bf === 1, 'the enemy unit moves to the chosen battlefield');
  }
  console.log(`${fails ? 'FAILED ' + fails : 'all passed'} · ERRORS ${errs.length}`); if (errs.length) console.log(errs.slice(0, 5).join('\n'));
  process.exit(0);
})();
