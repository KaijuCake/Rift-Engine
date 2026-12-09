// Draws img/rift.svg: an original top-down jungle map in the spirit of a MOBA battleground
// (grass, three dirt lanes, a river across the middle, tree clusters, two bases). Run: node tools/make-rift-bg.js
const fs = require('fs');
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const W = 1600, H = 1000, f = n => Math.round(n);
const out = [];
out.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice">`);
out.push(`<defs>
<linearGradient id="g" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stop-color="#123821"/><stop offset=".5" stop-color="#0f2f1d"/><stop offset="1" stop-color="#132f20"/></linearGradient>
<radialGradient id="p"><stop offset="0" stop-color="#2f6b37" stop-opacity=".55"/><stop offset="1" stop-color="#2f6b37" stop-opacity="0"/></radialGradient>
<radialGradient id="d"><stop offset="0" stop-color="#05140b" stop-opacity=".7"/><stop offset="1" stop-color="#05140b" stop-opacity="0"/></radialGradient>
<linearGradient id="rv" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#1c6f86"/><stop offset=".5" stop-color="#2486a0"/><stop offset="1" stop-color="#1c6f86"/></linearGradient>
<radialGradient id="bb"><stop offset="0" stop-color="#5fe3ff" stop-opacity=".55"/><stop offset=".6" stop-color="#2a8fb0" stop-opacity=".25"/><stop offset="1" stop-color="#2a8fb0" stop-opacity="0"/></radialGradient>
<radialGradient id="rb"><stop offset="0" stop-color="#ff6a5a" stop-opacity=".5"/><stop offset=".6" stop-color="#a8302a" stop-opacity=".22"/><stop offset="1" stop-color="#a8302a" stop-opacity="0"/></radialGradient>
<filter id="n" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" seed="4"/><feColorMatrix values="0 0 0 0 .2  0 0 0 0 .45  0 0 0 0 .2  0 0 0 .55 0"/></filter>
</defs>`);
out.push(`<rect width="${W}" height="${H}" fill="url(#g)"/>`);
// grass light and shade patches
for (let i = 0; i < 46; i++) out.push(`<ellipse cx="${f(rnd() * W)}" cy="${f(rnd() * H)}" rx="${f(60 + rnd() * 160)}" ry="${f(40 + rnd() * 110)}" fill="url(#p)"/>`);
for (let i = 0; i < 26; i++) out.push(`<ellipse cx="${f(rnd() * W)}" cy="${f(rnd() * H)}" rx="${f(50 + rnd() * 120)}" ry="${f(40 + rnd() * 90)}" fill="url(#d)"/>`);
out.push(`<rect width="${W}" height="${H}" filter="url(#n)" opacity=".35"/>`);
// lanes: top (left edge then top edge), bottom (bottom edge then right edge), middle (diagonal)
const lane = d => `<path d="${d}" fill="none" stroke="#2b2214" stroke-width="86" stroke-linecap="round" stroke-linejoin="round" opacity=".55"/><path d="${d}" fill="none" stroke="#6d5a39" stroke-width="66" stroke-linecap="round" stroke-linejoin="round" opacity=".75"/><path d="${d}" fill="none" stroke="#8a7550" stroke-width="30" stroke-linecap="round" stroke-dasharray="2 26" opacity=".35"/>`;
out.push(lane(`M110 900 L95 260 Q100 100 260 95 L1340 105`));
out.push(lane(`M260 905 L1340 900 Q1500 895 1505 740 L1490 100`));
out.push(lane(`M200 860 Q520 640 800 500 T1400 140`));
// river: from the top left to the bottom right, crossing the middle lane
const rv = `M-20 140 C 240 200 420 330 640 420 S 980 560 1180 690 S 1480 880 1640 900`;
out.push(`<path d="${rv}" fill="none" stroke="#0b3f4d" stroke-width="120" stroke-linecap="round" opacity=".8"/><path d="${rv}" fill="none" stroke="url(#rv)" stroke-width="92" stroke-linecap="round" opacity=".9"/>`);
for (let i = 0; i < 5; i++) out.push(`<path d="${rv}" fill="none" stroke="#bff3ff" stroke-width="${f(1.2 + rnd() * 1.6)}" stroke-dasharray="${f(10 + rnd() * 30)} ${f(40 + rnd() * 90)}" stroke-dashoffset="${f(rnd() * 200)}" opacity=".35" transform="translate(${f((rnd() - .5) * 50)} ${f((rnd() - .5) * 40)})"/>`);
// a pit on each side of the river
out.push(`<ellipse cx="560" cy="300" rx="70" ry="52" fill="#0d2a1c" stroke="#3a4a3a" stroke-width="6" opacity=".9"/><ellipse cx="1060" cy="700" rx="70" ry="52" fill="#0d2a1c" stroke="#3a4a3a" stroke-width="6" opacity=".9"/>`);
// tree clusters, kept off the lanes and river where we can
const off = (x, y) => {
  if (x < 175 && y > 60 && y < 940) return true; if (y < 165 && x > 60) return true; // top lane
  if (y > 835 && x < 1560) return true; if (x > 1430 && y < 940) return true; // bottom lane
  const ym = 860 - (x - 200) * (720 / 1200); if (Math.abs(y - ym) < 70) return true; // middle lane
  const yr = 140 + (x + 20) * (760 / 1660); if (Math.abs(y - yr) < 85) return true; // river
  return false;
};
let trees = 0;
for (let i = 0; i < 900 && trees < 85; i++) {
  const x = rnd() * W, y = rnd() * H; if (off(x, y)) continue; trees++;
  const n = 3 + Math.floor(rnd() * 4), s = 14 + rnd() * 16;
  out.push(`<g>`);
  for (let j = 0; j < n; j++) { const a = rnd() * 6.28, r = rnd() * s * .9, cx = x + Math.cos(a) * r, cy = y + Math.sin(a) * r, rr = s * (.6 + rnd() * .5); out.push(`<circle cx="${f(cx + 4)}" cy="${f(cy + 6)}" r="${f(rr)}" fill="#03100a" opacity=".55"/><circle cx="${f(cx)}" cy="${f(cy)}" r="${f(rr)}" fill="#0c2a16"/><circle cx="${f(cx - rr * .25)}" cy="${f(cy - rr * .3)}" r="${f(rr * .6)}" fill="#1b4a26"/>`); }
  out.push(`</g>`);
}
// rocks
for (let i = 0; i < 40; i++) { const x = rnd() * W, y = rnd() * H; if (off(x, y)) continue; out.push(`<ellipse cx="${f(x)}" cy="${f(y)}" rx="${f(6 + rnd() * 10)}" ry="${f(4 + rnd() * 6)}" fill="#3c463c" opacity=".8"/>`); }
// bases: bottom left (blue) and top right (red), stone rings with a glow
const base = (x, y, glow, ring) => `<circle cx="${x}" cy="${y}" r="190" fill="url(#${glow})"/><circle cx="${x}" cy="${y}" r="120" fill="#1c2a2c" opacity=".75" stroke="${ring}" stroke-width="5" stroke-opacity=".6"/><circle cx="${x}" cy="${y}" r="78" fill="none" stroke="#5d6f70" stroke-width="10" stroke-dasharray="18 10" opacity=".7"/><circle cx="${x}" cy="${y}" r="30" fill="${ring}" opacity=".55"/>`;
out.push(base(110, 905, 'bb', '#5fd6f2'));
out.push(base(1490, 95, 'rb', '#ff7a66'));
// soft vignette so the map stays quiet behind the board
out.push(`<rect width="${W}" height="${H}" fill="#04100a" opacity=".28"/>`);
out.push(`</svg>`);
fs.writeFileSync(__dirname + '/../img/rift.svg', out.join(''));
console.log('img/rift.svg', fs.statSync(__dirname + '/../img/rift.svg').size, 'bytes,', trees, 'tree clusters');
