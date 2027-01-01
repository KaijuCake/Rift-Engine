/* Painted effects: dragons, spells, arrivals and attacks in the same hand-painted look as the home scenes.

   Every picture is original art made by code in tools/fx (sculpted or simulated, then repainted stroke by stroke with the
   brush from tools/homes/paint). The sheets in img/fx hold only light and cover, no color: this file colors each frame
   the first time it is needed, so one explosion serves every element and one dragon serves every Dragon card.

   app.js keeps all timing. Its particle canvas calls part() for each particle and its rock-and-dust canvas calls fx(); both
   return false until the sheets are in, and then app.js draws its older, simpler shapes. Nothing loads with Animations off. */
const RiftVFX = (() => {
  let FX_SLOW = 1; // ?debug&fxslow=N, set by app.js
  const DIR = 'img/fx/', NO = /jsdom/i.test(navigator.userAgent || '');
  const TAU = Math.PI * 2, R = (a, b) => a + Math.random() * (b - a), clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const small = () => Math.min(innerWidth, innerHeight) < 600;
  let man = null, manP = null, dead = NO; const G = {};

  /* ---------------------------------------------------------------- loading: a sheet becomes two plain arrays, light and cover */
  function honest() { // some private-browsing modes hand back noise instead of the picture; then the old effects stay
    try { const c = document.createElement('canvas'); c.width = c.height = 2; const x = c.getContext('2d', { willReadFrequently: true }); x.fillStyle = '#4080c0'; x.fillRect(0, 0, 2, 2); const d = x.getImageData(0, 0, 2, 2).data; return Math.abs(d[0] - 64) < 3 && Math.abs(d[5] - 128) < 3 && Math.abs(d[14] - 192) < 3; } catch (e) { return false; }
  }
  const manifest = () => manP || (manP = fetch(DIR + 'sheets.json', { cache: 'no-cache' }).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }).then(m => (man = m)));
  const picture = n => new Promise((ok, no) => { const im = new Image(); im.decoding = 'async'; im.onload = () => ok(im); im.onerror = () => no(new Error(n)); im.src = DIR + n + '.webp' + (man && man.v ? '?v=' + man.v : ''); });
  function planes(im, w, h, take) { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d', { willReadFrequently: true }); x.imageSmoothingQuality = 'high'; x.drawImage(im, 0, 0, w, h); const d = x.getImageData(0, 0, w, h).data, o = take.map(() => new Uint8Array(w * h)); take.forEach((ch, k) => { const q = o[k]; for (let i = ch, j = 0; j < q.length; i += 4, j++) q[j] = d[i]; }); c.width = c.height = 0; return o; }
  const quiet = () => new Promise(ok => (window.requestIdleCallback ? requestIdleCallback(ok, { timeout: 700 }) : setTimeout(ok, 60)));
  function load(g) {
    if (dead) return Promise.resolve(false);
    if (G[g]) return G[g].p;
    const e = G[g] = { ok: false };
    e.p = manifest().then(async m => {
      if (!honest()) { dead = true; return false; }
      const [W, H] = m.files[g], k = e.k = small() ? .6 : 1, w = e.w = Math.round(W * k), h = Math.round(H * k), dr = KIND.has(g);
      const [a, b] = await Promise.all([picture(g), dr ? picture(g + '-m') : null]); await quiet(); [e.V, e.A] = planes(a, w, h, [0, 3]);
      if (dr) { await quiet(); e.mw = w >> 1; [e.G, e.M, e.N] = planes(b, w >> 1, h >> 1, [0, 1, 2]); }
      e.ok = true; if (g === 'core') dress(); return true;
    }).catch(err => { console.warn('Painted effects: ' + g, err); delete G[g]; return false; });
    return e.p;
  }
  function dress() { // the page's own style sheet can use the painted ember too (the sparks that climb an Empowered card)
    try { const c = frame('bits', man.bits.ember, 'white'), u = c.toDataURL && c.toDataURL(); if (u && u.length > 200) { document.documentElement.style.setProperty('--fxember', `url(${u})`); document.documentElement.classList.add('paintfx'); } } catch (e) { /* the plain sparks stay */ }
  }
  const DRAGONS = { 'Elder Dragon': 'elder', 'Blazing Scorcher': 'scorcher', 'Raging Firebrand': 'firebrand', 'Kadregrin the Infernal': 'kadregrin', 'Whiteflame Protector': 'whiteflame', 'Dune Drake': 'dune', 'Mountain Drake': 'mountain', 'Mindsplitter': 'mindsplitter', 'Harnessed Dragon': 'harnessed', 'Fae Dragon': 'fae', 'The Empyrean': 'empyrean', 'Seraphic Wyvern': 'seraphic', 'Eager Drakehound': 'drakehound', 'Perched Grimwyrm': 'grimwyrm', 'Direwing': 'direwing', 'Inviolus Vox': 'inviolus', 'Gentle Gemdragon': 'gemdragon', 'Eclipse Dragon': 'eclipse', 'Cloud Drake': 'cloud', 'Corrupted Dragon': 'corrupted', 'Ocean Drake': 'ocean' }; // one picture sheet each, built from what its card shows
  const KIND = new Set(Object.values(DRAGONS));
  const build = name => DRAGONS[name] || 'scorcher';
  const has = n => !dead && !!man && !!man.s[n] && !!G[man.s[n].f] && G[man.s[n].f].ok;
  const on = () => has('boom');
  const asked = new Set();
  function want(big, names) { // called while a game is on screen; the small sheets first, then the sky and only the dragons that are in this game, each when the browser has a quiet moment
    if (dead) return; const L = ['core', 'arms', 'rise'].concat(big ? ['storm'] : [], (names || []).map(build)).filter(g => !asked.has(g)); if (!L.length) return; L.forEach(g => asked.add(g));
    (async () => { for (const g of L) { await quiet(); await load(g); } })();
  }

  /* ---------------------------------------------------------------- color: dark, shade, body, bright, hot, white */
  const RAMP = {
    fire: '0a0608 2a1216 7a1c10 e0501c ffb03a fff6d0', frost: '060b18 0d1f3e 18548a 3aa8de 98e8ff ffffff', void: '08040f 221044 5a2aa4 a85cf2 e6aeff fff4ff', holy: '17110c 4a3418 a8762a f4c24a ffeaa0 fffdf0',
    storm: '070a1a 1a2a5e 3c64c8 86b2ff d4e8ff ffffff', moon: '0a0c1e 262e60 5a68b8 a4b2f6 dfe6ff ffffff', wind: '0a1a1a 1c4a48 3f9488 92dcc4 dcfff0 ffffff', nature: '07120c 14381e 2c7a38 6cc454 d4f58a fdfff0',
    blood: '0e0408 3a0a16 8e1426 e03a48 ff9c94 fff0ea', tech: '0e0c14 3a2a1a 8c5a1e f09a30 ffd884 fffbe6', shadow: '050409 181228 3c2e60 7a64ae c4b0f0 f6f0ff', sand: '150f0a 4a331c 96703c deb46a fbe6b0 fffdf0',
    Fury: '0c0507 3a0c12 981c18 f0502e ffb05c fff4d4', Calm: '05120f 0e3a34 1f8260 5cd68a c8f8b4 fbfff0', Mind: '060a1c 152a62 2a62c4 62a8ff bfe2ff ffffff', Body: '120b06 46280e a05a18 f59a38 ffd98c fffbea',
    Chaos: '0b0518 2e1258 6c2cb0 b86af0 f2a8ee fff2fc', Order: '14101a 4a3a3c a88038 f6c944 fff0b0 fffdf4', Colorless: '0c1014 2c363c 66777c a9bcbc e2eeec ffffff',
    gold: '17110c 4a3418 a8762a f4c24a ffeaa0 fffdf0', spirit: '040e0c 0c3a32 188a70 5aeec0 c4ffe6 ffffff', arcane: '0c0416 3a1056 94289c f05cde ffb6f2 fff6ff', stone: '0c0b0c 2c2828 5c5450 988c84 d8d0c8 ffffff', fae: '0a1410 1c4638 4c9a78 f59cc8 ffd2e8 ffffff',
    gem: '0c0a20 342c70 7868c8 b4a4f8 e2dcff ffffff', cloud: '141c2a 465870 8ea6c0 c8dcec eef8ff ffffff', sea: '04101e 0e3c62 1c78b0 5cc4ec c4f2ff ffffff', white: '1c2026 58626c a0b0ba e0ecf2 ffffff ffffff',
    steel: '06070c 1c202c 465064 94a2b8 e2eaf4 ffffff', rock: '0a090d 221f29 474250 7f7888 bdb6c4 f0ecf6', rockvoid: '08050f 1e1630 41325c 7a5fa6 c09af0 f6e6ff', rockhot: '0c0707 261918 4e342b 8c5f45 f09a50 fff0c0', rockdirt: '0e0a08 2c1f18 54402f 8a6c50 c8a680 f4e6d0', rockfrost: '060a10 1a2430 3a4c60 6e92ac a8ecff ffffff',
    dust: '0c0a10 262230 4c4656 7a7484 aaa4b2 dcd8e2', smoke: '08070a 1a181e 322f38 58545e 8a8690 bcb8c2', cloudfire: '08060a 1c1118 401a1c 8c2c18 f07a2c ffd070',
  };
  const HEX = { '#ffffff': 'white', '#fff': 'white', '#ff5a47': 'Fury', '#4fd27f': 'Calm', '#4d9bff': 'Mind', '#ff9a3a': 'Body', '#b06cff': 'Chaos', '#ffcc33': 'Order', '#c9d6d4': 'Colorless', '#ff6a2a': 'fire', '#6fe3ff': 'frost', '#9b5cff': 'void', '#ffd24a': 'holy', '#76a8ff': 'storm', '#aebcff': 'moon', '#a9f2dc': 'wind', '#55dd85': 'nature', '#e8304c': 'blood', '#ffae3c': 'tech', '#5a4a7a': 'shadow', '#e8c27a': 'sand', '#ffd76a': 'gold', '#ffcf4a': 'gold', '#ff7a2a': 'fire' };
  const DOMS = ['Fury', 'Calm', 'Mind', 'Body', 'Chaos', 'Order'], EMB = { Fury: 'c_fury', Calm: 'c_calm', Mind: 'c_mind', Body: 'c_body', Chaos: 'c_chaos', Order: 'c_order', Colorless: 'c_mind', fire: 'c_fury', frost: 'c_mind', void: 'c_void', holy: 'c_order', storm: 'c_mind', moon: 'c_moon', wind: 'c_calm', nature: 'c_body', blood: 'c_chaos', tech: 'c_fury', shadow: 'c_void', sand: 'c_order', gold: 'c_order', white: 'c_mind' };
  const LUT = new Map(), NAME = new Map(); let probe = null;
  const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t), hx = s => [0, 2, 4].map(i => parseInt(s.slice(i, i + 2), 16));
  const lutOf = stops => { const L = new Uint8Array(768), n = stops.length - 1; for (let i = 0; i < 256; i++) { const t = i / 255 * n, a = Math.min(n - 1, t | 0), c = mix(stops[a], stops[a + 1], t - a); L[i * 3] = c[0]; L[i * 3 + 1] = c[1]; L[i * 3 + 2] = c[2]; } return L; };
  function rgbOf(c) { if (!probe) { const v = document.createElement('canvas'); v.width = v.height = 1; probe = v.getContext('2d'); } probe.fillStyle = '#888'; probe.fillStyle = c; const s = probe.fillStyle; return s[0] === '#' ? hx(s.slice(1)) : s.match(/[\d.]+/g).slice(0, 3).map(Number); }
  /* six steps from a card's strongest color and its light, the way a painter mixes them: shadows turn toward night blue and violet, light turns toward gold, or cyan for the cold colors */
  const hsl = ([r, g, b]) => { const x = Math.max(r, g, b), n = Math.min(r, g, b), d = x - n || 1e-6, h = x === r ? ((g - b) / d + 6) % 6 : x === g ? (b - r) / d + 2 : (r - g) / d + 4; return [h * 60, d / (255 - Math.abs(x + n - 255) || 1), (x + n) / 510]; };
  const rgb = (h, s, l) => { h = ((h % 360) + 360) % 360; s = Math.max(0, Math.min(1, s)); l = Math.max(0, Math.min(1, l)); const k = n => (n + h / 30) % 12, a = s * Math.min(l, 1 - l); return [0, 8, 4].map(n => 255 * (l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1)))); };
  const turn = (h, to, by) => { const d = ((to - h + 540) % 360) - 180; return h + Math.sign(d) * Math.min(Math.abs(d), by); };
  function cardRamp(A, B) { const [h, s, l] = hsl(A), S = Math.max(.45, Math.min(.95, s)), lit = h < 75 || h > 330 ? 50 : h < 165 ? 75 : h < 262 ? 182 : 325; return [rgb(turn(h, 255, 55), .45, .045), rgb(turn(h, 255, 40), S * .72, .155), rgb(turn(h, 255, 18), S * .92, .33), rgb(h, Math.min(1, S * 1.08), Math.max(.50, Math.min(.60, l))), mix(rgb(turn(h, lit, 30), Math.min(1, S * 1.1), .74), B, .35), mix(B, [255, 255, 255], .82)]; }
  function pal(c) { // a ramp's name for a name or any CSS color
    if (!c) return 'white'; if (RAMP[c]) return c; const cut = c.indexOf('#'); if (cut > 0) { if (!LUT.has(c)) { EMB[c] = EMB[c.slice(0, cut)]; LUT.set(c, lutOf(cardRamp(hx(c.slice(cut + 1, cut + 7)), hx(c.slice(cut + 7, cut + 13))))); } return c; } // a card's own two colors: 'Fury#aabbccddeeff'
    const q = HEX[c]; if (q) return q; let n = NAME.get(c); if (n) return n;
    const v = rgbOf(c), lum = (v[0] * 77 + v[1] * 151 + v[2] * 28) >> 8, d = lum < 70 ? 2.2 : 1; n = '~' + v.join(); const s = [mix([8, 8, 16], v, .06), mix([10, 9, 22], v, .28), mix([0, 0, 0], v, .62), v.map(k => Math.min(255, k * d)), mix(v.map(k => Math.min(255, k * d)), [255, 255, 255], .55), [255, 255, 255]]; LUT.set(n, lutOf(s)); NAME.set(c, n); return n;
  }
  const lut = n => { let L = LUT.get(n); if (!L) { L = lutOf((RAMP[n] || RAMP.white).split(' ').map(hx)); LUT.set(n, L); } return L; };

  /* ---------------------------------------------------------------- frames, colored on first use and kept while there's room */
  const KEEP = new Map(); let used = 0; const ROOM = () => small() ? 7e6 : 22e6;
  function frame(name, i, p) {
    const pid = typeof p === 'string' ? p : p.id, key = name + '|' + i + '|' + pid; let c = KEEP.get(key); if (c) { KEEP.delete(key); KEEP.set(key, c); return c; }
    const s = man.s[name], g = G[s.f], k = g.k, w = Math.max(1, Math.round(s.w * k)), h = Math.max(1, Math.round(s.h * k)), X = Math.round(s.at[i][0] * k), Y = Math.round(s.at[i][1] * k);
    c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'), I = x.createImageData(w, h), d = I.data, V = g.V, A = g.A, W = g.w;
    if (typeof p === 'string') { const L = lut(p); for (let y = 0, o = 0; y < h; y++) for (let q = (Y + y) * W + X, e = q + w; q < e; q++, o += 4) { const a = A[q]; if (a) { const v = V[q] * 3; d[o] = L[v]; d[o + 1] = L[v + 1]; d[o + 2] = L[v + 2]; d[o + 3] = a; } } }
    else { // a dragon: hide, wing skin and horn each take their own colors, and its own light is laid over them
      const B = p.body, S = p.skin, H = p.horn, [r, gg, b] = p.glow, mw = g.mw, dim = /_fly$/.test(name) ? .74 : 1; // seen from above it catches all the light, so its hide is held back
      for (let y = 0, o = 0; y < h; y++) for (let xx = 0, q = (Y + y) * W + X; xx < w; xx++, q++, o += 4) {
        const m = ((Y + y) >> 1) * mw + ((X + xx) >> 1), gl = g.G[m], a = A[q]; if (!a && gl < 5) continue;
        const v0 = V[q], v = v0 * 3, vb = (v0 * dim | 0) * 3, ms = g.M[m] / 255, mh = g.N[m] / 255, mb = Math.max(0, 1 - ms - mh), e = gl / 255; let c0 = B[vb] * mb + S[v] * ms + H[v] * mh, c1 = B[vb + 1] * mb + S[v + 1] * ms + H[v + 1] * mh, c2 = B[vb + 2] * mb + S[v + 2] * ms + H[v + 2] * mh;
        const hot = e > .7 ? (e - .7) * 2.6 : 0, u = a / 255, al = Math.max(u, e * .9), f = al ? u / al : 0; // light outside the silhouette carries its own cover
        c0 = c0 * f + r * (1 - f); c1 = c1 * f + gg * (1 - f); c2 = c2 * f + b * (1 - f);
        d[o] = 255 - (255 - c0) * (1 - e * r / 255) + hot * (255 - r); d[o + 1] = 255 - (255 - c1) * (1 - e * gg / 255) + hot * (255 - gg); d[o + 2] = 255 - (255 - c2) * (1 - e * b / 255) + hot * (255 - b); d[o + 3] = al * 255;
      }
    }
    x.putImageData(I, 0, 0); KEEP.set(key, c); used += w * h;
    for (const [k2, c2] of KEEP) { if (used <= ROOM() || k2 === key) break; used -= c2.width * c2.height; c2.width = c2.height = 0; KEEP.delete(k2); }
    return c;
  }
  const count = n => man.s[n].at.length;
  /* draw frame i of a picture, w px wide (its whole frame, before trimming), its anchor (ax, ay) on (cx, cy) */
  function put(x, name, i, p, cx, cy, w, o) {
    const s = man.s[name]; o = o || {}; const k = w / s.W, c = frame(name, clamp(i | 0, 0, s.at.length - 1), p), ax = o.ax === undefined ? .5 : o.ax, ay = o.ay === undefined ? .5 : o.ay;
    x.save(); x.translate(cx, cy); if (o.rot) x.rotate(o.rot); x.scale(k * (o.sx || 1), k * (o.sy || 1)); x.drawImage(c, s.x - ax * s.W, s.y - ay * s.H, s.w, s.h); x.restore();
  }
  /* color pictures a little ahead, one at a time, so nothing stalls when they are all needed at once: [name, colors, how many frames] */
  function warm(list, wait, gap) { const q = []; for (const [n, p, k] of list) if (has(n)) for (let i = 0, m = Math.min(k || 99, man.s[n].at.length); i < m; i++) q.push([n, i, p]); const go = () => { const t = q.shift(); if (!t) return; try { if (has(t[0])) frame(...t); } catch (e) { return; } setTimeout(go, gap); }; setTimeout(go, wait); }
  const bit = n => man.bits[n];

  /* ---------------------------------------------------------------- one particle of app.js's canvas; true when it was drawn here */
  const CH = { '✦': ['star', 1.7], '▲': ['chevron', 1.35], '▼': ['chevron', 1.35, Math.PI], '+': ['star', 1.6], '♥': ['heart', 1.5], '◆': ['rune', 1.7], '⬡': ['rune', 1.6], '▮': ['card', 1.7], '↻': ['turn', 1.9] };
  function halo(x, cx, cy, w, p, a, dark) { x.globalAlpha = clamp(a, 0, 1) * (dark ? 1 : .55); x.globalCompositeOperation = dark ? 'lighter' : 'source-over'; put(x, 'halo', 0, p, cx, cy, w); x.globalCompositeOperation = 'source-over'; }
  function strip(x, a, b, th, p, t, al) { // a beam: the brushed strip repeated end to end from a to b
    const s = man.s.beam, n = s.at.length, c = frame('beam', ((t * 14) | 0) % n, p), len = Math.hypot(b.x - a.x, b.y - a.y), h = th * s.h / s.H, tile = h * (s.w / s.h), off = -((t * 1400) % tile); x.save(); x.translate(a.x, a.y); x.rotate(Math.atan2(b.y - a.y, b.x - a.x)); x.beginPath(); x.rect(0, -th, len, th * 2); x.clip(); x.globalAlpha = al; for (let q = off; q < len; q += tile - 1) x.drawImage(c, q, -h / 2, tile, h); x.restore();
  }
  const FLAT = /^(swirl|hoop|c_)/; // pictures that lie on the table turn first and are flattened after
  function part(x, p, k, s, now, dark) {
    if (!on()) return false;
    const P = p.pal || (p.pal = pal(p.color)), al = x.globalAlpha; x.globalCompositeOperation = 'source-over';
    switch (p.shape) {
      case 'art': {
        if (!has(p.art)) return true; const n = count(p.art), age = (now - p.born) / FX_SLOW, i = p.at !== undefined ? p.at : p.fps ? ((age / 1000 * p.fps) + (p.ph || 0) | 0) % n : Math.min(n - 1, (k * (p.span || 1) * n) | 0);
        const e = p.go ? p.go(k) : 1 - Math.pow(1 - k, 2.4), w = (p.w0 === undefined ? p.w : p.w0 + (p.w - p.w0) * e), fi = p.fin === undefined ? .06 : p.fin, fo = p.fout === undefined ? .25 : p.fout, a = p.a * Math.min(1, fi ? k / fi : 1, fo ? (1 - k) / fo : 1); let rot = p.rot || 0;
        if (p.along) { const dx = p.x - (p.lx === undefined ? p.x : p.lx), dy = p.y - (p.ly === undefined ? p.y : p.ly); if (dx * dx + dy * dy > .2) p.dir = Math.atan2(dy, dx); p.lx = p.x; p.ly = p.y; if (p.dir === undefined) p.dir = p.dir0 || Math.PI / 2; rot = p.dir - Math.PI / 2; }
        if (p.halo) halo(x, p.x, p.y, w * p.halo, p.hp || P, a * .8, dark); x.globalAlpha = clamp(a, 0, 1); if (p.add && dark) x.globalCompositeOperation = 'lighter';
        const gr = p.grow1 ? .2 + .8 * Math.min(1, k / p.grow1) : 1; if (p.swing) { const q = Math.min(1, k / p.swing[2]); rot = p.swing[0] + (p.swing[1] - p.swing[0]) * q * q * q; }
        if (p.sy && FLAT.test(p.art)) { x.save(); x.translate(p.x, p.y); x.scale(1, p.sy); put(x, p.art, i, P, 0, 0, w, { rot: (p.r1 === undefined ? (p.r1 = R(0, TAU)) : p.r1) + age / 16.67 * (p.spin === undefined ? (p.art === 'swirl' ? .06 : p.art.startsWith('c_ring') ? .012 : -.02) : p.spin) }); x.restore(); }
        else put(x, p.art, i, P, p.x, p.y, w, { rot, sx: p.sx, sy: (p.sy || 1) * gr, ax: p.ax, ay: p.ay }); return true;
      }
      case 'spark': { const v = Math.hypot(p.vx, p.vy), w = Math.min(46, 7 + v * 5) * (p.len || 1) * (.6 + s * .22); put(x, 'bits', bit('spark'), P, p.x, p.y, w, { rot: Math.atan2(p.vy, p.vx) + Math.PI, sy: .75 }); return true; }
      case 'ring': { const r = p.r0 + (p.r1 - p.r0) * (1 - Math.pow(1 - k, 3)); if (p.tw === undefined) p.tw = R(0, TAU); x.save(); x.translate(p.x, p.y); if (p.squash) x.scale(1, p.squash); put(x, 'hoop', 0, P, 0, 0, r * 2.38, { rot: p.tw + k * .8 }); x.restore(); return true; }
      case 'shard': put(x, 'bits', bit(p.ch === 'n' ? 'needle' : 'chip'), P, p.x, p.y, s * 3.6, { rot: p.rot }); return true;
      case 'smoke': x.globalAlpha = Math.min(1, p.a * .85) * Math.min(1, k * 7); if (p.tw === undefined) p.tw = R(-.6, .6); put(x, 'puff', k * count('puff'), P, p.x, p.y, s * 5, { rot: p.tw }); return true;
      case 'glyph': {
        const c = CH[p.ch]; if (c) { put(x, 'bits', bit(c[0]), P, p.x, p.y, s * c[1] * 1.5, { rot: (c[2] || 0) + (p.rot || 0) }); return true; }
        if (p.ch === '⚔' && has('sword')) { const q = 1 - Math.pow(1 - Math.min(1, k * 4), 3); for (const d of [-1, 1]) put(x, 'sword', 0, P, p.x + d * s * (1.2 - 1.2 * q), p.y, s * 1.2, { rot: d * (.75 + .25 * q), ay: .62 }); return true; }
        if (p.ch === '◉' && has('eye')) { put(x, 'eye', k * 14, P, p.x, p.y, s * 4.4); return true; }
        if (p.ch === '⧗' && has('c_time')) { put(x, 'c_time', 0, P, p.x, p.y, s * 3, { rot: -k * 3 }); return true; }
        if (p.ch === '⚒' && has('hammer')) { put(x, 'hammer', 0, P, p.x, p.y, s * 3.4, { rot: -.9 + 1.1 * Math.min(1, k * 3) }); return true; }
        return false;
      }
      case 'slash': { const L = Math.hypot(p.x2 - p.x1, p.y2 - p.y1); if (p.fl === undefined) p.fl = Math.random() < .5 ? 1 : -1; x.globalAlpha = al > 0 ? Math.min(1, p.a) : 0; put(x, 'slash', k * count('slash') * 1.05, P, (p.x1 + p.x2) / 2, (p.y1 + p.y2) / 2, L * 1.7, { rot: Math.atan2(p.y2 - p.y1, p.x2 - p.x1), sy: p.fl * (.55 + p.size * .06), ay: .36 }); return true; }
      case 'sigil': { const r = p.r0 * (.6 + .4 * Math.min(1, k * 4)), em = p.emb || EMB[P] || 'c_mind'; if (p.rg === undefined) p.rg = 'c_ring' + (1 + (Math.random() * 3 | 0)); halo(x, p.x, p.y, r * 3.6, P, al * .5, dark); x.globalAlpha = al; put(x, p.rg, 0, P, p.x, p.y, r * 2.3, { rot: -p.rot * .7 }); put(x, has(em) ? em : 'c_mind', 0, P, p.x, p.y, r * 1.72, { rot: p.rot }); return true; }
      case 'line': { if (!has('beam')) return false; const g = Math.min(1, k * 7), b = { x: p.x1 + (p.x2 - p.x1) * g, y: p.y1 + (p.y2 - p.y1) * g }, th = p.size * 5.2 * (1 - k * .45); strip(x, { x: p.x1, y: p.y1 }, b, th, P, now / 1000 / FX_SLOW, al); halo(x, b.x, b.y, th * 3.4, P, al, dark); halo(x, p.x1, p.y1, th * 2.4, P, al * .8, dark); return true; }
      case 'zap': { if (!has('bolts')) return false; const a = p.pts[0], b = p.pts[p.pts.length - 1], L = Math.hypot(b.x - a.x, b.y - a.y), m = man.s.bolts; if (p.v === undefined) { p.v = Math.random() * 6 | 0; p.fl = Math.random() < .5 ? 1 : -1; } x.globalAlpha = al * (((now / 45 | 0) + p.v) % 3 ? 1 : .55); const wq = clamp(L * .5, 60, 240); put(x, 'bolts', p.v, P, b.x, b.y, wq, { rot: Math.atan2(b.y - a.y, b.x - a.x) - Math.PI / 2, ay: .97, sx: p.fl, sy: (L / .97) / (m.H * wq / m.W) }); return true; }
      case 'beam': { const w = s * 1.7, m = man.s.blaze, h = p.h * 1.12; if (p.ph === undefined) p.ph = Math.random() * 12 | 0; x.globalAlpha = Math.min(1, al * 1.7); put(x, 'blaze', ((now - p.born) / FX_SLOW / 55 + p.ph | 0) % 12, P, p.x, p.y + p.h / 2, w, { ay: 1, sy: h / (m.H * w / m.W) }); return true; }
      default: put(x, 'bits', bit(p.leaf || 'ember'), P, p.x, p.y, s * (p.leaf ? 5 : 6.4), { rot: p.leaf ? p.rot : 0 }); return true;
    }
  }
  /* the rock-and-dust canvas */
  const HUE = { void: 'rockvoid', molten: 'rockhot', dirt: 'rockdirt', frost: 'rockfrost' };
  function fx(x, p, a) {
    if (!on()) return false; const k = p.t / p.life;
    if (p.k === 'rock') { const s = 1 + p.z / 650, r = p.r * s; if (p.v === undefined) p.v = Math.random() * 4 | 0; x.globalAlpha = a * Math.max(.05, .42 - p.z / 1000); x.fillStyle = '#000'; x.beginPath(); x.ellipse(p.x + p.z * .15, p.y + p.r * .4, p.r * (1.1 + p.z / 420), p.r * .5 * (1 + p.z / 420), 0, 0, TAU); x.fill(); x.globalAlpha = a; put(x, 'rocks', p.v, HUE[p.hue] || 'rock', p.x, p.y - p.z, r * 3.1, { rot: p.rot }); return true; }
    if (p.k === 'dust' || p.k === 'smoke') { x.globalAlpha = Math.min(1, a * 1.1) * .8; if (p.pal2 === undefined) p.pal2 = p.k === 'smoke' ? 'smoke' : pal(`rgb(${p.col})`); put(x, 'puff', k * count('puff'), p.pal2, p.x, p.y, p.r * 2.7, { rot: p.ph * .15 }); return true; }
    if (p.pn === undefined) { p.pn = Object.keys(EMBN).find(n => EMBN[n] === p.pal) || 'fire'; p.b = p.pn === 'fae' || p.pn === 'sand' ? (Math.random() < .5 ? 'petal' : 'ember') : p.pn === 'frost' || p.pn === 'gem' ? (Math.random() < .3 ? 'chip' : 'ember') : p.pn === 'gold' || p.pn === 'storm' || p.pn === 'cloud' ? (Math.random() < .3 ? 'star' : 'ember') : 'ember'; }
    x.globalAlpha = clamp(a, 0, 1);
    if (p.k === 'ash') { put(x, 'bits', bit('chip'), p.t < .25 ? 'fire' : 'smoke', p.x, p.y, p.r * 5, { rot: p.rot }); return true; }
    if (p.k === 'ember' || p.k === 'glow') { put(x, 'bits', bit(p.b), p.pn, p.x, p.y, p.r * (1 - k * .5) * (p.b === 'ember' ? 6.5 : 7.5), { rot: p.b === 'ember' ? 0 : p.rot + p.t * 3 }); return true; }
    if (p.k === 'spark') { put(x, 'bits', bit('spark'), p.pn, p.x, p.y, 10 + Math.hypot(p.vx, p.vy) * .055, { rot: Math.atan2(p.vy, p.vx) + Math.PI, sy: .6 }); return true; }
    return false;
  }
  let EMBN = {}; // app.js hands over its ember color sets, to look a set's name up again

  /* ---------------------------------------------------------------- dragons */
  const BUILD = DRAGONS;
  const SKY = { fire: 'cloudfire', frost: 'frost', storm: 'storm', sand: 'sand', stone: 'stone', arcane: 'arcane', gold: 'holy', fae: 'fae', cloud: 'cloud', blood: 'blood', spirit: 'spirit', gem: 'gem', sea: 'sea' }, BURST = Object.assign({}, SKY, { fire: 'fire' });
  const COL = new Map(), sh = (c, k) => mix([4, 4, 9], hx(c.replace('#', '')), k), lt = (c, k) => mix(hx(c.replace('#', '')), [255, 255, 255], k);
  function hide(P, name) { // from a Dragon card's own colors (DRG in app.js) to the three ramps of its picture
    const id = 'd:' + (name || P.glow); let c = COL.get(id); if (c) return c; const [w0, w1, w2, w3] = P.wing, [b0, b1, b2] = P.body, g = P.glow.split(',').map(Number);
    c = { id, body: lutOf([sh(b2, .7), sh(b2, 1), sh(b1, 1), sh(b0, 1), lt(b0, .30), mix(lt(b0, .66), g, .3)]), skin: lutOf([sh(w0, .7), sh(w0, 1), sh(w1, 1), sh(w2, 1), lt(w3, .05), lt(w3, .5)]), horn: lutOf([sh(P.horn, .22), sh(P.horn, .6), sh(P.mane || P.hornTip, .62), lt(P.mane || P.hornTip, .12), lt(P.mane || P.hornTip, .6), [255, 255, 255]]), glow: g }; COL.set(id, c); return c;
  }
  const artOf = (name, kind) => { const q = man && man.art && man.art[name]; return q ? kind + '#' + q : kind; }; // the colors of a card's picture, kept under the element or domain that shapes the effect
  const dragonOk = name => has(build(name) + '_fly');
  const canvas = (cls, w, h) => { const c = document.createElement('canvas'); c.className = cls; c.width = w; c.height = h; return c; };
  /* the flying dragon: a canvas that redraws on every new drawing of the wing beat, and a soft shadow made from the same frame */
  function flyer(P, name, W) {
    const n = build(name) + '_fly', s = man.s[n], C = hide(P, name), k = G[s.f].k, px = Math.round(s.W * k), c = canvas('drgp', px, px), sd = canvas('drgp drgpsh', px >> 3, px >> 3), x = c.getContext('2d'), y = sd.getContext('2d'), size = W * 1.62; let last = -1; const B = BURST[P.fire] || 'fire';
    warm([[build(name) + '_roar', C], ['shock', B, 2], ['boom', B, 3], ['halo', B], ['cracks', B, 1], ['rays', B], ['blaze', B], ['hoop', B], ['rocks', 'rock', 1]], 260, 45);
    for (const el of [c, sd]) Object.assign(el.style, { width: size + 'px', height: size + 'px', marginLeft: -size / 2 + 'px', marginTop: -size / 2 + 'px' });
    return { el: c, shadow: sd, draw(t, dive) { const i = dive ? 8 : ((t * 13) | 0) % 8; if (i === last) return; last = i; x.clearRect(0, 0, px, px); put(x, n, i, C, px / 2, px / 2, px); y.globalCompositeOperation = 'source-over'; y.clearRect(0, 0, sd.width, sd.height); y.drawImage(c, 0, 0, sd.width, sd.height); y.globalCompositeOperation = 'source-in'; y.fillStyle = '#000'; y.fillRect(0, 0, sd.width, sd.height); } };
  }
  /* clouds roll in from the edges of the screen, lit in the dragon's color */
  function sky(P, ms, a) {
    if (!has('storm')) return; const s = man.s.storm, tall = innerHeight > innerWidth, c = canvas('fxsky', tall ? s.h : s.w, tall ? s.w : s.h), x = c.getContext('2d'); if (tall) { x.translate(s.h, 0); x.rotate(Math.PI / 2); } put(x, 'storm', 0, SKY[P.fire] || 'smoke', s.w / 2, s.h / 2, s.W); document.body.appendChild(c); // turned on its side for a phone held upright
    c.animate([{ opacity: 0, scale: '1.35' }, { opacity: a, scale: '1.08', offset: .22 }, { opacity: a, scale: '1.02', offset: .8 }, { opacity: 0, scale: '1.12' }], { duration: ms, easing: 'ease-out', fill: 'both' }).onfinish = () => c.remove(); setTimeout(() => c.remove(), ms + 500);
  }
  /* it rears up where it landed, throws its wings open and roars, then burns away to leave the card */
  function roar(T, P, name, o) {
    const n = build(name) + '_roar'; if (!has(n)) return 0; o = o || {}; const s = man.s[n], C = hide(P, name), k = G[s.f].k, w = Math.round(s.W * k), h = Math.round(s.H * k), c = canvas('drgroar', w, h), x = c.getContext('2d'), flip = T.x < innerWidth / 2 ? -1 : 1, W = o.w || Math.min(innerWidth, innerHeight) * .4, H = W * s.H / s.W, hold = (o.hold || 520) * FX_SLOW, up = (o.up || 460) * FX_SLOW, out = 300 * FX_SLOW, all = up + hold + out;
    const X = clamp(T.x, W * .36, innerWidth - W * .36), Y = clamp(T.y - H * .16, H * .36, innerHeight - H * .44); // most of it stays on screen
    Object.assign(c.style, { left: X - W / 2 + 'px', top: Y - H / 2 + 'px', width: W + 'px', height: H + 'px' }); const box = document.createElement('div'); box.className = 'drgfx'; box.append(c); document.body.appendChild(box);
    const g = P.glow; c.animate([{ transform: `scale(${flip * .5},.5) translateY(18%)`, opacity: 0 }, { opacity: 1, offset: .07 }, { transform: `scale(${flip * 1.05},1.05)`, offset: up / all * .85 }, { transform: `scale(${flip},1)`, offset: up / all }, { transform: `scale(${flip * 1.03},1.03)`, opacity: 1, offset: (up + hold) / all }, { transform: `scale(${flip * 1.16},1.16)`, opacity: 0 }], { duration: all, easing: 'ease-out', fill: 'both' });
    const J = (man.jaw || {})[build(name)] || [.36, .39], jaw = { x: X + flip * (J[0] - .5) * W, y: Y + (J[1] - .5) * H }, t0 = performance.now(); let last = -1, fired = false;
    (function step(now) {
      const t = now - t0; if (t > all || !box.isConnected) { box.remove(); return; }
      const f = t < up ? Math.min(7, (t / up * 7.99) | 0) : 6 + (((t - up) / (95 * FX_SLOW)) | 0) % 2; if (f !== last) { last = f; x.clearRect(0, 0, w, h); put(x, n, f, C, w / 2, h / 2, w); }
      if (!fired && t > up * .72) { fired = true; if (o.onRoar) o.onRoar(jaw, flip, W); }
      requestAnimationFrame(step);
    })(t0);
    return all;
  }
  
  return { on, has, load, want, warm, part, fx, put, pal, frame, count, canvas, flyer, sky, roar, dragonOk, build, artOf, hide, BURST, SKY, EMB, RAMP, halo, set embers(v) { EMBN = v; }, set slow(v) { FX_SLOW = v; }, get dead() { return dead; }, state: () => ({ dead, sheets: Object.fromEntries(Object.entries(G).map(([k, g]) => [k, g.ok])), kept: KEEP.size, used }) };
})();
