// Dec 31: the respond prompt (you can / can't respond, cards lit up), the chain laid out in order, and the recap after it resolves.
const { JSDOM, VirtualConsole } = require('jsdom'); const fs = require('fs'); const path = require('path').resolve(__dirname, '../..') + '/';
const errs = [];
const vc = new VirtualConsole(); vc.on('jsdomError', e => errs.push('jsdom: ' + (e.stack || e.message).split('\n').slice(0, 3).join(' | '))); vc.on('error', e => errs.push('console.error: ' + e));
const html = fs.readFileSync(path + 'index.html', 'utf8').replace(/<script src="([\w-]+\.js)(?:\?[^"]*)?"><\/script>/g, (m, f) => `<script>${fs.readFileSync(path + f, 'utf8')}</script>`);
const dom = new JSDOM(html, { url: 'https://rift.test/?debug#play', runScripts: 'dangerously', pretendToBeVisual: true, virtualConsole: vc,
  beforeParse(w) { w.fetch = async () => ({ ok: true, body: null, text: async () => fs.readFileSync(path + 'cards.json', 'utf8'), json: async () => JSON.parse(fs.readFileSync(path + 'cards.json', 'utf8')) });
    w.scrollTo = () => {}; w.HTMLCanvasElement.prototype.getContext = () => null; w.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} }); w.HTMLElement.prototype.scrollIntoView = () => {}; w.Element.prototype.animate = () => ({ finished: Promise.resolve(), cancel() {}, onfinish: null, addEventListener() {} }); } });
