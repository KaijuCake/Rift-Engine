// How to play: the guide is optional (never opens by itself), chapters and glossary work, practice game tips show once each.
const { JSDOM, VirtualConsole } = require('jsdom'); const fs = require('fs'); const path = require('path').resolve(__dirname, '../..') + '/';
const errs = [];
const html = fs.readFileSync(path + 'index.html', 'utf8').replace(/<script src="([\w-]+\.js)(?:\?[^"]*)?"><\/script>/g, (m, f) => `<script>${fs.readFileSync(path + f, 'utf8')}</script>`);
const vc = new VirtualConsole(); vc.on('jsdomError', e => errs.push((e.stack || e.message).split('\n').slice(0, 3).join(' | ')));
const dom = new JSDOM(html, { url: 'https://rift.test/?debug#play', runScripts: 'dangerously', pretendToBeVisual: true, virtualConsole: vc,
  beforeParse(w) { w.scrollTo = () => {}; w.HTMLCanvasElement.prototype.getContext = () => null; w.fetch = async () => ({ ok: true, body: null, text: async () => fs.readFileSync(path + 'cards.json', 'utf8') });
    w.matchMedia = () => ({ matches: false, addEventListener() {} }); w.HTMLElement.prototype.scrollIntoView = () => {}; w.Element.prototype.animate = () => ({ finished: Promise.resolve(), cancel() {} }); } });
