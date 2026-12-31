// Small drawing kit: every shape is placed once and lands in three pictures at the same depth:
//   base  - the scene in its evening or moonlit colours
//   glow  - only the scene's own light, on black (shapes without light of their own hide what is behind them)
//   surge - the extra light one point from winning, also on black
export const f1 = n => (Math.round(n * 10) / 10).toString();
export const rng = s => () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
export const lerp = (a, b, t) => a + (b - a) * t;
const hx = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));
export const mix = (a, b, t) => { const A = hx(a), B = hx(b); return '#' + A.map((v, i) => Math.max(0, Math.min(255, Math.round(lerp(v, B[i], t)))).toString(16).padStart(2, '0')).join(''); };
export const poly = (pts, close = true) => 'M' + pts.map(p => f1(p[0]) + ' ' + f1(p[1])).join('L') + (close ? 'Z' : '');
export function smooth(pts, close = false, k = 1 / 6) {
  const n = pts.length, at = i => close ? pts[(i + n) % n] : pts[Math.max(0, Math.min(n - 1, i))]; let d = 'M' + f1(pts[0][0]) + ' ' + f1(pts[0][1]);
  for (let i = 0; i < (close ? n : n - 1); i++) { const a = at(i - 1), b = at(i), c = at(i + 1), e = at(i + 2); d += `C${f1(b[0] + (c[0] - a[0]) * k)} ${f1(b[1] + (c[1] - a[1]) * k)} ${f1(c[0] - (e[0] - b[0]) * k)} ${f1(c[1] - (e[1] - b[1]) * k)} ${f1(c[0])} ${f1(c[1])}`; }
  return d + (close ? 'Z' : '');
}
export const ell = (x, y, rx, ry = rx) => `M${f1(x - rx)} ${f1(y)}A${f1(rx)} ${f1(ry)} 0 1 1 ${f1(x + rx)} ${f1(y)}A${f1(rx)} ${f1(ry)} 0 1 1 ${f1(x - rx)} ${f1(y)}Z`;
export const ringPath = (x, y, rx, ry, t, k = ry / rx) => ell(x, y, rx, ry) + ell(x, y, rx - t, ry - t * k); // use with rule evenodd
export const rect = (x, y, w, h) => poly([[x, y], [x + w, y], [x + w, y + h], [x, y + h]]);
// a puffy outline: bumps around an ellipse, the way foliage and smoke are drawn in flat illustration
export function puff(x, y, rx, ry, n, r, flat = 0) {
  const a0 = r() * 6.28, P = []; let a = a0; const st = []; let sum = 0;
  for (let i = 0; i < n; i++) { const s = .7 + r() * .75; st.push(s); sum += s; }
  for (let i = 0; i < n; i++) { const w = .93 + r() * .14, s = Math.sin(a); P.push([x + Math.cos(a) * rx * w, y + (s > 0 ? s * (1 - flat) : s) * ry * w]); a += st[i] / sum * Math.PI * 2; }
  let d = 'M' + P[0].map(f1).join(' ');
  for (let i = 0; i < n; i++) { const p = P[i], q = P[(i + 1) % n], c = Math.hypot(q[0] - p[0], q[1] - p[1]), R = c * (.54 + r() * .1); d += `A${f1(R)} ${f1(R)} 0 0 1 ${f1(q[0])} ${f1(q[1])}`; }
  return d + 'Z';
}
// a cloud with a flat bottom
export function cloud(x, y, w, h, r) {
  let d = `M${f1(x)} ${f1(y)}`, cx = x; const H = t => Math.pow(Math.sin(Math.PI * Math.min(1, Math.max(0, t))), .75) * h; let prev = y;
  while (cx < x + w - 1) { const s = Math.min(x + w - cx, w * (.07 + r() * .1)); cx += s; const ny = cx >= x + w - 1 ? y : y - H((cx - x) / w) * (.8 + r() * .35); const c = Math.hypot(s, ny - prev); d += `A${f1(c * .56)} ${f1(c * .56)} 0 0 1 ${f1(cx)} ${f1(ny)}`; prev = ny; }
  return d + 'Z';
}
export function ridge(x0, x1, y, amp, n, r) { // jagged skyline
  const P = []; for (let i = 0; i <= n; i++) { const t = i / n; P.push([lerp(x0, x1, t) + (i % n ? (r() - .5) * (x1 - x0) / n * .6 : 0), y - amp * (i % 2 ? .55 + r() * .45 : r() * .35)]); } return P;
}
export class Art {
  constructor(W, H) { this.W = W; this.H = H; this.b = []; this.g = []; this.s = []; this.defs = { b: [], g: [], s: [] }; this.n = 0; this.names = []; }
  group(name, fn) { for (const k of 'bgs') this[k].push(`<g id="${name}">`); fn(); for (const k of 'bgs') this[k].push('</g>'); }
  // colour or gradient: {l:[x1,y1,x2,y2], s:[[0,'#..',1],...]} or {r:[cx,cy,r], s:[...]}
  paint(k, c) {
    if (typeof c === 'string') return c;
    if (c.r && c.s.at(-1)[2] === 0) { const [, col, a0] = c.s[0], q = k === 's' ? .74 : 1; c = { ...c, s: [[0, 1], [.16, .78], [.32, .5], [.5, .25], [.68, .095], [.84, .024], [1, 0]].map(([o, v]) => [o, o < .5 ? col : c.s.at(-1)[1], +((a0 ?? 1) * v * q).toFixed(3)]) }; } // light fades out softly, with no visible edge
    const id = k + (++this.n), st = c.s.map(([o, col, a]) => `<stop offset="${o}" stop-color="${col}"${a === undefined ? '' : ` stop-opacity="${a}"`}/>`).join('');
    this.defs[k].push(c.l ? `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${f1(c.l[0])}" y1="${f1(c.l[1])}" x2="${f1(c.l[2])}" y2="${f1(c.l[3])}">${st}</linearGradient>` : `<radialGradient id="${id}" gradientUnits="userSpaceOnUse" cx="${f1(c.r[0])}" cy="${f1(c.r[1])}" r="${f1(c.r[2])}"${c.t ? ` gradientTransform="${c.t}"` : ''}>${st}</radialGradient>`);
    return `url(#${id})`;
  }
  // o: { b, g, s, ga, sa, w (stroke width), rule, op }  - g and s default to black, so the shape hides light behind it; null leaves it out
  add(d, o) {
    for (const k of 'bgs') {
      let c = o[k]; if (c === undefined) c = k === 'b' ? null : k === 's' && o.sameS ? o.g : '#000000'; if (c === null) continue;
      const p = this.paint(k, c), a = o[k + 'a'] ?? o.op; // a = opacity
      this[k].push(o.w ? `<path d="${d}" fill="none" stroke="${p}" stroke-width="${f1(o.w)}"${o.cap ? ` stroke-linecap="${o.cap}"` : ''} stroke-linejoin="round"${a !== undefined ? ` opacity="${a}"` : ''}/>` : `<path d="${d}" fill="${p}"${o.rule ? ' fill-rule="evenodd"' : ''}${a !== undefined ? ` opacity="${a}"` : ''}/>`);
    }
  }
  light(d, g, o = {}) { this.add(d, { b: null, g, s: null, ...o }); }          // only in the glow picture
  halo(x, y, r, col, a = 1, o = {}) { const G = { r: [x, y, r], s: [[0, col, a], [.35, col, a * .45], [1, col, 0]] }; this.add(ell(x, y, r), { b: null, g: G, s: null, ...o }); }
  haloS(x, y, r, col, a = 1) { this.add(ell(x, y, r), { b: null, g: null, s: { r: [x, y, r], s: [[0, col, a], [.35, col, a * .45], [1, col, 0]] } }); }
  svg(k) { return `<svg xmlns="http://www.w3.org/2000/svg" width="${this.W}" height="${this.H}" viewBox="0 0 ${this.W} ${this.H}"><defs>${this.defs[k].join('')}</defs>${k === 'b' ? '' : `<rect id="Black" width="${this.W}" height="${this.H}" fill="#000000"/>`}${this[k].join('')}</svg>`; }
}
