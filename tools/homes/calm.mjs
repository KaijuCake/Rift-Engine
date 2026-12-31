import { Art, rng, lerp, mix, poly, smooth, ell, ringPath, rect, puff, cloud, ridge, f1 } from './lib.mjs';
const st = { l: '#8fb0b4', m: '#54788a', d: '#2f4d66', k: '#1b3049' }, wood = { l: '#c9604e', m: '#97394a', d: '#5c2440' }, bark = { l: '#5f6f7c', m: '#384a60', d: '#22324a', k: '#152238' };
const K = '#000000', face = (A, pts, c, g = '#010405', s = g) => A.add(poly(pts), { b: c, g, s });

function sky(A, hor, mx, my, R) {
  const { W } = A, r = rng(12);
  A.group('Night sky', () => {
    A.add(rect(0, 0, W, hor + 40), { b: { l: [0, 0, 0, hor], s: [[0, '#101a3f'], [.4, '#1c3b66'], [.72, '#2f7388'], [1, '#8fd0b8']] }, g: null, s: null });
    [[5.2, .05], [3.9, .07], [2.75, .1], [1.75, .17]].forEach(([k, a]) => A.add(ell(mx, my, R * k), { b: '#bfe8ee', ba: a, g: '#3f7f9a', ga: a * 1.1, s: '#7ff0c8', sa: a }));
    for (let i = 0; i < 90; i++) { const x = r() * W, y = Math.pow(r(), 1.4) * hor * .72, s = .9 + r() * 1.9; if (Math.hypot(x - mx, y - my) < R * 1.3) continue; if (i % 9 === 0) { const k = s * 3.4; A.add(`M${f1(x)} ${f1(y - k)}Q${f1(x)} ${f1(y)} ${f1(x + k)} ${f1(y)}Q${f1(x)} ${f1(y)} ${f1(x)} ${f1(y + k)}Q${f1(x)} ${f1(y)} ${f1(x - k)} ${f1(y)}Q${f1(x)} ${f1(y)} ${f1(x)} ${f1(y - k)}Z`, { b: '#dff4f0', g: '#8fc0cc', s: '#dff4f0' }); } else A.add(ell(x, y, s), { b: '#a9d2dc', g: null, s: null }); }
  });
}
function aurora(A, hor) { // only for a player one point from winning
  const { W } = A;
  [[.16, 90, '#4dffb0', 0, .62], [.3, 120, '#7ad8ff', 2, .5], [.24, 70, '#c8a2ff', 4, .4]].forEach(([y, h, c, ph, a], n) => {
    const T = [], B = []; for (let i = 0; i <= 14; i++) { const t = i / 14, x = t * (W + 200) - 100, yy = hor * (y + .1 * Math.sin(t * 7 + ph) + .05 * Math.sin(t * 15 + ph)); T.push([x, yy - h * (1.1 + .5 * Math.sin(t * 9 + ph))]); B.push([x, yy + h * .55]); }
    const top = Math.min(...T.map(p => p[1])), bot = Math.max(...B.map(p => p[1]));
    A.add(smooth(T) + 'L' + smooth(B.reverse()).slice(1) + 'Z', { b: null, g: null, s: { l: [0, top, 0, bot], s: [[0, c, 0], [.62, c, a], [.9, c, a * .8], [1, '#eafff4', a * .35]] } });
  });
}
function moon(A, x, y, R) {
  A.group('Moon', () => {
    A.halo(x, y, R * 3, '#7fc4dc', .42); A.haloS(x, y, R * 4, '#a8ffe0', .75);
    A.add(ell(x, y, R), { b: '#e6f3e4', g: '#8fb8bc', s: '#c8f0dc' }); A.add(`M${f1(x + R * .28)} ${f1(y - R * .96)}A${R} ${R} 0 0 1 ${f1(x + R * .28)} ${f1(y + R * .96)}A${f1(R * 1.18)} ${f1(R * 1.18)} 0 0 0 ${f1(x + R * .28)} ${f1(y - R * .96)}Z`, { b: '#b9d8d4', g: '#5c8c98', s: '#8fd0bc' });
    for (const [a, b, k] of [[-.42, -.3, .23], [.12, .28, .29], [-.36, .4, .13], [.3, -.42, .15], [-.06, -.1, .09], [.52, .02, .1], [-.68, .1, .08]]) { A.add(ell(x + a * R, y + b * R, k * R), { b: '#c5dfd8', g: '#6d9ca4', s: '#9fd8c4' }); A.add(ell(x + (a + k * .16) * R, y + (b + k * .16) * R, k * .8 * R), { b: '#d6ebe0', g: '#7ca9ae', s: '#b0e2cc' }); }
  });
}
function streaks(A, list, seed) { const r = rng(seed); A.group('Thin clouds', () => list.forEach(([x, y, w, h, c, a]) => { const parts = [[0, 0, 1], [.12, -h * .8, .62], [.3, h * .85, .55]]; parts.forEach(([dx, dy, k], i) => { const ww = w * k, hh = h * (i ? .62 : 1), X = x + dx * w, Y = y + dy; A.add(`M${f1(X)} ${f1(Y)}Q${f1(X + ww * .1)} ${f1(Y - hh * .5)} ${f1(X + ww * (.3 + r() * .2))} ${f1(Y - hh * .5)}T${f1(X + ww)} ${f1(Y)}Q${f1(X + ww * .8)} ${f1(Y + hh * .5)} ${f1(X + ww * .5)} ${f1(Y + hh * .42)}T${f1(X)} ${f1(Y)}Z`, { b: c, ba: a, g: null, s: null }); }); })); }
function hills(A, pts, base, col, lit, name, g = '#020708') {
  A.group(name, () => { const top = Math.min(...pts.map(p => p[1]));
    A.add(poly([[pts[0][0] - 60, base], ...pts, [pts.at(-1)[0] + 60, base]]), { b: { l: [0, top, 0, base], s: [[0, col], [1, mix(col, '#a6dcc8', .55)]] }, g, s: '#0a2a2a' });
    for (let i = 1; i < pts.length - 1; i++) if (pts[i][1] < pts[i - 1][1] && pts[i][1] < pts[i + 1][1]) { const p = pts[i], q = pts[i + 1], h = q[1] - p[1], w = q[0] - p[0]; A.add(poly([p, [q[0], q[1]], [q[0] - w * .28, q[1] + h * .22], [p[0] + w * .34, p[1] + h * .6], [p[0] + w * .1, p[1] + h * .85], [p[0] - w * .05, p[1] + h * .4]]), { b: lit, g: '#0a2028', s: '#1c5a58' }); } });
}
function cliff(A, x, top, base, w, S) { // the waterfall cliff
  const y = t => lerp(top, base, t), X = u => x + u * w;
  A.group('Cliff and waterfall', () => {
    A.add(poly([[X(-.62), base], [X(-.56), y(.5)], [X(-.5), y(.2)], [X(-.36), y(.02)], [X(-.2), y(-.04)], [X(-.06), y(.06)], [X(.04), y(.09)], [X(.12), y(.16)], [X(.3), y(.13)], [X(.42), y(.3)], [X(.55), y(.42)], [X(.62), y(.72)], [X(.78), base]]), { b: { l: [0, top, 0, base], s: [[0, '#1f4259'], [1, '#3f7f88']] }, g: '#030b0e' });
    for (const p of [[[-.36, .02], [-.2, -.04], [-.12, .1], [-.2, .42], [-.14, .8], [-.26, 1], [-.36, .62], [-.3, .3]], [[.12, .16], [.3, .13], [.36, .28], [.28, .5], [.4, .8], [.3, 1], [.16, .7], [.18, .4]], [[.42, .3], [.55, .42], [.58, .7], [.5, .62]]]) A.add(poly(p.map(([a, b]) => [X(a), y(b)])), { b: { l: [0, top, 0, base], s: [[0, '#5d949c'], [1, '#8cc8b8']] }, g: '#0a2028', s: '#1c5a58' });
    for (const p of [[[-.56, .5], [-.48, .3], [-.44, .7], [-.5, 1], [-.62, 1]], [[.6, .74], [.52, .8], [.56, 1], [.76, 1]]]) A.add(poly(p.map(([a, b]) => [X(a), y(b)])), { b: '#24465c', g: '#020708' });
    // water
    A.add(`M${f1(X(-.075))} ${f1(y(.055))}Q${f1(X(0))} ${f1(y(.03))} ${f1(X(.065))} ${f1(y(.09))}Q${f1(X(.1))} ${f1(y(.5))} ${f1(X(.11))} ${f1(y(1))}H${f1(X(-.12))}Q${f1(X(-.1))} ${f1(y(.5))} ${f1(X(-.075))} ${f1(y(.055))}Z`, { b: '#a8dcdc', g: '#28545f', s: '#6fe6c8' });
    for (const [a, b, c, d] of [[-.05, .1, .62, .018], [-.015, .16, .95, .013], [.03, .12, .75, .02], [.065, .35, 1, .012], [-.075, .45, 1, .013]]) A.add(poly([[X(a), y(b)], [X(a + d), y((b + c) / 2)], [X(a + d * .5), y(c)], [X(a - d), y((b + c) / 2)]]), { b: '#e8faf2', g: '#5a98a0', s: '#d8fff0' });
    const r = rng(4); for (let i = 0; i < 9; i++) A.add(puff(X((i - 4) * .055), base - 2 + r() * 5, 15 * S + r() * 14 * S, 9 * S + r() * 7 * S, 6, rng(i + 40)), { b: i % 2 ? '#c8ece4' : '#a3d6d4', ba: .8, g: '#1c3c44', s: '#4fb0a0', ga: .7 });
    for (const [a, b, s] of [[-.42, .06, 1], [-.28, -.05, .8], [.22, .13, .9], [.5, .38, .8]]) { A.add(puff(X(a), y(b) - 6 * S, 34 * S * s, 17 * S * s, 7, rng(90 + a * 50 | 0)), { b: '#1f5a5a', g: '#020a08' }); A.add(puff(X(a) + 4, y(b) - 11 * S, 24 * S * s, 10 * S * s, 6, rng(95 + a * 50 | 0)), { b: '#3f8a76', g: '#06181a' }); }
  });
}
function treeline(A, x0, x1, y, seed, k) { const r = rng(seed); A.group('Far trees', () => { for (const [dy, c, g] of [[0, mix('#1f5560', '#6fb0a4', k), '#010606'], [7, mix('#173f50', '#4f8f8c', k), '#010404']]) for (let x = x0; x < x1; x += 26 + r() * 40) { const s = 12 + r() * 22; A.add(puff(x, y + dy - s * .3, s * 1.45, s, 7, rng(1 + x | 0)), { b: c, g, s: '#06201c' }); } A.add(rect(x0 - 20, y + 2, x1 - x0 + 40, 12), { b: mix('#173f50', '#4f8f8c', k), g: '#010404' }); }); }
function lake(A, y0, y1, mx, R, seed, lamps = []) {
  const { W } = A, r = rng(seed);
  A.group('Lake', () => {
    A.add(rect(0, y0, W, y1 - y0), { b: { l: [0, y0, 0, y1], s: [[0, '#7cc4b8'], [.22, '#3f8794'], [1, '#17395a']] }, g: '#020a0e', s: { l: [0, y0, 0, y1], s: [[0, '#1c5a50'], [1, '#0a2c34']] } });
    const lens = (x, y, w, h, o) => A.add(`M${f1(x - w)} ${f1(y)}Q${f1(x - w * .4)} ${f1(y - h)} ${f1(x + w * .15)} ${f1(y - h * .7)}T${f1(x + w)} ${f1(y)}Q${f1(x + w * .3)} ${f1(y + h)} ${f1(x - w * .2)} ${f1(y + h * .7)}T${f1(x - w)} ${f1(y)}Z`, o);
    for (let i = 0; i < 70; i++) { const t = Math.pow(r(), 1.3), y = lerp(y0 + 4, y1 - 4, t); lens(r() * W, y, lerp(20, 110, t) * (.5 + r()), lerp(1.2, 4.5, t), { b: i % 3 ? mix('#5fa9ac', '#2a5f7c', t) : mix('#a4dccc', '#4f93a4', t), g: null, s: null }); }
    for (let i = 0; i < 26; i++) { const t = i / 25, y = lerp(y0 + 4, y1 - 6, t), w = R * lerp(.92, .5, t) * (.45 + r() * .75); lens(mx + (r() - .5) * R * .5, y, w, lerp(1.8, 5.5, t), { b: i % 2 ? '#dcf2e2' : '#a9d8d2', ba: lerp(1, .55, t), g: i % 2 ? '#7fb4bc' : '#3f7480', ga: lerp(.95, .4, t), s: '#a8f0d4', sa: .8 }); }
    lamps.forEach(([x, w, c]) => { for (let i = 0; i < 9; i++) { const y = lerp(y0 + 14, y1 - 10, (i + r() * .6) / 9); lens(x + (r() - .5) * w * .5, y, w * (.35 + r() * .5), 3, { b: mix(c, '#3f8794', .25), ba: .85 - i * .07, g: c, ga: .75 - i * .07, s: c, sa: .5 }); } });
  });
}
function lily(A, x, y, S, flower, seed) {
  const n = rng(seed)() * 6.28, a0 = n, a1 = n + 5.7, p = a => [x + Math.cos(a) * 30 * S, y + Math.sin(a) * 9 * S], arc = (dy, k) => { let d = `M${f1(x)} ${f1(y + dy)}`; for (let i = 0; i <= 10; i++) { const q = p(lerp(a0, a1, i / 10)); d += `L${f1(x + (q[0] - x) * k)} ${f1(y + dy + (q[1] - y) * k)}`; } return d + 'Z'; };
  A.add(arc(2.5 * S, 1), { b: '#123449', g: K }); A.add(arc(0, 1), { b: '#2c7a68', g: '#04120f', s: '#0f4a3c' }); A.add(arc(-1 * S, .72), { b: '#4a9c7c', g: '#071c17', s: '#1a6a54' });
  if (flower) lotus(A, x + 4 * S, y - 3 * S, S);
}
function lotus(A, x, y, S) {
  A.group('Lotus', () => { A.halo(x, y - 9 * S, 46 * S, '#ffb8d8', .5); const pet = (dx, h, w, c, g) => A.add(`M${f1(x + dx * .3 * S)} ${f1(y)}Q${f1(x + (dx - w) * S)} ${f1(y - h * .5 * S)} ${f1(x + dx * 1.25 * S)} ${f1(y - h * S)}Q${f1(x + (dx + w) * S)} ${f1(y - h * .45 * S)} ${f1(x + dx * .3 * S)} ${f1(y)}Z`, { b: c, g, s: g });
    for (const d of [-22, 22]) pet(d, 11, 7, '#c9789e', '#5c2a48'); for (const d of [-14, 14]) pet(d, 20, 8, '#e59ab8', '#8a4a68'); for (const d of [-7, 7]) pet(d, 25, 8, '#f6c0d2', '#b87a94'); pet(0, 27, 8, '#fff0ee', '#f0c0cc'); });
}
function lamp(A, x, y, r, c = '#ffcf7a') { A.halo(x, y, r * 6, '#ff9a4a', .55, { s: { r: [x, y, r * 7], s: [[0, '#ffc070', .7], [1, '#ff9a4a', 0]] } }); A.add(ell(x, y, r, r * 1.18), { b: '#f2a85a', g: '#ff9a40', s: '#ffc070' }); A.add(ell(x, y, r * .58, r * 1.18), { b: '#ffd48c', g: c, s: '#ffe9b8' }); for (const s of [-1, 1]) A.add(rect(x - r * .5, y + s * r * 1.14 - r * .13, r, r * .26), { b: '#7a3044', g: '#2a0f0c' }); }
function crown(A, x, y, w, h, n, seed, pal, gl) { // foliage: a pile of puffs, dark below, moonlit on top
  const r = rng(seed), B = []; for (let i = 0; i < n; i++) { const a = i / n * 6.283 + r(), k = .35 + r() * .62; B.push([x + Math.cos(a) * w * k * .74, y + Math.sin(a) * h * k * .66, w * (.24 + r() * .16), h * (.27 + r() * .17)]); } B.push([x, y, w * .46, h * .5]); B.sort((a, b) => a[1] - b[1]);
  for (const [px, py, rx, ry] of B) A.add(puff(px, py + ry * .16, rx * 1.1, ry * 1.1, 9, rng(1 + px * 7 | 0)), { b: pal[0], g: gl[0], s: gl[3] });
  for (const [px, py, rx, ry] of B) { const s = 1 + px * 3 | 0; A.add(puff(px - rx * .06, py - ry * .06, rx * .92, ry * .86, 9, rng(s)), { b: pal[1], g: gl[0], s: gl[3] }); A.add(puff(px - rx * .16, py - ry * .24, rx * .66, ry * .54, 8, rng(s + 5)), { b: pal[2], g: gl[1], s: gl[4] }); A.add(puff(px - rx * .26, py - ry * .4, rx * .36, ry * .26, 6, rng(s + 8)), { b: pal[3], g: gl[2], s: gl[5] }); }
  for (let i = 0; i < n * 5; i++) { const b = B[r() * B.length | 0], a = r() * 6.28, px = b[0] + Math.cos(a) * b[2] * .85, py = b[1] + Math.sin(a) * b[3] * .8, l = w * .02 + r() * w * .018, q = r() * 3; A.add(`M${f1(px)} ${f1(py)}q${f1(Math.cos(q) * l - Math.sin(q) * l * .5)} ${f1(Math.sin(q) * l + Math.cos(q) * l * .5)} ${f1(Math.cos(q) * l * 2)} ${f1(Math.sin(q) * l * 2)}q${f1(-Math.cos(q) * l + Math.sin(q) * l * .5)} ${f1(-Math.sin(q) * l - Math.cos(q) * l * .5)} ${f1(-Math.cos(q) * l * 2)} ${f1(-Math.sin(q) * l * 2)}Z`, { b: pal[i % 3 + 1], g: gl[i % 2], s: gl[3 + i % 3] }); }
}
const LEAF = [['#123f4a', '#1f6a5c', '#3f9a72', '#8fd694'], ['#010605', '#03110d', '#0c2a20', '#08281f', '#14503c', '#2f8a66']], DARK = [['#0b2036', '#143848', '#1f5655', '#3a7d6a'], ['#000202', '#010504', '#041210', '#03120f', '#0a2a22', '#164a3c']];
function pagoda(A, x, base, S) {
  const q = (a, b) => [x + a * S, base - b * S], F = (p, c, g, s) => face(A, p.map(a => q(...a)), c, g, s);
  const roof = (y, w, h, c) => { for (const s of [-1, 1]) A.add(`M${q(0, y + h).map(f1)}Q${q(s * w * .42, y + h * .4).map(f1)} ${q(s * w * 1.12, y + h * .28).map(f1)}Q${q(s * w * .9, y - h * .02).map(f1)} ${q(s * w * .62, y - h * .1).map(f1)}L${q(0, y - h * .1).map(f1)}Z`, { b: s > 0 ? '#1d4256' : '#3f7a86', g: '#02090b', s: '#0c3432' }); A.add(`M${q(-w * 1.12, y + h * .28).map(f1)}Q${q(-w * .9, y - h * .02).map(f1)} ${q(-w * .62, y - h * .1).map(f1)}L${q(w * .62, y - h * .1).map(f1)}Q${q(w * .9, y - h * .02).map(f1)} ${q(w * 1.12, y + h * .28).map(f1)}Q${q(w * .86, y - h * .16).map(f1)} ${q(w * .6, y - h * .24).map(f1)}L${q(-w * .6, y - h * .24).map(f1)}Q${q(-w * .86, y - h * .16).map(f1)} ${q(-w * 1.12, y + h * .28).map(f1)}Z`, { b: '#e0a05a', g: '#8a4a1c', s: '#c47a34' });
    for (const k of [-.55, -.28, .28, .55]) A.add(`M${q(k * w * .25, y + h * .8).map(f1)}Q${q(k * w * .8, y + h * .35).map(f1)} ${q(k * w * 1.15, y - h * .06).map(f1)}`, { b: k < 0 ? '#5f9aa0' : '#2c5a6c', g: '#041014', w: 2.4 * S }); };
  A.group('Shrine', () => {
    A.halo(x, base - 52 * S, 190 * S, '#ff9a4a', .7, { s: { r: [x, base - 52 * S, 230 * S], s: [[0, '#ffc070', .8], [1, '#ff9a4a', 0]] } });
    F([[-82, 0], [82, 0], [74, 15], [-74, 15]], st.m, '#2a1408'); F([[-74, 15], [74, 15], [74, 20], [-74, 20]], st.l, '#8a4a1c');
    F([[-58, 20], [58, 20], [58, 82], [-58, 82]], '#ffc27a', '#ffa850', '#ffd08a'); F([[-24, 20], [24, 20], [24, 82], [-24, 82]], '#ffe6b0', '#ffe0a0', '#fff6dc');
    for (const u of [-60, -26, 26, 60]) { F([[u - 5, 18], [u + 5, 18], [u + 5, 86], [u - 5, 86]], u < 0 ? wood.l : wood.m, '#4a1a10', '#6a2a18'); } for (const u of [-43, 43]) { F([[u - 1.4, 22], [u + 1.4, 22], [u + 1.4, 82], [u - 1.4, 82]], wood.m, '#7a3014'); F([[u - 14, 50], [u + 14, 50], [u + 14, 53], [u - 14, 53]], wood.m, '#7a3014'); } F([[-62, 76], [62, 76], [62, 86], [-62, 86]], wood.m, '#5a2010');
    roof(92, 104, 46); F([[-36, 120], [36, 120], [36, 146], [-36, 146]], wood.m, '#3a140c'); F([[-28, 123], [28, 123], [28, 142], [-28, 142]], '#ffc27a', '#ff9a40'); for (const u of [-10, 10]) F([[u - 2.4, 121], [u + 2.4, 121], [u + 2.4, 146], [u - 2.4, 146]], wood.l, '#4a1a10'); roof(150, 68, 44);
    F([[-4, 192], [4, 192], [2, 222], [-2, 222]], '#e0a05a', '#6a3414'); A.add(ell(...q(0, 205), 8 * S), { b: '#ffd07c', g: '#c47a34' });
    for (const s of [-1, 1]) lamp(A, ...q(s * 98, 84), 6.5 * S);
  });
}
function bridge(A, x0, y0, x1, y1, rise, w0, w1) { // an arched red bridge coming toward you
  const n = 16, P = t => { const x = lerp(x0, x1, t), y = lerp(y0, y1, t) - Math.sin(t * Math.PI * .92 + .08) * rise * (1 - t * .35); return [x, y, lerp(w0, w1, Math.pow(t, 1.25))]; };
  A.group('Bridge', () => {
    const L = [], Rr = []; for (let i = 0; i <= n; i++) { const [x, y, w] = P(i / n); L.push([x - w, y]); Rr.push([x + w, y]); }
    A.add(poly([...L, ...Rr.slice().reverse()]), { b: wood.d, g: '#0c0404' });
    for (let i = 0; i < n; i++) { const a = P(i / n), b = P((i + .8) / n); if (b[1] - a[1] < .6) continue; A.add(poly([[a[0] - a[2] * .94, a[1]], [a[0] + a[2] * .94, a[1]], [b[0] + b[2] * .94, b[1]], [b[0] - b[2] * .94, b[1]]]), { b: i % 2 ? '#c9705a' : '#b65a52', g: '#1c0a08', s: '#1a2a24' }); }
    for (const s of [-1, 1]) { const E = (dy, k = 1) => { const o = []; for (let i = 0; i <= n; i++) { const [x, y, w] = P(i / n); o.push([x + s * w * k, y - dy * w]); } return o; }; A.add(smooth(E(.62)), { b: s < 0 ? wood.l : wood.m, g: '#2a100a', w: 7 }); A.add(smooth(E(.32)), { b: wood.m, g: '#1a0806', w: 4 }); for (const i of [0, 4, 8, 12, 16]) { const [x, y, w] = P(i / n), h = w * .84, t = w * .085; face(A, [[x + s * w - t, y + 4], [x + s * w + t, y + 4], [x + s * w + t, y - h], [x + s * w - t, y - h]], s < 0 ? wood.l : wood.m, '#2a100a'); A.add(ell(x + s * w, y - h - t * .8, t * 1.5), { b: '#ffd07c', g: '#8a4a1c', s: '#c47a34' }); } }
  });
}
function bigTree(A, x, base, S, lamps = true) {
  const q = (a, b) => [x + a * S, base - b * S];
  A.group('Great tree', () => {
    const T = (pts, o) => A.add(smooth(pts.map(p => q(...p)), true, .17), o);
    crown(A, ...q(70, 330), 250 * S, 120 * S, 7, 21, DARK[0], DARK[1]);
    T([[-74, 0], [-44, 16], [-32, 60], [-40, 110], [-26, 160], [-60, 210], [-112, 246], [-100, 256], [-40, 236], [0, 200], [10, 250], [-8, 300], [8, 304], [34, 246], [36, 196], [80, 232], [140, 258], [148, 246], [96, 212], [52, 158], [40, 108], [52, 60], [60, 18], [98, 0]], { b: bark.m, g: '#0a0a0c', s: '#0c2a26' });
    T([[-74, 0], [-44, 16], [-32, 60], [-40, 110], [-26, 160], [-60, 210], [-112, 246], [-46, 224], [-8, 176], [-18, 112], [-10, 58], [-24, 14]], { b: bark.l, g: '#1a1210', s: '#1c4a42' }); T([[60, 18], [98, 0], [40, 2], [26, 30], [22, 110], [40, 170], [96, 212], [52, 158], [40, 108], [52, 60]], { b: bark.d, g: '#040405' });
    for (const p of [[[-4, 40], [4, 90], [-4, 140], [2, 90]], [[14, 20], [10, 70], [18, 120], [16, 70]]]) T(p, { b: bark.k, g: K });
    crown(A, ...q(-118, 292), 172 * S, 86 * S, 7, 5, ...LEAF); crown(A, ...q(148, 300), 176 * S, 92 * S, 7, 9, ...LEAF); crown(A, ...q(14, 366), 206 * S, 104 * S, 9, 14, ...LEAF);
    if (lamps) for (const [a, b, l] of [[-196, 250, 34], [-138, 232, 58], [-84, 244, 30], [60, 236, 46], [122, 244, 78], [176, 238, 40], [232, 262, 52]]) { const p = q(a, b), e = q(a, b - l); A.add(poly([p, e], false), { b: '#22324a', g: '#1a0c06', w: 1.6 }); lamp(A, e[0], e[1] + 8 * S, 8.5 * S); }
  });
}
function island(A, x, y, w, seed) { const r = rng(seed); A.group('Island', () => { A.add(`M${f1(x - w)} ${f1(y + 14)}Q${f1(x - w * .8)} ${f1(y - 16)} ${f1(x - w * .3)} ${f1(y - 20)}T${f1(x + w * .5)} ${f1(y - 16)}T${f1(x + w)} ${f1(y + 14)}Q${f1(x)} ${f1(y + 36)} ${f1(x - w)} ${f1(y + 14)}Z`, { b: '#1d4a55', g: '#020605' }); A.add(`M${f1(x - w * .95)} ${f1(y + 6)}Q${f1(x - w * .76)} ${f1(y - 18)} ${f1(x - w * .3)} ${f1(y - 22)}T${f1(x + w * .5)} ${f1(y - 18)}T${f1(x + w * .95)} ${f1(y + 6)}Q${f1(x + w * .3)} ${f1(y - 4)} ${f1(x)} ${f1(y + 4)}T${f1(x - w * .95)} ${f1(y + 6)}Z`, { b: '#4a9c7c', g: '#120e06', s: '#0f3a2c' }); for (let i = 0; i < 9; i++) rock(A, x + (i / 8 * 2 - 1) * w * .93, y + 17 + (r() - .5) * 8, 17 + r() * 20, i + seed); }); }
function rock(A, x, y, s, seed, g = '#020606') { const r = rng(seed * 13 + 1), h = s * (.62 + r() * .3); A.add(poly([[x - s, y], [x - s * .8, y - h * .6], [x - s * .25, y - h], [x + s * .4, y - h * .86], [x + s * .86, y - h * .4], [x + s, y]]), { b: st.d, g }); A.add(poly([[x - s * .8, y - h * .6], [x - s * .25, y - h], [x + s * .4, y - h * .86], [x + s * .1, y - h * .56], [x - s * .4, y - h * .46]]), { b: st.l, g: '#0c2028', s: '#1c5a58' }); A.add(poly([[x - s, y], [x - s * .8, y - h * .6], [x - s * .4, y - h * .46], [x - s * .5, y]]), { b: st.m, g }); }
function floor(A, cx, y0, S, ring) {
  const { W, H } = A, r = rng(5), y1 = H * 1.16;
  A.group('Stone terrace', () => {
    A.add(`M0 ${f1(y0 + 10)}Q${f1(W * .25)} ${f1(y0 - 8)} ${f1(W * .5)} ${f1(y0 + 2)}T${f1(W)} ${f1(y0 + 8)}V${H}H0Z`, { b: '#1f5a55', g: '#010605', s: '#06281f' });
    // flagstones laid toward the horizon: every joint runs to one point, so it reads as ground
    const vp = y0 - (H - y0) * .55; let y = y0 + 12, h = 13;
    while (y < H + 10) { const z0 = (y - vp) / (y0 - vp), z1 = (y + h - vp) / (y0 - vp), k = Math.min(1, (y - y0) / (H - y0)); let u = -1500 / z0 - r() * 90;
      while (u < 1500 / z0) { const du = 70 + r() * 70, g = 2.2 + k * 5, j = () => (r() - .5) * h * .2, L0 = cx + u * z0, R0 = cx + (u + du) * z0, L1 = cx + u * z1, R1 = cx + (u + du) * z1; u += du; if (R1 < -30 && R0 < -30 || L0 > W + 30 && L1 > W + 30) continue;
        const P = [[L0 + g, y + g * .5 + j() * .5], [(L0 + R0) / 2, y + g * .4 + j()], [R0 - g, y + g * .5 + j() * .5], [lerp(R0, R1, .5) - g + j(), y + h * .5], [R1 - g * 1.5, y + h - g], [(L1 + R1) / 2 + j(), y + h - g * .6], [L1 + g * 1.5, y + h - g], [lerp(L0, L1, .5) + g + j(), y + h * .5]], c = mix(mix('#5f8f98', '#3f6c80', r()), '#234560', k * .85);
        A.add(smooth(P, true, .07), { b: c, g: '#01070a', s: '#06242a' }); A.add(poly([P[0], P[1], P[2], [P[2][0] - 5, P[2][1] + h * .07 + 1.5], [P[1][0], P[1][1] + h * .09 + 2], [P[0][0] + 5, P[0][1] + h * .07 + 1.5]]), { b: mix(c, '#c8ece0', .4), g: '#04141a', s: '#0f4440' });
        if (r() > .86) { const a = P[1], b = P[6]; A.add(poly([[lerp(a[0], b[0], .25), lerp(a[1], b[1], .25)], [lerp(a[0], b[0], .5) + 6, lerp(a[1], b[1], .5)], [lerp(a[0], b[0], .8), lerp(a[1], b[1], .8)], [lerp(a[0], b[0], .52), lerp(a[1], b[1], .55)]]), { b: '#1b3a52', g: K }); }
        if (r() > .78) { const mx = lerp(L1, R1, r()), s = 9 + k * 20; A.add(puff(mx, y + h * .97, s * 1.7, s * .42, 7, rng(1 + mx | 0)), { b: '#2c7a68', g: '#02100c', s: '#0c3c2e' }); A.add(puff(mx - s * .2, y + h * .97 - s * .14, s, s * .22, 6, rng(3 + mx | 0)), { b: '#4a9c7c', g: '#04140f', s: '#0c3c2e' }); } } y += h; h *= 1.26; }
  });
  if (ring) A.group('Spirit ring', () => { const [x, y, R] = ring, e = .3, m = '#5fffc0'; A.halo(x, y, R * 1.45, '#28d89a', .3, { s: { r: [x, y, R * 1.9], s: [[0, '#6fffcc', .8], [1, '#28d89a', 0]] } }); A.add(ell(x, y, R * 1.06, R * 1.06 * e), { b: '#24506a', g: '#021210', s: '#0a3a30' });
    A.add(ringPath(x, y, R, R * e, 12), { b: '#7ae0c0', g: '#3fe0a4', s: '#b8ffe4', rule: 1 }); A.add(ringPath(x, y, R * .9, R * .9 * e, 4), { b: '#4fa49a', g: '#1c9a70', s: m, rule: 1 });
    for (let k = 0; k < 3; k++) { const a0 = k * 2.0944, O = [], I = []; for (let i = 0; i <= 14; i++) { const t = i / 14, a = a0 + t * 3.5, d = R * lerp(.1, .84, t), w = R * .055 * Math.sin(Math.PI * Math.min(1, t * 1.04)) + 1; O.push([x + Math.cos(a) * (d + w), y + Math.sin(a) * (d + w) * e]); I.push([x + Math.cos(a) * (d - w), y + Math.sin(a) * (d - w) * e]); } A.add(smooth([...O, ...I.reverse()], true), { b: '#9af0cc', g: '#4ff0b0', s: '#d8fff0' }); }
    A.add(ell(x, y, R * .07, R * .07 * e), { b: '#d8fff0', g: '#b8ffe0', s: '#ffffff' }); });
}
function lantern(A, x, y, S) { // stone lantern
  const q = (a, b) => [x + a * S, y - b * S], F = (p, c, g, s) => face(A, p.map(a => q(...a)), c, g, s);
  A.group('Stone lantern', () => { A.add(ell(x, y + 2 * S, 52 * S, 10 * S), { b: '#163248', g: '#0c0804' }); A.halo(x, y - 138 * S, 200 * S, '#ff9a4a', .62, { s: { r: [x, y - 138 * S, 240 * S], s: [[0, '#ffc070', .75], [1, '#ff9a4a', 0]] } });
    F([[-42, 0], [42, 0], [32, 20], [-32, 20]], st.m, '#1a0e08'); F([[-42, 0], [-10, 0], [-8, 20], [-32, 20]], st.l, '#2a160c'); F([[-15, 20], [15, 20], [12, 88], [-12, 88]], st.m, '#1a0e08'); F([[-15, 20], [-5, 20], [-4, 88], [-12, 88]], st.l, '#2a160c'); F([[5, 20], [15, 20], [12, 88], [5, 88]], st.d, '#0c0604');
    F([[-18, 86], [18, 86], [40, 106], [-40, 106]], st.d, '#8a4a1c'); F([[-40, 106], [40, 106], [38, 114], [-38, 114]], st.l, '#c4702c');
    F([[-28, 114], [28, 114], [28, 158], [-28, 158]], '#ffc27a', '#ffa84e', '#ffd08a'); F([[-13, 114], [13, 114], [13, 158], [-13, 158]], '#ffeab8', '#ffe4a8', '#fff6dc'); for (const u of [-30, -11, 11, 30]) F([[u - 3.4, 112], [u + 3.4, 112], [u + 3.4, 160], [u - 3.4, 160]], u < 0 ? st.l : st.m, '#4a220e');
    A.add(`M${q(-66, 156).map(f1)}Q${q(-34, 168).map(f1)} ${q(-14, 200).map(f1)}L${q(14, 200).map(f1)}Q${q(34, 168).map(f1)} ${q(66, 156).map(f1)}L${q(58, 150).map(f1)}H${f1(q(-58, 150)[0])}Z`, { b: st.m, g: '#0c0806' }); A.add(`M${q(-66, 156).map(f1)}Q${q(-34, 168).map(f1)} ${q(-14, 200).map(f1)}L${q(0, 200).map(f1)}Q${q(-10, 172).map(f1)} ${q(-24, 156).map(f1)}Z`, { b: st.l, g: '#0c1418', s: '#1c5a58' }); F([[-58, 150], [58, 150], [52, 157], [-52, 157]], st.d, '#c4702c', '#ffb060');
    A.add(ell(...q(0, 207), 10 * S), { b: st.l, g: '#081014' }); A.add(puff(x - 16 * S, y - 186 * S, 22 * S, 7 * S, 6, rng(3)), { b: '#4a9c7c', g: '#03120e' }); });
}
function shroom(A, x, y, S, c = '#5cf0c8') { const q = (a, b) => [f1(x + a * S), f1(y - b * S)].join(' '); A.halo(x, y - 26 * S, 74 * S, '#28d8b0', .6, { s: { r: [x, y - 26 * S, 90 * S], s: [[0, '#8affe0', .8], [1, '#28d8b0', 0]] } }); A.add(`M${q(-5, 0)}Q${q(-2, 16)} ${q(-4, 30)}H${f1(x + 4 * S)}Q${q(3, 14)} ${q(6, 0)}Z`, { b: '#a8dcd0', g: '#2c8a78' }); A.add(`M${q(-28, 27)}Q${q(-25, 52)} ${q(0, 54)}Q${q(25, 52)} ${q(28, 27)}Q${q(0, 20)} ${q(-28, 27)}Z`, { b: '#3fb8a4', g: '#28c8a4', s: '#7affdc' }); A.add(`M${q(-28, 27)}Q${q(-25, 52)} ${q(0, 54)}Q${q(4, 52)} ${q(6, 48)}Q${q(-14, 44)} ${q(-18, 26)}Z`, { b: '#8ff0d4', g: c, s: '#c8fff0' }); for (const [a, b, r] of [[6, 41, 4], [-6, 34, 2.6], [16, 33, 2.8]]) A.add(ell(x + a * S, y - b * S, r * S, r * .8 * S), { b: '#e0fff4', g: '#d0fff0', s: '#ffffff' }); }
function fern(A, x, y, S, dir, seed, dark) { const r = rng(seed), n = 5; for (let k = 0; k < n; k++) { const a = -Math.PI / 2 + dir * (.15 + k * .3) - (dir ? 0 : (k - 2) * .42), L = (74 - Math.abs(k - 1.5) * 9 + r() * 12) * S, ex = x + Math.cos(a) * L, ey = y + Math.sin(a) * L * .85, mx = x + Math.cos(a) * L * .5 - Math.sin(a) * 4, my = y + Math.sin(a) * L * .62, c = k % 2 ? (dark ? '#1f5a5a' : '#3f9a78') : (dark ? '#143f4a' : '#2c7a68'); for (let i = 1; i < 8; i++) { const t = i / 8, px = (1 - t) * (1 - t) * x + 2 * t * (1 - t) * mx + t * t * ex, py = (1 - t) * (1 - t) * y + 2 * t * (1 - t) * my + t * t * ey, l = 17 * S * (1.15 - t); for (const s of [-1, 1]) { const b = a + s * 1.05; A.add(`M${f1(px)} ${f1(py)}Q${f1(px + Math.cos(b - .4) * l * .6)} ${f1(py + Math.sin(b - .4) * l * .6)} ${f1(px + Math.cos(b) * l)} ${f1(py + Math.sin(b) * l)}Q${f1(px + Math.cos(b + .4) * l * .6)} ${f1(py + Math.sin(b + .4) * l * .6)} ${f1(px)} ${f1(py)}Z`, { b: c, g: '#02100c', s: '#0c3c2e' }); } } A.add(`M${f1(x)} ${f1(y)}Q${f1(mx)} ${f1(my)} ${f1(ex)} ${f1(ey)}`, { b: c, g: '#02100c', w: 2.4 * S }); } }
function frameTree(A, x, d, y1, S, seed, spread) { // the dark trunk and leaves at the edge of the picture; d = 1 left, -1 right
  const X = a => x + d * a * S;
  A.group('Framing tree', () => {
    const P = (p, o) => A.add(smooth(p.map(([a, b]) => [X(a), b]), true, .17), o);
    P([[-120, -40], [62, -40], [50, y1 * .22], [66, y1 * .42], [46, y1 * .66], [70, y1 * .86], [150, y1], [90, y1 + 20], [-140, y1 + 30]], { b: '#1a2f47', g: '#010304' }); P([[30, -40], [62, -40], [50, y1 * .22], [66, y1 * .42], [46, y1 * .66], [70, y1 * .86], [150, y1], [92, y1 * .94], [40, y1 * .84], [18, y1 * .66], [34, y1 * .42], [18, y1 * .2]], { b: '#4d7284', g: '#041012', s: '#0c3432' });
    for (const [a, t, l] of [[-10, .16, .2], [-34, .4, .24], [4, .55, .16], [-20, .74, .2]]) P([[a, y1 * t], [a + 8, y1 * (t + l * .5)], [a - 2, y1 * (t + l)], [a - 6, y1 * (t + l * .5)]], { b: '#0f1f35', g: K });
    P([[52, y1 * .2], [120, y1 * .1], [spread, y1 * .055], [spread + 8, y1 * .075], [130, y1 * .15], [54, y1 * .29]], { b: '#24405a', g: '#010304' });
    const r = rng(seed); crown(A, X(spread * .52), y1 * .02, spread * .74 * S, y1 * .13, 9, seed, ...DARK); crown(A, X(-10), y1 * .07, spread * .5 * S, y1 * .16, 7, seed + 3, ...DARK);
    for (let i = 0; i < 6; i++) { const a = 60 + i * spread * .155, L = y1 * (.07 + r() * .13), y0 = y1 * .11 - i * 4, vx = X(a); A.add(`M${f1(vx)} ${f1(y0)}q${f1(d * 7)} ${f1(L * .5)} 0 ${f1(L)}`, { b: '#1f5655', g: K, w: 2.6 }); for (let j = 1; j < 9; j++) { const yy = y0 + L * j / 8, s = j % 2 ? 1 : -1; A.add(`M${f1(vx + d * 3)} ${f1(yy)}q${f1(s * 9)} -7 ${f1(s * 15)} 2q${f1(-s * 8)} 6 ${f1(-s * 15)} -2Z`, { b: j % 3 ? '#1f5655' : '#3a7d6a', g: '#010504', s: '#0a2a22' }); } }
    // shelf mushrooms on the trunk
    for (const [t, k] of [[.36, 1], [.42, .7], [.6, .85], [.66, 1.1]]) { const mx = X(50), my = y1 * t, w = 32 * k * S; A.halo(mx + d * w * .3, my, w * 2.4, '#28d8b0', .5, { s: { r: [mx, my, w * 3], s: [[0, '#8affe0', .7], [1, '#28d8b0', 0]] } }); A.add(`M${f1(mx - d * w * .3)} ${f1(my + 6)}Q${f1(mx + d * w * .4)} ${f1(my - w * .62)} ${f1(mx + d * w)} ${f1(my)}Q${f1(mx + d * w * .4)} ${f1(my + w * .3)} ${f1(mx - d * w * .3)} ${f1(my + 6)}Z`, { b: '#5cd8bc', g: '#30d0a8', s: '#9affe4' }); A.add(`M${f1(mx - d * w * .3)} ${f1(my + 6)}Q${f1(mx + d * w * .4)} ${f1(my + w * .3)} ${f1(mx + d * w)} ${f1(my)}Q${f1(mx + d * w * .4)} ${f1(my + w * .08)} ${f1(mx - d * w * .3)} ${f1(my + 6)}Z`, { b: '#c8fff0', g: '#a8ffe4', s: '#e8fff8' }); }
  });
}
export function wide() {
  const A = new Art(2070, 900), hor = 420, mx = 890, my = 172, R = 124;
  sky(A, hor, mx, my, R); aurora(A, hor); streaks(A, [[180, 128, 460, 22, '#3f7a94', .6], [1040, 96, 520, 20, '#3f7a94', .55], [640, 250, 420, 18, '#6fb4b4', .6], [1420, 214, 460, 22, '#4f93a0', .5]], 3); moon(A, mx, my, R); streaks(A, [[700, 214, 330, 15, '#7fc0c4', .75]], 9);
  hills(A, ridge(-60, 2130, hor - 4, 130, 22, rng(31)), hor + 12, '#4a8a9c', '#7fbcbc', 'Far mountains'); hills(A, ridge(560, 2130, hor + 6, 88, 17, rng(8)), hor + 16, '#2f6a80', '#5f9fa4', 'Near mountains');
  cliff(A, 470, 168, hor + 14, 380, 1.1); treeline(A, -30, 320, hor + 10, 6, .15); treeline(A, 690, 2100, hor + 8, 7, .3);
  lake(A, hor + 12, 640, mx, R, 17, [[1330, 80, '#ff9a4a']]);
  island(A, 1440, 494, 330, 2); bigTree(A, 1510, 484, 1.04); pagoda(A, 1318, 484, 1.12); bridge(A, 1318, 492, 1352, 616, 40, 34, 74);
  A.group('Lily pads', () => { [[620, 500, .8, 1], [700, 536, 1, 0], [560, 548, 1.05, 1], [810, 566, 1.15, 0], [930, 522, .85, 1], [1010, 570, 1.2, 1], [1090, 528, .8, 0], [760, 596, 1.3, 1], [500, 596, 1.2, 0], [1180, 590, 1.2, 0], [1540, 568, 1.1, 1], [1640, 546, .9, 0], [1660, 598, 1.2, 1], [880, 490, .6, 0], [1120, 492, .6, 1]].sort((a, b) => a[1] - b[1]).forEach(([x, y, s, f], i) => lily(A, x, y, s, f, i + 3)); });
  floor(A, 1035, 620, 78, [1035, 814, 378]); A.group('Bank', () => { for (let i = 0; i < 27; i++) { const r = rng(i + 60); if (i > 15 && i < 19) continue; rock(A, i * 79 + r() * 20, 634 + r() * 10, 26 + r() * 20, i + 9); } });
  lantern(A, 322, 742, 1.18); lantern(A, 1236, 690, .86); lantern(A, 1470, 690, .86); lantern(A, 1748, 742, 1.18);
  A.group('Plants', () => { fern(A, 232, 740, 1.25, 0, 4); fern(A, 1850, 742, 1.3, 0, 8); fern(A, 452, 716, .8, 0, 12); fern(A, 1612, 716, .85, 0, 15); [[214, 770, 1.35], [262, 782, .95], [176, 744, 1], [404, 760, .85], [1842, 774, 1.3], [1796, 788, .9], [1886, 748, 1.05], [1660, 762, .85]].forEach(p => shroom(A, ...p)); });
  frameTree(A, 60, 1, 800, 1, 41, 330); frameTree(A, 2010, -1, 800, 1, 57, 330);
  return A;
}
export function tall() {
  const A = new Art(900, 1395), hor = 742, mx = 330, my = 380, R = 126;
  sky(A, hor, mx, my, R); aurora(A, hor); streaks(A, [[60, 250, 330, 20, '#3f7a94', .6], [470, 330, 380, 20, '#3f7a94', .55], [90, 560, 330, 18, '#6fb4b4', .6]], 3); moon(A, mx, my, R); streaks(A, [[180, 432, 300, 15, '#7fc0c4', .75]], 9);
  hills(A, ridge(-60, 960, hor - 4, 140, 12, rng(31)), hor + 12, '#4a8a9c', '#7fbcbc', 'Far mountains'); hills(A, ridge(330, 960, hor + 6, 90, 8, rng(8)), hor + 16, '#2f6a80', '#5f9fa4', 'Near mountains');
  cliff(A, 214, 480, hor + 14, 330, 1); treeline(A, -30, 110, hor + 10, 6, .15); treeline(A, 380, 930, hor + 8, 7, .3);
  lake(A, hor + 12, 1010, mx, R, 17, [[520, 70, '#ff9a4a']]);
  island(A, 600, 826, 270, 2); bigTree(A, 650, 816, .92); pagoda(A, 498, 816, 1); bridge(A, 498, 824, 530, 990, 40, 32, 78);
  A.group('Lily pads', () => { [[180, 830, .8, 1], [260, 868, 1, 0], [150, 900, 1.05, 1], [330, 912, 1.15, 1], [240, 950, 1.25, 0], [380, 850, .75, 0], [690, 900, 1.1, 1], [770, 936, 1.2, 0], [400, 960, 1.2, 1]].sort((a, b) => a[1] - b[1]).forEach(([x, y, s, f], i) => lily(A, x, y, s, f, i + 3)); });
  floor(A, 450, 990, 74, [450, 1230, 320]); A.group('Bank', () => { for (let i = 0; i < 12; i++) { const r = rng(i + 60); if (i > 5 && i < 8) continue; rock(A, i * 79 + r() * 20, 1004 + r() * 10, 26 + r() * 20, i + 9); } });
  lantern(A, 412, 1066, .82); lantern(A, 646, 1066, .82); lantern(A, 176, 1130, 1.12);
  A.group('Plants', () => { fern(A, 110, 1112, 1.1, 0, 4); fern(A, 786, 1112, 1.2, 0, 8); [[92, 1150, 1.3], [132, 1168, .9], [60, 1120, 1], [782, 1146, 1.3], [742, 1160, .9], [826, 1118, 1.05]].forEach(p => shroom(A, ...p)); });
  frameTree(A, 8, 1, 1180, .82, 41, 330); frameTree(A, 892, -1, 1180, .82, 57, 330);
  return A;
}
