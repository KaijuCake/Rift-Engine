const { JSDOM, VirtualConsole } = require('jsdom'); const fs = require('fs'); const path = require('path').resolve(__dirname, '../..') + '/';
const errs = [];
const vc = new VirtualConsole(); vc.on('jsdomError', e => errs.push('jsdom: ' + (e.stack || e.message).split('\n').slice(0,3).join(' | '))); vc.on('error', e => errs.push('console.error: ' + e));
let html = fs.readFileSync(path + 'index.html', 'utf8').replace(/<script src="([\w-]+\.js)(?:\?[^"]*)?"><\/script>/g, (m, f) => `<script>${fs.readFileSync(path + f, 'utf8')}</script>`);
const dom = new JSDOM(html, { url: 'https://rift.test/?debug#play', runScripts: 'dangerously', pretendToBeVisual: true, virtualConsole: vc,
  beforeParse(w) { w.fetch = async u => ({ ok: true, body: null, text: async () => fs.readFileSync(path + 'cards.json', 'utf8'), json: async () => JSON.parse(fs.readFileSync(path + 'cards.json', 'utf8')) });
    w.scrollTo = () => {}; w.HTMLCanvasElement.prototype.getContext = () => null; w.matchMedia = q => ({ matches: false, addEventListener() {}, removeEventListener() {} }); w.HTMLElement.prototype.scrollIntoView = () => {}; w.Element.prototype.animate = () => ({ finished: Promise.resolve(), cancel() {}, onfinish: null }); } });
