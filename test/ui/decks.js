// Deck builder: the card glossary's filters, adding cards with a chosen copy count, routing by card type and the copy limits.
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
  const R = w.__rift, RB = w.RB, D = w.document, $ = s => D.querySelector(s);
  w.localStorage.removeItem('rift.bdraft');
  R.nav('decks'); await wait(50);
  ok(!!$('#glgrid') && !!$('#bdeck'), 'Decks opens on the builder: glossary and deck side by side');
  const tiles = () => [...D.querySelectorAll('#glgrid .gc[data-ci]')].map(e => RB.card(+e.dataset.ci));
  const set = (id, v) => { const el = $(id); el.value = v; el.dispatchEvent(new w.Event('change', { bubbles: true })); };
  const click = sel => { const el = $(sel); el.dispatchEvent(new w.MouseEvent('click', { bubbles: true })); };
  const kinds = { legend: c => c.type === 'L', champion: c => c.type === 'U' && c.sup === 'Champion', unit: c => c.type === 'U' && c.sup !== 'Champion', spell: c => c.type === 'S', gear: c => c.type === 'G', equip: c => c.type === 'G' && /\[Equip\]/i.test(c.text), signature: c => c.sup === 'Signature', bf: c => c.type === 'B', rune: c => c.type === 'R' };
  for (const [k, f] of Object.entries(kinds)) { set('#gltype', k); const t = tiles(); ok(t.length > 0 && t.every(f) && t.every(c => c.sup !== 'Token'), `card type filter "${k}" shows only those cards (${t.length})`); }
  set('#gltype', 'all'); set('#glmight', '4'); ok(tiles().length && tiles().every(c => c.type === 'U' && c.m === 4), 'might filter shows units with that might');
  set('#glmight', '8+'); ok(tiles().length && tiles().every(c => c.m >= 8), 'might 8+ works');
  set('#glmight', ''); click('[data-act="gl-dom"][data-v="Fury"]'); ok(tiles().length && tiles().every(c => c.dom.includes('Fury')), 'rune type filter shows Fury cards');
  set('#gltype', 'rune'); ok(tiles().length === 1 && tiles()[0].name === 'Fury Rune', 'and with Runes picked, just the Fury rune');
  click('[data-act="gl-clear"]'); ok(R.S.gl.dom.length === 0 && R.S.gl.type === 'all', 'clear filters resets them');
  const q = $('#glq'); q.value = 'Baron'; q.dispatchEvent(new w.Event('input', { bubbles: true })); ok(tiles().length && tiles().every(c => /baron/i.test(c.name + c.text + c.tags.join(' '))), 'search finds cards by name or text');
  q.value = ''; q.dispatchEvent(new w.Event('input', { bubbles: true }));
  // build: legend, then cards with copy counts
  const L = RB.cards().find(c => c.type === 'L' && /^Ahri/.test(c.name)), tag = L.tags[0];
  const plus = ci => $(`#glgrid .gcadd[data-ci="${ci}"]`) ? click(`#glgrid .gcadd[data-ci="${ci}"]`) : null;
  set('#gltype', 'legend'); plus(L.i); ok(R.S.bd.legend === L.i, 'a legend goes to the legend slot');
  const champ = RB.cards().find(c => c.type === 'U' && c.sup === 'Champion' && c.tags.includes(tag));
  click('[data-act="gl-n"][data-v="3"]'); set('#gltype', 'champion'); plus(champ.i);
  ok(R.S.bd.champ === champ.i && R.S.bd.main.filter(i => i === champ.i).length === 2, 'three copies of the legend’s champion: one chosen champion, two in the main deck');
  plus(champ.i); ok(R.S.bd.main.filter(i => i === champ.i).length === 2, 'no fourth copy');
  const unit = RB.cards().find(c => c.type === 'U' && !c.sup && c.dom.every(d => L.dom.includes(d)));
  const n = $('#gln'); n.value = '2'; n.dispatchEvent(new w.Event('input', { bubbles: true }));
  set('#gltype', 'unit'); set('#glfit', ''); $('#glfit').checked = true; $('#glfit').dispatchEvent(new w.Event('change', { bubbles: true }));
  ok(tiles().every(c => c.dom.every(d => L.dom.includes(d))), 'only cards my legend can use');
  plus(unit.i); ok(R.S.bd.main.filter(i => i === unit.i).length === 2, 'a typed copy count of 2 adds two');
  const rune = RB.cards().find(c => c.type === 'R' && c.dom[0] === L.dom[0]), n2 = $('#gln'); n2.value = '12'; n2.dispatchEvent(new w.Event('input', { bubbles: true }));
  set('#gltype', 'rune'); plus(rune.i); plus(rune.i); ok(R.S.bd.runes.length === 12, 'runes stop at 12 (' + R.S.bd.runes.length + ', n ' + R.S.gl.n + ', tiles ' + tiles().map(c => c.name) + ')');
  set('#gltype', 'bf'); const bfs = tiles().slice(0, 4); bfs.forEach(c => plus(c.i)); ok(R.S.bd.bfs.length === 3, 'battlefields stop at 3');
  // the deck pane, taking out, and handing the deck on
  ok(/Main deck/.test($('#bdeck').textContent) && /12\/12/.test($('#bdeck').textContent) && /3\/3/.test($('#bdeck').textContent), 'the deck pane shows the counts');
  click(`#bdeck .bdb[data-act="bd-minus"][data-ci="${unit.i}"]`); ok(R.S.bd.main.filter(i => i === unit.i).length === 1, 'the minus button takes a copy out');
  ok(JSON.parse(w.localStorage.getItem('rift.bdraft')).main.length === R.S.bd.main.length, 'the draft is kept in the browser');
  click('[data-act="bd-use"]'); ok(R.S.preview && R.S.preview.legend === L.i && /Play with it/.test($('#pv').textContent), 'Use this deck hands it to the deck panel with Play, Save and Copy');
  click('[data-act="deck-tab"][data-v="import"]'); ok(!!$('#dtext') && !$('#glgrid'), 'the Import tab still works');
  click('[data-act="pv-edit"]'); ok(!!$('#glgrid') && R.S.bd.legend === L.i, 'Edit in builder brings a deck back into the builder');
  console.log((fails ? fails + ' failed' : 'all passed') + ' · ERRORS ' + errs.length); if (errs.length) console.log(errs.slice(0, 5).join('\n'));
  process.exit(fails || errs.length ? 1 : 0);
})();
