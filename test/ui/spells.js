// Spell animations and Baron Pit's place: every spell's effect runs without errors, and Baron Pit sits in the middle.
const { JSDOM, VirtualConsole } = require('jsdom'); const fs = require('fs'); const path = require('path').resolve(__dirname, '../..') + '/';
const errs = [];
const vc = new VirtualConsole(); vc.on('jsdomError', e => errs.push('jsdom: ' + (e.stack || e.message).split('\n').slice(0, 3).join(' | '))); vc.on('error', e => errs.push('console.error: ' + e)); vc.on('warn', e => errs.push('console.warn: ' + (e && e.stack || e)));
const html = fs.readFileSync(path + 'index.html', 'utf8').replace(/<script src="([\w-]+\.js)(?:\?[^"]*)?"><\/script>/g, (m, f) => `<script>${fs.readFileSync(path + f, 'utf8')}</script>`);
const dom = new JSDOM(html, { url: 'https://rift.test/?debug#play', runScripts: 'dangerously', pretendToBeVisual: true, virtualConsole: vc,
  beforeParse(w) { w.fetch = async () => ({ ok: true, body: null, text: async () => fs.readFileSync(path + 'cards.json', 'utf8'), json: async () => JSON.parse(fs.readFileSync(path + 'cards.json', 'utf8')) });
    w.scrollTo = () => {}; w.HTMLCanvasElement.prototype.getContext = () => null; w.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} }); w.HTMLElement.prototype.scrollIntoView = () => {}; w.Element.prototype.animate = () => ({ finished: Promise.resolve(), cancel() {}, onfinish: null }); } });