const w = dom.window;
const wait = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  for (let i = 0; i < 50 && !w.__rift; i++) await wait(100);
  await wait(500);
  const R = w.__rift; if (!R) { console.log('no hook', errs); return; }
  const RB = w.RB, L = RB.cards().filter(c => c.type === 'L');
  const click = sel => { const el = w.document.querySelector(sel); if (!el) throw new Error('missing ' + sel); el.dispatchEvent(new w.MouseEvent('click', { bubbles: true })); };
  // setup screen renders format chips and 4 seats
  R.S.mode = 'bot'; R.render(); click('[data-fmt="ffa4"]');
  console.log('seats shown for ffa4:', w.document.querySelectorAll('select[data-seat]').length);
  for (const [fmt, n, f] of [['duel', 2, 'duel'], ['ffa3', 3, 'ffa'], ['ffa4', 4, 'ffa'], ['2v2', 4, '2v2']]) {
    R.S.format = fmt; R.S.pickBfs = fmt === 'ffa3'; R.S.speed = 5;
    const decks = Array.from({ length: n }, (x, i) => RB.buildStarter(L[i * 3].i, i + 1));
    R.startGame(decks, Array.from({ length: n }, (x, i) => i ? 'Bot ' + i : 'You'), Array.from({ length: n }, (x, i) => i > 0), f);
    const G = R.S.G;
    const doc = w.document;
    console.log(fmt, 'phase', G.phase, 'pend', G.pend && G.pend.kind, 'bfpick tiles', doc.querySelectorAll('.bftile').length, 'dice', doc.querySelectorAll('.die').length);
    if (G.pend && G.pend.kind === 'bfpick') click('.bftile');
    // the roll
    R.S.rollUntil = 0; R.renderGame();
    if (G.pend && G.pend.kind === 'first' && G.pend.pi === 0) { const b = doc.querySelectorAll('[data-act="gofirst"]'); console.log('  first buttons', b.length); b[0].dispatchEvent(new w.MouseEvent('click', { bubbles: true })); }
    for (let k = 0; k < 40 && G.pend && G.pend.kind !== 'mull'; k++) await wait(20);
    if (G.pend && G.pend.kind === 'mull' && G.pend.pi === 0) click('[data-act="mull"]');
    await wait(200);
    console.log('  opp panels', doc.querySelectorAll('.side.op').length, 'bfs', doc.querySelectorAll('.bf').length, 'hasart', doc.querySelectorAll('.bf.hasart').length, 'my runes buttons', doc.querySelectorAll('.runes button.rn').length, 'drop targets', doc.querySelectorAll('[data-drop]').length);
    // let bots play my seat for a while to exercise rendering
    G.bots[0] = true; for (let k = 0; k < 400 && G.win === null && G.tn < 6; k++) { await wait(20); }
    console.log('  after autoplay turn', G.tn, 'win', G.win, 'errors so far', errs.length);
    G.bots[0] = false;
  }
  // rune pooling via UI
  { const decks = [RB.buildStarter(L[0].i, 1), RB.buildStarter(L[3].i, 2)]; R.startGame(decks, ['You', 'Bot'], [false, true], 'duel', { first: 0 });
    const G = R.S.G; R.doAct({ t: 'answer', uids: [] }); for (let k = 0; k < 40 && RB.actor(G) !== 0; k++) await wait(30);
    R.renderGame(); const rb = w.document.querySelector('.runes button.rn'); console.log('rune button', !!rb, 'actor', RB.actor(G), 'runes', G.P[0].runes.length);
    if (rb) { rb.dispatchEvent(new w.MouseEvent('click', { bubbles: true })); const b = w.document.querySelector('[data-act="rpool"][data-m="exh"]'); console.log('rune sheet exh button', !!b); if (b) b.dispatchEvent(new w.MouseEvent('click', { bubbles: true })); console.log('pool e', G.P[0].pool.e, 'pool shown', !!w.document.querySelector('.side.me .pool')); }
    // hand tools hidden on opponent card
    const foe = Object.values(G.O).find(o => o.own === 1 && o.zone === 'legend'); R.openCard(foe.uid); console.log('tools on foe legend?', !!w.document.querySelector('#sheetPn [data-act="man"]'));
    const mine = Object.values(G.O).find(o => o.own === 0 && o.zone === 'hand'); R.openCard(mine.uid); console.log('tools on my hand card?', !!w.document.querySelector('#sheetPn [data-act="man"]'));
    // Baron Nashor: plays its burrow animation and sound, Baron Pit glows
    {
      let sounds = 0; const any = () => new Proxy(function () {}, { get: (t, k) => (k === 'getChannelData' ? () => new Float32Array(64) : k === 'state' ? 'running' : k === 'currentTime' || k === 'sampleRate' ? 44100 : any()), apply: () => any(), construct: () => any(), set: () => true });
      w.AudioContext = function () { sounds++; return any(); };
      const p0 = G.P[0], u = p0.deck.pop(), o = G.O[u]; o.c = RB.cards().find(c => c.name === 'Baron Nashor').i; o.zone = 'hand'; p0.hand.push(u);
      const runeC = RB.cards().find(c => c.type === 'R' && c.dom[0] === (RB.card(o.c).dom[0] || 'Fury')).i; p0.runes = Array(12).fill(0).map(() => ({ c: runeC, exh: false }));
      G.pend = null; G.prio = null; G.sd = null; R.renderGame();
      const po = RB.playOptions(G, 0, u); console.log('baron play options', po.length);
      if (po.length) { R.doAct(Object.assign({ t: 'play', uid: u }, po[0])); await wait(80); R.renderGame(); }
      console.log('baron fx layer', !!w.document.querySelector('.fxl'), 'void pit', !!w.document.querySelector('.bf.voidpit'), 'audio ctx', sounds);
    }
    // Elder Dragon: flies in, lands on his card, then burns the enemy units his play damage hits
    {
      await wait(3200); const p0 = G.P[0], u = p0.deck.pop(), o = G.O[u]; o.c = RB.cards().find(c => c.name === 'Elder Dragon').i; o.zone = 'hand'; p0.hand.push(u);
      const runeC = RB.cards().find(c => c.type === 'R' && c.dom[0] === 'Body').i; p0.runes = Array(12).fill(0).map(() => ({ c: runeC, exh: false }));
      const kad = RB.cards().find(c => c.name === 'Kadregrin the Infernal'), foes = [];
      for (const where of ['base', 0]) { const q = G.P[1], u2 = q.deck.pop(), o2 = G.O[u2]; o2.c = kad.i; o2.own = 1; o2.ctl = 1; o2.exh = false; o2.dmg = 0; if (where === 'base') o2.zone = 'base'; else { o2.zone = 'bf'; o2.bf = 0; } foes.push(o2); }
      G.pend = null; G.prio = null; G.sd = null; G.turn = 0; G.phase = 'main'; R.renderGame();
      const po = RB.playOptions(G, 0, u); R.doAct(Object.assign({ t: 'play', uid: u }, po[0])); await wait(60);
      console.log('elder dragon flying', !!w.document.querySelector('.drgfx .drg'), 'card held back', !!R.S.elderHide);
      for (let k = 0; k < 6 && G.pend && G.pend.pi === 0; k++) { R.doAct({ t: 'answer', uids: G.pend.cands.slice(0, 1) }); await wait(30); }
      for (let k = 0; k < 10 && (G.prio || G.pend); k++) { if (G.prio && G.prio.pi === 0) R.doAct({ t: 'pass' }); await wait(60); }
      console.log('elder burns', foes.map(f => f.zone).join(','), 'burn cards on screen', w.document.querySelectorAll('.burnc').length, 'vfx', (G.vfx || []).map(e => e.k).join(','));
      await wait(3800); console.log('dragon landed', !w.document.querySelector('.drgfx'), 'hide cleared', !R.S.elderHide);
    }
    // best of 3: win and next game
    R.S.match = { bo: 3, wins: [0, 0], game: 1 }; R.S.lastDecks = { decks, names: ['You', 'Bot'], bots: [false, true], format: 'duel' };
    G.win = 1; R.S.G = G; R.renderGame(); await wait(50);
    const ng = w.document.querySelector('[data-act="nextgame"]'); console.log('next game button', !!ng);
    w.__rift.S.G.matchCounted = false; // loop counts
  }
  console.log('ERRORS', errs.length); errs.slice(0, 10).forEach(e => console.log(e));
  process.exit(0);
})();