const w = dom.window, doc = w.document;
const wait = ms => new Promise(r => setTimeout(r, ms));
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const click = el => { if (typeof el === 'string') { const x = doc.querySelector(el); if (!x) throw new Error('missing ' + el); el = x; } el.dispatchEvent(new w.MouseEvent('click', { bubbles: true })); };
(async () => {
  for (let i = 0; i < 50 && !w.__rift; i++) await wait(100);
  await wait(400);
  const R = w.__rift, S = R.S, RB = w.RB;
  ok(S.view === 'play' && !doc.querySelector('#sheet.on') && !doc.querySelector('.lrn'), 'nothing opens by itself: Play screen, no guide, no sheet');
  ok(!S.coach, 'tips are off unless someone turns them on');
  ok(!!doc.querySelector('.nav [data-nav="learn"]'), 'How to play tab in the top bar');
  ok(!!doc.querySelector('.newhere [data-nav="learn"]'), 'gentle "New to Riftbound?" link on the Play screen');
  click('.nav [data-nav="learn"]'); await wait(20);
  ok(S.view === 'learn' && doc.querySelectorAll('.lrn-path').length === 3, 'guide home shows three ways in');
  ok(doc.querySelectorAll('.lrn-toc li').length === w.RiftLearn.CH.length, 'chapter list has every chapter (' + w.RiftLearn.CH.length + ')');
  click('[data-act="lrnquick"]'); await wait(10);
  ok(!doc.querySelector('#lrnquick').hidden && doc.querySelectorAll('#lrnquick li').length === 6, 'the 2-minute version opens in place');
  click('.lrn-toc [data-i="0"]'); await wait(10);
  ok(S.lrn.page === 0 && !!doc.querySelector('.lrn-short') && doc.querySelectorAll('.lrn-short li').length === 3, 'chapter 1 opens with a three-line summary');
  ok(doc.querySelectorAll('.lrn-more details').length >= 1 && ![...doc.querySelectorAll('.lrn-more details')].some(d => d.open), 'fine print starts collapsed');
  // every chapter renders and the Next button walks through all of them
  let walked = 1; for (let k = 0; k < 20; k++) { const nx = doc.querySelector('.lrn-nav .btn.pri[data-act="lrn"]'); if (!nx) break; click(nx); await wait(5); walked++; }
  ok(walked === w.RiftLearn.CH.length && S.lrn.page === w.RiftLearn.CH.length - 1, 'Next walks through every chapter (' + walked + ')');
  ok(!!doc.querySelector('.lrn-nav [data-act="lrnpractice"]'), 'last chapter ends with a practice-game button');
  ok(S.lrn.done.length === w.RiftLearn.CH.length, 'read chapters are remembered');
  // a keyword inside a chapter explains itself
  click('[data-act="lrnhome"]'); await wait(5); click('.lrn-toc [data-i="5"]'); await wait(5);
  const kw = doc.querySelector('.lrn-ch .kwl'); click(kw); await wait(5);
  ok(doc.querySelector('#toast').classList.contains('on') && doc.querySelector('#toast').textContent.startsWith(kw.dataset.k + ':'), 'tapping a keyword in a chapter shows its meaning');
  // glossary search
  click('[data-act="lrnhome"]'); await wait(5); click('[data-act="lrngloss"]'); await wait(5);
  const inp = doc.querySelector('#gsearch'); inp.value = 'tank'; inp.dispatchEvent(new w.Event('input', { bubbles: true }));
  const vis = [...doc.querySelectorAll('.gl > div')].filter(d => !d.hidden).map(d => d.querySelector('dt').textContent);
  ok(vis.includes('Tank') && vis.length < 5, 'glossary search narrows to Tank (' + vis.join(', ') + ')');
  inp.value = 'zzzz'; inp.dispatchEvent(new w.Event('input', { bubbles: true }));
  ok(!doc.querySelector('.gl-none').hidden, 'no-match message shows');
  // a direct link to #learn works
  R.nav('play'); w.location.hash = '#learn'; await wait(30); ok(S.view === 'learn', '#learn link opens the guide');
  // a normal game: no tips, but Rules is one tap away
  const L = RB.cards().filter(c => c.type === 'L');
  S.speed = 5; R.startGame([RB.buildStarter(L[0].i, 1), RB.buildStarter(L[3].i, 2)], ['You', 'Bot'], [false, true], 'duel', { first: 0, pickBfs: false });
  await wait(50); R.doAct({ t: 'answer', uids: [] }); for (let k = 0; k < 80 && S.G.phase !== 'main'; k++) await wait(20); R.renderGame();
  ok(!doc.querySelector('.coach'), 'a normal game shows no tips');
  click('.bar [data-act="tools"]'); await wait(5); ok(!!doc.querySelector('#toolsFloat [data-act="lrnsheet"]') && !!doc.querySelector('#toolsFloat [data-act="settings"]'), 'Tools has How to play and Settings');
  { const tf = doc.querySelector('#toolsFloat'); ok(tf && tf.style.left !== '' && tf.style.top !== '' && !doc.querySelector('#sheet').classList.contains('on'), 'Tools opens as a floating panel, not a sheet');
    click('#toolsFloat [data-act="man"][data-op="xp"][data-n="1"]'); await wait(5); ok(!!doc.querySelector('#toolsFloat'), 'Tools stays open after using a tool');
    click('#toolsFloat [data-act="toolsx"]'); await wait(5); ok(!doc.querySelector('#toolsFloat'), 'the ✕ closes Tools');
    click('.bar [data-act="tools"]'); await wait(5); }
  click('#toolsFloat [data-act="settings"]'); await wait(5); ok(!!doc.querySelector('#sheetPn #coachpref'), 'Settings has the tips switch');
  click('[data-act="lrnsheet"]'); await wait(5);
  ok(doc.querySelector('#sheet').classList.contains('on') && doc.querySelectorAll('#sheetPn .lrn-toc li').length === w.RiftLearn.CH.length, 'Rules opens the guide in a sheet without leaving the game');
  click('#sheetPn .lrn-toc [data-i="7"]'); await wait(5);
  ok(!!doc.querySelector('#sheetPn .lrn-ch') && S.view === 'game', 'a chapter reads inside the game');
  click('#sheetPn [data-act="close"]'); await wait(5);
  // card text keywords are tappable
  const G0 = S.G, withKw = Object.values(G0.O).find(o => o.own === 0 && /\[(Tank|Assault|Shield|Accelerate|Action|Reaction|Hidden)/.test(RB.card(o.c).text || ''));
  if (withKw) { R.openCard(withKw.uid); ok(!!doc.querySelector('#sheetPn .rt .kwl'), 'keywords on a card can be tapped for their meaning'); R.render && 0; }
  w.document.querySelector('#sheet').classList.remove('on'); S.sheet = null;
  // practice: tips show one at a time, once each
  S.G = null; S.lrn.page = null; R.nav('learn'); await wait(5); click('.lrn-path[data-act="lrnpractice"]'); await wait(50);
  const G = S.G;
  ok(S.view === 'game' && S.coach && G.tsec === 0 && G.bots[1] && !G.bots[0], 'practice game: vs bot, tips on, no turn timer');
  const seen = [];
  for (let k = 0; k < 400 && G.win === null && G.tn < 8; k++) {
    R.renderGame(); const c = doc.querySelectorAll('.coach');
    if (c.length > 1) { ok(false, 'two tips at once'); break; }
    if (c.length) { seen.push(S.tipNow); click('[data-act="tipok"]'); await wait(5); continue; }
    // play my side with the bot's choices
    if (RB.actor(G) === 0 && !G.bots[0]) { const a = RB.botAction(G, 0); if (a) R.doAct(a); }
    await wait(15);
  }
  ok(seen.length >= 3 && new Set(seen).size === seen.length, 'tips came up one at a time, each once: ' + seen.join(', '));
  ok(seen.includes('mull') && seen.includes('turn'), 'opening hand and first turn tips showed');
  // turn tips off from the tip itself
  S.tipSeen = []; G.pend = null; R.renderGame();
  // a tip only shows on the viewer's own decision, so wait for one if the bot is mid-turn (this used to fail now and then)
  for (let k = 0; k < 200 && !doc.querySelector('.coach [data-act="tipsoff"]') && G.win === null; k++) { S.tipSeen = []; await wait(20); R.renderGame(); }
  const tc = doc.querySelector('.coach [data-act="tipsoff"]'); if (tc) { click(tc); await wait(5); }
  ok(!S.coach && !doc.querySelector('.coach'), 'Turn off tips works and sticks');
  console.log(fails ? fails + ' failed' : 'all passed', '· ERRORS', errs.length); if (errs.length) console.log(errs.slice(0, 5).join('\n'));
  process.exit(0);
})();
