// Spell animations and Baron Pit's place: every spell's effect runs without errors, and Baron Pit sits in the middle.
const { JSDOM, VirtualConsole } = require('jsdom'); const fs = require('fs'); const path = require('path').resolve(__dirname, '../..') + '/';
const errs = [];
const vc = new VirtualConsole(); vc.on('jsdomError', e => errs.push('jsdom: ' + (e.stack || e.message).split('\n').slice(0, 3).join(' | '))); vc.on('error', e => errs.push('console.error: ' + e)); vc.on('warn', e => errs.push('console.warn: ' + (e && e.stack || e)));
const html = fs.readFileSync(path + 'index.html', 'utf8').replace(/<script src="(\w+\.js)"><\/script>/g, (m, f) => `<script>${fs.readFileSync(path + f, 'utf8')}</script>`);
const dom = new JSDOM(html, { url: 'https://rift.test/?debug#play', runScripts: 'dangerously', pretendToBeVisual: true, virtualConsole: vc,
  beforeParse(w) { w.fetch = async () => ({ ok: true, body: null, text: async () => fs.readFileSync(path + 'cards.json', 'utf8'), json: async () => JSON.parse(fs.readFileSync(path + 'cards.json', 'utf8')) });
    w.scrollTo = () => {}; w.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} }); w.HTMLElement.prototype.scrollIntoView = () => {}; w.Element.prototype.animate = () => ({ finished: Promise.resolve(), cancel() {}, onfinish: null }); } });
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
  console.log((fails ? fails + ' failed' : 'all passed') + ' · ERRORS ' + errs.length); if (errs.length) console.log(errs.slice(0, 5).join('\n'));
  process.exit(fails || errs.length ? 1 : 0);
})();
