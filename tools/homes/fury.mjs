import { Art, rng, lerp, mix, poly, smooth, ell, ringPath, rect, puff, cloud, ridge, f1 } from './lib.mjs';
const C = { rim: '#ff8a3c', hot: '#ffd27a', white: '#fff1c4', lava: '#ff5a1f', deep: '#c22f12' };
const stone = { l: '#9a7484', m: '#6b4a5f', d: '#432f48', k: '#2a1d33' }, gold = { l: '#ffd07c', m: '#cf8a40', d: '#824c35' }, iron = { l: '#8d7f97', m: '#574c68', d: '#352b45' };

function sky(A, hor, vx, vy) {
  const { W } = A;
  A.group('Sky', () => {
    A.add(rect(0, 0, W, hor + 60), { b: { l: [0, 0, 0, hor + 20], s: [[0, '#1f1740'], [.32, '#4b2858'], [.6, '#99415d'], [.82, '#e47a5c'], [1, '#ffc38a']] }, g: null, s: null });
    // light rings around the crater: flat, stacked, like a poster
    [[760, .07], [560, .1], [390, .15], [250, .22]].forEach(([r, a]) => A.add(ell(vx, vy, r), { b: '#ffb48a', ba: a * .5, g: '#d8401a', ga: a * 1.15, s: '#ff5a24', sa: a * 1.5 }));
  });
}
function clouds(A, list, seed, vx) {
  const r = rng(seed);
  A.group('Clouds', () => list.forEach(([x, y, w, h, c, t]) => {
    const near = Math.max(0, 1 - Math.abs(x + w / 2 - vx) / 900), s1 = 1 + Math.floor(r() * 1e6), a = cloud(x, y, w, h, rng(s1)), under = cloud(x + w * .06, y, w * .86, h * .42, rng(s1 + 7));
    A.add(a, { b: c, g: mix('#000000', '#5a1c10', near * .8), s: mix('#000000', '#8a2a12', near) });
    A.add(under, { b: mix(c, '#ffb08a', t), g: mix('#000000', '#c8461c', near * .75), s: mix('#000000', '#ff6a2a', near * .8) });
  }));
}
function hills(A, pts, base, col, lit, rim, name) {
  A.group(name, () => {
    A.add(poly([[pts[0][0] - 60, base], ...pts, [pts.at(-1)[0] + 70, base]]), { b: { l: [0, Math.min(...pts.map(p => p[1])), 0, base], s: [[0, col], [1, mix(col, '#e08a72', .4)]] } });
    for (let i = 1; i < pts.length - 1; i++) if (pts[i][1] < pts[i - 1][1] && pts[i][1] < pts[i + 1][1]) { // light side of each peak
      const p = pts[i], q = pts[i - 1], h = q[1] - p[1], w = p[0] - q[0];
      A.add(poly([p, [q[0], q[1]], [q[0] + w * .3, q[1] + h * .25], [p[0] - w * .32, p[1] + h * .55], [p[0] - w * .1, p[1] + h * .8], [p[0] + w * .06, p[1] + h * .35]]), { b: lit, g: rim, s: rim });
    }
  });
}
function volcano(A, cx, top, base, half, seed) {
  const r = rng(seed), rim = half * .115, P = (s, t) => rim + (half - rim) * Math.pow(t, 1.42);
  const side = s => { const o = []; for (let i = 0; i <= 13; i++) { const t = i / 13; o.push([cx + s * (P(s, t) + (i && i < 13 ? (r() - .5) * half * .05 : 0)), lerp(top, base, t) + (i ? (r() - .5) * 9 : 0)]); } return o; };
  const L = side(-1), R = side(1), rimPts = [[cx - rim, top], [cx - rim * .55, top + 13], [cx - rim * .2, top + 5], [cx + rim * .25, top + 16], [cx + rim * .6, top + 4], [cx + rim, top]];
  A.group('Volcano', () => {
    A.halo(cx, top, half * .95, '#ff5a1f', .55); A.haloS(cx, top - 30, half * 1.25, '#ff7a2a', .9);
    A.add(poly([...L.slice().reverse(), ...rimPts.slice(1, -1), ...R]), { b: { l: [0, top, 0, base], s: [[0, '#4a2946'], [.6, '#6a3b56'], [1, '#a55f66']] }, g: { l: [0, top, 0, base], s: [[0, '#4a130a'], [.45, '#100404'], [1, '#1c0806']] }, s: { l: [0, top, 0, base], s: [[0, '#7a240e'], [1, '#26090a']] } });
    // evening light on the left flank, in broken planes
    const mid = []; for (let i = 0; i <= 9; i++) { const t = i / 9; mid.push([cx - rim * .1 - P(1, t) * (.16 + (i % 2 ? .13 : -.04)) + (r() - .5) * 12, lerp(top + 9, base, t)]); }
    A.add(poly([...L.slice().reverse(), ...rimPts.slice(1, 3), ...mid]), { b: { l: [0, top, 0, base], s: [[0, '#754059'], [.7, '#97566a'], [1, '#c98079']] }, g: null, s: null });
    for (let i = 0; i < 12; i++) { const t = .16 + r() * .7, s = i % 5 < 3 ? -1 : 1, u = .3 + r() * .6, x = cx + s * P(s, t) * u, y = lerp(top, base, t), l = 40 + r() * 80, w = 7 + r() * 15, dx = s * l * (.45 + t * .7) * .8;
      A.add(poly([[x, y], [x + dx * .5 + w * .5, y + l * .5], [x + dx, y + l], [x + dx * .45 - w * .7, y + l * .56]]), { b: s < 0 ? (i % 2 ? '#b06b74' : '#6b3b56') : '#3a2140', g: null, s: null }); }
  });
  const flow = (pts, w0, w1) => { const a = [], b = []; pts.forEach((p, i) => { const q = pts[Math.min(pts.length - 1, i + 1)], o = pts[Math.max(0, i - 1)], dx = q[0] - o[0], dy = q[1] - o[1], m = Math.hypot(dx, dy) || 1, w = lerp(w0, w1, i / (pts.length - 1)) * (i % 2 ? 1.2 : .82); a.push([p[0] - dy / m * w, p[1] + dx / m * w]); b.push([p[0] + dy / m * w, p[1] - dx / m * w]); }); return smooth([...a, ...b.reverse()], true); };
  const stream = (dir, t1, w, sd) => { const q = rng(sd), pts = [], ph = q() * 6; const n = Math.max(5, Math.round(t1 * 15)); for (let i = 0; i <= n; i++) { const t = t1 * i / n; pts.push([cx + dir * P(1, t) + (i ? Math.sin(t * 9 + ph) * (4 + 20 * t) + Math.sin(t * 23 + ph * 2) * (3 + 8 * t) + (q() - .5) * 9 : 0), lerp(top + 6, base, t)]); } return [pts, w]; };
  const S = [stream(-.42, .66, 8, 3), stream(-.08, 1, 12, 8), stream(.34, .76, 7, 5), stream(.7, .4, 4, 12), stream(-.74, .36, 4, 21)];
  const fork = (from, k, dx, dy, w) => { const p = S[from][0][Math.min(k, S[from][0].length - 1)]; S.push([[p, [p[0] + dx * .22, p[1] + dy * .22], [p[0] + dx * .42, p[1] + dy * .5], [p[0] + dx * .78, p[1] + dy * .68], [p[0] + dx, p[1] + dy]], w]); };
  const H = base - top; fork(1, 6, half * .15, H * .3, 5); fork(1, 9, -half * .17, H * .3, 5.5); fork(0, 5, -half * .11, H * .22, 4); fork(2, 6, half * .12, H * .24, 4);
  A.group('Lava on the volcano', () => S.forEach(([p, w], i) => {
    A.add(flow(p, w * .85, w * 1.35), { b: '#8f2c2e', g: '#c4330f', s: '#ff5a1c' }); A.add(flow(p, w * .58, w * .85), { b: '#c1442f', g: '#ff6a22', s: '#ff9a3a' }); A.add(flow(p.slice(0, Math.max(3, p.length - 1)), w * .28, w * .3), { b: '#ff9a57', g: '#ffcf70', s: '#fff0b8' });
  }));
  A.group('Crater', () => { A.add(poly([[cx - rim * .98, top + 2], ...rimPts.slice(1, -1).map(p => [p[0], p[1] + 3]), [cx + rim * .98, top + 2], [cx + rim * .5, top + 25], [cx, top + 32], [cx - rim * .55, top + 24]]), { b: '#d2543a', g: '#ffb04e', s: '#fff0c0' }); });
}
function plume(A, cx, top, seed, k = 1, dir = 1) {
  const r = rng(seed), N = 11, B = []; for (let i = 0; i < N; i++) { const t = i / (N - 1); B.push([cx + dir * (Math.pow(t, 1.5) * 330 + (i % 2 ? 24 : -20) * (.4 + t)) * k, top - 6 - t * 250 * k, (32 + t * 108) * k, (27 + t * 62) * k, t]); }
  A.group('Smoke', () => B.reverse().forEach(([x, y, rx, ry, t]) => {
    const s = 1 + Math.floor(r() * 1e6), n = 9;
    A.add(puff(x, y, rx, ry, n, rng(s)), { b: mix('#5b2f4c', '#3a2350', t), g: mix('#7a2410', '#120304', Math.min(1, t * 1.25)), s: mix('#d24a18', '#3a0d08', t) });
    A.add(puff(x - rx * .1, y - ry * .12, rx * .8, ry * .76, n - 1, rng(s + 3)), { b: mix('#8a4256', '#523060', t), g: mix('#c4481c', '#1c0606', Math.min(1, t * 1.15)), s: mix('#ff7a30', '#5a1a0c', t) });
    A.add(puff(x - rx * .22, y - ry * .27, rx * .5, ry * .45, n - 2, rng(s + 9)), { b: mix('#d8786a', '#7a4a78', t), g: mix('#ff9a48', '#2a0a08', Math.min(1, t)), s: mix('#ffd080', '#8a2c14', t) });
  }));
}
function fountain(A, cx, top, k = 1) { // only in the surge picture: the volcano breaks open
  const r = rng(44);
  for (let i = 0; i < 15; i++) { const a = -Math.PI / 2 + (i - 7) * .15, l = (190 - Math.abs(i - 7) * 13 + r() * 30) * k, x1 = cx + Math.cos(a) * l * .5, y1 = top + Math.sin(a) * l, x2 = cx + Math.cos(a) * l * 1.25, y2 = top + Math.sin(a) * l * .55 + Math.abs(i - 7) * 9;
    A.add(`M${f1(cx - 9)} ${f1(top + 8)}Q${f1(x1)} ${f1(y1)} ${f1(x2)} ${f1(y2)}Q${f1(x1 + 7)} ${f1(y1 + 20)} ${f1(cx + 9)} ${f1(top + 8)}Z`, { b: null, g: null, s: i % 2 ? '#ff8a30' : '#ffc860' }); A.add(ell(x2, y2, 4 + r() * 5), { b: null, g: null, s: '#ffe2a0' }); }
}
const face = (A, pts, c, g = '#0b0304', s = g) => A.add(poly(pts), { b: c, g, s });
// a basalt column: three flat faces
function column(A, x, y, w, h, k, warm) {
  const t = w * .3, a = [x - w / 2, y], b = [x - w * .22, y + t * .55], c = [x + w * .26, y + t * .55], d = [x + w / 2, y], e = [x + w * .24, y - t * .5], f = [x - w * .26, y - t * .5], dn = p => [p[0], p[1] + h];
  face(A, [a, b, dn(b), dn(a)], mix('#8f5f70', '#c98079', k), mix('#1a0605', '#c8481a', warm * .9)); face(A, [b, c, dn(c), dn(b)], mix('#5a3a54', '#a8656c', k), mix('#0c0304', '#7a2610', warm)); face(A, [c, d, dn(d), dn(c)], mix('#3a2742', '#84505f', k), mix('#060203', '#3a1008', warm));
  face(A, [a, b, c, d, e, f], mix('#b98088', '#eaa58c', k), mix('#120404', '#5a1c0e', warm));
}
function basalt(A, x, y, w, h, n, seed, k, warm, name = 'Basalt') {
  const r = rng(seed), L = []; for (let i = 0; i < n; i++) { const u = r(), v = r(), e = 1 - Math.pow(Math.abs(u - .5) * 2, 1.6); L.push([x + (u - .5) * w, y - h * e * (.35 + (1 - v) * .75), v, e]); } L.sort((a, b) => a[2] - b[2]);
  A.group(name, () => L.forEach(([px, py, v]) => column(A, px, py + v * 20, w / n * (1.9 + v * .5), y + 24 + v * 18 - py, k, warm * (.4 + v * .6))));
}
function tower(A, x, base, w, h, k, o = {}) {
  const T = base - h, tw = w * .8, c = (a) => mix(a, '#e58f78', k), y = t => lerp(T, base, t), X = (s, t) => x + s * lerp(tw, w, t) / 2;
  A.group('Tower', () => {
    if (o.chim) { A.add(puff(x + w * .2, T - h * .24, w * .42, w * .22, 7, rng(x | 0)), { b: c('#6b3b58'), g: '#4a1509', s: '#7a240e', op: .8 }); A.halo(x, T - 8, w * .9, '#ff6a22', .7, { s: { r: [x, T - 8, w * .9], s: [[0, '#ff7a2a', .9], [1, '#ff7a2a', 0]] } }); }
    face(A, [[X(-1, 0), T], [X(-.28, 0), T], [X(-.28, 1), base], [X(-1, 1), base]], c('#8d6076')); face(A, [[X(-.28, 0), T], [X(.4, 0), T], [X(.4, 1), base], [X(-.28, 1), base]], c('#5c3f58')); face(A, [[X(.4, 0), T], [X(1, 0), T], [X(1, 1), base], [X(.4, 1), base]], c('#3d2944'));
    for (const t of [.3, .68]) { const b = h * .035; face(A, [[X(-1.05, t), y(t)], [X(1.05, t), y(t)], [X(1.05, t), y(t) + b], [X(-1.05, t), y(t) + b]], c(gold.m), '#5a2008'); face(A, [[X(-1.05, t), y(t)], [X(-.28, t), y(t)], [X(-.28, t), y(t) + b], [X(-1.05, t), y(t) + b]], c(gold.l), '#8a3a10'); }
    const ch = h * .1; face(A, [[X(-1.25, 0), T - ch], [X(1.25, 0), T - ch], [X(1.05, 0), T + ch * .5], [X(-1.05, 0), T + ch * .5]], c('#4b3350')); face(A, [[X(-1.25, 0), T - ch], [X(-.3, 0), T - ch], [X(-.28, 0), T + ch * .5], [X(-1.05, 0), T + ch * .5]], c('#a2748a'), '#1a0705');
for (const [u, k, o2] of [[-.98, 2.3, -.2], [-.4, 1.5, 0], [.22, 1.5, 0], [.82, 2.3, .2]]) { face(A, [[X(u - .26, 0), T - ch], [X(u + .26, 0), T - ch], [X(u + o2, 0), T - ch * (1 + k)]], c(u < 0 ? '#a2748a' : '#5c3f58')); face(A, [[X(u + .04, 0), T - ch], [X(u + .26, 0), T - ch], [X(u + o2, 0), T - ch * (1 + k)]], c(u < 0 ? '#6f4b64' : '#3d2944')); }
    face(A, [[X(-1.25, 0), T - ch * 1.05], [X(1.25, 0), T - ch * 1.05], [X(1.22, 0), T - ch * .7], [X(-1.22, 0), T - ch * .7]], c(gold.m), '#7a2c0e');
    const n = o.win ?? 3; for (let i = 0; i < n; i++) { const wx = x + (i - (n - 1) / 2) * w * .2 + w * .02, ww = w * .075, wy = y(.42), wh = h * .13; A.halo(wx, wy + wh / 2, w * .3, '#ff7a2a', .55); A.add(`M${f1(wx - ww)} ${f1(wy + wh)}V${f1(wy)}Q${f1(wx)} ${f1(wy - ww * 1.8)} ${f1(wx + ww)} ${f1(wy)}V${f1(wy + wh)}Z`, { b: '#e98a4a', g: '#ffb552', s: '#ffd488' }); }
  });
}
function chain(A, x0, y0, x1, y1, n, w, sag = 0) {
  for (let i = 0; i < n; i++) { const t = (i + .5) / n, x = lerp(x0, x1, t), y = lerp(y0, y1, t) + Math.sin(t * Math.PI) * sag, L = Math.hypot(x1 - x0, y1 - y0) / n * .66;
    if (i % 2) A.add(ell(x, y, w * .26, L), { b: iron.l, g: '#a0441a', s: '#c4551e' }); else A.add(ell(x, y, w * .62, L) + ell(x, y, w * .28, L * .6), { b: iron.m, g: '#4a1a0c', s: '#6a260f', rule: 1 }); }
}
function gate(A, cx, base, S) { // the great forge: two pylons, a beam, a hanging hammer and the anvil under it
  const q = (x, y) => [cx + x * S, base - y * S], F = (p, c, g, s) => face(A, p.map(a => q(a[0], a[1])), c, g, s);
  A.group('Forge gate', () => {
    A.halo(cx, base - 95 * S, 250 * S, '#ff6a22', .6, { s: { r: [cx, base - 95 * S, 330 * S], s: [[0, '#ff9a3a', .9], [1, '#ff6a22', 0]] } });
    for (const s of [-1, 1]) { const X = x => s * x;
      F([[X(172), 0], [X(98), 0], [X(112), 40], [X(158), 40]], s < 0 ? '#8d6478' : '#5a3e56', '#1c0705');
      const L = s < 0; // left pylon shows its lit outer face, right pylon its lava-lit inner face
      F([[X(160), 36], [X(138), 36], [X(136), 300], [X(148), 300]], L ? stone.l : stone.d, L ? '#140504' : '#0a0203'); F([[X(138), 36], [X(114), 36], [X(120), 300], [X(136), 300]], L ? stone.m : stone.m, '#5a1c0c', '#8a2e10'); F([[X(114), 36], [X(104), 36], [X(113), 300], [X(120), 300]], L ? stone.d : '#7a5468', '#e0611f', '#ff8a34');
      for (const y of [92, 168, 244]) { F([[X(162 - y * .045), y], [X(101 + y * .035), y], [X(101 + y * .035), y + 15], [X(162 - y * .045), y + 15]], gold.m, '#9a3c10'); F([[X(162 - y * .045), y + 11], [X(101 + y * .035), y + 11], [X(101 + y * .035), y + 15], [X(162 - y * .045), y + 15]], gold.l, '#d2601c'); }
      A.add(poly([q(X(131), 122), q(X(121), 137), q(X(131), 152), q(X(141), 137)]), { b: gold.l, g: '#ff8a34' });
      // horns
      A.add(`M${q(X(96), 350).map(f1)}Q${q(X(150), 372).map(f1)} ${q(X(176), 350).map(f1)}Q${q(X(236), 392).map(f1)} ${q(X(214), 486).map(f1)}Q${q(X(196), 424).map(f1)} ${q(X(150), 404).map(f1)}Q${q(X(112), 388).map(f1)} ${q(X(96), 350).map(f1)}Z`, { b: L ? '#c79a9a' : '#8a6478', g: '#1c0705' });
      A.add(`M${q(X(140), 352).map(f1)}Q${q(X(164), 360).map(f1)} ${q(X(176), 350).map(f1)}Q${q(X(236), 392).map(f1)} ${q(X(214), 486).map(f1)}Q${q(X(218), 412).map(f1)} ${q(X(172), 384).map(f1)}Q${q(X(150), 372).map(f1)} ${q(X(140), 352).map(f1)}Z`, { b: L ? '#8d6478' : '#4e3450', g: '#5a1c0c' });
      A.add(`M${q(X(132), 346).map(f1)}L${q(X(150), 346).map(f1)}Q${q(X(148), 380).map(f1)} ${q(X(128), 400).map(f1)}L${q(X(112), 390).map(f1)}Q${q(X(130), 372).map(f1)} ${q(X(132), 346).map(f1)}Z`, { b: gold.m, g: '#7a300e' });
    }
    F([[-186, 300], [186, 300], [174, 356], [-174, 356]], stone.m, '#1c0705'); F([[-186, 300], [186, 300], [184, 311], [-184, 311]], stone.d, '#d2551c', '#ff7a2a'); F([[-177, 342], [177, 342], [174, 356], [-174, 356]], stone.l, '#0c0303');
    for (const x of [-140, -70, 70, 140]) A.add(poly([q(x - 11, 327), q(x, 340), q(x + 11, 327), q(x, 314)]), { b: gold.m, g: '#8a3410' });
    A.add(poly([q(-40, 296), q(40, 296), q(34, 368), q(0, 384), q(-34, 368)]), { b: gold.d, g: '#5a1f0a' }); A.add(poly([q(-33, 303), q(0, 303), q(0, 376), q(-28, 363)]), { b: gold.l, g: '#7a300e' }); A.add(poly([q(0, 303), q(33, 303), q(28, 363), q(0, 376)]), { b: gold.m, g: '#5a1f0a' });
    A.add(`M${q(0, 362).map(f1)}Q${q(19, 338).map(f1)} ${q(10, 322).map(f1)}Q${q(0, 312).map(f1)} ${q(-10, 322).map(f1)}Q${q(-19, 334).map(f1)} ${q(-4, 342).map(f1)}Q${q(-6, 352).map(f1)} ${q(0, 362).map(f1)}Z`, { b: '#e0562c', g: '#ff9a3c', s: '#ffd488' });
    for (const s of [-1, 1]) chain(A, ...q(s * 44, 302), ...q(s * 44, 238), 6, 13 * S);
    for (const s of [-1, 1]) chain(A, ...q(s * 112, 214), ...q(s * 70, 210), 5, 10 * S, 9 * S);
    // hammer
    F([[-76, 186], [76, 186], [84, 198], [84, 228], [76, 240], [-76, 240], [-84, 228], [-84, 198]], iron.m, '#1c0906'); F([[-84, 198], [84, 198], [76, 186], [-76, 186]], iron.d, '#ff8a34', '#ffb552'); F([[-84, 228], [-76, 240], [76, 240], [84, 228]], iron.l, '#0b0304'); F([[-84, 198], [-58, 198], [-58, 228], [-84, 228]], iron.l, '#30100a');
    F([[-17, 182], [17, 182], [17, 244], [-17, 244]], gold.m, '#8a3410'); F([[-17, 182], [-3, 182], [-3, 244], [-17, 244]], gold.l, '#a8440f');
    // anvil
    A.halo(cx, base - 118 * S, 120 * S, '#ffb040', .9, { s: { r: [cx, base - 118 * S, 190 * S], s: [[0, '#ffe09a', 1], [1, '#ff7a2a', 0]] } });
    F([[-64, 0], [64, 0], [48, 26], [-48, 26]], iron.d, '#7a2a10'); F([[-34, 26], [34, 26], [26, 60], [-26, 60]], iron.m, '#4a180b'); F([[-34, 26], [-14, 26], [-12, 60], [-26, 60]], iron.l, '#5a1f0d');
    F([[-88, 100], [70, 100], [62, 76], [30, 60], [-30, 60], [-52, 78]], iron.m, '#5a1f0d'); F([[-88, 100], [70, 100], [70, 91], [-74, 91]], iron.l, '#ffb552'); 
    A.add(poly([q(-40, 101), q(38, 101), q(33, 119), q(-35, 119)]), { b: '#ffb06a', g: '#ffd98a', s: '#fff4d0' }); A.add(poly([q(-35, 119), q(33, 119), q(28, 125), q(-30, 125)]), { b: '#ffe2ae', g: '#fff4d0', s: '#ffffff' });
  });
}
function shore(A, x0, x1, y, seed) {
  const r = rng(seed); A.group('Far shore', () => { A.add(rect(x0, y - 30, x1 - x0, 50), { b: { l: [0, y - 30, 0, y + 14], s: [[0, '#ffb48a', 0], [1, '#ffb48a', .5]] }, g: { l: [0, y - 60, 0, y + 14], s: [[0, '#ff6a22', 0], [1, '#ff6a22', .5]] }, s: null });
    let x = x0 - 40; while (x < x1) { const w = 60 + r() * 150, h = 7 + r() * 17; A.add(poly([[x, y + 8], [x + w * .14, y - h * .5], [x + w * .32, y - h], [x + w * .5, y - h * .72], [x + w * .74, y - h * .85], [x + w, y + 8]]), { b: '#6b3a56', g: '#1c0705' }); A.add(poly([[x + w * .14, y - h * .5], [x + w * .32, y - h], [x + w * .5, y - h * .72], [x + w * .36, y + 4], [x + w * .2, y + 3]]), { b: '#a3626c', g: '#4a160a' }); x += w * (.8 + r() * .9); } });
}
function lake(A, x0, x1, y0, y1, seed) {
  const r = rng(seed);
  A.group('Lava lake', () => {
    A.add(rect(x0, y0, x1 - x0, y1 - y0), { b: { l: [0, y0, 0, y1], s: [[0, '#d8644c'], [.4, '#8f3440'], [1, '#54243f']] }, g: { l: [0, y0, 0, y1], s: [[0, '#d2441a'], [.5, '#a82c10'], [1, '#7a1d0c']] }, s: { l: [0, y0, 0, y1], s: [[0, '#ff6a26'], [1, '#b8380f']] } });
    const n = 95; for (let i = 0; i < n; i++) { const t = Math.pow((i + r()) / n, 1.25), y = lerp(y0 + 3, y1, t), w = lerp(20, 150, t) * (.6 + r()), h = lerp(1.6, 8.5, t), x = lerp(x0, x1, r()), dark = i % 5 < 2;
      A.add(`M${f1(x - w)} ${f1(y)}Q${f1(x - w * .3)} ${f1(y - h)} ${f1(x + w * .2)} ${f1(y - h * .5)}T${f1(x + w)} ${f1(y)}Q${f1(x + w * .3)} ${f1(y + h)} ${f1(x - w * .2)} ${f1(y + h * .6)}T${f1(x - w)} ${f1(y)}Z`, dark ? { b: '#4a2140', g: '#3a0c08', s: '#5a1509' } : { b: i % 5 === 2 ? '#ffb26a' : '#c9503f', g: i % 5 === 2 ? '#ffb552' : '#ff6a22', s: i % 5 === 2 ? '#ffe09a' : '#ff8a34' }); }
  });
}
function flame(A, x, y, h, w, seed) {
  const r = rng(seed), tongue = (dx, hh, ww, lean) => `M${f1(x + dx - ww)} ${f1(y)}C${f1(x + dx - ww * 1.25)} ${f1(y - hh * .38)} ${f1(x + dx - ww * .2 + lean * .4)} ${f1(y - hh * .52)} ${f1(x + dx + lean)} ${f1(y - hh)}C${f1(x + dx + ww * .35 + lean * .6)} ${f1(y - hh * .6)} ${f1(x + dx + ww * 1.35)} ${f1(y - hh * .36)} ${f1(x + dx + ww)} ${f1(y)}Q${f1(x + dx)} ${f1(y + hh * .13)} ${f1(x + dx - ww)} ${f1(y)}Z`;
  const T = [[-w * .5, h * .62, w * .36, -w * .22], [w * .5, h * .7, w * .36, w * .25], [0, h, w * .55, w * .08]];
  for (const t of T) A.add(tongue(...t), { b: '#d9482f', g: '#ff5a1c', s: '#ff7a2a' }); for (const [a, b, c, d] of T) A.add(tongue(a * .85, b * .72, c * .7, d * .6), { b: '#ff8f4a', g: '#ffa040', s: '#ffc060' }); for (const [a, b, c, d] of T) A.add(tongue(a * .6, b * .42, c * .46, d * .3), { b: '#ffd79a', g: '#ffe9a8', s: '#fff8dc' });
  for (let i = 0; i < 4; i++) A.add(ell(x + (r() - .5) * w * 1.7, y - h * (.85 + r() * .4), 2 + r() * 2.6), { b: '#ffa25a', g: '#ffb552', s: '#ffd488' });
}
function brazier(A, x, y, S, seed) { // y = floor
  const q = (a, b) => [x + a * S, y - b * S], F = (p, c, g) => face(A, p.map(a => q(...a)), c, g);
  A.group('Brazier', () => {
    A.add(ell(x, y + 3 * S, 62 * S, 13 * S), { b: '#241831', g: '#2c0d06', op: .9 }); A.halo(x, y - 175 * S, 260 * S, '#ff7a2a', .75, { s: { r: [x, y - 175 * S, 300 * S], s: [[0, '#ff9a3a', .85], [1, '#ff6a22', 0]] } });
    F([[-46, 0], [46, 0], [30, 18], [-30, 18]], iron.d, '#3a1409'); F([[-46, 0], [-8, 0], [-6, 18], [-30, 18]], iron.l, '#5a200e'); F([[-10, 18], [10, 18], [8, 96], [-8, 96]], iron.m, '#4a190b'); F([[-10, 18], [-3, 18], [-3, 96], [-8, 96]], iron.l, '#8a3412'); F([[-18, 52], [18, 52], [18, 64], [-18, 64]], gold.m, '#a8440f'); 
    flame(A, x, y - 138 * S, 118 * S, 46 * S, seed);
    A.add(`M${q(-70, 146).map(f1)}Q${q(-52, 96).map(f1)} ${q(0, 92).map(f1)}Q${q(52, 96).map(f1)} ${q(70, 146).map(f1)}Q${q(0, 126).map(f1)} ${q(-70, 146).map(f1)}Z`, { b: iron.d, g: '#1c0906' }); A.add(`M${q(-70, 146).map(f1)}Q${q(-52, 96).map(f1)} ${q(0, 92).map(f1)}Q${q(-34, 108).map(f1)} ${q(-46, 137).map(f1)}Z`, { b: iron.l, g: '#5a200e' });
    A.add(`M${q(-72, 148).map(f1)}Q${q(0, 126).map(f1)} ${q(72, 148).map(f1)}L${q(70, 138).map(f1)}Q${q(0, 115).map(f1)} ${q(-70, 138).map(f1)}Z`, { b: gold.m, g: '#ffa040', s: '#ffc060' });
    for (const s of [-1, 1]) A.add(`M${q(s * 58, 142).map(f1)}Q${q(s * 88, 158).map(f1)} ${q(s * 84, 196).map(f1)}Q${q(s * 70, 166).map(f1)} ${q(s * 46, 136).map(f1)}Z`, { b: s < 0 ? iron.l : iron.m, g: '#a8440f' });
  });
}
function wall(A, x0, x1, y, h, n, seed) {
  const r = rng(seed), w = (x1 - x0) / n;
  A.group('Parapet', () => { for (let i = 0; i < n; i++) { const x = x0 + i * w, g = 3, j = (r() - .5) * 4, c = r() * .25;
    face(A, [[x + g, y + j], [x + w - g, y + j], [x + w - g, y + h], [x + g, y + h]], mix(stone.m, stone.d, c), '#0b0304'); face(A, [[x + g, y + j], [x + w - g, y + j], [x + w - g - 5, y + j - 11], [x + g + 5, y + j - 11]], mix(stone.l, stone.m, c), '#c4501c', '#ff7a2a'); face(A, [[x + g, y + j], [x + g + 6, y + j], [x + g + 6, y + h], [x + g, y + h]], mix('#a9808e', stone.m, c), '#0b0304');
    if (i % 3 === 1) A.add(poly([[x + w / 2, y + h * .22], [x + w / 2 + h * .17, y + h * .5], [x + w / 2, y + h * .78], [x + w / 2 - h * .17, y + h * .5]]), { b: gold.d, g: '#8a3410', s: '#ff8a34' }); } });
}
function floor(A, cx, y0, y1, S, ring) {
  const { W } = A, proj = (u, v) => { const z = 1 / (1 - v * .72), k = (z - 1) / (1 / .28 - 1); return [cx + u * S * z, lerp(y0, y1, k)]; }; // u sideways, v 0 far .. 1 near
  const r = rng(77);
  A.group('Terrace floor', () => {
    A.add(rect(0, y0, W, A.H - y0), { b: '#33213a', g: { l: [0, y0, 0, A.H], s: [[0, '#8a2a10'], [1, '#b83c12']] }, s: { l: [0, y0, 0, A.H], s: [[0, '#d24a18'], [1, '#ff6a22']] } });
    const du = 1.5, dv = .115; for (let j = -1; j < 10; j++) for (let i = -16; i <= 16; i++) { const u = (i + (j % 2 ? .5 : 0)) * du, v = j * dv; const H = [[-.5, -.33], [0, -.66], [.5, -.33], [.5, .33], [0, .66], [-.5, .33]].map(([a, b]) => proj(u + a * du * .955, v + b * dv * .94)); if (H.every(p => p[0] < -20) || H.every(p => p[0] > W + 20) || H.every(p => p[1] < y0 - 4)) continue; const P = H.map(p => [p[0], Math.max(y0, p[1])]);
      const n = r(), c = mix(mix('#6d4d62', '#54394f', n), '#392742', Math.max(0, v) * .55); A.add(poly(P), { b: c, g: mix('#0a0303', '#190705', n) }); A.add(poly([P[0], P[1], P[2], [P[2][0] - 5, P[2][1] + 4], [P[1][0], P[1][1] + 6], [P[0][0] + 5, P[0][1] + 4]]), { b: mix(c, '#c08c96', .42), g: null, s: null });
      if (n > .8) A.add(poly([[lerp(P[1][0], P[4][0], .1), lerp(P[1][1], P[4][1], .2)], [lerp(P[0][0], P[3][0], .6), lerp(P[0][1], P[3][1], .5)], [lerp(P[0][0], P[3][0], .5), lerp(P[0][1], P[3][1], .52)]]), { b: '#2b1c33', g: '#4a160a' }); }
  });
  if (ring) A.group('Rune ring', () => { const [x, y, R] = ring, e = .3; A.halo(x, y, R * 1.35, '#ff5a1c', .28, { s: { r: [x, y, R * 1.7], s: [[0, '#ff8a34', .8], [1, '#ff5a1c', 0]] } });
    A.add(ringPath(x, y, R, R * e, 30), { b: '#8a5a3c', g: '#1c0705', rule: 1 }); A.add(ringPath(x, y, R - 7, (R - 7) * e, 15), { b: '#d2603c', g: '#ff6a22', s: '#ffb552', rule: 1 }); A.add(ringPath(x, y, R * .74, R * .74 * e, 8), { b: gold.m, g: '#c4501c', s: '#ff9a3c', rule: 1 });
    const at = (k, a) => [x + Math.cos(a) * R * k, y + Math.sin(a) * R * k * e];
    for (let i = 0; i < 16; i++) { const a = i / 16 * 6.2832 + .098 * 0, big = i % 2 === 0, h = big ? .69 : .5, w = big ? .13 : .1; A.add(poly([at(h, a), at(.3, a + w * 1.6), at(.24, a)]), { b: big ? '#d2603c' : '#8a5a3c', g: big ? '#ff6a22' : '#8a3410', s: '#ffb552' }); A.add(poly([at(h, a), at(.3, a - w * 1.6), at(.24, a)]), { b: big ? gold.l : gold.d, g: big ? '#ffa040' : '#c4501c', s: '#ffe09a' }); }
    A.add(ell(x, y, R * .17, R * .17 * e), { b: '#d2603c', g: '#ff8a34', s: '#ffe09a' }); A.add(ell(x, y, R * .1, R * .1 * e), { b: '#ffd07c', g: '#ffe29a', s: '#fff8dc' }); });
}
function pillar(A, x, y0, y1, w, side) { // side -1 = left edge, its lit face looks into the scene
  const F = (a, b, c, g, s) => face(A, [[x + a * w, y0], [x + b * w, y0], [x + b * w, y1], [x + a * w, y1]], c, g, s), d = side;
  A.group('Pillar', () => {
    F(-.5 * d, -.18 * d, '#2f2039'); F(-.18 * d, .2 * d, '#4a3349', '#120504'); F(.2 * d, .42 * d, '#6e4c60', '#5a1c0c', '#8a2e10'); F(.42 * d, .5 * d, '#a37686', '#e8661f', '#ff9a3c');
    for (let i = 0; i < 3; i++) { const u = (-.36 + i * .2) * d; F(u, u + .035 * d, '#22172c'); }
    for (const t of [.2, .47, .8]) { const y = lerp(y0, y1, t), h = w * .23, B = (a, b, c, g, s, k0 = 0, k1 = 1) => face(A, [[x + a * w * 1.12, y + h * k0], [x + b * w * 1.12, y + h * k0], [x + b * w * 1.12, y + h * k1], [x + a * w * 1.12, y + h * k1]], c, g, s);
      B(-.5 * d, .5 * d, gold.d, '#3a1408'); B(-.1 * d, .5 * d, gold.m, '#8a3410'); B(.3 * d, .5 * d, gold.l, '#ff8a34', '#ffc060'); B(-.5 * d, .5 * d, '#5a3530', '#1c0805', '#1c0805', .8, 1); for (let i = 0; i < 3; i++) { const u = (-.28 + i * .24) * d; A.add(poly([[x + u * w, y + h * .16], [x + (u + .07) * w, y + h * .42], [x + u * w, y + h * .68], [x + (u - .07) * w, y + h * .42]]), { b: '#4a2c34', g: i === 2 ? '#ffb552' : '#2a0e06' }); } }
    // foot
    const b = y1, h = w * .34; face(A, [[x - .72 * w, b + h * .3], [x + .72 * w, b + h * .3], [x + .54 * w, b - h], [x - .54 * w, b - h]], '#3d2a42', '#120504'); face(A, d < 0 ? [[x - .72 * w, b + h * .3], [x - .4 * w, b + h * .3], [x - .3 * w, b - h], [x - .54 * w, b - h]] : [[x + .72 * w, b + h * .3], [x + .4 * w, b + h * .3], [x + .3 * w, b - h], [x + .54 * w, b - h]], '#8a6074', '#d2551c', '#ff8a34');
  });
}
function banner(A, x, y, w, h) {
  A.group('Banner', () => { face(A, [[x - w * .62, y - 9], [x + w * .62, y - 9], [x + w * .62, y], [x - w * .62, y]], gold.m, '#8a3410');
    A.add(poly([[x - w / 2, y], [x + w / 2, y], [x + w / 2, y + h], [x, y + h * .84], [x - w / 2, y + h]]), { b: '#a52a3d', g: '#2a0806' }); A.add(poly([[x + w * .14, y], [x + w / 2, y], [x + w / 2, y + h], [x + w * .14, y + h * .885]]), { b: '#741d36', g: '#160404' }); A.add(poly([[x - w * .4, y], [x - w * .32, y], [x - w * .32, y + h * .955], [x - w * .4, y + h * .973]]), { b: gold.m, g: '#6a240b' });
    const q = (a, b) => [f1(x + a * w), f1(y + h * .42 - b * w)].join(' '); A.add(`M${q(.02, .5)}Q${q(.4, .08)} ${q(.2, -.2)}Q${q(.02, -.42)} ${q(-.17, -.2)}Q${q(-.32, .02)} ${q(-.08, .12)}Q${q(-.1, .32)} ${q(.02, .5)}Z`, { b: gold.l, g: '#d2551c', s: '#ffb552' }); A.add(`M${q(.03, .16)}Q${q(.19, -.06)} ${q(.1, -.18)}Q${q(.02, -.27)} ${q(-.07, -.17)}Q${q(-.12, -.04)} ${q(.03, .16)}Z`, { b: '#a52a3d', g: '#2a0806' }); });
}
function anvilSword(A, x, y, S) {
  const q = (a, b) => [x + a * S, y - b * S], F = (p, c, g, s) => face(A, p.map(a => q(...a)), c, g, s);
  A.group('Sword on the anvil', () => {
    A.add(ell(x, y + 4 * S, 104 * S, 20 * S), { b: '#241831', g: '#2c0d06' }); A.halo(x + 4 * S, y - 190 * S, 190 * S, '#ff7a2a', .6);
    F([[-84, 0], [84, 0], [66, 44], [-66, 44]], '#3f2b44', '#2a0d07'); F([[-84, 0], [-26, 0], [-20, 44], [-66, 44]], stone.l, '#3a1208'); F([[-40, 44], [40, 44], [30, 78], [-30, 78]], iron.m, '#3a140a'); F([[-40, 44], [-14, 44], [-11, 78], [-30, 78]], iron.l, '#6a2610');
    F([[-108, 124], [80, 124], [72, 98], [34, 78], [-34, 78], [-62, 96]], iron.m, '#3a140a'); F([[-108, 124], [80, 124], [80, 114], [-92, 114]], iron.l, '#ffa040', '#ffd488');
    // blade, point down in the anvil, white hot at the tip
    F([[-15, 122], [13, 122], [17, 318], [-17, 318]], '#ff9a5a', '#ff6a22', '#ffa040'); F([[-15, 122], [-1, 122], [0, 318], [-17, 318]], '#ffc58a', '#ffa040', '#ffe09a'); F([[-13, 122], [11, 122], [12, 196], [-14, 196]], '#ffe3b4', '#ffe29a', '#fffbe6'); F([[-3, 200], [3, 200], [4, 300], [-4, 300]], '#d8603c', '#c4400f', '#ff8a34');
    A.add(`M${q(-62, 338).map(f1)}Q${q(-30, 314).map(f1)} ${q(0, 316).map(f1)}Q${q(30, 314).map(f1)} ${q(62, 338).map(f1)}L${q(56, 350).map(f1)}Q${q(26, 330).map(f1)} ${q(0, 332).map(f1)}Q${q(-26, 330).map(f1)} ${q(-56, 350).map(f1)}Z`, { b: gold.m, g: '#e0611f' }); F([[-8, 330], [8, 330], [7, 384], [-7, 384]], '#4a2a3a', '#2a0d07'); for (const h of [340, 354, 368]) F([[-9, h], [9, h + 5], [9, h + 9], [-9, h + 4]], gold.d, '#5a1f0a');
    A.add(poly([q(0, 382), q(13, 395), q(0, 410), q(-13, 395)]), { b: gold.l, g: '#ff8a34' });
  });
}
function ingots(A, x, y, S) {
  A.group('Hot ingots', () => { A.halo(x, y - 30 * S, 170 * S, '#ff8a30', .7); const one = (a, b) => { const q = (u, v) => [x + (a + u) * S, y - (b + v) * S]; A.add(poly([q(-30, 0), q(26, 0), q(21, 22), q(-24, 22)]), { b: '#f0824a', g: '#ff7a24', s: '#ffa040' }); A.add(poly([q(26, 0), q(40, 9), q(33, 29), q(21, 22)]), { b: '#b8483a', g: '#d2440f', s: '#ff7a24' }); A.add(poly([q(-24, 22), q(21, 22), q(33, 29), q(-10, 29)]), { b: '#ffd89c', g: '#ffe29a', s: '#fff6d8' }); };
    for (const p of [[-72, 0], [0, 0], [72, 0], [-36, 24], [36, 24], [0, 48]]) one(...p); });
}
function hangers(A, list) { A.group('Hanging chains', () => list.forEach(([x, len, hook]) => { chain(A, x, -10, x, len, Math.round(len / 15), 15); if (hook) A.add(`M${f1(x)} ${f1(len)}q16 6 14 24q-3 20 -22 16q12 -4 11 -16q-1 -10 -9 -14Z`, { b: iron.l, g: '#8a3412' }); })); }