const w = dom.window;
const wait = ms => new Promise(r => setTimeout(r, ms));
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
(async () => {
  for (let i = 0; i < 50 && !w.__rift; i++) await wait(100);
  await wait(400);
  const R = w.__rift, RB = w.RB, L = RB.cards().filter(c => c.type === 'L');
  const byName = n => RB.cards().findIndex(c => c.name === n);
  const runeOf = d => RB.cards().findIndex(c => c.type === 'R' && c.dom[0] === d);
  const bar = () => (w.document.querySelector('#app .bar') || {}).textContent || '';
  async function game() {
    R.S.pickBfs = false; R.startGame([RB.buildStarter(L[0].i, 1), RB.buildStarter(L[1].i, 2)], ['You', 'Rival'], [false, false], 'duel', { first: 0 });
    const G = R.S.G; RB.act(G, 0, { t: 'answer', uids: [] }); RB.act(G, 1, { t: 'answer', uids: [] }); R.afterChange(); await wait(50);
    const give = (pi, name, zone) => { const p = G.P[pi], u = p.deck.pop(), o = G.O[u]; o.c = byName(name); o.zone = zone || 'hand'; o.own = pi; o.ctl = pi; o.exh = false; if (o.zone === 'hand') p.hand.push(u); return o; };
    return { G, give, runes: (pi, d, n) => { G.P[pi].runes = Array(n).fill(0).map(() => ({ c: runeOf(d), exh: false })); } };
  }
  const cast = (G, pi, o, tg) => { const os = RB.playOptions(G, pi, o.uid); RB.act(G, pi, Object.assign({ t: 'play', uid: o.uid }, os.find(x => !x.hide && !x.accel) || os[0])); if (G.pend && G.pend.kind === 'target' && G.pend.pi === pi) RB.act(G, pi, { t: 'answer', uids: [tg] }); };
  // 1) the rival plays a Reaction on your spell, and you have one too: you're told you can respond, and your card lights up
  { const { G, give, runes } = await game();
    const ray = give(0, 'Hextech Ray'); runes(0, RB.card(ray.c).dom[0], 4);
    const e = give(1, 'Clockwork Keeper', 'base'); e.zone = 'bf'; e.bf = 0;
    const ce = give(1, 'Combat Experience'); runes(1, RB.card(ce.c).dom[0], 3);
    const mine = give(0, 'Combat Experience'); G.P[0].runes.push(...Array(3).fill(0).map(() => ({ c: runeOf(RB.card(mine.c).dom[0]), exh: false })));
    cast(G, 0, ray, e.uid); cast(G, 1, ce, e.uid); R.afterChange(); await wait(30);
    ok(RB.actor(G) === 0 && /Rival played Combat Experience\. You can respond/.test(bar()), 'you are told at once that you can respond (' + bar().slice(0, 120) + ')');
    ok(/1 card you can play now is lit up/.test(bar()), 'the bar says how many of your cards are lit up');
    const el = w.document.querySelector(`#app .hand .cd[data-u="${mine.uid}"]`);
    ok(el && el.classList.contains('can') && w.document.querySelector('#app .bar.inprio'), 'your Reaction in hand is lit up for the response (' + (el && el.className) + ')');
    const rows = [...w.document.querySelectorAll('#app .chainp:not(.recap) li')].map(li => li.textContent);
    ok(rows.length === 2 && /^1First\s*Combat Experience/.test(rows[0].replace(/\s+/g, ' ').replace('1 First', '1First')) && /Last/.test(rows[1]) && /Hextech Ray/.test(rows[1]), 'the chain is laid out top first: Combat Experience first, Hextech Ray last (' + rows.map(r => r.slice(0, 40)).join(' | ') + ')');
    ok(/→ Clockwork Keeper/.test(rows.join(' ')), 'each item shows what it chose');
    R.doAct({ t: 'pass' }); await wait(30);
    for (let k = 0; k < 6 && (G.prio || G.chain.length); k++) { if (RB.actor(G) === 1) RB.act(G, 1, { t: 'pass' }); else if (RB.actor(G) === 0) R.doAct({ t: 'pass' }); R.afterChange(); await wait(20); }
    R.renderGame();
    const rec = [...w.document.querySelectorAll('#app .chainp.recap li')].map(li => li.textContent.replace(/\s+/g, ' '));
    ok(!G.chain.length && rec.length === 2 && /Combat Experience/.test(rec[0]) && /\+1 might/.test(rec[0]) && /Hextech Ray/.test(rec[1]) && /deals 3/.test(rec[1]), 'after it resolves, a recap says what happened in order (' + rec.map(r => r.slice(0, 60)).join(' | ') + ')');
    w.document.querySelector('#app .chainp.recap .chx').click(); await wait(20);
    ok(!w.document.querySelector('#app .chainp.recap'), 'the recap can be closed');
  }
  // 2) nothing to respond with: you're told so, and it passes by itself after a moment (the same wait as anyone's)
  { const { G, give, runes } = await game();
    const ray = give(0, 'Hextech Ray'); runes(0, RB.card(ray.c).dom[0], 4);
    const e = give(1, 'Clockwork Keeper', 'base'); e.zone = 'bf'; e.bf = 0;
    const ce = give(1, 'Combat Experience'); runes(1, RB.card(ce.c).dom[0], 3);
    cast(G, 0, ray, e.uid); cast(G, 1, ce, e.uid); R.afterChange(); await wait(30);
    ok(G.noResp === 0 && /You can’t respond/.test(bar()) && /goes ahead/.test(bar()), 'with nothing to play you are told you can’t respond (' + bar().slice(0, 120) + ')');
    ok(G.chain.length === 2, 'and nothing has resolved yet');
    await wait(1700);
    ok(G.chain.length === 0 || RB.actor(G) === 1, 'after a moment it passes by itself (chain ' + G.chain.length + ', actor ' + RB.actor(G) + ')');
    const V = RB.redact(G, 1); const G2 = R.S.G; G2.noResp = 0; const V2 = RB.redact(G2, 1), V3 = RB.redact(G2, 0); G2.noResp = null;
    ok(V2.noResp === null && V3.noResp === 0, 'the other player is never told that you had nothing to respond with');
  }
  // 3) phone-sized screen: the chain stays inside the bar and the bar stays on screen
  { w.innerWidth = 390; w.innerHeight = 844; w.dispatchEvent(new w.Event('resize'));
    const { G, give, runes } = await game();
    const ray = give(0, 'Hextech Ray'); runes(0, RB.card(ray.c).dom[0], 4);
    const e = give(1, 'Clockwork Keeper', 'base'); e.zone = 'bf'; e.bf = 0;
    const ce = give(1, 'Combat Experience'); runes(1, RB.card(ce.c).dom[0], 3);
    const mine = give(0, 'Combat Experience'); G.P[0].runes.push(...Array(3).fill(0).map(() => ({ c: runeOf(RB.card(mine.c).dom[0]), exh: false })));
    cast(G, 0, ray, e.uid); cast(G, 1, ce, e.uid); R.afterChange(); await wait(30);
    ok(w.document.querySelector('#app .bar .chainp') && /You can respond/.test(bar()), 'on a phone the chain and the prompt are in the bar at the bottom');
  }
  console.log((fails ? fails + ' failed' : 'all passed') + ' · ERRORS ' + errs.length); if (errs.length) console.log(errs.slice(0, 5).join('\n'));
  process.exit(fails || errs.length ? 1 : 0);
})();
