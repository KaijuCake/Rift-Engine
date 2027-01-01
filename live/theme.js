/* The site's color theme. One picked color becomes the whole palette: dark surfaces, lines, text, the accent and the players' colors.

   Everything is worked out in OKLCH, where equal steps look equal, so any color on the wheel gives the same light-on-dark contrast:
   only the hue and its strength come from the pick, the lightness of each surface is fixed (test/ui/theme.js checks every hue).
   The default palette is also written into arena-preview.css, so the page has its colors before this script runs. */
const RiftTheme = (() => {
  const DEFAULT = '#38b0ff', KEY = 'rift.theme';
  const PRESETS = [['Nexus blue', DEFAULT], ['Rift green', '#6fe0a8'], ['River teal', '#2fd9cf'], ['Ember', '#ff6a45'], ['Gold', '#ffc23c'], ['Violet', '#a77bff'], ['Rose', '#ff7ab6'], ['Silver', '#d5dce6']];
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const lin = v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4, gam = v => v <= .0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - .055;
  const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
  const hexOf = c => '#' + c.map(v => Math.round(clamp(v, 0, 1) * 255).toString(16).padStart(2, '0')).join('');
  // "#abc", "abc123" or "#ABC123" to "#abc123"; anything else is null
  function clean(s) {
    const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(s || '').trim()); if (!m) return null;
    const h = m[1].toLowerCase(); return '#' + (h.length === 3 ? h.replace(/./g, x => x + x) : h);
  }
  function oklch(hex) {
    const [r, g, b] = rgb(hex).map(lin), l = Math.cbrt(.4122214708 * r + .5363325363 * g + .0514459929 * b), m = Math.cbrt(.2119034982 * r + .6806995451 * g + .1073969566 * b), s = Math.cbrt(.0883024619 * r + .2817188376 * g + .6299787005 * b);
    const A = 1.9779984951 * l - 2.428592205 * m + .4505937099 * s, B = .0259040371 * l + .7827717662 * m - .808675766 * s;
    return [.2104542553 * l + .793617785 * m - .0040720468 * s, Math.hypot(A, B), (Math.atan2(B, A) * 180 / Math.PI + 360) % 360];
  }
  function raw(L, C, h) {
    const a = C * Math.cos(h * Math.PI / 180), b = C * Math.sin(h * Math.PI / 180), l = (L + .3963377774 * a + .2158037573 * b) ** 3, m = (L - .1055613458 * a - .0638541728 * b) ** 3, s = (L - .0894841775 * a - 1.291485548 * b) ** 3;
    return [4.0767416621 * l - 3.3077115913 * m + .2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - .3413193965 * s, -.0041960863 * l - .7034186147 * m + 1.707614701 * s];
  }
  // the strongest color the screen can show at this lightness and hue, up to C
  function lch(L, C, h) {
    let lo = 0, hi = C; const fits = c => raw(L, c, h).every(v => v > -.0005 && v < 1.0005);
    if (!fits(C)) { for (let i = 0; i < 18; i++) { const m = (lo + hi) / 2; if (fits(m)) lo = m; else hi = m; } C = lo; }
    return hexOf(raw(L, C, h).map(v => gam(Math.max(0, v))));
  }
  const lum = hex => { const [r, g, b] = rgb(hex).map(lin); return .2126 * r + .7152 * g + .0722 * b; };
  const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
  // can two players' colors be told apart: clearly different hues, or one of them close to gray and far enough away
  const apart = (a, b) => { const [L, C, h] = oklch(a), [M, D, k] = oklch(b), r = Math.PI / 180; return C > .05 && D > .05 ? Math.abs((h - k + 540) % 360 - 180) > 32 : Math.hypot(L - M, C * Math.cos(h * r) - D * Math.cos(k * r), C * Math.sin(h * r) - D * Math.sin(k * r)) > .12; };

  // the other seats keep their usual colors (red, gold, purple, and a teammate in blue) unless one would look like yours
  const SEATS = { foe: ['#e0483e', '#d9a91f', '#9a5bd3', '#d8762a', '#3fae6a', '#d65f9a'], ally: ['#3b82d6', '#3fae6a', '#c9d2dc'] };
  function seats(acc) {
    const used = [acc], take = list => { const c = list.find(x => used.every(u => apart(x, u))) || list.find(x => !used.includes(x)); used.push(c); return c; };
    const warn = take(['#e0483e', '#c2660c', '#c23a8a']), foe2 = take(SEATS.foe), foe3 = take(SEATS.foe), ally = take(SEATS.ally);
    return { warn, foe2, foe3, ally };
  }
  function palette(pick) {
    const [L0, C0, h] = oklch(clean(pick) || DEFAULT), k = clamp(C0 / .14, 0, 1.15), at = (L, C) => lch(L, C * k, h);
    const panel2 = at(.305, .056);
    let L = clamp(L0, .73, .87), acc = at(L, .135); while (contrast(acc, panel2) < 6.2 && L < .95) acc = at(L += .01, .135);
    const s = seats(acc), v = {
      bg: at(.155, .028), felt: at(.232, .046), felt2: at(.198, .038), panel: at(.243, .046), panel2, line: at(.47, .066),
      ink: at(.968, .012), mute: at(.81, .034), acc, accInk: at(.19, .05), glow: acc + '50',
      'arena-highlight': at(.885, .08), 'arena-edge': at(.60, .085), 'arena-coal': at(.135, .024), 'arena-shade': at(.17, .035) + '70', 'arena-glass': at(.22, .045) + 'ea',
      'arena-action': at(.41, .098), 'arena-green': at(.42, .115), back1: at(.36, .06), back2: at(.29, .05), 'back-line': at(.50, .07), 'back-drop': at(.21, .036),
      warn: s.warn, foe2: s.foe2, foe3: s.foe3, ally: s.ally,
    };
    return v;
  }
  // a wheel position: hue 0 to 360 around, strength 0 (white, in the middle) to 1 (the rim)
  function fromWheel(hue, str) {
    const f = n => { const k = (n + hue / 60) % 6; return 1 - str * Math.max(0, Math.min(k, 4 - k, 1)); }; return hexOf([f(5), f(3), f(1)]);
  }
  function toWheel(hex) {
    const [r, g, b] = rgb(clean(hex) || DEFAULT), x = Math.max(r, g, b), d = x - Math.min(r, g, b);
    const hue = !d ? 0 : x === r ? ((g - b) / d + 6) % 6 * 60 : x === g ? ((b - r) / d + 2) * 60 : ((r - g) / d + 4) * 60;
    return { hue: Math.round(hue) % 360, str: x ? d / x : 0 };
  }
  const NAMES = [[15, 'Red'], [40, 'Orange'], [65, 'Yellow'], [90, 'Lime'], [150, 'Green'], [172, 'Mint'], [194, 'Teal'], [212, 'Sky blue'], [245, 'Blue'], [268, 'Indigo'], [290, 'Violet'], [320, 'Magenta'], [345, 'Pink'], [361, 'Red']];
  const nameOf = hex => { const p = PRESETS.find(x => x[1] === clean(hex)); if (p) return p[0]; const w = toWheel(hex); return w.str < .08 ? 'Silver' : (w.str < .4 ? 'Soft ' + NAMES.find(n => w.hue < n[0])[1].toLowerCase() : NAMES.find(n => w.hue < n[0])[1]); };
  // three tones of one color for things drawn on a canvas, like the dice
  const tones = hex => { const [, C, h] = oklch(clean(hex) || DEFAULT); return [lch(.2, Math.min(C, .06), h), lch(.52, Math.min(C, .16), h), lch(.88, Math.min(C, .1), h)]; };

  let color = DEFAULT, P = palette(DEFAULT);
  function apply(pick, save) {
    color = clean(pick) || DEFAULT; P = palette(color); const st = document.documentElement.style;
    for (const k in P) st.setProperty('--' + k, P[k]);
    const m = document.querySelector('meta[name="theme-color"]'); if (m) m.content = P.felt;
    const ic = document.querySelector('link[rel="icon"]'), c = encodeURIComponent; if (ic) ic.href = `data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Cpath d='M16 2 29 9.5v13L16 30 3 22.5v-13z' fill='${c(P.bg)}' stroke='${c(P.acc)}' stroke-width='2'/%3E%3Cpath d='M16 9l6 3.5v7L16 23l-6-3.5v-7z' fill='${c(P.acc)}'/%3E%3C/svg%3E`;
    if (save) try { localStorage.setItem(KEY, JSON.stringify(color)); } catch (e) {}
    return color;
  }
  let was = null; try { was = clean(JSON.parse(localStorage.getItem(KEY))); } catch (e) {}
  if (was && was !== DEFAULT) apply(was);
  return { DEFAULT, PRESETS, apply, palette, contrast, clean, fromWheel, toWheel, nameOf, tones, get color() { return color; }, get acc() { return P.acc; }, get warn() { return P.warn; }, get vars() { return P; } };
})();