const w = dom.window;
const wait = ms => new Promise(r => setTimeout(r, ms));
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
(async () => {
  for (let i = 0; i < 50 && !w.__rift; i++) await wait(100);
  await wait(400);
  const R = w.__rift, RB = w.RB, L = RB.cards().filter(c => c.type === 'L');
  R.startGame([RB.buildStarter(L[0].i, 1), RB.buildStarter(L[3].i, 2)], ['You', 'Bot'], [false, true], 'duel', { first: 0 });
  const G = R.S.G; R.doAct({ t: 'answer', uids: [] }); for (let k = 0; k < 40 && RB.actor(G) !== 0; k++) await wait(30);
  R.renderGame();
  // every spell's animation runs, aimed at a unit, at nothing, and as a later hit
  const unit = Object.values(G.O).find(o => o.zone === 'legend'), seen = new Set(); let n = 0, thrown = [];
  const before = errs.length;
  for (const c of RB.cards()) {
    if (c.type !== 'S' || seen.has(c.name)) continue; seen.add(c.name); n++;
    const i = RB.cards().indexOf(c), op = ((c.fx.play || [])[0] || {}).op;
    for (const e of [{ k: 'spell', by: 0, c: i, op, tg: [unit.uid] }, { k: 'spell', by: 1, c: i, op, tg: [] }, { k: 'spell', by: 0, c: i, op, tg: [unit.uid], hit: true }]) {
      try { R.spellFx(e, null); } catch (er) { thrown.push(c.name + ': ' + er.message); }
    }
  }
  try { R.spellFx({ k: 'strike', by: 0, op: 'split', tg: [unit.uid] }, null, { style: 'blink', src: { left: 0, top: 0, width: 40, height: 56, right: 40, bottom: 56 }, noCast: true }); } catch (er) { thrown.push('strike: ' + er.message); }
  ok(n > 250 && !thrown.length && errs.length === before, `all ${n} spells play their animation without errors${thrown.length ? ': ' + thrown.slice(0, 3).join('; ') : ''}`);
  // Baron Pit joins in the middle of the battlefields
  G.bfs.push({ c: RB.cards().findIndex(c => c.name === 'Baron Pit'), owner: -1, ctrl: null, token: true }); R.renderGame();
  const order = [...w.document.querySelectorAll('#app .arena .bf')].map(el => +el.dataset.bfi);
  ok(order.length === 3 && order[1] === 2, 'Baron Pit sits between the two battlefields (' + order.join(',') + ')');
  R.S.layout = 'lanes'; R.renderGame();
  const order2 = [...w.document.querySelectorAll('#app .arena .bf')].map(el => +el.dataset.bfi);
  ok(order2[1] === 2, 'and in the Lanes layout too (' + order2.join(',') + ')');
  R.S.layout = 'classic';
  // Dec 11: a chain item's chosen target glows for both players, and the bar names it
  { const u = Object.values(G.O).find(o => o.own === 1 && o.zone === 'deck' && RB.card(o.c).type === 'U'); u.ctl = 1;
    u.zone = 'bf'; u.bf = 0; const hx = RB.cards().findIndex(c => c.name === 'Hextech Ray'); const sp = Object.values(G.O).find(o => o.own === 1 && o.zone === 'deck');
    const P0 = G.pend; G.pend = null; sp.c = hx; sp.zone = 'chain'; u.exh = false; G.chain.push({ uid: sp.uid, ctl: 1, here: -1, tgs: { 0: [u.uid] }, cid: 99 }); G.prio = { pi: 0, passes: 0 }; R.renderGame();
    const el = w.document.querySelector(`#app .cd[data-u="${u.uid}"]`);
    ok(el && el.classList.contains('chosen'), 'the targeted unit is marked as chosen on the board (' + (el ? el.className : 'no el') + ' actor ' + RB.actor(G) + ' bar ' + (w.document.querySelector('#app .bar') || {}).textContent + ')');
    ok(/It chose/.test(w.document.querySelector('#app .bar') ? w.document.querySelector('#app .bar').textContent : ''), 'the response bar names what the spell chose');
    G.chain.pop(); G.prio = null; G.pend = P0; sp.zone = 'deck'; u.zone = 'deck'; delete u.bf; R.renderGame(); }
  // Sett's question shows Save and Don't save buttons
  { const u = Object.values(G.O).find(o => o.ctl === 0 && o.zone === 'legend'); const P1 = G.pend;
    G.pend = { pi: 0, kind: 'target', what: 'settPick', cands: [u.uid], n: 1, upTo: true, label: 'Sett, The Boss: save it?' }; R.renderGame();
    const t = w.document.querySelector('#app .bar') ? w.document.querySelector('#app .bar').textContent : '';
    ok(/Save it/.test(t) && /Don.t save/.test(t), 'the Sett question offers Save it and Don’t save (' + t.slice(0, 80) + ')');
    G.pend = P1; R.renderGame(); }
  // Treasure Hoard draws as a golden battlefield
  { const th = RB.cards().findIndex(c => c.name === 'Treasure Hoard'); const old = G.bfs[0].c; G.bfs[0].c = th; R.renderGame();
    const b = w.document.querySelector('#app .bf[data-bfi="0"]');
    ok(b && b.classList.contains('goldbf') && b.querySelector('.tgold'), 'Treasure Hoard gets the gold look');
    G.bfs[0].c = old; R.renderGame(); }
  // Dec 12: moving an enemy unit (Charm...) can send it to its own base, and that base shows a Move here button
  { const e = Object.values(G.O).find(o => o.own === 1 && o.zone === 'deck' && RB.card(o.c).type === 'U'); const d1 = G.P[1].deck; d1.splice(d1.indexOf(e.uid), 1);
    e.zone = 'bf'; e.bf = 0; e.ctl = 1; const P1 = G.pend, pr = G.prio;
    G.prio = null; G.q.unshift({ op: 'pick', ctl: 0, here: -1 }); G.pend = { pi: 0, kind: 'dest', uid: e.uid, dests: ['base', 1], label: 'Charm: move it where?' }; R.renderGame();
    const btn = w.document.querySelector('#app .side.op .slot.base.destok .godest') || w.document.querySelector('#app .slot.base.destok .godest');
    const mine = w.document.querySelector('#app .side.me .slot.base.destok');
    ok(btn && /Move .* here/.test(btn.textContent) && !mine, "the enemy unit's own base gets a Move here button (" + (btn && btn.textContent) + ')');
    const bar = w.document.querySelector('#app .bar') ? w.document.querySelector('#app .bar').textContent : '';
    ok(/Bot.s base/.test(bar), 'the bar offers the enemy base too (' + bar.slice(0, 90) + ')');
    if (btn) btn.click(); await wait(60);
    ok(e.zone === 'base', 'pressing it moves the enemy unit to its base (zone ' + e.zone + ')');
    G.q.shift(); G.pend = P1; G.prio = pr; R.renderGame(); }
  console.log((fails ? fails + ' failed' : 'all passed') + ' · ERRORS ' + errs.length); if (errs.length) console.log(errs.slice(0, 5).join('\n'));
  process.exit(fails || errs.length ? 1 : 0);
})();
