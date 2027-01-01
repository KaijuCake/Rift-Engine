// Painted effects: every scene runs on a stand-in canvas without errors, every picture it asks for exists in the sheets,
// and with Animations off nothing is loaded or drawn.
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom'); const fs = require('fs'); const path = require('path').resolve(__dirname, '../..') + '/';
class Offline extends ResourceLoader { fetch() { return null; } }
const errs = []; let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; }, wait = ms => new Promise(r => setTimeout(r, ms));
const html = fs.readFileSync(path + 'index.html', 'utf8').replace(/<script src="([\w-]+\.js)(?:\?[^"]*)?"><\/script>/g, (m, f) => `<script>${fs.readFileSync(path + f, 'utf8')}</script>`);
const sheets = JSON.parse(fs.readFileSync(path + 'img/fx/sheets.json', 'utf8'));
function page(store) {
  const vc = new VirtualConsole(); vc.on('jsdomError', e => errs.push('jsdom: ' + (e.stack || e.message).split('\n').slice(0, 3).join(' | '))); for (const k of ['error', 'warn']) vc.on(k, (...a) => errs.push(k + ': ' + a.map(e => (e && e.stack) || e).join(' ').split('\n').slice(0, 3).join(' | ')));
  const asked = [];
  const w = new JSDOM(html, { url: 'https://rift.test/?debug#play', runScripts: 'dangerously', pretendToBeVisual: true, virtualConsole: vc, resources: new Offline({ userAgent: 'Mozilla/5.0 (test)' }),
    beforeParse(w) {
      for (const k in store || {}) w.localStorage.setItem(k, store[k]);
      w.fetch = async u => { asked.push(String(u)); const f = /img\/fx\/sheets\.json/.test(u) ? 'img/fx/sheets.json' : 'cards.json', t = () => fs.readFileSync(path + f, 'utf8'); return { ok: true, body: null, text: async () => t(), json: async () => JSON.parse(t()) }; };
      // a canvas that remembers its last fill color and hands back opaque mid-grey pictures
      const cx = c => { let fill = '#000000'; const T = { canvas: c, get fillStyle() { return fill; }, set fillStyle(v) { if (typeof v === 'string') fill = v; }, getImageData: (x, y, a, b) => { const d = new Uint8ClampedArray(a * b * 4); if (a === 2 && b === 2) for (let i = 0; i < 16; i += 4) { d[i] = 64; d[i + 1] = 128; d[i + 2] = 192; d[i + 3] = 255; } else d.fill(128); return { data: d }; }, createImageData: (a, b) => ({ data: new Uint8ClampedArray(a * b * 4) }), createRadialGradient: () => ({ addColorStop() {} }), createLinearGradient: () => ({ addColorStop() {} }), measureText: () => ({ width: 10 }) };
        return new Proxy(T, { get: (o, k) => k in o ? o[k] : k === 'globalAlpha' ? (o._a === undefined ? 1 : o._a) : () => {}, set: (o, k, v) => { if (k === 'globalAlpha') { if (!(v >= 0)) errs.push('bad alpha ' + v); o._a = v; } else o[k] = v; return true; } }); };
      const CX = new WeakMap(); w.HTMLCanvasElement.prototype.getContext = function (k) { if (k !== '2d') return null; if (!CX.has(this)) CX.set(this, cx(this)); return CX.get(this); };
      w.HTMLCanvasElement.prototype.toDataURL = () => 'data:,';
      w.Image = class { set src(v) { asked.push(v); setTimeout(() => this.onload && this.onload(), 0); } };
      w.scrollTo = () => {}; w.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} }); w.HTMLElement.prototype.scrollIntoView = () => {}; w.Element.prototype.animate = () => ({ finished: Promise.resolve(), cancel() {}, onfinish: null });
      w.Element.prototype.getBoundingClientRect = function () { return { left: 300, top: 200, right: 360, bottom: 284, width: 60, height: 84, x: 300, y: 200 }; };
    } }).window;
  return { w, asked };
}
async function game(p) { const { w } = p; for (let i = 0; i < 60 && !w.__rift; i++) await wait(100); await wait(300); const R = w.__rift, RB = w.RB, L = RB.cards().filter(c => c.type === 'L'); R.startGame([RB.buildStarter(L[0].i, 1), RB.buildStarter(L[3].i, 2)], ['You', 'Bot'], [false, false], 'duel', { first: 0 }); R.S.view = 'game'; R.renderGame(); return R; }
(async () => {
  const A = page(), B = page({ 'rift.anim': 'false' }); const [R, Q] = await Promise.all([game(A), game(B)]); const w = A.w, V = w.eval('RiftVFX'), SC = w.eval('RiftScenes');
  Q.S.anim = false; Q.renderGame();
  await Promise.all(Object.keys(sheets.files).filter(f => !/-m$/.test(f)).map(f => V.load(f))); ok(SC.ok() && Object.values(V.state().sheets).every(Boolean), 'every sheet loads (' + Object.keys(V.state().sheets).join(', ') + ')');
  // every picture named in the scenes is in the sheets, at a frame that exists
  const src = fs.readFileSync(path + 'vfx-play.js', 'utf8') + fs.readFileSync(path + 'app.js', 'utf8').split('\n').filter(l => /SCENES|PAINT/.test(l)).join('\n');
  const named = new Set([...src.matchAll(/\bart\('([\w]+)'/g)].map(m => m[1])), missing = [...named].filter(n => !sheets.s[n] && n !== 'c_ring'); ok(named.size > 24 && !missing.length, `all ${named.size} pictures the scenes use are in the sheets${missing.length ? ': missing ' + missing : ''}`);
  for (const f in sheets.files) if (!fs.existsSync(path + `img/fx/${f}.webp`)) ok(false, 'sheet file ' + f);
  // run everything there is
  const thrown = [], run = (n, f) => { try { f(); } catch (e) { thrown.push(n + ': ' + e.message); } }, rect = { left: 300, top: 200, right: 360, bottom: 284, width: 60, height: 84 }, pt = { x: 330, y: 240 }, els = ['fire', 'frost', 'void', 'holy', 'storm', 'moon', 'wind', 'nature', 'blood', 'tech', 'shadow', 'sand', undefined];
  const styles = Object.keys(SC.SPELL); els.forEach((el, i) => styles.forEach(s => { for (const tg of [[rect], [], [rect, rect, rect]]) run(`${s}/${el}`, () => SC.SPELL[s]({ e: { c: 0 }, L: { A: '#ff5a47', B: '#fff', el }, tg, center: pt, from: { x: 80, y: 500 }, src: i % 2 ? rect : null })); }));
  // the stronger the card, the bigger the effect, within limits
  const wd = k => { let got = 0; SC.powered(k, () => { got = SC.size(100); }); return got; }, M = n => SC.might(n), C = (e, p) => SC.cost({ e, p: p || 0 });
  ok(M(1) < M(4) && M(4) < M(8) && C(1) < C(4) && C(4) < C(8), 'might and cost both raise the power'); ok(wd(M(1)) < wd(M(5)) && wd(M(5)) < wd(M(10)), 'more might draws bigger'); ok(wd(99) <= 107 && wd(.01) >= 50, 'never beyond the limits');
  const named2 = w.RB.cards().filter(c => c.type === 'S' && c.img), own = named2.filter(c => /#[0-9a-f]{12}$/.test(SC.skin((c.dom || [])[0], c.name))).length; ok(own / named2.length > .97, `${own} of ${named2.length} spells use the colors of their own picture`);
  for (const d of ['Fury', 'Calm', 'Mind', 'Body', 'Chaos', 'Order', 'Colorless', undefined]) for (const k of [1, 2]) run('arrive ' + d, () => SC.powered(k * .6, () => SC.arrive(rect, d, 1, k > 1 ? 'Dune Drake' : null)));
  for (const f of Object.keys(SC.FIGHT)) run(f, () => SC.FIGHT[f](pt, { x: 400, y: 90 }, rect)); run('death', () => SC.death(rect, '#ff5a47')); run('wound', () => SC.wound(rect, 4)); run('rim', () => SC.rim(300, 180)); run('brand', () => SC.brand(rect)); run('ripple', () => SC.ripple(rect, '#5fd38a', 1)); run('voidPit', () => SC.voidPit(pt, rect)); run('voidBurst', () => SC.voidBurst(pt, rect));
  // a battlefield taken: the ground lights up in the winner's color, and no flag is drawn, by a conquer or by a rally spell
  { const g = R.S.G, seen = [], claim = SC.claim, bf = w.document.querySelector('.bf[data-bfi="0"]'); SC.claim = (...a) => { seen.push(a); return claim(...a); }; bf.getBoundingClientRect = () => ({ left: 100, top: 100, right: 500, bottom: 300, width: 400, height: 200 }); R.S.evGame = g; R.S.evPts = g.P.map(p => p.pts); R.S.evTn = g.tn; R.S.evLog = g.log.length;
    g.log.push({ t: `You conquers ${w.RB.card(g.bfs[0].c).name}.`, pi: 0 }); run('conquer', () => w.eval('boardEvents()')); await wait(700); ok(seen.length === 1 && seen[0][1] > 0 && typeof seen[0][2] === 'string', 'a conquer lights the battlefield in the winner’s color'); SC.claim = claim; ok(!SC.flag && !sheets.s.banner, 'no flag picture is left to draw'); }
  const G = R.S.G, RB = w.RB, dr = RB.cards().filter(c => c.type === 'U' && (c.tags || []).includes('Dragon')); let n = 0;
  for (const c of dr) { const u = G.P[0].deck[n++], o = G.O[u]; o.c = c.i; o.zone = 'base'; run('dragon ' + c.name, () => { G.vfxN = (G.vfxN || 0) + 1; G.vfx = [{ id: G.vfxN, k: c.name === 'Elder Dragon' ? 'elder' : 'dragon', uid: u, by: 0 }]; R.renderGame(); }); }
  for (let i = 0; i < 60; i++) { await wait(200); if (i > 12 && !w.document.querySelector('.drgfx, .drgroar')) break; } ok(!thrown.length, `${styles.length} spell styles in ${els.length} elements, arrivals, attacks, deaths, the void and ${dr.length} dragons all play${thrown.length ? ': ' + thrown.slice(0, 4).join('; ') : ''}`);
  ok(!w.document.querySelector('#app .cd.landing'), 'no dragon card stays hidden after the landing'); ok(!w.document.querySelector('.drgfx'), 'nothing of the flight is left on the page');
  ok(!B.asked.some(u => /img\/fx/.test(u)), 'with Animations off no effect picture is fetched');
  for (let i = errs.length; i--;) if (/3D renderer unavailable/.test(errs[i])) errs.splice(i, 1); // no 3D here
  ok(!errs.length, 'no page errors' + (errs.length ? ': ' + [...new Set(errs)].slice(0, 4).join(' || ') : ''));
  console.log(fails ? fails + ' failed' : 'all passed'); process.exit(fails ? 1 : 0);
})();