export function wide() {
  const A = new Art(2070, 900), hor = 486, vx = 830, vy = 150;
  sky(A, hor, vx, vy);
  clouds(A, [[-90, 232, 520, 66, '#6b3560', .25], [1220, 186, 560, 70, '#6b3560', .22], [1560, 300, 620, 62, '#a34f66', .4], [150, 338, 460, 48, '#b85a66', .45], [1010, 372, 420, 40, '#d4746a', .5]], 5, vx);
  plume(A, vx, vy, 11, 1, 1);
  hills(A, ridge(-60, 2130, 452, 120, 26, rng(9)), hor + 20, '#9c5468', '#d98676', '#3a100a', 'Far mountains');
  volcano(A, vx, vy, hor + 14, 560, 4); fountain(A, vx, vy);
  hills(A, ridge(-60, 620, 480, 96, 9, rng(15)), hor + 24, '#73405c', '#b96b70', '#5a1a0c', 'Near mountains left'); hills(A, ridge(1240, 2130, 480, 110, 11, rng(23)), hor + 24, '#73405c', '#b96b70', '#5a1a0c', 'Near mountains right');
  tower(A, 356, hor + 40, 104, 262, .24, { chim: 1 }); tower(A, 476, hor + 44, 72, 168, .3, { win: 2 }); tower(A, 1108, hor + 36, 64, 130, .4, { win: 2, chim: 1 }); tower(A, 1706, hor + 44, 122, 292, .2, { chim: 1 }); tower(A, 1846, hor + 48, 84, 190, .16, { win: 2 }); tower(A, 1566, hor + 40, 66, 176, .3, { win: 2 });
  shore(A, 0, 2070, hor + 18, 71); lake(A, 0, 2070, hor + 24, 640, 31);
  basalt(A, 250, 600, 330, 74, 13, 6, .12, 1, 'Basalt left'); basalt(A, 1770, 600, 360, 84, 14, 16, .1, 1, 'Basalt right'); basalt(A, 900, 566, 190, 30, 8, 26, .25, 1, 'Basalt islet');
  basalt(A, 1360, 612, 420, 54, 17, 36, .08, 1, 'Forge rock'); gate(A, 1360, 586, 1.14);
  floor(A, 1035, 640, 1150, 78, [1035, 836, 430]);
  wall(A, -20, 640, 606, 46, 8, 3); wall(A, 1450, 2090, 606, 46, 8, 5); wall(A, 640, 1450, 628, 22, 11, 8);
  banner(A, 1868, 118, 92, 250); banner(A, 198, 118, 92, 250);
  brazier(A, 318, 762, 1.12, 5); brazier(A, 1722, 762, 1.12, 9); anvilSword(A, 505, 790, .98); ingots(A, 1530, 786, 1.02);
  pillar(A, 70, -10, 800, 152, 1); pillar(A, 2000, -10, 800, 152, -1);
  hangers(A, [[262, 92, 1], [300, 56, 0], [1782, 104, 1], [1740, 60, 0]]);
  return A;
}
export function tall() {
  const A = new Art(900, 1395), hor = 770, vx = 400, vy = 372;
  sky(A, hor, vx, vy);
  clouds(A, [[-120, 250, 420, 60, '#4b2a58', .16], [560, 330, 420, 66, '#6b3560', .22], [-60, 480, 330, 52, '#99485f', .34], [640, 560, 340, 50, '#b85a66', .42]], 5, vx);
  plume(A, vx, vy, 11, 1.12, 1);
  hills(A, ridge(-60, 960, 742, 120, 13, rng(9)), hor + 20, '#9c5468', '#d98676', '#3a100a', 'Far mountains');
  volcano(A, vx, vy, hor + 14, 440, 4); fountain(A, vx, vy);
  hills(A, ridge(-60, 260, 764, 90, 5, rng(15)), hor + 24, '#73405c', '#b96b70', '#5a1a0c', 'Near mountains left'); hills(A, ridge(620, 960, 764, 100, 5, rng(23)), hor + 24, '#73405c', '#b96b70', '#5a1a0c', 'Near mountains right');
  tower(A, 150, hor + 40, 84, 210, .24, { chim: 1 }); tower(A, 800, hor + 44, 96, 250, .2, { chim: 1 });
  shore(A, 0, 900, hor + 18, 71); lake(A, 0, 900, hor + 24, 960, 31);
  basalt(A, 130, 900, 260, 66, 11, 6, .12, 1, 'Basalt left'); basalt(A, 810, 900, 240, 70, 10, 16, .1, 1, 'Basalt right');
  basalt(A, 545, 916, 350, 48, 15, 36, .08, 1, 'Forge rock'); gate(A, 545, 892, .98);
  floor(A, 450, 965, 1560, 74, [450, 1210, 340]);
  wall(A, -20, 300, 934, 42, 4, 3); wall(A, 660, 920, 934, 42, 4, 5); wall(A, 300, 660, 954, 20, 6, 8);
  brazier(A, 748, 1090, 1.05, 9); anvilSword(A, 190, 1130, .95); ingots(A, 690, 1190, .95);
  pillar(A, 24, -10, 1090, 108, 1); pillar(A, 876, -10, 1090, 108, -1);
  hangers(A, [[128, 210, 1], [160, 120, 0], [768, 190, 1]]);
  return A;
}
