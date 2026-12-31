// The color theme (theme.js): any pick stays readable, the CSS default matches the script, and the wheel, sliders, code box and swatches all agree.
const { JSDOM, VirtualConsole } = require('jsdom'); const fs = require('fs'); const path = require('path').resolve(__dirname, '../..') + '/';
const errs = [], html = fs.readFileSync(path + 'index.html', 'utf8').replace(/<script src="([\w-]+\.js)(?:\?[^"]*)?"><\/script>/g, (m, f) => `<script>${fs.readFileSync(path + f, 'utf8')}</script>`);
const wait = ms => new Promise(r => setTimeout(r, ms)); let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const boot = async saved => {
  const vc = new VirtualConsole(); vc.on('jsdomError', e => errs.push((e.stack || e.message).split('\n').slice(0, 3).join(' | ')));
  const dom = new JSDOM(html, { url: 'https://rift.test/?debug#play', runScripts: 'dangerously', pretendToBeVisual: true, virtualConsole: vc, beforeParse(w) {
    if (saved) w.localStorage.setItem('rift.theme', saved);
    w.scrollTo = () => {}; w.HTMLCanvasElement.prototype.getContext = () => null; w.fetch = async () => ({ ok: true, body: null, text: async () => fs.readFileSync(path + 'cards.json', 'utf8') });
    w.matchMedia = () => ({ matches: false, addEventListener() {} }); w.HTMLElement.prototype.scrollIntoView = () => {}; w.Element.prototype.animate = () => ({ finished: Promise.resolve(), cancel() {} }); } });
  for (let i = 0; i < 50 && !dom.window.__rift; i++) await wait(100); await wait(300); return dom.window;
};
(async () => {
  let w = await boot(), doc = w.document, T = w.eval('RiftTheme'); const css = fs.readFileSync(path + 'arena-preview.css', 'utf8'), root = /:root \{[\s\S]*?\n\}/.exec(css)[0];
  const P = T.palette(T.DEFAULT), off = Object.keys(P).filter(k => (new RegExp(`--${k}: ([^;]+);`).exec(root) || [])[1] !== P[k]);
  ok(!off.length, 'the default in arena-preview.css is what theme.js makes of nexus blue' + (off.length ? ': ' + off : ''));
  ok(T.color === T.DEFAULT && !doc.documentElement.style.getPropertyValue('--acc'), 'a first visit gets nexus blue');
  // every hue and strength on the wheel, text on what it sits on
  const need = [['ink', 'panel', 7], ['ink', 'panel2', 7], ['mute', 'panel', 4.5], ['mute', 'panel2', 4.5], ['mute', 'felt', 4.5], ['mute', 'bg', 4.5], ['acc', 'panel', 4.5], ['acc', 'panel2', 4.5], ['accInk', 'acc', 4.5], ['accInk', 'arena-highlight', 4.5], ['arena-highlight', 'arena-action', 4.5], ['arena-highlight', 'arena-green', 4.5], ['ink', 'arena-action', 4.5], ['mute', 'arena-action', 4.5], ['arena-edge', 'panel', 3]];
  let bad = '', low = 99, seats = ''; for (let h = 0; h < 360; h += 4) for (let s = 0; s <= 10; s++) { const c = T.fromWheel(h, s / 10), p = T.palette(c); for (const [a, b, n] of need) { const x = T.contrast(p[a], p[b]); if (n === 4.5) low = Math.min(low, x); if (x < n) bad = bad || `${c} ${a} on ${b} ${x.toFixed(2)}`; } const q = [p.warn, p.foe2, p.foe3, p.ally]; if (new Set(q).size < 4) seats = c; }
  ok(!bad, `text is readable for 990 colors around the wheel (lowest ${low.toFixed(2)} to 1)` + (bad ? ': ' + bad : '')); ok(!seats, 'four different colors for the other seats, whatever the theme');
  ok(T.palette('#ff3b2f').warn !== T.palette(T.DEFAULT).warn && T.palette(T.DEFAULT).ally !== '#3b82d6', 'a seat that would look like yours changes color');
  let round = 0; for (let h = 0; h < 360; h += 5) for (const s of [.2, .6, 1]) { const q = T.toWheel(T.fromWheel(h, s)), d = Math.abs((q.hue - h + 540) % 360 - 180); round = Math.max(round, d, Math.abs(q.str - s) * 50); } ok(round <= 2, 'a color and its place on the wheel match both ways');
  ok(T.clean('#ABC') === '#aabbcc' && T.clean(' 38B0FF ') === '#38b0ff' && T.clean('blue') === null && T.clean('') === null && T.clean('#12345') === null, 'color codes with or without #, short or long; anything else is refused');
  // Settings > Theme
  const click = s => { const x = doc.querySelector(s); if (!x) throw new Error('missing ' + s); x.dispatchEvent(new w.MouseEvent('click', { bubbles: true })); }, $ = s => doc.querySelector(s), saved = () => JSON.parse(w.localStorage.getItem('rift.theme')), acc = () => doc.documentElement.style.getPropertyValue('--acc');
  click('.nav .gear'); click('#tab-theme');
  ok($('#thmName').textContent === 'Nexus blue' && $('.swatch[aria-pressed=true]').textContent.trim() === 'Nexus blue', 'Settings names the color in use');
  click('.swatch[data-v="#ffc23c"]'); ok(saved() === '#ffc23c' && acc() === T.palette('#ffc23c').acc && $('#thmHex').value === '#ffc23c' && $('.swatch[aria-pressed=true]').dataset.v === '#ffc23c', 'a ready-made color applies and is saved');
  const hue = $('#thmHue'); hue.value = 280; hue.dispatchEvent(new w.Event('input', { bubbles: true })); ok(Math.abs(T.toWheel(saved()).hue - 280) <= 1 && $('#thmHex').value === saved() && !$('.swatch[aria-pressed=true]'), 'the Color slider turns the hue');
  const str = $('#thmStr'); str.value = 0; str.dispatchEvent(new w.Event('input', { bubbles: true })); ok(saved() === '#ffffff' && hue.value === '280', 'Strength at 0 is silver, and the hue is kept'); str.value = 100; str.dispatchEvent(new w.Event('input', { bubbles: true })); ok(Math.abs(T.toWheel(saved()).hue - 280) <= 1, 'so turning it back up returns the same color');
  const hex = $('#thmHex'); hex.value = 'nope'; hex.dispatchEvent(new w.Event('input', { bubbles: true })); ok(hex.getAttribute('aria-invalid') === 'true', 'a wrong code is marked'); hex.dispatchEvent(new w.Event('change', { bubbles: true })); ok(T.clean(hex.value) === T.color, 'and put back'); hex.value = '#0F8'; hex.dispatchEvent(new w.Event('change', { bubbles: true })); ok(saved() === '#00ff88', 'a short code works');
  const wh = $('#wheel'); wh.getBoundingClientRect = () => ({ left: 100, top: 100, width: 200, height: 200 }); const ev = (n, x, y, t) => { const e = new w.MouseEvent(n, { bubbles: true, cancelable: true, clientX: x, clientY: y }); Object.defineProperty(e, 'pointerId', { value: 1 }); (t || wh).dispatchEvent(e); };
  ev('pointerdown', 300, 200); ok(Math.abs(T.toWheel(T.color).hue - 90) <= 1 && saved() === '#00ff88', 'pressing the wheel recolors the page'); ev('pointermove', 200, 420, doc); ok(T.toWheel(T.color).hue === 180 && T.toWheel(T.color).str === 1, 'dragging past the rim stays on the rim'); ev('pointerup', 200, 420, doc); ok(saved() === T.color, 'letting go saves it'); ev('pointermove', 200, 100, doc); ok(T.toWheel(T.color).hue === 180, 'and the drag is over');
  click('#tab-help'); click('[data-act="setreset"]'); click('[data-act="setreset"]'); ok(T.color === T.DEFAULT, 'Restore default settings brings back nexus blue');
  w.close(); w = await boot('"#a77bff"'); ok(w.eval('RiftTheme').color === '#a77bff' && w.document.documentElement.style.getPropertyValue('--acc') && w.document.querySelector('meta[name="theme-color"]').content === w.eval('RiftTheme').vars.felt, 'a saved color is there on the next visit, browser bar included');
  w.close(); w = await boot('{"x":'); ok(w.eval('RiftTheme').color === '#38b0ff', 'a broken saved value falls back to the default');
  console.log(fails ? fails + ' FAILED' : 'all passed', '· ERRORS', errs.length); errs.slice(0, 5).forEach(e => console.log(e)); process.exit(fails || errs.length ? 1 : 0);
})().catch(e => { console.log('CRASH', e); process.exit(1); });
